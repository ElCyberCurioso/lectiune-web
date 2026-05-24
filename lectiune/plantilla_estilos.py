"""Generador de la plantilla de estilos.

La plantilla contiene un párrafo ``<_ref_tipo>`` por cada tipo de contenido
(título, texto, conclusión, pregunta, versículo, referencia).  El usuario
aplica los formatos de Word deseados a cada uno; en la sección 4 esos
formatos se clonan al volcar el texto.
"""
from __future__ import annotations

from docx import Document
from docx.shared import Pt, RGBColor


# (tipo, descripcion, font_pt, bold)
# Solo formato directo — sin estilos nombrados. Garantiza portabilidad
# cuando la plantilla destino no tiene definidos "Heading 2", "Quote", etc.
_TIPOS_ESTILOS = [
    ("titulo",     "Título de sección del día",  14, True),
    ("texto",      "Párrafo de texto",           11, False),
    ("conclusion", "Conclusión del día",         11, False),
    ("pregunta",   "Pregunta",                   11, True),
    ("versiculo",  "Versículo de memoria",       12, False),
    ("referencia", "Referencia bíblica",         10, True),
]


def generar_plantilla_estilos(output_path: str) -> None:
    """Crea un .docx con un párrafo ``<_ref_tipo>`` por tipo de contenido."""
    doc = Document()

    for p in list(doc.paragraphs):
        p._element.getparent().remove(p._element)

    head = doc.add_paragraph()
    r = head.add_run(
        "PLANTILLA DE ESTILOS — aplique el formato deseado a cada <_ref_*>"
    )
    r.bold = True
    r.font.size = Pt(13)

    sub = doc.add_paragraph()
    sr = sub.add_run(
        "Cada párrafo <_ref_tipo> es la referencia de formato para los "
        "tags de ese tipo. Modifique fuente, tamaño, color, negrita, "
        "cursiva, alineación, interlineado, etc. Aplique formato DIRECTO "
        "(no use estilos nombrados como 'Título 2' salvo que también "
        "existan en la plantilla studiu). NO renombre los tags."
    )
    sr.italic = True
    sr.font.size = Pt(9)
    sr.font.color.rgb = RGBColor(0x66, 0x66, 0x66)

    doc.add_paragraph()

    for tipo, descripcion, size, bold in _TIPOS_ESTILOS:
        p = doc.add_paragraph()
        run = p.add_run(f"<_ref_{tipo}>")
        run.bold = bold
        run.font.size = Pt(size)

        note = doc.add_paragraph()
        n = note.add_run(f"   ↑ {descripcion}")
        n.italic = True
        n.font.size = Pt(8)
        n.font.color.rgb = RGBColor(0xAA, 0xAA, 0xAA)

        doc.add_paragraph()

    doc.save(output_path)
