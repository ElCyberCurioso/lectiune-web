<script setup lang="ts">
// Vista previa de una lección tal como quedará en el documento (sin formato de Word)
import { computed, onMounted, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { contenidoLeccion } from '../modelo/contenido.ts'
import type { Leccion } from '../modelo/tipos.ts'
import Icono from './Icono.vue'
import TextoFormato from './TextoFormato.vue'

const props = defineProps<{ leccion: Leccion; numero: number; rango: string }>()
const emit = defineEmits<{ cerrar: [] }>()
const { t } = useI18n()
const dialogo = useTemplateRef<HTMLDialogElement>('dialogo')

const campo = (tag: string) => (props.leccion.campos_plan[tag] ?? '').trim()
const dias = computed(() => contenidoLeccion(props.leccion))
const versiculo = computed(() => campo('versiculoLeccion'))
const referencia = computed(() => campo('referencia'))
const titulo = computed(() => props.leccion.titulo_estudio.trim() || campo('tituloEstudio'))

/** Las preguntas del viernes van numeradas desde 1 en cada lección. */
const numeroViernes = (tag: string) => Number(tag.slice('preguntaDiaria'.length)) || 0

function cita(tag: string): string {
  const b = props.leccion.textos_biblicos[tag]
  return b?.libro ? `${b.libro} ${b.capitulo}:${b.rango}` : ''
}

onMounted(() => dialogo.value?.showModal())
</script>

<template>
  <dialog ref="dialogo" class="vista-previa" @close="emit('cerrar')" @click.self="dialogo?.close()">
    <header class="fila cabecera">
      <span class="suave pequeno">{{ t('contenido.leccion', { n: numero }) }} · {{ rango }}</span>
      <button type="button" class="fantasma icono" :aria-label="t('comun.cerrar')" @click="dialogo?.close()"><Icono nombre="cerrar" /></button>
    </header>
    <article lang="ro">
      <h1 :class="{ falta: !titulo }">{{ titulo || t('vista.sinTitulo') }}</h1>
      <blockquote v-if="versiculo || referencia" class="versiculo">
        {{ versiculo }}
        <cite v-if="referencia">{{ referencia }}</cite>
      </blockquote>
      <section v-for="d in dias" :key="d.dia">
        <h2>
          {{ t(`dias.${d.dia}`) }}
          <span v-if="campo(`titulo${d.dia}`)"> · {{ campo(`titulo${d.dia}`) }}</span>
        </h2>
        <template v-for="(e, i) in d.elementos" :key="i">
          <template v-if="e.tipo === 'biblico'">
            <blockquote v-for="tag in e.tags" :key="tag" class="biblico" :class="{ falta: !leccion.textos_biblicos[tag]?.texto }">
              <strong v-if="cita(tag)">{{ cita(tag) }}</strong>
              <span class="texto">{{ leccion.textos_biblicos[tag]?.texto || t('vista.vacio', { tag }) }}</span>
            </blockquote>
          </template>
          <p v-else-if="e.tipo === 'pregunta'" class="pregunta" :class="{ falta: !campo(e.tag) }">
            <b>{{ e.numero ?? numeroViernes(e.tag) }}.</b>
            <TextoFormato v-if="campo(e.tag)" :texto="campo(e.tag)" />
            <template v-else>{{ t('vista.vacio', { tag: e.tag }) }}</template>
          </p>
          <p v-else class="texto" :class="[e.tipo, { falta: !campo(e.tag) }]">
            <TextoFormato v-if="campo(e.tag)" :texto="campo(e.tag)" />
            <template v-else>{{ t('vista.vacio', { tag: e.tag }) }}</template>
          </p>
        </template>
      </section>
    </article>
  </dialog>
</template>

<style scoped>
.vista-previa {
  width: min(46rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  padding: 1rem 1.6rem 1.6rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio);
  background: var(--superficie);
  color: var(--texto);
  box-shadow: var(--sombra-2);
}
.vista-previa::backdrop {
  background: rgb(10 14 22 / 0.45);
}
.cabecera {
  position: sticky;
  top: -1rem;
  justify-content: space-between;
  margin: -1rem -1.6rem 0.5rem;
  padding: 0.6rem 1.6rem;
  background: var(--superficie);
  border-bottom: 1px solid var(--borde);
}
article {
  font-family: Georgia, 'Times New Roman', serif;
  line-height: 1.55;
}
h1 {
  margin: 0.5rem 0 0.75rem;
  font-size: 1.6rem;
  text-align: center;
}
h2 {
  margin: 1.4rem 0 0.5rem;
  padding-bottom: 0.2rem;
  border-bottom: 1px solid var(--borde);
  font-size: 1.1rem;
}
p {
  margin: 0.4rem 0;
  white-space: pre-wrap;
  tab-size: 4;
}
.pregunta {
  padding-left: 0.6rem;
  border-left: 3px solid #3b6fd6;
}
.conclusion {
  font-style: italic;
}
blockquote {
  margin: 0.5rem 0;
  padding: 0.4rem 0.8rem;
  border-left: 3px solid var(--acento);
  background: var(--superficie-2);
}
.versiculo {
  text-align: center;
  font-style: italic;
  border: none;
}
/* La referencia, en su propia línea y a la derecha (como en el documento) */
.versiculo cite {
  display: block;
  font-style: normal;
  font-weight: 600;
  text-align: right;
}
.biblico {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  font-size: 0.92rem;
}
.biblico .texto {
  white-space: pre-line;
}
.falta,
.falta .texto {
  color: var(--aviso);
  font-family: system-ui, sans-serif;
  font-size: 0.85rem;
  font-style: italic;
}
</style>
