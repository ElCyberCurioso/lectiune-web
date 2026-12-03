<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { cambiarIdioma, type Idioma } from './i18n'
import { tema } from './tema'
import { useProyectoStore } from './stores/proyecto.ts'
import BarraArchivo from './componentes/BarraArchivo.vue'
import ContenidoLecciones from './componentes/ContenidoLecciones.vue'
import DisenoEstructura from './componentes/DisenoEstructura.vue'
import Icono, { type NombreIcono } from './componentes/Icono.vue'
import ResumenProyecto from './componentes/ResumenProyecto.vue'
import FiltrarPdf from './componentes/FiltrarPdf.vue'
import PdfBiblico from './componentes/PdfBiblico.vue'
import Diagnostico from './diagnostico/Diagnostico.vue'

const { t, locale } = useI18n()
const store = useProyectoStore()
onMounted(() => void store.iniciar())

const mostrarDiagnostico = new URLSearchParams(location.search).has('diag')

type Paso = { id: string; icono: NombreIcono; numero?: number }
const pasos: Paso[] = [
  { id: 'filtrar', icono: 'filtrar', numero: 1 },
  { id: 'generador', icono: 'word', numero: 2 },
  { id: 'estructura', icono: 'estructura', numero: 3 },
  { id: 'contenido', icono: 'contenido', numero: 4 },
  { id: 'biblico', icono: 'biblia', numero: 5 },
  ...(mostrarDiagnostico ? [{ id: 'diag', icono: 'diag' as const }] : []),
]

const CLAVE_PASO = 'lectiune.paso'
const guardado = sessionStorage.getItem(CLAVE_PASO)
const activa = ref(mostrarDiagnostico ? 'diag' : pasos.some((p) => p.id === guardado) ? guardado! : 'generador')
watch(activa, (id) => {
  sessionStorage.setItem(CLAVE_PASO, id)
  window.scrollTo({ top: 0 })
})

const paso = computed(() => pasos.find((p) => p.id === activa.value)!)
const titulo = (id: string) => (id === 'diag' ? t('diag.titulo') : t(`pestanas.${id}`))

const idiomas: { id: Idioma; nombre: string }[] = [
  { id: 'es', nombre: 'ES' },
  { id: 'ro', nombre: 'RO' },
]
</script>

<template>
  <div class="app">
    <aside class="lateral">
      <div class="marca">
        <span class="logo"><Icono nombre="biblia" /></span>
        <div>
          <strong>{{ t('app.titulo') }}</strong>
          <span class="suave pequeno">{{ t('app.subtitulo') }}</span>
        </div>
      </div>

      <BarraArchivo />

      <nav class="pasos" :aria-label="t('app.pasos')">
        <span class="seccion">{{ t('app.pasos') }}</span>
        <button
          v-for="p in pasos"
          :key="p.id"
          type="button"
          :aria-current="activa === p.id ? 'page' : undefined"
          :class="{ activa: activa === p.id }"
          @click="activa = p.id"
        >
          <span class="num">
            <template v-if="p.numero">{{ p.numero }}</template>
            <Icono v-else :nombre="p.icono" />
          </span>
          <span class="texto">
            <span class="nombre">{{ titulo(p.id) }}</span>
            <span v-if="p.id !== 'diag'" class="desc">{{ t(`pasos.${p.id}`) }}</span>
          </span>
        </button>
      </nav>

      <div class="ajustes">
        <div class="segmentos" role="group" :aria-label="t('app.idioma')">
          <button
            v-for="i in idiomas"
            :key="i.id"
            type="button"
            :aria-pressed="locale === i.id"
            :title="i.id === 'es' ? 'Español' : 'Română'"
            @click="cambiarIdioma(i.id)"
          >
            {{ i.nombre }}
          </button>
        </div>
        <button
          type="button"
          class="icono"
          :title="t('app.tema')"
          :aria-label="tema === 'oscuro' ? t('app.claro') : t('app.oscuro')"
          @click="tema = tema === 'oscuro' ? 'claro' : 'oscuro'"
        >
          <Icono :nombre="tema === 'oscuro' ? 'sol' : 'luna'" />
        </button>
      </div>
    </aside>

    <main class="principal-app">
      <header class="cabecera-paso">
        <span class="icono-paso"><Icono :nombre="paso.icono" /></span>
        <div>
          <span v-if="paso.numero" class="etiqueta-paso">{{ t('app.paso', { n: paso.numero }) }}</span>
          <h1>{{ titulo(paso.id) }}</h1>
          <p v-if="paso.id !== 'diag'" class="suave">{{ t(`pasos.${paso.id}`) }}</p>
        </div>
      </header>

      <Diagnostico v-if="activa === 'diag'" />
      <ResumenProyecto v-else-if="activa === 'generador'" />
      <DisenoEstructura v-else-if="activa === 'estructura'" />
      <ContenidoLecciones v-else-if="activa === 'contenido'" />
      <FiltrarPdf v-else-if="activa === 'filtrar'" />
      <PdfBiblico v-else-if="activa === 'biblico'" />
    </main>
  </div>
</template>

<style scoped>
.app {
  display: grid;
  grid-template-columns: 20rem minmax(0, 1fr);
  min-height: 100vh;
}
.lateral {
  position: sticky;
  top: 0;
  height: 100vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  padding: 1.1rem 0.9rem;
  border-right: 1px solid var(--borde);
  background: var(--superficie);
}
.marca {
  display: flex;
  gap: 0.7rem;
  align-items: center;
  padding: 0 0.3rem;
}
.marca strong {
  display: block;
  font-size: 0.95rem;
  line-height: 1.25;
}
.logo {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--acento), #7a4fd6);
  color: #fff;
  font-size: 1.15rem;
  box-shadow: 0 6px 16px -8px var(--acento);
}
.pasos {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.seccion {
  padding: 0 0.5rem 0.3rem;
  color: var(--texto-suave);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.pasos button {
  justify-content: flex-start;
  gap: 0.7rem;
  padding: 0.55rem 0.6rem;
  border-color: transparent;
  background: transparent;
  text-align: left;
}
.pasos button:hover {
  background: var(--superficie-2);
  border-color: transparent;
}
.pasos button.activa {
  background: var(--acento-suave);
}
.num {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 1.9rem;
  height: 1.9rem;
  border: 1px solid var(--borde-fuerte);
  border-radius: 50%;
  color: var(--texto-suave);
  font-size: 0.85rem;
  font-weight: 700;
}
.activa .num {
  border-color: var(--acento);
  background: var(--acento);
  color: var(--sobre-acento);
}
.texto {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.nombre {
  font-weight: 600;
}
.activa .nombre {
  color: var(--acento);
}
.desc {
  color: var(--texto-suave);
  font-size: 0.78rem;
  font-weight: 400;
  line-height: 1.3;
}
.ajustes {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding: 0.75rem 0.3rem 0;
  border-top: 1px solid var(--borde);
}
.principal-app {
  width: 100%;
  max-width: 76rem;
  padding: 1.75rem 2rem 3rem;
}
.cabecera-paso {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  margin-bottom: 1.5rem;
}
.icono-paso {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 3rem;
  height: 3rem;
  border-radius: 14px;
  background: var(--acento-suave);
  color: var(--acento);
  font-size: 1.35rem;
}
.etiqueta-paso {
  color: var(--acento);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
h1 {
  font-size: 1.55rem;
  font-weight: 700;
}
.cabecera-paso p {
  margin-top: 0.2rem;
}

@media (max-width: 900px) {
  .app {
    grid-template-columns: minmax(0, 1fr);
  }
  .lateral {
    position: static;
    height: auto;
    border-right: none;
    border-bottom: 1px solid var(--borde);
  }
  .pasos {
    flex-direction: row;
    overflow-x: auto;
  }
  .seccion,
  .desc {
    display: none;
  }
  .pasos button {
    flex-shrink: 0;
  }
  .ajustes {
    margin-top: 0;
  }
  .principal-app {
    padding: 1.25rem 1rem 2.5rem;
  }
}
</style>
