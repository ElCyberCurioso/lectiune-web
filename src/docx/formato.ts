// Formato de palabras en Word: negrita y cursiva de las marcas de los campos (modelo/formato.ts)
// y la referencia del versículo de la semana en su propia línea, alineada a la derecha.
import type { Document, Element } from '@xmldom/xmldom'
import { trozosCentinelas, type Trozo } from '../modelo/formato.ts'
import { parrafosParaSustituir, ponerTextoRun, runs, textoParrafo, textoRun } from './parrafos.ts'
import { crearW, documentoDe, hijosW, insertarAntes, ponerAtributoW } from './xml.ts'

// Orden de los hijos de w:rPr y w:pPr según el esquema (los que no están, al final)
const ORDEN_RPR = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline',
  'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern',
  'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em',
  'lang', 'eastAsianLayout', 'specVanish', 'oMath']
const ORDEN_PPR = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr',
  'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct',
  'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind',
  'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment',
  'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange']

/** Pone (sustituyendo el que hubiera) el hijo `nombre` en su sitio según `orden`. */
function ponerHijo(padre: Element, nombre: string, orden: string[]): Element {
  for (const viejo of hijosW(padre, nombre)) padre.removeChild(viejo)
  const nuevo = crearW(documentoDe(padre), nombre)
  const pos = orden.indexOf(nombre)
  const ref = hijosW(padre).find((h) => {
    const i = orden.indexOf(h.localName ?? '')
    return i < 0 || i > pos
  })
  padre.insertBefore(nuevo, ref ?? null)
  return nuevo
}

/** Copia de `base` (o un w:rPr nuevo) con negrita y/o cursiva. Sin formato, `base` tal cual. */
export function rPrConFormato(doc: Document, base: Element | null, t: Pick<Trozo, 'negrita' | 'cursiva'>): Element | null {
  if (!t.negrita && !t.cursiva) return base
  const rPr = base ? (base.cloneNode(true) as Element) : crearW(doc, 'rPr')
  if (t.negrita) for (const n of ['b', 'bCs']) ponerHijo(rPr, n, ORDEN_RPR)
  if (t.cursiva) for (const n of ['i', 'iCs']) ponerHijo(rPr, n, ORDEN_RPR)
  return rPr
}

/** Parte los runs con centinelas de formato en un run por trozo (mismo formato de base). */
export function aplicarCentinelas(contenedor: Element): void {
  for (const p of parrafosParaSustituir(contenedor)) {
    for (const r of runs(p)) {
      const texto = textoRun(r)
      if (!/[]/.test(texto)) continue
      const base = hijosW(r, 'rPr')[0] ?? null
      const doc = documentoDe(r)
      for (const t of trozosCentinelas(texto)) {
        const nuevo = crearW(doc, 'r')
        const rPr = rPrConFormato(doc, base, t)
        if (rPr) nuevo.appendChild(rPr === base ? rPr.cloneNode(true) : rPr)
        ponerTextoRun(nuevo, t.texto)
        insertarAntes(r, nuevo)
      }
      p.removeChild(r)
    }
  }
}

/**
 * Versículo de la semana ("„<versiculoLeccion>” <referencia>."): la referencia pasa a un párrafo
 * propio, alineado a la derecha y unido al del versículo (no se separan entre páginas).
 * Devuelve cuántos párrafos se partieron.
 */
export function referenciaAparte(body: Element, versiculos: { versiculo: string; referencia: string }[]): number {
  let n = 0
  const usados = new Set<Element>()
  for (const { versiculo, referencia } of versiculos) {
    const v = versiculo.trim()
    const ref = referencia.trim()
    if (!v || !ref) continue
    const p = parrafosParaSustituir(body).find((x) => {
      if (usados.has(x)) return false
      const t = textoParrafo(x)
      return t.includes(v) && t.lastIndexOf(ref) > t.indexOf(v) + v.length - 1
    })
    if (!p) continue
    usados.add(p)
    const corte = textoParrafo(p).lastIndexOf(ref)
    if (partirParrafo(p, corte)) n++
  }
  return n
}

/** Mueve a un párrafo nuevo (alineado a la derecha) todo lo que hay desde el carácter `corte`. */
function partirParrafo(p: Element, corte: number): boolean {
  const lista = runs(p)
  let pos = 0
  let desde: Element | null = null
  for (const r of lista) {
    const t = textoRun(r)
    if (corte <= pos) {
      desde = r
      break
    }
    if (corte < pos + t.length) {
      const resto = r.cloneNode(true) as Element
      ponerTextoRun(r, t.slice(0, corte - pos))
      ponerTextoRun(resto, t.slice(corte - pos))
      r.parentNode!.insertBefore(resto, r.nextSibling)
      desde = resto
      break
    }
    pos += t.length
  }
  if (!desde || desde.parentNode !== p) return false

  const doc = documentoDe(p)
  const nuevo = crearW(doc, 'p')
  const pPr = hijosW(p, 'pPr')[0]
  const pPrNuevo = pPr ? (pPr.cloneNode(true) as Element) : crearW(doc, 'pPr')
  for (const n of ['numPr']) for (const x of hijosW(pPrNuevo, n)) pPrNuevo.removeChild(x)
  ponerAtributoW(ponerHijo(pPrNuevo, 'jc', ORDEN_PPR), 'val', 'right')
  nuevo.appendChild(pPrNuevo)
  for (let n: Element | null = desde; n; ) {
    const sig = n.nextSibling as Element | null
    nuevo.appendChild(n)
    n = sig
  }
  p.parentNode!.insertBefore(nuevo, p.nextSibling)

  // El versículo, sin los espacios del final y pegado a su referencia
  const quedan = runs(p)
  for (let i = quedan.length - 1; i >= 0; i--) {
    const t = textoRun(quedan[i])
    const recortado = t.replace(/[  ]+$/, '')
    if (recortado !== t) ponerTextoRun(quedan[i], recortado)
    if (recortado) break
  }
  ponerHijo(pPr ?? p.insertBefore(crearW(doc, 'pPr'), p.firstChild), 'keepNext', ORDEN_PPR)
  return true
}
