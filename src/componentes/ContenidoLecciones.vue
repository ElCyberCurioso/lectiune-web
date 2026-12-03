<script setup lang="ts">
// Pestaña 4: contenido de cada día según los bloques y generación del documento final
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ErrorDocx, type AvisoDocx } from '../docx/errores.ts'
import { generarFinal } from '../docx/generarFinal.ts'
import { TIPO_DOCX, descargar } from '../io/archivos.ts'
import { contenidoLeccion, rellenarPrueba } from '../modelo/contenido.ts'
import { abrirProyecto } from '../modelo/proyecto.ts'
import { FICHERO_PLANTILLA, useGeneracionStore } from '../stores/generacion.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import BloqueBiblico from './BloqueBiblico.vue'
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

const indice = ref(0)
const total = computed(() => store.proyecto.lecciones.length)
const leccion = computed(() => store.proyecto.lecciones[indice.value])
const dias = computed(() => (leccion.value ? contenidoLeccion(leccion.value) : []))
watch(total, (n) => (indice.value = Math.max(0, Math.min(indice.value, n - 1))))

// Grupos bíblicos desplegados (se montan al abrirlos)
const abiertos = ref(new Set<string>())
watch([indice, () => store.proyecto], () => abiertos.value.clear())

function alternar(clave: string) {
  if (!abiertos.value.delete(clave)) abiertos.value.add(clave)
}

const conTexto = (tags: string[]) => tags.filter((tag) => leccion.value.textos_biblicos[tag]?.texto.trim()).length

function ponerCampo(tag: string, e: Event) {
  leccion.value.campos_plan[tag] = (e.target as HTMLInputElement).value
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

async function generar() {
  const origen = entrada.value
  if (!origen || progreso.value) return
  error.value = null
  avisos.value = []
  final.value = null
  progreso.value = { hecho: 0, total: 1 }
  try {
    const proyecto = abrirProyecto(store.texto)
    const estilos = generacion.propias.estilos?.datos ?? null
    const r = await generarFinal(origen.datos, origen.nombre, proyecto, estilos, async (hecho, n) => {
      progreso.value = { hecho, total: n }
      await new Promise((resolver) => setTimeout(resolver, 0))
    })
    final.value = { nombre: r.nombre, datos: r.datos }
    avisos.value = r.avisos
    descargar(r.datos, r.nombre, TIPO_DOCX)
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
      </div>
    </fieldset>

    <div v-if="!leccion" class="alerta"><Icono nombre="info" />{{ t('estructura.sinLecciones') }}</div>
    <template v-else>
      <div class="tarjeta navegacion">
        <div class="fila entre">
          <h3 class="tarjeta-titulo">
            {{ t('estructura.leccion', { n: indice + 1, total }) }}
            <span class="suave pequeno normal">{{ rangoLeccion(store.proyecto.fecha_inicio, indice) }}</span>
          </h3>
          <span v-if="avance[indice]?.total" class="suave pequeno">
            {{ t('contenido.rellenados', { n: avance[indice].hechos, total: avance[indice].total }) }}
          </span>
        </div>
        <SelectorLeccion
          v-model="indice"
          :total="total"
          :progreso="progresoLecciones"
          :rango="(i) => rangoLeccion(store.proyecto.fecha_inicio, i)"
        />
      </div>

      <div :key="indice" class="pila">
        <div v-if="!dias.length" class="alerta"><Icono nombre="info" />{{ t('contenido.vacio') }}</div>
        <p v-else class="suave pequeno">{{ t('contenido.ayudaTab') }}</p>
        <fieldset v-for="d in dias" :key="d.dia">
          <legend>{{ t(`dias.${d.dia}`) }}</legend>
          <div class="pila campos">
            <template v-for="(e, i) in d.elementos" :key="`${d.dia}-${i}`">
              <div v-if="e.tipo === 'biblico'" class="grupo">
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
                <div v-if="abiertos.has(`${d.dia}-${i}`)" class="pila">
                  <BloqueBiblico v-for="tag in e.tags" :key="tag" :leccion="leccion" :tag="tag" />
                </div>
              </div>
              <label v-else class="campo" :class="e.tipo">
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
                </span>
                <input v-if="e.tipo === 'pregunta'" type="text" :value="leccion.campos_plan[e.tag] ?? ''" @input="ponerCampo(e.tag, $event)" />
                <textarea
                  v-else
                  rows="3"
                  :value="leccion.campos_plan[e.tag] ?? ''"
                  @input="ponerCampo(e.tag, $event)"
                  @keydown.tab="tabular(e.tag, $event)"
                ></textarea>
              </label>
            </template>
          </div>
        </fieldset>
      </div>
    </template>

    <div class="barra-accion">
      <button type="button" class="principal grande" :disabled="!entrada || !leccion || progreso !== null" @click="generar">
        <Icono nombre="word" />{{ t('contenido.generar') }}
      </button>
      <button v-if="final" type="button" @click="descargar(final.datos, final.nombre, TIPO_DOCX)">
        <Icono nombre="descargar" />{{ t('generar.descargar', { nombre: final.nombre }) }}
      </button>
      <button v-if="modoDesarrollo" type="button" class="fantasma" @click="rellenarPrueba(store.proyecto.lecciones)">
        {{ t('contenido.datosPrueba') }}
      </button>
      <span v-if="progreso" class="fila" role="status">
        <progress :value="progreso.hecho" :max="progreso.total"></progress>
        <span class="suave pequeno">{{ progreso.hecho }} / {{ progreso.total }}</span>
      </span>
      <span v-else-if="!entrada" class="suave pequeno">{{ t('contenido.sinEntrada') }}</span>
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
.navegacion {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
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
textarea {
  tab-size: 4;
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
