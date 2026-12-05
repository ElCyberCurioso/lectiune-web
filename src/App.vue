<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { cambiarIdioma, type Idioma } from './i18n'
import { tema } from './tema'
import { pendientesLeccion } from './modelo/revision.ts'
import { useGeneracionStore } from './stores/generacion.ts'
import { PASOS, useNavegacionStore, type IdPaso } from './stores/navegacion.ts'
import { useProyectoStore } from './stores/proyecto.ts'
import { contenidoLeccion } from './modelo/contenido.ts'
import BarraArchivo from './componentes/BarraArchivo.vue'
import ContenidoLecciones from './componentes/ContenidoLecciones.vue'
import Icono, { type NombreIcono } from './componentes/Icono.vue'
import ResumenProyecto from './componentes/ResumenProyecto.vue'
import FiltrarPdf from './componentes/FiltrarPdf.vue'
import PdfBiblico from './componentes/PdfBiblico.vue'
import Diagnostico from './diagnostico/Diagnostico.vue'

const { t, locale } = useI18n()
const store = useProyectoStore()
const nav = useNavegacionStore()
const generacion = useGeneracionStore()
onMounted(() => void store.iniciar())

const mostrarDiagnostico = new URLSearchParams(location.search).has('diag')

type Paso = { id: IdPaso; icono: NombreIcono; numero?: number }
const ICONOS: Record<(typeof PASOS)[number], NombreIcono> = {
  filtrar: 'filtrar',
  generador: 'word',
  contenido: 'contenido',
  biblico: 'biblia',
}
const pasos: Paso[] = [
  ...PASOS.map((id, i) => ({ id, icono: ICONOS[id], numero: i + 1 })),
  ...(mostrarDiagnostico ? [{ id: 'diag' as const, icono: 'diag' as const }] : []),
]

const paso = computed(() => pasos.find((p) => p.id === nav.paso) ?? pasos[1])
const titulo = (id: IdPaso) => (id === 'diag' ? t('diag.titulo') : t(`pestanas.${id}`))

// Avance del contenido de todo el trimestre (campos del paso de contenido)
const avanceContenido = computed(() => {
  let total = 0
  let pendientes = 0
  for (const l of store.proyecto.lecciones) {
    for (const { elementos } of contenidoLeccion(l)) {
      for (const e of elementos) total += e.tipo === 'biblico' ? e.tags.length : 1
    }
    pendientes += pendientesLeccion(l).filter((p) => p.donde === 'contenido').length
  }
  return total ? Math.round(((total - pendientes) / total) * 100) : 0
})

/** Marca de cada paso en la barra lateral: hecho o porcentaje. */
function estado(id: IdPaso): 'hecho' | number | null {
  if (id === 'generador') return generacion.documento ? 'hecho' : null
  if (id === 'contenido') return nav.hechos.has('contenido') ? 'hecho' : avanceContenido.value
  return nav.hechos.has(id) ? 'hecho' : null
}

const indicePaso = computed(() => PASOS.indexOf(nav.paso as never))
const anterior = computed(() => (indicePaso.value > 0 ? PASOS[indicePaso.value - 1] : null))
const siguiente = computed(() => (indicePaso.value >= 0 && indicePaso.value < PASOS.length - 1 ? PASOS[indicePaso.value + 1] : null))

// Barra lateral plegada: deja solo un carril con los pasos y el máximo espacio al contenido
const CLAVE_PLEGADA = 'lectiune.lateralPlegada'
const plegada = ref(localStorage.getItem(CLAVE_PLEGADA) === 'si')
watch(plegada, (v) => localStorage.setItem(CLAVE_PLEGADA, v ? 'si' : 'no'))

const idiomas: { id: Idioma; nombre: string }[] = [
  { id: 'es', nombre: 'ES' },
  { id: 'ro', nombre: 'RO' },
]

// ---- Atajos de teclado ----
const dialogoAtajos = useTemplateRef<HTMLDialogElement>('dialogoAtajos')
const atajos = computed(() => [
  { teclas: 'Ctrl+S', accion: t('archivo.guardar') },
  { teclas: 'Ctrl+Shift+S', accion: t('archivo.guardarComo') },
  { teclas: 'Ctrl+Z', accion: t('archivo.deshacer') },
  { teclas: 'Ctrl+Y · Ctrl+Shift+Z', accion: t('archivo.rehacer') },
  { teclas: `Alt+1 … Alt+${PASOS.length}`, accion: t('atajos.paso') },
  { teclas: 'Alt+0', accion: t('atajos.lateral') },
  { teclas: 'Alt+← / Alt+→', accion: t('atajos.leccion') },
  { teclas: '?', accion: t('atajos.titulo') },
])

const esEditable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

function teclas(e: KeyboardEvent) {
  const editable = esEditable(e.target)
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    const n = Number(e.key)
    if (e.key === '0') {
      e.preventDefault()
      plegada.value = !plegada.value
    } else if (n >= 1 && n <= PASOS.length) {
      e.preventDefault()
      nav.paso = PASOS[n - 1]
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      nav.moverLeccion(e.key === 'ArrowLeft' ? -1 : 1)
    }
    return
  }
  // En un campo de texto, Ctrl+Z deshace lo escrito en ese campo (lo normal del navegador)
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !editable) {
    const k = e.key.toLowerCase()
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault()
      store.deshacer()
    } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
      e.preventDefault()
      store.rehacer()
    }
    return
  }
  if (e.key === '?' && !editable && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    dialogoAtajos.value?.showModal()
  }
}
onMounted(() => window.addEventListener('keydown', teclas))
onBeforeUnmount(() => window.removeEventListener('keydown', teclas))
</script>

<template>
  <div class="app" :class="{ plegada }">
    <aside class="lateral">
      <div class="marca">
        <span class="logo"><Icono nombre="biblia" /></span>
        <div class="marca-texto">
          <strong>{{ t('app.titulo') }}</strong>
          <span class="suave pequeno">{{ t('app.subtitulo') }}</span>
        </div>
        <button
          type="button"
          class="fantasma icono plegar"
          :title="`${plegada ? t('app.desplegarLateral') : t('app.plegarLateral')} (Alt+0)`"
          :aria-label="plegada ? t('app.desplegarLateral') : t('app.plegarLateral')"
          :aria-expanded="!plegada"
          @click="plegada = !plegada"
        >
          <Icono nombre="panel" />
        </button>
      </div>

      <!-- Plegada sigue montada: atiende Ctrl+S y los avisos -->
      <BarraArchivo v-show="!plegada" />
      <div v-if="plegada" class="archivo-mini">
        <button
          type="button"
          class="icono"
          :class="{ sucio: store.sucio }"
          :title="`${t('archivo.guardar')} (Ctrl+S) · ${store.sucio ? t('archivo.cambios') : t('archivo.sinCambios')}`"
          :aria-label="t('archivo.guardar')"
          @click="store.guardar()"
        >
          <Icono nombre="guardar" />
        </button>
        <button type="button" class="fantasma icono" :disabled="!store.pasado.length" :title="`${t('archivo.deshacer')} (Ctrl+Z)`" :aria-label="t('archivo.deshacer')" @click="store.deshacer()">
          <Icono nombre="deshacer" />
        </button>
        <button type="button" class="fantasma icono" :disabled="!store.futuro.length" :title="`${t('archivo.rehacer')} (Ctrl+Y)`" :aria-label="t('archivo.rehacer')" @click="store.rehacer()">
          <Icono nombre="rehacer" />
        </button>
      </div>

      <nav class="pasos" :aria-label="t('app.pasos')">
        <span class="seccion">{{ t('app.pasos') }}</span>
        <button
          v-for="p in pasos"
          :key="p.id"
          type="button"
          :aria-current="nav.paso === p.id ? 'page' : undefined"
          :aria-label="plegada ? titulo(p.id) : undefined"
          :class="{ activa: nav.paso === p.id, hecho: estado(p.id) === 'hecho' }"
          :title="plegada ? `${titulo(p.id)}${p.numero ? ` (Alt+${p.numero})` : ''}` : p.numero ? `Alt+${p.numero}` : undefined"
          @click="nav.paso = p.id"
        >
          <span class="num">
            <Icono v-if="estado(p.id) === 'hecho'" nombre="check" />
            <template v-else-if="p.numero">{{ p.numero }}</template>
            <Icono v-else :nombre="p.icono" />
          </span>
          <span class="texto">
            <span class="nombre">
              {{ titulo(p.id) }}
              <span v-if="typeof estado(p.id) === 'number'" class="porcentaje">{{ estado(p.id) }} %</span>
            </span>
            <span v-if="p.id !== 'diag'" class="desc">{{ t(`pasos.${p.id}`) }}</span>
          </span>
        </button>
      </nav>

      <div class="ajustes">
        <div v-show="!plegada" class="segmentos" role="group" :aria-label="t('app.idioma')">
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
        <div class="fila">
          <button type="button" class="icono" :title="`${t('atajos.titulo')} (?)`" :aria-label="t('atajos.titulo')" @click="dialogoAtajos?.showModal()">
            <Icono nombre="teclado" />
          </button>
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

      <Diagnostico v-if="nav.paso === 'diag'" />
      <ResumenProyecto v-else-if="nav.paso === 'generador'" />
      <ContenidoLecciones v-else-if="nav.paso === 'contenido'" />
      <FiltrarPdf v-else-if="nav.paso === 'filtrar'" />
      <PdfBiblico v-else-if="nav.paso === 'biblico'" />

      <nav v-if="nav.paso !== 'diag' && nav.editando === null" class="pie-pasos">
        <button v-if="anterior" type="button" class="fantasma" @click="nav.paso = anterior">
          <Icono nombre="atras" />{{ t('app.paso', { n: indicePaso }) }} · {{ titulo(anterior) }}
        </button>
        <span></span>
        <button v-if="siguiente" type="button" class="siguiente" @click="nav.paso = siguiente">
          <span>
            <span class="suave pequeno">{{ t('app.siguiente') }}</span>
            {{ titulo(siguiente) }}
          </span>
          <Icono nombre="adelante" />
        </button>
      </nav>
    </main>

    <dialog ref="dialogoAtajos" class="dialogo" @click.self="dialogoAtajos?.close()">
      <h2><Icono nombre="teclado" />{{ t('atajos.titulo') }}</h2>
      <dl>
        <template v-for="a in atajos" :key="a.teclas">
          <dt><kbd>{{ a.teclas }}</kbd></dt>
          <dd>{{ a.accion }}</dd>
        </template>
      </dl>
      <form method="dialog"><button class="principal">{{ t('comun.cerrar') }}</button></form>
    </dialog>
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
.hecho:not(.activa) .num {
  border-color: var(--ok);
  background: var(--ok-suave);
  color: var(--ok);
}
.porcentaje {
  margin-left: 0.3rem;
  padding: 0 0.4rem;
  border-radius: 999px;
  background: var(--acento-suave);
  color: var(--acento);
  font-size: 0.72rem;
  font-weight: 700;
}
.pie-pasos {
  display: flex;
  gap: 1rem;
  justify-content: space-between;
  align-items: center;
  margin-top: 2rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--borde);
}
.siguiente {
  gap: 0.8rem;
  padding: 0.6rem 0.9rem;
  text-align: right;
}
.siguiente > span {
  display: flex;
  flex-direction: column;
}
.dialogo {
  width: min(30rem, calc(100vw - 2rem));
  padding: 1.25rem 1.4rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio);
  background: var(--superficie);
  color: var(--texto);
  box-shadow: var(--sombra-2);
}
.dialogo::backdrop {
  background: rgb(10 14 22 / 0.45);
}
.dialogo h2 {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 1rem;
  font-size: 1.1rem;
}
.dialogo dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.5rem 1rem;
  margin: 0 0 1.25rem;
}
.dialogo dd {
  margin: 0;
}
.dialogo form {
  display: flex;
  justify-content: flex-end;
}
kbd {
  padding: 0.1rem 0.4rem;
  border: 1px solid var(--borde-fuerte);
  border-bottom-width: 2px;
  border-radius: 5px;
  background: var(--superficie-2);
  font-family: var(--mono);
  font-size: 0.8rem;
}
.marca-texto {
  flex: 1;
  min-width: 0;
}
.plegar {
  flex-shrink: 0;
  align-self: flex-start;
}

/* ---- Barra lateral plegada ---- */
.app.plegada {
  grid-template-columns: 4.25rem minmax(0, 1fr);
}
.plegada .lateral {
  align-items: center;
  padding: 0.9rem 0.45rem;
}
.plegada .marca {
  padding: 0;
}
.plegada .logo,
.plegada .marca-texto,
.plegada .seccion,
.plegada .pasos .texto {
  display: none;
}
.plegada .pasos button {
  justify-content: center;
  padding: 0.45rem;
}
.plegada .ajustes {
  flex-direction: column;
  padding: 0.75rem 0 0;
}
.plegada .ajustes .fila {
  flex-direction: column;
}
.archivo-mini {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  align-items: center;
  padding-bottom: 0.9rem;
  border-bottom: 1px solid var(--borde);
}
.archivo-mini .sucio {
  position: relative;
}
.archivo-mini .sucio::after {
  content: '';
  position: absolute;
  top: 0.2rem;
  right: 0.2rem;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--aviso);
  box-shadow: 0 0 0 2px var(--superficie);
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
/* Todo el ancho de la ventana; el margen crece con la pantalla */
.principal-app {
  width: 100%;
  min-width: 0;
  padding: 1.75rem clamp(1rem, 2.5vw, 3rem) 3rem;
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

/* Pantallas medianas: barra lateral más estrecha */
@media (max-width: 1200px) {
  .app {
    grid-template-columns: 16rem minmax(0, 1fr);
  }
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
  /* En pantallas estrechas la barra ya va arriba: plegada solo oculta el bloque del proyecto */
  .app.plegada {
    grid-template-columns: minmax(0, 1fr);
  }
  .plegada .lateral {
    flex-direction: row;
    flex-wrap: wrap;
  }
  .plegada .archivo-mini {
    flex-direction: row;
    padding: 0;
    border: none;
  }
  .principal-app {
    padding: 1.25rem 1rem 2.5rem;
  }
}
</style>
