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

/** Línea de texto con el tipo de letra de su primer carácter visible. */
export interface LineaPdf {
  t: string
  /** Sin el prefijo del subconjunto ("ABCDEF+") */
  fuente: string
  tam: number
  negrita: boolean
  cursiva: boolean
  x: number
  y: number
  /**
   * Formato de cada carácter de `t` (misma longitud): "0" normal, "1" negrita, "2" cursiva,
   * "3" las dos. Seminegrita no cuenta como negrita (es la letra base de las preguntas).
   */
  estilos?: string
}

/** Negrita (sin contar seminegrita) y cursiva de una fuente, como dígito de `LineaPdf.estilos`. */
export function estiloFuente(f: mupdf.Font): string {
  const nombre = f.getName().replace(/^[A-Z]{6}\+/, '')
  const negrita = (f.isBold() || /bold|black|heavy/i.test(nombre)) && !/semi|demi/i.test(nombre)
  const cursiva = f.isItalic() || /ital|oblique|It$/i.test(nombre)
  return String((negrita ? 1 : 0) + (cursiva ? 2 : 0))
}

export type BloquePdf = LineaPdf[]

/**
 * Bloques de texto con fuentes. Los caracteres repetidos en la misma posición (texto
 * sobreimpreso que algunos maquetadores dejan duplicado) solo cuentan una vez.
 */
export function leerBloques(page: mupdf.Page): BloquePdf[] {
  const bloques: BloquePdf[] = []
  const vistos = new Set<string>()
  let linea: LineaPdf | null = null
  let letras: { c: string; repetida: boolean; e: string }[] = []
  page.toStructuredText('preserve-whitespace').walk({
    beginTextBlock() {
      bloques.push([])
    },
    beginLine(bbox) {
      linea = { t: '', fuente: '', tam: 0, negrita: false, cursiva: false, x: bbox[0], y: bbox[1], estilos: '' }
      letras = []
    },
    onChar(c, origen, fuente, tam) {
      if (!linea) return
      const clave = `${c}|${Math.round(origen[0] * 2)}|${Math.round(origen[1] * 2)}`
      letras.push({ c, repetida: vistos.has(clave), e: estiloFuente(fuente) })
      vistos.add(clave)
      if (!linea.fuente && !ESPACIO.test(c)) {
        linea.fuente = fuente.getName().replace(/^[A-Z]{6}\+/, '')
        linea.tam = Math.round(tam * 10) / 10
        linea.negrita = fuente.isBold()
        linea.cursiva = fuente.isItalic()
      }
    },
    endLine() {
      if (!linea) return
      // Solo se quitan tramos repetidos (palabras sobreimpresas); una letra suelta en la misma
      // posición puede ser legítima (la "i" de la ligadura "fi" seguida de otra "i")
      let i = 0
      while (i < letras.length) {
        let j = i
        while (j < letras.length && letras[j].repetida) j++
        if (j - i >= 3) i = j
        else {
          linea.t += letras[i].c
          linea.estilos += letras[i].e.repeat(letras[i].c.length)
          i++
        }
      }
      if (linea.fuente && linea.t.trim()) bloques.at(-1)?.push(linea)
      linea = null
    },
  })
  return bloques.filter((b) => b.length)
}
