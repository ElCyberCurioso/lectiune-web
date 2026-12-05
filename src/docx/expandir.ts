// Expansión de <contenido{Dia}Leccion{N}> en párrafos con formato (paso 4). Puerto de
// generador.build_style_ref_map / limpiar_style_refs / expandir_contenido_en_documento.
import type { Element } from '@xmldom/xmldom'
import { trozosFormato } from '../modelo/formato.ts'
import { ESPACIO_PY, rstripPython, stripPython } from '../modelo/python.ts'
import type { DocumentoWord } from './documento.ts'
import { rPrConFormato } from './formato.ts'
import { crearT, runs, textoParrafo } from './parrafos.ts'
import { NS_W, copiarEn, crearW, hijosW, insertarAntes, ponerAtributoW, quitar } from './xml.ts'

/** Párrafos `<_ref_tipo>` / `<ref_tipo>` que hacen de modelo de formato por tipo de tag. */
export const RE_REFERENCIA_ESTILO = /^<_?ref_([A-Za-z][A-Za-z0-9_]*)>$/

export type TipoReferencia = 'titulo' | 'texto' | 'conclusion' | 'pregunta' | 'versiculo' | 'referencia'

/** `tipo_de_tag`: tipo de referencia de estilo que corresponde a un tag de contenido. */
export function tipoDeTag(tag: string): TipoReferencia {
  if (tag.startsWith('titulo')) return 'titulo'
  if (tag.startsWith('texto')) return 'texto'
  if (tag.startsWith('conclusion')) return 'conclusion'
  if (tag.startsWith('pregunta')) return 'pregunta'
  if (tag === 'versiculoLeccion') return 'versiculo'
  if (tag === 'referencia') return 'referencia'
  return 'texto'
}

function tipoReferencia(p: Element): string | null {
  return RE_REFERENCIA_ESTILO.exec(stripPython(textoParrafo(p)))?.[1] ?? null
}

/** `build_style_ref_map`: {tipo → párrafo modelo} (solo cuenta la primera aparición). */
export function construirMapaEstilos(doc: DocumentoWord): Map<string, Element> {
  const mapa = new Map<string, Element>()
  for (const p of hijosW(doc.body, 'p')) {
    const tipo = tipoReferencia(p)
    if (tipo !== null && !mapa.has(tipo)) mapa.set(tipo, p)
  }
  return mapa
}

/** `limpiar_style_refs`: quita los párrafos `<_ref_*>`. Devuelve cuántos había. */
export function limpiarReferenciasEstilo(doc: DocumentoWord): number {
  const quitar_ = hijosW(doc.body, 'p').filter((p) => tipoReferencia(p) !== null)
  for (const p of quitar_) quitar(p)
  return quitar_.length
}

/** Par (tag, valor, línea en blanco detrás) que se convierte en un párrafo. */
export type ParContenido = [tag: string, valor: string, separar?: boolean]

function crearRun(p: Element, rPr: Element | null, ...hijos: Element[]): Element {
  const doc = p.ownerDocument!
  const r = crearW(doc, 'r')
  if (rPr) r.appendChild(rPr.cloneNode(true))
  for (const h of hijos) r.appendChild(h)
  return r
}

/** `_rpr_superscript`: copia del rPr con w:vertAlign="superscript" al final. */
function rPrSuperindice(p: Element, base: Element | null): Element {
  const rPr = base ? (base.cloneNode(true) as Element) : crearW(p.ownerDocument!, 'rPr')
  for (const v of hijosW(rPr, 'vertAlign')) quitar(v)
  const va = crearW(p.ownerDocument!, 'vertAlign')
  ponerAtributoW(va, 'val', 'superscript')
  rPr.appendChild(va)
  return rPr
}

/**
 * `_append_runs_texto`: un run por trozo de formato (uno solo si no hay negrita ni cursiva);
 * cada tabulador (salvo uno al principio del texto) es salto de línea + sangría.
 */
function anadirRunsTexto(p: Element, valor: string, rPr: Element | null): void {
  const doc = p.ownerDocument!
  let empezado = false
  let alguno = false
  for (const trozo of trozosFormato(valor)) {
    const hijos: Element[] = []
    trozo.texto.split('\t').forEach((seg, i) => {
      if (i === 0) {
        if (seg === '') return
        hijos.push(crearT(p, seg, true))
        empezado = true
      } else if (!empezado) {
        hijos.push(crearW(doc, 'tab'), crearT(p, seg, true))
        empezado = true
      } else {
        hijos.push(crearW(doc, 'br'), crearW(doc, 'tab'), crearT(p, seg, true))
      }
    })
    if (!hijos.length) continue
    p.appendChild(crearRun(p, rPrConFormato(doc, rPr, trozo), ...hijos))
    alguno = true
  }
  if (!alguno) p.appendChild(crearRun(p, rPr, crearT(p, '', true)))
}

// re.match(r'^(\d+)\s+(.*)$') de Python: \d Unicode, \s de Python y "." que admite \r
const RE_VERSICULO = new RegExp(`^(\\p{Nd}+)${ESPACIO_PY}+([^\\n]*)$`, 'u')

/** `_append_runs_versiculos`: una línea por versículo (w:br entre ellas) con el número en superíndice. */
function anadirRunsVersiculos(p: Element, valor: string, rPr: Element | null): void {
  const sup = rPrSuperindice(p, rPr)
  let primero = true
  for (const original of valor.split('\n')) {
    const linea = rstripPython(original)
    if (!linea) continue
    if (!primero) p.appendChild(crearRun(p, rPr, crearW(p.ownerDocument!, 'br')))
    primero = false
    const m = RE_VERSICULO.exec(linea)
    if (m) {
      p.appendChild(crearRun(p, sup, crearT(p, m[1], true)))
      p.appendChild(crearRun(p, rPr, crearT(p, ` ${m[2]}`, true)))
    } else {
      p.appendChild(crearRun(p, rPr, crearT(p, linea, true)))
    }
  }
  if (primero) p.appendChild(crearRun(p, rPr, crearT(p, '', true)))
}

/**
 * `expandir_contenido_en_documento`: el primer párrafo del cuerpo que contiene `textoTag` se
 * sustituye por un párrafo por par (más uno vacío detrás si `separar`). El formato sale del
 * párrafo `<ref_tipo>` del mapa o, si no hay, del propio marcador. Devuelve 1 si lo encontró.
 */
export function expandirContenido(
  doc: DocumentoWord,
  textoTag: string,
  pares: ParContenido[],
  mapa: Map<string, Element> | null,
): number {
  const marcador = hijosW(doc.body, 'p').find((p) => textoParrafo(p).includes(textoTag))
  if (!marcador) return 0

  for (const [tag, valor, separar = true] of pares) {
    const tipo = tipoDeTag(tag)
    const origen = mapa?.get(tipo) ?? marcador
    const nuevo = copiarEn(doc.xml, origen)

    const existentes = runs(nuevo)
    const primerRPr = existentes.length ? hijosW(existentes[0], 'rPr')[0] : undefined
    const rPr = primerRPr ? (primerRPr.cloneNode(true) as Element) : null
    for (const r of existentes) quitar(r)

    if (tipo === 'versiculo') anadirRunsVersiculos(nuevo, valor, rPr)
    else anadirRunsTexto(nuevo, valor, rPr)
    insertarAntes(marcador, nuevo)

    if (separar) insertarAntes(marcador, doc.xml.createElementNS(NS_W, 'w:p'))
  }
  quitar(marcador)
  return 1
}
