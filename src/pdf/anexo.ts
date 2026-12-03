// Anexo "Texte biblice" con enlaces de ida y vuelta (port de lectiune/anexo_pdf.py)
import * as mupdf from 'mupdf'
import { LIBROS_BIBLIA, normalizarDiacriticos } from '../modelo/constantes.ts'
import { ESPACIO_PY, stripPython } from '../modelo/python.ts'
import { abrirPdf } from './filtrar.ts'
import { leerPagina, rectDeQuad, type Rect, type TextoPagina } from './pagina.ts'
import { clave, detectarEnTexto, etiqueta, type Aparicion, type Referencia } from './referencias.ts'

const ORDEN_LIBROS = new Map(LIBROS_BIBLIA.map(([, slug], i) => [slug, i]))

// Medidas en puntos
const MARGEN_X = 55
const MARGEN_SUP = 60
const MARGEN_INF = 55
const TAM_TITULO = 16
const TAM_ENTRADA = 10.5
const TAM_CUERPO = 9.5
const TAM_ORIGEN = 8
const INTERLINEA = 1.32

type Color = [number, number, number]
const COLOR_ENLACE: Color = [0.12, 0.35, 0.7]
const COLOR_GRIS: Color = [0.42, 0.42, 0.42]
const COLOR_RESALTE: Color = [0.72, 0.83, 1]
const COLOR_NEGRO: Color = [0, 0, 0]

const ANCHO_BARRA = 4.5
const ANCHO_MINIMO_BARRA = 1.8
const ANCHO_PULSABLE = 5
const SEPARACION_ICONO = 0.2
// El resaltado se dibuja 3,1 pt más ancho por lado que su rectángulo
const MARGEN_ANOTACION = 3.1

const TITULO_ANEXO = 'Texte biblice'
const ETIQUETA_VOLVER = '← pag.'

const MIN_LETRAS_PARRAFO = 20
const PALABRAS_SONDA = 6
const MIN_SONDA = 18

export type CodigoAnexo = 'sinReferencias' | 'sinLocalizar'

export class ErrorAnexo extends Error {
  codigo: CodigoAnexo
  constructor(codigo: CodigoAnexo) {
    super(codigo)
    this.codigo = codigo
  }
}

export type FaseAnexo = 'buscando' | 'localizando' | 'componiendo' | 'enlazando' | 'guardando'
type Progreso = (fase: FaseAnexo, hechas: number, total: number) => void

export interface OpcionesAnexo {
  subrayar: boolean
  comentarios: boolean
  soloParrafos: boolean
}

export interface InformeAnexo {
  apariciones: number
  unicas: number
  resueltas: number
  sinResolver: string[]
  noLocalizadas: string[]
  enlaces: number
  comentarios: number
  fueraDeParrafo: number
  paginasAnexo: number
  paginasTotales: number
}

/** Citas de todas las páginas. */
export function detectarEnPdf(datos: Uint8Array, progreso?: Progreso): Aparicion[] {
  const doc = abrirPdf(datos)
  const total = doc.countPages()
  const res: Aparicion[] = []
  for (let n = 0; n < total; n++) {
    res.push(...detectarEnTexto(leerPagina(doc.loadPage(n)).texto, n))
    progreso?.('buscando', n + 1, total)
  }
  if (!res.length) throw new ErrorAnexo('sinReferencias')
  return res
}

const palabrasDe = (s: string) => stripPython(s).split(new RegExp(`${ESPACIO_PY}+`, 'u')).filter(Boolean)

function normalizarBusqueda(texto: string): string {
  const limpio = normalizarDiacriticos(texto).toLowerCase().replaceAll('­', '')
  return palabrasDe(limpio.replace(/[^a-zăâîșț ]+/g, ' ')).join(' ')
}

/** Sondas del primer y último versículo, para saber si el pasaje ya está impreso. */
function sondasVersiculo(texto: string): string[] {
  const lineas = texto.split('\n').filter((l) => stripPython(l))
  if (!lineas.length) return []
  const extremos = lineas.length === 1 ? [lineas[0]] : [lineas[0], lineas.at(-1)!]
  return extremos.map((l) =>
    palabrasDe(normalizarBusqueda(l.replace(/^\s*\d+\s*/, ''))).slice(0, PALABRAS_SONDA).join(' '),
  )
}

const area = (r: Rect) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1])
const comun = (a: Rect, b: Rect) =>
  area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])])
const dentro = (r: Rect, zona: Rect, umbral = 0.7) => area(r) > 0 && comun(r, zona) / area(r) >= umbral
const yaOcupado = (r: Rect, ocupados: Rect[]) => area(r) <= 0 || ocupados.some((o) => comun(r, o) / area(r) > 0.5)

/** La cita cae en un párrafo con texto propio además de ella. */
function enParrafo(rect: Rect, parrafos: TextoPagina['parrafos'], cita: string): boolean {
  const parrafo = parrafos.find((p) => dentro(rect, p.rect, 0.5))
  if (!parrafo) return false
  let resto = palabrasDe(parrafo.texto).join(' ').toLowerCase()
  for (const trozo of palabrasDe(cita.toLowerCase())) resto = resto.replace(trozo, ' ')
  return (resto.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETRAS_PARRAFO
}

/** Rectángulos de cada coincidencia, uno por línea. */
function buscar(page: mupdf.Page, aguja: string): Rect[] {
  const st = page.toStructuredText('preserve-whitespace,preserve-ligatures,clip')
  let hallados = st.search(aguja, 'ignore-case')
  // Cita partida tras un guion al final de línea ("25:4-" / "12")
  if (!hallados.length) hallados = st.search(aguja.replace(/([-–]) /g, '$1'), 'ignore-case')
  return hallados.flat().map(rectDeQuad)
}

// ── Contenido de página ──────────────────────────────────────────────────

const n2 = (x: number) => (Math.round(x * 1000) / 1000).toString()
const rgb = (c: Color) => c.map(n2).join(' ')

/** Añade dibujo a una página existente sin que le afecte el estado gráfico previo. */
function anadirContenido(doc: mupdf.PDFDocument, page: mupdf.PDFPage, ops: string): void {
  const obj = page.getObject()
  const previo = obj.get('Contents')
  const lista = doc.newArray()
  lista.push(doc.addStream('q\n', {}))
  if (previo.isArray()) {
    for (let i = 0; i < previo.length; i++) lista.push(previo.get(i))
  } else if (!previo.isNull()) {
    lista.push(previo)
  }
  lista.push(doc.addStream(`\nQ\nq\n${ops}Q\n`, {}))
  obj.put('Contents', lista)
}

/** Matriz que lleva coordenadas de página (origen arriba) al espacio del PDF. */
function aEspacioPdf(page: mupdf.PDFPage): string {
  const [a, b, c, d, e, f] = page.getTransform()
  const det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det].map(n2).join(' ')
}

function rectRedondeado([x0, y0, x1, y1]: Rect, proporcion: number): string {
  const r = Math.min(x1 - x0, y1 - y0) * proporcion
  const k = r * 0.5523
  const p = (...v: number[]) => v.map(n2).join(' ')
  return (
    `${p(x0 + r, y0)} m ${p(x1 - r, y0)} l ${p(x1 - r + k, y0, x1, y0 + r - k, x1, y0 + r)} c ` +
    `${p(x1, y1 - r)} l ${p(x1, y1 - r + k, x1 - r + k, y1, x1 - r, y1)} c ` +
    `${p(x0 + r, y1)} l ${p(x0 + r - k, y1, x0, y1 - r + k, x0, y1 - r)} c ` +
    `${p(x0, y0 + r)} l ${p(x0, y0 + r - k, x0 + r - k, y0, x0 + r, y0)} c h\n`
  )
}

/** x donde acaba la cita (saltando la puntuación pegada) y x de lo siguiente en la línea. */
function bordeDeCita(rect: Rect, palabras: Rect[], aparta: number): [number, number | null] {
  const medio = (rect[1] + rect[3]) / 2
  const enLinea = palabras.filter((w) => Math.abs((w[1] + w[3]) / 2 - medio) < 4)
  const borde = Math.max(
    rect[2] + aparta,
    ...enLinea.filter((w) => w[0] <= rect[2] && w[2] > rect[2] + 0.3).map((w) => w[2]),
  )
  const siguientes = enLinea.filter((w) => w[0] > borde - 0.5).map((w) => w[0])
  return [borde, siguientes.length ? Math.min(...siguientes) : null]
}

/** Barra "ir al texto" tras la cita: devuelve el dibujo y la zona pulsable. */
function icono(rect: Rect, palabras: Rect[], obstaculos: Rect[], aparta: number, anchoPagina: number) {
  const [borde, siguiente] = bordeDeCita(rect, palabras, aparta)
  const tope = siguiente ?? anchoPagina - 1
  const ancho = Math.max(ANCHO_MINIMO_BARRA, Math.min(ANCHO_BARRA, tope - borde - 2 * SEPARACION_ICONO))
  const x = Math.min(borde + SEPARACION_ICONO, anchoPagina - ancho - 1)
  const alto = rect[3] - rect[1]
  const base = rect[3] - alto * 0.14
  const caja: Rect = [x, base - alto * 0.8, x + ancho, base]

  let derecha = x + Math.max(ancho, ANCHO_PULSABLE)
  for (const o of obstaculos) {
    if (o[0] >= caja[2] && !(o[1] > rect[3] || o[3] < rect[1])) derecha = Math.min(derecha, o[0] - 0.3)
  }
  const zona: Rect = [caja[0] - 0.3, rect[1] - 1, Math.max(derecha, caja[2] + 0.3), rect[3] + 1]
  return { caja, zona }
}

// ── Páginas del anexo ────────────────────────────────────────────────────

interface Fuente {
  font: mupdf.Font
  nombre: string
}

const hex = (f: Fuente, texto: string) =>
  [...texto].map((c) => f.font.encodeCharacter(c.codePointAt(0)!).toString(16).padStart(4, '0')).join('')

function anchoTexto(f: Fuente, texto: string, tam: number): number {
  let ancho = 0
  for (const c of texto) ancho += f.font.advanceGlyph(f.font.encodeCharacter(c.codePointAt(0)!))
  return ancho * tam
}

function envolver(texto: string, fuente: Fuente, tam: number, ancho: number): string[] {
  const lineas: string[] = []
  for (const parrafo of texto.split('\n')) {
    const [primera, ...resto] = palabrasDe(parrafo)
    let actual = primera ?? ''
    for (const palabra of resto) {
      const prueba = `${actual} ${palabra}`
      if (anchoTexto(fuente, prueba, tam) <= ancho) {
        actual = prueba
      } else {
        lineas.push(actual)
        actual = palabra
      }
    }
    lineas.push(actual)
  }
  return lineas
}

/** Escribe líneas y abre página cuando se acaba el hueco; las páginas se insertan al final. */
class Lienzo {
  paginas: string[] = []
  y = 0
  ancho: number
  alto: number

  constructor(ancho: number, alto: number) {
    this.ancho = ancho
    this.alto = alto
  }

  nuevaPagina(): void {
    this.paginas.push('')
    this.y = MARGEN_SUP
  }

  asegurar(altoNecesario: number): void {
    if (!this.paginas.length || this.y + altoNecesario > this.alto - MARGEN_INF) this.nuevaPagina()
  }

  texto(x: number, base: number, texto: string, f: Fuente, tam: number, color: Color): void {
    this.paginas[this.paginas.length - 1] +=
      `BT /${f.nombre} ${n2(tam)} Tf ${rgb(color)} rg ${n2(x)} ${n2(this.alto - base)} Td <${hex(f, texto)}> Tj ET\n`
  }

  escribir(lineas: string[], f: Fuente, tam: number, color: Color = COLOR_NEGRO): void {
    const salto = tam * INTERLINEA
    for (const linea of lineas) {
      this.asegurar(salto)
      if (linea) this.texto(MARGEN_X, this.y + tam, linea, f, tam, color)
      this.y += salto
    }
  }

  insertar(doc: mupdf.PDFDocument, fuentes: Fuente[]): void {
    const dic = doc.newDictionary()
    for (const f of fuentes) dic.put(f.nombre, doc.addFont(f.font))
    const recursos = doc.newDictionary()
    recursos.put('Font', dic)
    const compartidos = doc.addObject(recursos)
    for (const contenido of this.paginas) {
      doc.insertPage(-1, doc.addPage([0, 0, this.ancho, this.alto], 0, compartidos, contenido))
    }
  }
}

function enlace(doc: mupdf.PDFDocument, page: mupdf.PDFPage, zona: Rect, pagina: number, y: number): void {
  page.createLink(zona, doc.formatLinkURI({ type: 'XYZ', chapter: 0, page: pagina, x: 0, y, zoom: 0, width: 0, height: 0 }))
}

function ordenCanonico(r: Referencia): number[] {
  const primero = Number.parseInt(r.rango.split('-')[0].split(',')[0] || '0', 10)
  return [ORDEN_LIBROS.get(r.slug) ?? 999, r.capitulo, primero]
}

interface Grupo {
  referencia: Referencia
  pagina: number
  rects: Rect[]
}

export function crearAnexo(
  datos: Uint8Array,
  apariciones: Aparicion[],
  textos: Record<string, string>,
  opciones: OpcionesAnexo,
  progreso?: Progreso,
): { datos: Uint8Array; informe: InformeAnexo } {
  const doc = abrirPdf(datos)
  const paginasCuerpo = doc.countPages()

  // 1. Localizar cada cita en su página, agrupando por (página, referencia)
  const grupos = new Map<string, Grupo>()
  const omitidas = new Set<string>()
  const palabras = new Map<number, Rect[]>()
  let fueraDeParrafo = 0
  for (let n = 0; n < paginasCuerpo; n++) {
    progreso?.('localizando', n + 1, paginasCuerpo)
    // Las citas más largas primero: "Geneza 3:9,10" reclama su hueco antes que "Geneza 3:9"
    const dePagina = apariciones.filter((a) => a.pagina === n).sort((a, b) => b.textoOriginal.length - a.textoOriginal.length)
    if (!dePagina.length) continue
    const page = doc.loadPage(n)
    const leida = leerPagina(page)
    palabras.set(n, leida.palabras)
    const paginaNorm = opciones.soloParrafos ? normalizarBusqueda(leida.texto) : ''
    const yaVolcado = new Map<string, boolean>()
    const ocupados: Rect[] = []

    for (const a of dePagina) {
      const k = clave(a.referencia)
      if (textos[k] === undefined) continue
      const id = `${n}|${k}`

      if (opciones.soloParrafos) {
        let volcado = yaVolcado.get(k)
        if (volcado === undefined) {
          const sondas = sondasVersiculo(textos[k])
          volcado = sondas.length > 0 && sondas.every((s) => s.length >= MIN_SONDA && paginaNorm.includes(s))
          yaVolcado.set(k, volcado)
        }
        if (volcado) {
          fueraDeParrafo++
          omitidas.add(id)
          continue
        }
      }

      let candidatos = buscar(page, palabrasDe(a.textoOriginal).join(' '))
      if (a.contexto) {
        const zonas = buscar(page, palabrasDe(a.contexto).join(' '))
        candidatos = candidatos.filter((r) => zonas.some((z) => dentro(r, z)))
      }

      for (const rect of candidatos) {
        if (yaOcupado(rect, ocupados)) continue
        if (opciones.soloParrafos && !enParrafo(rect, leida.parrafos, a.contexto || a.textoOriginal)) {
          fueraDeParrafo++
          omitidas.add(id)
          continue
        }
        ocupados.push(rect)
        const grupo = grupos.get(id) ?? { referencia: a.referencia, pagina: n, rects: [] }
        grupo.rects.push(rect)
        grupos.set(id, grupo)
      }
    }
  }
  if (!grupos.size) throw new ErrorAnexo('sinLocalizar')

  // 2. Anexo en orden canónico y, dentro de cada referencia, por página citante
  const [x0, y0, x1, y1] = doc.loadPage(0).getBounds()
  const regular: Fuente = { font: new mupdf.Font('Helvetica'), nombre: 'F0' }
  const negrita: Fuente = { font: new mupdf.Font('Helvetica-Bold'), nombre: 'F1' }
  const lienzo = new Lienzo(x1 - x0, y1 - y0)
  lienzo.nuevaPagina()
  lienzo.escribir([TITULO_ANEXO], negrita, TAM_TITULO)
  lienzo.y += TAM_TITULO * 0.6

  const entradas = [...grupos].sort(([, a], [, b]) => {
    const [oa, ob] = [ordenCanonico(a.referencia), ordenCanonico(b.referencia)]
    return oa[0] - ob[0] || oa[1] - ob[1] || oa[2] - ob[2] || a.pagina - b.pagina
  })
  const destinos = new Map<string, { pagina: number; y: number }>()
  const vueltas: { paginaAnexo: number; zona: Rect; pagina: number; y: number }[] = []

  entradas.forEach(([id, grupo], i) => {
    progreso?.('componiendo', i + 1, entradas.length)
    const texto = normalizarDiacriticos(textos[clave(grupo.referencia)])
    const cuerpo = envolver(texto, regular, TAM_CUERPO, lienzo.ancho - 2 * MARGEN_X)
    // El título no se separa de las primeras líneas
    lienzo.asegurar(TAM_ENTRADA * INTERLINEA + TAM_CUERPO * INTERLINEA * 2)
    const paginaAnexo = paginasCuerpo + lienzo.paginas.length - 1
    destinos.set(id, { pagina: paginaAnexo, y: lienzo.y })

    const cabecera = lienzo.y
    lienzo.escribir([etiqueta(grupo.referencia)], negrita, TAM_ENTRADA, COLOR_ENLACE)
    const vuelta = `${ETIQUETA_VOLVER} ${grupo.pagina + 1}`
    const ancho = anchoTexto(regular, vuelta, TAM_ORIGEN)
    const x = lienzo.ancho - MARGEN_X - ancho
    lienzo.texto(x, cabecera + TAM_ENTRADA, vuelta, regular, TAM_ORIGEN, COLOR_GRIS)
    vueltas.push({
      paginaAnexo,
      zona: [x - 3, cabecera - 2, x + ancho + 3, cabecera + TAM_ENTRADA + 4],
      pagina: grupo.pagina,
      y: Math.min(...grupo.rects.map((r) => r[1])),
    })

    lienzo.escribir(cuerpo, regular, TAM_CUERPO)
    lienzo.y += TAM_CUERPO * 0.9
  })
  lienzo.insertar(doc, [regular, negrita])

  // 3. Resaltado con el versículo, barra y enlace hacia el anexo
  const obstaculos = new Map<number, Rect[]>()
  for (const g of grupos.values()) obstaculos.set(g.pagina, [...(obstaculos.get(g.pagina) ?? []), ...g.rects])

  const porPagina = new Map<number, [string, Grupo][]>()
  for (const par of grupos) porPagina.set(par[1].pagina, [...(porPagina.get(par[1].pagina) ?? []), par])

  let enlaces = 0
  let hechos = 0
  for (const [n, lista] of porPagina) {
    const page = doc.loadPage(n)
    const ancho = page.getBounds()[2]
    const deLaPagina = obstaculos.get(n)!
    const matriz = aEspacioPdf(page)
    let ops = ''
    for (const [id, grupo] of lista) {
      progreso?.('enlazando', ++hechos, grupos.size)
      const destino = destinos.get(id)!
      const comentario = opciones.comentarios ? normalizarDiacriticos(textos[clave(grupo.referencia)]) : ''
      let aparta = 0
      for (const rect of grupo.rects) {
        if (comentario) {
          // Encogido para que su zona no se coma la pulsación de la barra
          const merma = Math.min(MARGEN_ANOTACION, Math.max(0, (rect[2] - rect[0] - 4) / 2))
          aparta = MARGEN_ANOTACION - merma
          const [a, b, c, d] = [rect[0] + merma, rect[1], rect[2] - merma, rect[3]]
          const anot = page.createAnnotation('Highlight')
          anot.setQuadPoints([[a, b, c, b, a, d, c, d]])
          anot.setAuthor(etiqueta(grupo.referencia))
          anot.setContents(comentario)
          anot.setColor(COLOR_RESALTE)
          anot.setOpacity(0.3)
          anot.update()
        }
        const { caja, zona } = icono(rect, palabras.get(n)!, deLaPagina, aparta, ancho)
        deLaPagina.push(caja)
        ops += `${rgb(COLOR_ENLACE)} rg\n${rectRedondeado(caja, 0.35)}f\n`
        enlace(doc, page, zona, destino.pagina, Math.max(destino.y - 12, 0))
        enlaces++
        if (opciones.subrayar) {
          const y = rect[3] - (rect[3] - rect[1]) * 0.16
          ops += `${rgb(COLOR_ENLACE)} RG 0.5 w ${n2(rect[0])} ${n2(y)} m ${n2(rect[2])} ${n2(y)} l S\n`
        }
      }
    }
    anadirContenido(doc, page, `${matriz} cm\n${ops}`)
  }

  // 4. Enlaces de vuelta
  for (const v of vueltas) enlace(doc, doc.loadPage(v.paginaAnexo), v.zona, v.pagina, Math.max(v.y - 40, 0))

  progreso?.('guardando', 1, 1)
  doc.subsetFonts()
  const salida = doc.saveToBuffer('garbage=3,compress').asUint8Array().slice()

  const unicas = (filtro: (a: Aparicion) => boolean) =>
    [...new Set(apariciones.filter(filtro).map((a) => etiqueta(a.referencia)))].sort()
  return {
    datos: salida,
    informe: {
      apariciones: apariciones.length,
      unicas: new Set(apariciones.map((a) => clave(a.referencia))).size,
      resueltas: entradas.length,
      sinResolver: unicas((a) => textos[clave(a.referencia)] === undefined),
      noLocalizadas: unicas((a) => {
        const id = `${a.pagina}|${clave(a.referencia)}`
        return textos[clave(a.referencia)] !== undefined && !grupos.has(id) && !omitidas.has(id)
      }),
      enlaces,
      comentarios: opciones.comentarios ? enlaces : 0,
      fueraDeParrafo,
      paginasAnexo: doc.countPages() - paginasCuerpo,
      paginasTotales: doc.countPages(),
    },
  }
}
