// Descarga de capítulos: memoria → IndexedDB → red. Solo se guarda lo que se consulta.
import { clear, createStore, get, set } from 'idb-keyval'
import { extraerVersiculos, type DocumentoHtml } from './parser.ts'
import { parsearRango } from './referencia.ts'

export type Capitulo = Record<number, string>

const URL_BASE = 'https://biblia.resursecrestine.ro'
const ESPERA_MS = 20_000
const memoria = new Map<string, Promise<Capitulo>>()
let almacen: ReturnType<typeof createStore> | null = null

const base = () => (almacen ??= createStore('lectiune-biblia', 'capitulos'))

async function leerCache(clave: string): Promise<Capitulo | null> {
  try {
    return (await get<Capitulo>(clave, base())) ?? null
  } catch {
    return null
  }
}

async function descargarCapitulo(slug: string, cap: number): Promise<Capitulo> {
  const clave = `${slug}_${cap}`
  const guardado = await leerCache(clave)
  if (guardado) return guardado
  const r = await fetch(`${URL_BASE}/${slug}/${cap}`, { signal: AbortSignal.timeout(ESPERA_MS) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html')
  const versiculos = extraerVersiculos(doc as unknown as DocumentoHtml)
  if (!Object.keys(versiculos).length) throw new Error(`${slug} ${cap}: sin versículos`)
  try {
    await set(clave, versiculos, base())
  } catch {
    // la caché es un extra
  }
  return versiculos
}

/** Olvida los capítulos descargados (memoria e IndexedDB). */
export async function vaciarCache(): Promise<void> {
  memoria.clear()
  await clear(base())
}

export function obtenerCapitulo(slug: string, capitulo: string | number): Promise<Capitulo> {
  const cap = Number(capitulo)
  const clave = `${slug}_${cap}`
  let p = memoria.get(clave)
  if (!p) {
    p = descargarCapitulo(slug, cap)
    memoria.set(clave, p)
    p.catch(() => memoria.delete(clave)) // los fallos se pueden reintentar
  }
  return p
}

export async function contarVersiculos(slug: string, capitulo: string | number): Promise<number> {
  return Math.max(0, ...Object.keys(await obtenerCapitulo(slug, capitulo)).map(Number))
}

/** Rango de todo el capítulo ("1-25"). */
export function rangoCompleto(capitulo: Capitulo): string {
  return `1-${Math.max(0, ...Object.keys(capitulo).map(Number))}`
}

/** "n texto" por línea para los versículos del rango que existan. */
export function textoVersiculos(capitulo: Capitulo, rango: string): string {
  return parsearRango(rango)
    .filter((n) => capitulo[n] !== undefined)
    .map((n) => `${n} ${capitulo[n]}`)
    .join('\n')
}
