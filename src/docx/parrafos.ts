// Párrafos y runs con la misma semántica que python-docx 1.1.0, que es la que
// usaba la versión de escritorio:
//   - paragraph.runs  = hijos directos w:r (no incluye los de w:hyperlink)
//   - paragraph.text  = texto de w:r y w:hyperlink
//   - run.text (leer) = w:t, w:tab/w:ptab → "\t", w:br (salto de línea) / w:cr → "\n",
//                       w:br de página o columna → "", w:noBreakHyphen → "-"
//   - run.text (escribir) = borra todo salvo w:rPr; "\t" → w:tab, "\n"/"\r" → w:br,
//                       resto agrupado en w:t (xml:space="preserve" si hay espacios en los extremos)
import type { Element } from '@xmldom/xmldom'
import { NS_W, NS_XML, atributoW, crearW, documentoDe, esElemento, hijosW } from './xml.ts'

export function runs(p: Element): Element[] {
  return hijosW(p, 'r')
}

export function textoRun(r: Element): string {
  let s = ''
  for (const e of hijosW(r)) {
    switch (e.localName) {
      case 't':
        s += e.textContent ?? ''
        break
      case 'tab':
      case 'ptab':
        s += '\t'
        break
      case 'cr':
        s += '\n'
        break
      case 'noBreakHyphen':
        s += '-'
        break
      case 'br': {
        const tipo = atributoW(e, 'type')
        s += tipo === null || tipo === 'textWrapping' ? '\n' : ''
        break
      }
    }
  }
  return s
}

export function textoParrafo(p: Element): string {
  let s = ''
  for (const e of hijosW(p)) {
    if (e.localName === 'r') s += textoRun(e)
    else if (e.localName === 'hyperlink') for (const r of runs(e)) s += textoRun(r)
  }
  return s
}

export function ponerTextoRun(r: Element, texto: string): void {
  const doc = documentoDe(r)
  for (let n = r.firstChild; n; ) {
    const siguiente = n.nextSibling
    if (esElemento(n) && !(n.namespaceURI === NS_W && n.localName === 'rPr')) r.removeChild(n)
    n = siguiente
  }

  let pendiente = ''
  const volcar = () => {
    if (!pendiente) return
    const t = crearW(doc, 't')
    if (pendiente.trim().length < pendiente.length) t.setAttributeNS(NS_XML, 'xml:space', 'preserve')
    t.appendChild(doc.createTextNode(pendiente))
    r.appendChild(t)
    pendiente = ''
  }

  for (const c of texto) {
    if (c === '\t') {
      volcar()
      r.appendChild(crearW(doc, 'tab'))
    } else if (c === '\n' || c === '\r') {
      volcar()
      r.appendChild(crearW(doc, 'br'))
    } else {
      pendiente += c
    }
  }
  volcar()
}

/** Párrafos de un contenedor (w:body, w:hdr, w:ftr, w:tc) en el orden de python-docx:
 *  primero los párrafos directos y después los de las celdas de las tablas directas. */
export function parrafosParaSustituir(contenedor: Element): Element[] {
  const out = hijosW(contenedor, 'p')
  for (const tbl of hijosW(contenedor, 'tbl')) {
    for (const tr of hijosW(tbl, 'tr')) {
      for (const tc of hijosW(tr, 'tc')) out.push(...hijosW(tc, 'p'))
    }
  }
  return out
}
