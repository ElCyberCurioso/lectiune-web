# ---------------------------------------------------------------------------
# Funciones puras de generación/manipulación de documentos Word
# ---------------------------------------------------------------------------
import copy
import re

from docx import Document
from docx.oxml.ns import qn
from docx.oxml import OxmlElement


def sustituir_tags_parrafo(parrafo, replacements: dict) -> None:
    """Sustituye tags en un párrafo preservando el formato de los runs.

    Estrategia:
    1. Intenta reemplazar tag dentro de runs individuales (caso normal).
    2. Si el tag está distribuido entre varios runs, une todos los textos
       en el primer run para garantizar la sustitución (sacrifica el formato
       de ese párrafo, pero evita dejar tags sin reemplazar).
    """
    if not parrafo.runs:
        return

    for tag, value in replacements.items():
        if tag not in parrafo.text:
            continue

        # Intento 1: el tag cabe en un único run
        found_in_run = False
        for run in parrafo.runs:
            if tag in run.text:
                run.text = run.text.replace(tag, str(value))
                found_in_run = True

        if found_in_run:
            continue

        # Intento 2: el tag está partido entre runs → fusionar
        full = ''.join(r.text for r in parrafo.runs)
        if tag in full:
            full = full.replace(tag, str(value))
            parrafo.runs[0].text = full
            for run in parrafo.runs[1:]:
                run.text = ''


def sustituir_tags_documento(doc: Document, replacements: dict) -> None:
    """Recorre todos los párrafos del documento (incluidas tablas y cabeceras)."""
    for p in doc.paragraphs:
        sustituir_tags_parrafo(p, replacements)
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    sustituir_tags_parrafo(p, replacements)
    for section in doc.sections:
        for header in (section.header, section.footer):
            for p in header.paragraphs:
                sustituir_tags_parrafo(p, replacements)
            for table in header.tables:
                for row in table.rows:
                    for cell in row.cells:
                        for p in cell.paragraphs:
                            sustituir_tags_parrafo(p, replacements)


def limpiar_tags_unused(parrafo, pattern: re.Pattern) -> None:
    """Elimina tags no reemplazados que coincidan con el patrón dado."""
    if not parrafo.text:
        return
    if pattern.search(parrafo.text):
        for run in parrafo.runs:
            if pattern.search(run.text):
                run.text = pattern.sub('', run.text)


def limpiar_tags_en_documento(doc: Document, pattern: re.Pattern) -> None:
    """Aplica limpiar_tags_unused a todos los párrafos del documento."""
    for p in doc.paragraphs:
        limpiar_tags_unused(p, pattern)
    for t in doc.tables:
        for r in t.rows:
            for c in r.cells:
                for p in c.paragraphs:
                    limpiar_tags_unused(p, pattern)


# ---------------------------------------------------------------------------
# Style-reference helpers
# ---------------------------------------------------------------------------

# Matches <_ref_tipo> or <ref_tipo> paragraphs used as per-tag-type formatting
# templates.  Both spellings accepted for backwards compatibility — earlier
# templates used the underscored form; newer hand-edited ones may omit it.
_RE_STYLE_REF = re.compile(r"^<_?ref_([A-Za-z][A-Za-z0-9_]*)>$")

# Canonical reference type keys (must match what is written in the template).
_TIPOS_REF = ("titulo", "texto", "conclusion", "pregunta", "versiculo", "referencia")


def tipo_de_tag(tag: str) -> str:
    """Map a content tag name to its style-reference type key."""
    if tag.startswith("titulo"):        return "titulo"
    if tag.startswith("texto"):         return "texto"
    if tag.startswith("conclusion"):    return "conclusion"
    if tag.startswith("pregunta"):      return "pregunta"
    if tag == "versiculoLeccion":       return "versiculo"
    if tag == "referencia":             return "referencia"
    return "texto"   # safe fallback


def build_style_ref_map(doc: Document) -> dict:
    """Scan *doc* for ``<_ref_tipo>`` paragraphs and return ``{tipo: element}``.

    These paragraphs are formatting templates: users apply Word styles / fonts
    to them and the expander clones their XML when inserting content paragraphs
    of the matching type.  Only the **first** occurrence of each type is kept.
    """
    result: dict = {}
    for para in doc.paragraphs:
        m = _RE_STYLE_REF.match(para.text.strip())
        if m:
            tipo = m.group(1)
            if tipo not in result:
                result[tipo] = para._element
    return result


def limpiar_style_refs(doc: Document) -> int:
    """Remove all ``<_ref_*>`` paragraphs from *doc*.

    Call this after content expansion to clean up the formatting guide
    paragraphs before saving the final document.
    Returns the number of paragraphs removed.
    """
    to_remove = [
        para._element
        for para in doc.paragraphs
        if _RE_STYLE_REF.match(para.text.strip())
    ]
    for elem in to_remove:
        parent = elem.getparent()
        if parent is not None:
            parent.remove(elem)
    return len(to_remove)


# ---------------------------------------------------------------------------
# Content expansion
# ---------------------------------------------------------------------------

def expandir_contenido_en_documento(
    doc: Document,
    tag_text: str,
    tag_value_pairs: list,          # [(tag_name: str, value: str), ...]
    style_ref_map: dict | None = None,
) -> int:
    """Replace the paragraph containing *tag_text* with one paragraph per pair.

    For each ``(tag_name, value)`` in *tag_value_pairs* a new paragraph is
    inserted at the placeholder location.  Paragraph formatting is taken from:

    1. The ``<_ref_tipo>`` reference paragraph in *style_ref_map* whose type
       matches ``tipo_de_tag(tag_name)`` — if available.
    2. The placeholder paragraph itself — fallback when no reference is found.

    Paragraphs are inserted in forward order; the placeholder is then removed.

    Returns 1 if expanded, 0 if *tag_text* was not found in the document.
    """
    for para in doc.paragraphs:
        if tag_text not in para.text:
            continue

        ref_elem = para._element
        body = ref_elem.getparent()
        if body is None:
            continue

        for tag_name, value in tag_value_pairs:
            # Pick formatting source: matching style-ref > placeholder
            tipo = tipo_de_tag(tag_name)
            src_elem = style_ref_map.get(tipo) if style_ref_map else None
            if src_elem is None:
                src_elem = ref_elem

            new_elem = copy.deepcopy(src_elem)

            # Capture rPr from the first run BEFORE removing runs.
            # Without this, direct character formatting (bold, font size,
            # color, font family) defined on the <_ref_*> paragraph is lost.
            src_rpr = None
            existing_runs = new_elem.findall(qn('w:r'))
            if existing_runs:
                first_rpr = existing_runs[0].find(qn('w:rPr'))
                if first_rpr is not None:
                    src_rpr = copy.deepcopy(first_rpr)
            for r in existing_runs:
                new_elem.remove(r)

            r_elem = OxmlElement('w:r')
            if src_rpr is not None:
                r_elem.append(src_rpr)
            t_elem = OxmlElement('w:t')
            t_elem.text = str(value) if value is not None else ""
            t_elem.set(
                '{http://www.w3.org/XML/1998/namespace}space', 'preserve'
            )
            r_elem.append(t_elem)
            new_elem.append(r_elem)

            ref_elem.addprevious(new_elem)

        body.remove(ref_elem)
        return 1

    return 0


def borrar_primera_pagina(doc: Document) -> int:
    """Remove all body elements up to and including the first hard page break.

    Used to discard the portada (cover) page when it is only used as a style-
    reference holder and should not appear in the final document.
    Section properties (``w:sectPr``) are preserved.

    Returns the number of elements removed.
    """
    body = doc.element.body
    children = list(body)

    target_idx: int | None = None
    for i, elem in enumerate(children):
        if not elem.tag.endswith('}p'):
            continue
        for br in elem.iter(qn('w:br')):
            if br.get(qn('w:type')) == 'page':
                target_idx = i
                break
        if target_idx is not None:
            break

    if target_idx is None:
        return 0

    removed = 0
    for elem in children[:target_idx + 1]:
        if elem.tag.endswith('}sectPr'):
            continue
        body.remove(elem)
        removed += 1
    return removed


def obtener_max_tag_pregunta(ruta_plantilla: str) -> int:
    """Escanea la plantilla y devuelve el índice máximo de <preguntaN>."""
    try:
        doc = Document(ruta_plantilla)
        max_idx = 0
        pattern = re.compile(r'<pregunta(\d+)>')

        def _scan(text: str) -> None:
            nonlocal max_idx
            for m in pattern.findall(text or ''):
                idx = int(m)
                if idx > max_idx:
                    max_idx = idx

        for p in doc.paragraphs:
            _scan(p.text)
        for t in doc.tables:
            for r in t.rows:
                for c in r.cells:
                    for p in c.paragraphs:
                        _scan(p.text)
        for s in doc.sections:
            for h in (s.header, s.footer):
                for p in h.paragraphs:
                    _scan(p.text)
                for t in h.tables:
                    for r in t.rows:
                        for c in r.cells:
                            for p in c.paragraphs:
                                _scan(p.text)
        return max_idx
    except Exception as e:
        print(f"Error escaneando plantilla: {e}")
        return 0
