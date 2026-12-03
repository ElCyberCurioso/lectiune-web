// Modelos de estructura con nombre, guardados en el navegador para reutilizarlos entre trimestres
import { copiarEstructura } from './disenador.ts'
import type { Dia, DiaConfig } from './estructura.ts'
import type { Leccion } from './tipos.ts'

export interface ModeloEstructura {
  nombre: string
  configs: Record<Dia, DiaConfig>
}

const CLAVE = 'lectiune.modelos'

export function leerModelos(almacen: Pick<Storage, 'getItem'> = localStorage): ModeloEstructura[] {
  try {
    const lista = JSON.parse(almacen.getItem(CLAVE) ?? '[]')
    return Array.isArray(lista) ? lista.filter((m) => typeof m?.nombre === 'string' && m.configs) : []
  } catch {
    return []
  }
}

function escribir(lista: ModeloEstructura[], almacen: Pick<Storage, 'setItem'>): ModeloEstructura[] {
  almacen.setItem(CLAVE, JSON.stringify(lista))
  return lista
}

/** Guarda (o reemplaza, si ya hay uno con ese nombre) la estructura de una lección. */
export function guardarModelo(
  nombre: string,
  leccion: Leccion,
  almacen: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): ModeloEstructura[] {
  const limpio = nombre.trim()
  const modelo = { nombre: limpio, configs: copiarEstructura(leccion.dia_configs) }
  const resto = leerModelos(almacen).filter((m) => m.nombre !== limpio)
  return escribir([...resto, modelo].sort((a, b) => a.nombre.localeCompare(b.nombre)), almacen)
}

export function borrarModelo(nombre: string, almacen: Pick<Storage, 'getItem' | 'setItem'> = localStorage): ModeloEstructura[] {
  return escribir(leerModelos(almacen).filter((m) => m.nombre !== nombre), almacen)
}

/** Aplica el modelo a las lecciones `desde`…`hasta` (índices, incluidos). */
export function aplicarModelo(modelo: ModeloEstructura, lecciones: Leccion[], desde: number, hasta: number): number {
  let n = 0
  for (let i = Math.max(0, desde); i <= Math.min(hasta, lecciones.length - 1); i++) {
    lecciones[i].dia_configs = copiarEstructura(modelo.configs)
    n++
  }
  return n
}
