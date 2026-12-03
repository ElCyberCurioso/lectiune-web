// Texto de la guía de estudio troceado por lección ("Studiul N: …") y día ("Luni, 4 ianuarie")
import type { Dia } from '../modelo/estructura.ts'

export interface DiaGuia {
  /** Línea del encabezado tal como aparece ("Luni, 04 ianuarie") */
  encabezado: string
  /** Texto del día con sus saltos de línea (los párrafos van separados por líneas en blanco) */
  texto: string
}

export interface LeccionGuia {
  numero: number
  titulo: string
  dias: Partial<Record<Dia, DiaGuia>>
}

/** Sin diacríticos y en minúsculas (también ş/ţ con cedilla). */
const plano = (s: string) => s.normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase()

const DIA_DE_PALABRA: Record<string, Dia> = {
  'sabat dupa-amiaza': 'Sabado',
  duminica: 'Domingo',
  luni: 'Lunes',
  marti: 'Martes',
  miercuri: 'Miercoles',
  joi: 'Jueves',
  vineri: 'Viernes',
}
// Con fecha de verdad: el índice de la guía ("Luni, <dată> ....") no cuenta
const RE_DIA = /^(sabat dupa-amiaza|duminica|luni|marti|miercuri|joi|vineri),?\s+\d{1,2}\s+\p{L}+\.?$/u
const RE_STUDIU = /^studiul\s+(\d{1,2})\b\s*[:.–-]?\s*(.*)$/u
const RE_SOLO_NUMERO = /^\d{1,4}$/

const espacios = (s: string) => s.replace(/[\s ]+/g, ' ').trim()

/** Líneas que se repiten en muchas páginas: cabeceras y pies. */
function lineasRepetidas(paginas: string[]): Set<string> {
  const cuenta = new Map<string, number>()
  for (const p of paginas) {
    for (const l of new Set(p.split('\n').map(espacios).filter(Boolean))) cuenta.set(l, (cuenta.get(l) ?? 0) + 1)
  }
  const minimo = Math.max(4, Math.ceil(paginas.length * 0.25))
  return new Set([...cuenta].filter(([, n]) => n >= minimo).map(([l]) => l))
}

export function segmentarGuia(paginas: string[]): LeccionGuia[] {
  const repetidas = lineasRepetidas(paginas)
  const lecciones: LeccionGuia[] = []
  let actual: LeccionGuia | null = null
  let dia: { dia: Dia; encabezado: string; lineas: string[] } | null = null

  const cerrarDia = () => {
    if (actual && dia) {
      const texto = dia.lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim()
      actual.dias[dia.dia] = { encabezado: dia.encabezado, texto }
    }
    dia = null
  }

  for (const pagina of paginas) {
    const lineas = pagina.split('\n').map(espacios).filter((l) => !repetidas.has(l) && !RE_SOLO_NUMERO.test(l))
    // Los blancos de los bordes de la página no separan párrafos
    while (lineas.length && !lineas[0]) lineas.shift()
    while (lineas.length && !lineas.at(-1)) lineas.pop()
    for (const linea of lineas) {
      const p = plano(linea)
      const studiu = RE_STUDIU.exec(p)
      if (studiu) {
        cerrarDia()
        actual = { numero: Number(studiu[1]), titulo: linea.slice(linea.length - studiu[2].length).trim(), dias: {} }
        lecciones.push(actual)
        continue
      }
      const d = RE_DIA.exec(p)
      if (d && actual) {
        cerrarDia()
        dia = { dia: DIA_DE_PALABRA[d[1]], encabezado: linea, lineas: [] }
        continue
      }
      dia?.lineas.push(linea)
    }
    // Salto de página: separa párrafos solo si la página terminaba en punto
    const ultima = dia?.lineas.at(-1)
    if (dia && ultima && /[.!?”"»:]$/.test(ultima)) dia.lineas.push('')
  }
  cerrarDia()
  // La misma lección repetida (índice + cuerpo): se queda la que tiene días
  const porNumero = new Map<number, LeccionGuia>()
  for (const l of lecciones) {
    const previa = porNumero.get(l.numero)
    if (!previa || Object.keys(l.dias).length > Object.keys(previa.dias).length) porNumero.set(l.numero, l)
  }
  return [...porNumero.values()].sort((a, b) => a.numero - b.numero)
}
