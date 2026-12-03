// Proyectos recientes: nombre, copia del contenido y, si el navegador lo permite, el fichero
import { createStore, get, set } from 'idb-keyval'
import type { ManejadorFichero } from './archivos.ts'

export interface Reciente {
  nombre: string
  /** Copia del .json en el último abrir/guardar (sirve si no se puede leer el fichero) */
  texto: string
  /** ms desde epoch */
  fecha: number
  manejador: ManejadorFichero | null
}

const MAXIMO = 8
const CLAVE = 'lista'
let almacen: ReturnType<typeof createStore> | null = null
const base = () => (almacen ??= createStore('lectiune-recientes', 'recientes'))

export async function leerRecientes(): Promise<Reciente[]> {
  try {
    return (await get<Reciente[]>(CLAVE, base())) ?? []
  } catch {
    return []
  }
}

/** Pone `r` el primero de la lista (sin repetir nombre) y devuelve la lista nueva. */
export async function anotarReciente(r: Reciente): Promise<Reciente[]> {
  const lista = [r, ...(await leerRecientes()).filter((x) => x.nombre !== r.nombre)].slice(0, MAXIMO)
  try {
    await set(CLAVE, lista, base())
  } catch {
    try {
      // Algunos navegadores no guardan manejadores de fichero: sin ellos
      await set(CLAVE, lista.map((x) => ({ ...x, manejador: null })), base())
    } catch {
      // sin IndexedDB no hay recientes
    }
  }
  return lista
}

interface ConPermisos {
  queryPermission?: (o: { mode: string }) => Promise<string>
  requestPermission?: (o: { mode: string }) => Promise<string>
}

/** Texto actual del fichero si se puede leer; si no, la copia guardada. */
export async function leerReciente(r: Reciente): Promise<{ texto: string; manejador: ManejadorFichero | null }> {
  const m = r.manejador as (ManejadorFichero & ConPermisos) | null
  if (m) {
    try {
      const modo = { mode: 'readwrite' }
      let permiso = (await m.queryPermission?.(modo)) ?? 'granted'
      if (permiso !== 'granted') permiso = (await m.requestPermission?.(modo)) ?? 'denied'
      if (permiso === 'granted') return { texto: await (await m.getFile()).text(), manejador: m }
    } catch {
      // fichero movido o sin permiso: la copia
    }
  }
  return { texto: r.texto, manejador: null }
}
