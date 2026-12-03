// Qué se edita en la pestaña 4 (port de _render_dia y rellenar_datos_prueba_contenido)
import { DIAS_ORDEN, DIAS_SEMANA_LEGADO, tagsDia, type Dia } from './estructura.ts'
import { entero } from './python.ts'
import type { Leccion } from './tipos.ts'

export type Elemento =
  | { tipo: 'texto' | 'conclusion'; tag: string }
  /** `numero`: numeración corrida de la lección; null en las preguntas diarias */
  | { tipo: 'pregunta'; tag: string; numero: number | null }
  /** Textos que se rellenan buscando en la Biblia */
  | { tipo: 'biblico'; tags: string[] }

export interface DiaContenido {
  dia: Dia
  elementos: Elemento[]
}

/** Tags de texto que cuelgan de una pregunta o conclusión (solo con bloques y sin orden explícito). */
function gruposBiblicos(l: Leccion, dia: Dia): Map<string, number> {
  const cfg = l.dia_configs[dia]
  const grupos = new Map<string, number>()
  if (cfg.tag_order.length) return grupos
  let texto = 1
  cfg.bloques.forEach((b, i) => {
    if (b.tipo === 'texto') {
      texto++
    } else {
      for (let k = entero(b.num_textos ?? 0); k > 0; k--) grupos.set(`texto${dia}${texto++}`, i)
    }
  })
  return grupos
}

/** Elementos editables de cada día; los días sin ninguno no salen. */
export function contenidoLeccion(l: Leccion): DiaContenido[] {
  let pregunta = 0
  return DIAS_ORDEN.flatMap((dia) => {
    const cfg = l.dia_configs[dia]
    if (!cfg) return []
    const grupos = gruposBiblicos(l, dia)
    const elementos: Elemento[] = []
    let grupoAbierto: number | null = null
    for (const tag of tagsDia(cfg, dia)) {
      const esTexto = tag.startsWith('texto')
      if (!esTexto && !tag.startsWith('conclusion') && !tag.startsWith('pregunta')) continue
      // Con cita guardada el generador ignora el texto libre: se edita como bíblico
      const grupo = grupos.get(tag) ?? (esTexto && l.textos_biblicos[tag]?.libro ? -1 : null)
      if (grupo !== null) {
        const ultimo = elementos.at(-1)
        if (ultimo?.tipo === 'biblico' && grupoAbierto === grupo) ultimo.tags.push(tag)
        else elementos.push({ tipo: 'biblico', tags: [tag] })
        grupoAbierto = grupo
        continue
      }
      if (tag.startsWith('pregunta')) {
        elementos.push({ tipo: 'pregunta', tag, numero: tag.startsWith('preguntaDiaria') ? null : ++pregunta })
      } else {
        elementos.push({ tipo: esTexto ? 'texto' : 'conclusion', tag })
      }
    }
    return elementos.length ? [{ dia, elementos }] : []
  })
}

/** "Cargar datos de prueba" (solo con ?dev): rellena lo vacío, sin tocar los huecos bíblicos. */
export function rellenarPrueba(lecciones: Leccion[]): void {
  for (const l of lecciones) {
    for (const { dia, elementos } of contenidoLeccion(l)) {
      for (const e of elementos) {
        if (e.tipo === 'biblico' || l.campos_plan[e.tag]) continue
        const valor = `${e.tag} — ${dia} (prueba). `
        l.campos_plan[e.tag] = e.tipo === 'texto' ? valor.repeat(4) : valor.trim()
      }
    }
  }
}

/** "Cargar datos de prueba" de la pestaña 2 (solo con ?dev): campos antiguos vacíos. */
export function rellenarPruebaLegado(lecciones: Leccion[]): void {
  for (const l of lecciones) {
    l.titulo_estudio ||= 'Título Estudio Prueba'
    l.versiculo ||= 'Versículo Prueba'
    l.referencia ||= 'Ref 1:1'
    l.texto_sabado ||= 'Texto Sábado Prueba '.repeat(5)
    l.texto_viernes ||= 'Texto Viernes Prueba '.repeat(5)
    for (let i = 0; i < 5; i++) l.preguntas[i] ||= `Pregunta viernes ${i + 1}`
    for (const dia of DIAS_SEMANA_LEGADO) {
      const d = l.dias_semana[dia]
      d.titulo ||= `Título ${dia}`
      d.texto1 ||= `Texto 1 ${dia} `.repeat(3)
      d.texto2 ||= `Texto 2 ${dia} `.repeat(2)
      d.conclusion ||= `Conclusión ${dia}`
    }
  }
}
