# ---------------------------------------------------------------------------
# Scraping de versículos bíblicos desde biblia.resursecrestine.ro
# ---------------------------------------------------------------------------
import json
import os
import re
import threading
import unicodedata

import requests
from bs4 import BeautifulSoup

from .constantes import CAPITULOS_POR_LIBRO, LIBROS_BIBLIA, ALIAS_LIBROS


def _normalizar(texto: str) -> str:
    """Lowercase + quitar diacríticos + colapsar espacios para comparación."""
    nfkd = unicodedata.normalize('NFKD', texto)
    sin_diac = ''.join(c for c in nfkd if not unicodedata.combining(c))
    return re.sub(r'\s+', ' ', sin_diac).strip().lower()


# Mapa nombre-normalizado → slug (incluye también slug-normalizado → slug)
_NORM_A_SLUG: dict[str, str] = {}
for _nombre, _slug in LIBROS_BIBLIA:
    _NORM_A_SLUG[_normalizar(_nombre)] = _slug
    _NORM_A_SLUG[_normalizar(_slug.replace('-', ' '))] = _slug
for _alias, _slug in ALIAS_LIBROS.items():
    _NORM_A_SLUG[_normalizar(_alias)] = _slug


def parsear_referencia_biblica(texto: str):
    """Parsea 'Geneza 1:1', 'Exodul 3:1,3,5', '1 Corinteni 13:4-7'.

    Devuelve ``(slug, capitulo, rango)`` o ``None`` si no se reconoce.
    El nombre del libro se compara sin distinguir mayúsculas ni diacríticos.
    """
    if not texto:
        return None
    texto = texto.strip()
    if ':' not in texto:
        return None
    izq, der = texto.rsplit(':', 1)
    rango = der.strip()
    if not rango:
        return None
    # Libro + capítulo. El espacio entre nombre y capítulo es opcional
    # ("Ioan 3" o "Ioan3"); el nombre debe terminar en carácter no numérico.
    m = re.match(r'^(.*?[^\d\s])\s*(\d+)\s*$', izq.strip())
    if not m:
        return None
    libro_nombre = m.group(1).strip()
    capitulo = m.group(2)
    slug = _NORM_A_SLUG.get(_normalizar(libro_nombre))
    if not slug:
        return None
    return slug, capitulo, rango

# Caché thread-safe: {(slug, capitulo): {num: texto}}
_cache_capitulos: dict = {}
_cache_lock = threading.Lock()

# Caché en disco: un .json por capítulo, para no repetir descargas entre
# sesiones (el enlazado del PDF resuelve cientos de capítulos de una vez).
_DIR_CACHE = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "versiculos")


def _ruta_cache(slug: str, capitulo: int) -> str:
    return os.path.join(_DIR_CACHE, f"{slug}_{capitulo}.json")


def _leer_cache_disco(slug: str, capitulo: int) -> dict[int, str] | None:
    try:
        with open(_ruta_cache(slug, capitulo), encoding='utf-8') as f:
            return {int(k): v for k, v in json.load(f).items()}
    except (OSError, ValueError):
        return None


def _guardar_cache_disco(slug: str, capitulo: int, versiculos: dict) -> None:
    if not versiculos:
        return
    try:
        os.makedirs(_DIR_CACHE, exist_ok=True)
        with open(_ruta_cache(slug, capitulo), 'w', encoding='utf-8') as f:
            json.dump(versiculos, f, ensure_ascii=False)
    except OSError:
        pass   # la caché es un extra: si falla, se sigue descargando


def _parsear_rango_versiculos(rango_str: str) -> list[int]:
    """Parsea '1-10,14,17' en lista ordenada de números [1,2,...,10,14,17]."""
    versiculos: list[int] = []
    for parte in rango_str.replace(' ', '').split(','):
        if not parte:
            continue
        if '-' in parte:
            sub = parte.split('-', 1)
            try:
                inicio, fin = int(sub[0]), int(sub[1])
                versiculos.extend(range(inicio, fin + 1))
            except ValueError:
                pass
        else:
            try:
                versiculos.append(int(parte))
            except ValueError:
                pass
    return sorted(set(versiculos))


def _scrape_pagina_capitulo(slug: str, capitulo) -> dict[int, str]:
    """Descarga un capítulo de biblia.resursecrestine.ro y extrae los versículos.

    Usa la URL /pdf/{slug}[/{N}] cuya estructura HTML es más limpia.
    Los versículos son <li class="verset" id="verset_{slug}_{cap}_{num}">.
    Devuelve dict {num_versiculo: texto_limpio}.
    """
    cap = int(capitulo)
    key = (slug, cap)
    with _cache_lock:
        if key in _cache_capitulos:
            return _cache_capitulos[key]

    en_disco = _leer_cache_disco(slug, cap)
    if en_disco:
        with _cache_lock:
            _cache_capitulos[key] = en_disco
        return en_disco

    url = (
        f"https://biblia.resursecrestine.ro/pdf/{slug}"
        if cap == 1
        else f"https://biblia.resursecrestine.ro/pdf/{slug}/{cap}"
    )

    try:
        resp = requests.get(url, timeout=20, headers={
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        })
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, 'html.parser')

        versiculos: dict[int, str] = {}
        for li in soup.find_all('li', class_='verset'):
            vid = li.get('id', '')
            m_id = re.search(r'_(\d+)$', vid)
            if not m_id:
                continue
            num = int(m_id.group(1))
            if not 1 <= num <= 300:
                continue

            texto_raw = li.get_text(separator=' ', strip=True)
            texto_raw = re.sub(rf'^\s*{num}\s*', '', texto_raw, count=1)
            texto_sin_marcadores = re.sub(r'\*+', '', texto_raw)
            texto_norm = re.sub(r'[\s\u00a0]+', ' ', texto_sin_marcadores).strip()
            texto_norm = re.sub(r' ([,;:.!?»""])', r'\1', texto_norm)

            # Eliminar la primera copia duplicada del versículo
            _LETRAS_RO = r'[a-zA-ZăâîșțĂÂÎȘȚşţŞŢ]'
            _SEP = r'[^a-zA-ZăâîșțĂÂÎȘȚşţŞŢ]+'
            primeras = re.findall(_LETRAS_RO + r'+', texto_norm)[:5]
            if primeras:
                patron = re.compile(_SEP.join(re.escape(p) for p in primeras), re.IGNORECASE)
                coincidencias = list(patron.finditer(texto_norm))
                n = len(texto_norm)
                for c in coincidencias[1:]:
                    pos = c.start()
                    if n // 5 < pos < 4 * n // 5:
                        while pos > 0 and texto_norm[pos - 1].isalpha():
                            pos -= 1
                        texto_norm = texto_norm[pos:].strip()
                        break

            if texto_norm:
                versiculos[num] = texto_norm

        with _cache_lock:
            _cache_capitulos[key] = versiculos
        _guardar_cache_disco(slug, cap, versiculos)
        return versiculos
    except Exception:
        return {}


def _contar_versiculos_capitulo(slug: str, capitulo) -> int:
    """Devuelve el número máximo de versículos de un capítulo."""
    datos = _scrape_pagina_capitulo(slug, int(capitulo))
    return max(datos.keys()) if datos else 0


def _obtener_texto_versiculos(slug: str, capitulo, rango_str: str) -> str:
    """Recupera el texto de los versículos indicados por el rango."""
    datos = _scrape_pagina_capitulo(slug, int(capitulo))
    nums = _parsear_rango_versiculos(rango_str)
    lineas = [f"{n} {datos[n]}" for n in nums if n in datos]
    return '\n'.join(lineas)
