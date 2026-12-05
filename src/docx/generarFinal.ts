// Paso 4: rellena el documento del paso 2 con el contenido de cada día (textos, preguntas
// numeradas, conclusiones, textos bíblicos) y las preguntas del viernes
// (puerto de App.generar_documento_preguntas del escritorio).
import { DIAS_ORDEN, tagsDia } from '../modelo/estructura.ts'
import { sinExtension, stripPython } from '../modelo/python.ts'
import type { Leccion, Proyecto } from '../modelo/tipos.ts'
import { CAMPOS_VIERNES, camposViernesActivos } from '../modelo/viernes.ts'
import { conCentinelas } from '../modelo/formato.ts'
import { aplicarCentinelas, referenciaAparte } from './formato.ts'
import type { Element } from '@xmldom/xmldom'
import { abrirDocumento, type DocumentoWord } from './documento.ts'
import type { AvisoDocx } from './errores.ts'
import { construirMapaEstilos, expandirContenido, limpiarReferenciasEstilo, type ParContenido } from './expandir.ts'
import { avisosPreguntasSinTag, versiculoSemana, type DatosDocx, type ResultadoDocx } from './generarWord.ts'
import { RT } from './paquete.ts'
import { parrafosParaSustituir, textoParrafo } from './parrafos.ts'
import { limpiarTagsDocumento, sustituirTagEnSuRun, sustituirTagsDocumento, tagsRestantes, type Reemplazos } from './tags.ts'
import { crearW, hijosW, quitar } from './xml.ts'

/**
 * Campos de la lección con las preguntas de estudio numeradas ("1. …"); el contador empieza en 1
 * en cada lección. Las preguntas diarias del viernes no se cuentan ni se numeran.
 */
export function camposNumerados(l: Leccion): Record<string, string> {
  const campos = { ...l.campos_plan }
  let q = 0
  for (const dia of DIAS_ORDEN) {
    const cfg = l.dia_configs[dia]
    if (!cfg) continue
    for (const tag of tagsDia(cfg, dia)) {
      if (!tag.startsWith('pregunta') || tag.startsWith('preguntaDiaria')) continue
      q++
      const valor = campos[tag] ?? ''
      if (valor) campos[tag] = `${q}. ${valor}`
    }
  }
  return campos
}

/** Tags de las preguntas del viernes de una lección, en orden. */
export const preguntasViernes = (l: Leccion): string[] =>
  tagsDia(l.dia_configs.Viernes, 'Viernes').filter((t) => t.startsWith('preguntaDiaria'))

/**
 * Varios párrafos en un campo (uno por línea): cada uno va en su propio párrafo de Word, con
 * el mismo formato y una línea en blanco detrás, como entre campos. Las líneas vacías no
 * cuentan; sin texto queda un único párrafo vacío (como el escritorio).
 */
export function parrafosEnWord(valor: string): string[] {
  // Una sola línea: tal cual (espacios incluidos, como el escritorio)
  if (!/[\r\n]/.test(valor)) return [valor]
  const parrafos = valor
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((p) => p.replace(/^[ \u00A0]+|[ \u00A0]+$/g, ''))
    .filter((p) => p.trim())
  return parrafos.length ? parrafos : [valor]
}

/** Pares (tag, valor, línea en blanco) de un día, sin los tags del paso 2 ni las preguntas del viernes. */
export function paresDia(l: Leccion, campos: Record<string, string>, dia: (typeof DIAS_ORDEN)[number]): ParContenido[] {
  const pares: ParContenido[] = []
  for (const t of tagsDia(l.dia_configs[dia], dia)) {
    if (t.startsWith('titulo') || t === 'versiculoLeccion' || t === 'referencia') continue
    if (t.startsWith('preguntaDiaria')) continue
    const bib = l.textos_biblicos[t]
    if (t.startsWith('texto') && bib?.libro) {
      // Bloque bíblico: referencia y versículos juntos; la línea en blanco va al final
      pares.push(['referencia', stripPython(`${bib.libro} ${bib.capitulo}:${bib.rango}`), false])
      pares.push(['versiculoLeccion', bib.texto, true])
    } else {
      for (const parrafo of parrafosEnWord(campos[t] ?? '')) pares.push([t, parrafo, true])
    }
  }
  return pares
}

/**
 * Campos opcionales del viernes ("Suplimentar: <suplimentar>", "<studiul zilnic>"): la plantilla
 * de estudio se repite una vez por lección, así que la aparición k-ésima de cada marcador es la de
 * la lección k. Activado en la estructura y con texto, se rellena; si no, su párrafo entero
 * (etiqueta incluida) se quita.
 */
export function rellenarCamposViernes(doc: DocumentoWord, lecciones: Leccion[]): AvisoDocx[] {
  const avisos: AvisoDocx[] = []
  const parrafos = parrafosParaSustituir(doc.body)
  for (const c of CAMPOS_VIERNES) {
    const conMarcador = parrafos.filter((par) => textoParrafo(par).includes(c.marcador))
    const usados = new Set<Element>()
    lecciones.forEach((l, i) => {
      if (!camposViernesActivos(l.dia_configs.Viernes).includes(c)) return
      const valor = (l.campos_plan[c.campo] ?? '').replace(/\r\n?/g, '\n').replace(/\s*\n\s*/g, '\n').trim()
      if (!valor) return
      const par = conMarcador[i]
      if (!par) {
        avisos.push({ codigo: 'campoViernesSinMarcador', params: { tag: c.marcador, leccion: String(i + 1) } })
        return
      }
      // El marcador suele venir partido entre runs: el texto, con el formato del run donde empieza
      sustituirTagEnSuRun(par, c.marcador, conCentinelas(valor))
      usados.add(par)
    })
    for (const par of conMarcador) if (!usados.has(par)) quitar(par)
  }
  return avisos
}

/**
 * Párrafos justificados con saltos de línea dentro (varios párrafos en un campo): Word estira la
 * línea anterior a cada salto hasta el margen y deja huecos enormes entre las palabras. Con la
 * opción de compatibilidad "No expandir el espaciado de una línea que termina con Mayús+Entrar"
 * esa línea queda como la última de un párrafo.
 */
export async function noEstirarSaltosDeLinea(doc: DocumentoWord): Promise<void> {
  const rels = await doc.paquete.relaciones(doc.ruta)
  const ruta = rels.porTipo(RT.SETTINGS)?.ruta
  if (!ruta || !doc.paquete.tiene(ruta)) return
  const xml = await doc.paquete.xml(ruta)
  const settings = xml.documentElement
  if (!settings) return
  let compat = hijosW(settings, 'compat')[0]
  if (!compat) {
    compat = crearW(xml, 'compat')
    // Orden del esquema: w:compat va antes que estos
    const despues = new Set(['docVars', 'rsids', 'mathPr', 'attachedSchema', 'themeFontLang', 'clrSchemeMapping',
      'doNotIncludeSubdocsInStats', 'doNotAutoCompressPictures', 'forceUpgrade', 'captions', 'readModeInkLockDown',
      'smartTagType', 'schemaLibrary', 'shapeDefaults', 'doNotEmbedSmartTags', 'decimalSymbol', 'listSeparator'])
    let ref: Element | null = null
    for (let n = settings.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 1 && despues.has((n as Element).localName ?? '')) {
        ref = n as Element
        break
      }
    }
    settings.insertBefore(compat, ref)
  }
  if (hijosW(compat, 'doNotExpandShiftReturn').length) return
  // Va delante de los w:compatSetting
  compat.insertBefore(crearW(xml, 'doNotExpandShiftReturn'), compat.firstChild)
  doc.paquete.ponerXml(ruta, xml)
}

export function nombreFinal(nombreEntrada: string): string {
  const base = nombreEntrada.slice(Math.max(nombreEntrada.lastIndexOf('/'), nombreEntrada.lastIndexOf('\\')) + 1)
  return `${sinExtension(base)}_Final.docx`
}

/**
 * @param entrada documento generado en el paso 2
 * @param estilos plantilla de estilos con párrafos `<_ref_tipo>`; sin ella se buscan en el propio documento
 */
export async function generarFinal(
  entrada: DatosDocx,
  nombreEntrada: string,
  p: Proyecto,
  estilos: DatosDocx | null,
  progreso?: (hecho: number, total: number) => void | Promise<void>,
): Promise<ResultadoDocx> {
  const lecciones = p.lecciones.map((l) => ({ l, campos: camposNumerados(l) }))
  const total = lecciones.length + 1
  let hecho = 0
  const avanzar = async () => progreso?.(++hecho, total)
  const avisos: AvisoDocx[] = []

  const doc = await abrirDocumento(entrada)
  const mapa = construirMapaEstilos(estilos ? await abrirDocumento(estilos) : doc)

  for (const [i, { l, campos }] of lecciones.entries()) {
    for (const dia of DIAS_ORDEN) {
      if (!l.dia_configs[dia]) continue
      const pares = paresDia(l, campos, dia)
      const marcador = `<contenido${dia}Leccion${i + 1}>`
      if (!expandirContenido(doc, marcador, pares, mapa) && pares.some(([, v]) => v)) {
        avisos.push({ codigo: 'contenidoSinMarcador', params: { tag: marcador, leccion: String(i + 1) } })
      }
    }
    await avanzar()
  }
  limpiarReferenciasEstilo(doc)
  avisos.push(...rellenarCamposViernes(doc, p.lecciones))
  if (p.lecciones.some((l) => Object.values(l.campos_plan).some((v) => /\S[^\n]*\t/.test(v)))) {
    await noEstirarSaltosDeLinea(doc)
  }

  // Preguntas del viernes (renombradas por lección en el paso 2), numeradas desde 1 en cada lección
  const reps: Reemplazos = {}
  lecciones.forEach(({ l, campos }, i) => {
    for (const [k, tag] of preguntasViernes(l).entries()) {
      const valor = campos[tag] ?? ''
      reps[`<${tag}Leccion${i + 1}>`] = valor ? conCentinelas(`${k + 1}. ${valor}`) : ''
    }
  })
  const encontrados = await sustituirTagsDocumento(doc, reps)
  aplicarCentinelas(doc.body)
  referenciaAparte(doc.body, p.lecciones.map(versiculoSemana))
  limpiarTagsDocumento(doc, /<preguntaDiaria\p{Nd}+Leccion\p{Nd}+>/u)

  const faltan = new Map<string, number[]>()
  for (const [tag, valor] of Object.entries(reps)) {
    const m = /^<(preguntaDiaria\d+)Leccion(\d+)>$/.exec(tag)
    if (m && valor && !encontrados.has(tag)) faltan.set(`<${m[1]}>`, [...(faltan.get(`<${m[1]}>`) ?? []), Number(m[2])])
  }
  avisos.push(...avisosPreguntasSinTag(faltan))

  const restantes = await tagsRestantes(doc)
  if (restantes.length) avisos.push({ codigo: 'tagsSinSustituir', params: { tags: restantes.join(' ') } })

  const datos = await doc.paquete.generar()
  await avanzar()
  return { datos, nombre: nombreFinal(nombreEntrada), avisos }
}
