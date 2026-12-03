// Referencias y rangos de versículos (port de lectiune/biblia.py)
import { ALIAS_LIBROS, CAPITULOS_POR_LIBRO, LIBROS_BIBLIA } from '../modelo/constantes.ts'
import { ESPACIO_PY, stripPython } from '../modelo/python.ts'

const RE_ESPACIOS = new RegExp(`${ESPACIO_PY}+`, 'gu')
// "Libro Capítulo" (el espacio es opcional); el nombre termina en carácter no numérico ni espacio
const RE_LIBRO_CAPITULO = new RegExp(`^(.*?[^\\p{Nd}\\s])${ESPACIO_PY}*([0-9]+)${ESPACIO_PY}*$`, 'u')
/** Tope de un tramo "a-b" (el capítulo más largo tiene 176 versículos). */
const MAX_VERSICULO = 300

/** Minúsculas, sin diacríticos y con los espacios colapsados. */
export function normalizar(texto: string): string {
  return stripPython(texto.normalize('NFKD').replace(/\p{Mn}/gu, '').replace(RE_ESPACIOS, ' ')).toLowerCase()
}

const NORM_A_SLUG = new Map<string, string>()
for (const [nombre, slug] of LIBROS_BIBLIA) {
  NORM_A_SLUG.set(normalizar(nombre), slug)
  NORM_A_SLUG.set(normalizar(slug.replaceAll('-', ' ')), slug)
}
for (const [alias, slug] of Object.entries(ALIAS_LIBROS)) NORM_A_SLUG.set(normalizar(alias), slug)

export const nombreDeSlug = (slug: string): string => LIBROS_BIBLIA.find(([, s]) => s === slug)?.[0] ?? ''
export const slugDeNombre = (nombre: string): string => LIBROS_BIBLIA.find(([n]) => n === nombre)?.[1] ?? ''

export interface Referencia {
  slug: string
  capitulo: string
  rango: string
}

/** "Geneza 1:1", "1 Corinteni 13:4-7" → slug, capítulo y rango; `null` si no se reconoce. */
export function parsearReferenciaBiblica(texto: string): Referencia | null {
  const t = stripPython(texto ?? '')
  const dosPuntos = t.lastIndexOf(':')
  if (dosPuntos < 0) return null
  const rango = stripPython(t.slice(dosPuntos + 1))
  if (!rango) return null
  const m = RE_LIBRO_CAPITULO.exec(stripPython(t.slice(0, dosPuntos)))
  if (!m) return null
  const slug = NORM_A_SLUG.get(normalizar(stripPython(m[1])))
  return slug ? { slug, capitulo: m[2], rango } : null
}

/**
 * Como `parsearReferenciaBiblica`, pero también admite el capítulo entero ("Ioan 2" o "Ioan 2:"):
 * entonces `rango` queda vacío.
 */
export function parsearReferenciaOCapitulo(texto: string): Referencia | null {
  const r = parsearReferenciaBiblica(texto)
  if (r) return r
  const m = RE_LIBRO_CAPITULO.exec(stripPython(stripPython(texto ?? '').replace(/:$/, '')))
  if (!m) return null
  const slug = NORM_A_SLUG.get(normalizar(stripPython(m[1])))
  const capitulo = Number(m[2])
  if (!slug || capitulo < 1 || capitulo > (CAPITULOS_POR_LIBRO[slug] ?? 0)) return null
  return { slug, capitulo: String(capitulo), rango: '' }
}

/** "1-10,14,17" → [1, …, 10, 14, 17] (sin repetidos y ordenados; lo ilegible se ignora). */
export function parsearRango(rango: string): number[] {
  const numeros = new Set<number>()
  const numero = (s: string) => (/^[+-]?[0-9]+$/.test(s) ? Number(s) : null)
  for (const parte of rango.replaceAll(' ', '').split(',')) {
    if (!parte) continue
    const guion = parte.indexOf('-')
    if (guion >= 0) {
      const inicio = numero(parte.slice(0, guion))
      const fin = numero(parte.slice(guion + 1))
      if (inicio === null || fin === null) continue
      for (let n = inicio; n <= Math.min(fin, MAX_VERSICULO); n++) numeros.add(n)
    } else {
      const n = numero(parte)
      if (n !== null) numeros.add(n)
    }
  }
  return [...numeros].sort((a, b) => a - b)
}
