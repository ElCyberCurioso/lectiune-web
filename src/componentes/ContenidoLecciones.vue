<script setup lang="ts">
// Paso «Estructura y contenido»: bloques y contenido de cada día (la estructura se edita en el
// propio día) y generación del documento final
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { ErrorDocx, type AvisoDocx } from '../docx/errores.ts'
import { TIPO_DOCX, TIPO_PDF, descargar } from '../io/archivos.ts'
import { obtenerCapitulo, textoVersiculos } from '../biblia/cliente.ts'
import { capitulosProyecto, citasDia, libroDeCita, repartirCitas } from '../modelo/citas.ts'
import { contenidoLeccion, rellenarPrueba } from '../modelo/contenido.ts'
import { DIAS_ORDEN, type Dia } from '../modelo/estructura.ts'
import { textoPegado } from '../modelo/guiones.ts'
import { alternarMarca, type Marca } from '../modelo/formato.ts'
import { ETIQUETA_ZILNIC, camposViernesActivos } from '../modelo/viernes.ts'
import { abrirProyecto } from '../modelo/proyecto.ts'
import { FICHERO_PLANTILLA, useGeneracionStore } from '../stores/generacion.ts'
import { useNavegacionStore } from '../stores/navegacion.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import ImportarGuia from './ImportarGuia.vue'
import RepartoTexto from './RepartoTexto.vue'
import VistaPrevia from './VistaPrevia.vue'
import RevisionPendientes from './RevisionPendientes.vue'
import { useGuiaStore } from '../stores/guia.ts'
import type { Elemento } from '../modelo/contenido.ts'
import { vAutoalto } from '../directivas/autoalto.ts'
import BloqueBiblico from './BloqueBiblico.vue'
import EditorDia from './EditorDia.vue'
import { cambiarEstructura } from './cambiarEstructura.ts'
import { MAX_TEXTOS, bloquesEditor, minimoTextos, operaciones, tagsDeBloques, tiposPermitidos, type CambioDia } from '../modelo/disenador.ts'
import { configPorDefecto, type TipoBloque } from '../modelo/estructura.ts'
import HerramientasEstructura from './HerramientasEstructura.vue'
import IndiceLeccion from './IndiceLeccion.vue'
import InsertarBloque from './InsertarBloque.vue'
import Icono from './Icono.vue'
import SelectorLeccion from './SelectorLeccion.vue'
import ZonaFichero from './ZonaFichero.vue'
import { rangoLeccion } from '../modelo/fechas.ts'
import type { Leccion } from '../modelo/tipos.ts'

const { t } = useI18n()
const store = useProyectoStore()
const generacion = useGeneracionStore()
onMounted(() => void generacion.cargar())

const modoDesarrollo = new URLSearchParams(location.search).has('dev')
const urlEstilos = `${import.meta.env.BASE_URL}plantillas/${FICHERO_PLANTILLA.estilos}`

const nav = useNavegacionStore()
const { leccion: indice } = storeToRefs(nav)
const total = computed(() => store.proyecto.lecciones.length)
const leccion = computed(() => store.proyecto.lecciones[indice.value])
const dias = computed(() => (leccion.value ? contenidoLeccion(leccion.value) : []))
/** Los siete días, también los que aún no tienen bloques (para poder añadirlos). */
const diasVista = computed(() =>
  DIAS_ORDEN.map((dia) => ({ dia, elementos: dias.value.find((d) => d.dia === dia)?.elementos ?? [] })),
)

// Panel de lecciones flotante: pegado arriba al desplazarse, en una fila compacta
const centinela = useTemplateRef<HTMLElement>('centinela')
const pegada = ref(false)
let observador: IntersectionObserver | null = null
watch(centinela, (el) => {
  observador?.disconnect()
  observador = null
  if (!el) return
  observador = new IntersectionObserver(([e]) => (pegada.value = !e.isIntersecting && e.boundingClientRect.top < 0))
  observador.observe(el)
})
onBeforeUnmount(() => observador?.disconnect())

// Alto del panel flotante: el índice se pega debajo y los saltos no quedan tapados
const panel = useTemplateRef<HTMLElement>('panel')
const altoPanel = ref(0)
/**
 * Alto del panel sin compactar. Pegado, el panel ocupa lo mismo en la página (lo que encoge pasa
 * a margen inferior): si la página se acortara al compactarlo, cerca del final el navegador
 * subiría la vista, el panel se despegaría, volvería a crecer… y así sin parar.
 */
const altoNormal = ref(0)
let medidor: ResizeObserver | null = null
watch(panel, (el) => {
  medidor?.disconnect()
  medidor = null
  if (!el) return
  medidor = new ResizeObserver(() => {
    altoPanel.value = el.offsetHeight
    if (!pegada.value) altoNormal.value = el.offsetHeight
  })
  medidor.observe(el)
})
const margenPanel = computed(() => (pegada.value ? Math.max(0, altoNormal.value - altoPanel.value) : 0))
onBeforeUnmount(() => medidor?.disconnect())

function irA(i: number) {
  if (i >= 0 && i < total.value) indice.value = i
}

// Grupos bíblicos desplegados (se montan al abrirlos) y días con la estructura en edición
const abiertos = ref(new Set<string>())
const editando = ref(new Set<Dia>())
watch([indice, () => store.proyecto], () => {
  abiertos.value.clear()
  editando.value.clear()
  avisoCitas.value = null
}, { flush: 'sync' })

// Campos opcionales del viernes activados en su estructura ("<suplimentar>", "<studiul zilnic>")
const camposViernes = computed(() => camposViernesActivos(leccion.value?.dia_configs.Viernes))

function alternar(clave: string) {
  if (!abiertos.value.delete(clave)) abiertos.value.add(clave)
}

function alternarEdicion(dia: Dia) {
  if (!editando.value.delete(dia)) editando.value.add(dia)
}

/** Tras cambiar la estructura de un día, los grupos bíblicos se vuelven a montar. */
// ---- Estructura desde el propio día: insertar, mover y quitar bloques y sus textos bíblicos ----
/** Bloques de cada día y los tags de cada uno (para saber a qué bloque pertenece un campo). */
const estructuras = computed(() =>
  Object.fromEntries(
    DIAS_ORDEN.map((dia) => {
      const cfg = leccion.value?.dia_configs[dia] ?? configPorDefecto(dia)
      const bloques = bloquesEditor(cfg, dia)
      return [dia, { bloques, tags: tagsDeBloques(dia, bloques) }]
    }),
  ) as Record<Dia, { bloques: ReturnType<typeof bloquesEditor>; tags: ReturnType<typeof tagsDeBloques> }>,
)
/** Índice del bloque cuyo campo propio es `tag` (-1 si no es de un bloque). */
const bloqueDe = (dia: Dia, tag: string) => estructuras.value[dia].tags.findIndex((b) => b.propio === tag)
/** Días con el aviso de estructura antigua ya aceptado (se olvida al cambiar de lección). */
const desalineadosAceptados = new Set<Dia>()
watch(indice, () => desalineadosAceptados.clear())

function aplicarEn(dia: Dia, cambio: CambioDia): boolean {
  if (!cambiarEstructura(leccion.value, dia, cambio, t, desalineadosAceptados)) return false
  alCambiarEstructura(dia)
  return true
}
/** Inserta un bloque y lleva el cursor a su campo. */
async function insertarEn(dia: Dia, posicion: number, tipo: TipoBloque) {
  if (!aplicarEn(dia, operaciones.anadir(estructuras.value[dia].bloques, posicion, tipo))) return
  await nextTick()
  const tag = estructuras.value[dia].tags[posicion]?.propio
  const campo = tag ? document.querySelector<HTMLElement>(`[data-tag="${CSS.escape(tag)}"]`) : null
  campo?.querySelector('textarea')?.focus()
}
const moverEn = (dia: Dia, i: number, paso: -1 | 1) => aplicarEn(dia, operaciones.mover(estructuras.value[dia].bloques, i, paso))
const quitarEn = (dia: Dia, i: number) => aplicarEn(dia, operaciones.quitar(estructuras.value[dia].bloques, i))
function textosEn(dia: Dia, i: number, paso: -1 | 1) {
  const b = estructuras.value[dia].bloques[i]
  const n = Math.min(MAX_TEXTOS, Math.max(minimoTextos(b.tipo), b.num_textos + paso))
  if (n !== b.num_textos) aplicarEn(dia, operaciones.textos(estructuras.value[dia].bloques, i, n))
}

function alCambiarEstructura(dia: Dia) {
  for (const clave of [...abiertos.value]) if (clave.startsWith(`${dia}-`)) abiertos.value.delete(clave)
  versionBiblica.value++
}

// Salto desde la revisión: abre el grupo bíblico si hace falta y lleva el foco al campo
async function enfocar(tag: string | null) {
  if (!tag) return
  nav.foco = null
  for (const d of dias.value) {
    d.elementos.forEach((e, i) => {
      if (e.tipo === 'biblico' ? e.tags.includes(tag) : e.tag === tag) editando.value.delete(d.dia)
      if (e.tipo === 'biblico' && e.tags.includes(tag)) abiertos.value.add(`${d.dia}-${i}`)
    })
  }
  await nextTick()
  await nextTick()
  const el = document.querySelector<HTMLElement>(`[data-tag="${CSS.escape(tag)}"]`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el.querySelector<HTMLElement>('textarea, input:not([type=checkbox])')?.focus({ preventScroll: true })
  el.classList.add('resaltado')
  setTimeout(() => el.classList.remove('resaltado'), 1600)
}
watch(() => nav.foco, enfocar)
onMounted(() => void enfocar(nav.foco))

const conTexto = (tags: string[]) => tags.filter((tag) => leccion.value.textos_biblicos[tag]?.texto.trim()).length

// ---- Citas escritas en los textos del día → huecos bíblicos ----
const citas = computed(() => Object.fromEntries(dias.value.map((d) => [d.dia, leccion.value ? citasDia(leccion.value, d.dia) : []])))
/** Al cambiar, los huecos se vuelven a montar con lo que se ha rellenado. */
const versionBiblica = ref(0)
const rellenando = ref<string | null>(null)
const avisoCitas = ref<{ grupo: string; clave: string; n: number; fallos: number } | null>(null)

async function rellenarCitas(dia: Dia, tags: string[], grupo: string) {
  const l = leccion.value
  if (!l || rellenando.value) return
  const reparto = repartirCitas(l, tags, citas.value[dia] ?? [])
  if (!reparto.length) {
    avisoCitas.value = { grupo, clave: 'contenido.sinCitasLibres', n: 0, fallos: 0 }
    return
  }
  rellenando.value = grupo
  let n = 0
  let fallos = 0
  for (const { tag, cita } of reparto) {
    try {
      const texto = textoVersiculos(await obtenerCapitulo(cita.slug, cita.capitulo), cita.rango)
      if (!texto) throw new Error('vacío')
      l.textos_biblicos[tag] = { libro: libroDeCita(cita), capitulo: String(cita.capitulo), rango: cita.rango, texto }
      n++
    } catch {
      fallos++
    }
  }
  rellenando.value = null
  abiertos.value.add(grupo)
  versionBiblica.value++
  avisoCitas.value = { grupo, clave: 'contenido.citasRellenadas', n, fallos }
}

// ---- Pegado inteligente y texto de la guía ----
const guia = useGuiaStore()
const leccionGuia = computed(() => guia.deLeccion(indice.value))
const vistaPrevia = ref(false)
const reparto = shallowRef<{ dia: Dia; elementos: Elemento[]; texto: string; origen: string | null } | null>(null)
function abrirReparto(dia: Dia, elementos: Elemento[], desdeGuia: boolean) {
  const g = desdeGuia ? leccionGuia.value?.dias[dia] : undefined
  reparto.value = { dia, elementos, texto: g?.texto ?? '', origen: g ? g.encabezado : null }
}

// ---- Importar desde la guía (estructura, campos y textos bíblicos) ----
const importando = ref(false)
const resultadoImportacion = ref<{ campos: number; textos: number; fallos: number } | null>(null)
function alImportar(r: { campos: number; textos: number; fallos: number }) {
  resultadoImportacion.value = r
  // Los huecos bíblicos se vuelven a montar con los textos nuevos
  versionBiblica.value++
}

// ---- Precarga de todos los capítulos del proyecto (para trabajar sin conexión) ----
const precarga = ref<{ hecho: number; total: number; fallos: number; activa: boolean } | null>(null)
async function precargar() {
  if (precarga.value?.activa) return
  const caps = capitulosProyecto(store.proyecto.lecciones)
  const estado = { hecho: 0, total: caps.length, fallos: 0, activa: true }
  precarga.value = estado
  let siguiente = 0
  const trabajar = async () => {
    while (siguiente < caps.length) {
      const c = caps[siguiente++]
      try {
        await obtenerCapitulo(c.slug, c.capitulo)
      } catch {
        precarga.value!.fallos++
      }
      precarga.value!.hecho++
    }
  }
  await Promise.all(Array.from({ length: 4 }, trabajar))
  precarga.value!.activa = false
}

function ponerCampo(tag: string, e: Event) {
  leccion.value.campos_plan[tag] = (e.target as HTMLInputElement).value
}

/** Las preguntas no llevan saltos de línea (al pegar se cambian por espacios, como en un input). */
function ponerPregunta(tag: string, e: Event) {
  const area = e.target as HTMLTextAreaElement
  if (/[\r\n]/.test(area.value)) {
    const cursor = area.selectionStart
    area.value = area.value.replace(/\r?\n|\r/g, ' ')
    area.setSelectionRange(cursor, cursor)
  }
  leccion.value.campos_plan[tag] = area.value
}

/**
 * Texto pegado con saltos de línea (copiado de un PDF): se unen las líneas de cada párrafo,
 * se quitan los guiones de corte y queda un párrafo por línea.
 */
function pegarCampo(tag: string, e: ClipboardEvent) {
  const crudo = e.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(crudo)) return
  e.preventDefault()
  const area = e.target as HTMLTextAreaElement
  area.setRangeText(textoPegado(crudo), area.selectionStart, area.selectionEnd, 'end')
  leccion.value.campos_plan[tag] = area.value
}

// ---- Negrita y cursiva: marcas **…** y *…* alrededor de la selección ----
function marcar(tag: string, area: HTMLTextAreaElement, marca: Marca) {
  const r = alternarMarca(area.value, area.selectionStart, area.selectionEnd, marca)
  area.value = r.texto
  area.focus()
  area.setSelectionRange(r.inicio, r.fin)
  leccion.value.campos_plan[tag] = r.texto
}
function marcarDesde(tag: string, e: Event, marca: Marca) {
  const area = (e.currentTarget as HTMLElement).closest('.campo')?.querySelector('textarea')
  if (area) marcar(tag, area, marca)
}
/** Ctrl+B negrita, Ctrl+I cursiva (como en Word). */
function teclaFormato(tag: string, e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
  const k = e.key.toLowerCase()
  if (k !== 'b' && k !== 'i') return
  e.preventDefault()
  marcar(tag, e.target as HTMLTextAreaElement, k === 'b' ? '**' : '*')
}

/** Tab escribe un tabulador (en el documento: salto de línea con sangría), como en el escritorio. */
function tabular(tag: string, e: KeyboardEvent) {
  if (e.shiftKey || e.ctrlKey || e.altKey) return
  e.preventDefault()
  const area = e.target as HTMLTextAreaElement
  area.setRangeText('\t', area.selectionStart, area.selectionEnd, 'end')
  leccion.value.campos_plan[tag] = area.value
}

// Documento de entrada: el subido o, si no, el generado en la pestaña 2
const subido = shallowRef<{ nombre: string; datos: Uint8Array } | null>(null)
const entrada = computed(() => subido.value ?? generacion.documento)

async function subirEntrada(f: File) {
  subido.value = { nombre: f.name, datos: new Uint8Array(await f.arrayBuffer()) }
}

/** Campos rellenados de una lección (los huecos bíblicos cuentan si tienen texto). */
function rellenados(l: Leccion): { hechos: number; total: number } {
  let hechos = 0
  let total = 0
  for (const { elementos } of contenidoLeccion(l)) {
    for (const e of elementos) {
      const tags = e.tipo === 'biblico' ? e.tags : [e.tag]
      total += tags.length
      hechos += tags.filter((tag) =>
        e.tipo === 'biblico' ? l.textos_biblicos[tag]?.texto.trim() : (l.campos_plan[tag] ?? '').trim(),
      ).length
    }
  }
  return { hechos, total }
}
const avance = computed(() => store.proyecto.lecciones.map(rellenados))
const progresoLecciones = computed(() => avance.value.map((a) => (a.total ? a.hechos / a.total : 0)))

const progreso = ref<{ hecho: number; total: number } | null>(null)
const avisos = shallowRef<AvisoDocx[]>([])
const final = shallowRef<{ nombre: string; datos: Uint8Array } | null>(null)
const error = shallowRef<{ codigo: string | null; params: Record<string, string>; mensaje: string } | null>(null)
const textoError = computed(() => {
  const e = error.value
  if (!e) return ''
  return e.codigo ? t(`docx.errores.${e.codigo}`, e.params) : t('generar.error', { error: e.mensaje })
})

/** Fase en curso: sin documento de entrada se genera antes el del paso 2. */
const fase = ref<'base' | 'final'>('final')

// Antes de generar: si quedan campos sin rellenar, se despliega su lista y se pide confirmación
const revision = useTemplateRef<InstanceType<typeof RevisionPendientes>>('revision')
const confirmarPendientes = ref(0)
function pedirGenerar() {
  const n = revision.value?.total ?? 0
  if (n > 0) {
    confirmarPendientes.value = n
    void revision.value?.mostrar()
    return
  }
  void generar()
}
function generarIgualmente() {
  confirmarPendientes.value = 0
  void generar()
}

async function generar() {
  if (!leccion.value || progreso.value) return
  error.value = null
  avisos.value = []
  final.value = null
  progreso.value = { hecho: 0, total: 1 }
  try {
    const proyecto = abrirProyecto(store.texto)
    let origen = entrada.value
    if (!origen) {
      fase.value = 'base'
      const base = await generacion.generarBase(proyecto, (hecho, n) => (progreso.value = { hecho, total: n }))
      origen = { nombre: base.nombre, datos: base.datos }
      progreso.value = { hecho: 0, total: 1 }
    }
    fase.value = 'final'
    const r = await generacion.generarFinal(proyecto, origen, (hecho, n) => (progreso.value = { hecho, total: n }))
    final.value = { nombre: r.nombre, datos: r.datos }
    avisos.value = r.avisos
    descargar(r.datos, r.nombre, TIPO_DOCX)
    nav.marcarHecho('contenido')
  } catch (e) {
    error.value =
      e instanceof ErrorDocx
        ? { codigo: e.codigo, params: e.params, mensaje: e.message }
        : { codigo: null, params: {}, mensaje: (e as Error).message }
  } finally {
    progreso.value = null
  }
}
</script>

<template>
  <section class="pila">
    <fieldset>
      <legend>{{ t('contenido.documentos') }}</legend>
      <div class="pila documentos">
        <div>
          <h3 class="subtitulo">{{ t('contenido.entrada') }}</h3>
          <ZonaFichero :tipo="TIPO_DOCX" :nombre="entrada?.nombre" :etiqueta="t('contenido.seleccionar')" @fichero="subirEntrada" />
          <p v-if="!entrada" class="suave pequeno nota">{{ t('contenido.sinEntrada') }}</p>
          <button v-if="subido && generacion.documento" type="button" class="fantasma pequeno nota" @click="subido = null">
            <Icono nombre="restablecer" />{{ t('contenido.usarGenerado') }}
          </button>
        </div>
        <div>
          <h3 class="subtitulo">{{ t('contenido.estilos') }}</h3>
          <div class="fila">
            <code v-if="generacion.propias.estilos">{{ generacion.propias.estilos.nombre }}</code>
            <span v-else class="suave">{{ t('contenido.sinEstilos') }}</span>
            <button type="button" class="fantasma pequeno" @click="generacion.usarOtra('estilos')">
              <Icono nombre="abrir" />{{ t('contenido.seleccionar') }}
            </button>
            <button v-if="generacion.propias.estilos" type="button" class="fantasma pequeno" @click="generacion.usarIncluida('estilos')">
              <Icono nombre="cerrar" />{{ t('contenido.quitarEstilos') }}
            </button>
            <a :href="urlEstilos" :download="FICHERO_PLANTILLA.estilos" class="pequeno enlace">
              <Icono nombre="descargar" />{{ t('contenido.descargarEstilos') }}
            </a>
          </div>
        </div>
        <div>
          <h3 class="subtitulo">{{ t('guia.titulo') }}</h3>
          <ZonaFichero :tipo="TIPO_PDF" :nombre="guia.nombre ?? undefined" :etiqueta="t('guia.seleccionar')" :deshabilitada="guia.progreso !== null" @fichero="guia.cargar" />
          <div v-if="guia.progreso" class="fila nota" role="status">
            <progress :value="guia.progreso.hecho" :max="guia.progreso.total"></progress>
            <span class="suave pequeno">{{ guia.progreso.hecho }} / {{ guia.progreso.total }}</span>
          </div>
          <p v-else-if="guia.error" class="error pequeno nota">{{ t(guia.error) }}</p>
          <template v-else-if="guia.lecciones.length || guia.estructuradas.length">
            <p class="ok pequeno nota">{{ t('guia.leidas', { n: Math.max(guia.lecciones.length, guia.estructuradas.length) }) }}</p>
            <div class="fila nota">
              <button type="button" class="pequeno" :disabled="!guia.estructuradas.length || !leccion" @click="importando = true">
                <Icono nombre="rayo" />{{ t('importar.abrir') }}
              </button>
            </div>
            <p v-if="resultadoImportacion" class="pequeno nota" :class="resultadoImportacion.fallos ? 'error' : 'ok'" role="status">
              {{ t('importar.hecho', { n: resultadoImportacion.campos, b: resultadoImportacion.textos }) }}
              <template v-if="resultadoImportacion.fallos">{{ t('contenido.citasFallos', { n: resultadoImportacion.fallos }) }}</template>
            </p>
          </template>
          <p v-else class="suave pequeno nota">{{ t('guia.nota') }}</p>
        </div>
        <div>
          <h3 class="subtitulo">{{ t('contenido.offline') }}</h3>
          <div class="fila">
            <button type="button" class="fantasma pequeno" :disabled="precarga?.activa || !store.proyecto.lecciones.length" @click="precargar">
              <Icono nombre="nube" />{{ t('contenido.precargar') }}
            </button>
            <template v-if="precarga">
              <progress v-if="precarga.activa" :value="precarga.hecho" :max="precarga.total || 1"></progress>
              <span class="pequeno" :class="precarga.activa ? 'suave' : 'ok'" role="status">
                <template v-if="precarga.activa">{{ precarga.hecho }} / {{ precarga.total }}</template>
                <template v-else>{{ t('contenido.precargado', { n: precarga.hecho - precarga.fallos }) }}</template>
              </span>
              <span v-if="!precarga.activa && precarga.fallos" class="error pequeno">{{ t('contenido.precargaFallos', { n: precarga.fallos }) }}</span>
            </template>
          </div>
          <p class="suave pequeno nota">{{ t('contenido.precargaNota') }}</p>
        </div>
      </div>
    </fieldset>

    <div v-if="!leccion" class="alerta"><Icono nombre="info" />{{ t('estructura.sinLecciones') }}</div>
    <template v-else>
      <!-- Marca dónde empieza el panel: cuando sale de la vista, el panel está pegado arriba -->
      <div ref="centinela" class="centinela" aria-hidden="true"></div>
      <div ref="panel" class="tarjeta navegacion" :class="{ pegada }" :style="{ marginBottom: `${margenPanel}px` }">
        <div class="fila entre cabecera-nav">
          <span class="fila titulo-nav">
            <button
              type="button"
              class="fantasma icono pequeno"
              :disabled="indice === 0"
              :aria-label="t('editor.anterior')"
              :title="`${t('editor.anterior')} (Alt+←)`"
              @click="irA(indice - 1)"
            >
              <Icono nombre="atras" />
            </button>
            <h3 class="tarjeta-titulo">
              {{ t('estructura.leccion', { n: indice + 1, total }) }}
              <span class="suave pequeno normal">{{ rangoLeccion(store.proyecto.fecha_inicio, indice) }}</span>
            </h3>
            <button
              type="button"
              class="fantasma icono pequeno"
              :disabled="indice >= total - 1"
              :aria-label="t('editor.siguiente')"
              :title="`${t('editor.siguiente')} (Alt+→)`"
              @click="irA(indice + 1)"
            >
              <Icono nombre="adelante" />
            </button>
          </span>
          <span class="fila">
            <span v-if="avance[indice]?.total" class="suave pequeno">
              {{ t('contenido.rellenados', { n: avance[indice].hechos, total: avance[indice].total }) }}
            </span>
            <button type="button" class="fantasma pequeno" @click="vistaPrevia = true"><Icono nombre="ojo" />{{ t('vista.abrir') }}</button>
          </span>
        </div>
        <SelectorLeccion
          v-model="indice"
          :total="total"
          :progreso="progresoLecciones"
          :rango="(i) => rangoLeccion(store.proyecto.fecha_inicio, i)"
          :compacto="pegada"
        />
      </div>

      <div class="con-indice" :style="{ '--alto-panel': `${altoPanel}px` }">
      <div class="rejilla">
      <div :key="indice" class="pila">
        <p class="suave pequeno">{{ t('contenido.ayuda') }}</p>
        <fieldset v-for="d in diasVista" :key="d.dia" :data-dia="d.dia" :class="{ editando: editando.has(d.dia) }">
          <legend>{{ t(`dias.${d.dia}`) }}</legend>
          <div class="fila rellenar">
            <template v-if="d.elementos.length && !editando.has(d.dia)">
              <button v-if="leccionGuia?.dias[d.dia]" type="button" class="pequeno" @click="abrirReparto(d.dia, d.elementos, true)">
                <Icono nombre="rayo" />{{ t('guia.rellenarDia') }}
              </button>
              <button type="button" class="fantasma pequeno" @click="abrirReparto(d.dia, d.elementos, false)">
                <Icono nombre="pegar" />{{ t('reparto.abrir') }}
              </button>
            </template>
            <button
              type="button"
              class="pequeno"
              :class="{ fantasma: !editando.has(d.dia) }"
              :aria-pressed="editando.has(d.dia)"
              @click="alternarEdicion(d.dia)"
            >
              <Icono :nombre="editando.has(d.dia) ? 'check' : 'estructura'" />
              {{ editando.has(d.dia) ? t('estructura.terminar') : t('estructura.editar') }}
            </button>
          </div>
          <EditorDia
            v-if="editando.has(d.dia) || !d.elementos.length"
            :leccion="leccion"
            :dia="d.dia"
            :compacto="!editando.has(d.dia)"
            @cambiado="alCambiarEstructura(d.dia)"
          />
          <div v-else class="pila campos">
            <template v-for="(e, i) in d.elementos" :key="`${d.dia}-${i}`">
              <InsertarBloque
                v-if="e.tipo !== 'biblico' && bloqueDe(d.dia, e.tag) >= 0"
                discreto
                :tipos="tiposPermitidos(d.dia)"
                @anadir="insertarEn(d.dia, bloqueDe(d.dia, e.tag), $event)"
              />
              <div v-if="e.tipo === 'biblico'" class="grupo" :data-grupo="`${d.dia}-${i}`">
                <button
                  type="button"
                  class="desplegar"
                  :aria-expanded="abiertos.has(`${d.dia}-${i}`)"
                  @click="alternar(`${d.dia}-${i}`)"
                >
                  <Icono :nombre="abiertos.has(`${d.dia}-${i}`) ? 'abajo' : 'adelante'" />
                  <Icono nombre="biblia" />
                  {{ t('contenido.biblicos', { n: e.tags.length }) }}
                  <span v-if="conTexto(e.tags)" class="insignia">{{ conTexto(e.tags) }} / {{ e.tags.length }}</span>
                </button>
                <div class="fila citas">
                  <button
                    type="button"
                    class="fantasma pequeno"
                    :disabled="!citas[d.dia]?.length || conTexto(e.tags) === e.tags.length || rellenando !== null"
                    :title="citas[d.dia]?.map((c) => c.texto).join(' · ')"
                    @click="rellenarCitas(d.dia, e.tags, `${d.dia}-${i}`)"
                  >
                    <Icono nombre="varita" />{{ t('contenido.desdeCitas', { n: citas[d.dia]?.length ?? 0 }) }}
                  </button>
                  <span v-if="rellenando === `${d.dia}-${i}`" class="suave pequeno" role="status">{{ t('contenido.rellenando') }}</span>
                  <template v-else-if="avisoCitas?.grupo === `${d.dia}-${i}`">
                    <span class="pequeno" :class="avisoCitas.n ? 'ok' : 'suave'" role="status">{{ t(avisoCitas.clave, { n: avisoCitas.n }) }}</span>
                    <span v-if="avisoCitas.fallos" class="error pequeno">{{ t('contenido.citasFallos', { n: avisoCitas.fallos }) }}</span>
                  </template>
                </div>
                <div v-if="abiertos.has(`${d.dia}-${i}`)" class="pila">
                  <BloqueBiblico v-for="tag in e.tags" :key="`${tag}-${versionBiblica}`" :leccion="leccion" :tag="tag" :data-tag="tag" />
                </div>
              </div>
              <label v-else class="campo" :class="e.tipo" :data-tag="e.tag">
                <span class="rotulo">
                  <template v-if="e.tipo === 'conclusion'">{{ t('estructura.tipo.conclusion') }}</template>
                  <template v-else-if="e.tipo === 'texto'">
                    {{ t('contenido.texto', { n: e.tag.slice(`texto${d.dia}`.length) }) }}
                  </template>
                  <template v-else-if="e.tipo === 'pregunta' && e.numero === null">
                    {{ t('contenido.diaria', { n: e.tag.slice('preguntaDiaria'.length) }) }}
                  </template>
                  <template v-else-if="e.tipo === 'pregunta'">{{ t('contenido.pregunta', { n: e.numero ?? 0 }) }}</template>
                  <Icono v-if="(leccion.campos_plan[e.tag] ?? '').trim()" nombre="check" class="hecho" />
                  <span class="formato">
                    <button type="button" class="fantasma icono mini" :title="`${t('contenido.negrita')} (Ctrl+B)`" :aria-label="t('contenido.negrita')" @mousedown.prevent @click="marcarDesde(e.tag, $event, '**')"><b>{{ t('contenido.letraNegrita') }}</b></button>
                    <button type="button" class="fantasma icono mini" :title="`${t('contenido.cursiva')} (Ctrl+I)`" :aria-label="t('contenido.cursiva')" @mousedown.prevent @click="marcarDesde(e.tag, $event, '*')"><i>{{ t('contenido.letraCursiva') }}</i></button>
                  </span>
                  <!-- Estructura: textos bíblicos tras el bloque, mover y quitar -->
                  <span v-if="bloqueDe(d.dia, e.tag) >= 0" class="acciones-bloque">
                    <span v-if="e.tipo !== 'texto'" class="num-biblicos" :title="t('estructura.textosTras')">
                      <button
                        type="button"
                        class="fantasma icono mini"
                        :disabled="estructuras[d.dia].bloques[bloqueDe(d.dia, e.tag)].num_textos <= minimoTextos(e.tipo)"
                        :aria-label="t('estructura.menosTextos')"
                        :title="t('estructura.menosTextos')"
                        @click.prevent="textosEn(d.dia, bloqueDe(d.dia, e.tag), -1)"
                      >−</button>
                      <Icono nombre="biblia" />{{ estructuras[d.dia].bloques[bloqueDe(d.dia, e.tag)].num_textos }}
                      <button
                        type="button"
                        class="fantasma icono mini"
                        :disabled="estructuras[d.dia].bloques[bloqueDe(d.dia, e.tag)].num_textos >= MAX_TEXTOS"
                        :aria-label="t('estructura.masTextos')"
                        :title="t('estructura.masTextos')"
                        @click.prevent="textosEn(d.dia, bloqueDe(d.dia, e.tag), 1)"
                      >+</button>
                    </span>
                    <button
                      type="button"
                      class="fantasma icono mini"
                      :disabled="bloqueDe(d.dia, e.tag) === 0"
                      :title="t('estructura.subir')"
                      :aria-label="t('estructura.subir')"
                      @click.prevent="moverEn(d.dia, bloqueDe(d.dia, e.tag), -1)"
                    ><Icono nombre="arriba" /></button>
                    <button
                      type="button"
                      class="fantasma icono mini"
                      :disabled="bloqueDe(d.dia, e.tag) === estructuras[d.dia].bloques.length - 1"
                      :title="t('estructura.bajar')"
                      :aria-label="t('estructura.bajar')"
                      @click.prevent="moverEn(d.dia, bloqueDe(d.dia, e.tag), 1)"
                    ><Icono nombre="abajo" /></button>
                    <button
                      type="button"
                      class="fantasma icono mini peligro"
                      :title="t('estructura.quitar')"
                      :aria-label="t('estructura.quitar')"
                      @click.prevent="quitarEn(d.dia, bloqueDe(d.dia, e.tag))"
                    ><Icono nombre="papelera" /></button>
                  </span>
                </span>
                <!-- Pregunta: una sola línea lógica que se parte en varias si no cabe -->
                <textarea
                  v-if="e.tipo === 'pregunta'"
                  v-autoalto
                  rows="1"
                  class="pregunta"
                  lang="ro"
                  spellcheck="true"
                  :value="leccion.campos_plan[e.tag] ?? ''"
                  @input="ponerPregunta(e.tag, $event)"
                  @keydown.enter.prevent
                  @keydown="teclaFormato(e.tag, $event)"
                ></textarea>
                <textarea
                  v-else
                  v-autoalto
                  rows="3"
                  lang="ro"
                  spellcheck="true"
                  :value="leccion.campos_plan[e.tag] ?? ''"
                  @input="ponerCampo(e.tag, $event)"
                  @keydown.tab="tabular(e.tag, $event)"
                  @keydown="teclaFormato(e.tag, $event)"
                  @paste="pegarCampo(e.tag, $event)"
                ></textarea>
              </label>
            </template>
            <InsertarBloque
              final
              discreto
              :tipos="tiposPermitidos(d.dia)"
              @anadir="insertarEn(d.dia, estructuras[d.dia].bloques.length, $event)"
            />
            <!-- Marcadores sueltos del viernes en la plantilla ("Suplimentar:", "<studiul zilnic>"…) -->
            <div v-if="d.dia === 'Viernes' && camposViernes.length" class="pila extras-viernes">
              <label v-for="c in camposViernes" :key="c.campo" class="campo texto" :data-tag="c.campo">
                <span class="rotulo">
                  {{ t(`contenido.viernes.${c.campo}`) }} <code>{{ c.marcador }}</code>
                  <Icono v-if="(leccion.campos_plan[c.campo] ?? '').trim()" nombre="check" class="hecho" />
                  <span class="formato">
                    <button type="button" class="fantasma icono mini" :title="`${t('contenido.negrita')} (Ctrl+B)`" :aria-label="t('contenido.negrita')" @mousedown.prevent @click="marcarDesde(c.campo, $event, '**')"><b>{{ t('contenido.letraNegrita') }}</b></button>
                    <button type="button" class="fantasma icono mini" :title="`${t('contenido.cursiva')} (Ctrl+I)`" :aria-label="t('contenido.cursiva')" @mousedown.prevent @click="marcarDesde(c.campo, $event, '*')"><i>{{ t('contenido.letraCursiva') }}</i></button>
                  </span>
                </span>
                <textarea
                  v-autoalto
                  rows="1"
                  lang="ro"
                  spellcheck="true"
                  :placeholder="c.campo === 'studiulZilnic' ? ETIQUETA_ZILNIC + '…' : ''"
                  :value="leccion.campos_plan[c.campo] ?? ''"
                  @input="ponerPregunta(c.campo, $event)"
                  @keydown.enter.prevent
                  @keydown="teclaFormato(c.campo, $event)"
                ></textarea>
              </label>
            </div>
          </div>
          <!-- Secciones fijas del día (título, versículo, preguntas diarias…) -->
          <EditorDia
            v-if="!editando.has(d.dia)"
            solo-fijas
            class="fijas-dia"
            :leccion="leccion"
            :dia="d.dia"
            @cambiado="alCambiarEstructura(d.dia)"
          />
        </fieldset>
        <HerramientasEstructura :indice="indice" />
      </div>
      <aside class="lateral-indice">
        <IndiceLeccion :key="indice" :leccion="leccion" :dias="diasVista" :campos-viernes="camposViernes" />
      </aside>
      </div>
      </div>
    </template>

    <RevisionPendientes ref="revision" />
    <VistaPrevia
      v-if="vistaPrevia && leccion"
      :leccion="leccion"
      :numero="indice + 1"
      :rango="rangoLeccion(store.proyecto.fecha_inicio, indice)"
      @cerrar="vistaPrevia = false"
    />
    <RepartoTexto
      v-if="reparto && leccion"
      :leccion="leccion"
      :dia="reparto.dia"
      :elementos="reparto.elementos"
      :texto="reparto.texto"
      :origen="reparto.origen"
      @cerrar="reparto = null"
    />
    <ImportarGuia v-if="importando && leccion" :indice="indice" @cerrar="importando = false" @aplicado="alImportar" />

    <div class="barra-accion">
      <button type="button" class="principal grande" :disabled="!leccion || progreso !== null" @click="pedirGenerar">
        <Icono :nombre="entrada ? 'word' : 'rayo'" />{{ entrada ? t('contenido.generar') : t('contenido.generarTodo') }}
      </button>
      <button v-if="final" type="button" @click="descargar(final.datos, final.nombre, TIPO_DOCX)">
        <Icono nombre="descargar" />{{ t('generar.descargar', { nombre: final.nombre }) }}
      </button>
      <button v-if="modoDesarrollo" type="button" class="fantasma" @click="rellenarPrueba(store.proyecto.lecciones)">
        {{ t('contenido.datosPrueba') }}
      </button>
      <span v-if="progreso" class="fila" role="status">
        <span class="suave pequeno">{{ t(fase === 'base' ? 'contenido.faseBase' : 'contenido.faseFinal') }}</span>
        <progress :value="progreso.hecho" :max="progreso.total"></progress>
        <span class="suave pequeno">{{ progreso.hecho }} / {{ progreso.total }}</span>
      </span>
      <span v-else-if="!entrada" class="suave pequeno">{{ t('contenido.generarTodoNota') }}</span>
    </div>
    <div v-if="confirmarPendientes" class="alerta aviso confirmar" role="alertdialog" :aria-label="t('contenido.pendientesTitulo')">
      <Icono nombre="alerta" />
      <span>{{ t('contenido.pendientesAviso', { n: confirmarPendientes }) }}</span>
      <span class="fila">
        <button type="button" class="fantasma" @click="confirmarPendientes = 0">{{ t('comun.cancelar') }}</button>
        <button type="button" class="principal" @click="generarIgualmente">{{ t('contenido.generarIgualmente') }}</button>
      </span>
    </div>
    <div v-if="error" class="alerta error" role="alert"><Icono nombre="alerta" />{{ textoError }}</div>
    <div v-if="final" class="alerta ok" role="status"><Icono nombre="check" />{{ t('contenido.hecho') }}</div>
    <div v-if="avisos.length" class="alerta aviso">
      <Icono nombre="alerta" />
      <ul>
        <li v-for="(a, i) in avisos" :key="i">{{ t(`docx.avisos.${a.codigo}`, a.params) }}</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.subtitulo {
  margin-bottom: 0.5rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--texto-suave);
}
.nota {
  margin-top: 0.4rem;
}
.enlace {
  display: inline-flex;
  gap: 0.35rem;
  align-items: center;
}
/* Panel de lecciones: flota arriba mientras se baja por los días */
.centinela {
  height: 0;
}
.navegacion {
  position: sticky;
  top: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  transition: padding 0.15s, box-shadow 0.15s;
}
.navegacion.pegada {
  gap: 0.4rem;
  padding: 0.5rem 0.75rem;
  border-top-color: transparent;
  border-radius: 0 0 var(--radio) var(--radio);
  background: color-mix(in srgb, var(--superficie) 94%, transparent);
  backdrop-filter: blur(8px);
  box-shadow: var(--sombra-2);
}
.navegacion.pegada .tarjeta-titulo {
  font-size: 0.95rem;
}
/* Contenido de la lección con su índice a la derecha (solo si hay sitio) */
.con-indice {
  container-type: inline-size;
}
.rejilla {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(13rem, 18cqi, 17rem);
  gap: 1.25rem;
  align-items: start;
}
.lateral-indice {
  position: sticky;
  top: calc(var(--alto-panel, 0px) + 0.75rem);
  max-height: calc(100vh - var(--alto-panel, 0px) - 1.5rem);
  overflow-y: auto;
}
@container (max-width: 52rem) {
  .rejilla {
    grid-template-columns: minmax(0, 1fr);
  }
  .lateral-indice {
    display: none;
  }
}
.con-indice fieldset,
.con-indice [data-tag],
.con-indice [data-grupo] {
  scroll-margin-top: calc(var(--alto-panel, 0px) + 0.75rem);
}
/* Nombre de cada día, bien visible */
fieldset[data-dia] > legend {
  font-size: 1.3rem;
  font-weight: 700;
  letter-spacing: 0.01em;
}
/* Aquí la barra de generar va al final de la página, sin flotar sobre los días */
.barra-accion {
  position: static;
}
.confirmar {
  flex-wrap: wrap;
  align-items: center;
}
.confirmar > span:first-of-type {
  flex: 1;
}
.titulo-nav {
  gap: 0.25rem;
  flex-wrap: nowrap;
}
.navegacion .tarjeta-titulo {
  margin: 0;
}
.normal {
  font-weight: 400;
}
.entre {
  justify-content: space-between;
}
.campos {
  gap: 0.85rem;
}
.campo {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding-left: 0.75rem;
  border-left: 3px solid var(--borde);
}
.campo.pregunta {
  border-left-color: #3b6fd6;
}
.campo.conclusion {
  border-left-color: #3f8a3a;
}
.campo.texto {
  border-left-color: #c46a1c;
}
.rotulo {
  display: inline-flex;
  gap: 0.35rem;
  align-items: center;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--texto-suave);
}
.hecho {
  color: var(--ok);
}
/* Botones de negrita y cursiva, a la derecha del rótulo */
.rotulo {
  width: 100%;
}
.formato {
  display: inline-flex;
  gap: 0.15rem;
  margin-left: auto;
  opacity: 0.55;
  transition: opacity 0.15s;
}
.campo:hover .formato,
.campo:focus-within .formato {
  opacity: 1;
}
.formato .mini {
  min-width: 1.7rem;
  height: 1.6rem;
  padding: 0 0.35rem;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 0.9rem;
}
/* Controles de estructura en cada campo */
.acciones-bloque {
  display: inline-flex;
  gap: 0.1rem;
  align-items: center;
  padding-left: 0.4rem;
  border-left: 1px solid var(--borde);
  opacity: 0.55;
  transition: opacity 0.15s;
}
.campo:hover .acciones-bloque,
.campo:focus-within .acciones-bloque {
  opacity: 1;
}
.num-biblicos {
  display: inline-flex;
  gap: 0.15rem;
  align-items: center;
  margin-right: 0.3rem;
  font-weight: 600;
}
.acciones-bloque .mini {
  min-width: 1.6rem;
  height: 1.6rem;
  padding: 0 0.3rem;
}
.fijas-dia {
  margin-top: 0.75rem;
  padding-top: 0.5rem;
  border-top: 1px dashed var(--borde);
}
.extras-viernes {
  margin-top: 0.4rem;
  padding-top: 0.6rem;
  border-top: 1px dashed var(--borde);
}
textarea {
  tab-size: 4;
}
.resaltado {
  animation: resaltar 1.6s ease-out;
}
@keyframes resaltar {
  0%,
  40% {
    background: var(--acento-suave);
    box-shadow: 0 0 0 6px var(--acento-suave);
  }
  100% {
    background: transparent;
    box-shadow: none;
  }
}
.grupo {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.6rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
}
fieldset.editando {
  border-color: var(--acento);
}
.rellenar {
  justify-content: flex-end;
  gap: 0.35rem;
  margin: -0.25rem 0 0.6rem;
}
.citas {
  gap: 0.5rem;
}
.desplegar {
  align-self: flex-start;
  border-color: transparent;
  background: transparent;
  font-weight: 600;
}
.insignia {
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: var(--ok-suave);
  color: var(--ok);
  font-size: 0.78rem;
  font-weight: 700;
}
</style>
