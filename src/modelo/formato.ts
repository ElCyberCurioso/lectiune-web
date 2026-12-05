// Negrita y cursiva dentro de un campo, con marcas como en Markdown: **negrita**, *cursiva*,
// ***las dos***. Las marcas van por parejas dentro de cada párrafo (línea); una suelta (p. ej. el
// asterisco de una nota) se queda como texto.

export interface Trozo {
  texto: string
  negrita: boolean
  cursiva: boolean
}

export type Marca = '**' | '*'

/** Separa el texto en trozos de texto y marcas válidas (las que tienen pareja). */
function fichas(linea: string): (string | { marca: Marca })[] {
  const partes = linea.split(/(\*\*|\*)/)
  const posiciones: Record<Marca, number[]> = { '**': [], '*': [] }
  partes.forEach((p, i) => {
    if (p === '**' || p === '*') posiciones[p].push(i)
  })
  const validas = new Set<number>()
  for (const lista of Object.values(posiciones)) {
    for (let k = 0; k + 1 < lista.length; k += 2) validas.add(lista[k]).add(lista[k + 1])
  }
  return partes.map((p, i) => (validas.has(i) ? { marca: p as Marca } : p)).filter((p) => p !== '')
}

/** Trozos con su formato (las marcas desaparecen). Sin marcas: un solo trozo. */
export function trozosFormato(texto: string): Trozo[] {
  const res: Trozo[] = []
  for (const [n, linea] of texto.split('\n').entries()) {
    if (n) res.push({ texto: '\n', negrita: false, cursiva: false })
    let negrita = false
    let cursiva = false
    for (const f of fichas(linea)) {
      if (typeof f === 'string') {
        const ultimo = res[res.length - 1]
        if (ultimo && ultimo.negrita === negrita && ultimo.cursiva === cursiva) ultimo.texto += f
        else res.push({ texto: f, negrita, cursiva })
      } else if (f.marca === '**') negrita = !negrita
      else cursiva = !cursiva
    }
  }
  // Une los saltos de línea con el trozo vecino del mismo formato
  const unidos: Trozo[] = []
  for (const t of res) {
    const u = unidos[unidos.length - 1]
    if (u && u.negrita === t.negrita && u.cursiva === t.cursiva) u.texto += t.texto
    else unidos.push({ ...t })
  }
  return unidos.length ? unidos : [{ texto: '', negrita: false, cursiva: false }]
}

export const tieneFormato = (texto: string): boolean => trozosFormato(texto).some((t) => t.negrita || t.cursiva)

/** El texto sin las marcas de formato. */
export const sinFormato = (texto: string): string => trozosFormato(texto).map((t) => t.texto).join('')

// En los marcadores que se sustituyen dentro de un run, las marcas viajan como caracteres de uso
// privado (no aparecen en las plantillas) y luego el run se parte por ellos
export const CENTINELA_NEGRITA = ''
export const CENTINELA_CURSIVA = ''

/** Texto con las marcas válidas cambiadas por centinelas. */
export function conCentinelas(texto: string): string {
  return texto
    .split('\n')
    .map((linea) =>
      fichas(linea)
        .map((f) => (typeof f === 'string' ? f : f.marca === '**' ? CENTINELA_NEGRITA : CENTINELA_CURSIVA))
        .join(''),
    )
    .join('\n')
}

/** Trozos de un texto con centinelas (el formato que traiga el run se respeta aparte). */
export function trozosCentinelas(texto: string): Trozo[] {
  const res: Trozo[] = []
  let negrita = false
  let cursiva = false
  for (const p of texto.split(/([])/)) {
    if (p === CENTINELA_NEGRITA) negrita = !negrita
    else if (p === CENTINELA_CURSIVA) cursiva = !cursiva
    else if (p) res.push({ texto: p, negrita, cursiva })
  }
  return res
}

/**
 * Pone o quita una marca alrededor de [inicio, fin) de `texto`. Cada línea seleccionada se marca
 * por separado y los espacios de los bordes quedan fuera. Devuelve el texto y la nueva selección.
 */
export function alternarMarca(
  texto: string,
  inicio: number,
  fin: number,
  marca: Marca,
): { texto: string; inicio: number; fin: number } {
  const m = marca.length
  // Ya marcado justo por fuera de la selección: se quita
  const antes = texto.slice(Math.max(0, inicio - m), inicio)
  const despues = texto.slice(fin, fin + m)
  const otra = (i: number) => texto[i] === '*'
  if (antes === marca && despues === marca && (marca === '**' || (!otra(inicio - 2) && !otra(fin + 1)))) {
    return {
      texto: texto.slice(0, inicio - m) + texto.slice(inicio, fin) + texto.slice(fin + m),
      inicio: inicio - m,
      fin: fin - m,
    }
  }
  if (inicio === fin) {
    return { texto: texto.slice(0, inicio) + marca + marca + texto.slice(fin), inicio: inicio + m, fin: inicio + m }
  }
  const sel = texto.slice(inicio, fin)
  // Una sola línea sin espacios en los bordes: la selección sigue en el texto (otro clic la quita)
  if (!sel.includes('\n') && sel.trim() === sel) {
    return { texto: texto.slice(0, inicio) + marca + sel + marca + texto.slice(fin), inicio: inicio + m, fin: fin + m }
  }
  const marcado = sel
    .split('\n')
    .map((linea) => {
      const r = /^(\s*)(.*?)(\s*)$/s.exec(linea)!
      return r[2] ? `${r[1]}${marca}${r[2]}${marca}${r[3]}` : linea
    })
    .join('\n')
  return { texto: texto.slice(0, inicio) + marcado + texto.slice(fin), inicio, fin: inicio + marcado.length }
}
