# ---------------------------------------------------------------------------
# Detección de referencias bíblicas dentro de un texto y resolución de su
# contenido (reutiliza el scraper y la caché de biblia.py)
# ---------------------------------------------------------------------------
from __future__ import annotations

import re
from dataclasses import dataclass

from .constantes import LIBROS_BIBLIA, ALIAS_LIBROS, CAPITULOS_POR_LIBRO
from .biblia import (
    _NORM_A_SLUG, _normalizar, _obtener_texto_versiculos,
    _contar_versiculos_capitulo,
)

_SLUG_A_NOMBRE = {slug: nombre for nombre, slug in LIBROS_BIBLIA}

# Los nombres largos van primero para que "1 Ioan" gane a "Ioan".
_NOMBRES_ORDENADOS = sorted(
    [n for n, _ in LIBROS_BIBLIA] + list(ALIAS_LIBROS),
    key=len, reverse=True,
)
_ALTERNATIVA = "|".join(re.escape(n) for n in _NOMBRES_ORDENADOS)

# Los \s* permiten que la referencia venga partida por un salto de línea,
# algo habitual al extraer texto de un PDF.
_RANGO = r'\d{1,3}(?:\s*[-–,]\s*\d{1,3})*'
_GRUPO = r'\d{1,3}\s*[:.]\s*' + _RANGO

# "Matei 3:17; 17:5" y "Matei 3:17 și 17:5" citan dos pasajes del mismo libro:
# el nombre solo aparece delante del primero.
_CONTINUACION = r'(?:\s*(?:;|\bși\b)\s*' + _GRUPO + r')*'

# El nombre del libro se compara sin distinguir mayúsculas: los cuadernos
# escriben tanto "Faptele Apostolilor" como "Faptele apostolilor".
RE_REFERENCIA = re.compile(
    r'\b(' + _ALTERNATIVA + r')'
    r'\s*(' + _GRUPO + _CONTINUACION + r')',
    re.IGNORECASE,
)

# Referencia a un capítulo entero: "1 Samuel 8", "Efeseni 4". No debe llevar
# detrás ":versículo" (eso ya lo recoge RE_REFERENCIA) ni más dígitos.
# Aquí el número debe ir en la misma línea que el nombre: sin esa restricción,
# un título que acaba en el nombre de un libro ("Promisiunea lui Ioel") se
# juntaría con el número que abre el bloque siguiente.
RE_CAPITULO = re.compile(
    r'\b(' + _ALTERNATIVA + r')[ \t]*(\d{1,3})(?!\s*[:.]?\s*\d)',
    re.IGNORECASE,
)

_RE_GRUPO = re.compile(r'(\d{1,3})\s*[:.]\s*(' + _RANGO + r')')


@dataclass(frozen=True)
class Referencia:
    """Una referencia bíblica ya normalizada."""
    slug: str
    capitulo: int
    rango: str

    @property
    def clave(self) -> str:
        return f"{self.slug}|{self.capitulo}|{self.rango}"

    @property
    def es_capitulo_entero(self) -> bool:
        """Referencia sin versículos: '1 Samuel 8' abarca todo el capítulo."""
        return not self.rango

    @property
    def etiqueta(self) -> str:
        """Forma canónica legible: 'Ioan 3:16', '1 Samuel 8'."""
        nombre = _SLUG_A_NOMBRE.get(self.slug, self.slug)
        if self.es_capitulo_entero:
            return f"{nombre} {self.capitulo}"
        return f"{nombre} {self.capitulo}:{self.rango}"


@dataclass(frozen=True)
class Aparicion:
    """Una referencia tal y como aparece escrita en una página concreta."""
    referencia: Referencia
    texto_original: str   # literal a localizar, con sus espacios/saltos
    pagina: int           # índice 0-based
    # Cita completa cuando el literal es una continuación ("17:5" dentro de
    # "Matei 3:17; 17:5"): sirve para acotar la búsqueda en la página, ya que
    # un "17:5" suelto puede aparecer en cualquier otro sitio.
    contexto: str = ""


def _limpiar_rango(rango: str) -> str:
    """Normaliza '4 - 7 , 9' → '4-7,9' (y unifica el guion largo)."""
    return re.sub(r'\s+', '', rango).replace('–', '-')


def detectar_en_texto(texto: str, pagina: int = 0) -> list[Aparicion]:
    """Devuelve todas las referencias bíblicas encontradas en *texto*.

    Una cita compuesta como ``Matei 3:17; 17:5`` produce dos apariciones:
    ``Matei 3:17`` y ``Matei 17:5``.
    """
    texto = texto or ""
    encontradas: list[Aparicion] = []
    tramos: list[tuple[int, int]] = []   # zonas ya cubiertas por "cap:versículo"

    for m in RE_REFERENCIA.finditer(texto):
        slug = _NORM_A_SLUG.get(_normalizar(m.group(1)))
        if not slug:
            continue
        tramos.append((m.start(), m.end()))

        bloque = m.group(2)
        inicio_bloque = m.start(2)

        for i, g in enumerate(_RE_GRUPO.finditer(bloque)):
            if i == 0:
                # El primero se localiza junto al nombre del libro.
                literal = texto[m.start():inicio_bloque + g.end()]
                contexto = ""
            else:
                literal = g.group(0)
                contexto = m.group(0)

            encontradas.append(Aparicion(
                referencia=Referencia(slug=slug, capitulo=int(g.group(1)),
                                      rango=_limpiar_rango(g.group(2))),
                texto_original=literal,
                pagina=pagina,
                contexto=contexto,
            ))

    # ── Capítulos enteros: "1 Samuel 8", "Efeseni 4" ──────────────────────
    for m in RE_CAPITULO.finditer(texto):
        if any(a <= m.start() < b for a, b in tramos):
            continue        # ya recogido como "cap:versículo"
        slug = _NORM_A_SLUG.get(_normalizar(m.group(1)))
        if not slug:
            continue
        capitulo = int(m.group(2))
        # Un número mayor que el total de capítulos del libro no es una
        # referencia: descarta cosas como "Matei 30" o numeraciones sueltas.
        if not 1 <= capitulo <= CAPITULOS_POR_LIBRO.get(slug, 0):
            continue
        encontradas.append(Aparicion(
            referencia=Referencia(slug=slug, capitulo=capitulo, rango=""),
            texto_original=m.group(0),
            pagina=pagina,
        ))

    return encontradas


def resolver(referencias, progreso=None) -> dict[str, str]:
    """Descarga el texto de cada referencia única.

    ``progreso`` es un callable ``(hechas, total, etiqueta)`` opcional.
    Devuelve ``{clave: texto}``; las que no se pudieron resolver se omiten.
    """
    unicas = {r.clave: r for r in referencias}
    total = len(unicas)
    resultado: dict[str, str] = {}

    for i, (clave, ref) in enumerate(sorted(unicas.items()), start=1):
        if progreso:
            progreso(i, total, ref.etiqueta)
        try:
            if ref.es_capitulo_entero:
                total_vers = _contar_versiculos_capitulo(ref.slug, ref.capitulo)
                rango = f"1-{total_vers}" if total_vers else ""
            else:
                rango = ref.rango
            texto = (_obtener_texto_versiculos(ref.slug, ref.capitulo, rango)
                     if rango else "")
        except Exception:
            texto = ""
        if texto:
            resultado[clave] = texto

    return resultado
