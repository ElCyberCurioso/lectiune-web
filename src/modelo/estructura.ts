// Estructura de contenido por día (port de lectiune/estructura.py: DiaConfig y tags)

import { entero, verdadero } from './python.ts'

export const DIAS_ORDEN = ['Sabado', 'Domingo', 'Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes'] as const
export type Dia = (typeof DIAS_ORDEN)[number]

/** Días de la estructura antigua (campos `dias_semana` del .json). */
export const DIAS_SEMANA_LEGADO = ['Domingo', 'Lunes', 'Martes', 'Miercoles', 'Jueves'] as const
export type DiaLegado = (typeof DIAS_SEMANA_LEGADO)[number]

/** Tags de la cabecera de cada lección (plantilla Studiu). */
export const TAGS_ENCABEZADO: readonly string[] = [
  'tituloLeccion', 'trimestre', 'anio', 'numeroLeccion',
  'fechaLeccion', 'fechaLeccionTotal', 'tituloEstudio',
  'fechaSabado', 'fechaDomingo', 'fechaLunes', 'fechaMartes',
  'fechaMiercoles', 'fechaJueves', 'fechaViernes',
]

/** Tags de la portada (plantilla Lectiune). */
export const TAGS_LECTIUNE: readonly string[] = [
  'tituloLeccion', 'trimestre', 'anio',
  'fechaInicioTrimestre', 'fechaFinTrimestre',
]

export type TipoBloque = 'texto' | 'pregunta' | 'conclusion'

/** Bloque de contenido. Se conservan tal cual las claves que traiga el .json. */
export interface Bloque {
  tipo: TipoBloque
  num_textos: number
  [clave: string]: unknown
}

/** Estructura de UN día de UNA lección (mismas claves y orden que `DiaConfig.to_dict`). */
export interface DiaConfig {
  tiene_titulo: boolean
  tiene_versiculo: boolean
  tiene_referencia: boolean
  num_parrafos: number
  num_preguntas: number
  tiene_conclusion: boolean
  /** Orden explícito; si no está vacío, manda sobre todo lo demás. */
  tag_order: string[]
  bloques: Bloque[]
  /**
   * Solo web (el escritorio no las conoce y las ignora): campos opcionales del viernes que
   * rellenan los marcadores sueltos "<suplimentar>" y "<studiul zilnic>" de la plantilla.
   * Solo se guardan si no tienen su valor por defecto (`opcionViernes`).
   */
  tiene_suplimentar?: boolean
  tiene_studiul_zilnic?: boolean
}

/** Opciones del viernes que solo existen en la web. */
export const OPCIONES_VIERNES = ['tiene_suplimentar', 'tiene_studiul_zilnic'] as const
export type OpcionViernes = (typeof OPCIONES_VIERNES)[number]

/** "Studiul zilnic" va todas las semanas: activado salvo que se quite; "Suplimentar", al revés. */
const OPCIONES_VIERNES_DEFECTO: Record<OpcionViernes, boolean> = { tiene_suplimentar: false, tiene_studiul_zilnic: true }

/** Valor de una opción del viernes (sin guardar, la de por defecto). */
export const opcionViernes = (cfg: Partial<DiaConfig> | undefined, o: OpcionViernes): boolean =>
  typeof cfg?.[o] === 'boolean' ? cfg[o] : OPCIONES_VIERNES_DEFECTO[o]

const VALORES_DATACLASS: DiaConfig = {
  tiene_titulo: true,
  tiene_versiculo: false,
  tiene_referencia: false,
  num_parrafos: 2,
  num_preguntas: 0,
  tiene_conclusion: true,
  tag_order: [],
  bloques: [],
}

const CLAVES_DIA_CONFIG = Object.keys(VALORES_DATACLASS) as (keyof DiaConfig)[]

/** Copia con las claves en el orden de `to_dict` (listas y bloques copiados). */
export function copiarDiaConfig(cfg: DiaConfig): DiaConfig {
  const copia: DiaConfig = {
    tiene_titulo: cfg.tiene_titulo,
    tiene_versiculo: cfg.tiene_versiculo,
    tiene_referencia: cfg.tiene_referencia,
    num_parrafos: cfg.num_parrafos,
    num_preguntas: cfg.num_preguntas,
    tiene_conclusion: cfg.tiene_conclusion,
    tag_order: [...cfg.tag_order],
    bloques: cfg.bloques.map((b) => ({ ...b })),
  }
  for (const o of OPCIONES_VIERNES) if (typeof cfg[o] === 'boolean' && cfg[o] !== OPCIONES_VIERNES_DEFECTO[o]) copia[o] = cfg[o]
  return copia
}

/** `DiaConfig.from_dict`: solo las claves conocidas; `tag_order` que no sea lista → []. */
export function diaConfigDesdeDict(d: unknown): DiaConfig {
  const origen = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>
  const cfg: Record<string, unknown> = {}
  for (const clave of CLAVES_DIA_CONFIG) {
    cfg[clave] = Object.hasOwn(origen, clave) ? origen[clave] : VALORES_DATACLASS[clave]
  }
  if (!Array.isArray(cfg.tag_order)) cfg.tag_order = []
  if (!Array.isArray(cfg.bloques)) cfg.bloques = []
  for (const o of OPCIONES_VIERNES) if (typeof origen[o] === 'boolean') cfg[o] = origen[o]
  return copiarDiaConfig(cfg as unknown as DiaConfig)
}

function config(parcial: Partial<DiaConfig>): DiaConfig {
  return copiarDiaConfig({ ...VALORES_DATACLASS, ...parcial })
}

/** Configuraciones por defecto (`DIA_CONFIGS_DEFAULT`). Usar `configPorDefecto` para obtener copias. */
const DIA_CONFIGS_DEFAULT: Readonly<Record<Dia, DiaConfig>> = {
  Sabado: config({ tiene_titulo: false, tiene_versiculo: true, tiene_referencia: true, num_parrafos: 1, num_preguntas: 0, tiene_conclusion: false }),
  // Domingo – Jueves arrancan sin bloques: la estructura cambia en cada lección
  Domingo: config({ num_parrafos: 0, num_preguntas: 0, tiene_conclusion: false }),
  Lunes: config({ num_parrafos: 0, num_preguntas: 0, tiene_conclusion: false }),
  Martes: config({ num_parrafos: 0, num_preguntas: 0, tiene_conclusion: false }),
  Miercoles: config({ num_parrafos: 0, num_preguntas: 0, tiene_conclusion: false }),
  Jueves: config({ num_parrafos: 0, num_preguntas: 0, tiene_conclusion: false }),
  Viernes: config({ num_parrafos: 1, num_preguntas: 5, tiene_conclusion: false }),
}

export function configPorDefecto(dia: Dia): DiaConfig {
  return copiarDiaConfig(DIA_CONFIGS_DEFAULT[dia])
}

export function configsPorDefecto(): Record<Dia, DiaConfig> {
  return Object.fromEntries(DIAS_ORDEN.map((d) => [d, configPorDefecto(d)])) as Record<Dia, DiaConfig>
}

/** `_default_tags`: lista de tags generada a partir de los campos (sin orden explícito). */
export function tagsPorDefecto(cfg: DiaConfig, dia: Dia | string): string[] {
  const res: string[] = []
  if (verdadero(cfg.tiene_titulo)) res.push(`titulo${dia}`)
  if (verdadero(cfg.tiene_versiculo)) res.push('versiculoLeccion')
  if (verdadero(cfg.tiene_referencia)) res.push('referencia')

  if (verdadero(cfg.bloques)) {
    let pregIdx = 1
    let txtIdx = 1
    for (const bloque of cfg.bloques) {
      const tipo = bloque.tipo
      const numT = entero(bloque.num_textos ?? 0)
      if (tipo === 'texto') {
        // Párrafo suelto: ocupa un hueco de texto, sin subtextos
        res.push(`texto${dia}${txtIdx++}`)
      } else if (tipo === 'pregunta') {
        res.push(dia === 'Viernes' ? `preguntaDiaria${pregIdx}` : `pregunta${dia}${pregIdx}`)
        pregIdx++
        for (let i = 0; i < numT; i++) res.push(`texto${dia}${txtIdx++}`)
      } else if (tipo === 'conclusion') {
        res.push(`conclusion${dia}`)
        for (let i = 0; i < numT; i++) res.push(`texto${dia}${txtIdx++}`)
      }
    }
    // Viernes: las preguntas diarias van detrás de todos los bloques
    const numPreg = entero(cfg.num_preguntas)
    if (dia === 'Viernes' && numPreg > 0) {
      for (let i = 1; i <= numPreg; i++) res.push(`preguntaDiaria${i}`)
    }
  } else {
    const numPar = entero(cfg.num_parrafos)
    for (let i = 1; i <= numPar; i++) res.push(`texto${dia}${i}`)
    if (verdadero(cfg.tiene_conclusion)) res.push(`conclusion${dia}`)
    const numPreg = entero(cfg.num_preguntas)
    for (let i = 1; i <= numPreg; i++) {
      res.push(dia === 'Viernes' ? `preguntaDiaria${i}` : `pregunta${dia}${i}`)
    }
  }
  return res
}

/** `DiaConfig.tags`: `tag_order` si existe; si no, los tags por defecto. */
export function tagsDia(cfg: DiaConfig, dia: Dia | string): string[] {
  if (verdadero(cfg.tag_order)) return [...cfg.tag_order]
  return tagsPorDefecto(cfg, dia)
}

/** Tags que rellena el paso 2 (títulos, versículo y referencia de la semana). */
export function esTagEstructural(tag: string): boolean {
  return tag.startsWith('titulo') || tag === 'versiculoLeccion' || tag === 'referencia'
}
