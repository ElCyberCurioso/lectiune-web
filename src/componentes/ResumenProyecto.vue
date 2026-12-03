<script setup lang="ts">
// Pestaña 2: datos generales, lista de lecciones (abre el editor), plantillas y generación del Word.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { esFechaValida, rangoLeccion } from '../modelo/fechas.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import { rellenarPruebaLegado } from '../modelo/contenido.ts'
import EditorLeccion from './EditorLeccion.vue'
import GenerarDocumento from './GenerarDocumento.vue'

const { t } = useI18n()
const store = useProyectoStore()

const modoDesarrollo = new URLSearchParams(location.search).has('dev')

const valor = (e: Event) => (e.target as HTMLInputElement).value

// El Spinbox de escritorio guarda texto ("13"): no se convierte a número para no cambiar el .json
function alCambiarNumLecciones(e: Event) {
  store.proyecto.num_lecciones = valor(e)
}

// El DateEntry de escritorio siempre tiene una fecha: si el campo queda vacío se mantiene la anterior
function alCambiarFecha(e: Event) {
  const nueva = valor(e)
  if (esFechaValida(nueva)) store.proyecto.fecha_inicio = nueva
  else (e.target as HTMLInputElement).value = store.proyecto.fecha_inicio
}

// Lección abierta en el editor (null: lista)
const editando = ref<number | null>(null)
// Al cambiar de proyecto o quitar lecciones se vuelve a la lista
watch(() => store.proyecto, () => (editando.value = null))
watch(() => store.proyecto.lecciones.length, (n) => {
  if (editando.value !== null && editando.value >= n) editando.value = null
})

const lecciones = computed(() =>
  store.proyecto.lecciones.map((_, i) => t('proyecto.editar', { n: i + 1, rango: rangoLeccion(store.proyecto.fecha_inicio, i) })),
)
</script>

<template>
  <EditorLeccion
    v-if="editando !== null && store.proyecto.lecciones[editando]"
    :key="editando"
    :indice="editando"
    @ir="editando = $event"
    @cerrar="editando = null"
  />
  <section v-else class="resumen">
    <h2>{{ t('proyecto.datosGenerales') }}</h2>
    <div class="campos">
      <label for="titulo-leccion">{{ t('proyecto.tituloLeccion') }}</label>
      <input id="titulo-leccion" v-model="store.proyecto.titulo_leccion" type="text" />

      <label for="trimestre">{{ t('proyecto.trimestre') }}</label>
      <input id="trimestre" v-model="store.proyecto.trimestre" type="text" />

      <label for="anio">{{ t('proyecto.anio') }}</label>
      <input id="anio" v-model="store.proyecto.anio" type="text" />

      <label for="num-lecciones">{{ t('proyecto.numLecciones') }}</label>
      <input
        id="num-lecciones"
        class="corto"
        type="number"
        min="1"
        max="52"
        :value="store.proyecto.num_lecciones"
        @input="alCambiarNumLecciones"
      />

      <label for="fecha-inicio">{{ t('proyecto.fechaInicio') }}</label>
      <input id="fecha-inicio" class="corto" type="date" :value="store.proyecto.fecha_inicio" @change="alCambiarFecha" />

      <label for="nombre-salida">{{ t('proyecto.nombreSalida') }}</label>
      <input id="nombre-salida" v-model="store.proyecto.nombre_archivo_salida" type="text" />
    </div>

    <h2>{{ t('proyecto.lecciones') }}</h2>
    <ol class="lecciones">
      <li v-for="(texto, i) in lecciones" :key="i">
        <button type="button" @click="editando = i">{{ texto }}</button>
      </li>
    </ol>
    <p v-if="modoDesarrollo">
      <button type="button" @click="rellenarPruebaLegado(store.proyecto.lecciones)">{{ t('contenido.datosPrueba') }}</button>
    </p>
    <GenerarDocumento />
  </section>
</template>

<style scoped>
.resumen {
  max-width: 52rem;
}
h2 {
  margin: 1.25rem 0 0.6rem;
  font-size: 1rem;
}
h2:first-child {
  margin-top: 0;
}
.campos {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.45rem 1rem;
  align-items: center;
}
.campos input {
  padding: 0.3rem 0.5rem;
  border: 1px solid var(--borde);
  border-radius: 6px;
  background: var(--superficie);
  color: var(--texto);
}
.campos input.corto {
  justify-self: start;
  min-width: 9rem;
}
.lecciones {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--borde);
  border-radius: 6px;
  background: var(--superficie);
  max-height: 22rem;
  overflow-y: auto;
}
.lecciones li button {
  width: 100%;
  padding: 0.35rem 0.75rem;
  border: none;
  background: none;
  color: var(--texto);
  text-align: left;
}
.lecciones li button:hover {
  color: var(--acento);
}
.lecciones li {
  border-bottom: 1px solid var(--borde);
}
.lecciones li:last-child {
  border-bottom: none;
}
</style>
