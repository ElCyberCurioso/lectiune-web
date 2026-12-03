<script setup lang="ts">
// Editor de una lección (puerto de FormularioLeccion): título del estudio y, por día, versículo de
// memoria y títulos. El resto del contenido se edita en la pestaña 4.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DIAS_ORDEN, tagsDia } from '../modelo/estructura.ts'
import { calcularFechasSemana, fechaRumano, rangoLeccion } from '../modelo/fechas.ts'
import { aFormatoOracion } from '../modelo/texto.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import SelectorBiblico from './SelectorBiblico.vue'

const props = defineProps<{ indice: number }>()
const emit = defineEmits<{ ir: [indice: number]; cerrar: [] }>()

const { t } = useI18n()
const store = useProyectoStore()
const leccion = computed(() => store.proyecto.lecciones[props.indice])
const total = computed(() => store.proyecto.lecciones.length)

const dias = computed(() => {
  const fechas = calcularFechasSemana(store.proyecto.fecha_inicio, props.indice)
  return DIAS_ORDEN.flatMap((dia, i) => {
    const cfg = leccion.value.dia_configs[dia]
    if (!cfg) return []
    const tags = tagsDia(cfg, dia)
    return [{
      dia,
      fecha: fechaRumano(fechas[i]),
      selector: tags.includes('versiculoLeccion') || tags.includes('referencia'),
      titulos: tags.filter((tag) => tag.startsWith('titulo')),
    }]
  })
})

function ponerCampo(tag: string, valor: string) {
  leccion.value.campos_plan[tag] = valor
}

function etiqueta(tag: string, dia: string): string {
  return tag === `titulo${dia}` ? t('editor.titulo', { dia: t(`dias.${dia}`) }) : tag
}

const convertidos = ref<number | null>(null)
watch(() => props.indice, () => (convertidos.value = null))

function formatoOracion() {
  const l = leccion.value
  let n = 0
  const nuevo = aFormatoOracion(l.titulo_estudio)
  if (nuevo !== l.titulo_estudio) {
    l.titulo_estudio = nuevo
    n++
  }
  for (const { titulos } of dias.value) {
    for (const tag of titulos) {
      const original = l.campos_plan[tag] ?? ''
      const convertido = aFormatoOracion(original)
      if (convertido !== original) {
        ponerCampo(tag, convertido)
        n++
      }
    }
  }
  convertidos.value = n
}
</script>

<template>
  <section class="editor">
    <div class="navegacion">
      <button type="button" @click="emit('cerrar')">{{ t('editor.volver') }}</button>
      <button type="button" :disabled="indice === 0" @click="emit('ir', indice - 1)">← {{ t('editor.anterior') }}</button>
      <button type="button" :disabled="indice >= total - 1" @click="emit('ir', indice + 1)">
        {{ t('editor.siguiente') }} →
      </button>
      <button type="button" @click="formatoOracion">{{ t('editor.formatoOracion') }}</button>
      <span v-if="convertidos !== null" role="status">
        {{ convertidos ? t('editor.convertidos', { n: convertidos }) : t('editor.sinCambios') }}
      </span>
    </div>

    <h2>{{ t('proyecto.leccion', { n: indice + 1, rango: rangoLeccion(store.proyecto.fecha_inicio, indice) }) }}</h2>

    <label class="campo">
      <span>{{ t('editor.tituloEstudio') }}</span>
      <input v-model="leccion.titulo_estudio" type="text" />
    </label>

    <fieldset v-for="d in dias" :key="d.dia">
      <legend>{{ t(`dias.${d.dia}`) }}, {{ d.fecha }}</legend>
      <SelectorBiblico
        v-if="d.selector"
        :referencia="leccion.campos_plan.referencia ?? ''"
        :texto="leccion.campos_plan.versiculoLeccion ?? ''"
        @update:referencia="ponerCampo('referencia', $event)"
        @update:texto="ponerCampo('versiculoLeccion', $event)"
      />
      <label v-for="tag in d.titulos" :key="tag" class="campo">
        <span>{{ etiqueta(tag, d.dia) }}</span>
        <input
          type="text"
          :value="leccion.campos_plan[tag] ?? ''"
          @input="ponerCampo(tag, ($event.target as HTMLInputElement).value)"
        />
      </label>
    </fieldset>
  </section>
</template>

<style scoped>
.editor {
  max-width: 62rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.navegacion {
  position: sticky;
  top: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
  padding: 0.4rem 0;
  background: var(--fondo);
}
h2 {
  margin: 0;
  font-size: 1rem;
}
fieldset {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  border: 1px solid var(--borde);
  border-radius: 6px;
  background: var(--superficie);
}
legend {
  font-weight: 600;
}
.campo {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.campo span {
  min-width: 10rem;
}
.campo input {
  flex: 1;
  min-width: 14rem;
}
</style>
