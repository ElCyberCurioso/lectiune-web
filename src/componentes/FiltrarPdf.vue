<script setup lang="ts">
// Pestaña 1: PDF de la guía → solo las páginas de cada día
import { ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { TIPO_PDF, abrirFichero, descargar } from '../io/archivos.ts'
import { sinExtension } from '../modelo/python.ts'
import { ErrorPdf, ejecutarPdf } from '../pdf/cliente.ts'

const { t } = useI18n()

const entrada = shallowRef<File | null>(null)
const progreso = ref<{ hechas: number; total: number } | null>(null)
const salida = shallowRef<{ nombre: string; datos: Uint8Array; paginas: number; total: number } | null>(null)
const mensaje = ref<{ clave: string; error?: string } | null>(null)

async function seleccionar() {
  const elegido = await abrirFichero(TIPO_PDF)
  if (!elegido) return
  entrada.value = elegido.fichero
  salida.value = null
  mensaje.value = null
}

async function filtrar() {
  const fichero = entrada.value
  if (!fichero || progreso.value) return
  salida.value = null
  mensaje.value = null
  progreso.value = { hechas: 0, total: 1 }
  try {
    const datos = new Uint8Array(await fichero.arrayBuffer())
    const r = await ejecutarPdf<'filtrar'>({ tipo: 'filtrar', datos }, (_f, hechas, total) => (progreso.value = { hechas, total }))
    if (!r.datos) {
      mensaje.value = { clave: 'pdf.sinPaginas' }
      return
    }
    const nombre = `${sinExtension(fichero.name)}_Filtrado.pdf`
    salida.value = { nombre, datos: r.datos, paginas: r.conservadas.length, total: r.total }
    descargar(r.datos, nombre, TIPO_PDF)
  } catch (e) {
    const codigo = e instanceof ErrorPdf ? e.codigo : null
    mensaje.value = codigo ? { clave: `pdf.errores.${codigo}` } : { clave: 'pdf.error', error: (e as Error).message }
  } finally {
    progreso.value = null
  }
}
</script>

<template>
  <section class="pdf">
    <p>{{ t('pdf.filtrarAyuda') }}</p>
    <div class="fila">
      <button type="button" @click="seleccionar">{{ t('pdf.seleccionar') }}</button>
      <code v-if="entrada">{{ entrada.name }}</code>
    </div>
    <div class="fila">
      <button type="button" :disabled="!entrada || progreso !== null" @click="filtrar">{{ t('pdf.filtrar') }}</button>
      <button v-if="salida" type="button" @click="descargar(salida.datos, salida.nombre, TIPO_PDF)">
        {{ t('generar.descargar', { nombre: salida.nombre }) }}
      </button>
      <span v-if="progreso" role="status">
        <progress :value="progreso.hechas" :max="progreso.total"></progress>
        {{ progreso.hechas }} / {{ progreso.total }}
      </span>
    </div>
    <p v-if="salida" role="status">{{ t('pdf.filtrado', { n: salida.paginas, total: salida.total }) }}</p>
    <p v-if="mensaje" class="error" role="alert">{{ t(mensaje.clave, { error: mensaje.error ?? '' }) }}</p>
  </section>
</template>

<style scoped>
.pdf {
  max-width: 52rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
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
</style>
