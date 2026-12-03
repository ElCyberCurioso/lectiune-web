<script setup lang="ts">
// Editor de una lección (puerto de FormularioLeccion): título del estudio y, por día, versículo de
// memoria y títulos. El resto del contenido se edita en la pestaña 4.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DIAS_ORDEN, tagsDia } from '../modelo/estructura.ts'
import { calcularFechasSemana, fechaRumano, rangoLeccion } from '../modelo/fechas.ts'
import { aFormatoOracion } from '../modelo/texto.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import Icono from './Icono.vue'
import SelectorBiblico from './SelectorBiblico.vue'
import SelectorLeccion from './SelectorLeccion.vue'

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
  <section class="pila">
    <div class="tarjeta navegacion">
      <div class="fila entre">
        <button type="button" class="fantasma" @click="emit('cerrar')"><Icono nombre="atras" />{{ t('editor.volver') }}</button>
        <div class="fila">
          <span v-if="convertidos !== null" class="suave pequeno" role="status">
            {{ convertidos ? t('editor.convertidos', { n: convertidos }) : t('editor.sinCambios') }}
          </span>
          <button type="button" @click="formatoOracion"><Icono nombre="varita" />{{ t('editor.formatoOracion') }}</button>
        </div>
      </div>
      <SelectorLeccion
        :model-value="indice"
        :total="total"
        :rango="(i) => rangoLeccion(store.proyecto.fecha_inicio, i)"
        @update:model-value="emit('ir', $event)"
      />
    </div>

    <fieldset>
      <legend>{{ t('proyecto.leccion', { n: indice + 1, rango: rangoLeccion(store.proyecto.fecha_inicio, indice) }) }}</legend>
      <label class="campo">
        <span>{{ t('editor.tituloEstudio') }}</span>
        <input v-model="leccion.titulo_estudio" type="text" class="destacado" lang="ro" spellcheck="true" />
      </label>
    </fieldset>

    <fieldset v-for="d in dias" :key="d.dia">
      <legend>
        {{ t(`dias.${d.dia}`) }} <span class="suave fecha">{{ d.fecha }}</span>
      </legend>
      <div class="pila">
        <SelectorBiblico
          v-if="d.selector"
          :referencia="leccion.campos_plan.referencia ?? ''"
          :texto="leccion.campos_plan.versiculoLeccion ?? ''"
          @update:referencia="ponerCampo('referencia', $event)"
          @update:texto="ponerCampo('versiculoLeccion', $event)"
        />
        <label v-for="tag in d.titulos" :key="tag" class="campo">
          <span>{{ etiqueta(tag, d.dia) }}</span>
          <input lang="ro" spellcheck="true"
            type="text"
            :value="leccion.campos_plan[tag] ?? ''"
            @input="ponerCampo(tag, ($event.target as HTMLInputElement).value)"
          />
        </label>
      </div>
    </fieldset>
  </section>
</template>

<style scoped>
.navegacion {
  position: sticky;
  top: 0.75rem;
  z-index: 5;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  box-shadow: var(--sombra-2);
}
.entre {
  justify-content: space-between;
}
.campo {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.campo > span {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--texto-suave);
}
.destacado {
  font-size: 1.05rem;
  font-weight: 600;
}
.fecha {
  margin-left: 0.4rem;
  font-weight: 400;
  font-size: 0.88rem;
}
</style>
