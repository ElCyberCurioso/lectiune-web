// Pestaña 1: conserva solo las páginas con los encabezados de cada día (port de filtrar_pdf)
import * as mupdf from 'mupdf'
import { CADENAS_PDF_NORM, normalizarDiacriticos } from '../modelo/constantes.ts'
import { leerPagina } from './pagina.ts'

export class ErrorPdfNoValido extends Error {
  codigo = 'pdfNoValido'
}

export function abrirPdf(datos: Uint8Array): mupdf.PDFDocument {
  let pdf: mupdf.PDFDocument | null = null
  try {
    pdf = mupdf.Document.openDocument(datos, 'application/pdf').asPDF()
  } catch {
    // el mensaje de mupdf no dice nada al usuario
  }
  if (!pdf || pdf.needsPassword()) throw new ErrorPdfNoValido('pdfNoValido')
  return pdf
}

export interface Filtrado {
  /** null si ninguna página coincide */
  datos: Uint8Array | null
  /** índices desde 0 */
  conservadas: number[]
  total: number
  /** Páginas recortadas por sus marcas de corte (TrimBox) */
  recortadas: number
}

export interface OpcionesFiltrado {
  /** Recortar cada página por la línea de corte de imprenta (TrimBox) */
  recortar?: boolean
}

type Caja = [number, number, number, number]

function caja(obj: mupdf.PDFObject): Caja | null {
  if (!obj || obj.isNull() || !obj.isArray() || obj.length !== 4) return null
  const c = [0, 1, 2, 3].map((i) => obj.get(i).asNumber())
  if (c.some((n) => !Number.isFinite(n))) return null
  // Normalizada: [x0, y0, x1, y1] con x0 < x1 e y0 < y1
  return [Math.min(c[0], c[2]), Math.min(c[1], c[3]), Math.max(c[0], c[2]), Math.max(c[1], c[3])]
}

/**
 * Deja la página del tamaño final tras el corte de imprenta: MediaBox y CropBox pasan a ser la
 * TrimBox (la línea que marcan las marcas de corte), y se quitan sangrado y marcas. Solo si la
 * TrimBox existe, tiene tamaño y queda dentro de la página.
 */
export function recortarPagina(doc: mupdf.PDFDocument, i: number): boolean {
  const pagina = doc.findPage(i)
  const trim = caja(pagina.get('TrimBox'))
  const media = caja(pagina.getInheritable('MediaBox'))
  if (!trim || !media) return false
  const margen = 0.5
  const dentro = trim[0] >= media[0] - margen && trim[1] >= media[1] - margen && trim[2] <= media[2] + margen && trim[3] <= media[3] + margen
  const menor = trim[2] - trim[0] < media[2] - media[0] - margen || trim[3] - trim[1] < media[3] - media[1] - margen
  if (!dentro || !menor || trim[2] - trim[0] < 36 || trim[3] - trim[1] < 36) return false
  for (const clave of ['MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox']) {
    const array = doc.newArray()
    for (const n of trim) array.push(n)
    pagina.put(clave, array)
  }
  return true
}

export function filtrarPdf(
  datos: Uint8Array,
  progreso?: (hecho: number, total: number) => void,
  opciones: OpcionesFiltrado = {},
): Filtrado {
  const doc = abrirPdf(datos)
  const total = doc.countPages()
  const conservadas: number[] = []
  for (let i = 0; i < total; i++) {
    // mupdf extrae algunos espacios como U+00A0
    const texto = normalizarDiacriticos(leerPagina(doc.loadPage(i)).texto.replaceAll(' ', ' '))
    if (CADENAS_PDF_NORM.some((c) => texto.includes(c))) conservadas.push(i)
    progreso?.(i + 1, total)
  }
  if (!conservadas.length) return { datos: null, conservadas, total, recortadas: 0 }
  doc.rearrangePages(conservadas)
  let recortadas = 0
  if (opciones.recortar) {
    for (let i = 0; i < conservadas.length; i++) if (recortarPagina(doc, i)) recortadas++
  }
  return { datos: doc.saveToBuffer('garbage=3,compress').asUint8Array().slice(), conservadas, total, recortadas }
}
