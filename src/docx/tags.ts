// Sustitución de <tags> conservando el formato de los runs (puerto de
// generador.sustituir_tags_parrafo).
import type { Element } from '@xmldom/xmldom'
import { ponerTextoRun, runs, textoParrafo, textoRun } from './parrafos.ts'

export type Reemplazos = Record<string, string | number>

/**
 * 1. Si el tag cabe en un run, se sustituye ahí (se conserva el formato).
 * 2. Si Word lo partió entre varios runs (p. ej. "<preguntaDiaria" + "1>"),
 *    se une todo el texto en el primer run y se vacían los demás.
 */
export function sustituirTagsParrafo(p: Element, reemplazos: Reemplazos): void {
  if (runs(p).length === 0) return

  for (const [tag, valor] of Object.entries(reemplazos)) {
    if (!textoParrafo(p).includes(tag)) continue
    const nuevo = String(valor)

    let encontrado = false
    for (const r of runs(p)) {
      const t = textoRun(r)
      if (t.includes(tag)) {
        ponerTextoRun(r, t.split(tag).join(nuevo))
        encontrado = true
      }
    }
    if (encontrado) continue

    const lista = runs(p)
    const completo = lista.map(textoRun).join('')
    if (completo.includes(tag)) {
      ponerTextoRun(lista[0], completo.split(tag).join(nuevo))
      for (const r of lista.slice(1)) ponerTextoRun(r, '')
    }
  }
}
