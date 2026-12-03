<script setup lang="ts">
// Pestaña 3: estructura de cada día de cada lección. Los cambios se aplican al momento y solo
// se reescribe el día que se toca.
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import {
  MAX_PREGUNTAS_DIARIAS, MAX_TEXTOS, acotar, aplicarARango, aplicarATodas, bloquesEditor, configDesdeEditor, copiarDia,
  minimoTextos, restablecerEstructura, tiposPermitidos, type Fijas,
} from '../modelo/disenador.ts'
import { DIAS_ORDEN, configPorDefecto, tagsDia, type Bloque, type Dia, type TipoBloque } from '../modelo/estructura.ts'
import { rangoLeccion } from '../modelo/fechas.ts'
import { aplicarModelo, borrarModelo, guardarModelo, leerModelos, type ModeloEstructura } from '../modelo/modelos.ts'
import { useNavegacionStore } from '../stores/navegacion.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import Icono from './Icono.vue'
import SelectorLeccion from './SelectorLeccion.vue'

const { t } = useI18n()
const store = useProyectoStore()

const { leccion: indice } = storeToRefs(useNavegacionStore())
const dia = ref<Dia>('Sabado')
const aviso = ref<{ clave: string; n?: number } | null>(null)

const total = computed(() => store.proyecto.lecciones.length)
const leccion = computed(() => store.proyecto.lecciones[indice.value])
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

// ---- Copiar a un rango, copiar el día, modelos ----
const desde = ref(1)
const hasta = ref(1)
watch(total, (n) => {
  hasta.value = n
  desde.value = Math.min(desde.value, n)
}, { immediate: true })
const rangoValido = computed(() => desde.value >= 1 && hasta.value <= total.value && desde.value <= hasta.value)

function aRango() {
  if (!rangoValido.value) return
  if (!confirm(t('estructura.confirmarRango', { n: indice.value + 1, desde: desde.value, hasta: hasta.value }))) return
  const n = aplicarARango(store.proyecto.lecciones, indice.value, desde.value - 1, hasta.value - 1)
  aviso.value = { clave: 'estructura.aplicadoRango', n }
}

const diasDestino = ref<Dia[]>([])
watch(dia, () => (diasDestino.value = []))
function copiarAlDia() {
  if (!diasDestino.value.length) return
  copiarDia(leccion.value, dia.value, diasDestino.value)
  aviso.value = { clave: 'estructura.diaCopiado', n: diasDestino.value.length }
  diasDestino.value = []
}

const modelos = ref<ModeloEstructura[]>(leerModelos())
const nombreModelo = ref('')
function guardarComoModelo() {
  const nombre = nombreModelo.value.trim()
  if (!nombre) return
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

    <fieldset class="reutilizar">
      <legend>{{ t('estructura.reutilizar') }}</legend>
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
          <h4><Icono nombre="copiar" />{{ t('estructura.copiarDia', { dia: t(`dias.${dia}`) }) }}</h4>
          <div class="fila dias-destino">
            <label v-for="d in DIAS_ORDEN.filter((x) => x !== dia)" :key="d" class="casilla">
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
              <button type="button" class="fantasma pequeno" :disabled="!rangoValido" :title="t('estructura.aplicarModelo', { desde, hasta })" @click="usarModelo(m)">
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
    </fieldset>

    <div class="fila">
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
.secciones {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 1rem 1.5rem;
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
.dias-destino {
  gap: 0.3rem;
}
.dias-destino .casilla {
  padding: 0.2rem 0.5rem;
  font-size: 0.85rem;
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
.ok {
  display: inline-flex;
  gap: 0.35rem;
  align-items: center;
}
</style>
