<script setup lang="ts">
// Pegado inteligente: un bloque de texto (pegado o de la guía) se reparte entre los campos de un día
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Elemento } from '../modelo/contenido.ts'
import type { Dia } from '../modelo/estructura.ts'
import { parrafosDeTexto, repartirTexto } from '../modelo/reparto.ts'
import type { Leccion } from '../modelo/tipos.ts'
import Icono from './Icono.vue'

const props = defineProps<{ leccion: Leccion; dia: Dia; elementos: Elemento[]; texto: string; origen: string | null }>()
const emit = defineEmits<{ cerrar: [] }>()
const { t } = useI18n()

const dialogo = useTemplateRef<HTMLDialogElement>('dialogo')
const area = useTemplateRef<HTMLTextAreaElement>('area')
const texto = ref(props.texto)
const parrafos = computed(() => parrafosDeTexto(texto.value))
const titulo = computed(() => parrafos.value.find((p) => p.titulo)?.texto ?? null)
const asignaciones = computed(() => repartirTexto(parrafos.value, props.elementos, props.leccion.campos_plan))
const usar = ref(new Set<string>())
// Por defecto solo los campos vacíos
watch(asignaciones, (a) => (usar.value = new Set(a.filter((x) => !x.ocupado).map((x) => x.tag))), { immediate: true })

function alternar(tag: string) {
  const s = new Set(usar.value)
  if (!s.delete(tag)) s.add(tag)
  usar.value = s
}

function aplicar() {
  for (const a of asignaciones.value) if (usar.value.has(a.tag)) props.leccion.campos_plan[a.tag] = a.valor
  dialogo.value?.close()
}

async function pegar() {
  try {
    texto.value = await navigator.clipboard.readText()
  } catch {
    area.value?.focus() // sin permiso: que pegue con Ctrl+V
  }
}

onMounted(() => {
  dialogo.value?.showModal()
  if (!props.texto) area.value?.focus()
})
</script>

<template>
  <dialog ref="dialogo" class="reparto" @close="emit('cerrar')">
    <form method="dialog" class="pila" @submit.prevent="aplicar">
      <header class="fila cabecera">
        <h3>
          <Icono nombre="varita" />
          {{ t('reparto.titulo', { dia: t(`dias.${dia}`) }) }}
        </h3>
        <button type="button" class="fantasma icono" :aria-label="t('comun.cerrar')" @click="dialogo?.close()"><Icono nombre="cerrar" /></button>
      </header>
      <p class="suave pequeno">{{ origen ? t('reparto.ayudaGuia', { origen }) : t('reparto.ayuda') }}</p>
      <div class="columnas">
        <div class="pila">
          <textarea ref="area" v-model="texto" rows="14" lang="ro" spellcheck="false" :placeholder="t('reparto.placeholder')"></textarea>
          <button type="button" class="fantasma pequeno" @click="pegar"><Icono nombre="pegar" />{{ t('reparto.pegar') }}</button>
        </div>
        <div class="pila vista">
          <p v-if="titulo" class="suave pequeno"><Icono nombre="info" /> {{ t('reparto.tituloOmitido', { titulo }) }}</p>
          <p v-if="!asignaciones.length" class="suave">{{ t('reparto.nada') }}</p>
          <label v-for="a in asignaciones" :key="a.tag" class="asignacion" :class="[a.tipo, { apagada: !usar.has(a.tag) }]">
            <input type="checkbox" :checked="usar.has(a.tag)" @change="alternar(a.tag)" />
            <span class="pila">
              <span class="rotulo">
                {{ t(`revision.tipo.${a.tipo}`) }} <code>{{ a.tag }}</code>
                <span v-if="a.ocupado" class="aviso-ocupado">{{ t('reparto.ocupado') }}</span>
              </span>
              <span class="extracto">{{ a.valor }}</span>
            </span>
          </label>
        </div>
      </div>
      <footer class="fila">
        <button type="submit" class="principal" :disabled="!usar.size"><Icono nombre="check" />{{ t('reparto.aplicar', { n: usar.size }) }}</button>
        <button type="button" class="fantasma" @click="dialogo?.close()">{{ t('comun.cancelar') }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.reparto {
  width: min(64rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  padding: 1.25rem 1.4rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio);
  background: var(--superficie);
  color: var(--texto);
  box-shadow: var(--sombra-2);
}
.reparto::backdrop {
  background: rgb(10 14 22 / 0.45);
}
.cabecera {
  justify-content: space-between;
}
.cabecera h3 {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin: 0;
}
.columnas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
  gap: 1rem;
}
textarea {
  width: 100%;
  font-size: 0.85rem;
}
.vista {
  max-height: 24rem;
  overflow: auto;
  gap: 0.4rem;
}
.asignacion {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  padding: 0.4rem 0.5rem;
  border-left: 3px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
}
.asignacion.pregunta {
  border-left-color: #3b6fd6;
}
.asignacion.conclusion {
  border-left-color: #3f8a3a;
}
.asignacion.texto {
  border-left-color: #c46a1c;
}
.asignacion.apagada {
  opacity: 0.55;
}
.asignacion .pila {
  gap: 0.15rem;
  min-width: 0;
}
.rotulo {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--texto-suave);
}
.extracto {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  font-size: 0.85rem;
  white-space: pre-line;
}
.aviso-ocupado {
  margin-left: 0.3rem;
  color: var(--aviso);
  font-weight: 500;
}
</style>
