<script setup lang="ts">
// Barra de proyecto: Nuevo / Abrir / Guardar / Guardar como / Guardar versión, estado del
// fichero y avisos. En el escritorio eran los botones de la pestaña 2.
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { siguienteVersion } from '../io/archivos.ts'
import type { Reciente } from '../io/recientes.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import Icono from './Icono.vue'

const { t, locale } = useI18n()
const store = useProyectoStore()

const nombreVisible = computed(() => store.nombre ?? t('archivo.sinNombre'))
const nombreVersion = computed(() => siguienteVersion(store.nombre ?? store.nombrePorDefecto))
// La fecha de recuperación llega en ms y se formatea con el idioma activo
const textoAviso = computed(() => {
  const aviso = store.aviso
  if (!aviso) return ''
  const params = { ...aviso.params }
  if (aviso.clave === 'archivo.recuperado') params.fecha = new Date(Number(params.fecha)).toLocaleString(locale.value)
  return t(aviso.clave, params)
})
const horaAutoguardado = computed(() =>
  store.ultimoAutoguardado === null
    ? null
    : new Date(store.ultimoAutoguardado).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' }),
)

// Los avisos de éxito y la recuperación se retiran solos; los errores esperan a que se cierren
let temporizador: ReturnType<typeof setTimeout> | undefined
watch(
  () => store.aviso,
  (aviso) => {
    clearTimeout(temporizador)
    if (aviso?.tipo === 'ok') temporizador = setTimeout(() => (store.aviso = null), 6000)
    else if (aviso?.tipo === 'info') temporizador = setTimeout(() => (store.aviso = null), 3000)
  },
)

const menuRecientes = useTemplateRef<HTMLDetailsElement>('menuRecientes')
function abrirReciente(r: Reciente) {
  if (menuRecientes.value) menuRecientes.value.open = false
  void store.abrirReciente(r)
}

// Ctrl+S guarda el proyecto en lugar de la página web
function alPulsarTecla(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (e.shiftKey) void store.guardarComo()
    else void store.guardar()
  }
}
onMounted(() => window.addEventListener('keydown', alPulsarTecla))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', alPulsarTecla)
  clearTimeout(temporizador)
})
</script>

<template>
  <section class="proyecto">
    <div class="estado">
      <span class="punto" :class="store.sucio ? 'sucio' : 'limpio'" aria-hidden="true"></span>
      <div class="datos">
        <strong class="nombre" :class="{ provisional: !store.nombre }" :title="nombreVisible">{{ nombreVisible }}</strong>
        <span class="pequeno" :class="store.sucio ? 'sucio' : 'suave'">
          {{ store.sucio ? t('archivo.cambios') : t('archivo.sinCambios') }}
          <template v-if="horaAutoguardado"> · {{ t('archivo.autoguardado', { hora: horaAutoguardado }) }}</template>
        </span>
      </div>
    </div>

    <button type="button" class="principal guardar" title="Ctrl+S" @click="store.guardar()">
      <Icono nombre="guardar" />{{ t('archivo.guardar') }}
      <kbd>Ctrl+S</kbd>
    </button>
    <div class="acciones">
      <button type="button" class="fantasma" @click="store.nuevo()"><Icono nombre="nuevo" />{{ t('archivo.nuevo') }}</button>
      <button type="button" class="fantasma" @click="store.abrir()"><Icono nombre="abrir" />{{ t('archivo.abrir') }}</button>
      <button type="button" class="fantasma" title="Ctrl+Shift+S" @click="store.guardarComo()">
        <Icono nombre="guardarComo" />{{ t('archivo.guardarComo') }}
      </button>
      <button
        type="button"
        class="fantasma"
        :title="t('archivo.guardarVersionTitulo', { nombre: nombreVersion })"
        @click="store.guardarVersion()"
      >
        <Icono nombre="version" />{{ t('archivo.guardarVersion') }}
      </button>
    </div>
    <div class="historial">
      <button type="button" class="fantasma icono" :disabled="!store.pasado.length" :title="`${t('archivo.deshacer')} (Ctrl+Z)`" :aria-label="t('archivo.deshacer')" @click="store.deshacer()">
        <Icono nombre="deshacer" />
      </button>
      <button type="button" class="fantasma icono" :disabled="!store.futuro.length" :title="`${t('archivo.rehacer')} (Ctrl+Y)`" :aria-label="t('archivo.rehacer')" @click="store.rehacer()">
        <Icono nombre="rehacer" />
      </button>
      <details v-if="store.recientes.length" ref="menuRecientes" class="recientes">
        <summary class="fantasma"><Icono nombre="reloj" />{{ t('archivo.recientes') }}</summary>
        <ul>
          <li v-for="r in store.recientes" :key="r.nombre">
            <button type="button" class="fantasma" @click="abrirReciente(r)">
              <span class="nombre-reciente">{{ r.nombre }}</span>
              <span class="suave pequeno">{{ new Date(r.fecha).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) }}</span>
            </button>
          </li>
        </ul>
      </details>
    </div>

    <Transition name="aviso">
      <div v-if="store.aviso" class="aviso alerta" :class="store.aviso.tipo" role="status">
        <Icono :nombre="store.aviso.tipo === 'error' ? 'alerta' : store.aviso.tipo === 'ok' ? 'check' : 'info'" />
        <span>{{ textoAviso }}</span>
        <button type="button" class="fantasma icono cerrar" :aria-label="t('comun.cerrar')" @click="store.aviso = null">
          <Icono nombre="cerrar" />
        </button>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.historial {
  position: relative;
  display: flex;
  gap: 0.15rem;
  align-items: center;
}
.recientes {
  margin-left: auto;
}
.recientes summary {
  display: inline-flex;
  gap: 0.35rem;
  align-items: center;
  padding: 0.35rem 0.5rem;
  border-radius: var(--radio-sm);
  font-size: 0.83rem;
  font-weight: 500;
  list-style: none;
}
.recientes summary::-webkit-details-marker {
  display: none;
}
.recientes summary:hover {
  background: var(--acento-suave);
  color: var(--acento);
}
.recientes ul {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  z-index: 20;
  margin: 0.25rem 0 0;
  padding: 0.3rem;
  list-style: none;
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie);
  box-shadow: var(--sombra-2);
}
.recientes li button {
  width: 100%;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  text-align: left;
}
.nombre-reciente {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.proyecto {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.8rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio);
  background: var(--superficie-2);
}
.estado {
  display: flex;
  gap: 0.6rem;
  align-items: center;
}
.datos {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.nombre {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nombre.provisional {
  font-weight: 500;
  font-style: italic;
  color: var(--texto-suave);
}
.punto {
  flex-shrink: 0;
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
}
.punto.limpio {
  background: var(--ok);
  box-shadow: 0 0 0 3px var(--ok-suave);
}
.punto.sucio {
  background: var(--aviso);
  box-shadow: 0 0 0 3px var(--aviso-suave);
}
.sucio {
  color: var(--aviso);
}
.guardar {
  width: 100%;
}
kbd {
  margin-left: auto;
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
  background: rgb(255 255 255 / 0.18);
  font-family: var(--mono);
  font-size: 0.7rem;
  font-weight: 500;
}
.acciones {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.15rem;
}
.acciones button {
  justify-content: flex-start;
  gap: 0.4rem;
  min-width: 0;
  padding: 0.4rem 0.4rem;
  font-size: 0.83rem;
  text-align: left;
}
/* Arriba y centrado: no tapa la barra de acciones de cada paso */
.aviso {
  position: fixed;
  top: 1rem;
  left: 50%;
  translate: -50% 0;
  z-index: 50;
  align-items: center;
  width: min(28rem, calc(100vw - 2.5rem));
  border-color: var(--borde);
  background: var(--superficie);
  box-shadow: var(--sombra-2);
}
.aviso.ok {
  border-left: 4px solid var(--ok);
}
.aviso.error {
  border-left: 4px solid var(--error);
}
.aviso.info {
  border-left: 4px solid var(--acento);
}
.aviso > span {
  flex: 1;
}
.cerrar {
  color: var(--texto-suave);
}
.aviso-enter-active,
.aviso-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}
.aviso-enter-from,
.aviso-leave-to {
  opacity: 0;
  transform: translateY(-0.75rem);
}
</style>
