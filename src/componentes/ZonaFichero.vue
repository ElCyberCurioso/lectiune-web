<script setup lang="ts">
// Elegir un fichero con el diálogo del sistema o soltándolo encima
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { abrirFichero, type TipoFichero } from '../io/archivos.ts'
import Icono from './Icono.vue'

const props = defineProps<{ tipo: TipoFichero; nombre?: string | null; etiqueta: string; deshabilitada?: boolean }>()
const emit = defineEmits<{ fichero: [File] }>()

const { t } = useI18n()
const encima = ref(false)
const rechazado = ref(false)

async function elegir() {
  if (props.deshabilitada) return
  const elegido = await abrirFichero(props.tipo)
  if (elegido) aceptar(elegido.fichero)
}

function aceptar(f: File) {
  rechazado.value = false
  emit('fichero', f)
}

function soltar(e: DragEvent) {
  encima.value = false
  if (props.deshabilitada) return
  const f = e.dataTransfer?.files[0]
  if (!f) return
  if (props.tipo.extensiones.some((x) => f.name.toLowerCase().endsWith(x))) aceptar(f)
  else rechazado.value = true
}
</script>

<template>
  <div
    class="zona"
    :class="{ encima, cargada: nombre, deshabilitada }"
    @dragenter.prevent="encima = true"
    @dragover.prevent="encima = true"
    @dragleave="encima = false"
    @drop.prevent="soltar"
  >
    <span class="icono-zona"><Icono :nombre="nombre ? 'check' : 'subir'" /></span>
    <div class="texto">
      <strong v-if="nombre" class="nombre">{{ nombre }}</strong>
      <span class="suave pequeno">
        {{ t('pdf.arrastrar') }} ({{ tipo.extensiones.join(', ') }})
      </span>
      <span v-if="rechazado" class="error pequeno" role="alert">{{ t('pdf.soloTipo', { ext: tipo.extensiones.join(', ') }) }}</span>
    </div>
    <button type="button" :disabled="deshabilitada" @click="elegir"><Icono nombre="abrir" />{{ etiqueta }}</button>
  </div>
</template>

<style scoped>
.zona {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
  align-items: center;
  padding: 1rem 1.1rem;
  border: 2px dashed var(--borde-fuerte);
  border-radius: var(--radio);
  background: var(--superficie);
  transition: border-color 0.15s, background 0.15s;
}
.zona.encima {
  border-color: var(--acento);
  background: var(--acento-suave);
}
.zona.cargada {
  border-style: solid;
  border-color: var(--borde);
}
.icono-zona {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 50%;
  background: var(--acento-suave);
  color: var(--acento);
  font-size: 1.15rem;
}
.cargada .icono-zona {
  background: var(--ok-suave);
  color: var(--ok);
}
.texto {
  flex: 1;
  min-width: 12rem;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}
.nombre {
  overflow-wrap: anywhere;
}
</style>
