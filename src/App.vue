<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cambiarIdioma, type Idioma } from './i18n'
import { tema } from './tema'
import { useProyectoStore } from './stores/proyecto.ts'
import BarraArchivo from './componentes/BarraArchivo.vue'
import ContenidoLecciones from './componentes/ContenidoLecciones.vue'
import DisenoEstructura from './componentes/DisenoEstructura.vue'
import ResumenProyecto from './componentes/ResumenProyecto.vue'
import FiltrarPdf from './componentes/FiltrarPdf.vue'
import PdfBiblico from './componentes/PdfBiblico.vue'
import Diagnostico from './diagnostico/Diagnostico.vue'

const { t, locale } = useI18n()
const store = useProyectoStore()
onMounted(() => void store.iniciar())

const mostrarDiagnostico = new URLSearchParams(location.search).has('diag')

const pestanas = computed(() => [
  { id: 'filtrar', titulo: t('pestanas.filtrar') },
  { id: 'generador', titulo: t('pestanas.generador') },
  { id: 'estructura', titulo: t('pestanas.estructura') },
  { id: 'contenido', titulo: t('pestanas.contenido') },
  { id: 'biblico', titulo: t('pestanas.biblico') },
  ...(mostrarDiagnostico ? [{ id: 'diag', titulo: t('diag.titulo') }] : []),
])
const activa = ref(mostrarDiagnostico ? 'diag' : 'generador')

function alCambiarIdioma(e: Event) {
  cambiarIdioma((e.target as HTMLSelectElement).value as Idioma)
}
</script>

<template>
  <header class="cabecera">
    <h1>{{ t('app.titulo') }}</h1>
    <div class="ajustes">
      <label>
        {{ t('app.idioma') }}
        <select :value="locale" @change="alCambiarIdioma">
          <option value="es">Español</option>
          <option value="ro">Română</option>
        </select>
      </label>
      <label>
        {{ t('app.tema') }}
        <select v-model="tema">
          <option value="claro">{{ t('app.claro') }}</option>
          <option value="oscuro">{{ t('app.oscuro') }}</option>
        </select>
      </label>
    </div>
  </header>

  <BarraArchivo />

  <nav class="pestanas" role="tablist">
    <button
      v-for="p in pestanas"
      :key="p.id"
      role="tab"
      :aria-selected="activa === p.id"
      :class="{ activa: activa === p.id }"
      @click="activa = p.id"
    >
      {{ p.titulo }}
    </button>
  </nav>

  <main class="contenido">
    <Diagnostico v-if="activa === 'diag'" />
    <ResumenProyecto v-else-if="activa === 'generador'" />
    <DisenoEstructura v-else-if="activa === 'estructura'" />
    <ContenidoLecciones v-else-if="activa === 'contenido'" />
    <FiltrarPdf v-else-if="activa === 'filtrar'" />
    <PdfBiblico v-else-if="activa === 'biblico'" />
  </main>
</template>

<style scoped>
.cabecera {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1.25rem;
  background: var(--superficie);
  border-bottom: 1px solid var(--borde);
}
h1 {
  margin: 0;
  font-size: 1.15rem;
}
.ajustes {
  display: flex;
  gap: 1rem;
}
.ajustes label {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  color: var(--texto-suave);
}
.pestanas {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.5rem 1.25rem 0;
  border-bottom: 1px solid var(--borde);
}
.pestanas button {
  padding: 0.5rem 0.9rem;
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: 6px 6px 0 0;
  background: none;
  color: var(--texto-suave);
}
.pestanas button.activa {
  background: var(--superficie);
  border-color: var(--borde);
  color: var(--texto);
  margin-bottom: -1px;
}
.contenido {
  padding: 1.25rem;
}
</style>
