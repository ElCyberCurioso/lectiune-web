<script setup lang="ts">
// Panel de la Fase 0 (se abre con ?diag): repite en el navegador real las
// pruebas de viabilidad (descarga bíblica, motor PDF y plantilla Word).
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { PaqueteDocx } from '../docx/paquete.ts'
import { parrafosParaSustituir, textoParrafo } from '../docx/parrafos.ts'
import { sustituirTagsParrafo } from '../docx/tags.ts'
import { primerHijoW } from '../docx/xml.ts'

const { t } = useI18n()

type Estado = { estado: 'pendiente' | 'probando' | 'ok' | 'error'; detalle: string }
const res = reactive<Record<'biblia' | 'mupdf' | 'docx', Estado>>({
  biblia: { estado: 'pendiente', detalle: '' },
  mupdf: { estado: 'pendiente', detalle: '' },
  docx: { estado: 'pendiente', detalle: '' },
})

async function ejecutar(clave: keyof typeof res, prueba: () => Promise<[boolean, string]>) {
  res[clave] = { estado: 'probando', detalle: '' }
  try {
    const [ok, detalle] = await prueba()
    res[clave] = { estado: ok ? 'ok' : 'error', detalle }
  } catch (e) {
    res[clave] = { estado: 'error', detalle: String(e) }
  }
}

const probarBiblia = () =>
  ejecutar('biblia', async () => {
    const t0 = performance.now()
    const r = await fetch('https://biblia.resursecrestine.ro/ioan/3')
    const html = await r.text()
    const dom = new DOMParser().parseFromString(html, 'text/html')
    const versos = dom.querySelectorAll('li.verset')
    const v16 = dom.querySelector('#verset_ioan_3_16')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    return [versos.length > 0, `HTTP ${r.status} · ${versos.length} versículos · ${Math.round(performance.now() - t0)} ms · ${v16.slice(0, 70)}…`]
  })

const probarMupdf = () =>
  ejecutar('mupdf', () => {
    const w = new Worker(new URL('./prueba-mupdf.worker.ts', import.meta.url), { type: 'module' })
    return new Promise<[boolean, string]>((resolver) => {
      w.onmessage = (e) => {
        resolver([e.data.ok, e.data.detalle])
        w.terminate()
      }
      w.onerror = (e) => {
        resolver([false, e.message])
        w.terminate()
      }
      w.postMessage(null)
    })
  })

const probarDocx = () =>
  ejecutar('docx', async () => {
    const r = await fetch(`${import.meta.env.BASE_URL}plantillas/plantillaStudiu.docx`)
    const paquete = await PaqueteDocx.abrir(await r.arrayBuffer())
    const doc = await paquete.xml('word/document.xml')
    const parrafos = parrafosParaSustituir(primerHijoW(doc.documentElement!, 'body')!)
    const reemplazos = Object.fromEntries([1, 2, 3, 4, 5].map((k) => [`<preguntaDiaria${k}>`, `Întrebarea ${k} ș ț`]))
    for (const p of parrafos) sustituirTagsParrafo(p, reemplazos)
    const quedan = parrafos.map(textoParrafo).join('\n').match(/<preguntaDiaria\d>/g)?.length ?? 0
    const bytes = await paquete.generar()
    return [quedan === 0, `${bytes.length} B generados · tags sin sustituir: ${quedan}`]
  })

const pruebas = [
  { clave: 'biblia', etiqueta: 'diag.biblia', fn: probarBiblia },
  { clave: 'mupdf', etiqueta: 'diag.mupdf', fn: probarMupdf },
  { clave: 'docx', etiqueta: 'diag.docx', fn: probarDocx },
] as const
</script>

<template>
  <section>
    <h2>{{ t('diag.titulo') }}</h2>
    <ul class="pruebas">
      <li v-for="p in pruebas" :key="p.clave">
        <button :disabled="res[p.clave].estado === 'probando'" @click="p.fn">{{ t(p.etiqueta) }}</button>
        <span :class="['estado', res[p.clave].estado]" :data-prueba="p.clave">
          <template v-if="res[p.clave].estado === 'probando'">{{ t('diag.probando') }}</template>
          <template v-else-if="res[p.clave].estado === 'ok'">{{ t('diag.ok') }}</template>
          <template v-else-if="res[p.clave].estado === 'error'">{{ t('diag.error') }}</template>
        </span>
        <small>{{ res[p.clave].detalle }}</small>
      </li>
    </ul>
  </section>
</template>

<style scoped>
h2 {
  margin-top: 0;
  font-size: 1.05rem;
}
.pruebas {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 0.75rem;
}
.pruebas li {
  display: grid;
  grid-template-columns: 22rem 6rem 1fr;
  gap: 0.75rem;
  align-items: center;
}
.estado.ok {
  color: var(--ok);
  font-weight: 600;
}
.estado.error {
  color: var(--error);
  font-weight: 600;
}
small {
  color: var(--texto-suave);
  overflow-wrap: anywhere;
}
</style>
