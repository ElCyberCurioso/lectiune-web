// Lanza cada tarea PDF en un worker propio y lo cierra al terminar (libera la memoria del WASM)
import type { InformeAnexo, OpcionesAnexo } from './anexo.ts'
import type { Filtrado, OpcionesFiltrado } from './filtrar.ts'
import type { BloquePdf } from './pagina.ts'
import type { Aparicion } from './referencias.ts'

export type Tarea =
  | { tipo: 'filtrar'; datos: Uint8Array; opciones: OpcionesFiltrado }
  | { tipo: 'detectar'; datos: Uint8Array }
  | { tipo: 'guia'; datos: Uint8Array }
  | { tipo: 'anexo'; datos: Uint8Array; apariciones: Aparicion[]; textos: Record<string, string>; opciones: OpcionesAnexo }

export interface Resultados {
  filtrar: Filtrado
  detectar: Aparicion[]
  /** Texto y bloques con fuentes de cada página */
  guia: { texto: string[]; bloques: BloquePdf[][] }
  anexo: { datos: Uint8Array; informe: InformeAnexo }
}

export type Respuesta =
  | { tipo: 'progreso'; fase: string; hechas: number; total: number }
  | { tipo: 'fin'; resultado: unknown }
  | { tipo: 'error'; codigo: string | null; mensaje: string }

export class ErrorPdf extends Error {
  codigo: string | null
  constructor(codigo: string | null, mensaje: string) {
    super(mensaje)
    this.codigo = codigo
  }
}

export function ejecutarPdf<T extends Tarea['tipo']>(
  tarea: Extract<Tarea, { tipo: T }>,
  progreso: (fase: string, hechas: number, total: number) => void,
): Promise<Resultados[T]> {
  const worker = new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Resultados[T]>((resolver, rechazar) => {
    worker.onmessage = (e: MessageEvent<Respuesta>) => {
      const r = e.data
      if (r.tipo === 'progreso') progreso(r.fase, r.hechas, r.total)
      else if (r.tipo === 'fin') resolver(r.resultado as Resultados[T])
      else rechazar(new ErrorPdf(r.codigo, r.mensaje))
    }
    worker.onerror = (e) => rechazar(new ErrorPdf(null, e.message))
    worker.postMessage(tarea)
  }).finally(() => worker.terminate())
}
