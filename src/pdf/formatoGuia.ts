// Negrita y cursiva de la guía en el texto importado: el formato de cada carácter del PDF se
// lleva al texto ya limpio (sin guiones de corte ni saltos de línea) y se escribe con las marcas
// de los campos (**negrita**, *cursiva*; modelo/formato.ts).
//
// Solo se marca lo que se sale de la letra base del párrafo: en un párrafo normal, las palabras
// en cursiva; en una pregunta (seminegrita), las referencias en negrita; en la aplicación final
// (cursiva), lo que va en negrita.
import type { LineaPdf } from './pagina.ts'

const NEGRITA = 1
const CURSIVA = 2
/** Hasta dónde se busca en el PDF el siguiente carácter del texto limpio */
const VENTANA = 40

const esEspacio = (c: string) => /\s/.test(c)

/** Mismo carácter (los espacios, de cualquier tipo, son iguales entre sí). */
const igual = (a: string, b: string) => a === b || (esEspacio(a) && esEspacio(b))

/**
 * `texto` con las marcas de formato de las `lineas` de las que sale. Lo que no se encuentra en
 * las líneas (p. ej. filas de tabla añadidas) queda sin formato.
 */
export function marcarFormato(texto: string, lineas: LineaPdf[]): string {
  if (!texto || !lineas.some((l) => l.estilos && /[123]/.test(l.estilos))) return texto

  // Caracteres del PDF con su formato; entre líneas, un salto
  const fuente: { c: string; e: number }[] = []
  for (const l of lineas) {
    const estilos = l.estilos && l.estilos.length === l.t.length ? l.estilos : '0'.repeat(l.t.length)
    for (let i = 0; i < l.t.length; i++) fuente.push({ c: l.t[i], e: Number(estilos[i]) })
    fuente.push({ c: '\n', e: 0 })
  }

  // Letra base: la de la mayoría de las letras
  let letras = 0
  let negritas = 0
  let cursivas = 0
  for (const f of fuente) {
    if (!/\p{L}/u.test(f.c)) continue
    letras++
    if (f.e & NEGRITA) negritas++
    if (f.e & CURSIVA) cursivas++
  }
  const base = (negritas * 2 > letras ? NEGRITA : 0) | (cursivas * 2 > letras ? CURSIVA : 0)

  // Formato de cada carácter del texto (null: espacio o no encontrado, lo decide el entorno)
  const chars = [...texto]
  const formato: (number | null)[] = []
  let j = 0
  for (const c of chars) {
    let k = j
    while (k < fuente.length && k < j + VENTANA && !igual(c, fuente[k].c)) k++
    if (k < fuente.length && k < j + VENTANA) {
      formato.push(esEspacio(c) ? null : fuente[k].e & ~base)
      j = k + 1
    } else formato.push(esEspacio(c) ? null : 0)
  }
  // Los espacios van dentro de una marca solo si lo que tienen a los dos lados la lleva
  for (let i = 0; i < formato.length; i++) {
    if (formato[i] !== null) continue
    let a = i - 1
    while (a >= 0 && formato[a] === null) a--
    let b = i + 1
    while (b < formato.length && formato[b] === null) b++
    const izq = a >= 0 ? (formato[a] ?? 0) : 0
    const der = b < formato.length ? (formato[b] ?? 0) : 0
    formato[i] = izq & der
  }

  // Marcas donde cambia el formato: en un mismo punto, siempre "**" antes que "*" (así "***"
  // se lee sin ambigüedad)
  let res = ''
  let actual = 0
  const cambiar = (nuevo: number) => {
    if ((actual ^ nuevo) & NEGRITA) res += '**'
    if ((actual ^ nuevo) & CURSIVA) res += '*'
    actual = nuevo
  }
  chars.forEach((c, i) => {
    cambiar(formato[i] ?? 0)
    res += c
  })
  cambiar(0)
  return res
}
