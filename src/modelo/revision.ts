// Qué falta por rellenar en cada lección, para revisarlo antes de generar
import { contenidoLeccion } from './contenido.ts'
import { DIAS_ORDEN, tagsDia, type Dia } from './estructura.ts'
import type { Leccion } from './tipos.ts'
import { camposViernesActivos } from './viernes.ts'

export type TipoPendiente =
  | 'tituloEstudio' | 'titulo' | 'versiculo' | 'texto' | 'pregunta' | 'conclusion' | 'biblico' | 'studiulZilnic' | 'suplimentar'

export interface Pendiente {
  dia: Dia | null
  tag: string
  tipo: TipoPendiente
  /** Dónde se rellena: editor de lección (paso 2) o contenido (paso 4) */
  donde: 'editor' | 'contenido'
}

const vacio = (v: string | undefined) => !(v ?? '').trim()

export function pendientesLeccion(l: Leccion): Pendiente[] {
  const res: Pendiente[] = []
  if (vacio(l.titulo_estudio)) res.push({ dia: null, tag: 'titulo_estudio', tipo: 'tituloEstudio', donde: 'editor' })
  for (const dia of DIAS_ORDEN) {
    const cfg = l.dia_configs[dia]
    if (!cfg) continue
    for (const tag of tagsDia(cfg, dia)) {
      if (tag.startsWith('titulo') && vacio(l.campos_plan[tag])) res.push({ dia, tag, tipo: 'titulo', donde: 'editor' })
      if ((tag === 'versiculoLeccion' || tag === 'referencia') && vacio(l.campos_plan[tag])) {
        // Versículo y referencia se rellenan juntos: un solo aviso
        if (!res.some((p) => p.tipo === 'versiculo')) res.push({ dia, tag, tipo: 'versiculo', donde: 'editor' })
      }
    }
  }
  for (const { dia, elementos } of contenidoLeccion(l)) {
    for (const e of elementos) {
      if (e.tipo === 'biblico') {
        for (const tag of e.tags) {
          if (vacio(l.textos_biblicos[tag]?.texto)) res.push({ dia, tag, tipo: 'biblico', donde: 'contenido' })
        }
      } else if (vacio(l.campos_plan[e.tag])) {
        res.push({ dia, tag: e.tag, tipo: e.tipo, donde: 'contenido' })
      }
    }
  }
  // Campos sueltos del viernes activados en su estructura ("Studiul zilnic", "Suplimentar")
  if (l.dia_configs.Viernes) {
    for (const c of camposViernesActivos(l.dia_configs.Viernes)) {
      if (vacio(l.campos_plan[c.campo])) res.push({ dia: 'Viernes', tag: c.campo, tipo: c.campo, donde: 'contenido' })
    }
  }
  return res
}

/** Pendientes de todas las lecciones (solo las que tienen alguno). */
export function pendientesProyecto(lecciones: Leccion[]): { leccion: number; pendientes: Pendiente[] }[] {
  return lecciones
    .map((l, leccion) => ({ leccion, pendientes: pendientesLeccion(l) }))
    .filter((r) => r.pendientes.length)
}

/** Recuento por tipo, para resumir una lección en una línea. */
export function resumen(pendientes: Pendiente[]): Partial<Record<TipoPendiente, number>> {
  const r: Partial<Record<TipoPendiente, number>> = {}
  for (const p of pendientes) r[p.tipo] = (r[p.tipo] ?? 0) + 1
  return r
}
