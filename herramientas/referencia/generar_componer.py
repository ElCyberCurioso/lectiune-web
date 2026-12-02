"""Caso sintético de docxcompose para comprobar el puerto de la unión de documentos.

Crea con python-docx tres documentos inventados que usan lo que las plantillas reales no
tocan (numeraciones que se reinician, estilos con otro id pero el mismo nombre, estilos que
faltan en el maestro, imágenes repetidas y nuevas, hipervínculos, marcadores, tablas y varias
secciones) y los une con docxcompose igual que el paso 2 (salto de página + append).

Uso, desde la raíz de lectiune-web:

    ..\\lectiuneAudioGhid\\venv\\Scripts\\python.exe -B herramientas\\referencia\\generar_componer.py

Salida: tests/fixtures/componer/{maestro,anexo1,anexo2,compuesto}.docx (sin contenido real: se suben).
"""
from __future__ import annotations

import io
import struct
import sys
import zlib
from pathlib import Path

sys.dont_write_bytecode = True

from docx import Document  # noqa: E402
from docx.enum.section import WD_ORIENT, WD_SECTION  # noqa: E402
from docx.opc.constants import RELATIONSHIP_TYPE as RT  # noqa: E402
from docx.oxml import OxmlElement  # noqa: E402
from docx.oxml.ns import qn  # noqa: E402
from docx.shared import Cm  # noqa: E402
from docxcompose.composer import Composer  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
SALIDA = REPO / "tests" / "fixtures" / "componer"


def png(r: int, g: int, b: int) -> bytes:
    """PNG de 1x1 píxel del color dado."""
    def trozo(tipo: bytes, datos: bytes) -> bytes:
        return struct.pack(">I", len(datos)) + tipo + datos + struct.pack(">I", zlib.crc32(tipo + datos))
    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes([0, r, g, b]))
    return b"\x89PNG\r\n\x1a\n" + trozo(b"IHDR", ihdr) + trozo(b"IDAT", idat) + trozo(b"IEND", b"")


ROJO = png(200, 30, 30)
AZUL = png(30, 30, 200)


def marcador(parrafo, nombre: str, id_: int) -> None:
    inicio = OxmlElement("w:bookmarkStart")
    inicio.set(qn("w:id"), str(id_))
    inicio.set(qn("w:name"), nombre)
    fin = OxmlElement("w:bookmarkEnd")
    fin.set(qn("w:id"), str(id_))
    parrafo._p.insert(1 if parrafo._p.pPr is not None else 0, inicio)
    parrafo._p.append(fin)


def hipervinculo(doc, parrafo, url: str, texto: str) -> None:
    rid = doc.part.relate_to(url, RT.HYPERLINK, is_external=True)
    h = OxmlElement("w:hyperlink")
    h.set(qn("r:id"), rid)
    r = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = texto
    r.append(t)
    h.append(r)
    parrafo._p.append(h)


def cambiar_id_estilo(doc, viejo: str, nuevo: str) -> None:
    """Simula una plantilla en otro idioma: mismo nombre de estilo, otro styleId."""
    estilo = doc.styles.element.get_by_id(viejo)
    estilo.set(qn("w:styleId"), nuevo)
    for el in doc.element.body.iter(qn("w:pStyle")):
        if el.get(qn("w:val")) == viejo:
            el.set(qn("w:val"), nuevo)


def maestro() -> Document:
    doc = Document()
    doc.add_heading("Portada sintética", 0)
    p = doc.add_paragraph("Párrafo con marcador y enlace: ")
    marcador(p, "inicio", 0)
    hipervinculo(doc, p, "https://example.org/uno", "uno")
    doc.add_paragraph("Primero", style="List Number")
    doc.add_paragraph("Segundo", style="List Number")
    doc.add_paragraph("Viñeta", style="List Bullet")
    doc.add_picture(io.BytesIO(ROJO), width=Cm(1))
    return doc


def anexo1() -> Document:
    doc = Document()
    doc.add_heading("Anexo uno", 1)
    p = doc.add_paragraph("Enlace repetido y otro nuevo: ")
    marcador(p, "anexo1", 0)
    hipervinculo(doc, p, "https://example.org/uno", "uno")
    hipervinculo(doc, p, "https://example.org/dos", "dos")
    doc.add_paragraph("Uno otra vez", style="List Number")
    doc.add_paragraph("Dos otra vez", style="List Number")
    doc.add_paragraph("Más viñetas", style="List Bullet")
    # Estilo propio que el maestro no tiene, con estilo de carácter enlazado
    estilos = doc.styles
    propio = estilos.add_style("Estilo Propio", 1)
    propio.base_style = estilos["Normal"]
    caracter = estilos.add_style("Estilo Propio Car", 2)
    enlace = OxmlElement("w:link")
    enlace.set(qn("w:val"), caracter.style_id)
    propio.element.append(enlace)
    doc.add_paragraph("Con estilo propio", style="Estilo Propio")
    # Mismo nombre, otro id
    doc.add_paragraph("Cita", style="Quote")
    cambiar_id_estilo(doc, "Quote", "Cita")
    # Imagen repetida (se reutiliza) y otra nueva
    doc.add_picture(io.BytesIO(ROJO), width=Cm(1))
    doc.add_picture(io.BytesIO(AZUL), width=Cm(1))
    tabla = doc.add_table(rows=2, cols=2, style="Light Grid Accent 1")
    tabla.cell(0, 0).text = "a"
    tabla.cell(1, 1).text = "d"
    return doc


def anexo2() -> Document:
    doc = Document()
    doc.add_paragraph("Anexo dos, primera sección", style="List Number")
    doc.sections[0].header.paragraphs[0].text = "Cabecera del anexo"
    seccion = doc.add_section(WD_SECTION.NEW_PAGE)
    seccion.orientation = WD_ORIENT.LANDSCAPE
    seccion.page_width, seccion.page_height = seccion.page_height, seccion.page_width
    p = doc.add_paragraph("Segunda sección apaisada")
    marcador(p, "anexo2", 0)
    doc.add_picture(io.BytesIO(AZUL), width=Cm(1))
    return doc


def main() -> None:
    SALIDA.mkdir(parents=True, exist_ok=True)
    rutas = {}
    for nombre, crear in (("maestro", maestro), ("anexo1", anexo1), ("anexo2", anexo2)):
        rutas[nombre] = SALIDA / f"{nombre}.docx"
        crear().save(rutas[nombre])

    doc = Document(rutas["maestro"])
    composer = Composer(doc)
    for nombre in ("anexo1", "anexo2"):
        doc.add_page_break()
        composer.append(Document(rutas[nombre]))
    composer.save(SALIDA / "compuesto.docx")
    print("Escrito en", SALIDA)


if __name__ == "__main__":
    main()
