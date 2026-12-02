<script setup lang="ts">
// Barra de proyecto: Nuevo / Abrir / Guardar / Guardar como / Guardar versión, estado del
// fichero y avisos. En el escritorio eran los botones de la pestaña 2.
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { siguienteVersion } from '../io/archivos.ts'
import { useProyectoStore } from '../stores/proyecto.ts'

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

// Los avisos de éxito se retiran solos; los errores y la recuperación esperan a que se cierren
let temporizador: ReturnType<typeof setTimeout> | undefined
watch(
  () => store.aviso,
  (aviso) => {
    clearTimeout(temporizador)
    if (aviso?.tipo === 'ok') temporizador = setTimeout(() => (store.aviso = null), 6000)
  },
)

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
  <section class="barra">
    <div class="acciones">
      <button type="button" @click="store.nuevo()">{{ t('archivo.nuevo') }}</button>
      <button type="button" @click="store.abrir()">{{ t('archivo.abrir') }}</button>
      <button type="button" class="principal" title="Ctrl+S" @click="store.guardar()">{{ t('archivo.guardar') }}</button>
      <button type="button" title="Ctrl+Shift+S" @click="store.guardarComo()">{{ t('archivo.guardarComo') }}</button>
      <button
        type="button"
        :title="t('archivo.guardarVersionTitulo', { nombre: nombreVersion })"
        @click="store.guardarVersion()"
      >
        {{ t('archivo.guardarVersion') }}
      </button>
    </div>

    <div class="estado">
      <strong class="nombre" :class="{ provisional: !store.nombre }">{{ nombreVisible }}</strong>
      <span :class="store.sucio ? 'sucio' : 'limpio'">
        {{ store.sucio ? t('archivo.cambios') : t('archivo.sinCambios') }}
      </span>
      <span v-if="horaAutoguardado" class="suave">{{ t('archivo.autoguardado', { hora: horaAutoguardado }) }}</span>
    </div>

    <div v-if="store.aviso" class="aviso" :class="store.aviso.tipo" role="status">
      <span>{{ textoAviso }}</span>
      <button type="button" class="cerrar" :aria-label="t('comun.cerrar')" @click="store.aviso = null">×</button>
    </div>
  </section>
</template>

<style scoped>
.barra {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
  align-items: center;
  padding: 0.6rem 1.25rem;
  border-bottom: 1px solid var(--borde);
}
.acciones {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.acciones button {
  padding: 0.35rem 0.75rem;
  border: 1px solid var(--borde);
  border-radius: 6px;
  background: var(--superficie);
  color: var(--texto);
}
.acciones button:hover {
  border-color: var(--acento);
}
.acciones button.principal {
  border-color: var(--acento);
  color: var(--acento);
  font-weight: 600;
}
.estado {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.9rem;
  align-items: baseline;
}
.nombre.provisional {
  font-weight: normal;
  font-style: italic;
  color: var(--texto-suave);
}
.sucio {
  color: var(--error);
}
.limpio {
  color: var(--ok);
}
.suave {
  color: var(--texto-suave);
  font-size: 0.9em;
}
.aviso {
  flex-basis: 100%;
  display: flex;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.45rem 0.75rem;
  border: 1px solid var(--borde);
  border-left-width: 4px;
  border-radius: 6px;
  background: var(--superficie);
}
.aviso.ok {
  border-left-color: var(--ok);
}
.aviso.error {
  border-left-color: var(--error);
}
.aviso.info {
  border-left-color: var(--acento);
}
.cerrar {
  border: none;
  background: none;
  color: var(--texto-suave);
  font-size: 1.2rem;
  line-height: 1;
}
</style>
