<script setup lang="ts">
// Plantillas, botón "Generar Documento", progreso, avisos y descarga (paso 2)
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ErrorDocx, type AvisoDocx } from '../docx/errores.ts'
import { generarDocumento } from '../docx/generarWord.ts'
import { TIPO_DOCX, descargar } from '../io/archivos.ts'
import { abrirProyecto } from '../modelo/proyecto.ts'
import { FICHERO_PLANTILLA, useGeneracionStore, type ClasePlantilla } from '../stores/generacion.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import Icono from './Icono.vue'

const { t } = useI18n()
const store = useProyectoStore()
const generacion = useGeneracionStore()
onMounted(() => void generacion.cargar())

const plantillas: { clase: ClasePlantilla; usar: 'usar_plantilla_inicial' | 'usar_plantilla_repetida' }[] = [
  { clase: 'inicial', usar: 'usar_plantilla_inicial' },
  { clase: 'repetida', usar: 'usar_plantilla_repetida' },
]

const progreso = ref<{ hecho: number; total: number; restante: number | null } | null>(null)
const avisos = shallowRef<AvisoDocx[]>([])
const error = shallowRef<{ codigo: string | null; params: Record<string, string>; mensaje: string } | null>(null)
const generado = ref(false)

const textoError = computed(() => {
  const e = error.value
  if (!e) return ''
  return e.codigo ? t(`docx.errores.${e.codigo}`, e.params) : t('generar.error', { error: e.mensaje })
})

/** Deja que el navegador pinte la barra antes de seguir. */
const ceder = () => new Promise<void>((resolver) => setTimeout(resolver, 0))

async function generar() {
  if (progreso.value) return
  error.value = null
  avisos.value = []
  generado.value = false
  progreso.value = { hecho: 0, total: 1, restante: null }
  try {
    // Copia: lo que se edite durante la generación no entra a medias
    const proyecto = abrirProyecto(store.texto)
    const inicial = proyecto.usar_plantilla_inicial ? await generacion.datos('inicial') : null
    const repetida = proyecto.usar_plantilla_repetida ? await generacion.datos('repetida') : null
    await ceder()
    const inicio = performance.now()
    const r = await generarDocumento(proyecto,{ inicial, repetida }, async (hecho, total) => {
      const porPaso = (performance.now() - inicio) / hecho
      progreso.value = { hecho, total, restante: Math.ceil((porPaso * (total - hecho)) / 1000) }
      await ceder()
    })
    generacion.documento = { nombre: r.nombre, datos: r.datos }
    avisos.value = r.avisos
    generado.value = true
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

function descargarOtraVez() {
  const d = generacion.documento
  if (d) descargar(d.datos, d.nombre, TIPO_DOCX)
}
</script>

<template>
  <fieldset>
    <legend>{{ t('generar.documento') }}</legend>
    <div class="pila">
      <div>
        <h3 class="subtitulo">{{ t('generar.plantillas') }}</h3>
        <div class="plantillas">
          <div v-for="p in plantillas" :key="p.clase" class="plantilla" :class="{ apagada: !store.proyecto[p.usar] }">
            <label><input v-model="store.proyecto[p.usar]" type="checkbox" /> {{ t(`generar.${p.clase}`) }}</label>
            <code>{{ generacion.propias[p.clase]?.nombre ?? FICHERO_PLANTILLA[p.clase] }}</code>
            <div class="fila">
              <button type="button" class="fantasma pequeno" @click="generacion.usarOtra(p.clase)">
                <Icono nombre="abrir" />{{ t('generar.usarOtra') }}
              </button>
              <button v-if="generacion.propias[p.clase]" type="button" class="fantasma pequeno" @click="generacion.usarIncluida(p.clase)">
                <Icono nombre="restablecer" />{{ t('generar.usarIncluida') }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="fila">
        <button type="button" class="principal grande" :disabled="progreso !== null" @click="generar">
          <Icono nombre="word" />{{ t('generar.boton') }}
        </button>
        <button v-if="generacion.documento" type="button" @click="descargarOtraVez">
          <Icono nombre="descargar" />{{ t('generar.descargar', { nombre: generacion.documento.nombre }) }}
        </button>
        <div v-if="progreso" class="progreso" role="status">
          <progress :value="progreso.hecho" :max="progreso.total"></progress>
          <span class="suave pequeno">
            {{ progreso.hecho }} / {{ progreso.total }}
            <template v-if="progreso.restante !== null"> · {{ t('generar.restante', { s: progreso.restante }) }}</template>
          </span>
        </div>
      </div>

      <div v-if="error" class="alerta error" role="alert"><Icono nombre="alerta" />{{ textoError }}</div>
      <div v-if="generado" class="alerta ok" role="status"><Icono nombre="check" />{{ t('generar.hecho') }}</div>
      <div v-if="avisos.length" class="alerta aviso">
        <Icono nombre="alerta" />
        <ul>
          <li v-for="(a, i) in avisos" :key="i">{{ t(`docx.avisos.${a.codigo}`, a.params) }}</li>
        </ul>
      </div>
    </div>
  </fieldset>
</template>

<style scoped>
.subtitulo {
  margin-bottom: 0.5rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--texto-suave);
}
.plantillas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 0.6rem;
}
.plantilla {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
  padding: 0.75rem 0.85rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
  transition: opacity 0.15s;
}
.plantilla.apagada code {
  opacity: 0.5;
}
.plantilla label {
  font-weight: 600;
}
.progreso {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
</style>
