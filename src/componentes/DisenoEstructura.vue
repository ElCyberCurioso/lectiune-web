<script setup lang="ts">
// Pestaña 3: estructura de cada día de cada lección. Los cambios se aplican al momento y solo
// se reescribe el día que se toca.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  MAX_PREGUNTAS_DIARIAS, MAX_TEXTOS, acotar, aplicarATodas, bloquesEditor, configDesdeEditor,
  minimoTextos, restablecerEstructura, tiposPermitidos, type Fijas,
} from '../modelo/disenador.ts'
import { DIAS_ORDEN, configPorDefecto, tagsDia, type Bloque, type Dia, type TipoBloque } from '../modelo/estructura.ts'
import { rangoLeccion } from '../modelo/fechas.ts'
import { useProyectoStore } from '../stores/proyecto.ts'

const { t } = useI18n()
const store = useProyectoStore()

const indice = ref(0)
const dia = ref<Dia>('Sabado')
const aviso = ref<{ clave: string; n?: number } | null>(null)

const total = computed(() => store.proyecto.lecciones.length)
const leccion = computed(() => store.proyecto.lecciones[indice.value])
watch(total, (n) => (indice.value = Math.max(0, Math.min(indice.value, n - 1))))
watch([indice, dia, () => store.proyecto], () => (aviso.value = null))

const cfg = computed(() => leccion.value?.dia_configs[dia.value] ?? configPorDefecto(dia.value))
const bloques = computed(() => bloquesEditor(cfg.value, dia.value))
const tags = computed(() => tagsDia(cfg.value, dia.value))
const ejemplo = computed(() => {
  const primera = store.proyecto.lecciones[0]
  return primera
    ? DIAS_ORDEN.map((d) => ({ dia: d, tags: tagsDia(primera.dia_configs[d] ?? configPorDefecto(d), d) }))
    : []
})

const casillas = computed<(keyof Omit<Fijas, 'num_preguntas'>)[]>(() =>
  dia.value === 'Sabado' ? ['tiene_titulo', 'tiene_versiculo', 'tiene_referencia'] : ['tiene_titulo'],
)

function guardar(cambios: Partial<Fijas>, lista: Bloque[] = bloques.value) {
  aviso.value = null
  const c = cfg.value
  const fijas: Fijas = {
    tiene_titulo: Boolean(c.tiene_titulo),
    tiene_versiculo: Boolean(c.tiene_versiculo),
    tiene_referencia: Boolean(c.tiene_referencia),
    num_preguntas: Number(c.num_preguntas) || 0,
    ...cambios,
  }
  leccion.value.dia_configs[dia.value] = configDesdeEditor(dia.value, fijas, lista)
}

const anadir = (tipo: TipoBloque) => guardar({}, [...bloques.value, { tipo, num_textos: minimoTextos(tipo) }])
const quitar = (i: number) => guardar({}, bloques.value.filter((_, j) => j !== i))

function mover(i: number, paso: -1 | 1) {
  const lista = [...bloques.value]
  ;[lista[i], lista[i + paso]] = [lista[i + paso], lista[i]]
  guardar({}, lista)
}

function numero(e: Event, minimo: number, maximo: number): number {
  const input = e.target as HTMLInputElement
  const n = acotar(input.value, minimo, maximo)
  input.value = String(n)
  return n
}

function cambiarTextos(i: number, e: Event) {
  const n = numero(e, minimoTextos(bloques.value[i].tipo), MAX_TEXTOS)
  guardar({}, bloques.value.map((b, j) => (j === i ? { ...b, num_textos: n } : b)))
}

function aTodas() {
  if (!confirm(t('estructura.confirmarTodas', { n: indice.value + 1 }))) return
  aplicarATodas(store.proyecto.lecciones, indice.value)
  aviso.value = { clave: 'estructura.aplicado', n: indice.value + 1 }
}

function restablecer() {
  if (!confirm(t('estructura.confirmarRestablecer'))) return
  restablecerEstructura(store.proyecto.lecciones)
  aviso.value = { clave: 'estructura.restablecido' }
}
</script>

<template>
  <p v-if="!leccion">{{ t('estructura.sinLecciones') }}</p>
  <section v-else class="diseno">
    <div class="fila">
      <button type="button" :disabled="indice === 0" :aria-label="t('editor.anterior')" @click="indice--">◀</button>
      <strong>{{ t('estructura.leccion', { n: indice + 1, total }) }}</strong>
      <button type="button" :disabled="indice >= total - 1" :aria-label="t('editor.siguiente')" @click="indice++">▶</button>
      <span class="suave">{{ rangoLeccion(store.proyecto.fecha_inicio, indice) }}</span>
    </div>

    <div class="fila" role="tablist">
      <button
        v-for="d in DIAS_ORDEN"
        :key="d"
        type="button"
        role="tab"
        :aria-selected="d === dia"
        :class="{ activo: d === dia }"
        @click="dia = d"
      >
        {{ t(`dias.${d}`) }}
      </button>
    </div>

    <fieldset class="fila">
      <legend>{{ t('estructura.fijas') }}</legend>
      <label v-for="clave in casillas" :key="`${dia}-${clave}`">
        <input
          type="checkbox"
          :checked="Boolean(cfg[clave])"
          @change="guardar({ [clave]: ($event.target as HTMLInputElement).checked })"
        />
        {{ t(`estructura.${clave}`) }}
      </label>
      <label v-if="dia === 'Viernes'">
        {{ t('estructura.preguntasDiarias') }}
        <input
          type="number"
          min="0"
          :max="MAX_PREGUNTAS_DIARIAS"
          :value="cfg.num_preguntas"
          @change="guardar({ num_preguntas: numero($event, 0, MAX_PREGUNTAS_DIARIAS) })"
        />
      </label>
    </fieldset>

    <fieldset>
      <legend>{{ t('estructura.bloques') }}</legend>
      <p v-if="!bloques.length" class="suave">{{ t('estructura.sinBloques') }}</p>
      <div v-for="(b, i) in bloques" :key="`${indice}-${dia}-${i}`" class="fila bloque">
        <span class="etiqueta" :class="b.tipo">{{ t(`estructura.tipo.${b.tipo}`) }}</span>
        <label v-if="b.tipo !== 'texto'">
          {{ t('estructura.textosTras') }}
          <input
            type="number"
            :min="minimoTextos(b.tipo)"
            :max="MAX_TEXTOS"
            :value="b.num_textos"
            @change="cambiarTextos(i, $event)"
          />
        </label>
        <span v-else class="suave">{{ t('estructura.independiente') }}</span>
        <button type="button" :disabled="i === 0" :aria-label="t('estructura.subir')" @click="mover(i, -1)">↑</button>
        <button type="button" :disabled="i === bloques.length - 1" :aria-label="t('estructura.bajar')" @click="mover(i, 1)">
          ↓
        </button>
        <button type="button" :aria-label="t('estructura.quitar')" @click="quitar(i)">×</button>
      </div>
      <div class="fila">
        <button v-for="tipo in tiposPermitidos(dia)" :key="tipo" type="button" @click="anadir(tipo)">
          + {{ t(`estructura.tipo.${tipo}`) }}
        </button>
      </div>
    </fieldset>

    <div>
      <span class="suave">{{ t('estructura.etiquetas') }}</span>
      <p class="tags">{{ tags.length ? tags.map((tag) => `<${tag}>`).join('  ') : t('estructura.sinEtiquetas') }}</p>
    </div>

    <div class="fila">
      <button type="button" :disabled="total < 2" @click="aTodas">{{ t('estructura.aplicarTodas') }}</button>
      <button type="button" @click="restablecer">{{ t('estructura.restablecer') }}</button>
      <span v-if="aviso" class="ok" role="status">{{ t(aviso.clave, { n: aviso.n ?? 0 }) }}</span>
    </div>

    <details>
      <summary>{{ t('estructura.ejemplo') }}</summary>
      <div v-for="d in ejemplo" :key="d.dia">
        <strong>{{ t(`dias.${d.dia}`) }}</strong>
        <p class="tags">{{ d.tags.length ? d.tags.map((tag) => `<${tag}>`).join('  ') : t('estructura.sinEtiquetas') }}</p>
      </div>
      <p class="suave">{{ t('estructura.nota') }}</p>
    </details>
  </section>
</template>

<style scoped>
.diseno {
  max-width: 62rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.fila {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  align-items: center;
}
fieldset {
  border: 1px solid var(--borde);
  border-radius: 6px;
  background: var(--superficie);
}
legend {
  font-weight: 600;
}
.bloque {
  margin-bottom: 0.4rem;
}
.etiqueta {
  min-width: 8rem;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  color: #fff;
  font-size: 0.85em;
  font-weight: 600;
  text-align: center;
}
.etiqueta.pregunta {
  background: #2f6fa8;
}
.etiqueta.conclusion {
  background: #4d7c2f;
}
.etiqueta.texto {
  background: #b35a1f;
}
input[type='number'] {
  width: 5rem;
}
button.activo {
  border-color: var(--acento);
  color: var(--acento);
  font-weight: 600;
}
.tags {
  margin: 0.25rem 0 0.5rem;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 0.85em;
  color: var(--acento);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.suave {
  color: var(--texto-suave);
}
.ok {
  color: var(--ok);
}
</style>
