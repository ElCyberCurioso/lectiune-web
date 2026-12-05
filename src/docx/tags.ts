// Sustitución de <tags> conservando el formato de los runs (puerto de
// generador.sustituir_tags_parrafo / sustituir_tags_documento / limpiar_tags_en_documento).
import type { Element } from '@xmldom/xmldom'
import { cabeceraOPie, secciones, type DocumentoWord } from './documento.ts'
import { parrafosParaSustituir, ponerTextoRun, runs, textoParrafo, textoRun } from './parrafos.ts'

export type Reemplazos = Record<string, string | number>

/**
 * 1. Si el tag cabe en un run, se sustituye ahí (se conserva el formato).
 * 2. Si Word lo partió entre varios runs (p. ej. "<preguntaDiaria" + "1>"),
 *    se une todo el texto en el primer run y se vacían los demás.
 *
 * Añade a `encontrados` los tags que aparecían en el párrafo.
 */
export function sustituirTagsParrafo(p: Element, reemplazos: Reemplazos, encontrados?: Set<string>): void {
  if (runs(p).length === 0) return

  for (const [tag, valor] of Object.entries(reemplazos)) {
    if (!textoParrafo(p).includes(tag)) continue
    encontrados?.add(tag)
    const nuevo = String(valor)

    let encontrado = false
    for (const r of runs(p)) {
      const t = textoRun(r)
      if (t.includes(tag)) {
        ponerTextoRun(r, t.split(tag).join(nuevo))
        encontrado = true
      }
    }
    if (encontrado) continue

    const lista = runs(p)
    const completo = lista.map(textoRun).join('')
    if (completo.includes(tag)) {
      ponerTextoRun(lista[0], completo.split(tag).join(nuevo))
      for (const r of lista.slice(1)) ponerTextoRun(r, '')
    }
  }
}

/**
 * Como `sustituirTagsParrafo` para un tag partido entre varios runs, pero sin tocar el formato
 * del resto del párrafo: el valor va en el run donde empieza el tag (con lo que ese run tuviera
 * delante), lo que sigue al tag se queda en el run donde acaba y los de en medio se vacían.
 * (El escritorio juntaba todo el párrafo en el primer run, que podía ser p. ej. una etiqueta en
 * negrita.) Devuelve si encontró el tag.
 */
export function sustituirTagEnSuRun(p: Element, tag: string, valor: string): boolean {
  const lista = runs(p)
  const textos = lista.map(textoRun)
  const inicio = textos.join('').indexOf(tag)
  if (inicio < 0) return false
  const fin = inicio + tag.length
  let pos = 0
  let primero = -1
  lista.forEach((r, i) => {
    const t = textos[i]
    const desde = pos
    const hasta = pos + t.length
    pos = hasta
    if (hasta <= inicio || desde >= fin) return
    const antes = desde < inicio ? t.slice(0, inicio - desde) : ''
    const despues = hasta > fin ? t.slice(fin - desde) : ''
    if (primero < 0) {
      primero = i
      ponerTextoRun(r, antes + valor + despues)
    } else {
      ponerTextoRun(r, despues)
    }
  })
  return true
}

/**
 * `sustituir_tags_documento`: cuerpo, tablas y, por cada sección, su cabecera y su pie por
 * defecto. Como en python-docx, consultar la cabecera o el pie de la primera sección los crea
 * (vacíos) si el documento no tenía. Devuelve los tags que aparecían en el documento.
 */
export async function sustituirTagsDocumento(doc: DocumentoWord, reemplazos: Reemplazos): Promise<Set<string>> {
  const encontrados = new Set<string>()
  for (const p of parrafosParaSustituir(doc.body)) sustituirTagsParrafo(p, reemplazos, encontrados)
  const lista = secciones(doc.body)
  for (let i = 0; i < lista.length; i++) {
    for (const clase of ['header', 'footer'] as const) {
      const hf = await cabeceraOPie(doc, lista, i, clase)
      for (const p of parrafosParaSustituir(hf)) sustituirTagsParrafo(p, reemplazos, encontrados)
    }
  }
  return encontrados
}

function global(patron: RegExp): RegExp {
  return new RegExp(patron.source, patron.flags.includes('g') ? patron.flags : `${patron.flags}g`)
}

/** `limpiar_tags_unused`: borra los tags que caben enteros en un run. */
export function limpiarTagsParrafo(p: Element, patron: RegExp): void {
  const texto = textoParrafo(p)
  const buscar = new RegExp(patron.source, patron.flags.replace('g', ''))
  if (!texto || !buscar.test(texto)) return
  for (const r of runs(p)) {
    const t = textoRun(r)
    if (buscar.test(t)) ponerTextoRun(r, t.replace(global(patron), ''))
  }
}

/** `limpiar_tags_en_documento`: solo cuerpo y tablas (no cabeceras ni pies). */
export function limpiarTagsDocumento(doc: DocumentoWord, patron: RegExp): void {
  for (const p of parrafosParaSustituir(doc.body)) limpiarTagsParrafo(p, patron)
}

const RE_TAG = /<_?[A-Za-z][A-Za-z0-9_]*>/g

/** Tags `<…>` que quedan en el cuerpo, las tablas y las cabeceras/pies existentes (para avisar). */
export async function tagsRestantes(doc: DocumentoWord): Promise<string[]> {
  const textos = parrafosParaSustituir(doc.body).map(textoParrafo)
  const rels = await doc.paquete.relaciones(doc.ruta)
  for (const rel of rels.lista()) {
    if (rel.ruta && (rel.tipo.endsWith('/header') || rel.tipo.endsWith('/footer')) && doc.paquete.tiene(rel.ruta)) {
      const hf = (await doc.paquete.xml(rel.ruta)).documentElement
      if (hf) textos.push(...parrafosParaSustituir(hf).map(textoParrafo))
    }
  }
  const out = new Set<string>()
  for (const t of textos) for (const m of t.matchAll(RE_TAG)) out.add(m[0])
  return [...out]
}
