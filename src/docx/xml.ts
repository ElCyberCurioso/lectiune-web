// Utilidades XML para WordprocessingML sobre @xmldom/xmldom.
// Se usa xmldom (y no el DOMParser del navegador) porque funciona igual en el
// hilo principal, en un Web Worker y en los tests de Node.
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import type { Document, Element, Node } from '@xmldom/xmldom'

export const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
export const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export const NS_XML = 'http://www.w3.org/XML/1998/namespace'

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

export function documentoDe(n: Node): Document {
  const doc = n.ownerDocument
  if (!doc) throw new Error('Nodo XML sin documento')
  return doc
}

export function crearW(doc: Document, nombre: string): Element {
  return doc.createElementNS(NS_W, `w:${nombre}`)
}

export function atributoW(el: Element, nombre: string): string | null {
  return el.hasAttributeNS(NS_W, nombre) ? el.getAttributeNS(NS_W, nombre) : null
}
