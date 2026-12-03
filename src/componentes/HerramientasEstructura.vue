<script setup lang="ts">
// Herramientas de estructura que afectan a varias lecciones o días: aplicar a un rango o a
// todas, copiar un día a otros, modelos con nombre, restablecer y el ejemplo de etiquetas.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { aplicarARango, aplicarATodas, copiarDia, restablecerEstructura } from '../modelo/disenador.ts'
import { DIAS_ORDEN, configPorDefecto, tagsDia, type Dia } from '../modelo/estructura.ts'
import { aplicarModelo, borrarModelo, guardarModelo, leerModelos, type ModeloEstructura } from '../modelo/modelos.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import Icono from './Icono.vue'

const props = defineProps<{ indice: number }>()
const { t } = useI18n()
const store = useProyectoStore()

const total = computed(() => store.proyecto.lecciones.length)
const leccion = computed(() => store.proyecto.lecciones[props.indice])
const aviso = ref<{ clave: string; n?: number } | null>(null)
watch(() => props.indice, () => (aviso.value = null))

const desde = ref(1)
const hasta = ref(1)
watch(total, (n) => {
  hasta.value = n
  desde.value = Math.min(desde.value, n)
}, { immediate: true })
const rangoValido = computed(() => desde.value >= 1 && hasta.value <= total.value && desde.value <= hasta.value)

function aTodas() {
  if (!confirm(t('estructura.confirmarTodas', { n: props.indice + 1 }))) return
  aplicarATodas(store.proyecto.lecciones, props.indice)
  aviso.value = { clave: 'estructura.aplicado', n: props.indice + 1 }
}

function aRango() {
  if (!rangoValido.value) return
  if (!confirm(t('estructura.confirmarRango', { n: props.indice + 1, desde: desde.value, hasta: hasta.value }))) return
  const n = aplicarARango(store.proyecto.lecciones, props.indice, desde.value - 1, hasta.value - 1)
  aviso.value = { clave: 'estructura.aplicadoRango', n }
}

const diaOrigen = ref<Dia>('Domingo')
const diasDestino = ref<Dia[]>([])
watch(diaOrigen, () => (diasDestino.value = []))
function copiarAlDia() {
  if (!diasDestino.value.length || !leccion.value) return
  copiarDia(leccion.value, diaOrigen.value, diasDestino.value)
  aviso.value = { clave: 'estructura.diaCopiado', n: diasDestino.value.length }
  diasDestino.value = []
}

const modelos = ref<ModeloEstructura[]>(leerModelos())
const nombreModelo = ref('')
function guardarComoModelo() {
  const nombre = nombreModelo.value.trim()
  if (!nombre || !leccion.value) return
  if (modelos.value.some((m) => m.nombre === nombre) && !confirm(t('estructura.confirmarReemplazo', { nombre }))) return
  modelos.value = guardarModelo(nombre, leccion.value)
  nombreModelo.value = ''
  aviso.value = { clave: 'estructura.modeloGuardado', n: 0 }
}
function usarModelo(m: ModeloEstructura) {
  if (!rangoValido.value) return
  if (!confirm(t('estructura.confirmarModelo', { nombre: m.nombre, desde: desde.value, hasta: hasta.value }))) return
  const n = aplicarModelo(m, store.proyecto.lecciones, desde.value - 1, hasta.value - 1)
  aviso.value = { clave: 'estructura.aplicadoRango', n }
}
function quitarModelo(m: ModeloEstructura) {
  if (confirm(t('estructura.confirmarBorrarModelo', { nombre: m.nombre }))) modelos.value = borrarModelo(m.nombre)
}

function restablecer() {
  if (!confirm(t('estructura.confirmarRestablecer'))) return
  restablecerEstructura(store.proyecto.lecciones)
  aviso.value = { clave: 'estructura.restablecido' }
}

const etiquetas = computed(() =>
  leccion.value
    ? DIAS_ORDEN.map((d) => ({ dia: d, tags: tagsDia(leccion.value.dia_configs[d] ?? configPorDefecto(d), d) }))
    : [],
)
</script>

<template>
  <details class="tarjeta herramientas">
    <summary><Icono nombre="capas" />{{ t('estructura.herramientas') }}</summary>
    <p class="suave pequeno">{{ t('estructura.herramientasNota') }}</p>
    <div class="secciones">
      <section>
        <h4><Icono nombre="capas" />{{ t('estructura.copiarLeccion', { n: indice + 1 }) }}</h4>
        <div class="fila">
          <label class="numero">{{ t('estructura.desde') }} <input v-model.number="desde" type="number" min="1" :max="total" /></label>
          <label class="numero">{{ t('estructura.hasta') }} <input v-model.number="hasta" type="number" min="1" :max="total" /></label>
          <button type="button" :disabled="!rangoValido || total < 2" @click="aRango">{{ t('estructura.aplicarRango') }}</button>
        </div>
        <button type="button" class="fantasma pequeno" :disabled="total < 2" @click="aTodas">{{ t('estructura.aplicarTodas') }}</button>
      </section>

      <section>
        <h4><Icono nombre="copiar" />{{ t('estructura.copiarDiaDe') }}</h4>
        <select v-model="diaOrigen" :aria-label="t('estructura.copiarDiaDe')">
          <option v-for="d in DIAS_ORDEN" :key="d" :value="d">{{ t(`dias.${d}`) }}</option>
        </select>
        <div class="fila dias-destino">
          <label v-for="d in DIAS_ORDEN.filter((x) => x !== diaOrigen)" :key="d" class="casilla">
            <input v-model="diasDestino" type="checkbox" :value="d" /> {{ t(`dias.${d}`) }}
          </label>
        </div>
        <button type="button" :disabled="!diasDestino.length" @click="copiarAlDia">{{ t('estructura.copiar') }}</button>
        <p class="suave pequeno">{{ t('estructura.copiarDiaNota') }}</p>
      </section>

      <section>
        <h4><Icono nombre="guardar" />{{ t('estructura.modelos') }}</h4>
        <form class="fila" @submit.prevent="guardarComoModelo">
          <input v-model="nombreModelo" type="text" :placeholder="t('estructura.nombreModelo')" class="nombre-modelo" />
          <button type="submit" :disabled="!nombreModelo.trim()">{{ t('estructura.guardarModelo') }}</button>
        </form>
        <ul v-if="modelos.length" class="modelos">
          <li v-for="m in modelos" :key="m.nombre">
            <span>{{ m.nombre }}</span>
            <button type="button" class="fantasma pequeno" :disabled="!rangoValido" @click="usarModelo(m)">
              {{ t('estructura.aplicarModelo', { desde, hasta }) }}
            </button>
            <button type="button" class="fantasma icono peligro" :aria-label="t('estructura.quitar')" :title="t('estructura.quitar')" @click="quitarModelo(m)">
              <Icono nombre="papelera" />
            </button>
          </li>
        </ul>
        <p v-else class="suave pequeno">{{ t('estructura.sinModelos') }}</p>
      </section>
    </div>

    <details class="etiquetas">
      <summary>{{ t('estructura.etiquetasLeccion', { n: indice + 1 }) }}</summary>
      <div class="ejemplo">
        <div v-for="d in etiquetas" :key="d.dia">
          <strong>{{ t(`dias.${d.dia}`) }}</strong>
          <p class="tags-linea">{{ d.tags.length ? d.tags.map((tag) => `<${tag}>`).join('  ') : t('estructura.sinEtiquetas') }}</p>
        </div>
      </div>
      <p class="suave pequeno">{{ t('estructura.nota') }}</p>
    </details>

    <div class="fila">
      <button type="button" class="peligro pequeno" @click="restablecer"><Icono nombre="restablecer" />{{ t('estructura.restablecer') }}</button>
      <span v-if="aviso" class="ok" role="status"><Icono nombre="check" /> {{ t(aviso.clave, { n: aviso.n ?? 0 }) }}</span>
    </div>
  </details>
</template>

<style scoped>
.herramientas summary {
  display: flex;
  gap: 0.45rem;
  align-items: center;
  font-weight: 600;
  cursor: pointer;
}
.herramientas[open] > summary {
  margin-bottom: 0.6rem;
}
.herramientas > .suave {
  margin-bottom: 0.9rem;
}
.secciones {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 1rem 1.5rem;
  margin-bottom: 1rem;
}
.secciones section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
}
h4 {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin: 0;
  font-size: 0.9rem;
}
h4 .icono {
  color: var(--acento);
}
.numero {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
}
input[type='number'] {
  width: 4.5rem;
}
.casilla {
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
  font-size: 0.85rem;
}
.dias-destino {
  gap: 0.3rem;
}
.nombre-modelo {
  flex: 1;
  min-width: 8rem;
}
.modelos {
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}
.modelos li {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  padding: 0.2rem 0;
  border-bottom: 1px solid var(--borde);
}
.modelos li > span {
  flex: 1;
  font-weight: 600;
}
.etiquetas {
  margin-bottom: 0.9rem;
}
.etiquetas summary {
  font-weight: 500;
  font-size: 0.9rem;
}
.ejemplo {
  display: grid;
  gap: 0.6rem;
  margin: 0.6rem 0;
}
.tags-linea {
  font-family: var(--mono);
  font-size: 0.82rem;
  color: var(--acento);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ok {
  display: inline-flex;
  gap: 0.35rem;
  align-items: center;
}
</style>
