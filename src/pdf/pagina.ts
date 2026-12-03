// Texto, palabras y párrafos de una página con las mismas reglas que usa PyMuPDF
import type * as mupdf from 'mupdf'

/** [x0, y0, x1, y1] en coordenadas de página (origen arriba a la izquierda). */
export type Rect = [number, number, number, number]

const OPCIONES = 'preserve-whitespace,preserve-ligatures,clip'
const ESPACIO = /^[\s ]$/

export interface TextoPagina {
  /** Como `get_text()`: cada línea terminada en salto */
  texto: string
  palabras: Rect[]
  parrafos: { rect: Rect; texto: string }[]
}

export function rectDeQuad(q: ArrayLike<number>): Rect {
  return [Math.min(q[0], q[4]), Math.min(q[1], q[3]), Math.max(q[2], q[6]), Math.max(q[5], q[7])]
}

export function leerPagina(page: mupdf.Page): TextoPagina {
  let texto = ''
  const palabras: Rect[] = []
  const parrafos: { rect: Rect; texto: string }[] = []
  let lineas: string[] = []
  let rectBloque: Rect = [0, 0, 0, 0]
  let linea = ''
  let palabra: Rect | null = null

  const cerrarPalabra = () => {
    if (palabra) palabras.push(palabra)
    palabra = null
  }

  page.toStructuredText(OPCIONES).walk({
    beginTextBlock(bbox) {
      rectBloque = [...bbox] as Rect
      lineas = []
    },
    beginLine() {
      linea = ''
    },
    onChar(c, _origen, _fuente, _tam, quad) {
      linea += c
      if (ESPACIO.test(c)) {
        cerrarPalabra()
        return
      }
      const r = rectDeQuad(quad)
      palabra = palabra
        ? [Math.min(palabra[0], r[0]), Math.min(palabra[1], r[1]), Math.max(palabra[2], r[2]), Math.max(palabra[3], r[3])]
        : r
    },
    endLine() {
      cerrarPalabra()
      lineas.push(linea)
      texto += `${linea}\n`
    },
    endTextBlock() {
      parrafos.push({ rect: rectBloque, texto: lineas.join(' ') })
    },
  })
  return { texto, palabras, parrafos }
}
