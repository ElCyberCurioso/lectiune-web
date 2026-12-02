// Párrafos y runs con la misma semántica que python-docx 1.1.0, que es la que
// usaba la versión de escritorio:
//   - paragraph.runs  = hijos directos w:r (no incluye los de w:hyperlink)
//   - paragraph.text  = texto de w:r y w:hyperlink
//   - run.text (leer) = w:t, w:tab/w:ptab → "\t", w:br (salto de línea) / w:cr → "\n",
//                       w:br de página o columna → "", w:noBreakHyphen → "-"
//   - run.text (escribir) = borra todo salvo w:rPr; "\t" → w:tab, "\n"/"\r" → w:br,
//                       resto agrupado en w:t (xml:space="preserve" si `strip()` de Python
//                       acorta el texto)
//   - table.rows[i].cells = celdas de la rejilla: las combinadas (gridSpan / vMerge) se repiten
import type { Element } from '@xmldom/xmldom'
import { stripPython } from '../modelo/python.ts'
import { ErrorDocx, comprobarTextoXml } from './errores.ts'
import { NS_W, NS_XML, atributoW, crearW, documentoDe, esElemento, hijosW, primerHijoW } from './xml.ts'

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

/** `<w:t>` con el texto; `preservar` como en `_make_t` (siempre) o según `strip()` (run.text). */
export function crearT(p: Element, texto: string, preservar: boolean): Element {
  comprobarTextoXml(texto)
  const doc = documentoDe(p)
  const t = crearW(doc, 't')
  t.appendChild(doc.createTextNode(texto))
  if (preservar) t.setAttributeNS(NS_XML, 'xml:space', 'preserve')
  return t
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
    r.appendChild(crearT(r, pendiente, stripPython(pendiente).length < pendiente.length))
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

function enteroW(el: Element | null, defecto: number): number {
  const v = el ? atributoW(el, 'val') : null
  return v === null ? defecto : Number.parseInt(v, 10)
}

/** `_Table._cells` + `row_cells`: celdas (w:tc) de cada fila según la rejilla de la tabla. */
export function celdasPorFila(tbl: Element): Element[][] {
  const grid = primerHijoW(tbl, 'tblGrid')
  const columnas = grid ? hijosW(grid, 'gridCol').length : 0
  const celdas: Element[] = []
  const filas = hijosW(tbl, 'tr')
  for (const tr of filas) {
    for (const tc of hijosW(tr, 'tc')) {
      const tcPr = primerHijoW(tc, 'tcPr')
      const span = enteroW(tcPr && primerHijoW(tcPr, 'gridSpan'), 1)
      const vMerge = tcPr && primerHijoW(tcPr, 'vMerge')
      const continua = vMerge !== null && (atributoW(vMerge, 'val') ?? 'continue') === 'continue'
      for (let i = 0; i < span; i++) {
        const celda = continua ? celdas.at(-columnas) : i > 0 ? celdas.at(-1) : tc
        if (!celda) throw new ErrorDocx('tablaIrregular')
        celdas.push(celda)
      }
    }
  }
  return filas.map((_, i) => celdas.slice(i * columnas, i * columnas + columnas))
}

/** Párrafos de un contenedor (w:body, w:hdr, w:ftr) en el orden de `sustituir_tags_documento`:
 *  primero los párrafos directos y después los de las celdas de las tablas directas. */
export function parrafosParaSustituir(contenedor: Element): Element[] {
  const out = hijosW(contenedor, 'p')
  for (const tbl of hijosW(contenedor, 'tbl')) {
    for (const fila of celdasPorFila(tbl)) {
      for (const tc of fila) out.push(...hijosW(tc, 'p'))
    }
  }
  return out
}
