<script setup lang="ts">
// Pestaña 6: PDF final → anexo de textos bíblicos enlazado, con informe
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { vaciarCache } from '../biblia/cliente.ts'
import { TIPO_PDF, descargar } from '../io/archivos.ts'
import { sinExtension } from '../modelo/python.ts'
import type { InformeAnexo } from '../pdf/anexo.ts'
import { ErrorPdf, ejecutarPdf } from '../pdf/cliente.ts'
import { resolver } from '../pdf/resolver.ts'
import { useNavegacionStore } from '../stores/navegacion.ts'
import Icono from './Icono.vue'
import ZonaFichero from './ZonaFichero.vue'

const { t } = useI18n()
const nav = useNavegacionStore()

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

function seleccionar(f: File) {
  entrada.value = f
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
    nav.marcarHecho('biblico')
  } catch (e) {
    error.value = { codigo: e instanceof ErrorPdf ? e.codigo : null, mensaje: (e as Error).message }
  } finally {
    progreso.value = null
  }
}

const cifras = computed(() => {
  const i = salida.value?.informe
  if (!i) return []
  return [
    { titulo: 'pdf.paginas', valor: i.paginasTotales, detalle: t('pdf.deAnexo', { n: i.paginasAnexo }) },
    { titulo: 'pdf.halladas', valor: i.apariciones, detalle: t('pdf.unicas', { n: i.unicas }) },
    { titulo: 'pdf.entradas', valor: i.resueltas },
    { titulo: 'pdf.enlaces', valor: i.enlaces },
    { titulo: 'pdf.notas', valor: i.comentarios },
    { titulo: 'pdf.omitidas', valor: i.fueraDeParrafo },
  ]
})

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
  <section class="pila">
    <div class="alerta"><Icono nombre="info" />{{ t('pdf.biblicoAyuda') }}</div>
    <ZonaFichero :tipo="TIPO_PDF" :nombre="entrada?.name" :etiqueta="t('pdf.seleccionar')" :deshabilitada="progreso !== null" @fichero="seleccionar" />

    <fieldset>
      <legend>{{ t('pdf.opciones') }}</legend>
      <div class="opciones">
        <label><input v-model="opciones.subrayar" type="checkbox" /> {{ t('pdf.subrayar') }}</label>
        <label><input v-model="opciones.comentarios" type="checkbox" /> {{ t('pdf.comentarios') }}</label>
        <label><input v-model="opciones.soloParrafos" type="checkbox" /> {{ t('pdf.soloParrafos') }}</label>
      </div>
      <div class="fila cache">
        <button type="button" class="fantasma" :disabled="progreso !== null" @click="vaciar">
          <Icono nombre="papelera" />{{ t('pdf.vaciarCache') }}
        </button>
        <span v-if="cache" class="pequeno" :class="cache === 'vaciada' ? 'ok' : 'error'" role="status">
          {{ t(cache === 'vaciada' ? 'pdf.cacheVaciada' : 'pdf.cacheError') }}
        </span>
      </div>
    </fieldset>

    <div class="barra-accion">
      <button type="button" class="principal grande" :disabled="!entrada || progreso !== null" @click="generar">
        <Icono nombre="biblia" />{{ t('pdf.generar') }}
      </button>
      <button v-if="salida" type="button" @click="descargar(salida.datos, salida.nombre, TIPO_PDF)">
        <Icono nombre="descargar" />{{ t('generar.descargar', { nombre: salida.nombre }) }}
      </button>
      <div v-if="progreso" class="progreso" role="status">
        <progress :value="porcentaje" max="100"></progress>
        <span class="suave pequeno">{{ t(`pdf.fase.${progreso.fase}`) }} · {{ progreso.hechas }} / {{ progreso.total }}</span>
      </div>
    </div>
    <div v-if="error" class="alerta error" role="alert">
      <Icono nombre="alerta" />
      {{ error.codigo ? t(`pdf.errores.${error.codigo}`) : t('pdf.error', { error: error.mensaje }) }}
    </div>

    <section v-if="salida" class="tarjeta">
      <h3 class="tarjeta-titulo"><Icono nombre="check" />{{ t('pdf.resultado') }}</h3>
      <div class="cifras">
        <div v-for="c in cifras" :key="c.titulo" class="cifra">
          <span class="valor">{{ c.valor }}</span>
          <span class="nombre">{{ t(c.titulo) }}</span>
          <span v-if="c.detalle" class="suave pequeno">{{ c.detalle }}</span>
        </div>
      </div>
      <div v-for="l in listas" :key="l.titulo" class="alerta aviso lista">
        <Icono nombre="alerta" />
        <div>
          <p>{{ t(l.titulo) }}</p>
          <ul>
            <li v-for="c in l.citas" :key="c">{{ c }}</li>
          </ul>
        </div>
      </div>
    </section>
  </section>
</template>

<style scoped>
.opciones {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
.cache {
  margin-top: 0.8rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--borde);
}
.progreso {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.cifras {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: 0.6rem;
}
.cifra {
  display: flex;
  flex-direction: column;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
}
.valor {
  font-size: 1.6rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--acento);
  line-height: 1.2;
}
.nombre {
  font-size: 0.85rem;
  font-weight: 600;
}
.lista {
  margin-top: 0.8rem;
}
</style>
