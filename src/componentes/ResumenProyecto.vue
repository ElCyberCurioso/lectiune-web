<script setup lang="ts">
// Pestaña 2: datos generales, lista de lecciones (abre el editor), plantillas y generación del Word.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { esFechaValida, rangoLeccion } from '../modelo/fechas.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import { rellenarPruebaLegado } from '../modelo/contenido.ts'
import EditorLeccion from './EditorLeccion.vue'
import GenerarDocumento from './GenerarDocumento.vue'
import Icono from './Icono.vue'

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
  store.proyecto.lecciones.map((l, i) => ({
    rango: rangoLeccion(store.proyecto.fecha_inicio, i),
    titulo: l.titulo_estudio.trim(),
    editar: t('proyecto.editar', { n: i + 1, rango: rangoLeccion(store.proyecto.fecha_inicio, i) }),
  })),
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
  <section v-else class="pila">
    <fieldset>
      <legend>{{ t('proyecto.datosGenerales') }}</legend>
      <div class="campos">
        <label class="campo ancho">
          <span>{{ t('proyecto.tituloLeccion') }}</span>
          <input v-model="store.proyecto.titulo_leccion" type="text" />
        </label>
        <label class="campo">
          <span>{{ t('proyecto.trimestre') }}</span>
          <input v-model="store.proyecto.trimestre" type="text" />
        </label>
        <label class="campo">
          <span>{{ t('proyecto.anio') }}</span>
          <input v-model="store.proyecto.anio" type="text" />
        </label>
        <label class="campo">
          <span>{{ t('proyecto.numLecciones') }}</span>
          <input type="number" min="1" max="52" :value="store.proyecto.num_lecciones" @input="alCambiarNumLecciones" />
        </label>
        <label class="campo">
          <span>{{ t('proyecto.fechaInicio') }}</span>
          <input type="date" :value="store.proyecto.fecha_inicio" @change="alCambiarFecha" />
        </label>
        <label class="campo ancho">
          <span>{{ t('proyecto.nombreSalida') }}</span>
          <input v-model="store.proyecto.nombre_archivo_salida" type="text" />
        </label>
      </div>
    </fieldset>

    <fieldset>
      <legend>
        <span class="fila entre">
          {{ t('proyecto.lecciones') }}
          <button v-if="modoDesarrollo" type="button" class="fantasma pequeno" @click="rellenarPruebaLegado(store.proyecto.lecciones)">
            {{ t('contenido.datosPrueba') }}
          </button>
        </span>
      </legend>
      <ol class="lecciones">
        <li v-for="(l, i) in lecciones" :key="i">
          <button type="button" :title="l.editar" :aria-label="l.editar" @click="editando = i">
            <span class="numero">{{ i + 1 }}</span>
            <span class="datos">
              <span class="titulo" :class="{ suave: !l.titulo }">{{ l.titulo || t('leccion.sinTitulo') }}</span>
              <span class="suave pequeno">{{ l.rango }}</span>
            </span>
            <Icono nombre="contenido" class="lapiz" />
          </button>
        </li>
      </ol>
    </fieldset>

    <GenerarDocumento />
  </section>
</template>

<style scoped>
.campos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem 1rem;
}
.campo {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.campo > span {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--texto-suave);
}
.campo.ancho {
  grid-column: span 3;
}
@media (max-width: 700px) {
  .campos {
    grid-template-columns: minmax(0, 1fr);
  }
  .campo.ancho {
    grid-column: auto;
  }
}
.entre {
  justify-content: space-between;
}
.lecciones {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.lecciones button {
  width: 100%;
  height: 100%;
  justify-content: flex-start;
  gap: 0.75rem;
  padding: 0.7rem 0.8rem;
  border-color: var(--borde);
  background: var(--superficie-2);
  text-align: left;
}
.lecciones button:hover {
  background: var(--superficie);
  box-shadow: var(--sombra-2);
}
.numero {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 2.1rem;
  height: 2.1rem;
  border-radius: 9px;
  background: var(--acento-suave);
  color: var(--acento);
  font-weight: 700;
}
.datos {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.titulo {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.titulo.suave {
  font-weight: 400;
  font-style: italic;
}
.lapiz {
  color: var(--texto-suave);
  opacity: 0;
  transition: opacity 0.15s;
}
.lecciones button:hover .lapiz,
.lecciones button:focus-visible .lapiz {
  opacity: 1;
  color: var(--acento);
}
</style>
