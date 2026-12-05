<script setup lang="ts">
// Pestaña 1: PDF de la guía → solo las páginas de cada día
import { ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { TIPO_PDF, descargar } from '../io/archivos.ts'
import { sinExtension } from '../modelo/python.ts'
import { ErrorPdf, ejecutarPdf } from '../pdf/cliente.ts'
import { useNavegacionStore } from '../stores/navegacion.ts'
import Icono from './Icono.vue'
import ZonaFichero from './ZonaFichero.vue'

const { t } = useI18n()
const nav = useNavegacionStore()

const entrada = shallowRef<File | null>(null)
const progreso = ref<{ hechas: number; total: number } | null>(null)
const salida = shallowRef<{ nombre: string; datos: Uint8Array; paginas: number; total: number; recortadas: number | null } | null>(null)
const mensaje = ref<{ clave: string; error?: string } | null>(null)

// Recortar por las marcas de corte de imprenta (activado salvo que se haya desactivado antes)
const CLAVE_RECORTAR = 'lectiune.recortar'
const recortar = ref(localStorage.getItem(CLAVE_RECORTAR) !== 'no')
watch(recortar, (v) => localStorage.setItem(CLAVE_RECORTAR, v ? 'si' : 'no'))

function seleccionar(f: File) {
  entrada.value = f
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
    const r = await ejecutarPdf<'filtrar'>(
      { tipo: 'filtrar', datos, opciones: { recortar: recortar.value } },
      (_f, hechas, total) => (progreso.value = { hechas, total }),
    )
    if (!r.datos) {
      mensaje.value = { clave: 'pdf.sinPaginas' }
      return
    }
    const nombre = `${sinExtension(fichero.name)}_Filtrado.pdf`
    salida.value = { nombre, datos: r.datos, paginas: r.conservadas.length, total: r.total, recortadas: recortar.value ? r.recortadas : null }
    descargar(r.datos, nombre, TIPO_PDF)
    nav.marcarHecho('filtrar')
  } catch (e) {
    const codigo = e instanceof ErrorPdf ? e.codigo : null
    mensaje.value = codigo ? { clave: `pdf.errores.${codigo}` } : { clave: 'pdf.error', error: (e as Error).message }
  } finally {
    progreso.value = null
  }
}
</script>

<template>
  <section class="pila">
    <div class="alerta"><Icono nombre="info" />{{ t('pdf.filtrarAyuda') }}</div>
    <ZonaFichero :tipo="TIPO_PDF" :nombre="entrada?.name" :etiqueta="t('pdf.seleccionar')" :deshabilitada="progreso !== null" @fichero="seleccionar" />
    <label class="opcion">
      <input v-model="recortar" type="checkbox" :disabled="progreso !== null" />
      <span>
        {{ t('pdf.recortar') }}
        <span class="suave pequeno bloque">{{ t('pdf.recortarAyuda') }}</span>
      </span>
    </label>

    <div class="barra-accion">
      <button type="button" class="principal grande" :disabled="!entrada || progreso !== null" @click="filtrar">
        <Icono nombre="filtrar" />{{ t('pdf.filtrar') }}
      </button>
      <button v-if="salida" type="button" @click="descargar(salida.datos, salida.nombre, TIPO_PDF)">
        <Icono nombre="descargar" />{{ t('generar.descargar', { nombre: salida.nombre }) }}
      </button>
      <span v-if="progreso" class="fila" role="status">
        <progress :value="progreso.hechas" :max="progreso.total"></progress>
        <span class="suave">{{ progreso.hechas }} / {{ progreso.total }}</span>
      </span>
    </div>
    <div v-if="salida" class="alerta ok" role="status">
      <Icono nombre="check" />
      <span>
        {{ t('pdf.filtrado', { n: salida.paginas, total: salida.total }) }}
        <template v-if="salida.recortadas">{{ t('pdf.recortadas', { n: salida.recortadas }) }}</template>
      </span>
    </div>
    <div v-if="salida && salida.recortadas === 0" class="alerta aviso" role="status"><Icono nombre="alerta" />{{ t('pdf.sinMarcas') }}</div>
    <div v-if="mensaje" class="alerta error" role="alert"><Icono nombre="alerta" />{{ t(mensaje.clave, { error: mensaje.error ?? '' }) }}</div>
  </section>
</template>

<style scoped>
.opcion {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
}
.opcion input {
  margin-top: 0.2rem;
}
.bloque {
  display: block;
}
</style>
