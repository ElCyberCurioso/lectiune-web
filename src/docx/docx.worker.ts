// Generación de documentos Word fuera del hilo principal (la interfaz no se congela)
import type { Proyecto } from '../modelo/tipos.ts'
import { ErrorDocx } from './errores.ts'
import { generarFinal } from './generarFinal.ts'
import { generarDocumento, rolPlantilla, type DatosDocx } from './generarWord.ts'

export type TareaDocx =
  | { tipo: 'base'; proyecto: Proyecto; inicial: DatosDocx | null; repetida: DatosDocx | null }
  | { tipo: 'final'; proyecto: Proyecto; entrada: DatosDocx; nombre: string; estilos: DatosDocx | null }
  /** Qué plantilla parece (portada o estudio), por sus tags */
  | { tipo: 'rol'; datos: DatosDocx }

export type RespuestaDocx =
  | { tipo: 'progreso'; hecho: number; total: number }
  | { tipo: 'fin'; resultado: unknown }
  | { tipo: 'error'; codigo: string | null; params: Record<string, string>; mensaje: string }

const responder = (r: RespuestaDocx, transferir: Transferable[] = []) => self.postMessage(r, { transfer: transferir })

self.onmessage = async (e: MessageEvent<TareaDocx>) => {
  const tarea = e.data
  const progreso = (hecho: number, total: number) => responder({ tipo: 'progreso', hecho, total })
  try {
    if (tarea.tipo === 'rol') {
      responder({ tipo: 'fin', resultado: await rolPlantilla(tarea.datos) })
      return
    }
    const r =
      tarea.tipo === 'base'
        ? await generarDocumento(tarea.proyecto, { inicial: tarea.inicial, repetida: tarea.repetida }, progreso)
        : await generarFinal(tarea.entrada, tarea.nombre, tarea.proyecto, tarea.estilos, progreso)
    responder({ tipo: 'fin', resultado: r }, [r.datos.buffer])
  } catch (err) {
    responder(
      err instanceof ErrorDocx
        ? { tipo: 'error', codigo: err.codigo, params: err.params, mensaje: err.message }
        : { tipo: 'error', codigo: null, params: {}, mensaje: (err as Error)?.message ?? String(err) },
    )
  }
}
