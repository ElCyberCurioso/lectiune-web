<script setup lang="ts">
// Pestaña 4: contenido de cada día según los bloques y generación del documento final
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ErrorDocx, type AvisoDocx } from '../docx/errores.ts'
import { generarFinal } from '../docx/generarFinal.ts'
import { TIPO_DOCX, abrirFichero, descargar } from '../io/archivos.ts'
import { contenidoLeccion, rellenarPrueba } from '../modelo/contenido.ts'
import { abrirProyecto } from '../modelo/proyecto.ts'
import { FICHERO_PLANTILLA, useGeneracionStore } from '../stores/generacion.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import BloqueBiblico from './BloqueBiblico.vue'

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

async function subirEntrada() {
  const elegido = await abrirFichero(TIPO_DOCX)
  if (!elegido) return
  subido.value = { nombre: elegido.fichero.name, datos: new Uint8Array(await elegido.fichero.arrayBuffer()) }
}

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
  <section class="contenido-pestana">
    <div class="fila">
      <span class="rotulo">{{ t('contenido.entrada') }}</span>
      <code v-if="entrada">{{ entrada.nombre }}</code>
      <span v-else class="suave">{{ t('contenido.sinEntrada') }}</span>
      <button type="button" @click="subirEntrada">{{ t('contenido.seleccionar') }}</button>
      <button v-if="subido && generacion.documento" type="button" @click="subido = null">
        {{ t('contenido.usarGenerado') }}
      </button>
    </div>
    <div class="fila">
      <span class="rotulo">{{ t('contenido.estilos') }}</span>
      <code v-if="generacion.propias.estilos">{{ generacion.propias.estilos.nombre }}</code>
      <span v-else class="suave">{{ t('contenido.sinEstilos') }}</span>
      <button type="button" @click="generacion.usarOtra('estilos')">{{ t('contenido.seleccionar') }}</button>
      <button v-if="generacion.propias.estilos" type="button" @click="generacion.usarIncluida('estilos')">
        {{ t('contenido.quitarEstilos') }}
      </button>
      <a :href="urlEstilos" :download="FICHERO_PLANTILLA.estilos">{{ t('contenido.descargarEstilos') }}</a>
    </div>

    <p v-if="!leccion">{{ t('estructura.sinLecciones') }}</p>
    <div v-else class="columnas">
      <nav class="lecciones">
        <button
          v-for="n in total"
          :key="n"
          type="button"
          :class="{ activo: n - 1 === indice }"
          :aria-current="n - 1 === indice"
          @click="indice = n - 1"
        >
          {{ t('contenido.leccion', { n }) }}
        </button>
      </nav>

      <div :key="indice" class="editor">
        <p v-if="!dias.length" class="suave">{{ t('contenido.vacio') }}</p>
        <p v-else class="suave">{{ t('contenido.ayudaTab') }}</p>
        <fieldset v-for="d in dias" :key="d.dia">
          <legend>{{ t(`dias.${d.dia}`) }}</legend>
          <template v-for="(e, i) in d.elementos" :key="`${d.dia}-${i}`">
            <div v-if="e.tipo === 'biblico'" class="grupo">
              <button type="button" :aria-expanded="abiertos.has(`${d.dia}-${i}`)" @click="alternar(`${d.dia}-${i}`)">
                {{ abiertos.has(`${d.dia}-${i}`) ? '▾' : '▸' }}
                {{ t('contenido.biblicos', { n: e.tags.length }) }}
                <template v-if="conTexto(e.tags)">{{ t('contenido.conTexto', { n: conTexto(e.tags) }) }}</template>
              </button>
              <template v-if="abiertos.has(`${d.dia}-${i}`)">
                <BloqueBiblico v-for="tag in e.tags" :key="tag" :leccion="leccion" :tag="tag" />
              </template>
            </div>
            <label v-else class="campo">
              <span>
                <template v-if="e.tipo === 'conclusion'">{{ t('estructura.tipo.conclusion') }}</template>
                <template v-else-if="e.tipo === 'texto'">
                  {{ t('contenido.texto', { n: e.tag.slice(`texto${d.dia}`.length) }) }}
                </template>
                <template v-else-if="e.tipo === 'pregunta' && e.numero === null">
                  {{ t('contenido.diaria', { n: e.tag.slice('preguntaDiaria'.length) }) }}
                </template>
                <template v-else-if="e.tipo === 'pregunta'">{{ t('contenido.pregunta', { n: e.numero ?? 0 }) }}</template>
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
        </fieldset>
      </div>
    </div>

    <div class="fila">
      <button v-if="modoDesarrollo" type="button" @click="rellenarPrueba(store.proyecto.lecciones)">
        {{ t('contenido.datosPrueba') }}
      </button>
      <button type="button" class="principal" :disabled="!entrada || !leccion || progreso !== null" @click="generar">
        {{ t('contenido.generar') }}
      </button>
      <button v-if="final" type="button" @click="descargar(final.datos, final.nombre, TIPO_DOCX)">
        {{ t('generar.descargar', { nombre: final.nombre }) }}
      </button>
      <span v-if="progreso" role="status">
        <progress :value="progreso.hecho" :max="progreso.total"></progress>
        {{ progreso.hecho }} / {{ progreso.total }}
      </span>
    </div>
    <p v-if="error" class="error" role="alert">{{ textoError }}</p>
    <p v-if="final" class="ok" role="status">{{ t('contenido.hecho') }}</p>
    <ul v-if="avisos.length" class="avisos">
      <li v-for="(a, i) in avisos" :key="i">{{ t(`docx.avisos.${a.codigo}`, a.params) }}</li>
    </ul>
  </section>
</template>

<style scoped>
.contenido-pestana {
  max-width: 70rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}
.fila {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  align-items: center;
}
.rotulo {
  min-width: 11rem;
}
.columnas {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: flex-start;
}
.lecciones {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-height: 32rem;
  overflow-y: auto;
}
.editor {
  flex: 1;
  min-width: min(24rem, 100%);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
fieldset {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  border: 1px solid var(--borde);
  border-radius: 6px;
  background: var(--superficie);
}
legend {
  font-weight: 600;
}
.campo {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: flex-start;
}
.campo span {
  min-width: 9rem;
}
.campo input,
.campo textarea {
  flex: 1;
  min-width: 14rem;
}
textarea {
  resize: vertical;
  tab-size: 4;
}
.grupo {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.5rem;
  padding-left: 1.25rem;
}
.grupo > button {
  align-self: flex-start;
}
button.activo,
.principal {
  color: var(--acento);
  font-weight: 600;
}
button.activo {
  border-color: var(--acento);
}
a {
  color: var(--acento);
}
p {
  margin: 0;
}
.suave {
  color: var(--texto-suave);
}
.error {
  color: var(--error);
}
.ok {
  color: var(--ok);
}
.avisos {
  margin: 0;
  padding: 0.5rem 0.75rem 0.5rem 1.75rem;
  border: 1px solid var(--borde);
  border-left: 4px solid var(--acento);
  border-radius: 6px;
  background: var(--superficie);
  overflow-wrap: anywhere;
}
</style>
