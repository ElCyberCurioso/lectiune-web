// Anexo y filtrado: casos sintéticos y, solo en local, paridad con las salidas de Python (referencia/)
import { existsSync, readFileSync } from 'node:fs'
import * as mupdf from 'mupdf'
import { describe, expect, it } from 'vitest'
import { crearAnexo, detectarEnPdf } from '../../src/pdf/anexo.ts'
import { filtrarPdf } from '../../src/pdf/filtrar.ts'
import { leerPagina } from '../../src/pdf/pagina.ts'
import { clave, detectarEnTexto, etiqueta, type Aparicion } from '../../src/pdf/referencias.ts'

const json = (r: string) => JSON.parse(readFileSync(r, 'utf8'))
const leer = (r: string) => new Uint8Array(readFileSync(r))
const plano = (a: Aparicion) => ({
  slug: a.referencia.slug,
  capitulo: a.referencia.capitulo,
  rango: a.referencia.rango,
  clave: clave(a.referencia),
  etiqueta: etiqueta(a.referencia),
  texto_original: a.textoOriginal,
  pagina: a.pagina,
  contexto: a.contexto,
})

describe('detección de citas', () => {
  const casos = json('tests/fixtures/referencia/casos.json').detectar_citas as [string, unknown[]][]
  it.each(casos.map(([t, e], i) => [i, t, e]))('caso %i como Python', (i, texto, esperado) => {
    expect(detectarEnTexto(texto as string, i as number).map(plano)).toEqual(esperado)
  })
})

/** PDF A4 inventado con una línea por elemento (solo ASCII). */
function pdfSintetico(paginas: string[][]): Uint8Array {
  const doc = new mupdf.PDFDocument()
  const fuentes = doc.newDictionary()
  fuentes.put('F1', doc.addSimpleFont(new mupdf.Font('Helvetica')))
  const recursos = doc.newDictionary()
  recursos.put('Font', fuentes)
  for (const lineas of paginas) {
    const ops = lineas.map((l, i) => `BT /F1 11 Tf 60 ${780 - 20 * i} Td (${l.replace(/[()]/g, '\\$&')}) Tj ET`).join('\n')
    doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, recursos, ops))
  }
  return doc.saveToBuffer('').asUint8Array().slice()
}

describe('anexo sintético', () => {
  const pdf = pdfSintetico([['Un texto de prueba que cita Ioan 3:16; 4:1 dentro de la frase.'], ['Sin citas.']])
  const textos = { 'ioan|3|16': '16 Verset de probă cu ș și ț.', 'ioan|4|1': '1 Alt verset.' }

  it('añade anexo, resaltados y enlaces de ida y vuelta', () => {
    const apariciones = detectarEnPdf(pdf)
    expect(apariciones.map((a) => etiqueta(a.referencia))).toEqual(['Ioan 3:16', 'Ioan 4:1'])
    const r = crearAnexo(pdf, apariciones, textos, { subrayar: true, comentarios: true, soloParrafos: false })
    expect(r.informe).toMatchObject({ resueltas: 2, enlaces: 2, comentarios: 2, paginasAnexo: 1, paginasTotales: 3 })
    expect(r.informe.noLocalizadas).toEqual([])

    const doc = mupdf.Document.openDocument(r.datos, 'application/pdf').asPDF()!
    const anexo = leerPagina(doc.loadPage(2)).texto.replaceAll(' ', ' ')
    expect(anexo).toContain('Texte biblice')
    expect(anexo).toContain('16 Verset de probă cu ș și ț.')
    const ida = doc.loadPage(0).getLinks()
    const vuelta = doc.loadPage(2).getLinks()
    expect(ida.map((l) => doc.resolveLink(l))).toEqual([2, 2])
    expect(vuelta.map((l) => doc.resolveLink(l))).toEqual([0, 0])
    const anot = (doc.loadPage(0) as mupdf.PDFPage).getAnnotations()
    expect(anot.map((a) => a.getType())).toEqual(['Highlight', 'Highlight'])
    expect(anot[0].getContents()).toBe(textos['ioan|3|16'])
  })

  it('cita sin texto: va a "sin resolver"', () => {
    const r = crearAnexo(pdf, detectarEnPdf(pdf), { 'ioan|3|16': 'x' }, { subrayar: false, comentarios: false, soloParrafos: false })
    expect(r.informe).toMatchObject({ enlaces: 1, comentarios: 0, sinResolver: ['Ioan 4:1'] })
  })

  it('filtrar conserva las páginas con encabezado de día', () => {
    const guia = pdfSintetico([['Portada'], ['Luni, 4 ianuarie'], ['Otra'], ['Joi, 7 ianuarie']])
    const r = filtrarPdf(guia)
    expect(r.conservadas).toEqual([1, 3])
    expect(mupdf.Document.openDocument(r.datos!, 'application/pdf').countPages()).toBe(2)
    expect(filtrarPdf(pdfSintetico([['nada']])).datos).toBeNull()
  })

  it('filtrar recorta por la línea de corte (TrimBox) solo si se pide y si existe', () => {
    // Página de imprenta: 30 pt de sangrado y marcas alrededor del tamaño final
    const doc = mupdf.Document.openDocument(pdfSintetico([['Luni, 4 ianuarie'], ['Joi, 7 ianuarie']]), 'application/pdf').asPDF()!
    const caja = (v: number[]) => {
      const a = doc.newArray()
      for (const n of v) a.push(n)
      return a
    }
    doc.findPage(0).put('TrimBox', caja([30, 30, 565, 812]))
    doc.findPage(0).put('BleedBox', caja([20, 20, 575, 822]))
    const guia = doc.saveToBuffer('').asUint8Array().slice()
    const cajas = (datos: Uint8Array) => {
      const pdf = mupdf.Document.openDocument(datos, 'application/pdf').asPDF()!
      return [0, 1].map((i) => pdf.loadPage(i).getBounds().map(Math.round))
    }

    const sin = filtrarPdf(guia)
    expect(sin.recortadas).toBe(0)
    expect(cajas(sin.datos!)).toEqual([[0, 0, 595, 842], [0, 0, 595, 842]])

    const con = filtrarPdf(guia, undefined, { recortar: true })
    expect(con.recortadas).toBe(1)
    // La página sin TrimBox se queda igual
    expect(cajas(con.datos!)).toEqual([[0, 0, 535, 782], [0, 0, 595, 842]])
    // El texto sigue ahí tras recortar
    const pdf = mupdf.Document.openDocument(con.datos!, 'application/pdf')
    expect(leerPagina(pdf.loadPage(0)).texto).toContain('Luni, 4 ianuarie')
  })
})

// ── Paridad con Python (material con derechos: solo en local) ─────────────
const REF = 'referencia/pdf'
const GUIA = '../lectiuneAudioGhid/ediciones/2027/trim01/SB_Instructori_1_2027_BT.pdf'
const hay = existsSync(`${REF}/2027T1_9_Final.pdf`)

describe.skipIf(!hay)('paridad PDF real', { timeout: 180_000 }, () => {
  const entrada = () => leer(`${REF}/2027T1_9_Final.pdf`)

  it('detecta las mismas citas', () => {
    expect(detectarEnPdf(entrada()).map(plano)).toEqual((json(`${REF}/citas.json`) as unknown[][]).flat())
  })

  // Textos que usó Python: los comentarios de los resaltados de su PDF (título = etiqueta)
  const textosDePython = (apariciones: Aparicion[]) => {
    const doc = mupdf.Document.openDocument(leer(`${REF}/2027T1_9_Final_con_textos.pdf`), 'application/pdf').asPDF()!
    const porEtiqueta = new Map<string, string>()
    for (let n = 0; n < doc.countPages(); n++) {
      for (const a of (doc.loadPage(n) as mupdf.PDFPage).getAnnotations()) {
        if (a.getType() === 'Highlight') porEtiqueta.set(a.getAuthor(), a.getContents().replaceAll('\r', '\n'))
      }
    }
    const res: Record<string, string> = {}
    for (const { referencia: r } of apariciones) {
      const t = porEtiqueta.get(etiqueta(r))
      if (t) res[clave(r)] = t
    }
    return res
  }

  /** Citas resaltadas por página y línea. PyMuPDF parte una cita justificada en varios trozos; mupdf.js no. */
  function citasResaltadas(datos: Uint8Array): string[] {
    const doc = mupdf.Document.openDocument(datos, 'application/pdf').asPDF()!
    const res = new Set<string>()
    for (let n = 0; n < doc.countPages(); n++) {
      for (const a of (doc.loadPage(n) as mupdf.PDFPage).getAnnotations()) {
        if (a.getType() === 'Highlight') res.add(`${n}|${a.getAuthor()}|${Math.round(a.getBounds()[1])}`)
      }
    }
    return [...res].sort()
  }

  it.each([
    ['con_textos', '2027T1_9_Final_con_textos.pdf', false],
    ['solo_parrafos', '2027T1_9_Final_solo_parrafos.pdf', true],
  ])('anexo %s: mismas entradas y citas resaltadas', (nombre, pdfPython, soloParrafos) => {
    const apariciones = detectarEnPdf(entrada())
    const r = crearAnexo(entrada(), apariciones, textosDePython(apariciones), { subrayar: true, comentarios: true, soloParrafos })
    const { informe } = r
    const py = json(`${REF}/anexo_${nombre}.json`)
    expect({
      apariciones: informe.apariciones, unicas: informe.unicas, resueltas: informe.resueltas,
      fuera_de_parrafo: informe.fueraDeParrafo, sin_resolver: informe.sinResolver, no_localizadas: informe.noLocalizadas,
    }).toEqual({
      apariciones: py.apariciones, unicas: py.unicas, resueltas: py.resueltas,
      fuera_de_parrafo: py.fuera_de_parrafo, sin_resolver: py.sin_resolver, no_localizadas: py.no_localizadas,
    })
    expect(citasResaltadas(r.datos)).toEqual(citasResaltadas(leer(`${REF}/${pdfPython}`)))
    console.log(nombre, 'enlaces web/python', informe.enlaces, py.enlaces, '· páginas anexo', informe.paginasAnexo, py.paginas_anexo, '· bytes', r.datos.length)
  })

  it.skipIf(!existsSync(GUIA))('filtra las mismas páginas que Python', () => {
    expect(filtrarPdf(leer(GUIA)).conservadas).toEqual(json(`${REF}/filtro.json`).conservadas)
  })
})
