// Estado del proyecto abierto: datos, fichero de origen, cambios sin guardar y autoguardado

import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { i18n } from '../i18n'
import {
  TIPO_JSON, abrirFichero, escribirEn, guardarComo as guardarComoFichero, siguienteVersion,
  type ManejadorFichero,
} from '../io/archivos.ts'
import { guardarSesion, leerSesion } from '../io/persistencia.ts'
import { anotarReciente, leerReciente, leerRecientes, type Reciente } from '../io/recientes.ts'
import { abrirProyecto, ajustarLecciones, proyectoNuevo, serializarProyecto } from '../modelo/proyecto.ts'
import type { Proyecto } from '../modelo/tipos.ts'

/** Mensaje para la barra de archivo; se traduce al mostrarlo, así sigue el cambio de idioma. */
export interface Aviso {
  tipo: 'ok' | 'error' | 'info'
  clave: string
  params: Record<string, string>
}

const ESPERA_AUTOGUARDADO_MS = 800
/** Los cambios seguidos (p. ej. al escribir) cuentan como un solo paso de deshacer. */
const ESPERA_HISTORIAL_MS = 600
const MAX_HISTORIAL = 100

export const useProyectoStore = defineStore('proyecto', () => {
  const proyecto = ref<Proyecto>(proyectoNuevo())
  /** Nombre del último fichero abierto o guardado (null: nunca guardado). */
  const nombre = ref<string | null>(null)
  /** Fichero abierto con la File System Access API: "Guardar" escribe en él. */
  const manejador = shallowRef<ManejadorFichero | null>(null)
  /** Texto del .json tal como quedó en el último abrir/guardar. */
  const textoGuardado = ref(serializarProyecto(proyecto.value))
  const ultimoAutoguardado = ref<number | null>(null)
  const aviso = ref<Aviso | null>(null)
  const iniciado = ref(false)
  /** Último texto escrito en IndexedDB, para no repetir la escritura si nada cambió. */
  let textoSesion: string | null = null

  /** El .json que se escribiría ahora mismo. */
  const texto = computed(() => serializarProyecto(proyecto.value))
  const sucio = computed(() => texto.value !== textoGuardado.value)
  const nombrePorDefecto = computed(() => `${proyecto.value.nombre_archivo_salida.trim() || 'proyecto'}.json`)

  // Como actualizar_lista_lecciones: el nº de lecciones manda sobre la lista
  watch(
    () => proyecto.value.num_lecciones,
    (num) => {
      const ajustadas = ajustarLecciones(proyecto.value.lecciones, num)
      if (ajustadas.length !== proyecto.value.lecciones.length) proyecto.value.lecciones = ajustadas
    },
  )

  // Aviso del navegador al cerrar la pestaña con cambios que no están en ningún fichero
  window.addEventListener('beforeunload', (e) => {
    if (sucio.value) e.preventDefault()
  })

  // Autoguardado en IndexedDB, con un pequeño retardo para no escribir en cada tecla
  let temporizador: ReturnType<typeof setTimeout> | undefined
  watch(texto, (valor) => {
    if (!iniciado.value || valor === textoSesion) return
    clearTimeout(temporizador)
    temporizador = setTimeout(autoguardar, ESPERA_AUTOGUARDADO_MS)
  })

  // ---- Deshacer / rehacer: instantáneas del .json ----
  const pasado = ref<string[]>([])
  const futuro = ref<string[]>([])
  /** Estado ya anotado (el último de `pasado` es el anterior a este) */
  let anotado = texto.value
  let temporizadorHistorial: ReturnType<typeof setTimeout> | undefined

  function anotar(): void {
    clearTimeout(temporizadorHistorial)
    const actual = texto.value
    if (actual === anotado) return
    pasado.value = [...pasado.value, anotado].slice(-MAX_HISTORIAL)
    futuro.value = []
    anotado = actual
  }
  watch(texto, () => {
    clearTimeout(temporizadorHistorial)
    temporizadorHistorial = setTimeout(anotar, ESPERA_HISTORIAL_MS)
  })

  /** Cambia el contenido sin cambiar el objeto, para que la pantalla no vuelva al principio. */
  function restaurar(s: string): void {
    Object.assign(proyecto.value, abrirProyecto(s))
    anotado = texto.value
  }

  function deshacer(): void {
    anotar()
    const anterior = pasado.value.at(-1)
    if (anterior === undefined) return
    pasado.value = pasado.value.slice(0, -1)
    futuro.value = [...futuro.value, anotado]
    restaurar(anterior)
  }

  function rehacer(): void {
    anotar()
    const siguiente = futuro.value.at(-1)
    if (siguiente === undefined) return
    futuro.value = futuro.value.slice(0, -1)
    pasado.value = [...pasado.value, anotado]
    restaurar(siguiente)
  }

  function olvidarHistorial(): void {
    clearTimeout(temporizadorHistorial)
    pasado.value = []
    futuro.value = []
    anotado = texto.value
  }

  // ---- Recientes ----
  const recientes = ref<Reciente[]>([])
  void leerRecientes().then((l) => (recientes.value = l))

  async function anotarEnRecientes(nombreFichero: string, contenido: string, m: ManejadorFichero | null) {
    recientes.value = await anotarReciente({ nombre: nombreFichero, texto: contenido, fecha: Date.now(), manejador: m })
  }

  async function abrirReciente(r: Reciente): Promise<void> {
    if (sucio.value && !confirm(i18n.global.t('archivo.confirmarAbrir'))) return
    try {
      const leido = await leerReciente(r)
      cargar(abrirProyecto(leido.texto, proyecto.value.fecha_inicio), r.nombre, leido.manejador)
      aviso.value = { tipo: 'ok', clave: 'archivo.abierto', params: { nombre: r.nombre } }
      void anotarEnRecientes(r.nombre, leido.texto, leido.manejador)
    } catch (e) {
      aviso.value = { tipo: 'error', clave: 'archivo.errorAbrir', params: { error: (e as Error).message } }
    }
  }

  async function autoguardar(): Promise<void> {
    const fecha = Date.now()
    textoSesion = texto.value
    await guardarSesion({
      proyecto: textoSesion,
      guardado: textoGuardado.value,
      nombre: nombre.value,
      fecha,
    })
    ultimoAutoguardado.value = fecha
  }

  /** Recupera la sesión autoguardada (llamar una vez al arrancar). */
  async function iniciar(): Promise<void> {
    const sesion = await leerSesion()
    if (sesion) {
      try {
        proyecto.value = abrirProyecto(sesion.proyecto)
        textoSesion = serializarProyecto(proyecto.value)
        textoGuardado.value = sesion.guardado ?? ''
        nombre.value = sesion.nombre
        ultimoAutoguardado.value = sesion.fecha
        olvidarHistorial()
        if (sucio.value) {
          aviso.value = { tipo: 'info', clave: 'archivo.recuperado', params: { fecha: String(sesion.fecha) } }
        }
      } catch {
        // Sesión ilegible: se empieza con un proyecto nuevo
      }
    }
    iniciado.value = true
  }

  function cargar(p: Proyecto, nombreFichero: string | null, m: ManejadorFichero | null): void {
    proyecto.value = p
    nombre.value = nombreFichero
    manejador.value = m
    textoGuardado.value = serializarProyecto(p)
    olvidarHistorial()
  }

  function nuevo(): void {
    if (sucio.value && !confirm(i18n.global.t('archivo.confirmarNuevo'))) return
    cargar(proyectoNuevo(proyecto.value), null, null)
    aviso.value = null
  }

  async function abrir(): Promise<void> {
    if (sucio.value && !confirm(i18n.global.t('archivo.confirmarAbrir'))) return
    const elegido = await abrirFichero(TIPO_JSON)
    if (!elegido) return
    try {
      const contenido = await elegido.fichero.text()
      const p = abrirProyecto(contenido, proyecto.value.fecha_inicio)
      cargar(p, elegido.fichero.name, elegido.manejador)
      void anotarEnRecientes(elegido.fichero.name, contenido, elegido.manejador)
      aviso.value = { tipo: 'ok', clave: 'archivo.abierto', params: { nombre: elegido.fichero.name } }
    } catch (e) {
      aviso.value = { tipo: 'error', clave: 'archivo.errorAbrir', params: { error: (e as Error).message } }
    }
  }

  async function escribir(accion: () => Promise<{ nombre: string; manejador: ManejadorFichero | null } | null>): Promise<void> {
    const contenido = texto.value
    try {
      const resultado = await accion()
      if (!resultado) return
      nombre.value = resultado.nombre
      manejador.value = resultado.manejador
      textoGuardado.value = contenido
      void anotarEnRecientes(resultado.nombre, contenido, resultado.manejador)
      aviso.value = {
        tipo: 'ok',
        clave: resultado.manejador ? 'archivo.guardado' : 'archivo.descargado',
        params: { nombre: resultado.nombre },
      }
      await autoguardar()
    } catch (e) {
      aviso.value = { tipo: 'error', clave: 'archivo.errorGuardar', params: { error: (e as Error).message } }
    }
  }

  /** Sobrescribe el fichero abierto si se puede; si no, lo descarga con el mismo nombre. */
  function guardar(): Promise<void> {
    const m = manejador.value
    if (m) {
      return escribir(async () => {
        await escribirEn(m, texto.value, TIPO_JSON)
        return { nombre: m.name, manejador: m }
      })
    }
    return guardarComo(nombre.value ?? nombrePorDefecto.value)
  }

  function guardarComo(sugerido: string = nombre.value ?? nombrePorDefecto.value): Promise<void> {
    return escribir(() => guardarComoFichero(texto.value, sugerido, TIPO_JSON))
  }

  /** Guarda con el siguiente sufijo: 2027T1_9.json → 2027T1_10.json. */
  function guardarVersion(): Promise<void> {
    return guardarComo(siguienteVersion(nombre.value ?? nombrePorDefecto.value))
  }

  return {
    proyecto, nombre, manejador, ultimoAutoguardado, aviso, sucio, texto, nombrePorDefecto,
    iniciar, nuevo, abrir, guardar, guardarComo, guardarVersion,
    pasado, futuro, deshacer, rehacer, recientes, abrirReciente,
  }
})
