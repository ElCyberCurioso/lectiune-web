// Importación desde la guía en PDF: propuesta revisable (estructura, campos y huecos bíblicos)
// y su aplicación a la lección. Solo se rellena lo que el usuario deja marcado.
import { nombreDeSlug } from '../biblia/referencia.ts'
import type { LeccionPdf, Segmento } from '../pdf/importar.ts'
import { etiqueta, referenciasEnOrden, type Referencia } from '../pdf/referencias.ts'
import { configDesdeEditor, bloquesEditor } from './disenador.ts'
import { DIAS_ORDEN, OPCIONES_VIERNES, configPorDefecto, opcionViernes, tagsDia, type Bloque, type Dia, type DiaConfig } from './estructura.ts'
import { aFormatoOracion } from './texto.ts'
import { sinFormato } from './formato.ts'
import type { Leccion } from './tipos.ts'
import { ETIQUETA_ZILNIC } from './viernes.ts'

/** Título fijo del viernes en el documento. */
export const TITULO_VIERNES = 'Un gând de încheiere'

export type TipoCampo = 'titulo' | 'texto' | 'pregunta' | 'conclusion' | 'referencia' | 'versiculo'

export interface CampoPropuesto {
  /** Tag de `campos_plan`; "titulo_estudio" para el título de la lección */
  tag: string
  tipo: TipoCampo
  dia: Dia | null
  valor: string
  actual: string
}

export interface HuecoPropuesto {
  tag: string
  dia: Dia
  cita: Referencia
  /** "Daniel 2:38" o "Daniel 2" (capítulo entero) */
  texto: string
  ocupado: boolean
}

export interface PlanDia {
  dia: Dia
  config: DiaConfig
  /** La estructura propuesta no es la actual */
  cambia: boolean
  /** El día ya tiene algo escrito con la estructura actual */
  conContenido: boolean
  campos: CampoPropuesto[]
  huecos: HuecoPropuesto[]
  tablasOmitidas: number
}

export interface PlanLeccion {
  indice: number
  numero: number
  titulo: CampoPropuesto | null
  dias: PlanDia[]
  /** Cita de "DE MEMORAT": su texto va al versículo de la lección */
  memorat: { cita: Referencia; texto: string; actual: string } | null
}

/** Claves de la selección: campos por tag; estructura y huecos con prefijo. */
export const claveEstructura = (dia: Dia) => `estructura:${dia}`
export const claveHueco = (tag: string) => `biblico:${tag}`
export const CLAVE_MEMORAT = 'memorat'

/**
 * Título de la guía (en mayúsculas) en formato oración, sin la referencia que a veces lo
 * acompaña ("… : MATEI 24:1-3") ni los dos puntos finales.
 */
export function tituloDesdeGuia(titulo: string): string {
  let t = titulo.trim()
  const primeraCita = t.search(/\d\s*:\s*\d/)
  const corte = t.lastIndexOf(':', primeraCita >= 0 ? primeraCita : t.length)
  if (corte > 0 && referenciasEnOrden(t.slice(corte + 1)).length) t = t.slice(0, corte)
  t = t.replace(/[\s:]+$/, '')
  return (
    aFormatoOracion(t)
      // Mayúscula tras comillas de apertura ("Daniel 8: „Căpetenia…")
      .replace(/(^|[.!?:;]\s+)([„“"«])(\p{Ll})/gu, (_m, a: string, c: string, l: string) => a + c + l.toUpperCase())
      // Números romanos entre paréntesis: "(II)"
      .replace(/\(([ivxl]+)\)/g, (_m, r: string) => `(${r.toUpperCase()})`)
  )
}

/** Textos (o conclusiones) seguidos van en un solo campo, un párrafo por línea. */
function juntar(segmentos: Segmento[]): Segmento[] {
  const res: Segmento[] = []
  for (const s of segmentos) {
    const previo = res.at(-1)
    if (previo && previo.tipo === s.tipo && s.tipo !== 'pregunta') previo.texto += `\n${s.texto}`
    else res.push({ ...s })
  }
  return res
}

/** Solo hay una conclusión por día: las siguientes pasan a texto. */
function agrupar(segmentos: Segmento[]): Segmento[] {
  let conclusion = false
  const unicos = juntar(segmentos).map((s) => {
    if (s.tipo !== 'conclusion') return s
    const repetida = conclusion
    conclusion = true
    return repetida ? { ...s, tipo: 'texto' as const } : s
  })
  return juntar(unicos)
}

/** Citas para los huecos: en las preguntas, también capítulos enteros; en la conclusión, solo versículos. */
function citasDe(s: Segmento): Referencia[] {
  const refs = referenciasEnOrden(sinFormato(s.texto))
  return s.tipo === 'pregunta' ? refs : s.tipo === 'conclusion' ? refs.filter((r) => r.rango) : []
}

const mismaEstructura = (a: DiaConfig, b: DiaConfig, dia: Dia) =>
  JSON.stringify(tagsDia(a, dia)) === JSON.stringify(tagsDia(b, dia)) &&
  OPCIONES_VIERNES.every((o) => opcionViernes(a, o) === opcionViernes(b, o)) &&
  JSON.stringify(bloquesEditor(a, dia).map((x) => [x.tipo, x.num_textos])) ===
    JSON.stringify(bloquesEditor(b, dia).map((x) => [x.tipo, x.num_textos]))

function tieneContenido(l: Leccion, cfg: DiaConfig, dia: Dia): boolean {
  return tagsDia(cfg, dia).some(
    (tag) => !tag.startsWith('titulo') && ((l.campos_plan[tag] ?? '').trim() || (l.textos_biblicos[tag]?.texto ?? '').trim()),
  )
}

/** Tope de seguridad de huecos por pregunta (una tabla de la guía puede traer más de 10 citas). */
const MAX_HUECOS = 30

function planDia(l: Leccion, guia: LeccionPdf, dia: Dia): PlanDia | null {
  const d = guia.dias[dia]
  if (!d) return null
  const actual = l.dia_configs[dia] ?? configPorDefecto(dia)
  const campo = (tag: string, tipo: TipoCampo, valor: string): CampoPropuesto => ({
    tag, tipo, dia, valor, actual: l.campos_plan[tag] ?? '',
  })
  const campos: CampoPropuesto[] = []
  const huecos: HuecoPropuesto[] = []
  let config: DiaConfig

  if (dia === 'Sabado') {
    config = configDesdeEditor(
      'Sabado',
      { tiene_titulo: false, tiene_versiculo: true, tiene_referencia: true, num_preguntas: 0 },
      [{ tipo: 'texto', num_textos: 0 }],
    )
    const texto = d.segmentos.map((s) => s.texto).join('\n')
    if (texto) campos.push(campo('textoSabado1', 'texto', texto))
  } else if (dia === 'Viernes') {
    const diarias = guia.diarias.slice(0, 20)
    const parrafos = d.segmentos.map((s) => s.texto).join('\n')
    config = configDesdeEditor(
      'Viernes',
      {
        tiene_titulo: true, tiene_versiculo: false, tiene_referencia: false,
        num_preguntas: diarias.length || Number(actual.num_preguntas) || 0,
        // "SUPLIMENTAR: …" y "ZILNIC: …" de la guía activan sus campos opcionales
        tiene_suplimentar: Boolean(guia.suplimentar) || opcionViernes(actual, 'tiene_suplimentar'),
        tiene_studiul_zilnic: Boolean(guia.zilnic) || opcionViernes(actual, 'tiene_studiul_zilnic'),
      },
      parrafos ? [{ tipo: 'texto', num_textos: 0 }] : [],
    )
    campos.push(campo('tituloViernes', 'titulo', TITULO_VIERNES))
    if (parrafos) campos.push(campo('textoViernes1', 'texto', parrafos))
    diarias.forEach((p, i) => campos.push(campo(`preguntaDiaria${i + 1}`, 'pregunta', p)))
    if (guia.suplimentar) campos.push(campo('suplimentar', 'texto', guia.suplimentar))
    if (guia.zilnic) campos.push(campo('studiulZilnic', 'texto', ETIQUETA_ZILNIC + guia.zilnic))
  } else {
    const grupos = agrupar(d.segmentos)
    const citas = grupos.map(citasDe)
    const bloques: Bloque[] = grupos.map((s, i) => ({
      tipo: s.tipo,
      num_textos: s.tipo === 'texto' ? 0 : Math.min(MAX_HUECOS, Math.max(s.tipo === 'pregunta' ? 1 : 0, citas[i].length)),
    }))
    config = configDesdeEditor(dia, { tiene_titulo: true, tiene_versiculo: false, tiene_referencia: false, num_preguntas: 0 }, bloques)
    if (d.titulo) campos.push(campo(`titulo${dia}`, 'titulo', tituloDesdeGuia(d.titulo)))
    // Mismo recorrido que los tags de la estructura: cada bloque y, detrás, sus huecos
    const tags = tagsDia(config, dia).filter((t) => !t.startsWith('titulo'))
    let k = 0
    grupos.forEach((s, i) => {
      const tag = tags[k++]
      campos.push(campo(tag, s.tipo, s.texto))
      for (let h = 0; h < bloques[i].num_textos; h++) {
        const hueco = tags[k++]
        const cita = citas[i][h]
        if (!cita) continue
        huecos.push({
          tag: hueco, dia, cita,
          texto: etiqueta(cita),
          ocupado: Boolean((l.textos_biblicos[hueco]?.texto ?? '').trim()),
        })
      }
    })
  }
  return {
    dia,
    config,
    cambia: !mismaEstructura(actual, config, dia),
    conContenido: tieneContenido(l, actual, dia),
    campos: campos.filter((c) => c.valor && c.valor !== c.actual),
    huecos,
    tablasOmitidas: d.tablasOmitidas,
  }
}

export function planificar(l: Leccion, indice: number, guia: LeccionPdf): PlanLeccion {
  const titulo = guia.titulo ? tituloDesdeGuia(guia.titulo) : ''
  const refs = referenciasEnOrden(guia.memorat).filter((r) => r.rango)
  const cita = refs.at(-1) ?? null
  return {
    indice,
    numero: guia.numero,
    titulo: titulo && titulo !== l.titulo_estudio
      ? { tag: 'titulo_estudio', tipo: 'titulo', dia: null, valor: titulo, actual: l.titulo_estudio }
      : null,
    dias: DIAS_ORDEN.map((d) => planDia(l, guia, d)).filter((p): p is PlanDia => p !== null),
    memorat:
      cita && (etiqueta(cita) !== l.campos_plan.referencia || !(l.campos_plan.versiculoLeccion ?? '').trim())
        ? { cita, texto: etiqueta(cita), actual: l.campos_plan.referencia ?? '' }
        : null,
  }
}

/** Selección por defecto: solo lo vacío; la estructura, si cambia y el día está vacío. */
export function seleccionInicial(planes: PlanLeccion[]): Set<string> {
  const s = new Set<string>()
  for (const p of planes) {
    const pre = `${p.indice}|`
    if (p.titulo && !p.titulo.actual.trim()) s.add(pre + p.titulo.tag)
    if (p.memorat && !p.memorat.actual.trim()) s.add(pre + CLAVE_MEMORAT)
    for (const d of p.dias) {
      const estructura = d.cambia && !d.conContenido
      if (estructura) s.add(pre + claveEstructura(d.dia))
      // Con la estructura distinta y sin aplicarla, los tags no casan: no se rellena
      if (d.cambia && !estructura) continue
      for (const c of d.campos) if (!c.actual.trim()) s.add(pre + c.tag)
      for (const h of d.huecos) if (!h.ocupado) s.add(pre + claveHueco(h.tag))
    }
  }
  return s
}

export interface Descarga {
  indice: number
  /** Tag del hueco, o "versiculoLeccion" */
  tag: string
  cita: Referencia
}

/** Días cuyo contenido se aplica: sin cambio de estructura, o con la estructura nueva marcada. */
function diasAplicables(p: PlanLeccion, marcado: (clave: string) => boolean): PlanDia[] {
  return p.dias.filter((d) => !d.cambia || marcado(claveEstructura(d.dia)))
}

const marcadoEn = (seleccion: Set<string>, indice: number) => (clave: string) => seleccion.has(`${indice}|${clave}`)

/** Textos bíblicos que hay que descargar para lo seleccionado (huecos y versículo de memoria). */
export function descargasDe(planes: PlanLeccion[], seleccion: Set<string>): Descarga[] {
  const descargas: Descarga[] = []
  for (const p of planes) {
    const marcado = marcadoEn(seleccion, p.indice)
    if (p.memorat && marcado(CLAVE_MEMORAT)) descargas.push({ indice: p.indice, tag: 'versiculoLeccion', cita: p.memorat.cita })
    for (const d of diasAplicables(p, marcado))
      for (const h of d.huecos) if (marcado(claveHueco(h.tag))) descargas.push({ indice: p.indice, tag: h.tag, cita: h.cita })
  }
  return descargas
}

export interface TextoDescargado {
  descarga: Descarga
  rango: string
  texto: string
}

export type ObtenerCapitulo = (slug: string, capitulo: number) => Promise<Record<number, string>>

/**
 * Descarga los textos (4 a la vez) sin tocar las lecciones. Un capítulo entero se pide con
 * su rango completo ("1-49").
 */
export async function descargarTextos(
  descargas: Descarga[],
  obtener: ObtenerCapitulo,
  textoVersiculos: (cap: Record<number, string>, rango: string) => string,
  progreso: (hechas: number, fallos: number) => void = () => {},
): Promise<{ textos: TextoDescargado[]; fallos: number }> {
  const textos: TextoDescargado[] = []
  let siguiente = 0
  let fallos = 0
  const trabajar = async () => {
    while (siguiente < descargas.length) {
      const descarga = descargas[siguiente++]
      try {
        const cap = await obtener(descarga.cita.slug, descarga.cita.capitulo)
        const rango = descarga.cita.rango || `1-${Math.max(0, ...Object.keys(cap).map(Number))}`
        const texto = textoVersiculos(cap, rango)
        if (!texto) throw new Error('vacío')
        textos.push({ descarga, rango, texto })
      } catch {
        fallos++
      }
      progreso(textos.length, fallos)
    }
  }
  await Promise.all(Array.from({ length: 4 }, trabajar))
  return { textos, fallos }
}

/**
 * Aplica lo seleccionado a las lecciones de una vez (un solo paso de deshacer), con los textos
 * bíblicos ya descargados: los huecos en `textos_biblicos` y el de memoria en `versiculoLeccion`.
 */
export function aplicarPlanes(lecciones: Leccion[], planes: PlanLeccion[], seleccion: Set<string>, textos: TextoDescargado[] = []): void {
  for (const p of planes) {
    const l = lecciones[p.indice]
    if (!l) continue
    const marcado = marcadoEn(seleccion, p.indice)
    if (p.titulo && marcado(p.titulo.tag)) l.titulo_estudio = p.titulo.valor
    if (p.memorat && marcado(CLAVE_MEMORAT)) l.campos_plan.referencia = p.memorat.texto
    for (const d of p.dias) if (d.cambia && marcado(claveEstructura(d.dia))) l.dia_configs[d.dia] = d.config
    // Sin la estructura nueva, los tags del día no casan con lo leído
    for (const d of diasAplicables(p, marcado)) for (const c of d.campos) if (marcado(c.tag)) l.campos_plan[c.tag] = c.valor
  }
  for (const { descarga: { indice, tag, cita }, rango, texto } of textos) {
    const l = lecciones[indice]
    if (!l) continue
    if (tag === 'versiculoLeccion') l.campos_plan.versiculoLeccion = texto
    else l.textos_biblicos[tag] = { libro: nombreDeSlug(cita.slug), capitulo: String(cita.capitulo), rango, texto }
  }
}
