// Utilidades XML para WordprocessingML sobre @xmldom/xmldom.
// Se usa xmldom (y no el DOMParser del navegador) porque funciona igual en el
// hilo principal, en un Web Worker y en los tests de Node.
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import type { Document, Element, Node } from '@xmldom/xmldom'

export const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
export const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export const NS_XML = 'http://www.w3.org/XML/1998/namespace'
export const NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
export const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
export const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'
export const NS_V = 'urn:schemas-microsoft-com:vml'
export const NS_ASVG = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main'
export const NS_DGM = 'http://schemas.openxmlformats.org/drawingml/2006/diagram'
export const NS_REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
export const NS_CT = 'http://schemas.openxmlformats.org/package/2006/content-types'

const ELEMENTO = 1

export function parsearXml(texto: string): Document {
  return new DOMParser().parseFromString(texto, 'text/xml')
}

export function serializarXml(doc: Document): string {
  return new XMLSerializer().serializeToString(doc)
}

export function esElemento(n: Node | null | undefined): n is Element {
  return !!n && n.nodeType === ELEMENTO
}

/** ¿Es `n` el elemento `w:{nombre}`? Sin nombre: cualquier elemento `w:*`. */
export function esW(n: Node | null | undefined, nombre?: string): n is Element {
  return esElemento(n) && n.namespaceURI === NS_W && (nombre === undefined || n.localName === nombre)
}

/** Hijos directos `w:{nombre}` (equivale a los `ZeroOrMore` de python-docx). */
export function hijosW(el: Element, nombre?: string): Element[] {
  const out: Element[] = []
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (esW(n, nombre)) out.push(n)
  }
  return out
}

export function primerHijoW(el: Element, nombre: string): Element | null {
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (esW(n, nombre)) return n
  }
  return null
}

/** Todos los hijos que son elementos. */
export function hijos(el: Element): Element[] {
  const out: Element[] = []
  for (let n = el.firstChild; n; n = n.nextSibling) if (esElemento(n)) out.push(n)
  return out
}

/**
 * Descendientes (sin incluir `el`) en orden de documento cuyo espacio de nombres y nombre
 * local están en `nombres` (`[ns, local]`). Equivale a `.//a|.//b` de XPath.
 */
export function descendientes(el: Element, ...nombres: [ns: string, local: string][]): Element[] {
  const out: Element[] = []
  const visitar = (padre: Element) => {
    for (let n = padre.firstChild; n; n = n.nextSibling) {
      if (!esElemento(n)) continue
      if (nombres.some(([ns, local]) => n.namespaceURI === ns && n.localName === local)) out.push(n)
      visitar(n)
    }
  }
  visitar(el)
  return out
}

/** Descendientes `w:{nombre}` (`.//w:a|.//w:b`). */
export function descendientesW(el: Element, ...nombres: string[]): Element[] {
  return descendientes(el, ...nombres.map((n): [string, string] => [NS_W, n]))
}

/** Descendientes con cualquier atributo del espacio de nombres `ns` y nombre local `local`. */
export function descendientesConAtributo(el: Element, ns: string, local: string): Element[] {
  const out: Element[] = []
  const visitar = (padre: Element) => {
    for (let n = padre.firstChild; n; n = n.nextSibling) {
      if (!esElemento(n)) continue
      if (n.hasAttributeNS(ns, local)) out.push(n)
      visitar(n)
    }
  }
  visitar(el)
  return out
}

export function documentoDe(n: Node): Document {
  const doc = n.ownerDocument
  if (!doc) throw new Error('Nodo XML sin documento')
  return doc
}

export function raiz(doc: Document): Element {
  const el = doc.documentElement
  if (!el) throw new Error('XML sin elemento raíz')
  return el
}

export function crearW(doc: Document, nombre: string): Element {
  return doc.createElementNS(NS_W, `w:${nombre}`)
}

export function atributoW(el: Element, nombre: string): string | null {
  return el.hasAttributeNS(NS_W, nombre) ? el.getAttributeNS(NS_W, nombre) : null
}

export function ponerAtributoW(el: Element, nombre: string, valor: string | number): void {
  el.setAttributeNS(NS_W, `w:${nombre}`, String(valor))
}

export function atributoR(el: Element, nombre: string): string | null {
  return el.hasAttributeNS(NS_R, nombre) ? el.getAttributeNS(NS_R, nombre) : null
}

export function ponerAtributoR(el: Element, nombre: string, valor: string): void {
  el.setAttributeNS(NS_R, `r:${nombre}`, valor)
}

/** Copia profunda de `nodo` lista para insertarse en `destino` (`copy.deepcopy` de lxml). */
export function copiarEn<T extends Node>(destino: Document, nodo: T): T {
  return (nodo.ownerDocument === destino ? nodo.cloneNode(true) : destino.importNode(nodo, true)) as T
}

/** `_element.addprevious(nuevo)` de lxml. */
export function insertarAntes(referencia: Node, nuevo: Node): void {
  const padre = referencia.parentNode
  if (!padre) throw new Error('Nodo XML sin padre')
  padre.insertBefore(nuevo, referencia)
}

export function quitar(n: Node): void {
  n.parentNode?.removeChild(n)
}
