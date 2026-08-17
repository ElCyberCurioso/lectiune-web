# ---------------------------------------------------------------------------
# Utilidades de formato de texto (títulos)
# ---------------------------------------------------------------------------
import re

from .constantes import LIBROS_BIBLIA, normalizar_diacriticos

# Nombres propios de varias palabras: se restauran antes que las palabras
# sueltas para que la frase completa quede con la capitalización correcta.
_FRASES_PROPIAS = [
    "Duhul Sfânt", "Vechiul Testament", "Noul Testament",
    "Isus Hristos", "Iisus Hristos", "Marea Luptă", "Sfânta Scriptură",
    "Sfintele Scripturi", "Fiul Omului", "Împărăția lui Dumnezeu",
]

# Palabras sueltas que deben conservar mayúscula inicial dentro de la frase.
_PALABRAS_PROPIAS = [
    "Dumnezeu", "Domnul", "Domnului", "Isus", "Iisus", "Hristos", "Cristos",
    "Iehova", "Mesia", "Duhul", "Tatăl", "Fiul", "Biblia", "Scriptura",
    "Evanghelia", "Israel", "Israelul", "Ierusalim", "Egipt", "Babilon",
    "Iuda", "Sion", "Golgota", "Sinai", "Betleem", "Nazaret",
    "Moise", "Avraam", "David", "Solomon", "Ilie", "Elisei", "Pavel", "Petru",
    "Ioan", "Maria", "Adam", "Eva", "Noe", "Iosif", "Iacov", "Daniel", "Ellen",
    "White", "Satana", "Lucifer",
]

# Libros bíblicos (de constantes). Se excluyen los que coinciden con palabras
# comunes rumanas para no capitalizarlas por error.
_LIBROS_AMBIGUOS = {"mica", "tit", "rut", "iov", "amos"}

for _nombre, _slug in LIBROS_BIBLIA:
    if normalizar_diacriticos(_nombre.lower()) in _LIBROS_AMBIGUOS:
        continue
    if " " in _nombre:
        _FRASES_PROPIAS.append(_nombre)
    else:
        _PALABRAS_PROPIAS.append(_nombre)

# Clave normalizada (sin distinguir cedilla/coma) -> forma correcta
_MAPA_PALABRAS = {
    normalizar_diacriticos(p.lower()): p for p in _PALABRAS_PROPIAS
}

_RE_PALABRA = re.compile(r"[^\W\d_]+")
# Inicio de oración: principio del texto o después de . ! ? … : ;
_RE_INICIO_ORACION = re.compile(r"(^|[.!?…:;]\s+)([^\W\d_])")


# Cada letra con variantes cedilla/coma acepta ambas al construir el patrón
_VARIANTES_LETRA = {"ș": "[șş]", "ş": "[șş]", "ț": "[țţ]", "ţ": "[țţ]"}


def _patron_frase(frase: str) -> re.Pattern:
    """Patrón que localiza `frase` sin importar la variante de diacríticos."""
    partes = []
    for ch in frase.lower():
        if ch == " ":
            partes.append(r"\s+")
        else:
            partes.append(_VARIANTES_LETRA.get(ch, re.escape(ch)))
    return re.compile(r"\b" + "".join(partes) + r"\b", re.IGNORECASE)


_PATRONES_FRASE = [(_patron_frase(f), f) for f in _FRASES_PROPIAS]


def _restaurar_nombres_propios(texto: str) -> str:
    """Devuelve la mayúscula inicial a los nombres propios conocidos."""
    for patron, frase in _PATRONES_FRASE:
        texto = patron.sub(frase, texto)

    def _sustituir(m: re.Match) -> str:
        return _MAPA_PALABRAS.get(normalizar_diacriticos(m.group(0).lower()), m.group(0))

    return _RE_PALABRA.sub(_sustituir, texto)


def a_formato_oracion(texto: str) -> str:
    """Convierte un título a formato oración.

    "DARUL 
 PROFEȚIEI" -> "Darul profeției"

    Une los saltos de línea, pasa todo a minúsculas, restaura los nombres
    propios conocidos y pone en mayúscula la primera letra de cada oración.
    """
    limpio = re.sub(r"\s+", " ", texto or "").strip()
    if not limpio:
        return ""

    base = _restaurar_nombres_propios(limpio.lower())
    return _RE_INICIO_ORACION.sub(lambda m: m.group(1) + m.group(2).upper(), base)
