// Edición de la estructura por día (port de ui/diseno_plantilla.py)
import { DIAS_ORDEN, configsPorDefecto, copiarDiaConfig, type Bloque, type Dia, type DiaConfig, type TipoBloque } from './estructura.ts'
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

/** Datos fijos (título, versículo…) que conserva un día al recibir bloques de otro. */
function fijasDe(cfg: DiaConfig): Fijas {
  return {
    tiene_titulo: Boolean(cfg.tiene_titulo),
    tiene_versiculo: Boolean(cfg.tiene_versiculo),
    tiene_referencia: Boolean(cfg.tiene_referencia),
    num_preguntas: Number(cfg.num_preguntas) || 0,
  }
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
