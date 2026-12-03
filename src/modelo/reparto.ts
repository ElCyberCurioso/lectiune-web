// Pegado inteligente: reparte un bloque de texto (de la guía o pegado) entre los campos de un día
import type { Elemento } from './contenido.ts'

/** Párrafo con su número si empieza por "3. " (las preguntas de la guía van numeradas). */
export interface Parrafo {
  texto: string
  pregunta: boolean
  /** Subtítulo del día (primer párrafo corto y sin punto): no se reparte */
  titulo: boolean
}

const RE_NUMERO = /^\s*\d{1,3}\s*[.)]\s+/
// Guion de división de palabra a final de línea (no la raya "–")
const RE_GUION_FINAL = /\p{L}-$/u

/**
 * Une las líneas de cada párrafo (separados por líneas en blanco) y marca las preguntas:
 * las numeradas ("3. …") o, si no hay ninguna numerada, las que acaban en "?".
 */
export function parrafosDeTexto(texto: string): Parrafo[] {
  const res: (Parrafo & { numerada: boolean })[] = []
  for (const bloque of texto.replace(/\r\n?/g, '\n').split(/\n[ \t ]*\n/)) {
    let unido = ''
    for (const crudo of bloque.split('\n')) {
      const linea = crudo.replace(/[ \t ]+/g, ' ').trim()
      if (!linea) continue
      unido = !unido ? linea : RE_GUION_FINAL.test(unido) ? unido + linea : `${unido} ${linea}`
    }
    if (!unido) continue
    const numerada = RE_NUMERO.test(unido)
    const titulo = !res.length && unido.length <= 90 && !/[.?!:;,”"»]$/.test(unido)
    res.push({ texto: numerada ? unido.replace(RE_NUMERO, '') : unido, pregunta: false, titulo, numerada })
  }
  const hayNumeradas = res.some((p) => p.numerada)
  return res.map(({ numerada, ...p }) => ({
    ...p,
    pregunta: !p.titulo && (hayNumeradas ? numerada : p.texto.endsWith('?')),
  }))
}

export interface Asignacion {
  tag: string
  tipo: 'texto' | 'conclusion' | 'pregunta'
  valor: string
  /** El campo ya tiene texto */
  ocupado: boolean
}

/**
 * Preguntas → campos de pregunta, en orden. El resto → textos y conclusión, en orden;
 * el último de ellos recibe lo que sobre.
 */
export function repartirTexto(parrafos: Parrafo[], elementos: Elemento[], campos: Record<string, string>): Asignacion[] {
  parrafos = parrafos.filter((p) => !p.titulo)
  const preguntas = parrafos.filter((p) => p.pregunta).map((p) => p.texto)
  const resto = parrafos.filter((p) => !p.pregunta).map((p) => p.texto)
  const destinosPregunta = elementos.filter((e): e is Extract<Elemento, { tipo: 'pregunta' }> => e.tipo === 'pregunta')
  const destinosTexto = elementos.filter(
    (e): e is Extract<Elemento, { tipo: 'texto' | 'conclusion' }> => e.tipo === 'texto' || e.tipo === 'conclusion',
  )
  const res: Asignacion[] = []
  const ocupado = (tag: string) => Boolean((campos[tag] ?? '').trim())

  destinosPregunta.forEach((e, i) => {
    if (i < preguntas.length) res.push({ tag: e.tag, tipo: 'pregunta', valor: preguntas[i], ocupado: ocupado(e.tag) })
  })
  // Sin campos de pregunta, las preguntas sobrantes se quedan en el texto
  const sobrantes = preguntas.slice(destinosPregunta.length)
  const textos = destinosPregunta.length ? resto : parrafos.map((p) => p.texto)
  if (destinosPregunta.length && sobrantes.length) textos.push(...sobrantes)
  destinosTexto.forEach((e, i) => {
    if (i >= textos.length) return
    const ultimo = i === destinosTexto.length - 1
    const valor = ultimo ? textos.slice(i).join('\n') : textos[i]
    res.push({ tag: e.tag, tipo: e.tipo, valor, ocupado: ocupado(e.tag) })
  })
  // Orden del día
  const orden = new Map(elementos.flatMap((e) => (e.tipo === 'biblico' ? [] : [e.tag])).map((tag, i) => [tag, i]))
  return res.sort((a, b) => (orden.get(a.tag) ?? 0) - (orden.get(b.tag) ?? 0))
}
