from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass


@dataclass
class OpcionesConversion:
    omitir_numeros_pagina: bool = True
    negrita_como_titulo: bool = True
    cursiva_como_enfasis: bool = True
    agregar_saltos_pagina: bool = False
    delta_minimo_titulo: float = 2.0  # pts above body size to classify as heading


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

_RE_NUMERO_PAGINA = re.compile(r"^\s*\d{1,4}\s*$")
_RE_LISTA_ORDEN   = re.compile(r"^\s*(\d+[.)]\s|[a-zA-Z][.)]\s)")
_RE_LISTA_VIÑETA  = re.compile(r"^\s*[•\-–—▪◦●]\s+")


def _es_numero_pagina(text: str) -> bool:
    return bool(_RE_NUMERO_PAGINA.match(text))


def _flags_bold_italic(flags: int) -> tuple[bool, bool]:
    return bool(flags & 16), bool(flags & 2)


def _detectar_tamano_cuerpo(doc) -> float:
    """Return modal font size (body text size) across the document."""
    sizes: list[int] = []
    for page in doc:
        for block in page.get_text("dict")["blocks"]:
            if block["type"] != 0:
                continue
            for line in block["lines"]:
                for span in line["spans"]:
                    if span["text"].strip():
                        sizes.append(round(span["size"]))
    if not sizes:
        return 11.0
    c = Counter(sizes)
    return float(c.most_common(1)[0][0])


def _formatear_linea(text: str, negrita: bool, cursiva: bool, opciones: OpcionesConversion) -> str:
    """Apply inline Markdown formatting."""
    if _RE_LISTA_VIÑETA.match(text):
        return "- " + _RE_LISTA_VIÑETA.sub("", text)
    if _RE_LISTA_ORDEN.match(text):
        return text  # already has its numbering
    if negrita and cursiva:
        return f"***{text}***"
    if negrita:
        return f"**{text}**"
    if cursiva and opciones.cursiva_como_enfasis:
        return f"*{text}*"
    return text


# ---------------------------------------------------------------------------
# Main conversion
# ---------------------------------------------------------------------------

def pdf_a_markdown(ruta_pdf: str, opciones: OpcionesConversion | None = None) -> str:
    """
    Convert a PDF file to Markdown string.
    Requires pymupdf (pip install pymupdf).
    Headers are detected by font size relative to the document's body size.
    """
    try:
        import fitz
    except ImportError:
        raise ImportError(
            "pymupdf no está instalado.\n"
            "Ejecute:  pip install pymupdf"
        )

    if opciones is None:
        opciones = OpcionesConversion()

    doc = fitz.open(ruta_pdf)
    body_size = _detectar_tamano_cuerpo(doc)
    delta = opciones.delta_minimo_titulo

    partes: list[str] = []

    for num_pag, pagina in enumerate(doc):
        if opciones.agregar_saltos_pagina and num_pag > 0:
            partes.append("---")

        bloques = pagina.get_text(
            "dict",
            flags=fitz.TEXT_PRESERVE_WHITESPACE | fitz.TEXT_DEHYPHENATE,
        )["blocks"]

        for bloque in bloques:
            if bloque["type"] != 0:  # skip images
                continue

            lineas_bloque: list[str] = []

            for linea in bloque["lines"]:
                txt = ""
                tam_max = 0.0
                negrita = False
                cursiva = False

                for span in linea["spans"]:
                    txt += span["text"]
                    if span["size"] > tam_max:
                        tam_max = span["size"]
                    b, i = _flags_bold_italic(span["flags"])
                    if b:
                        negrita = True
                    if i:
                        cursiva = True

                txt = txt.strip()
                if not txt:
                    continue
                if opciones.omitir_numeros_pagina and _es_numero_pagina(txt):
                    continue

                diff = tam_max - body_size

                if diff >= delta + 5:
                    lineas_bloque.append(f"# {txt}")
                elif diff >= delta + 2:
                    lineas_bloque.append(f"## {txt}")
                elif diff >= delta or (
                    negrita and opciones.negrita_como_titulo and diff >= 0
                ):
                    lineas_bloque.append(f"### {txt}")
                else:
                    lineas_bloque.append(_formatear_linea(txt, negrita, cursiva, opciones))

            if not lineas_bloque:
                continue

            tiene_titulo = any(l.startswith("#") for l in lineas_bloque)
            if tiene_titulo:
                partes.extend(lineas_bloque)
            else:
                partes.append(" ".join(lineas_bloque))

    doc.close()
    return "\n\n".join(partes)
