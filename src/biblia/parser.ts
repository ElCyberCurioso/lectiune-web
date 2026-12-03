// Versículos del HTML de biblia.resursecrestine.ro (port de _scrape_pagina_capitulo)
import { ESPACIO_PY, stripPython } from '../modelo/python.ts'

/** Lo que se usa del DOM (sirve el DOMParser del navegador y, en los tests, xmldom). */
interface Nodo {
  nodeType: number
  nodeValue: string | null
  childNodes: ArrayLike<Nodo>
}
interface Elemento extends Nodo {
  getAttribute(nombre: string): string | null
}
export interface DocumentoHtml {
  getElementsByTagName(nombre: string): ArrayLike<Elemento>
}

const RE_ESPACIOS = new RegExp(`${ESPACIO_PY}+`, 'gu')
const LETRAS = /[a-zA-ZăâîșțĂÂÎȘȚşţŞŢ]+/g
const SEPARADOR = '[^a-zA-ZăâîșțĂÂÎȘȚşţŞŢ]+'

/** `get_text(separator=' ', strip=True)` de BeautifulSoup. */
function textos(n: Nodo, res: string[]): string[] {
  for (let i = 0; i < n.childNodes.length; i++) {
    const hijo = n.childNodes[i]
    if (hijo.nodeType === 3) {
      const t = stripPython(hijo.nodeValue ?? '')
      if (t) res.push(t)
    } else if (hijo.nodeType === 1) {
      textos(hijo, res)
    }
  }
  return res
}

/** Quita número inicial, asteriscos, espacios sobrantes y la copia duplicada del versículo. */
export function limpiarVersiculo(crudo: string, num: number): string {
  let t = crudo.replace(new RegExp(`^${ESPACIO_PY}*${num}${ESPACIO_PY}*`, 'u'), '')
  t = stripPython(t.replace(/\*+/g, '').replace(RE_ESPACIOS, ' '))
  t = t.replace(/ ([,;:.!?»"])/g, '$1')

  const primeras = (t.match(LETRAS) ?? []).slice(0, 5)
  if (!primeras.length) return t
  const coincidencias = [...t.matchAll(new RegExp(primeras.join(SEPARADOR), 'giu'))]
  const n = t.length
  for (const c of coincidencias.slice(1)) {
    let pos = c.index
    if (Math.floor(n / 5) < pos && pos < Math.floor((4 * n) / 5)) {
      while (pos > 0 && /\p{L}/u.test(t[pos - 1])) pos--
      return stripPython(t.slice(pos))
    }
  }
  return t
}

/** `<li class="verset" id="verset_{slug}_{cap}_{num}">` → num → texto. */
export function extraerVersiculos(doc: DocumentoHtml): Record<number, string> {
  const res: Record<number, string> = {}
  for (const li of Array.from(doc.getElementsByTagName('li'))) {
    if (!(li.getAttribute('class') ?? '').split(/\s+/).includes('verset')) continue
    const m = /_([0-9]+)$/.exec(li.getAttribute('id') ?? '')
    if (!m) continue
    const num = Number(m[1])
    if (num < 1 || num > 300) continue
    const t = limpiarVersiculo(textos(li, []).join(' '), num)
    if (t) res[num] = t
  }
  return res
}
