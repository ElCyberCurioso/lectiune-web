<script setup lang="ts">
// Un hueco bíblico de la pestaña 4: se guarda en textos_biblicos al recuperar los versículos
import { ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Leccion } from '../modelo/tipos.ts'
import Icono from './Icono.vue'
import SelectorBiblico from './SelectorBiblico.vue'

const props = defineProps<{ leccion: Leccion; tag: string }>()
const { t } = useI18n()

const guardado = props.leccion.textos_biblicos[props.tag]
const referencia = ref(guardado?.libro && guardado.rango ? `${guardado.libro} ${guardado.capitulo}:${guardado.rango}` : '')
const texto = ref(guardado?.texto ?? '')
const copiado = ref(false)
/** Se cambia para que el selector vuelva a empezar al vaciar el hueco. */
const version = ref(0)
const selector = useTemplateRef('selector')

function guardar(pedido: { libro: string; capitulo: string; rango: string }) {
  props.leccion.textos_biblicos[props.tag] = { ...pedido, texto: texto.value }
}

async function copiar() {
  try {
    await navigator.clipboard.writeText(texto.value.trim())
    copiado.value = true
    setTimeout(() => (copiado.value = false), 1500)
  } catch {
    selector.value?.seleccionarTexto() // sin permiso de portapapeles: queda seleccionado
  }
}

function vaciar() {
  delete props.leccion.textos_biblicos[props.tag]
  referencia.value = ''
  texto.value = ''
  version.value++
}
</script>

<template>
  <fieldset class="hueco">
    <legend><code>&lt;{{ tag }}&gt;</code></legend>
    <SelectorBiblico
      :key="version"
      ref="selector"
      v-model:referencia="referencia"
      v-model:texto="texto"
      solo-lectura
      @recuperado="guardar"
    />
    <div class="fila acciones">
      <button type="button" class="fantasma pequeno" :disabled="!texto" @click="copiar"><Icono nombre="copiar" />{{ t('contenido.copiar') }}</button>
      <button type="button" class="fantasma pequeno peligro" :disabled="!leccion.textos_biblicos[tag]" @click="vaciar">
        <Icono nombre="papelera" />{{ t('contenido.vaciar') }}
      </button>
      <span v-if="copiado" class="ok pequeno" role="status">{{ t('contenido.copiado') }}</span>
    </div>
  </fieldset>
</template>

<style scoped>
.hueco {
  padding: 0.8rem 0.9rem;
  box-shadow: none;
}
.hueco legend {
  margin-bottom: 0.6rem;
}
.acciones {
  margin-top: 0.5rem;
  gap: 0.25rem;
}
</style>
