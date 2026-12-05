<script setup lang="ts">
// Edición de la estructura de un día desde la pantalla de contenido: secciones fijas, bloques
// (subir, bajar, quitar, insertar) y número de textos bíblicos. El texto sigue a su bloque.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  MAX_PREGUNTAS_DIARIAS, MAX_TEXTOS, acotar, bloquesEditor, contenidoPerdido, editarDia, minimoTextos, operaciones,
  fijasDe, reubicable, tagsDeBloques, tiposPermitidos, type CambioDia, type Fijas,
} from '../modelo/disenador.ts'
import { configPorDefecto, tagsDia, type Dia } from '../modelo/estructura.ts'
import type { Leccion } from '../modelo/tipos.ts'
import Icono from './Icono.vue'
import InsertarBloque from './InsertarBloque.vue'

const props = defineProps<{ leccion: Leccion; dia: Dia; compacto?: boolean }>()
const emit = defineEmits<{ cambiado: [] }>()
const { t } = useI18n()

const cfg = computed(() => props.leccion.dia_configs[props.dia] ?? configPorDefecto(props.dia))
const bloques = computed(() => bloquesEditor(cfg.value, props.dia))
const tags = computed(() => tagsDeBloques(props.dia, bloques.value))
const tipos = computed(() => tiposPermitidos(props.dia))
const movible = computed(() => reubicable(cfg.value, props.dia))

const escrito = (tag: string) =>
  Boolean((props.leccion.campos_plan[tag] ?? '').trim() || (props.leccion.textos_biblicos[tag]?.texto ?? '').trim())
const diaConContenido = computed(() => tagsDia(cfg.value, props.dia).some(escrito))

const casillas = computed<(keyof Omit<Fijas, 'num_preguntas'>)[]>(() =>
  props.dia === 'Sabado'
    ? ['tiene_titulo', 'tiene_versiculo', 'tiene_referencia']
    : props.dia === 'Viernes'
      ? ['tiene_titulo', 'tiene_suplimentar', 'tiene_studiul_zilnic']
      : ['tiene_titulo'],
)

/** Una vez aceptado el aviso de estructura antigua, no se repite mientras se edita el día. */
let desalineadoAceptado = false

function aplicar(cambio: CambioDia) {
  if (!movible.value && diaConContenido.value && !desalineadoAceptado) {
    if (!confirm(t('estructura.confirmarDesalineado'))) return
    desalineadoAceptado = true
  }
  const perdidos = contenidoPerdido(props.leccion, props.dia, cambio)
  if (perdidos.length && !confirm(t('estructura.confirmarPerdida', { n: perdidos.length, tags: perdidos.join(', ') }))) return
  editarDia(props.leccion, props.dia, cambio)
  emit('cambiado')
}

const anadir = (posicion: number, tipo: Parameters<typeof operaciones.anadir>[2]) =>
  aplicar(operaciones.anadir(bloques.value, posicion, tipo))

function numero(e: Event, minimo: number, maximo: number): number {
  const input = e.target as HTMLInputElement
  const n = acotar(input.value, minimo, maximo)
  input.value = String(n)
  return n
}

function cambiarTextos(i: number, e: Event) {
  const n = numero(e, minimoTextos(bloques.value[i].tipo), MAX_TEXTOS)
  if (n === bloques.value[i].num_textos) return
  aplicar(operaciones.textos(bloques.value, i, n))
  // Si se cancela, el campo vuelve al valor guardado
  ;(e.target as HTMLInputElement).value = String(bloques.value[i].num_textos)
}

function cambiarFija(cambio: Partial<Fijas>, e: Event) {
  aplicar(operaciones.fijas(bloques.value, cambio))
  const input = e.target as HTMLInputElement
  const [clave] = Object.keys(cambio) as (keyof Fijas)[]
  if (input.type === 'checkbox') input.checked = Boolean(fijasDe(cfg.value)[clave])
  else input.value = String(cfg.value[clave])
}

/** Primeras palabras de lo escrito en el bloque, para reconocerlo al moverlo. */
function extracto(tag: string): string {
  const texto = (props.leccion.campos_plan[tag] ?? '').replace(/\s+/g, ' ').trim()
  return texto.length > 110 ? `${texto.slice(0, 110)}…` : texto
}
const huecosEscritos = (huecos: string[]) => huecos.filter(escrito).length
</script>

<template>
  <div class="editor-dia" :class="{ compacto }">
    <template v-if="!compacto">
      <div class="fila fijas">
        <span class="suave pequeno">{{ t('estructura.fijas') }}:</span>
        <label v-for="clave in casillas" :key="clave" class="casilla">
          <input type="checkbox" :checked="Boolean(fijasDe(cfg)[clave])" @change="cambiarFija({ [clave]: ($event.target as HTMLInputElement).checked }, $event)" />
          {{ t(`estructura.${clave}`) }}
        </label>
        <label v-if="dia === 'Viernes'" class="numero casilla">
          {{ t('estructura.preguntasDiarias') }}
          <input
            type="number"
            min="0"
            :max="MAX_PREGUNTAS_DIARIAS"
            :value="cfg.num_preguntas"
            @change="cambiarFija({ num_preguntas: numero($event, 0, MAX_PREGUNTAS_DIARIAS) }, $event)"
          />
        </label>
      </div>
      <p v-if="!movible && diaConContenido" class="alerta aviso pequeno"><Icono nombre="alerta" />{{ t('estructura.noReubicable') }}</p>

      <template v-for="(b, i) in bloques" :key="i">
        <InsertarBloque :tipos="tipos" @anadir="anadir(i, $event)" />
        <div class="bloque" :class="b.tipo">
          <span class="orden">{{ i + 1 }}</span>
          <div class="cuerpo">
            <div class="cabecera">
              <strong>{{ t(`estructura.tipo.${b.tipo}`) }}</strong>
              <code class="pequeno">{{ tags[i].propio }}</code>
            </div>
            <p class="extracto" :class="{ suave: !extracto(tags[i].propio) }">{{ extracto(tags[i].propio) || t('estructura.bloqueVacio') }}</p>
          </div>
          <label v-if="b.tipo !== 'texto'" class="numero" :title="t('estructura.textosTras')">
            <Icono nombre="biblia" />
            <input
              type="number"
              :min="minimoTextos(b.tipo)"
              :max="MAX_TEXTOS"
              :value="b.num_textos"
              :aria-label="t('estructura.textosTras')"
              @change="cambiarTextos(i, $event)"
            />
            <span v-if="huecosEscritos(tags[i].huecos)" class="suave pequeno">
              {{ t('estructura.huecosEscritos', { n: huecosEscritos(tags[i].huecos) }) }}
            </span>
          </label>
          <span class="acciones">
            <button type="button" class="fantasma icono" :disabled="i === 0" :title="t('estructura.subir')" :aria-label="t('estructura.subir')" @click="aplicar(operaciones.mover(bloques, i, -1))">
              <Icono nombre="arriba" />
            </button>
            <button type="button" class="fantasma icono" :disabled="i === bloques.length - 1" :title="t('estructura.bajar')" :aria-label="t('estructura.bajar')" @click="aplicar(operaciones.mover(bloques, i, 1))">
              <Icono nombre="abajo" />
            </button>
            <button type="button" class="fantasma icono peligro" :title="t('estructura.quitar')" :aria-label="t('estructura.quitar')" @click="aplicar(operaciones.quitar(bloques, i))">
              <Icono nombre="papelera" />
            </button>
          </span>
        </div>
      </template>
    </template>
    <p v-if="compacto" class="suave pequeno">{{ t('estructura.sinBloques') }}</p>
    <InsertarBloque final :tipos="tipos" @anadir="anadir(bloques.length, $event)" />
  </div>
</template>

<style scoped>
.editor-dia {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.fijas {
  gap: 0.4rem;
  margin-bottom: 0.3rem;
}
.casilla {
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
  font-size: 0.85rem;
}
.numero {
  display: inline-flex;
  gap: 0.4rem;
  align-items: center;
}
input[type='number'] {
  width: 4rem;
}
.bloque {
  --color: var(--acento);
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.8rem;
  align-items: center;
  padding: 0.45rem 0.6rem 0.45rem 0.75rem;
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
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  background: var(--color);
  color: #fff;
  font-size: 0.78rem;
  font-weight: 700;
}
.cuerpo {
  flex: 1;
  min-width: 12rem;
}
.cabecera {
  display: flex;
  gap: 0.6rem;
  align-items: baseline;
}
.cabecera code {
  color: var(--texto-suave);
}
.extracto {
  margin: 0.15rem 0 0;
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.acciones {
  display: inline-flex;
  gap: 0.1rem;
  margin-left: auto;
}
.aviso {
  margin: 0;
}
</style>
