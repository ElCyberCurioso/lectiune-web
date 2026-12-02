// Versionado de la estructura de los .json (port de migrar_dia_configs)

import type { Dia, DiaConfig } from './estructura.ts'
import { verdadero } from './python.ts'

/**
 * 1 → estructura original (el viernes no tenía título)
 * 2 → el viernes admite <tituloViernes>
 */
export const VERSION_ESTRUCTURA = 2

/** Adapta las configuraciones de un proyecto antiguo a la versión actual. Devuelve si cambió algo. */
export function migrarDiaConfigs(configs: Partial<Record<Dia, DiaConfig>>, version: number): boolean {
  let cambiado = false
  if (version < 2) {
    const cfg = configs.Viernes
    if (cfg) {
      if (!verdadero(cfg.tiene_titulo)) {
        cfg.tiene_titulo = true
        cambiado = true
      }
      if (verdadero(cfg.tag_order) && !cfg.tag_order.includes('tituloViernes')) {
        cfg.tag_order.unshift('tituloViernes')
        cambiado = true
      }
    }
  }
  return cambiado
}
