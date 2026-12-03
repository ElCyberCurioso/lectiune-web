<script setup lang="ts">
// Selector libro / capítulo / versículos con búsqueda por referencia y texto editable
// (puerto de _crear_selector_versiculo). Reutilizable en la pestaña 4.
import { computed, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { contarVersiculos, obtenerCapitulo, textoVersiculos } from '../biblia/cliente.ts'
import { nombreDeSlug, parsearReferenciaBiblica, slugDeNombre } from '../biblia/referencia.ts'
import { CAPITULOS_POR_LIBRO, LIBROS_BIBLIA } from '../modelo/constantes.ts'
import { stripPython } from '../modelo/python.ts'

const referencia = defineModel<string>('referencia', { required: true })
const texto = defineModel<string>('texto', { required: true })
defineProps<{ soloLectura?: boolean }>()
const area = useTemplateRef('area')
defineExpose({ seleccionarTexto: () => area.value?.select() })
const emit = defineEmits<{ recuperado: [{ libro: string; capitulo: string; rango: string }] }>()

const { t } = useI18n()
const id = useId()

const libro = ref('')
const capitulo = ref('1')
const rango = ref('')
const maximo = ref<number | 'cargando' | null>(null)
type Estado = '' | 'guardado' | 'recuperando' | 'recuperado' | 'sinResultados' | 'error'
const estado = ref<Estado>(texto.value ? 'guardado' : '')
const mensaje = ref<{ clave: string; error?: string } | null>(null)

const capitulos = computed(() => CAPITULOS_POR_LIBRO[slugDeNombre(libro.value)] ?? 0)

// Desplegables a partir de la referencia guardada ("Libro Cap:Rango")
const actual = stripPython(referencia.value)
const encontrado = LIBROS_BIBLIA.find(([nombre]) => actual.startsWith(nombre))
if (encontrado) {
  const resto = stripPython(actual.slice(encontrado[0].length))
  const i = resto.indexOf(':')
  if (i >= 0 && /^[0-9]+$/.test(stripPython(resto.slice(0, i)))) {
    libro.value = encontrado[0]
    capitulo.value = stripPython(resto.slice(0, i))
    rango.value = stripPython(resto.slice(i + 1))
    void contar()
  }
}

/** Solo la última petición actualiza el "máx N". */
let peticion = 0
async function contar() {
  const slug = slugDeNombre(libro.value)
  const n = ++peticion
  if (!slug || !capitulo.value) {
    maximo.value = null
    return
  }
  maximo.value = 'cargando'
  try {
    const total = await contarVersiculos(slug, capitulo.value)
    if (n === peticion) maximo.value = total
  } catch {
    if (n === peticion) maximo.value = null
  }
}

watch(libro, () => {
  if (Number(capitulo.value) > capitulos.value || !capitulo.value) capitulo.value = capitulos.value ? '1' : ''
  maximo.value = null
  peticion++
})

/** Vuelca el campo Referencia sobre los desplegables. */
function aplicarReferencia(): boolean {
  const r = parsearReferenciaBiblica(referencia.value)
  if (!r) return false
  libro.value = nombreDeSlug(r.slug)
  capitulo.value = r.capitulo
  rango.value = r.rango
  return true
}

async function recuperar() {
  mensaje.value = null
  // Sin libro elegido: intentar con la referencia escrita a mano
  if (!libro.value) aplicarReferencia()
  const slug = slugDeNombre(libro.value)
  const falta = !slug ? 'faltaLibro' : !capitulo.value ? 'faltaCapitulo' : !stripPython(rango.value) ? 'faltaRango' : ''
  if (falta) {
    mensaje.value = { clave: `biblia.${falta}` }
    return
  }
  const pedido = { libro: libro.value, capitulo: capitulo.value, rango: stripPython(rango.value) }
  estado.value = 'recuperando'
  try {
    const versiculos = textoVersiculos(await obtenerCapitulo(slug, pedido.capitulo), pedido.rango)
    texto.value = versiculos
    referencia.value = `${pedido.libro} ${pedido.capitulo}:${pedido.rango}`
    estado.value = versiculos ? 'recuperado' : 'sinResultados'
    emit('recuperado', pedido)
    void contar()
  } catch (e) {
    // Un fallo de red no borra el texto que ya hubiera
    estado.value = 'error'
    mensaje.value = { clave: 'biblia.errorRed', error: (e as Error).message }
  }
}

function buscar() {
  mensaje.value = null
  if (!aplicarReferencia()) {
    mensaje.value = { clave: 'biblia.referenciaNoValida' }
    return
  }
  void recuperar()
}
</script>

<template>
  <div class="selector">
    <div class="fila">
      <label>
        {{ t('biblia.libro') }}
        <select v-model="libro" @change="contar">
          <option value=""></option>
          <option v-for="[nombre] in LIBROS_BIBLIA" :key="nombre" :value="nombre">{{ nombre }}</option>
        </select>
      </label>
      <label>
        {{ t('biblia.capitulo') }}
        <select v-model="capitulo" @change="contar">
          <option v-for="n in capitulos" :key="n" :value="String(n)">{{ n }}</option>
        </select>
      </label>
      <label>
        {{ t('biblia.versiculos') }}
        <input v-model="rango" type="text" class="corto" placeholder="1-5,8,10" @keydown.enter="recuperar" />
      </label>
      <span class="suave">
        <template v-if="maximo === 'cargando'">{{ t('biblia.cargando') }}</template>
        <template v-else-if="maximo !== null">{{ t('biblia.maximo', { n: maximo }) }}</template>
      </span>
      <button type="button" :disabled="estado === 'recuperando'" @click="recuperar">{{ t('biblia.recuperar') }}</button>
      <span v-if="estado" class="estado" :class="estado" role="status">{{ t(`biblia.estado.${estado}`) }}</span>
    </div>

    <div class="fila">
      <label :for="`${id}-ref`">{{ t('biblia.referencia') }}</label>
      <input
        :id="`${id}-ref`"
        v-model="referencia"
        type="text"
        class="ancho"
        placeholder="Geneza 1:1, 1 Corinteni 13:4-7"
        @keydown.enter="buscar"
      />
      <button type="button" :disabled="estado === 'recuperando'" @click="buscar">{{ t('biblia.buscar') }}</button>
    </div>

    <p v-if="mensaje" class="error" role="alert">{{ t(mensaje.clave, { error: mensaje.error ?? '' }) }}</p>

    <label :for="`${id}-texto`">{{ t('biblia.texto') }}</label>
    <textarea :id="`${id}-texto`" ref="area" v-model="texto" rows="3" :readonly="soloLectura"></textarea>
  </div>
</template>

<style scoped>
.selector {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.fila {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.9rem;
  align-items: center;
}
.corto {
  width: 8rem;
}
.ancho {
  flex: 1;
  min-width: 14rem;
}
textarea {
  resize: vertical;
}
.suave {
  color: var(--texto-suave);
  font-size: 0.9em;
}
.estado.recuperado,
.estado.guardado {
  color: var(--ok);
}
.estado.sinResultados,
.estado.error,
.error {
  color: var(--error);
}
.error {
  margin: 0;
}
</style>
