// Documento de Word abierto: paquete + parte principal + w:body, y secciones con sus
// cabeceras y pies (Section.header / Section.footer de python-docx 1.1.0).
import type { Document, Element } from '@xmldom/xmldom'
import { ErrorDocx } from './errores.ts'
import { CT, PaqueteDocx, RT } from './paquete.ts'
import { NS_R, atributoW, crearW, hijosW, parsearXml, ponerAtributoR, ponerAtributoW, primerHijoW, raiz } from './xml.ts'

export interface DocumentoWord {
  paquete: PaqueteDocx
  /** Ruta de la parte principal ("word/document.xml") */
  ruta: string
  xml: Document
  body: Element
}

export async function abrirDocumento(datos: ArrayBuffer | Uint8Array): Promise<DocumentoWord> {
  let paquete: PaqueteDocx
  let ruta: string
  try {
    paquete = await PaqueteDocx.abrir(datos)
    ruta = await paquete.partePrincipal()
  } catch {
    throw new ErrorDocx('noEsWord')
  }
  const xml = await paquete.xml(ruta)
  const body = primerHijoW(raiz(xml), 'body')
  if (!body) throw new ErrorDocx('noEsWord')
  return { paquete, ruta, xml, body }
}

/** `doc.sections`: `./w:body/w:p/w:pPr/w:sectPr | ./w:body/w:sectPr` en orden de documento. */
export function secciones(body: Element): Element[] {
  const out: Element[] = []
  for (const hijo of hijosW(body)) {
    if (hijo.localName === 'sectPr') out.push(hijo)
    else if (hijo.localName === 'p') {
      const pPr = primerHijoW(hijo, 'pPr')
      const sectPr = pPr && primerHijoW(pPr, 'sectPr')
      if (sectPr) out.push(sectPr)
    }
  }
  return out
}

export type ClaseCabecera = 'header' | 'footer'

// Elementos de w:sectPr que van detrás de headerReference/footerReference (CT_SectPr._tag_seq)
const SUCESORES_REFERENCIA = [
  'footnotePr', 'endnotePr', 'type', 'pgSz', 'pgMar', 'paperSrc', 'pgBorders', 'lnNumType', 'pgNumType',
  'cols', 'formProt', 'vAlign', 'noEndnote', 'titlePg', 'textDirection', 'bidi', 'rtlGutter', 'docGrid',
  'printerSettings', 'sectPrChange',
]

const NS_PLANTILLA_HF = [
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"',
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
  'xmlns:mo="http://schemas.microsoft.com/office/mac/office/2008/main"',
  'xmlns:mv="urn:schemas-microsoft-com:mac:vml"',
  'xmlns:o="urn:schemas-microsoft-com:office:office"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:v="urn:schemas-microsoft-com:vml"',
  'xmlns:w10="urn:schemas-microsoft-com:office:word"',
  'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"',
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml"',
  'xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing"',
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas"',
  'xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"',
  'xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk"',
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"',
].join(' ')

/** docx/templates/default-header.xml y default-footer.xml (sin los espacios entre etiquetas). */
function plantillaCabecera(clase: ClaseCabecera): string {
  const [raizHF, estilo] = clase === 'header' ? ['hdr', 'Header'] : ['ftr', 'Footer']
  return (
    `<?xml version='1.0' encoding='UTF-8' standalone='yes'?>\n` +
    `<w:${raizHF} ${NS_PLANTILLA_HF} mc:Ignorable="w14 wp14">` +
    `<w:p><w:pPr><w:pStyle w:val="${estilo}"/></w:pPr></w:p></w:${raizHF}>`
  )
}

function referenciaPorDefecto(sectPr: Element, clase: ClaseCabecera): Element | null {
  return hijosW(sectPr, `${clase}Reference`).find((e) => atributoW(e, 'type') === 'default') ?? null
}

/**
 * `_BaseHeaderFooter._get_or_add_definition` de la cabecera/pie por defecto de la sección `i`:
 * la propia; si no tiene, la heredada de la sección anterior; y si es la primera, se crea una
 * parte nueva (`/word/header{n}.xml`) con la plantilla de python-docx y se enlaza en el sectPr.
 * Devuelve el elemento raíz (w:hdr / w:ftr).
 */
export async function cabeceraOPie(
  doc: DocumentoWord,
  lista: Element[],
  i: number,
  clase: ClaseCabecera,
): Promise<Element> {
  const sectPr = lista[i]
  const rels = await doc.paquete.relaciones(doc.ruta)
  const ref = referenciaPorDefecto(sectPr, clase)
  if (ref) {
    const rId = ref.getAttributeNS(NS_R, 'id') ?? ''
    const rel = rels.porId(rId)
    if (!rel?.ruta) throw new ErrorDocx('relacionRota', { id: rId })
    return raiz(await doc.paquete.xml(rel.ruta))
  }
  if (i > 0) return cabeceraOPie(doc, lista, i - 1, clase)

  const ruta = doc.paquete.siguienteNombre((n) => `word/${clase}${n}.xml`)
  const xml = parsearXml(plantillaCabecera(clase))
  doc.paquete.ponerXml(ruta, xml)
  await doc.paquete.registrarTipo(ruta, clase === 'header' ? CT.HEADER : CT.FOOTER)
  const rId = rels.obtenerOAnadir(clase === 'header' ? RT.HEADER : RT.FOOTER, ruta)

  const nueva = crearW(doc.xml, `${clase}Reference`)
  ponerAtributoW(nueva, 'type', 'default')
  ponerAtributoR(nueva, 'id', rId)
  let sucesor: Element | null = null
  for (const nombre of SUCESORES_REFERENCIA) {
    sucesor = primerHijoW(sectPr, nombre)
    if (sucesor) break
  }
  if (sucesor) sectPr.insertBefore(nueva, sucesor)
  else sectPr.appendChild(nueva)
  return raiz(xml)
}
