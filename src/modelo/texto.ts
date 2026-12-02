// Títulos a formato oración (port de lectiune/texto.py: a_formato_oracion).
//
// Las clases de caracteres imitan las de `re` de Python con cadenas Unicode:
//   \s  → ESPACIO (str.isspace: incluye \x1c-\x1f y \x85, no incluye ﻿, al revés que JS)
//   \w  → [\p{L}\p{N}_]   ·   [^\W\d_] → [\p{L}\p{Nl}\p{No}]
//   \b  → lookbehind/lookahead con \w (el \b de JS solo entiende ASCII)

import { LIBROS_BIBLIA, normalizarDiacriticos } from './constantes.ts'

const ESPACIO = '[\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]'
const LETRA = '[\\p{L}\\p{Nl}\\p{No}]'
const NO_PALABRA_ANTES = '(?<![\\p{L}\\p{N}_])'
const NO_PALABRA_DESPUES = '(?![\\p{L}\\p{N}_])'

const RE_ESPACIOS = new RegExp(`${ESPACIO}+`, 'gu')
const RE_BORDES = new RegExp(`^${ESPACIO}+|${ESPACIO}+$`, 'gu')

/** Nombres propios de varias palabras: se restauran antes que las palabras sueltas. */
const FRASES_PROPIAS: string[] = [
  'Duhul Sfânt', 'Vechiul Testament', 'Noul Testament',
  'Isus Hristos', 'Iisus Hristos', 'Marea Luptă', 'Sfânta Scriptură',
  'Sfintele Scripturi', 'Fiul Omului', 'Împărăția lui Dumnezeu',
]

/** Palabras sueltas que conservan la mayúscula inicial. */
const PALABRAS_PROPIAS: string[] = [
  'Dumnezeu', 'Domnul', 'Domnului', 'Isus', 'Iisus', 'Hristos', 'Cristos',
  'Iehova', 'Mesia', 'Duhul', 'Tatăl', 'Fiul', 'Biblia', 'Scriptura',
  'Evanghelia', 'Israel', 'Israelul', 'Ierusalim', 'Egipt', 'Babilon',
  'Iuda', 'Sion', 'Golgota', 'Sinai', 'Betleem', 'Nazaret',
  'Moise', 'Avraam', 'David', 'Solomon', 'Ilie', 'Elisei', 'Pavel', 'Petru',
  'Ioan', 'Maria', 'Adam', 'Eva', 'Noe', 'Iosif', 'Iacov', 'Daniel', 'Ellen',
  'White', 'Satana', 'Lucifer',
]

/** Libros que coinciden con palabras comunes rumanas: no se capitalizan. */
const LIBROS_AMBIGUOS = new Set(['mica', 'tit', 'rut', 'iov', 'amos'])

for (const [nombre] of LIBROS_BIBLIA) {
  if (LIBROS_AMBIGUOS.has(normalizarDiacriticos(nombre.toLowerCase()))) continue
  if (nombre.includes(' ')) FRASES_PROPIAS.push(nombre)
  else PALABRAS_PROPIAS.push(nombre)
}

/** Clave normalizada (sin distinguir cedilla/coma) → forma correcta. La última gana, como en el dict. */
const MAPA_PALABRAS = new Map(PALABRAS_PROPIAS.map((p) => [normalizarDiacriticos(p.toLowerCase()), p]))

const VARIANTES_LETRA: Readonly<Record<string, string>> = { 'ș': '[șş]', 'ş': '[șş]', 'ț': '[țţ]', 'ţ': '[țţ]' }

function escaparRegex(c: string): string {
  return c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

/** Patrón que localiza `frase` sin importar la variante de diacríticos. */
function patronFrase(frase: string): RegExp {
  const partes = [...frase.toLowerCase()].map((c) =>
    c === ' ' ? `${ESPACIO}+` : (VARIANTES_LETRA[c] ?? escaparRegex(c)),
  )
  return new RegExp(NO_PALABRA_ANTES + partes.join('') + NO_PALABRA_DESPUES, 'giu')
}

const PATRONES_FRASE: [RegExp, string][] = FRASES_PROPIAS.map((f) => [patronFrase(f), f])
const RE_PALABRA = new RegExp(`${LETRA}+`, 'gu')
/** Inicio de oración: principio del texto o tras . ! ? … : ; y espacio. */
const RE_INICIO_ORACION = new RegExp(`(^|[.!?…:;]${ESPACIO}+)(${LETRA})`, 'gu')

function restaurarNombresPropios(texto: string): string {
  for (const [patron, frase] of PATRONES_FRASE) texto = texto.replace(patron, () => frase)
  return texto.replace(RE_PALABRA, (p) => MAPA_PALABRAS.get(normalizarDiacriticos(p.toLowerCase())) ?? p)
}

/**
 * Convierte un título a formato oración: "DARUL \nPROFEȚIEI" → "Darul profeției".
 * Une los saltos de línea, pasa a minúsculas, restaura los nombres propios conocidos
 * y pone en mayúscula la primera letra de cada oración.
 */
export function aFormatoOracion(texto: string | null | undefined): string {
  const limpio = (texto ?? '').replace(RE_ESPACIOS, ' ').replace(RE_BORDES, '')
  if (!limpio) return ''
  const base = restaurarNombresPropios(limpio.toLowerCase())
  return base.replace(RE_INICIO_ORACION, (_m, antes: string, letra: string) => antes + letra.toUpperCase())
}
