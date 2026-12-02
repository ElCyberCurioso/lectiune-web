import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { PaqueteDocx } from '../../src/docx/paquete.ts'
import { ponerTextoRun, runs, textoParrafo, textoRun } from '../../src/docx/parrafos.ts'
import { sustituirTagsParrafo } from '../../src/docx/tags.ts'
import { NS_W, documentoDe, hijosW, parsearXml, primerHijoW, serializarXml } from '../../src/docx/xml.ts'

const W = `xmlns:w="${NS_W}"`

function parrafo(interior: string) {
  const doc = parsearXml(`<w:p ${W}>${interior}</w:p>`)
  return doc.documentElement!
}

describe('textoRun / ponerTextoRun (semántica python-docx)', () => {
  it('traduce tab, saltos y guion sin corte', () => {
    const p = parrafo(
      '<w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:cr/><w:br w:type="page"/><w:noBreakHyphen/></w:r>',
    )
    expect(textoRun(runs(p)[0])).toBe('a\tb\n\n-')
  })

  it('escribe tab y saltos como elementos y conserva w:rPr', () => {
    const p = parrafo('<w:r><w:rPr><w:b/></w:rPr><w:t>viejo</w:t></w:r>')
    const r = runs(p)[0]
    ponerTextoRun(r, ' uno\tdos\nfin')
    const nombres = hijosW(r).map((e) => e.localName)
    expect(nombres).toEqual(['rPr', 't', 'tab', 't', 'br', 't'])
    expect(serializarXml(documentoDe(r))).toContain('xml:space="preserve"> uno</w:t>')
    expect(textoRun(r)).toBe(' uno\tdos\nfin')
  })

  it('incluye el texto de los hipervínculos en el párrafo pero no en runs()', () => {
    const p = parrafo('<w:r><w:t>a</w:t></w:r><w:hyperlink><w:r><w:t>b</w:t></w:r></w:hyperlink>')
    expect(textoParrafo(p)).toBe('ab')
    expect(runs(p)).toHaveLength(1)
  })
})

describe('sustituirTagsParrafo', () => {
  it('sustituye dentro de un run conservando el formato', () => {
    const p = parrafo('<w:r><w:rPr><w:i/></w:rPr><w:t>Hola &lt;nombre&gt;!</w:t></w:r>')
    sustituirTagsParrafo(p, { '<nombre>': 'Ana $1' })
    expect(textoParrafo(p)).toBe('Hola Ana $1!')
    expect(primerHijoW(runs(p)[0], 'rPr')).not.toBeNull()
  })

  it('une los runs cuando el tag está partido', () => {
    const p = parrafo('<w:r><w:t>&lt;preguntaDiaria</w:t></w:r><w:r><w:t>1&gt;</w:t></w:r>')
    sustituirTagsParrafo(p, { '<preguntaDiaria1>': 'Întrebare ș ț' })
    expect(textoParrafo(p)).toBe('Întrebare ș ț')
    expect(textoRun(runs(p)[1])).toBe('')
  })
})

describe('plantillaStudiu.docx real', () => {
  it('rellena las 5 preguntas diarias aunque Word partiera las dos primeras', async () => {
    const datos = await readFile(new URL('../../public/plantillas/plantillaStudiu.docx', import.meta.url))
    const paquete = await PaqueteDocx.abrir(datos)
    const doc = await paquete.xml('word/document.xml')
    const body = primerHijoW(doc.documentElement!, 'body')!
    const parrafos = hijosW(body, 'p')

    const conTag = (k: number) => parrafos.find((p) => textoParrafo(p).includes(`<preguntaDiaria${k}>`))
    // Comprueba que el caso difícil existe de verdad en la plantilla
    const p1 = conTag(1)!
    expect(runs(p1).some((r) => textoRun(r).includes('<preguntaDiaria1>'))).toBe(false)

    const reemplazos = Object.fromEntries(
      [1, 2, 3, 4, 5].map((k) => [`<preguntaDiaria${k}>`, `Întrebarea ${k}: ș ț ă î â?`]),
    )
    for (const p of parrafos) sustituirTagsParrafo(p, reemplazos)

    const texto = parrafos.map(textoParrafo).join('\n')
    expect(texto).not.toMatch(/<preguntaDiaria\d>/)
    for (let k = 1; k <= 5; k++) expect(texto).toContain(`Întrebarea ${k}: ș ț ă î â?`)

    // El paquete se vuelve a generar y a abrir sin errores
    const salida = await paquete.generar()
    const reabierto = await PaqueteDocx.abrir(salida)
    const xml = serializarXml(await reabierto.xml('word/document.xml'))
    expect(xml.startsWith('<?xml')).toBe(true)
    expect(xml).toContain('Întrebarea 5')
  })
})
