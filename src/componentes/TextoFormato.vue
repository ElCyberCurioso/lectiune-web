<script setup lang="ts">
// Texto de un campo con su negrita y cursiva (marcas **…** y *…*)
import { computed } from 'vue'
import { trozosFormato } from '../modelo/formato.ts'

const props = defineProps<{ texto: string }>()
const trozos = computed(() => trozosFormato(props.texto))
</script>

<template>
  <template v-for="(t, i) in trozos" :key="i">
    <strong v-if="t.negrita && t.cursiva"><em>{{ t.texto }}</em></strong>
    <strong v-else-if="t.negrita">{{ t.texto }}</strong>
    <em v-else-if="t.cursiva">{{ t.texto }}</em>
    <template v-else>{{ t.texto }}</template>
  </template>
</template>
