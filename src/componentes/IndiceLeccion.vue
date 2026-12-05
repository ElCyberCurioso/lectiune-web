<script setup lang="ts">
// Índice lateral del paso 3: los días de la lección y sus partes; un clic lleva a cada una.
// Marca la parte que se está viendo y las que ya tienen texto.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DiaContenido, Elemento } from '../modelo/contenido.ts'
import type { Dia } from '../modelo/estructura.ts'
import type { Leccion } from '../modelo/tipos.ts'
import type { CampoViernes } from '../modelo/viernes.ts'

const props = defineProps<{ leccion: Leccion; dias: DiaContenido[]; camposViernes: readonly CampoViernes[] }>()

const { t } = useI18n()

interface Entrada {
  /** Selector del elemento al que se salta */
  destino: string
  texto: string
  hecho: boolean
}

const conTexto = (v: string | undefined) => Boolean(v?.trim())

function entradas(dia: Dia, elementos: Elemento[]): Entrada[] {
  const l = props.leccion
  const lista: Entrada[] = elementos.map((e, i) => {
    if (e.tipo === 'biblico') {
      const n = e.tags.filter((tag) => conTexto(l.textos_biblicos[tag]?.texto)).length
      return { destino: `[data-grupo="${dia}-${i}"]`, texto: t('contenido.biblicos', { n: e.tags.length }), hecho: n === e.tags.length }
    }
    let texto: string
    if (e.tipo === 'pregunta') {
      texto = e.numero === null
        ? t('contenido.diaria', { n: e.tag.slice('preguntaDiaria'.length) })
        : t('contenido.pregunta', { n: e.numero })
    } else if (e.tipo === 'conclusion') texto = t('estructura.tipo.conclusion')
    else texto = t('contenido.texto', { n: e.tag.slice(`texto${dia}`.length) })
    return { destino: `[data-tag="${CSS.escape(e.tag)}"]`, texto, hecho: conTexto(l.campos_plan[e.tag]) }
  })
  if (dia === 'Viernes') {
    for (const c of props.camposViernes) {
      lista.push({ destino: `[data-tag="${c.campo}"]`, texto: t(`contenido.viernes.${c.campo}`), hecho: conTexto(l.campos_plan[c.campo]) })
    }
  }
  return lista
}

const destinoDia = (dia: Dia) => `[data-dia="${dia}"]`

/** Salta a una parte; si no está montada (día en edición), a su día. */
function ir(destino: string, dia: Dia) {
  const el = document.querySelector<HTMLElement>(destino) ?? document.querySelector<HTMLElement>(destinoDia(dia))
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  actual.value = destino
  if (destino !== destinoDia(dia)) {
    el.querySelector<HTMLElement>('textarea, input:not([type=checkbox])')?.focus({ preventScroll: true })
    el.classList.remove('resaltado')
    void el.offsetWidth
    el.classList.add('resaltado')
    setTimeout(() => el.classList.remove('resaltado'), 1600)
  }
}

// Parte a la vista: la última cuyo comienzo ya ha pasado bajo el panel de lecciones
const actual = ref<string | null>(null)
let pendiente = 0
function medir() {
  pendiente = 0
  const tope = (document.querySelector<HTMLElement>('.navegacion')?.getBoundingClientRect().bottom ?? 0) + 24
  let elegido: string | null = null
  for (const d of props.dias) {
    for (const destino of [destinoDia(d.dia), ...entradas(d.dia, d.elementos).map((e) => e.destino)]) {
      const el = document.querySelector<HTMLElement>(destino)
      if (el && el.getBoundingClientRect().top <= tope) elegido = destino
    }
  }
  actual.value = elegido ?? destinoDia(props.dias[0]?.dia ?? 'Sabado')
}
function alDesplazar() {
  if (!pendiente) pendiente = requestAnimationFrame(medir)
}
onMounted(() => {
  document.addEventListener('scroll', alDesplazar, { capture: true, passive: true })
  medir()
})
onBeforeUnmount(() => {
  document.removeEventListener('scroll', alDesplazar, { capture: true })
  if (pendiente) cancelAnimationFrame(pendiente)
})
</script>

<template>
  <nav class="indice-leccion" :aria-label="t('contenido.indice')">
    <p class="cabecera">{{ t('contenido.indice') }}</p>
    <ol>
      <li v-for="d in dias" :key="d.dia">
        <button
          type="button"
          class="dia"
          :class="{ actual: actual === destinoDia(d.dia) }"
          :aria-current="actual === destinoDia(d.dia) ? 'location' : undefined"
          @click="ir(destinoDia(d.dia), d.dia)"
        >
          {{ t(`dias.${d.dia}`) }}
        </button>
        <ol v-if="d.elementos.length">
          <li v-for="e in entradas(d.dia, d.elementos)" :key="e.destino">
            <button
              type="button"
              :class="{ actual: actual === e.destino, hecho: e.hecho }"
              :aria-current="actual === e.destino ? 'location' : undefined"
              @click="ir(e.destino, d.dia)"
            >
              <span class="punto" aria-hidden="true"></span>{{ e.texto }}
            </button>
          </li>
        </ol>
        <p v-else class="vacio">{{ t('contenido.indiceVacio') }}</p>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.indice-leccion {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.75rem 0.5rem 0.75rem 0.75rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio);
  background: var(--superficie);
  box-shadow: var(--sombra-1);
  font-size: 0.82rem;
}
.cabecera {
  padding-left: 0.4rem;
  color: var(--texto-suave);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
/* Como una lista de Word: cada nivel, más a la derecha (con una guía vertical) */
ol ol {
  margin: 0.1rem 0 0.35rem 0.75rem;
  padding-left: 0.6rem;
  border-left: 1px solid var(--borde);
}
button {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  min-height: 0;
  padding: 0.18rem 0.4rem;
  border: 0;
  border-radius: var(--radio-sm);
  background: transparent;
  color: var(--texto-suave);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
button:hover {
  background: var(--superficie-2);
  color: var(--texto);
}
button.dia {
  color: var(--texto);
  font-weight: 600;
}
button.actual {
  background: var(--acento-suave);
  color: var(--acento);
}
.punto {
  flex-shrink: 0;
  width: 0.45rem;
  height: 0.45rem;
  border: 1.5px solid var(--borde-fuerte);
  border-radius: 50%;
}
.hecho .punto {
  border-color: var(--ok);
  background: var(--ok);
}
.vacio {
  margin: 0 0 0.35rem 1.35rem;
  color: var(--texto-suave);
  font-size: 0.75rem;
  font-style: italic;
}
</style>
