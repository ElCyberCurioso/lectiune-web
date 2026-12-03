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
import Icono from './Icono.vue'
import SelectorLeccion from './SelectorLeccion.vue'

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
  <div v-if="!leccion" class="alerta"><Icono nombre="info" />{{ t('estructura.sinLecciones') }}</div>
  <section v-else class="diseno">
    <div class="tarjeta">
      <div class="cabecera-leccion">
        <h3 class="tarjeta-titulo">
          <Icono nombre="capas" />{{ t('estructura.leccion', { n: indice + 1, total }) }}
        </h3>
        <span class="suave">{{ rangoLeccion(store.proyecto.fecha_inicio, indice) }}</span>
      </div>
      <SelectorLeccion v-model="indice" :total="total" :rango="(i) => rangoLeccion(store.proyecto.fecha_inicio, i)" />
    </div>

    <div class="segmentos dias" role="tablist">
      <button
        v-for="d in DIAS_ORDEN"
        :key="d"
        type="button"
        role="tab"
        :aria-selected="d === dia"
        @click="dia = d"
      >
        {{ t(`dias.${d}`) }}
      </button>
    </div>

    <div class="rejilla">
      <div class="pila">
        <fieldset>
          <legend>{{ t('estructura.fijas') }}</legend>
          <div class="fila">
            <label v-for="clave in casillas" :key="`${dia}-${clave}`" class="casilla">
              <input
                type="checkbox"
                :checked="Boolean(cfg[clave])"
                @change="guardar({ [clave]: ($event.target as HTMLInputElement).checked })"
              />
              {{ t(`estructura.${clave}`) }}
            </label>
            <label v-if="dia === 'Viernes'" class="numero">
              {{ t('estructura.preguntasDiarias') }}
              <input
                type="number"
                min="0"
                :max="MAX_PREGUNTAS_DIARIAS"
                :value="cfg.num_preguntas"
                @change="guardar({ num_preguntas: numero($event, 0, MAX_PREGUNTAS_DIARIAS) })"
              />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>{{ t('estructura.bloques') }}</legend>
          <div class="pila bloques">
            <p v-if="!bloques.length" class="vacio suave">{{ t('estructura.sinBloques') }}</p>
            <div v-for="(b, i) in bloques" :key="`${indice}-${dia}-${i}`" class="bloque" :class="b.tipo">
              <span class="orden">{{ i + 1 }}</span>
              <span class="etiqueta">{{ t(`estructura.tipo.${b.tipo}`) }}</span>
              <label v-if="b.tipo !== 'texto'" class="numero">
                {{ t('estructura.textosTras') }}
                <input
                  type="number"
                  :min="minimoTextos(b.tipo)"
                  :max="MAX_TEXTOS"
                  :value="b.num_textos"
                  @change="cambiarTextos(i, $event)"
                />
              </label>
              <span v-else class="suave pequeno">{{ t('estructura.independiente') }}</span>
              <span class="acciones">
                <button type="button" class="fantasma icono" :disabled="i === 0" :title="t('estructura.subir')" :aria-label="t('estructura.subir')" @click="mover(i, -1)">
                  <Icono nombre="arriba" />
                </button>
                <button type="button" class="fantasma icono" :disabled="i === bloques.length - 1" :title="t('estructura.bajar')" :aria-label="t('estructura.bajar')" @click="mover(i, 1)">
                  <Icono nombre="abajo" />
                </button>
                <button type="button" class="fantasma icono peligro" :title="t('estructura.quitar')" :aria-label="t('estructura.quitar')" @click="quitar(i)">
                  <Icono nombre="papelera" />
                </button>
              </span>
            </div>
            <div class="fila">
              <button v-for="tipo in tiposPermitidos(dia)" :key="tipo" type="button" class="anadir" @click="anadir(tipo)">
                <Icono nombre="mas" />{{ t(`estructura.tipo.${tipo}`) }}
              </button>
            </div>
          </div>
        </fieldset>
      </div>

      <aside class="tarjeta etiquetas">
        <h3 class="tarjeta-titulo">{{ t('estructura.etiquetas') }}</h3>
        <ol v-if="tags.length" class="tags">
          <li v-for="tag in tags" :key="tag"><code>&lt;{{ tag }}&gt;</code></li>
        </ol>
        <p v-else class="suave">{{ t('estructura.sinEtiquetas') }}</p>
      </aside>
    </div>

    <div class="fila">
      <button type="button" :disabled="total < 2" @click="aTodas"><Icono nombre="capas" />{{ t('estructura.aplicarTodas') }}</button>
      <button type="button" class="peligro" @click="restablecer"><Icono nombre="restablecer" />{{ t('estructura.restablecer') }}</button>
      <span v-if="aviso" class="ok" role="status"><Icono nombre="check" /> {{ t(aviso.clave, { n: aviso.n ?? 0 }) }}</span>
    </div>

    <details class="tarjeta">
      <summary>{{ t('estructura.ejemplo') }}</summary>
      <div class="ejemplo">
        <div v-for="d in ejemplo" :key="d.dia">
          <strong>{{ t(`dias.${d.dia}`) }}</strong>
          <p class="tags-linea">{{ d.tags.length ? d.tags.map((tag) => `<${tag}>`).join('  ') : t('estructura.sinEtiquetas') }}</p>
        </div>
      </div>
      <p class="suave pequeno">{{ t('estructura.nota') }}</p>
    </details>
  </section>
</template>

<style scoped>
.diseno {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.cabecera-leccion {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  align-items: baseline;
  justify-content: space-between;
}
.dias {
  align-self: flex-start;
}
.rejilla {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 17rem;
  gap: 1rem;
  align-items: start;
}
@media (max-width: 1000px) {
  .rejilla {
    grid-template-columns: minmax(0, 1fr);
  }
}
.casilla {
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
}
.numero {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
}
input[type='number'] {
  width: 4.5rem;
}
.bloques {
  gap: 0.5rem;
}
.vacio {
  padding: 1rem;
  border: 1px dashed var(--borde-fuerte);
  border-radius: var(--radio-sm);
  text-align: center;
}
.bloque {
  --color: var(--acento);
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.8rem;
  align-items: center;
  padding: 0.5rem 0.6rem 0.5rem 0.75rem;
  border: 1px solid var(--borde);
  border-left: 4px solid var(--color);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
}
.bloque.pregunta {
  --color: #3b6fd6;
}
.bloque.conclusion {
  --color: #3f8a3a;
}
.bloque.texto {
  --color: #c46a1c;
}
.orden {
  display: inline-grid;
  place-items: center;
  width: 1.6rem;
  height: 1.6rem;
  border-radius: 50%;
  background: var(--color);
  color: #fff;
  font-size: 0.8rem;
  font-weight: 700;
}
.etiqueta {
  min-width: 7.5rem;
  font-weight: 600;
}
.acciones {
  display: inline-flex;
  gap: 0.1rem;
  margin-left: auto;
}
.anadir {
  border-style: dashed;
}
.etiquetas {
  position: sticky;
  top: 1rem;
}
.tags {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding-left: 1.4rem;
  color: var(--texto-suave);
  font-size: 0.85rem;
}
.tags code {
  color: var(--acento);
}
.ejemplo {
  display: grid;
  gap: 0.6rem;
  margin: 0.9rem 0 0.6rem;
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
