// Guía de estudio (PDF) leída en el paso 4: texto de cada lección y día para rellenar los campos
import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { ejecutarPdf } from '../pdf/cliente.ts'
import { segmentarGuia, type LeccionGuia } from '../pdf/guia.ts'
import { analizarGuia, comoTextoGuia, type LeccionPdf } from '../pdf/importar.ts'

export const useGuiaStore = defineStore('guia', () => {
  const nombre = ref<string | null>(null)
  /** Solo en memoria: el PDF es del usuario y no se guarda */
  const lecciones = shallowRef<LeccionGuia[]>([])
  /** La misma guía leída por tipos de letra (para importar cada parte en su campo) */
  const estructuradas = shallowRef<LeccionPdf[]>([])
  const progreso = ref<{ hecho: number; total: number } | null>(null)
  const error = ref<string | null>(null)

  async function cargar(f: File): Promise<void> {
    if (progreso.value) return
    error.value = null
    progreso.value = { hecho: 0, total: 1 }
    try {
      const r = await ejecutarPdf({ tipo: 'guia', datos: new Uint8Array(await f.arrayBuffer()) }, (_fase, hecho, total) => {
        progreso.value = { hecho, total }
      })
      estructuradas.value = analizarGuia(r.bloques)
      // Sin "Studiul N" en el texto (guía filtrada), el texto de cada día sale de la lectura por tipos de letra
      const porTexto = segmentarGuia(r.texto)
      lecciones.value = porTexto.length ? porTexto : estructuradas.value.map(comoTextoGuia)
      nombre.value = f.name
      if (!lecciones.value.length && !estructuradas.value.length) error.value = 'guia.sinLecciones'
    } catch (e) {
      error.value = (e as { codigo?: string }).codigo === 'pdfNoValido' ? 'pdf.errores.pdfNoValido' : 'guia.errorLectura'
    } finally {
      progreso.value = null
    }
  }

  /** Lección `i` del proyecto (desde 0) → "Studiul i+1" de la guía. */
  const deLeccion = (i: number): LeccionGuia | undefined => lecciones.value.find((l) => l.numero === i + 1)
  const estructuradaDe = (i: number): LeccionPdf | undefined => estructuradas.value.find((l) => l.numero === i + 1)

  return { nombre, lecciones, estructuradas, progreso, error, cargar, deLeccion, estructuradaDe }
})
