<script setup lang="ts">
// Importar desde la guía: propuesta revisable de estructura, campos y textos bíblicos de cada día.
// Se aplica de una vez (un solo paso de deshacer), tras descargar los textos bíblicos marcados.
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { obtenerCapitulo, textoVersiculos } from '../biblia/cliente.ts'
import { bloquesEditor } from '../modelo/disenador.ts'
import { tagsDia } from '../modelo/estructura.ts'
import {
  CLAVE_MEMORAT, aplicarPlanes, claveEstructura, claveHueco, descargarTextos, descargasDe, planificar, seleccionInicial,
  type PlanDia, type PlanLeccion,
} from '../modelo/importacion.ts'
import { useGuiaStore } from '../stores/guia.ts'
import { useProyectoStore } from '../stores/proyecto.ts'
import Icono from './Icono.vue'

const props = defineProps<{ indice: number }>()
const emit = defineEmits<{ cerrar: []; aplicado: [resumen: { campos: number; textos: number; fallos: number }] }>()
const { t } = useI18n()
const store = useProyectoStore()
const guia = useGuiaStore()
const dialogo = useTemplateRef<HTMLDialogElement>('dialogo')

const alcance = ref<'leccion' | 'todas'>('leccion')
const planes = computed<PlanLeccion[]>(() => {
  const indices = alcance.value === 'leccion' ? [props.indice] : store.proyecto.lecciones.map((_, i) => i)
  return indices.flatMap((i) => {
    const g = guia.estructuradaDe(i)
    const l = store.proyecto.lecciones[i]
    return g && l ? [planificar(l, i, g)] : []
  })
})

const seleccion = ref(new Set<string>())
const soloVacio = () => (seleccion.value = seleccionInicial(planes.value))
watch(planes, soloVacio, { immediate: true })

const clave = (p: PlanLeccion, c: string) => `${p.indice}|${c}`
const marcado = (p: PlanLeccion, c: string) => seleccion.value.has(clave(p, c))
function alternar(p: PlanLeccion, c: string) {
  const s = new Set(seleccion.value)
  if (!s.delete(clave(p, c))) s.add(clave(p, c))
  seleccion.value = s
}

/** Claves del contenido de un día (sin la estructura). */
const clavesDia = (d: PlanDia) => [...d.campos.map((c) => c.tag), ...d.huecos.map((h) => claveHueco(h.tag))]

function clavesPlan(p: PlanLeccion): string[] {
  return [
    ...(p.titulo ? [p.titulo.tag] : []),
    ...(p.memorat ? [CLAVE_MEMORAT] : []),
    ...p.dias.flatMap((d) => [...(d.cambia ? [claveEstructura(d.dia)] : []), ...clavesDia(d)]),
  ]
}
function marcarTodo() {
  seleccion.value = new Set(planes.value.flatMap((p) => clavesPlan(p).map((c) => clave(p, c))))
}
function desmarcarTodo() {
  seleccion.value = new Set()
}

/** El contenido del día solo se aplica sin cambio de estructura o con la nueva marcada. */
const diaActivo = (p: PlanLeccion, d: PlanDia) => !d.cambia || marcado(p, claveEstructura(d.dia))

/** Día entero (estructura y contenido) marcado o no. */
function alternarDia(p: PlanLeccion, d: PlanDia, valor: boolean) {
  const s = new Set(seleccion.value)
  for (const c of [...(d.cambia ? [claveEstructura(d.dia)] : []), ...clavesDia(d)]) {
    if (valor) s.add(clave(p, c))
    else s.delete(clave(p, c))
  }
  seleccion.value = s
}
const diaMarcado = (p: PlanLeccion, d: PlanDia) =>
  [...(d.cambia ? [claveEstructura(d.dia)] : []), ...clavesDia(d)].every((c) => marcado(p, c))
const diaVacio = (d: PlanDia) => !d.cambia && !d.campos.length && !d.huecos.length

/** Lo que de verdad se aplicará (los campos de un día con la estructura sin marcar no cuentan). */
const resumen = computed(() => {
  let campos = 0
  for (const p of planes.value) {
    if (p.titulo && marcado(p, p.titulo.tag)) campos++
    if (p.memorat && marcado(p, CLAVE_MEMORAT)) campos++
    for (const d of p.dias) {
      if (d.cambia && marcado(p, claveEstructura(d.dia))) campos++
      if (diaActivo(p, d)) campos += d.campos.filter((c) => marcado(p, c.tag)).length
    }
  }
  return { campos, textos: descargasDe(planes.value, seleccion.value).length }
})

function estructuraTexto(d: PlanDia): string {
  const bloques = bloquesEditor(d.config, d.dia)
  const n = (tipo: string) => bloques.filter((b) => b.tipo === tipo).length
  return t('importar.estructuraDe', {
    t: n('texto'),
    p: n('pregunta') || Number(d.config.num_preguntas) || 0,
    c: n('conclusion'),
    h: bloques.reduce((s, b) => s + b.num_textos, 0),
  })
}

type Item = { clase: 'campo'; c: PlanDia['campos'][number] } | { clase: 'hueco'; h: PlanDia['huecos'][number] }
/** Campos y textos bíblicos en el orden de la estructura: cada hueco, detrás de su pregunta. */
function items(d: PlanDia): Item[] {
  const orden = tagsDia(d.config, d.dia)
  const pos = (tag: string) => (orden.indexOf(tag) + 1 || orden.length + 1)
  return [
    ...d.campos.map((c) => ({ clase: 'campo' as const, c, p: pos(c.tag) })),
    ...d.huecos.map((h) => ({ clase: 'hueco' as const, h, p: pos(h.tag) })),
  ].sort((a, b) => a.p - b.p)
}

const extracto =(s: string) => (s.length > 220 ? `${s.slice(0, 220)}…` : s)

const descarga = ref<{ hechas: number; fallos: number; total: number } | null>(null)
async function aplicar() {
  if (descarga.value) return
  const sel = seleccion.value
  const lista = descargasDe(planes.value, sel)
  descarga.value = { hechas: 0, fallos: 0, total: lista.length }
  const { textos, fallos } = await descargarTextos(lista, obtenerCapitulo, textoVersiculos, (hechas, f) => {
    descarga.value = { hechas, fallos: f, total: lista.length }
  })
  const campos = resumen.value.campos
  aplicarPlanes(store.proyecto.lecciones, planes.value, sel, textos)
  emit('aplicado', { campos, textos: textos.length, fallos })
  dialogo.value?.close()
}

onMounted(() => dialogo.value?.showModal())
</script>

<template>
  <dialog ref="dialogo" class="importar" @close="emit('cerrar')" @cancel="descarga && $event.preventDefault()">
    <form method="dialog" class="pila" @submit.prevent="aplicar">
      <header class="fila cabecera">
        <h3><Icono nombre="rayo" />{{ t('importar.titulo') }}</h3>
        <button type="button" class="fantasma icono" :aria-label="t('comun.cerrar')" :disabled="descarga !== null" @click="dialogo?.close()">
          <Icono nombre="cerrar" />
        </button>
      </header>
      <p class="suave pequeno">{{ t('importar.ayuda') }}</p>

      <div class="fila opciones">
        <label class="fila"><input v-model="alcance" type="radio" value="leccion" />{{ t('importar.estaLeccion', { n: indice + 1 }) }}</label>
        <label class="fila"><input v-model="alcance" type="radio" value="todas" />{{ t('importar.todas') }}</label>
        <span class="separador"></span>
        <button type="button" class="fantasma pequeno" @click="soloVacio">{{ t('importar.soloVacio') }}</button>
        <button type="button" class="fantasma pequeno" @click="marcarTodo">{{ t('importar.marcarTodo') }}</button>
        <button type="button" class="fantasma pequeno" @click="desmarcarTodo">{{ t('importar.desmarcar') }}</button>
      </div>

      <div class="lista pila">
        <p v-if="!planes.length" class="alerta"><Icono nombre="info" />{{ t('importar.sinGuia') }}</p>
        <details v-for="p in planes" :key="p.indice" class="leccion" :open="planes.length === 1">
          <summary>
            <strong>{{ t('importar.leccion', { n: p.indice + 1 }) }}</strong>
            <span class="suave">{{ p.titulo?.valor ?? store.proyecto.lecciones[p.indice]?.titulo_estudio }}</span>
          </summary>
          <div class="pila cuerpo">
            <label v-if="p.titulo" class="item titulo" :class="{ apagada: !marcado(p, p.titulo.tag) }">
              <input type="checkbox" :checked="marcado(p, p.titulo.tag)" @change="alternar(p, p.titulo.tag)" />
              <span class="pila">
                <span class="rotulo">{{ t('revision.tipo.tituloEstudio') }}
                  <span v-if="p.titulo.actual" class="aviso-ocupado" :title="p.titulo.actual">{{ t('reparto.ocupado') }}</span>
                </span>
                <span class="extracto">{{ p.titulo.valor }}</span>
              </span>
            </label>
            <label v-if="p.memorat" class="item versiculo" :class="{ apagada: !marcado(p, CLAVE_MEMORAT) }">
              <input type="checkbox" :checked="marcado(p, CLAVE_MEMORAT)" @change="alternar(p, CLAVE_MEMORAT)" />
              <span class="pila">
                <span class="rotulo">{{ t('revision.tipo.versiculo') }}
                  <span v-if="p.memorat.actual" class="aviso-ocupado" :title="p.memorat.actual">{{ t('reparto.ocupado') }}</span>
                </span>
                <span class="extracto"><Icono nombre="biblia" /> {{ p.memorat.texto }} · {{ t('importar.seDescarga') }}</span>
              </span>
            </label>

            <section v-for="d in p.dias" :key="d.dia" class="dia">
              <header class="fila cabecera-dia">
                <label v-if="!diaVacio(d)" class="fila">
                  <input type="checkbox" :checked="diaMarcado(p, d)" @change="alternarDia(p, d, ($event.target as HTMLInputElement).checked)" />
                  <strong>{{ t(`dias.${d.dia}`) }}</strong>
                </label>
                <strong v-else>{{ t(`dias.${d.dia}`) }}</strong>
                <span v-if="diaVacio(d)" class="suave pequeno">{{ t('importar.sinCambios') }}</span>
              </header>
              <p v-if="d.tablasOmitidas" class="suave pequeno"><Icono nombre="info" /> {{ t('importar.tablas', { n: d.tablasOmitidas }) }}</p>

              <label v-if="d.cambia" class="item estructura" :class="{ apagada: !marcado(p, claveEstructura(d.dia)) }">
                <input type="checkbox" :checked="marcado(p, claveEstructura(d.dia))" @change="alternar(p, claveEstructura(d.dia))" />
                <span class="pila">
                  <span class="rotulo">{{ t('importar.estructura') }}</span>
                  <span class="extracto">{{ estructuraTexto(d) }}</span>
                  <span v-if="d.conContenido" class="aviso-ocupado">{{ t('importar.conContenido') }}</span>
                </span>
              </label>
              <p v-if="d.cambia && !marcado(p, claveEstructura(d.dia)) && clavesDia(d).length" class="suave pequeno">
                {{ t('importar.sinEstructura') }}
              </p>

              <template v-for="it in items(d)" :key="it.clase === 'campo' ? it.c.tag : claveHueco(it.h.tag)">
                <label
                  v-if="it.clase === 'campo'"
                  class="item"
                  :class="[it.c.tipo, { apagada: !marcado(p, it.c.tag) || !diaActivo(p, d) }]"
                >
                  <input type="checkbox" :checked="marcado(p, it.c.tag)" :disabled="!diaActivo(p, d)" @change="alternar(p, it.c.tag)" />
                  <span class="pila">
                    <span class="rotulo">
                      {{ t(`revision.tipo.${it.c.tipo}`) }} <code>{{ it.c.tag }}</code>
                      <span v-if="it.c.actual.trim()" class="aviso-ocupado" :title="it.c.actual">{{ t('reparto.ocupado') }}</span>
                    </span>
                    <span class="extracto">{{ extracto(it.c.valor) }}</span>
                  </span>
                </label>
                <label v-else class="item biblico" :class="{ apagada: !marcado(p, claveHueco(it.h.tag)) || !diaActivo(p, d) }">
                  <input
                    type="checkbox"
                    :checked="marcado(p, claveHueco(it.h.tag))"
                    :disabled="!diaActivo(p, d)"
                    @change="alternar(p, claveHueco(it.h.tag))"
                  />
                  <span class="rotulo">
                    <Icono nombre="biblia" /> {{ it.h.texto }} <code>{{ it.h.tag }}</code>
                    <span v-if="it.h.ocupado" class="aviso-ocupado">{{ t('reparto.ocupado') }}</span>
                  </span>
                </label>
              </template>
            </section>
          </div>
        </details>
      </div>

      <footer class="fila">
        <button type="submit" class="principal" :disabled="descarga !== null || !(resumen.campos + resumen.textos)">
          <Icono nombre="check" />{{ t('importar.aplicar', { n: resumen.campos, b: resumen.textos }) }}
        </button>
        <button type="button" class="fantasma" :disabled="descarga !== null" @click="dialogo?.close()">{{ t('comun.cancelar') }}</button>
        <span v-if="descarga" class="fila" role="status">
          <span class="suave pequeno">{{ t('importar.descargando') }}</span>
          <progress :value="descarga.hechas + descarga.fallos" :max="descarga.total || 1"></progress>
          <span class="suave pequeno">{{ descarga.hechas + descarga.fallos }} / {{ descarga.total }}</span>
        </span>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.importar {
  width: min(60rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  padding: 1.25rem 1.4rem;
  border: 1px solid var(--borde);
  border-radius: var(--radio);
  background: var(--superficie);
  color: var(--texto);
  box-shadow: var(--sombra-2);
}
.importar::backdrop {
  background: rgb(10 14 22 / 0.45);
}
.importar > form {
  max-height: calc(100vh - 4.5rem);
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
.opciones {
  flex-wrap: wrap;
  gap: 0.75rem;
}
.opciones label {
  gap: 0.35rem;
}
.separador {
  flex: 1;
}
.lista {
  min-height: 8rem;
  overflow: auto;
  gap: 0.5rem;
}
.leccion {
  border: 1px solid var(--borde);
  border-radius: var(--radio-sm);
}
.leccion summary {
  display: flex;
  gap: 0.6rem;
  align-items: baseline;
  padding: 0.5rem 0.7rem;
  cursor: pointer;
}
.cuerpo {
  gap: 0.4rem;
  padding: 0 0.7rem 0.7rem;
}
.dia {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--borde);
}
.cabecera-dia {
  gap: 0.6rem;
}
.cabecera-dia label {
  gap: 0.4rem;
}
.item {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  padding: 0.35rem 0.5rem;
  border-left: 3px solid var(--borde);
  border-radius: var(--radio-sm);
  background: var(--superficie-2);
}
.item.pregunta {
  border-left-color: #3b6fd6;
}
.item.conclusion {
  border-left-color: #3f8a3a;
}
.item.texto {
  border-left-color: #c46a1c;
}
.item.estructura,
.item.titulo,
.item.versiculo {
  border-left-color: var(--acento);
}
.item.biblico {
  align-items: center;
  margin-left: 1.25rem;
  padding-block: 0.2rem;
}
.item.apagada {
  opacity: 0.55;
}
.item .pila {
  gap: 0.15rem;
  min-width: 0;
}
.rotulo {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--texto-suave);
}
.extracto {
  font-size: 0.85rem;
  white-space: pre-line;
}
.aviso-ocupado {
  margin-left: 0.3rem;
  color: var(--aviso);
  font-size: 0.8rem;
  font-weight: 500;
}
</style>
