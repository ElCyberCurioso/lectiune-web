<script setup lang="ts">
// Fila de botones para insertar un bloque (párrafo, pregunta, conclusión) en un punto del día
import { useI18n } from 'vue-i18n'
import type { TipoBloque } from '../modelo/estructura.ts'
import Icono from './Icono.vue'

/** `discreto`: entre los campos del día, casi invisible hasta pasar por encima. */
defineProps<{ tipos: TipoBloque[]; final?: boolean; discreto?: boolean }>()
const emit = defineEmits<{ anadir: [tipo: TipoBloque] }>()
const { t } = useI18n()
</script>

<template>
  <div class="insertar" :class="{ final, discreto }">
    <span class="linea" aria-hidden="true"></span>
    <button v-for="tipo in tipos" :key="tipo" type="button" class="anadir pequeno" :class="tipo" @click="emit('anadir', tipo)">
      <Icono nombre="mas" />{{ t(`estructura.tipo.${tipo}`) }}
    </button>
    <span class="linea" aria-hidden="true"></span>
  </div>
</template>

<style scoped>
.insertar {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  opacity: 0.7;
  transition: opacity 0.15s;
}
.insertar:hover,
.insertar:focus-within,
.insertar.final {
  opacity: 1;
}
.insertar.discreto {
  margin: -0.45rem 0;
  opacity: 0.18;
}
.insertar.discreto.final {
  margin: 0;
  opacity: 0.45;
}
.insertar.discreto:hover,
.insertar.discreto:focus-within {
  opacity: 1;
}
.discreto .anadir {
  padding: 0 0.45rem;
  font-size: 0.72rem;
}
.linea {
  flex: 1;
  border-top: 1px dashed var(--borde-fuerte);
}
.anadir {
  padding: 0.1rem 0.5rem;
  border-style: dashed;
  font-size: 0.78rem;
}
.anadir.pregunta {
  color: #3b6fd6;
}
.anadir.conclusion {
  color: #3f8a3a;
}
.anadir.texto {
  color: #c46a1c;
}
</style>
