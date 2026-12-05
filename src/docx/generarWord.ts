// Paso 2: documento Word con la portada y una copia de la plantilla de estudio por lección
// (puerto de App.generar_documento del escritorio).
import { DIAS_ORDEN, DIAS_SEMANA_LEGADO, tagsDia } from '../modelo/estructura.ts'
import { calcularFechasSemana, esFechaValida, fechaRumano, limitesTrimestre } from '../modelo/fechas.ts'
import type { Leccion, Proyecto } from '../modelo/tipos.ts'
import { Compositor } from './componer.ts'
import { abrirDocumento, type DocumentoWord } from './documento.ts'
import { ErrorDocx, type AvisoDocx } from './errores.ts'
import { sustituirTagsDocumento, tagsRestantes, type Reemplazos } from './tags.ts'

export type DatosDocx = ArrayBuffer | Uint8Array

export interface ResultadoDocx {
  datos: Uint8Array
  /** Nombre de fichero propuesto para la descarga */
  nombre: string
  avisos: AvisoDocx[]
}

export interface PlantillasPaso2 {
  /** plantillaLectiune (portada) */
  inicial: DatosDocx | null
  /** plantillaStudiu (se repite por lección) */
  repetida: DatosDocx | null
}

/** Tags que el paso 4 rellena o quita (no son olvidos aunque sigan en el documento del paso 2). */
export const RE_TAG_PENDIENTE_PASO4 = /^<(suplimentar|contenido(Sabado|Domingo|Lunes|Martes|Miercoles|Jueves|Viernes)Leccion\d+|preguntaDiaria\d+Leccion\d+|_?ref_[A-Za-z][A-Za-z0-9_]*)>$/

/** `_legacy_val`: valor de un tag nuevo a partir de los campos fijos antiguos. */
function valorLegado(tag: string, l: Leccion): string {
  if (tag === 'versiculoLeccion') return l.versiculo
  if (tag === 'referencia') return l.referencia
  if (tag === 'textoSabado1') return l.texto_sabado
  if (tag === 'textoViernes1') return l.texto_viernes
  if (tag.startsWith('preguntaDiaria')) {
    const n = Number.parseInt(tag.slice('preguntaDiaria'.length), 10) - 1
    return n < 5 ? (l.preguntas[n] ?? '') : ''
  }
  for (const d of DIAS_SEMANA_LEGADO) {
    const dd = l.dias_semana[d]
    if (tag === `titulo${d}`) return dd.titulo
    if (tag === `texto${d}1`) return dd.texto1
    if (tag === `texto${d}2`) return dd.texto2
    if (tag === `conclusion${d}`) return dd.conclusion
  }
  return ''
}

/** Reemplazos de la plantilla de estudio para la lección `i` (en el orden del escritorio). */
/** Versículo de la semana y su referencia tal como los rellena el paso 2. */
export function versiculoSemana(l: Leccion): { versiculo: string; referencia: string } {
  return {
    versiculo: l.campos_plan.versiculoLeccion || valorLegado('versiculoLeccion', l),
    referencia: l.campos_plan.referencia || valorLegado('referencia', l),
  }
}

export function reemplazosLeccion(p: Proyecto, i: number): Reemplazos {
  const l = p.lecciones[i]
  const num = i + 1
  const fechas = calcularFechasSemana(p.fecha_inicio, i)
  const reps: Reemplazos = {
    '<tituloLeccion>': p.titulo_leccion,
    '<trimestre>': p.trimestre,
    '<anio>': p.anio,
    '<numeroLeccion>': num,
    '<fechaLeccion>': fechaRumano(fechas[0]),
    '<fechaLeccionTotal>': `${fechaRumano(fechas[0])} – ${fechaRumano(fechas[6])}`,
    '<tituloEstudio>': l.titulo_estudio,
  }
  DIAS_ORDEN.forEach((dia, j) => (reps[`<fecha${dia}>`] = fechaRumano(fechas[j])))

  // <contenidoDia> → <contenidoDiaLeccionN> (lo expande el paso 4)
  for (const dia of DIAS_ORDEN) reps[`<contenido${dia}>`] = `<contenido${dia}Leccion${num}>`

  // <preguntaDiariaK> → <preguntaDiariaKLeccionN> (están sueltas en la plantilla, las rellena el paso 4)
  const viernes = l.dia_configs.Viernes
  if (viernes) {
    for (const tag of tagsDia(viernes, 'Viernes')) {
      if (tag.startsWith('preguntaDiaria')) reps[`<${tag}>`] = `<${tag}Leccion${num}>`
    }
  }

  // Títulos, versículo y referencia de la semana se rellenan ya en este paso
  for (const dia of DIAS_ORDEN) {
    const cfg = l.dia_configs[dia]
    if (!cfg) continue
    for (const tag of tagsDia(cfg, dia)) {
      if (tag.startsWith('titulo') || tag === 'versiculoLeccion' || tag === 'referencia') {
        reps[`<${tag}>`] = l.campos_plan[tag] || valorLegado(tag, l)
      }
    }
  }
  return reps
}

// ---- Qué plantilla es cada una: la de estudio lleva tags de lección; la portada, solo del trimestre ----

export type RolPlantilla = 'inicial' | 'repetida' | null

const DIAS = 'Sabado|Domingo|Lunes|Martes|Miercoles|Jueves|Viernes'
const RE_TAG_LECCION = new RegExp(
  `^<(numeroLeccion|fechaLeccion|fechaLeccionTotal|tituloEstudio|fecha(${DIAS})|contenido(${DIAS})|titulo(${DIAS})|preguntaDiaria\\d+|versiculoLeccion)>$`,
)
const RE_TAG_PORTADA = /^<(fechaInicioTrimestre|fechaFinTrimestre|tituloLeccion|trimestre|anio)>$/

/** Rol que indican los tags de una plantilla (null si no se puede saber). */
export function rolDeTags(tags: string[]): RolPlantilla {
  if (tags.some((t) => RE_TAG_LECCION.test(t))) return 'repetida'
  if (tags.some((t) => RE_TAG_PORTADA.test(t))) return 'inicial'
  return null
}

export async function rolPlantilla(datos: DatosDocx): Promise<RolPlantilla> {
  return rolDeTags(await tagsRestantes(await abrirDocumento(datos)))
}

/**
 * Plantillas en su sitio: si la inicial tiene los tags de la de estudio y la repetida los de la
 * portada (elegidas al revés), se intercambian para que la portada vaya una vez y el estudio se
 * repita por lección. Con una sola dudosa no se cambia nada, pero se avisa.
 */
export async function ordenarPlantillas(plantillas: PlantillasPaso2): Promise<{ plantillas: PlantillasPaso2; avisos: AvisoDocx[] }> {
  const { inicial, repetida } = plantillas
  const rolInicial = inicial ? await rolPlantilla(inicial) : null
  const rolRepetida = repetida ? await rolPlantilla(repetida) : null
  if (rolInicial === 'repetida' && rolRepetida === 'inicial') {
    return { plantillas: { inicial: repetida, repetida: inicial }, avisos: [{ codigo: 'plantillasIntercambiadas', params: {} }] }
  }
  const avisos: AvisoDocx[] = []
  if (rolInicial === 'repetida') avisos.push({ codigo: 'plantillaDudosa', params: { clase: 'inicial' } })
  if (rolRepetida === 'inicial') avisos.push({ codigo: 'plantillaDudosa', params: { clase: 'repetida' } })
  return { plantillas, avisos }
}

/** Valida como el escritorio antes de generar. */
export function validarPaso2(p: Proyecto, plantillas: PlantillasPaso2): void {
  if (!p.titulo_leccion || !p.trimestre || !p.anio) throw new ErrorDocx('faltanDatosGenerales')
  if (!esFechaValida(p.fecha_inicio)) throw new ErrorDocx('faltaFecha')
  if (p.usar_plantilla_inicial && !plantillas.inicial) throw new ErrorDocx('faltaPlantillaInicial')
  if (p.usar_plantilla_repetida && !plantillas.repetida) throw new ErrorDocx('faltaPlantillaRepetida')
  if (p.lecciones.length === 0) throw new ErrorDocx('sinLecciones')
}

function nombreSalida(p: Proyecto): string {
  const nombre = p.nombre_archivo_salida || 'Documento_Generado.docx'
  return nombre.toLowerCase().endsWith('.docx') ? nombre : `${nombre}.docx`
}

/** Agrupa avisos de preguntas del viernes sin tag en la plantilla: {tag → lecciones}. */
export function avisosPreguntasSinTag(faltan: Map<string, number[]>): AvisoDocx[] {
  return [...faltan].map(([tag, lecciones]) => ({
    codigo: 'preguntaViernesSinTag',
    params: { tag, lecciones: lecciones.join(', ') },
  }))
}

export async function generarDocumento(
  p: Proyecto,
  elegidas: PlantillasPaso2,
  progreso?: (hecho: number, total: number) => void | Promise<void>,
): Promise<ResultadoDocx> {
  validarPaso2(p, elegidas)
  const { plantillas, avisos: avisosPlantillas } = await ordenarPlantillas(elegidas)
  const n = p.lecciones.length
  const total = (p.usar_plantilla_inicial ? 1 : 0) + (p.usar_plantilla_repetida ? n : 0) + 1
  let hecho = 0
  const avanzar = async () => progreso?.(++hecho, total)

  const [ini, fin] = limitesTrimestre(p.fecha_inicio, n)
  const docs: DocumentoWord[] = []
  const faltan = new Map<string, number[]>()

  if (p.usar_plantilla_inicial && plantillas.inicial) {
    const portada = await abrirDocumento(plantillas.inicial)
    await sustituirTagsDocumento(portada, {
      '<tituloLeccion>': p.titulo_leccion,
      '<trimestre>': p.trimestre,
      '<anio>': p.anio,
      '<fechaInicioTrimestre>': fechaRumano(ini),
      '<fechaFinTrimestre>': fechaRumano(fin),
    })
    docs.push(portada)
    await avanzar()
  }

  if (p.usar_plantilla_repetida && plantillas.repetida) {
    for (let i = 0; i < n; i++) {
      const doc = await abrirDocumento(plantillas.repetida)
      const reps = reemplazosLeccion(p, i)
      const encontrados = await sustituirTagsDocumento(doc, reps)
      // Preguntas del viernes con texto cuyo <preguntaDiariaK> no está en la plantilla: se perderían
      for (const [tag, valor] of Object.entries(reps)) {
        const m = /^<(preguntaDiaria\d+)>$/.exec(tag)
        if (!m || encontrados.has(tag) || !String(valor).endsWith(`Leccion${i + 1}>`)) continue
        if (p.lecciones[i].campos_plan[m[1]]) faltan.set(tag, [...(faltan.get(tag) ?? []), i + 1])
      }
      docs.push(doc)
      await avanzar()
    }
  }

  if (!docs.length) throw new ErrorDocx('sinContenido')

  const [maestro, ...resto] = docs
  const compositor = new Compositor(maestro)
  for (const doc of resto) {
    compositor.saltoDePagina()
    await compositor.anadir(doc)
  }

  const avisos = [...avisosPlantillas, ...compositor.avisos, ...avisosPreguntasSinTag(faltan)]
  const olvidados = (await tagsRestantes(maestro)).filter((t) => !RE_TAG_PENDIENTE_PASO4.test(t))
  if (olvidados.length) avisos.push({ codigo: 'tagsSinSustituir', params: { tags: olvidados.join(' ') } })

  const datos = await maestro.paquete.generar()
  await avanzar()
  return { datos, nombre: nombreSalida(p), avisos }
}
