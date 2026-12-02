// Acceso a las salidas de referencia de la versión Python (herramientas/referencia/generar_referencia.py)

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
/** Casos sintéticos (en el repo). */
export const FIXTURES = join(RAIZ, 'tests', 'fixtures', 'referencia')
/** Salidas con texto de la guía (fuera del repo, en .gitignore). */
export const REFERENCIA = join(RAIZ, 'referencia')
/** Proyecto de escritorio original, si está al lado (solo lectura). */
export const ORIGINAL = process.env.LECTIUNE_ORIGINAL ?? join(RAIZ, '..', 'lectiuneAudioGhid')

export const hayReferencia = existsSync(join(REFERENCIA, 'proyecto'))
export const hayOriginal = existsSync(join(ORIGINAL, 'ediciones'))

export function leerJson<T>(ruta: string): T {
  return JSON.parse(readFileSync(ruta, 'utf-8')) as T
}

export function leerTexto(ruta: string): string {
  return readFileSync(ruta, 'utf-8')
}

export interface Casos {
  tags: { dia: string; entrada: Record<string, unknown>; normalizada?: Record<string, unknown>; tags: string[] }[]
  migracion: { version: number; entrada: Record<string, unknown>; salida: Record<string, unknown>; cambiado: boolean }[]
  fechas: {
    ajustar_a_sabado: [string, string][]
    fecha_rumano: [string, string][]
    semanas: { inicio: string; indice: number; fechas: string[] }[]
    lista_lecciones: { inicio: string; num: number; etiquetas: string[] }[]
  }
  formato_oracion: [string, string][]
  normalizar_diacriticos: [string, string][]
  parsear_referencia: [string, [string, string, string] | null][]
  detectar_citas: [string, Record<string, unknown>[]][]
}

export const casos = leerJson<Casos>(join(FIXTURES, 'casos.json'))
