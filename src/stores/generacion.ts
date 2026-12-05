// Plantillas del paso 2 (las del repositorio o las que suba el usuario) y último documento generado
import { createStore, del, get, set } from 'idb-keyval'
import { defineStore } from 'pinia'
import { reactive, shallowRef } from 'vue'
import { detectarRol, ejecutarDocx } from '../docx/cliente.ts'
import type { ResultadoDocx, RolPlantilla } from '../docx/generarWord.ts'
import { TIPO_DOCX, abrirFichero } from '../io/archivos.ts'
import type { Proyecto } from '../modelo/tipos.ts'

/** 'estilos' no se usa si el usuario no elige una. */
export type ClasePlantilla = 'inicial' | 'repetida' | 'estilos'

export interface Plantilla {
  nombre: string
  datos: ArrayBuffer
}

export const FICHERO_PLANTILLA: Readonly<Record<ClasePlantilla, string>> = {
  inicial: 'plantillaLectiune.docx',
  repetida: 'plantillaStudiu.docx',
  estilos: 'plantillaEstilos.docx',
}

export const useGeneracionStore = defineStore('generacion', () => {
  /** Plantillas subidas por el usuario (null: la incluida en la web). Se recuerdan en IndexedDB. */
  const propias = reactive<Record<ClasePlantilla, Plantilla | null>>({ inicial: null, repetida: null, estilos: null })
  /** Documento del paso 2, en memoria para la pestaña 4. */
  const documento = shallowRef<{ nombre: string; datos: Uint8Array } | null>(null)

  let almacen: ReturnType<typeof createStore> | null = null
  const base = () => (almacen ??= createStore('lectiune-plantillas', 'plantillas'))

  let cargadas: Promise<void> | null = null
  function cargar(): Promise<void> {
    return (cargadas ??= (async () => {
      for (const clase of ['inicial', 'repetida', 'estilos'] as const) {
        try {
          const p = await get<Plantilla>(clase, base())
          if (p && !propias[clase]) propias[clase] = p
        } catch {
          // sin IndexedDB: solo las incluidas
        }
      }
    })())
  }

  /** Qué parece cada plantilla en uso (portada o estudio), para avisar si están cambiadas. */
  const roles = reactive<Record<'inicial' | 'repetida', RolPlantilla>>({ inicial: null, repetida: null })

  async function comprobarRol(clase: 'inicial' | 'repetida'): Promise<void> {
    try {
      roles[clase] = await detectarRol(await datos(clase))
    } catch {
      roles[clase] = null
    }
  }
  const comprobarRoles = () => Promise.all([comprobarRol('inicial'), comprobarRol('repetida')])

  async function guardarPropia(clase: ClasePlantilla, p: Plantilla | null): Promise<void> {
    propias[clase] = p
    try {
      if (p) await set(clase, p, base())
      else await del(clase, base())
    } catch {
      // sin IndexedDB: se usa igualmente en esta sesión
    }
    if (clase !== 'estilos') await comprobarRol(clase)
  }

  async function usarOtra(clase: ClasePlantilla): Promise<void> {
    const elegido = await abrirFichero(TIPO_DOCX)
    if (!elegido) return
    await guardarPropia(clase, { nombre: elegido.fichero.name, datos: await elegido.fichero.arrayBuffer() })
  }

  async function usarIncluida(clase: ClasePlantilla): Promise<void> {
    await guardarPropia(clase, null)
  }

  /** Intercambia la plantilla inicial y la repetida (las incluidas pasan como ficheros propios). */
  async function intercambiar(): Promise<void> {
    await cargar()
    const comoPropia = async (clase: 'inicial' | 'repetida'): Promise<Plantilla> =>
      propias[clase] ?? { nombre: FICHERO_PLANTILLA[clase], datos: await datos(clase) }
    const [inicial, repetida] = [await comoPropia('inicial'), await comoPropia('repetida')]
    await guardarPropia('inicial', repetida)
    await guardarPropia('repetida', inicial)
  }

  /** Bytes de la plantilla en uso. */
  async function datos(clase: ClasePlantilla): Promise<ArrayBuffer> {
    await cargar()
    const propia = propias[clase]
    if (propia) return propia.datos
    const r = await fetch(`${import.meta.env.BASE_URL}plantillas/${FICHERO_PLANTILLA[clase]}`)
    if (!r.ok) throw new Error(`${FICHERO_PLANTILLA[clase]}: HTTP ${r.status}`)
    return r.arrayBuffer()
  }

  /** Documento del paso 2 (en un worker); queda guardado para el paso 4. */
  async function generarBase(p: Proyecto, progreso: (hecho: number, total: number) => void): Promise<ResultadoDocx> {
    const inicial = p.usar_plantilla_inicial ? await datos('inicial') : null
    const repetida = p.usar_plantilla_repetida ? await datos('repetida') : null
    const r = await ejecutarDocx({ tipo: 'base', proyecto: p, inicial, repetida }, progreso)
    documento.value = { nombre: r.nombre, datos: r.datos }
    return r
  }

  /** Documento final del paso 4 a partir de `entrada` (en un worker). */
  async function generarFinal(
    p: Proyecto,
    entrada: { nombre: string; datos: Uint8Array },
    progreso: (hecho: number, total: number) => void,
  ): Promise<ResultadoDocx> {
    await cargar()
    const estilos = propias.estilos?.datos ?? null
    // Copia: el worker se queda con los bytes que recibe
    return ejecutarDocx({ tipo: 'final', proyecto: p, entrada: entrada.datos.slice(), nombre: entrada.nombre, estilos }, progreso)
  }

  return { propias, roles, documento, cargar, comprobarRoles, usarOtra, usarIncluida, intercambiar, datos, generarBase, generarFinal }
})
