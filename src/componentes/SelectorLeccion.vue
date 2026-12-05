<script setup lang="ts">
// Un botón por lección para saltar directamente a cualquiera. Opcionalmente muestra el avance
// (0–1) de cada una con una barrita.
import { nextTick, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const indice = defineModel<number>({ required: true })
/** `compacto`: una sola fila más baja (panel pegado arriba); se desplaza si no caben todas. */
const props = defineProps<{ total: number; rango?: (i: number) => string; progreso?: number[]; compacto?: boolean }>()

const { t } = useI18n()

// En una sola fila, la lección elegida siempre a la vista
const lista = useTemplateRef<HTMLElement>('lista')
watch([indice, () => props.compacto], async () => {
  if (!props.compacto) return
  await nextTick()
  lista.value?.querySelectorAll('button')[indice.value]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
})

function titulo(i: number): string {
  const base = t('contenido.leccion', { n: i + 1 })
  const partes = [props.rango ? `${base} · ${props.rango(i)}` : base]
  const p = props.progreso?.[i]
  if (p !== undefined) partes.push(t('leccion.completado', { n: Math.round(p * 100) }))
  return partes.join(' — ')
}

// Flechas, Inicio y Fin mueven la selección como en una lista de pestañas
function teclas(e: KeyboardEvent) {
  const destino: Record<string, number> = {
    ArrowLeft: indice.value - 1,
    ArrowRight: indice.value + 1,
    Home: 0,
    End: props.total - 1,
  }
  const n = destino[e.key]
  if (n === undefined) return
  e.preventDefault()
  indice.value = Math.max(0, Math.min(props.total - 1, n))
  const botones = (e.currentTarget as HTMLElement).querySelectorAll('button')
  botones[indice.value]?.focus()
}
</script>

<template>
  <div ref="lista" class="selector-leccion" :class="{ compacto }" role="tablist" :aria-label="t('leccion.elegir')" @keydown="teclas">
    <button
      v-for="i in total"
      :key="i"
      type="button"
      role="tab"
      :tabindex="i - 1 === indice ? 0 : -1"
      :aria-selected="i - 1 === indice"
      :class="{ activo: i - 1 === indice, completa: progreso?.[i - 1] === 1 }"
      :title="titulo(i - 1)"
      @click="indice = i - 1"
    >
      <span class="numero">{{ i }}</span>
      <span v-if="progreso" class="avance" aria-hidden="true">
        <span :style="{ width: `${Math.round((progreso[i - 1] ?? 0) * 100)}%` }"></span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.selector-leccion {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(2.9rem, 1fr));
  gap: 0.4rem;
}
.compacto {
  display: flex;
  overflow-x: auto;
  scrollbar-width: thin;
  padding-bottom: 2px;
}
.compacto button {
  flex: 0 0 2.6rem;
  height: 2.2rem;
  gap: 0.15rem;
}
button {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  height: 2.9rem;
  padding: 0.25rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
button.activo {
  background: var(--acento);
  border-color: var(--acento);
  color: var(--sobre-acento);
  box-shadow: 0 4px 12px -4px var(--acento);
}
button.activo:hover {
  background: var(--acento-hover);
}
.avance {
  width: 70%;
  height: 4px;
  border-radius: 999px;
  background: var(--borde);
  overflow: hidden;
}
.avance > span {
  display: block;
  height: 100%;
  background: var(--acento);
  transition: width 0.25s;
}
.completa .avance > span {
  background: var(--ok);
}
.activo .avance {
  background: rgb(255 255 255 / 0.35);
}
.activo .avance > span {
  background: var(--sobre-acento);
}
</style>
