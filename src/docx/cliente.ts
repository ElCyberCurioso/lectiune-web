// Lanza una generación de Word en un worker propio y lo cierra al terminar
import type { RespuestaDocx, TareaDocx } from './docx.worker.ts'
import { ErrorDocx } from './errores.ts'
import type { ResultadoDocx, RolPlantilla } from './generarWord.ts'

export type { TareaDocx }

export function ejecutarDocx(tarea: Exclude<TareaDocx, { tipo: 'rol' }>, progreso: (hecho: number, total: number) => void): Promise<ResultadoDocx> {
  return ejecutar<ResultadoDocx>(tarea, progreso)
}

/** Rol de una plantilla según sus tags (portada o estudio); null si no se puede saber. */
export function detectarRol(datos: ArrayBuffer): Promise<RolPlantilla> {
  return ejecutar<RolPlantilla>({ tipo: 'rol', datos }, () => {})
}

function ejecutar<T>(tarea: TareaDocx, progreso: (hecho: number, total: number) => void): Promise<T> {
  const worker = new Worker(new URL('./docx.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<T>((resolver, rechazar) => {
    worker.onmessage = (e: MessageEvent<RespuestaDocx>) => {
      const r = e.data
      if (r.tipo === 'progreso') progreso(r.hecho, r.total)
      else if (r.tipo === 'fin') resolver(r.resultado as T)
      else if (r.codigo) rechazar(new ErrorDocx(r.codigo, r.params))
      else rechazar(new Error(r.mensaje))
    }
    worker.onerror = (e) => rechazar(new Error(e.message))
    worker.postMessage(tarea)
  }).finally(() => worker.terminate())
}
