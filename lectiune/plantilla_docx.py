from __future__ import annotations

import copy
import re
import shutil

from docx import Document
from docx.oxml.ns import qn

from .estructura import PlanTrimestre, DIAS_LABEL, TAGS_ENCABEZADO

# Allow leading underscore so <_ref_tipo> reference paragraphs are also captured.
_RE_TAG = re.compile(r"^<([A-Za-z_][A-Za-z0-9_]*)>$")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _build_tag_para_map(doc: Document) -> dict[str, object]:
    """
    Scan all paragraphs in *doc* for pure-tag placeholders (<tagName>).
    Return {tag_name: paragraph} so callers can clone that paragraph's
    formatting when building a new template.
    """
    result: dict = {}
    for para in doc.paragraphs:
        text = para.text.strip()
        m = _RE_TAG.match(text)
        if m:
            result[m.group(1)] = para
    return result


def _clear_doc(doc: Document) -> None:
    """Remove every paragraph from a freshly created Document."""
    for p in list(doc.paragraphs):
        p._element.getparent().remove(p._element)


def _add_heading_safe(doc: Document, text: str, level: int = 1) -> None:
    """Add a bold section-separator paragraph without relying on named styles."""
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = True
    from docx.shared import Pt
    run.font.size = Pt(14 if level == 1 else 12)


def _add_tag_para(doc: Document, tag: str, ref_para=None) -> None:
    """
    Append a ``<tag>`` paragraph to *doc*.

    If *ref_para* is given (a paragraph from the base .docx), deep-copy its
    XML (preserving paragraph properties like spacing, style, indentation)
    and insert the copy before the section-properties sentinel — exactly as
    python-docx's own ``add_paragraph`` does.  The runs are cleared and a
    single bold run with the tag text is added.

    If *ref_para* is None the paragraph is created from scratch with a bold
    run.
    """
    if ref_para is not None:
        new_elem = copy.deepcopy(ref_para._element)

        # Strip all existing runs so we start with an empty (but formatted) para
        for r in new_elem.findall(qn('w:r')):
            new_elem.remove(r)

        # Insert before sectPr to avoid ending up after it
        body = doc.element.body
        sect_pr = body.find(qn('w:sectPr'))
        if sect_pr is not None:
            sect_pr.addprevious(new_elem)
        else:
            body.append(new_elem)

        para = doc.paragraphs[-1]
    else:
        para = doc.add_paragraph()

    run = para.add_run(f"<{tag}>")
    run.bold = True

    # Copy font size from source if available
    if ref_para is not None and ref_para.runs:
        src_size = ref_para.runs[0].font.size
        if src_size:
            run.font.size = src_size


# ---------------------------------------------------------------------------
# Public generators
# ---------------------------------------------------------------------------

def generar_plantilla_lectiune(
    tags: list[str],
    output_path: str,
    base_path: str | None = None,
) -> None:
    """
    Generate the Lectiune (cover / portada) template.

    Parameters
    ----------
    tags:
        Ordered list of tag names to insert (e.g. ``["tituloLeccion", "trimestre", ...]``).
    output_path:
        Destination .docx path.
    base_path:
        Optional path to an existing .docx.  Any ``<tag>`` paragraph found in
        that document will be used as a formatting reference for the matching
        tag in the output.
    """
    doc = Document()
    _clear_doc(doc)

    tag_map: dict = {}
    if base_path:
        base_doc = Document(base_path)
        tag_map = _build_tag_para_map(base_doc)

    doc.add_heading("LECTIUNE — PORTADA", level=1)
    for tag in tags:
        _add_tag_para(doc, tag, tag_map.get(tag))

    doc.save(output_path)


def generar_plantilla_studiu(
    plan: PlanTrimestre,
    output_path: str,
    base_path: str | None = None,
    desde_base: bool = False,
) -> None:
    """
    Generate a Studiu weekly template whose tag structure matches *plan*.

    Parameters
    ----------
    plan:
        Quarter plan defining which tags appear per day and in what order.
    output_path:
        Destination .docx path.
    base_path:
        Optional path to an existing .docx.
        - ``desde_base=False``: used as formatting reference only; a new blank
          document is created and the base paragraph styles are cloned.
        - ``desde_base=True``: the base document is copied verbatim to
          *output_path* and the tag structure is **appended** at the end.
          Requires *base_path* to be set.
    desde_base:
        When ``True`` the base document becomes the starting point (copied as-is)
        and the section-3 tags are appended to it, preserving all existing
        content and formatting.
    """
    if desde_base:
        if not base_path:
            raise ValueError("Se requiere 'base_path' cuando 'desde_base=True'.")
        shutil.copy2(base_path, output_path)
        doc = Document(output_path)
        tag_map = _build_tag_para_map(doc)

        # ── Append tag structure at the end of the copied document ───────
        doc.add_paragraph()  # visual separator
        _add_heading_safe(doc, "ENCABEZADO", level=1)
        for tag in TAGS_ENCABEZADO:
            _add_tag_para(doc, tag, tag_map.get(tag))
        doc.add_paragraph()

        for plan_dia in plan.dias:
            label_dia = DIAS_LABEL.get(plan_dia.dia, plan_dia.dia)
            _add_heading_safe(doc, label_dia.upper(), level=2)
            for tag in plan_dia.tags():
                _add_tag_para(doc, tag, tag_map.get(tag))
            doc.add_paragraph()

        doc.save(output_path)
        return

    # ── Default: generate a new blank document ───────────────────────────
    doc = Document()
    _clear_doc(doc)

    tag_map: dict = {}
    if base_path:
        base_doc = Document(base_path)
        tag_map = _build_tag_para_map(base_doc)

    # ── Style reference section ───────────────────────────────────────────
    # These paragraphs are formatting guides.  Apply the desired Word styles
    # to each one; keep them in the template.  The generation engine will
    # clone their formatting when expanding <contenidoDia> placeholders and
    # then remove the guide paragraphs from the final document.
    doc.add_heading("REFERENCIAS DE ESTILO — aplicar estilos y conservar", level=2)
    _ref_labels = {
        "titulo":     "Título de sección del día",
        "texto":      "Párrafo de texto",
        "conclusion": "Conclusión",
        "pregunta":   "Pregunta",
        "versiculo":  "Versículo de memoria",
        "referencia": "Referencia bíblica",
    }
    for tipo, desc in _ref_labels.items():
        _add_tag_para(doc, f"_ref_{tipo}", tag_map.get(f"_ref_{tipo}"))
        # Add a small inline comment so the user knows what each ref is for
        note = doc.add_paragraph(f"   ↑ {desc}")
        note.runs[0].italic = True
    doc.add_paragraph()

    # ── Header block (always present) ────────────────────────────────────
    doc.add_heading("ENCABEZADO", level=1)
    for tag in TAGS_ENCABEZADO:
        _add_tag_para(doc, tag, tag_map.get(tag))
    doc.add_paragraph()

    # One section per day
    for plan_dia in plan.dias:
        label_dia = DIAS_LABEL.get(plan_dia.dia, plan_dia.dia)
        doc.add_heading(label_dia.upper(), level=2)
        for tag in plan_dia.tags():
            _add_tag_para(doc, tag, tag_map.get(tag))
        doc.add_paragraph()

    doc.save(output_path)
