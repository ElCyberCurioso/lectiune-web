// Aplicar un cambio de estructura a un día con las confirmaciones de siempre: estructura antigua
// con texto escrito (una vez por día) y texto que se borraría. Lo usan el editor de estructura y
// los controles de cada campo en la pantalla de contenido.
import { contenidoPerdido, editarDia, reubicable, type CambioDia } from '../modelo/disenador.ts'
import { configPorDefecto, tagsDia, type Dia } from '../modelo/estructura.ts'
import type { Leccion } from '../modelo/tipos.ts'

type Traducir = (clave: string, params?: Record<string, unknown>) => string

const escrito = (l: Leccion, tag: string) =>
  Boolean((l.campos_plan[tag] ?? '').trim() || (l.textos_biblicos[tag]?.texto ?? '').trim())

/**
 * @param aceptados días cuyo aviso de estructura antigua ya se aceptó (no se repite)
 * @returns si se aplicó
 */
export function cambiarEstructura(l: Leccion, dia: Dia, cambio: CambioDia, t: Traducir, aceptados: Set<Dia>): boolean {
  const cfg = l.dia_configs[dia] ?? configPorDefecto(dia)
  if (!reubicable(cfg, dia) && !aceptados.has(dia) && tagsDia(cfg, dia).some((tag) => escrito(l, tag))) {
    if (!confirm(t('estructura.confirmarDesalineado'))) return false
    aceptados.add(dia)
  }
  const perdidos = contenidoPerdido(l, dia, cambio)
  if (perdidos.length && !confirm(t('estructura.confirmarPerdida', { n: perdidos.length, tags: perdidos.join(', ') }))) return false
  editarDia(l, dia, cambio)
  return true
}
