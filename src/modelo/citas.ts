// Citas bíblicas escritas en los campos: para rellenar huecos y precargar capítulos
import { nombreDeSlug, parsearReferenciaBiblica, slugDeNombre } from '../biblia/referencia.ts'
import { clave, detectarEnTexto, etiqueta, type Referencia } from '../pdf/referencias.ts'
import { contenidoLeccion } from './contenido.ts'
import { sinFormato } from './formato.ts'
import type { Dia } from './estructura.ts'
import type { Leccion } from './tipos.ts'

export interface Cita extends Referencia {
  /** "Ioan 3:16" */
  texto: string
}

/** Citas con versículos (no capítulos enteros) en los campos de un día, en orden y sin repetir. */
export function citasDia(l: Leccion, dia: Dia): Cita[] {
  const vistos = new Set<string>()
  const res: Cita[] = []
  const bloque = contenidoLeccion(l).find((d) => d.dia === dia)
  for (const e of bloque?.elementos ?? []) {
    if (e.tipo === 'biblico') continue
    for (const a of detectarEnTexto(sinFormato(l.campos_plan[e.tag] ?? ''))) {
      const r = a.referencia
      if (!r.rango || vistos.has(clave(r))) continue
      vistos.add(clave(r))
      res.push({ ...r, texto: etiqueta(r) })
    }
  }
  return res
}

/** Reparto: cada hueco vacío recibe la siguiente cita aún no usada en la lección. */
export function repartirCitas(l: Leccion, tags: string[], citas: Cita[]): { tag: string; cita: Cita }[] {
  const usadas = new Set(
    Object.values(l.textos_biblicos)
      .filter((t) => t?.texto?.trim())
      .map((t) => `${slugDeNombre(t.libro)}|${Number(t.capitulo)}|${t.rango}`),
  )
  const libres = citas.filter((c) => !usadas.has(clave(c)))
  const res: { tag: string; cita: Cita }[] = []
  for (const tag of tags) {
    if (l.textos_biblicos[tag]?.texto?.trim()) continue
    const cita = libres.shift()
    if (!cita) break
    res.push({ tag, cita })
  }
  return res
}

export const libroDeCita = (c: Referencia): string => nombreDeSlug(c.slug)

/** Capítulos ("slug|capítulo") que usa el proyecto: huecos, versículo de la lección y citas de los textos. */
export function capitulosProyecto(lecciones: Leccion[]): { slug: string; capitulo: number }[] {
  const mapa = new Map<string, { slug: string; capitulo: number }>()
  const anadir = (slug: string, capitulo: number) => {
    if (slug && capitulo > 0) mapa.set(`${slug}|${capitulo}`, { slug, capitulo })
  }
  for (const l of lecciones) {
    for (const t of Object.values(l.textos_biblicos)) if (t) anadir(slugDeNombre(t.libro), Number(t.capitulo))
    const ref = parsearReferenciaBiblica(l.campos_plan.referencia ?? '')
    if (ref) anadir(ref.slug, Number(ref.capitulo))
    for (const valor of Object.values(l.campos_plan)) {
      for (const a of detectarEnTexto(sinFormato(valor ?? ''))) if (a.referencia.rango) anadir(a.referencia.slug, a.referencia.capitulo)
    }
  }
  return [...mapa.values()]
}
