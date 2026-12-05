// Edición de la estructura por día (port de ui/diseno_plantilla.py)
import {
  DIAS_ORDEN, configPorDefecto, configsPorDefecto, copiarDiaConfig, opcionViernes, tagsDia, type Bloque, type Dia, type DiaConfig, type TipoBloque,
} from './estructura.ts'
import type { Leccion } from './tipos.ts'

export const MAX_TEXTOS = 10
export const MAX_PREGUNTAS_DIARIAS = 20

export const minimoTextos = (tipo: TipoBloque): number => (tipo === 'pregunta' ? 1 : 0)

/** El viernes solo admite párrafos: sus preguntas son las diarias fijas. */
export const tiposPermitidos = (dia: Dia): TipoBloque[] =>
  dia === 'Viernes' ? ['texto'] : ['texto', 'pregunta', 'conclusion']

export function acotar(valor: unknown, minimo: number, maximo: number): number {
  const n = Math.trunc(Number(valor))
  return Number.isFinite(n) ? Math.min(Math.max(n, minimo), maximo) : minimo
}

/** Bloques que muestra el editor: los guardados o, en sábado y viernes, sus párrafos fijos. */
export function bloquesEditor(cfg: DiaConfig, dia: Dia): Bloque[] {
  if (cfg.bloques.length) {
    return cfg.bloques.map((b) => ({
      tipo: b.tipo,
      num_textos: acotar(b.num_textos ?? 0, minimoTextos(b.tipo), Number.MAX_SAFE_INTEGER),
    }))
  }
  if (dia !== 'Sabado' && dia !== 'Viernes') return []
  return Array.from({ length: Math.max(Number(cfg.num_parrafos) || 0, 0) }, () => ({ tipo: 'texto', num_textos: 0 }))
}

export interface Fijas {
  tiene_titulo: boolean
  tiene_versiculo: boolean
  tiene_referencia: boolean
  /** Solo viernes: preguntas diarias al final */
  num_preguntas: number
  /** Solo viernes: "Suplimentar: <suplimentar>" y "<studiul zilnic>" (opcionales) */
  tiene_suplimentar?: boolean
  tiene_studiul_zilnic?: boolean
}

/** Configuración que se guarda al editar un día (`_current_cfg`): sin `tag_order`. */
export function configDesdeEditor(dia: Dia, fijas: Fijas, bloques: Bloque[]): DiaConfig {
  const lista = bloques.map((b) => ({ tipo: b.tipo, num_textos: Math.max(0, b.num_textos) }))
  const comun = { tiene_titulo: fijas.tiene_titulo, tag_order: [] as string[], bloques: lista }
  if (dia === 'Viernes') {
    // El escritorio deja los valores por defecto (2 párrafos y conclusión); con bloques no se usan,
    // pero sin ellos generarían tags que no se ven en el editor
    const sinBloques = lista.length === 0
    return copiarDiaConfig({
      ...comun,
      tiene_versiculo: false,
      tiene_referencia: false,
      num_parrafos: sinBloques ? 0 : 2,
      num_preguntas: acotar(fijas.num_preguntas, 0, MAX_PREGUNTAS_DIARIAS),
      tiene_conclusion: !sinBloques,
      tiene_suplimentar: opcionViernes(fijas, 'tiene_suplimentar'),
      tiene_studiul_zilnic: opcionViernes(fijas, 'tiene_studiul_zilnic'),
    })
  }
  const sabado = dia === 'Sabado'
  return copiarDiaConfig({
    ...comun,
    tiene_versiculo: sabado && fijas.tiene_versiculo,
    tiene_referencia: sabado && fijas.tiene_referencia,
    num_parrafos: lista.reduce((n, b) => n + b.num_textos, 0),
    num_preguntas: lista.filter((b) => b.tipo === 'pregunta').length,
    tiene_conclusion: lista.some((b) => b.tipo === 'conclusion'),
  })
}

export function copiarEstructura(configs: Record<Dia, DiaConfig>): Record<Dia, DiaConfig> {
  const defecto = configsPorDefecto()
  return Object.fromEntries(DIAS_ORDEN.map((d) => [d, copiarDiaConfig(configs[d] ?? defecto[d])])) as Record<Dia, DiaConfig>
}

/** "Aplicar a TODAS las lecciones". */
export function aplicarATodas(lecciones: Leccion[], origen: number): void {
  lecciones.forEach((l, i) => {
    if (i !== origen) l.dia_configs = copiarEstructura(lecciones[origen].dia_configs)
  })
}

export function restablecerEstructura(lecciones: Leccion[]): void {
  for (const l of lecciones) l.dia_configs = configsPorDefecto()
}

/** Copia la estructura de la lección `origen` a las lecciones `desde`…`hasta` (índices, incluidos). */
export function aplicarARango(lecciones: Leccion[], origen: number, desde: number, hasta: number): number {
  let n = 0
  for (let i = Math.max(0, desde); i <= Math.min(hasta, lecciones.length - 1); i++) {
    if (i === origen) continue
    lecciones[i].dia_configs = copiarEstructura(lecciones[origen].dia_configs)
    n++
  }
  return n
}

/** Datos fijos (título, versículo…) de un día. */
export function fijasDe(cfg: DiaConfig): Fijas {
  return {
    tiene_titulo: Boolean(cfg.tiene_titulo),
    tiene_versiculo: Boolean(cfg.tiene_versiculo),
    tiene_referencia: Boolean(cfg.tiene_referencia),
    num_preguntas: Number(cfg.num_preguntas) || 0,
    tiene_suplimentar: opcionViernes(cfg, 'tiene_suplimentar'),
    tiene_studiul_zilnic: opcionViernes(cfg, 'tiene_studiul_zilnic'),
  }
}

// ---- Editar la estructura de un día con contenido: el texto sigue a su bloque ----

/** Tags de cada bloque: el suyo (párrafo, pregunta o conclusión) y los de sus textos bíblicos. */
export interface TagsBloque {
  propio: string
  huecos: string[]
}

/** Mismo recorrido que `tagsPorDefecto` con bloques, separado por bloque. */
export function tagsDeBloques(dia: Dia, bloques: Bloque[]): TagsBloque[] {
  let pregunta = 1
  let texto = 1
  return bloques.map((b) => {
    if (b.tipo === 'texto') return { propio: `texto${dia}${texto++}`, huecos: [] }
    const propio = b.tipo === 'conclusion'
      ? `conclusion${dia}`
      : dia === 'Viernes' ? `preguntaDiaria${pregunta++}` : `pregunta${dia}${pregunta++}`
    const huecos = Array.from({ length: Math.max(0, Math.trunc(Number(b.num_textos) || 0)) }, () => `texto${dia}${texto++}`)
    return { propio, huecos }
  })
}

/**
 * El día se puede reorganizar moviendo su contenido: sin orden explícito de tags y con los
 * mismos tags que daría el editor (las estructuras antiguas sin bloques pueden no cumplirlo).
 */
export function reubicable(cfg: DiaConfig, dia: Dia): boolean {
  if (cfg.tag_order.length) return false
  const editor = configDesdeEditor(dia, fijasDe(cfg), bloquesEditor(cfg, dia))
  return JSON.stringify(tagsDia(cfg, dia)) === JSON.stringify(tagsDia(editor, dia))
}

/** Algo escrito en un tag: texto del campo o texto bíblico. */
const conContenido = (l: Leccion, tag: string) =>
  Boolean((l.campos_plan[tag] ?? '').trim() || (l.textos_biblicos[tag]?.texto ?? '').trim())

/**
 * Nueva lista de bloques del día. `origen[i]` es el índice en la lista actual del bloque que
 * pasa a la posición `i` (null: bloque nuevo). El tipo de un bloque no cambia.
 */
export interface CambioDia {
  bloques: Bloque[]
  origen: (number | null)[]
  fijas?: Partial<Fijas>
}

/** Correspondencia de tags actual → nuevo y los tags con contenido que se perderían. */
function correspondencia(l: Leccion, dia: Dia, cambio: CambioDia): { mapa: Map<string, string>; perdidos: string[] } {
  const cfg = l.dia_configs[dia] ?? configPorDefecto(dia)
  const antes = tagsDeBloques(dia, bloquesEditor(cfg, dia))
  const despues = tagsDeBloques(dia, cambio.bloques)
  const mapa = new Map<string, string>()
  cambio.origen.forEach((o, i) => {
    if (o === null || !antes[o] || !despues[i]) return
    mapa.set(antes[o].propio, despues[i].propio)
    antes[o].huecos.forEach((h, k) => {
      if (k < despues[i].huecos.length) mapa.set(h, despues[i].huecos[k])
    })
  })
  const perdidos = antes.flatMap((b) => [b.propio, ...b.huecos]).filter((tag) => !mapa.has(tag) && conContenido(l, tag))
  return { mapa, perdidos }
}

/** Tags con algo escrito que desaparecen con el cambio (bloques quitados o huecos de menos). */
export function contenidoPerdido(l: Leccion, dia: Dia, cambio: CambioDia): string[] {
  const cfg = l.dia_configs[dia] ?? configPorDefecto(dia)
  if (!reubicable(cfg, dia)) return []
  return correspondencia(l, dia, cambio).perdidos
}

/**
 * Cambia la estructura del día y, si se puede, lleva el contenido de cada bloque (texto del
 * campo y textos bíblicos) a sus tags nuevos. Lo de los bloques quitados se borra.
 */
export function editarDia(l: Leccion, dia: Dia, cambio: CambioDia): void {
  const cfg = l.dia_configs[dia] ?? configPorDefecto(dia)
  const nueva = configDesdeEditor(dia, { ...fijasDe(cfg), ...cambio.fijas }, cambio.bloques)
  if (reubicable(cfg, dia)) {
    const { mapa } = correspondencia(l, dia, cambio)
    const antes = tagsDeBloques(dia, bloquesEditor(cfg, dia)).flatMap((b) => [b.propio, ...b.huecos])
    const campos = new Map(antes.filter((t) => t in l.campos_plan).map((t) => [t, l.campos_plan[t]]))
    const biblicos = new Map(antes.filter((t) => t in l.textos_biblicos).map((t) => [t, l.textos_biblicos[t]]))
    for (const t of antes) {
      delete l.campos_plan[t]
      delete l.textos_biblicos[t]
    }
    for (const [viejo, nuevo] of mapa) {
      if (campos.has(viejo)) l.campos_plan[nuevo] = campos.get(viejo)!
      if (biblicos.has(viejo)) l.textos_biblicos[nuevo] = biblicos.get(viejo)!
    }
  }
  l.dia_configs[dia] = nueva
}

/** Operaciones del editor como `CambioDia` (sobre los bloques actuales). */
export const operaciones = {
  anadir(bloques: Bloque[], posicion: number, tipo: TipoBloque): CambioDia {
    const origen: (number | null)[] = bloques.map((_, i) => i)
    origen.splice(posicion, 0, null)
    const lista = [...bloques]
    lista.splice(posicion, 0, { tipo, num_textos: minimoTextos(tipo) })
    return { bloques: lista, origen }
  },
  quitar(bloques: Bloque[], i: number): CambioDia {
    return { bloques: bloques.filter((_, j) => j !== i), origen: bloques.map((_, j) => j).filter((j) => j !== i) }
  },
  mover(bloques: Bloque[], i: number, paso: -1 | 1): CambioDia {
    const origen = bloques.map((_, j) => j)
    ;[origen[i], origen[i + paso]] = [origen[i + paso], origen[i]]
    return { bloques: origen.map((j) => bloques[j]), origen }
  },
  textos(bloques: Bloque[], i: number, n: number): CambioDia {
    return { bloques: bloques.map((b, j) => (j === i ? { ...b, num_textos: n } : b)), origen: bloques.map((_, j) => j) }
  },
  fijas(bloques: Bloque[], fijas: Partial<Fijas>): CambioDia {
    return { bloques, origen: bloques.map((_, j) => j), fijas }
  },
}

/**
 * Copia los bloques de un día a otros días de la misma lección. Cada destino conserva sus
 * secciones fijas y solo recibe los tipos de bloque que admite (el viernes, solo párrafos).
 */
export function copiarDia(l: Leccion, origen: Dia, destinos: Dia[]): void {
  const defecto = configsPorDefecto()
  const bloques = bloquesEditor(l.dia_configs[origen] ?? defecto[origen], origen)
  for (const destino of destinos) {
    if (destino === origen) continue
    const permitidos = tiposPermitidos(destino)
    const lista = bloques
      .filter((b) => permitidos.includes(b.tipo))
      .map((b) => ({ tipo: b.tipo, num_textos: b.num_textos }))
    l.dia_configs[destino] = configDesdeEditor(destino, fijasDe(l.dia_configs[destino] ?? defecto[destino]), lista)
  }
}
