// Lectura estructurada de la guía de estudio: cada parte de cada día según su tipo de letra.
//
// En la guía, cada papel tiene su letra:
//   - número de la lección enorme y título (≥ 16 pt) en la portada del sábado;
//   - encabezado del día ("| Luni, 28 decembrie") y título del día en negrita grande;
//   - párrafos del texto en letra con serifa;
//   - preguntas numeradas en sans seminegrita/negrita ("1 ⇥ …");
//   - aplicación final en sans cursiva;
//   - "DE STUDIAT", "DE MEMORAT", "SUPLIMENTAR", "ZILNIC" como etiquetas en negrita;
//   - tablas y notas en letra pequeña; pies de imprenta y números de página, aparte.
import type { Dia } from '../modelo/estructura.ts'
import type { LeccionGuia } from './guia.ts'
import { limpiar, unirLineas, vocabulario, type Vocabulario } from '../modelo/guiones.ts'
import type { BloquePdf, LineaPdf } from './pagina.ts'
import { marcarFormato } from './formatoGuia.ts'

export { limpiar, unirLineas } from '../modelo/guiones.ts'

export type TipoSegmento = 'texto' | 'pregunta' | 'conclusion'

export interface Segmento {
  tipo: TipoSegmento
  texto: string
}

export interface DiaPdf {
  /** "Luni, 28 decembrie" (sábado: "Sabat după-amiază") */
  encabezado: string
  /** Tal como viene (en mayúsculas) */
  titulo: string
  segmentos: Segmento[]
  /** Tablas que no siguen a una pregunta: no se vuelcan */
  tablasOmitidas: number
}

export interface LeccionPdf {
  numero: number
  /** En mayúsculas, tal como viene */
  titulo: string
  deStudiat: string
  /** Texto de "DE MEMORAT:" (con los huecos "____") */
  memorat: string
  suplimentar: string
  zilnic: string
  /** Preguntas diarias del viernes, sin número */
  diarias: string[]
  dias: Partial<Record<Dia, DiaPdf>>
}

/** Sin diacríticos y en minúsculas (también ş/ţ con cedilla). */
const plano = (s: string) => s.normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase()

const DIA_DE_PALABRA: Record<string, Dia> = {
  duminica: 'Domingo',
  luni: 'Lunes',
  marti: 'Martes',
  miercuri: 'Miercoles',
  joi: 'Jueves',
  vineri: 'Viernes',
}
const RE_DIA = /^\|?\s*(duminica|luni|marti|miercuri|joi|vineri),?\s+\d{1,2}\s+\p{L}+\.?(?=\s|$)/u
const RE_SABAT = /^\|?\s*sabat dupa-amiaza$/
/** "1 ⇥ …", "5. …", "2 2 _…" (letra capital duplicada) */
const RE_NUMERO = /^(\d{1,2})[.)]?\s+(?:\d{1,2}\s*_+\s*|_+\s*)?/
const RE_ETIQUETA = /^(de studiat|de memorat|suplimentar|zilnic)\s*:\s*/
/** Sangría de primera línea de los párrafos (en la guía, unos 14 pt) */
const SANGRIA = 6

const esSerifa = (l: LineaPdf) => /serif/i.test(l.fuente) && !/sans/i.test(l.fuente)

/** Filas de una tabla: las líneas a la misma altura forman una fila; las celdas, unidas por " — ". */
function filasTabla(lineas: LineaPdf[]): string[] {
  const filas: { y: number; celdas: string[] }[] = []
  for (const l of lineas) {
    const celdas = l.t
      .split('\t')
      .map((c) => limpiar(c.replace(/_{2,}/g, '').replace(/(^|\s)_(?=\s|$)/g, '$1')))
      .filter(Boolean)
    if (!celdas.length) continue
    const fila = filas.find((f) => Math.abs(f.y - l.y) < 2)
    if (fila) fila.celdas.push(...celdas)
    else filas.push({ y: l.y, celdas })
  }
  return filas.map((f) => f.celdas.join(' — '))
}

/** Papel de una línea según su letra: un cambio de papel dentro de un bloque lo parte. */
function papel(l: LineaPdf): string {
  if (l.tam < 10) return 'pequena'
  if (esSerifa(l)) return 'serifa'
  return l.cursiva ? 'cursiva' : l.negrita ? 'negrita' : 'sans'
}

/**
 * mupdf a veces junta en un bloque un párrafo y la pregunta que le sigue: se separan donde
 * cambia la letra; y también varios párrafos de texto, que se separan donde una línea lleva la
 * sangría de comienzo de párrafo. Los bloques con etiqueta ("DE MEMORAT: …"), los encabezados y
 * los títulos van enteros.
 */
function partir(bloque: BloquePdf, margen: number): BloquePdf[] {
  if (!bloque.length) return []
  const inicio = plano(limpiar(bloque[0].t))
  if (RE_ETIQUETA.test(inicio) || RE_DIA.test(inicio) || bloque[0].tam >= 12) return [bloque]
  const partes: BloquePdf[] = []
  for (const l of bloque) {
    const ultima = partes.at(-1)
    const mismoPapel = ultima && papel(ultima[0]) === papel(l)
    if (mismoPapel && !(papel(l) === 'serifa' && sangrada(l, margen))) ultima.push(l)
    else partes.push([l])
  }
  return partes
}

const sangrada = (l: LineaPdf, margen: number) => l.x - margen > SANGRIA

/** Margen izquierdo del texto de la página: la x más a la izquierda de sus líneas con serifa. */
function margenPagina(pagina: BloquePdf[]): number {
  let m = Infinity
  for (const b of pagina) for (const l of b) if (esSerifa(l) && l.tam >= 10) m = Math.min(m, l.x)
  return m
}

/** Final de párrafo: lo que sigue sin sangría tras otro final no continúa el párrafo. */
const RE_FIN_PARRAFO = /[.!?:…;"”»)]$/

function nuevaLeccion(numero: number): LeccionPdf {
  return { numero, titulo: '', deStudiat: '', memorat: '', suplimentar: '', zilnic: '', diarias: [], dias: {} }
}

/**
 * La lección leída por tipos de letra como texto para el pegado inteligente: un párrafo por
 * bloque (separados por una línea en blanco) y las preguntas numeradas.
 */
export function comoTextoGuia(l: LeccionPdf): LeccionGuia {
  const dias: LeccionGuia['dias'] = {}
  for (const [dia, d] of Object.entries(l.dias) as [Dia, DiaPdf][]) {
    let n = 0
    const partes = d.segmentos.map((s) => (s.tipo === 'pregunta' ? `${++n}. ${s.texto}` : s.texto))
    if (dia === 'Viernes') partes.push(...l.diarias.map((p, i) => `${i + 1}. ${p}`))
    dias[dia] = { encabezado: d.encabezado, texto: partes.join('\n\n') }
  }
  return { numero: l.numero, titulo: l.titulo, dias }
}

export function analizarGuia(paginas: BloquePdf[][]): LeccionPdf[] {
  const lecciones: LeccionPdf[] = []
  let leccion: LeccionPdf | null = null
  let dia: DiaPdf | null = null
  let diaId: Dia | null = null
  let ultimoTabla = false
  // Palabras de toda la guía: deciden los guiones de corte dudosos
  const voc: Vocabulario = vocabulario(paginas.flatMap((pg) => pg.flatMap((b) => b.map((l) => l.t))))
  const unir = (lineas: string[]) => unirLineas(lineas, voc)

  // Líneas del PDF de cada segmento y de cada pregunta diaria: al final dan su negrita y cursiva
  const origen = new Map<Segmento, LineaPdf[]>()
  const origenDiarias = new Map<LeccionPdf, LineaPdf[][]>()
  let actuales: LineaPdf[] = []

  const anadir = (tipo: TipoSegmento, texto: string) => {
    if (!dia || !texto) return
    const s = { tipo, texto }
    dia.segmentos.push(s)
    origen.set(s, [...actuales])
    ultimoTabla = false
  }

  for (const pagina of paginas) {
    // Cada día empieza en su página: lo que no lleve encabezado no es del alumno
    dia = null
    diaId = null
    const margen = margenPagina(pagina)
    // Fuera los pies de imprenta (letra diminuta) y las rayas de rellenar
    for (const lineas of pagina.flatMap((b) => partir(b.filter((l) => l.tam >= 7 && limpiar(l.t)), margen))) {
      if (!lineas.length) continue
      const primera = lineas[0]
      actuales = lineas
      const texto1 = limpiar(primera.t)
      const p = plano(texto1)
      // Número de página
      if (lineas.length === 1 && /^\d{1,4}$/.test(texto1) && primera.tam < 20) continue

      if (primera.tam >= 40 && /^\d{1,2}$/.test(texto1)) {
        leccion = nuevaLeccion(Number(texto1))
        lecciones.push(leccion)
        dia = null
        diaId = null
        continue
      }
      if (!leccion) continue
      if (primera.tam >= 16) {
        // El título puede venir en varios bloques, siempre antes del sábado
        if (!dia) leccion.titulo = unir([leccion.titulo, ...lineas.filter((l) => l.tam >= 16).map((l) => l.t)])
        continue
      }
      if (RE_SABAT.test(p)) {
        diaId = 'Sabado'
        dia = { encabezado: texto1.replace(/^\|\s*/, ''), titulo: '', segmentos: [], tablasOmitidas: 0 }
        leccion.dias.Sabado = dia
        continue
      }
      const md = esSerifa(primera) ? null : RE_DIA.exec(p)
      if (md) {
        diaId = DIA_DE_PALABRA[md[1]]
        // A veces el título va en la misma línea que la fecha
        const enLinea = texto1.slice(md[0].length).trim()
        const titulo = unir([enLinea, ...lineas.slice(1).filter((l) => l.tam >= 12).map((l) => l.t)])
        dia = { encabezado: texto1.slice(0, md[0].length).replace(/^\|\s*/, ''), titulo, segmentos: [], tablasOmitidas: 0 }
        leccion.dias[diaId] = dia
        ultimoTabla = false
        continue
      }
      if (!dia || !diaId) continue

      // Antes del contenido, las líneas en mayúsculas siguen el título (las pequeñas son un subtítulo)
      const unido = unir(lineas.map((l) => l.t))
      if (!dia.segmentos.length && diaId !== 'Sabado' && !esSerifa(primera) && unido === unido.toUpperCase()) {
        if (primera.tam >= 12) dia.titulo = unir([dia.titulo, unido])
        continue
      }

      const etiqueta = RE_ETIQUETA.exec(p)
      if (etiqueta) {
        const resto = unido.slice(etiqueta[0].length).trim()
        if (etiqueta[1] === 'de studiat') leccion.deStudiat = resto
        else if (etiqueta[1] === 'de memorat') leccion.memorat = resto
        else if (etiqueta[1] === 'suplimentar') leccion.suplimentar = resto
        else leccion.zilnic = resto
        continue
      }
      if (esSerifa(primera)) {
        // Tras "ZILNIC" solo vienen las preguntas diarias: una línea con serifa es el final
        // de la última (la letra cambia a mitad de palabra)
        if (diaId === 'Viernes' && leccion.zilnic) {
          const n = leccion.diarias.length
          if (n) {
            leccion.diarias[n - 1] = unir([leccion.diarias[n - 1], ...lineas.map((l) => l.t)])
            origenDiarias.get(leccion)?.[n - 1]?.push(...lineas)
          }
        } else {
          // Sin sangría y tras un párrafo sin terminar: es su continuación (bloque partido)
          const previo = dia.segmentos.at(-1)
          if (previo?.tipo === 'texto' && !sangrada(primera, margen) && !RE_FIN_PARRAFO.test(previo.texto)) {
            previo.texto = unir([previo.texto, ...lineas.map((l) => l.t)])
            origen.get(previo)?.push(...lineas)
          } else anadir('texto', unido)
        }
        continue
      }
      if (primera.tam < 10) {
        // Tabla pequeña justo detrás de una pregunta: sus filas van con la pregunta
        const anterior = dia.segmentos.at(-1)
        if (anterior?.tipo === 'pregunta' && diaId !== 'Sabado' && diaId !== 'Viernes') {
          const filas = filasTabla(lineas)
          if (filas.length) anterior.texto += filas.map((f) => `\t${f}`).join('')
          continue
        }
        // Tabla o nota pequeña suelta
        if (diaId !== 'Sabado' && !ultimoTabla) dia.tablasOmitidas++
        ultimoTabla = true
        continue
      }
      if (primera.cursiva) {
        anadir('conclusion', unido)
        continue
      }
      const numero = RE_NUMERO.exec(unido)
      const sinNumero = numero ? unido.slice(numero[0].length).trim() : unido
      if (diaId === 'Viernes') {
        // Viernes: tras "ZILNIC" vienen las preguntas diarias; antes, texto
        if (leccion.zilnic) {
          leccion.diarias.push(sinNumero)
          origenDiarias.set(leccion, [...(origenDiarias.get(leccion) ?? []), [...lineas]])
        }
        else anadir('texto', unido)
        continue
      }
      // Tras una pregunta, las líneas sin número o con rayas de rellenar ("1 Corinteni 5:7 ____")
      // son filas de su tabla
      const previo = dia.segmentos.at(-1)
      const deTabla = previo?.tipo === 'pregunta' && (!numero || /_{5,}/.test(unido))
      if (numero && !deTabla) {
        anadir('pregunta', sinNumero)
        continue
      }
      // Letra sans sin número: filas de la tabla de una pregunta, una pregunta sin numerar
      // (en negrita) o una cita intercalada en letra normal
      if (previo && deTabla) {
        const filas = filasTabla(lineas)
        if (filas.length) previo.texto += filas.map((f) => `\t${f}`).join('')
        continue
      }
      anadir(primera.negrita ? 'pregunta' : 'texto', unido)
    }
  }
  // Negrita y cursiva de la guía, con las marcas de los campos
  for (const l of lecciones) {
    for (const d of Object.values(l.dias)) {
      for (const s of d.segmentos) s.texto = marcarFormato(s.texto, origen.get(s) ?? [])
    }
    const lineasDiarias = origenDiarias.get(l) ?? []
    l.diarias = l.diarias.map((p, i) => marcarFormato(p, lineasDiarias[i] ?? []))
  }

  // La misma lección repetida: se queda la que tiene más días
  const porNumero = new Map<number, LeccionPdf>()
  for (const l of lecciones) {
    const previa = porNumero.get(l.numero)
    if (!previa || Object.keys(l.dias).length > Object.keys(previa.dias).length) porNumero.set(l.numero, l)
  }
  return [...porNumero.values()].sort((a, b) => a.numero - b.numero)
}
