// Paso activo, lección seleccionada (compartida entre pasos) y campo al que saltar
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useProyectoStore } from './proyecto.ts'

export const PASOS = ['filtrar', 'generador', 'estructura', 'contenido', 'biblico'] as const
export type IdPaso = (typeof PASOS)[number] | 'diag'

const CLAVE_PASO = 'lectiune.paso'

export const useNavegacionStore = defineStore('navegacion', () => {
  const diag = new URLSearchParams(location.search).has('diag')
  const guardado = sessionStorage.getItem(CLAVE_PASO) as IdPaso | null
  const paso = ref<IdPaso>(diag ? 'diag' : guardado && PASOS.includes(guardado as never) ? guardado : 'generador')
  /** Lección elegida en los pasos 3 y 4 y en el editor. */
  const leccion = ref(0)
  /** Editor de lección abierto en el paso 2 (null: lista). */
  const editando = ref<number | null>(null)
  /** Campo del paso 4 al que llevar el foco cuando se muestre. */
  const foco = ref<string | null>(null)
  /** Pasos que ya han producido su fichero en esta sesión. */
  const hechos = ref(new Set<IdPaso>())

  const proyecto = useProyectoStore()
  const total = () => proyecto.proyecto.lecciones.length

  watch(paso, (id) => {
    sessionStorage.setItem(CLAVE_PASO, id)
    window.scrollTo({ top: 0 })
  })
  watch(total, (n) => {
    leccion.value = Math.max(0, Math.min(leccion.value, n - 1))
    if (editando.value !== null && editando.value >= n) editando.value = null
  })
  // Otro proyecto: se vuelve al principio
  watch(
    () => proyecto.proyecto,
    () => {
      leccion.value = 0
      editando.value = null
      hechos.value = new Set()
    },
  )

  function moverLeccion(paso: -1 | 1): void {
    leccion.value = Math.max(0, Math.min(total() - 1, leccion.value + paso))
    if (editando.value !== null) editando.value = leccion.value
  }

  /** Abre el paso 4 en la lección `i` con el foco en `tag`. */
  function irACampo(i: number, tag: string): void {
    leccion.value = i
    foco.value = tag
    paso.value = 'contenido'
  }

  /** Abre el editor de la lección `i` (paso 2). */
  function irAEditor(i: number): void {
    leccion.value = i
    editando.value = i
    paso.value = 'generador'
  }

  function marcarHecho(id: IdPaso): void {
    hechos.value = new Set(hechos.value).add(id)
  }

  return { paso, leccion, editando, foco, hechos, moverLeccion, irACampo, irAEditor, marcarHecho }
})
