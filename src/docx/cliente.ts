// Lanza una generación de Word en un worker propio y lo cierra al terminar
import type { RespuestaDocx, TareaDocx } from './docx.worker.ts'
import { ErrorDocx } from './errores.ts'
import type { ResultadoDocx } from './generarWord.ts'

export type { TareaDocx }

export function ejecutarDocx(tarea: TareaDocx, progreso: (hecho: number, total: number) => void): Promise<ResultadoDocx> {
  const worker = new Worker(new URL('./docx.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<ResultadoDocx>((resolver, rechazar) => {
    worker.onmessage = (e: MessageEvent<RespuestaDocx>) => {
      const r = e.data
      if (r.tipo === 'progreso') progreso(r.hecho, r.total)
      else if (r.tipo === 'fin') resolver(r.resultado as ResultadoDocx)
      else if (r.codigo) rechazar(new ErrorDocx(r.codigo, r.params))
      else rechazar(new Error(r.mensaje))
    }
    worker.onerror = (e) => rechazar(new Error(e.message))
    worker.postMessage(tarea)
  }).finally(() => worker.terminate())
}
