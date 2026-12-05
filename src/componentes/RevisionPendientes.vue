<script setup lang="ts">
// Lista de lo que falta por rellenar, con un enlace a cada campo
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { pendientesProyecto, resumen, type Pendiente, type TipoPendiente } from '../modelo/revision.ts'
import { useNavegacionStore } from '../stores/navegacion.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import Icono from './Icono.vue'

const { t } = useI18n()
const store = useProyectoStore()
const nav = useNavegacionStore()

const lista = computed(() => pendientesProyecto(store.proyecto.lecciones))
const total = computed(() => lista.value.reduce((n, l) => n + l.pendientes.length, 0))
const abierta = ref<number | null>(null)
/** Lista desplegada; al principio, solo si no es muy larga */
const desplegada = ref(total.value > 0 && total.value <= 40)
const raiz = useTemplateRef<HTMLDetailsElement>('raiz')

/** Despliega la lista (y la primera lección con pendientes) y la trae a la vista. */
async function mostrar() {
  desplegada.value = true
  if (abierta.value === null) abierta.value = lista.value[0]?.leccion ?? null
  await nextTick()
  raiz.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
defineExpose({ mostrar, total })

const TIPOS: TipoPendiente[] = ['tituloEstudio', 'titulo', 'versiculo', 'texto', 'pregunta', 'conclusion', 'biblico', 'suplimentar', 'studiulZilnic']
const nombreTipo = (tipo: TipoPendiente) => t(`revision.tipo.${tipo}`)

function lineaResumen(p: Pendiente[]): string {
  const r = resumen(p)
  return TIPOS.filter((tipo) => r[tipo]).map((tipo) => `${r[tipo]} × ${nombreTipo(tipo)}`).join(' · ')
}

function ir(leccion: number, p: Pendiente) {
  if (p.donde === 'editor') nav.irAEditor(leccion)
  else nav.irACampo(leccion, p.tag)
}
</script>

<template>
  <details ref="raiz" class="tarjeta revision" :open="desplegada" @toggle="desplegada = ($event.target as HTMLDetailsElement).open">
    <summary>
      <Icono :nombre="total ? 'alerta' : 'check'" :class="total ? 'aviso-icono' : 'ok'" />
      <span v-if="total">{{ t('revision.total', { n: total, l: lista.length }) }}</span>
      <span v-else>{{ t('revision.ninguno') }}</span>
    </summary>
    <ul v-if="total" class="lecciones">
      <li v-for="l in lista" :key="l.leccion">
        <button type="button" class="fantasma cabecera" :aria-expanded="abierta === l.leccion" @click="abierta = abierta === l.leccion ? null : l.leccion">
          <Icono :nombre="abierta === l.leccion ? 'abajo' : 'adelante'" />
          <strong>{{ t('contenido.leccion', { n: l.leccion + 1 }) }}</strong>
          <span class="suave pequeno">{{ lineaResumen(l.pendientes) }}</span>
        </button>
        <div v-if="abierta === l.leccion" class="campos">
          <button v-for="p in l.pendientes" :key="p.tag" type="button" class="pequeno" @click="ir(l.leccion, p)">
            <template v-if="p.dia">{{ t(`dias.${p.dia}`) }} · </template>{{ nombreTipo(p.tipo) }}
            <code>{{ p.tag }}</code>
            <Icono nombre="adelante" />
          </button>
        </div>
      </li>
    </ul>
  </details>
</template>

<style scoped>
summary {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
.aviso-icono {
  color: var(--aviso);
}
.lecciones {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0.75rem 0 0;
  padding: 0;
  list-style: none;
}
.cabecera {
  width: 100%;
  justify-content: flex-start;
  flex-wrap: wrap;
  text-align: left;
}
.campos {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.3rem 0 0.6rem 2rem;
}
.campos code {
  font-size: 0.75rem;
}
</style>
