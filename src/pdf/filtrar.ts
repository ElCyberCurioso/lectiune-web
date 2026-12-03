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
}

export function filtrarPdf(datos: Uint8Array, progreso?: (hecho: number, total: number) => void): Filtrado {
  const doc = abrirPdf(datos)
  const total = doc.countPages()
  const conservadas: number[] = []
  for (let i = 0; i < total; i++) {
    // mupdf extrae algunos espacios como U+00A0
    const texto = normalizarDiacriticos(leerPagina(doc.loadPage(i)).texto.replaceAll(' ', ' '))
    if (CADENAS_PDF_NORM.some((c) => texto.includes(c))) conservadas.push(i)
    progreso?.(i + 1, total)
  }
  if (!conservadas.length) return { datos: null, conservadas, total }
  doc.rearrangePages(conservadas)
  return { datos: doc.saveToBuffer('garbage=3,compress').asUint8Array().slice(), conservadas, total }
}
