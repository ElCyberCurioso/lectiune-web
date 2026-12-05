// Negrita y cursiva en los campos, preguntas del viernes numeradas, referencia del versículo
// aparte y "Studiul zilnic" en los pendientes
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { generarFinal } from '../../src/docx/generarFinal.ts'
import { generarDocumento } from '../../src/docx/generarWord.ts'
import { alternarMarca, conCentinelas, sinFormato, trozosFormato } from '../../src/modelo/formato.ts'
import { abrirProyecto } from '../../src/modelo/proyecto.ts'
import { pendientesLeccion } from '../../src/modelo/revision.ts'

const leer = (r: string) => new Uint8Array(readFileSync(r))
const proyecto = () => {
  const p = abrirProyecto(readFileSync('tests/fixtures/referencia/proyecto_sintetico.json', 'utf8'), '2026-12-02')
  p.lecciones = p.lecciones.slice(0, 2)
  return p
}
async function xmlFinal(p: ReturnType<typeof proyecto>): Promise<string> {
  const base = await generarDocumento(p, {
    inicial: leer('public/plantillas/plantillaLectiune.docx'),
    repetida: leer('public/plantillas/plantillaStudiu.docx'),
  })
  const r = await generarFinal(base.datos, 'x.docx', p, null)
  return (await JSZip.loadAsync(r.datos)).file('word/document.xml')!.async('string')
}
const parrafos = (xml: string) => xml.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)!

describe('marcas de formato', () => {
  it('**negrita**, *cursiva* y ***las dos***; las sueltas se quedan', () => {
    expect(trozosFormato('Un **mare** și *mic* și ***tot***.')).toEqual([
      { texto: 'Un ', negrita: false, cursiva: false },
      { texto: 'mare', negrita: true, cursiva: false },
      { texto: ' și ', negrita: false, cursiva: false },
      { texto: 'mic', negrita: false, cursiva: true },
      { texto: ' și ', negrita: false, cursiva: false },
      { texto: 'tot', negrita: true, cursiva: true },
      { texto: '.', negrita: false, cursiva: false },
    ])
    expect(sinFormato('Nota* de jos')).toBe('Nota* de jos')
    expect(trozosFormato('Fără format')).toEqual([{ texto: 'Fără format', negrita: false, cursiva: false }])
    expect(conCentinelas('a **b**')).toBe('a b')
  })

  it('poner y quitar la marca alrededor de la selección', () => {
    const r = alternarMarca('Un cuvânt aici', 3, 9, '**')
    expect(r.texto).toBe('Un **cuvânt** aici')
    expect(r.texto.slice(r.inicio, r.fin)).toBe('cuvânt')
    const q = alternarMarca(r.texto, r.inicio, r.fin, '**')
    expect(q.texto).toBe('Un cuvânt aici')
    // Varias líneas: cada una por separado, sin los espacios de los bordes
    expect(alternarMarca('unu \ndoi', 0, 8, '*').texto).toBe('*unu* \n*doi*')
  })
})

describe('documento final', () => {
  it('negrita y cursiva en un texto y en una pregunta del viernes', async () => {
    const p = proyecto()
    const tag = Object.keys(p.lecciones[0].campos_plan).find((k) => k.startsWith('texto'))!
    p.lecciones[0].campos_plan[tag] = 'Un **cuvânt** și *altul*.'
    p.lecciones[0].campos_plan.preguntaDiaria1 = 'De ce **acum**?'
    const xml = await xmlFinal(p)
    expect(xml).toMatch(/<w:r><w:rPr>(?:(?!<\/w:rPr>).)*<w:b\/><w:bCs\/>(?:(?!<\/w:rPr>).)*<\/w:rPr><w:t xml:space="preserve">cuvânt<\/w:t><\/w:r>/)
    expect(xml).toMatch(/<w:i\/><w:iCs\/>(?:(?!<\/w:rPr>).)*<\/w:rPr><w:t xml:space="preserve">altul<\/w:t>/)
    expect(xml).toMatch(/<w:b\/><w:bCs\/>(?:(?!<\/w:rPr>).)*<\/w:rPr><w:t>acum<\/w:t>/)
    expect(xml).not.toMatch(/\*\*|[]/)
  })

  it('preguntas del viernes numeradas desde 1 en cada lección', async () => {
    const texto = parrafos(await xmlFinal(proyecto())).map((x) => x.replace(/<[^>]+>/g, ''))
    expect(texto.filter((t) => /^\d\. Întrebare zilnică \d L1$/.test(t))).toEqual(
      [1, 2, 3, 4, 5].map((n) => `${n}. Întrebare zilnică ${n} L1`),
    )
    expect(texto).toContain('1. Întrebare zilnică 1 L2')
  })

  it('la referencia del versículo, en su propio párrafo a la derecha', async () => {
    const ps = parrafos(await xmlFinal(proyecto()))
    const i = ps.findIndex((x) => x.replace(/<[^>]+>/g, '').includes('Verset de memorat al lecției 1'))
    expect(ps[i].replace(/<[^>]+>/g, '')).not.toContain('Ioan 1:2')
    expect(ps[i]).toContain('<w:keepNext/>')
    expect(ps[i + 1].replace(/<[^>]+>/g, '')).toMatch(/^Ioan 1:2/)
    expect(ps[i + 1]).toContain('<w:jc w:val="right"/>')
  })
})

describe('campos sueltos del viernes', () => {
  it('"Suplimentar: <suplimentar>": la etiqueta sigue en negrita y el texto no', async () => {
    const p = proyecto()
    for (const l of p.lecciones) l.dia_configs.Viernes = { ...l.dia_configs.Viernes, tiene_suplimentar: true }
    p.lecciones[0].campos_plan.suplimentar = 'Ellen G. White, cap. 3'
    const par = parrafos(await xmlFinal(p)).find((x) => x.includes('Ellen G. White'))!
    const runs = par.match(/<w:r>[\s\S]*?<\/w:r>/g)!
    const run = (texto: string) => runs.find((r) => r.replace(/<[^>]+>/g, '').includes(texto))!
    expect(run('Suplimentar')).toContain('<w:b/>')
    expect(run('Ellen G. White')).not.toContain('<w:b/>')
    expect(par.replace(/<[^>]+>/g, '')).toBe('Suplimentar: Ellen G. White, cap. 3')
  })
})

describe('pendientes', () => {
  it('"Studiul zilnic" (activado por defecto) sin rellenar cuenta como pendiente', () => {
    const l = proyecto().lecciones[0]
    expect(pendientesLeccion(l).map((x) => x.tag)).toContain('studiulZilnic')
    l.campos_plan.studiulZilnic = 'ZILNIC: Psalmii 1'
    expect(pendientesLeccion(l).map((x) => x.tag)).not.toContain('studiulZilnic')
  })
})
