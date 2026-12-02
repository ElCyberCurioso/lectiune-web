// Autoguardado de la sesión en IndexedDB (sobrevive a recargas y cierres del navegador)

import { createStore, del, get, set } from 'idb-keyval'

export interface Sesion {
  /** Proyecto serializado igual que el .json. */
  proyecto: string
  /** Texto del último abrir/guardar en fichero (para saber si hay cambios sin guardar). */
  guardado: string | null
  /** Nombre del último fichero abierto o guardado. */
  nombre: string | null
  /** ms desde epoch */
  fecha: number
}

const almacen = createStore('lectiune', 'sesion')
const CLAVE = 'actual'

export async function guardarSesion(sesion: Sesion): Promise<void> {
  await set(CLAVE, sesion, almacen)
}

export async function leerSesion(): Promise<Sesion | null> {
  try {
    return (await get<Sesion>(CLAVE, almacen)) ?? null
  } catch {
    return null // navegación privada sin IndexedDB, etc.
  }
}

export async function borrarSesion(): Promise<void> {
  try {
    await del(CLAVE, almacen)
  } catch {
    // sin IndexedDB no hay nada que borrar
  }
}
