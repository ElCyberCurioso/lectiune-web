// Unión de líneas partidas (de la guía o de texto copiado de un PDF): guiones de corte y párrafos

/** Espacios, tabuladores y guiones blandos fuera; espacios simples. */
export const limpiar = (s: string) => s.replace(/­/g, '').replace(/[\s ]+/g, ' ').trim()

/** Palabras que van tras un guion de verdad ("într-o", "s-a", "ne-am"): el guion se queda. */
const CLITICOS = new Set([
  'a', 'ai', 'al', 'am', 'au', 'ați', 'i', 'il', 'l', 'le', 'lea', 'mi', 'ne', 'o', 's', 'se', 'și',
  'ți', 'te', 'un', 'una', 'ul', 'urile', 'v', 'vă', 'va', 'și-a', 'și-au', 'i-a', 'l-a', 'ne-a',
])

/**
 * Palabras del propio texto: las que aparecen enteras y las que llevan guion dentro de una
 * línea. Sirven para decidir los cortes dudosos ("evenimen-" + "te" frente a "gândește-" + "te").
 */
export interface Vocabulario {
  palabras: Set<string>
  compuestas: Set<string>
}

export function vocabulario(textos: Iterable<string>): Vocabulario {
  const palabras = new Set<string>()
  const compuestas = new Set<string>()
  for (const t of textos) {
    for (const m of t.replace(/­/g, '').matchAll(/\p{L}+(?:-\p{L}+)*/gu)) {
      const w = m[0].toLowerCase()
      if (w.includes('-')) {
        compuestas.add(w)
        for (const p of w.split('-')) palabras.add(p)
      } else palabras.add(w)
    }
  }
  return { palabras, compuestas }
}

/** ¿El guion entre `antes` (final de línea) y `despues` (inicio de la siguiente) es de corte? */
export function guionDeCorte(antes: string, despues: string, voc?: Vocabulario): boolean {
  if (!despues) return false
  if (voc) {
    const unida = voc.palabras.has(`${antes}${despues}`.toLowerCase())
    const compuesta = voc.compuestas.has(`${antes}-${despues}`.toLowerCase())
    if (unida !== compuesta) return unida
  }
  return antes.length >= 2 && despues === despues.toLowerCase() && !CLITICOS.has(despues)
}

/**
 * Une las líneas de un párrafo. Un guion a final de línea parte la palabra ("descope-" + "rit")
 * y se quita, salvo en los guiones propios del rumano ("într-" + "o", "s-" + "a").
 */
export function unirLineas(lineas: string[], voc?: Vocabulario): string {
  let res = ''
  // La línea anterior acababa en guion blando (U+00AD): la palabra sigue sin más
  let blando = false
  for (const crudo of lineas) {
    const linea = limpiar(crudo)
    if (!linea) continue
    const anteriorBlando = blando
    blando = /­\s*$/.test(crudo)
    if (!res) {
      res = linea
      continue
    }
    const corte = /(\p{L}+)[-‐]$/u.exec(res)
    if (anteriorBlando || /^[,.;:!?)\]”»/]/.test(linea)) {
      res += linea
    } else if (corte) {
      const siguiente = /^\p{L}+/u.exec(linea)?.[0] ?? ''
      res = guionDeCorte(corte[1], siguiente, voc) ? res.slice(0, -1) + linea : res + linea
    } else {
      res = `${res} ${linea}`
    }
  }
  return res
}

/** Fin de párrafo: acaba en punto, interrogación, cierre de comillas… */
const RE_FIN = /[.!?:…;"”»)]$/

/**
 * Párrafos de un bloque de texto copiado (sin líneas en blanco entre párrafos). Empieza uno
 * nuevo en una línea con sangría (tabulador o varios espacios) o tras una línea claramente más
 * corta que las demás que acaba en punto. Si el texto ya va un párrafo por línea, se respeta.
 */
export function parrafosDeLineas(crudas: string[], voc?: Vocabulario): string[] {
  const lineas = crudas.filter((l) => limpiar(l))
  if (!lineas.length) return []
  const largo = lineas.map((l) => limpiar(l).length)
  const max = Math.max(...largo)
  // Texto partido en renglones (copiado de un PDF): varias líneas largas
  const partido = lineas.length >= 3 && max >= 40
  const grupos: string[][] = []
  lineas.forEach((l, i) => {
    const previa = i > 0 ? limpiar(lineas[i - 1]) : ''
    const sangria = /^(\t|\s{2,})\S/.test(l.replace(/ /g, ' '))
    const finCorto = partido && RE_FIN.test(previa) && largo[i - 1] < max * 0.75
    const numerada = /^\s*\d{1,3}\s*[.)]\s/.test(l) && RE_FIN.test(previa)
    const nuevo = i === 0 || sangria || finCorto || numerada || (!partido && RE_FIN.test(previa))
    if (nuevo) grupos.push([l])
    else grupos.at(-1)!.push(l)
  })
  return grupos.map((g) => unirLineas(g, voc)).filter(Boolean)
}

/**
 * Texto pegado en un campo: líneas unidas, guiones de corte fuera y un párrafo por línea
 * (las líneas en blanco también separan párrafos).
 */
export function textoPegado(texto: string): string {
  const voc = vocabulario([texto])
  return texto
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t ]*\n/)
    .flatMap((b) => parrafosDeLineas(b.split('\n'), voc))
    .join('\n')
}
