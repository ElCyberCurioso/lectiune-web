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
  <section class="generar">
    <h2>{{ t('generar.plantillas') }}</h2>
    <div v-for="p in plantillas" :key="p.clase" class="plantilla">
      <label>
        <input v-model="store.proyecto[p.usar]" type="checkbox" />
        {{ t(`generar.${p.clase}`) }}
      </label>
      <code>{{ generacion.propias[p.clase]?.nombre ?? FICHERO_PLANTILLA[p.clase] }}</code>
      <button type="button" @click="generacion.usarOtra(p.clase)">{{ t('generar.usarOtra') }}</button>
      <button v-if="generacion.propias[p.clase]" type="button" @click="generacion.usarIncluida(p.clase)">
        {{ t('generar.usarIncluida') }}
      </button>
    </div>

    <div class="acciones">
      <button type="button" class="principal" :disabled="progreso !== null" @click="generar">
        {{ t('generar.boton') }}
      </button>
      <button v-if="generacion.documento" type="button" @click="descargarOtraVez">
        {{ t('generar.descargar', { nombre: generacion.documento.nombre }) }}
      </button>
    </div>

    <div v-if="progreso" class="progreso" role="status">
      <progress :value="progreso.hecho" :max="progreso.total"></progress>
      <span>{{ progreso.hecho }} / {{ progreso.total }}</span>
      <span v-if="progreso.restante !== null">{{ t('generar.restante', { s: progreso.restante }) }}</span>
    </div>

    <p v-if="error" class="error" role="alert">{{ textoError }}</p>
    <p v-if="generado" class="ok" role="status">{{ t('generar.hecho') }}</p>
    <ul v-if="avisos.length" class="avisos">
      <li v-for="(a, i) in avisos" :key="i">{{ t(`docx.avisos.${a.codigo}`, a.params) }}</li>
    </ul>
  </section>
</template>

<style scoped>
.generar {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
h2 {
  margin: 1rem 0 0;
  font-size: 1rem;
}
.plantilla,
.acciones,
.progreso {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  align-items: center;
}
.plantilla label {
  min-width: 14rem;
}
.principal {
  font-weight: 600;
  color: var(--acento);
}
p {
  margin: 0;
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
