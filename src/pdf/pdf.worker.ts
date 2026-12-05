// Trabajo pesado de las pestañas PDF fuera del hilo principal (mupdf.js, ~10 MB de WASM)
import type { Tarea, Respuesta } from './cliente.ts'

const enviar = (r: Respuesta) => self.postMessage(r)

self.onmessage = async (e: MessageEvent<Tarea>) => {
  const tarea = e.data
  const progreso = (fase: string, hechas: number, total: number) => enviar({ tipo: 'progreso', fase, hechas, total })
  try {
    // Importación diferida: si el WASM no carga, el error llega a la pantalla
    const { crearAnexo, detectarEnPdf } = await import('./anexo.ts')
    const { abrirPdf, filtrarPdf } = await import('./filtrar.ts')
    const { leerBloques, leerPagina } = await import('./pagina.ts')
    const guia = (datos: Uint8Array) => {
      const doc = abrirPdf(datos)
      const n = doc.countPages()
      const texto: string[] = []
      const bloques: ReturnType<typeof leerBloques>[] = []
      for (let i = 0; i < n; i++) {
        progreso('leyendo', i + 1, n)
        const pagina = doc.loadPage(i)
        texto.push(leerPagina(pagina).texto)
        bloques.push(leerBloques(pagina))
      }
      return { texto, bloques }
    }
    const resultado =
      tarea.tipo === 'guia'
        ? guia(tarea.datos)
        : tarea.tipo === 'filtrar'
        ? filtrarPdf(tarea.datos, (h, t) => progreso('filtrando', h, t), tarea.opciones)
        : tarea.tipo === 'detectar'
          ? detectarEnPdf(tarea.datos, progreso)
          : crearAnexo(tarea.datos, tarea.apariciones, tarea.textos, tarea.opciones, progreso)
    enviar({ tipo: 'fin', resultado })
  } catch (error) {
    const { codigo, message } = error as { codigo?: string; message: string }
    enviar({ tipo: 'error', codigo: codigo ?? null, mensaje: message ?? String(error) })
  }
}
