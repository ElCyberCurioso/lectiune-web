// Detección de citas bíblicas en un texto (port de lectiune/referencias.py)
import { nombreDeSlug, normalizar } from '../biblia/referencia.ts'
import { ALIAS_LIBROS, CAPITULOS_POR_LIBRO, LIBROS_BIBLIA } from '../modelo/constantes.ts'
import { ESPACIO_PY } from '../modelo/python.ts'

export interface Referencia {
  slug: string
  capitulo: number
  /** Vacío: capítulo entero */
  rango: string
}

export interface Aparicion {
  referencia: Referencia
  /** Literal a localizar en la página */
  textoOriginal: string
  /** índice desde 0 */
  pagina: number
  /** Cita completa cuando el literal es una continuación ("17:5" de "Matei 3:17; 17:5") */
  contexto: string
}

export const clave = (r: Referencia): string => `${r.slug}|${r.capitulo}|${r.rango}`

export function etiqueta(r: Referencia): string {
  const nombre = nombreDeSlug(r.slug) || r.slug
  return r.rango ? `${nombre} ${r.capitulo}:${r.rango}` : `${nombre} ${r.capitulo}`
}

// Los nombres largos primero para que "1 Ioan" gane a "Ioan"
const NOMBRES = [...LIBROS_BIBLIA.map(([n]) => n), ...Object.keys(ALIAS_LIBROS)].sort((a, b) => b.length - a.length)
const ALTERNATIVA = NOMBRES.join('|')
const NORM_A_SLUG = new Map<string, string>([
  ...LIBROS_BIBLIA.map(([n, s]) => [normalizar(n), s] as [string, string]),
  ...Object.entries(ALIAS_LIBROS).map(([a, s]) => [normalizar(a), s] as [string, string]),
])

const S = `${ESPACIO_PY}*`
const PALABRA = '[\\p{L}\\p{N}_]'
const D = '[0-9]'
const RANGO = `${D}{1,3}(?:${S}[-–,]${S}${D}{1,3})*`
const GRUPO = `${D}{1,3}${S}[:.]${S}${RANGO}`
const CONTINUACION = `(?:${S}(?:;|(?<!${PALABRA})și(?!${PALABRA}))${S}${GRUPO})*`

const RE_REFERENCIA = new RegExp(`(?<!${PALABRA})(${ALTERNATIVA})${S}(${GRUPO}${CONTINUACION})`, 'giu')
// Capítulo entero: el número en la misma línea que el nombre
const RE_CAPITULO = new RegExp(`(?<!${PALABRA})(${ALTERNATIVA})[ \\t]*(${D}{1,3})(?!${S}[:.]?${S}${D})`, 'giu')
const RE_GRUPO = new RegExp(`(${D}{1,3})${S}[:.]${S}(${RANGO})`, 'gu')

const limpiarRango = (rango: string) => rango.replace(new RegExp(`${ESPACIO_PY}+`, 'gu'), '').replaceAll('–', '-')

export function detectarEnTexto(texto: string, pagina = 0): Aparicion[] {
  return detectarConPosicion(texto, pagina).map(({ posicion: _, ...a }) => a)
}

/** Referencias en el orden en que aparecen en el texto. */
export function referenciasEnOrden(texto: string): Referencia[] {
  return detectarConPosicion(texto, 0)
    .sort((a, b) => a.posicion - b.posicion)
    .map((a) => a.referencia)
}

function detectarConPosicion(texto: string, pagina: number): (Aparicion & { posicion: number })[] {
  const encontradas: (Aparicion & { posicion: number })[] = []
  const tramos: [number, number][] = []

  for (const m of texto.matchAll(RE_REFERENCIA)) {
    const slug = NORM_A_SLUG.get(normalizar(m[1]))
    if (!slug) continue
    tramos.push([m.index, m.index + m[0].length])
    const bloque = m[2]
    const inicioBloque = m[0].length - bloque.length
    let primero = true
    for (const g of bloque.matchAll(RE_GRUPO)) {
      encontradas.push({
        referencia: { slug, capitulo: Number(g[1]), rango: limpiarRango(g[2]) },
        textoOriginal: primero ? m[0].slice(0, inicioBloque + g.index + g[0].length) : g[0],
        contexto: primero ? '' : m[0],
        pagina,
        posicion: m.index + inicioBloque + g.index,
      })
      primero = false
    }
  }

  for (const m of texto.matchAll(RE_CAPITULO)) {
    if (tramos.some(([a, b]) => a <= m.index && m.index < b)) continue
    const slug = NORM_A_SLUG.get(normalizar(m[1]))
    if (!slug) continue
    const capitulo = Number(m[2])
    if (capitulo < 1 || capitulo > (CAPITULOS_POR_LIBRO[slug] ?? 0)) continue
    encontradas.push({ referencia: { slug, capitulo, rango: '' }, textoOriginal: m[0], contexto: '', pagina, posicion: m.index })
  }
  return encontradas
}
