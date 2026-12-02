import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { abrirDocumento, secciones } from '../../src/docx/documento.ts'
import { ErrorDocx } from '../../src/docx/errores.ts'
import { expandirContenido, tipoDeTag } from '../../src/docx/expandir.ts'
import { camposNumerados, generarFinal, nombreFinal, paresDia } from '../../src/docx/generarFinal.ts'
import { generarDocumento } from '../../src/docx/generarWord.ts'
import { celdasPorFila, ponerTextoRun } from '../../src/docx/parrafos.ts'
import { sustituirTagsDocumento } from '../../src/docx/tags.ts'
import { NS_W, hijosW, parsearXml, serializarXml } from '../../src/docx/xml.ts'
import { abrirProyecto, leccionVacia } from '../../src/modelo/proyecto.ts'

const W = `xmlns:w="${NS_W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`

/** .docx mínimo con el cuerpo dado (sin cabeceras, pies ni estilos). */
async function docxMinimo(cuerpo: string): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  )
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  )
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${cuerpo}</w:body></w:document>`)
  return zip.generateAsync({ type: 'uint8array' })
}

function run(xml = '<w:r/>') {
  const doc = parsearXml(`<w:p ${W}>${xml}</w:p>`)
  return hijosW(doc.documentElement!, 'r')[0]
}

describe('run.text de python-docx', () => {
  it.each([
    [' a', true],
    ['a\u00a0', true],
    ['a\u2003', true],
    ['a\ufeff', false],
    ['a b', false],
  ])('xml:space="preserve" para %j → %s', (texto, preservar) => {
    const r = run()
    ponerTextoRun(r, texto)
    expect(serializarXml(r.ownerDocument!).includes('xml:space="preserve"')).toBe(preservar)
  })

  it('tabuladores y saltos', () => {
    const r = run('<w:r><w:rPr><w:b/></w:rPr><w:t>x</w:t></w:r>')
    ponerTextoRun(r, 'a\tb\nc\rd')
    expect(hijosW(r).map((e) => e.localName)).toEqual(['rPr', 't', 'tab', 't', 'br', 't', 'br', 't'])
  })

  it('rechaza caracteres que no admite XML, como lxml', () => {
    expect(() => ponerTextoRun(run(), 'a\u000bb')).toThrow(ErrorDocx)
    expect(() => ponerTextoRun(run(), 'a\u0000')).toThrow(/caracterNoValido/)
    expect(() => ponerTextoRun(run(), 'emoji 😀 ok')).not.toThrow()
  })
})

describe('celdas de tabla de python-docx', () => {
  it('repite las celdas combinadas (gridSpan y vMerge)', () => {
    const doc = parsearXml(
      `<w:tbl ${W}><w:tblGrid><w:gridCol/><w:gridCol/></w:tblGrid>` +
        '<w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p/></w:tc></w:tr>' +
        '<w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p/></w:tc><w:tc><w:p/></w:tc></w:tr>' +
        '<w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc><w:tc><w:p/></w:tc></w:tr></w:tbl>',
    )
    const filas = celdasPorFila(doc.documentElement!)
    const tcs = hijosW(doc.documentElement!, 'tr').map((tr) => hijosW(tr, 'tc'))
    expect(filas[0]).toEqual([tcs[0][0], tcs[0][0]])
    expect(filas[1]).toEqual([tcs[1][0], tcs[1][1]])
    expect(filas[2]).toEqual([tcs[1][0], tcs[2][1]])
  })
})

describe('sustituirTagsDocumento', () => {
  it('crea cabecera y pie por defecto en la primera sección, como python-docx', async () => {
    const doc = await abrirDocumento(
      await docxMinimo('<w:p><w:r><w:t>&lt;a&gt; y &lt;b&gt;</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="1"/><w:titlePg/></w:sectPr>'),
    )
    const encontrados = await sustituirTagsDocumento(doc, { '<a>': 1, '<b>': 'dos', '<c>': 'x' })
    expect([...encontrados]).toEqual(['<a>', '<b>'])
    const sectPr = secciones(doc.body)[0]
    expect(hijosW(sectPr).map((e) => e.localName)).toEqual(['headerReference', 'footerReference', 'pgSz', 'titlePg'])
    const zip = await JSZip.loadAsync(await doc.paquete.generar())
    expect(await zip.file('word/document.xml')!.async('string')).toContain('1 y dos')
    expect(await zip.file('word/header1.xml')!.async('string')).toContain('w:val="Header"')
    expect(await zip.file('word/footer1.xml')!.async('string')).toContain('w:val="Footer"')
    const rels = await zip.file('word/_rels/document.xml.rels')!.async('string')
    expect(rels).toMatch(/Id="rId1"[^>]*header1\.xml/)
    expect(rels).toMatch(/Id="rId2"[^>]*footer1\.xml/)
    const tipos = await zip.file('[Content_Types].xml')!.async('string')
    expect(tipos).toContain('/word/header1.xml')
    expect(tipos).toContain('/word/footer1.xml')
  })
})

describe('expandirContenido', () => {
  it('texto con tabuladores y versículos con número en superíndice', async () => {
    const doc = await abrirDocumento(
      await docxMinimo('<w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:rPr><w:i/></w:rPr><w:t>&lt;contenidoX&gt;</w:t></w:r></w:p><w:sectPr/>'),
    )
    expect(expandirContenido(doc, '<contenidoNo>', [], null)).toBe(0)
    const n = expandirContenido(
      doc,
      '<contenidoX>',
      [
        ['textoLunes1', '\tSangría\tsegunda'],
        ['referencia', 'Ioan 3:16', false],
        ['versiculoLeccion', '16 Fiindcă atât\n\n17 Căci\nsin número  \n'],
      ],
      null,
    )
    expect(n).toBe(1)
    const ps = hijosW(doc.body, 'p')
    // texto, vacío, referencia (sin vacío detrás), versículos, vacío
    expect(ps).toHaveLength(5)
    const xml = (i: number) => serializarXml(ps[i] as never)
    expect(hijosW(hijosW(ps[0], 'r')[0]).map((e) => e.localName)).toEqual(['rPr', 'tab', 't', 'br', 'tab', 't'])
    expect(xml(0)).toContain('<w:jc w:val="both"/>')
    expect(xml(1)).toMatch(/^<w:p[^>]*\/>$/)
    expect(xml(2)).toContain('>Ioan 3:16<')
    const runsV = hijosW(ps[3], 'r')
    expect(runsV.map((r) => r.textContent)).toEqual(['16', ' Fiindcă atât', '', '17', ' Căci', '', 'sin número'])
    expect(serializarXml(runsV[0] as never)).toContain('<w:i/><w:vertAlign w:val="superscript"/>')
  })

  it('tipo de referencia por tag', () => {
    expect(['tituloLunes', 'textoLunes2', 'conclusionLunes', 'preguntaDiaria1', 'versiculoLeccion', 'referencia', 'otro'].map(tipoDeTag))
      .toEqual(['titulo', 'texto', 'conclusion', 'pregunta', 'versiculo', 'referencia', 'texto'])
  })
})

describe('paso 4: campos', () => {
  it('numera las preguntas de estudio por lección y no las diarias', () => {
    const l = leccionVacia()
    l.dia_configs.Sabado.tag_order = ['preguntaSabado1', 'textoSabado1']
    l.dia_configs.Domingo.tag_order = ['preguntaDomingo1', 'preguntaDomingo2']
    l.dia_configs.Viernes.tag_order = ['preguntaDiaria1']
    l.campos_plan = { preguntaSabado1: 'A', preguntaDomingo2: 'C', preguntaDiaria1: 'D' }
    expect(camposNumerados(l)).toEqual({ preguntaSabado1: '1. A', preguntaDomingo2: '3. C', preguntaDiaria1: 'D' })
  })

  it('bloque bíblico: referencia + versículos', () => {
    const l = leccionVacia()
    l.dia_configs.Lunes.tag_order = ['tituloLunes', 'textoLunes1', 'textoLunes2', 'preguntaLunes1']
    l.textos_biblicos = { textoLunes1: { libro: 'Ioan', capitulo: '3', rango: '16', texto: '16 Fiindcă' } }
    l.campos_plan = { textoLunes2: 'Comentario', preguntaLunes1: 'P' }
    expect(paresDia(l, camposNumerados(l), 'Lunes')).toEqual([
      ['referencia', 'Ioan 3:16', false],
      ['versiculoLeccion', '16 Fiindcă', true],
      ['textoLunes2', 'Comentario', true],
      ['preguntaLunes1', '1. P', true],
    ])
  })

  it('nombre de salida como os.path.splitext', () => {
    expect(nombreFinal('2027T1.docx')).toBe('2027T1_Final.docx')
    expect(nombreFinal('C:\\x\\a.b.docx')).toBe('a.b_Final.docx')
    expect(nombreFinal('.docx')).toBe('.docx_Final.docx')
  })
})

describe('avisos', () => {
  const leer = (r: string) => new Uint8Array(readFileSync(r))
  const proyecto = () =>
    abrirProyecto(readFileSync('tests/fixtures/referencia/proyecto_sintetico.json', 'utf8'), '2026-12-02')

  it('preguntas del viernes sin tag en la plantilla y tags sin sustituir', async () => {
    // Lección 2: 3 preguntas (quedan <preguntaDiaria4> y <preguntaDiaria5>); lección 3: 7 (sobran 6 y 7)
    const p = proyecto()
    const paso2 = await generarDocumento(p, {
      inicial: leer('public/plantillas/plantillaLectiune.docx'),
      repetida: leer('public/plantillas/plantillaStudiu.docx'),
    })
    const codigos = paso2.avisos.map((a) => `${a.codigo} ${JSON.stringify(a.params)}`)
    expect(codigos).toEqual([
      'preguntaViernesSinTag {"tag":"<preguntaDiaria6>","lecciones":"3"}',
      'preguntaViernesSinTag {"tag":"<preguntaDiaria7>","lecciones":"3"}',
      'tagsSinSustituir {"tags":"<preguntaDiaria4> <preguntaDiaria5>"}',
    ])
    const final = await generarFinal(paso2.datos, paso2.nombre, p, null)
    expect(final.avisos.map((a) => a.codigo)).toEqual(['preguntaViernesSinTag', 'preguntaViernesSinTag', 'tagsSinSustituir'])
  })

  it('errores de validación', async () => {
    const p = proyecto()
    p.titulo_leccion = ''
    await expect(generarDocumento(p, { inicial: null, repetida: null })).rejects.toMatchObject({ codigo: 'faltanDatosGenerales' })
    const q = proyecto()
    await expect(generarDocumento(q, { inicial: null, repetida: null })).rejects.toMatchObject({ codigo: 'faltaPlantillaInicial' })
    q.usar_plantilla_inicial = false
    q.usar_plantilla_repetida = false
    await expect(generarDocumento(q, { inicial: null, repetida: null })).rejects.toMatchObject({ codigo: 'sinContenido' })
    await expect(generarFinal(new Uint8Array([1, 2, 3]), 'x.docx', q, null)).rejects.toMatchObject({ codigo: 'noEsWord' })
  })
})

describe('textos de errores y avisos', () => {
  const claves = (o: object, pre = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? claves(v, `${pre}${k}.`) : [`${pre}${k}`]))

  it('cada código de src/docx tiene texto en español y rumano', async () => {
    const { default: es } = await import('../../src/i18n/es.ts')
    const { default: ro } = await import('../../src/i18n/ro.ts')
    expect(claves(ro).sort()).toEqual(claves(es).sort())
    const fuente = ['componer', 'documento', 'errores', 'generarFinal', 'generarWord', 'parrafos']
      .map((f) => readFileSync(`src/docx/${f}.ts`, 'utf8'))
      .join('\n')
    const errores = [...fuente.matchAll(/ErrorDocx\('(\w+)'/g)].map((m) => m[1])
    const avisos = [...fuente.matchAll(/(?:codigo: |avisar\()'(\w+)'/g)].map((m) => m[1])
    expect(errores.length).toBeGreaterThan(5)
    expect(avisos.length).toBeGreaterThan(3)
    for (const c of errores) expect(es.docx.errores, c).toHaveProperty(c)
    for (const c of avisos) expect(es.docx.avisos, c).toHaveProperty(c)
  })
})
