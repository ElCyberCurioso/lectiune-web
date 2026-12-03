<script setup lang="ts">
// Pestaña 6: PDF final → anexo de textos bíblicos enlazado, con informe
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { vaciarCache } from '../biblia/cliente.ts'
import { TIPO_PDF, abrirFichero, descargar } from '../io/archivos.ts'
import { sinExtension } from '../modelo/python.ts'
import type { InformeAnexo } from '../pdf/anexo.ts'
import { ErrorPdf, ejecutarPdf } from '../pdf/cliente.ts'
import { resolver } from '../pdf/resolver.ts'

const { t } = useI18n()

const CLAVE_OPCIONES = 'lectiune.pdf'

function opcionesGuardadas() {
  const defecto = { subrayar: true, comentarios: true, soloParrafos: false }
  try {
    return { ...defecto, ...JSON.parse(localStorage.getItem(CLAVE_OPCIONES) ?? '{}') }
  } catch {
    return defecto
  }
}

const opciones = reactive(opcionesGuardadas())
watch(opciones, (o) => localStorage.setItem(CLAVE_OPCIONES, JSON.stringify(o)))

const cache = ref<'vaciada' | 'error' | null>(null)
async function vaciar() {
  try {
    await vaciarCache()
    cache.value = 'vaciada'
  } catch {
    cache.value = 'error'
  }
}
const entrada = shallowRef<File | null>(null)
const progreso = ref<{ fase: string; hechas: number; total: number } | null>(null)
const salida = shallowRef<{ nombre: string; datos: Uint8Array; informe: InformeAnexo } | null>(null)
const error = ref<{ codigo: string | null; mensaje: string } | null>(null)

// Reparto aproximado de la barra entre las fases
const PESOS: Record<string, [number, number]> = {
  buscando: [0, 15],
  recuperando: [15, 75],
  localizando: [75, 82],
  componiendo: [82, 88],
  enlazando: [88, 97],
  guardando: [97, 100],
}
const porcentaje = computed(() => {
  const p = progreso.value
  if (!p) return 0
  const [ini, fin] = PESOS[p.fase] ?? [0, 100]
  return ini + ((fin - ini) * p.hechas) / Math.max(p.total, 1)
})

const avanzar = (fase: string, hechas: number, total: number) => (progreso.value = { fase, hechas, total })

async function seleccionar() {
  const elegido = await abrirFichero(TIPO_PDF)
  if (!elegido) return
  entrada.value = elegido.fichero
  salida.value = null
  error.value = null
}

async function generar() {
  const fichero = entrada.value
  if (!fichero || progreso.value) return
  salida.value = null
  error.value = null
  avanzar('buscando', 0, 1)
  try {
    const datos = new Uint8Array(await fichero.arrayBuffer())
    const elegidas = { ...opciones }
    const apariciones = await ejecutarPdf<'detectar'>({ tipo: 'detectar', datos }, avanzar)
    avanzar('recuperando', 0, 1)
    const textos = await resolver(apariciones.map((a) => a.referencia), (h, total) => avanzar('recuperando', h, total))
    const r = await ejecutarPdf<'anexo'>({ tipo: 'anexo', datos, apariciones, textos, opciones: elegidas }, avanzar)
    const nombre = `${sinExtension(fichero.name)}_con_textos.pdf`
    salida.value = { nombre, datos: r.datos, informe: r.informe }
    descargar(r.datos, nombre, TIPO_PDF)
  } catch (e) {
    error.value = { codigo: e instanceof ErrorPdf ? e.codigo : null, mensaje: (e as Error).message }
  } finally {
    progreso.value = null
  }
}

const listas = computed(() => {
  const i = salida.value?.informe
  if (!i) return []
  return [
    { titulo: 'pdf.sinResolver', citas: i.sinResolver },
    { titulo: 'pdf.noLocalizadas', citas: i.noLocalizadas },
  ].filter((l) => l.citas.length)
})
</script>

<template>
  <section class="pdf">
    <p>{{ t('pdf.biblicoAyuda') }}</p>
    <div class="fila">
      <button type="button" @click="seleccionar">{{ t('pdf.seleccionar') }}</button>
      <code v-if="entrada">{{ entrada.name }}</code>
    </div>
    <label><input v-model="opciones.subrayar" type="checkbox" /> {{ t('pdf.subrayar') }}</label>
    <label><input v-model="opciones.comentarios" type="checkbox" /> {{ t('pdf.comentarios') }}</label>
    <label><input v-model="opciones.soloParrafos" type="checkbox" /> {{ t('pdf.soloParrafos') }}</label>

    <div class="fila">
      <button type="button" :disabled="!entrada || progreso !== null" @click="generar">{{ t('pdf.generar') }}</button>
      <button v-if="salida" type="button" @click="descargar(salida.datos, salida.nombre, TIPO_PDF)">
        {{ t('generar.descargar', { nombre: salida.nombre }) }}
      </button>
    </div>
    <div v-if="progreso" class="fila" role="status">
      <progress :value="porcentaje" max="100"></progress>
      <span>{{ t(`pdf.fase.${progreso.fase}`) }} {{ progreso.hechas }} / {{ progreso.total }}</span>
    </div>
    <p v-if="error" class="error" role="alert">
      {{ error.codigo ? t(`pdf.errores.${error.codigo}`) : t('pdf.error', { error: error.mensaje }) }}
    </p>

    <div class="fila">
      <button type="button" :disabled="progreso !== null" @click="vaciar">{{ t('pdf.vaciarCache') }}</button>
      <span v-if="cache" role="status">{{ t(cache === 'vaciada' ? 'pdf.cacheVaciada' : 'pdf.cacheError') }}</span>
    </div>

    <div v-if="salida" class="informe">
      <dl>
        <dt>{{ t('pdf.paginas') }}</dt>
        <dd>{{ salida.informe.paginasTotales }} ({{ t('pdf.deAnexo', { n: salida.informe.paginasAnexo }) }})</dd>
        <dt>{{ t('pdf.halladas') }}</dt>
        <dd>{{ salida.informe.apariciones }} ({{ t('pdf.unicas', { n: salida.informe.unicas }) }})</dd>
        <dt>{{ t('pdf.entradas') }}</dt>
        <dd>{{ salida.informe.resueltas }}</dd>
        <dt>{{ t('pdf.enlaces') }}</dt>
        <dd>{{ salida.informe.enlaces }}</dd>
        <dt>{{ t('pdf.notas') }}</dt>
        <dd>{{ salida.informe.comentarios }}</dd>
        <dt>{{ t('pdf.omitidas') }}</dt>
        <dd>{{ salida.informe.fueraDeParrafo }}</dd>
      </dl>
      <template v-for="l in listas" :key="l.titulo">
        <p>{{ t(l.titulo) }}</p>
        <ul>
          <li v-for="c in l.citas" :key="c">{{ c }}</li>
        </ul>
      </template>
    </div>
  </section>
</template>

<style scoped>
.pdf {
  max-width: 52rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.fila {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  align-items: center;
}
p {
  margin: 0;
}
.error {
  color: var(--error);
}
.informe {
  padding: 0.75rem;
  border: 1px solid var(--borde);
  border-radius: 6px;
  background: var(--superficie);
}
dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.2rem 1rem;
  margin: 0;
}
dd {
  margin: 0;
}
</style>
