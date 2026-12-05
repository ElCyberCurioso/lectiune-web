// Guiones de corte y párrafos en texto copiado de un PDF; párrafos de un campo en Word
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { generarDocumento } from '../../src/docx/generarWord.ts'
import { abrirProyecto } from '../../src/modelo/proyecto.ts'
import { generarFinal, parrafosEnWord } from '../../src/docx/generarFinal.ts'
import { guionDeCorte, parrafosDeLineas, textoPegado, unirLineas, vocabulario } from '../../src/modelo/guiones.ts'
import { parrafosDeTexto } from '../../src/modelo/reparto.ts'
import { configDesdeEditor, fijasDe } from '../../src/modelo/disenador.ts'
import { configPorDefecto, diaConfigDesdeDict } from '../../src/modelo/estructura.ts'

describe('guiones de corte', () => {
  it('el resto del texto decide los dudosos (pronombres que también son finales de palabra)', () => {
    const voc = vocabulario(['Aceste evenimente și versetele poporului.', 'Gândește-te la ele.'])
    expect(unirLineas(['marile evenimen-', 'te ale istoriei'], voc)).toBe('marile evenimente ale istoriei')
    expect(unirLineas(['citește versete-', 'le din nou'], voc)).toBe('citește versetele din nou')
    expect(unirLineas(['istoria poporu-', 'lui ales'], voc)).toBe('istoria poporului ales')
    expect(unirLineas(['Gândește-', 'te bine'], voc)).toBe('Gândește-te bine')
  })

  it('sin vocabulario: "-lui" siempre parte la palabra; los pronombres se quedan', () => {
    expect(unirLineas(['Tată-', 'lui'])).toBe('Tatălui')
    expect(unirLineas(['folosește-', 'le'])).toBe('folosește-le')
    expect(guionDeCorte('Medo', 'Persia')).toBe(false)
  })
})

describe('párrafos de texto copiado', () => {
  const LINEAS = [
    'Primul paragraf este destul de lung ca să fie rupt pe mai multe',
    'rânduri, iar cuvintele se despart cu cratimă la sfârșitul rându-',
    'lui, ca în carte.',
    '\tAl doilea paragraf începe cu o retragere și continuă și el pe',
    'încă un rând până la capăt.',
    'Al treilea paragraf nu are retragere, dar cel de dinainte s-a',
    'terminat cu un rând scurt.',
  ]

  it('sangría y línea final corta separan párrafos; las líneas se unen', () => {
    expect(parrafosDeLineas(LINEAS)).toEqual([
      'Primul paragraf este destul de lung ca să fie rupt pe mai multe rânduri, iar cuvintele se despart cu cratimă la sfârșitul rândului, ca în carte.',
      'Al doilea paragraf începe cu o retragere și continuă și el pe încă un rând până la capăt.',
      'Al treilea paragraf nu are retragere, dar cel de dinainte s-a terminat cu un rând scurt.',
    ])
  })

  it('al pegar en un campo: un párrafo por línea', () => {
    expect(textoPegado(LINEAS.join('\r\n')).split('\n')).toHaveLength(3)
    expect(textoPegado('Unu.\n\nDoi.')).toBe('Unu.\nDoi.')
  })

  it('el pegado inteligente también separa los párrafos sin línea en blanco', () => {
    expect(parrafosDeTexto(LINEAS.join('\n')).map((p) => p.texto.slice(0, 12))).toEqual([
      'Primul parag', 'Al doilea pa', 'Al treilea p',
    ])
  })
})

describe('párrafos de un campo en Word', () => {
  it('cada línea es un párrafo; las vacías no cuentan; una sola línea, tal cual', () => {
    expect(parrafosEnWord('Unu.\n\nDoi. \r\n\tTrei.\n')).toEqual(['Unu.', 'Doi.', '\tTrei.'])
    expect(parrafosEnWord('\tCu retragere')).toEqual(['\tCu retragere'])
    expect(parrafosEnWord('Fără salt ')).toEqual(['Fără salt '])
    expect(parrafosEnWord('')).toEqual([''])
  })
})

describe('campos sueltos del viernes y justificado', () => {
  const leer = (r: string) => new Uint8Array(readFileSync(r))
  const proyecto = () => {
    const p = abrirProyecto(readFileSync('tests/fixtures/referencia/proyecto_sintetico.json', 'utf8'), '2026-12-02')
    p.lecciones = p.lecciones.slice(0, 2)
    return p
  }
  const generar = async (p: ReturnType<typeof proyecto>) => {
    const base = await generarDocumento(p, {
      inicial: leer('public/plantillas/plantillaLectiune.docx'),
      repetida: leer('public/plantillas/plantillaStudiu.docx'),
    })
    const r = await generarFinal(base.datos, 'x.docx', p, null)
    const zip = await JSZip.loadAsync(r.datos)
    const texto = (await zip.file('word/document.xml')!.async('string')).replace(/<[^>]+>/g, '')
    const settings = await zip.file('word/settings.xml')!.async('string')
    return { texto, settings, avisos: r.avisos }
  }

  it('"Studiul zilnic" viene activado: cada lección rellena su aparición del marcador', async () => {
    const p = proyecto()
    p.lecciones[0].campos_plan.studiulZilnic = 'ZILNIC: Psalmii 1'
    p.lecciones[1].campos_plan.studiulZilnic = 'ZILNIC: Psalmii 2'
    p.lecciones[1].campos_plan.suplimentar = 'Ellen G. White, cap. 3'
    const { texto, avisos } = await generar(p)
    expect(texto.indexOf('ZILNIC: Psalmii 1')).toBeLessThan(texto.indexOf('ZILNIC: Psalmii 2'))
    // "Suplimentar" no está activado: su párrafo (con la etiqueta) se quita aunque haya texto
    expect(texto).not.toContain('Ellen G. White')
    expect(texto).not.toContain('Suplimentar:')
    expect(texto).not.toMatch(/&lt;(suplimentar|studiul zilnic)&gt;/)
    expect(avisos.filter((x) => x.codigo === 'campoViernesSinMarcador')).toEqual([])
  })

  it('activado: "Suplimentar: <suplimentar>" se rellena; vacío, se quita', async () => {
    const p = proyecto()
    for (const l of p.lecciones) l.dia_configs.Viernes = { ...l.dia_configs.Viernes, tiene_suplimentar: true }
    p.lecciones[1].campos_plan.suplimentar = 'Ellen G. White, cap. 3'
    const { texto } = await generar(p)
    expect(texto.match(/Suplimentar:/g)).toHaveLength(1)
    expect(texto).toMatch(/Suplimentar:\s+Ellen G\. White, cap\. 3/)
  })

  it('la estructura guarda las opciones solo si no tienen su valor por defecto', () => {
    expect(fijasDe(configPorDefecto('Viernes'))).toMatchObject({ tiene_suplimentar: false, tiene_studiul_zilnic: true })
    const fijas = { ...fijasDe(configPorDefecto('Viernes')), tiene_suplimentar: true, tiene_studiul_zilnic: false }
    const cfg = configDesdeEditor('Viernes', fijas, [])
    expect(cfg).toMatchObject({ tiene_suplimentar: true, tiene_studiul_zilnic: false })
    expect(fijasDe(diaConfigDesdeDict(JSON.parse(JSON.stringify(cfg))))).toMatchObject({ tiene_suplimentar: true, tiene_studiul_zilnic: false })
    expect(Object.keys(configPorDefecto('Viernes')).some((k) => k.startsWith('tiene_s'))).toBe(false)
  })

  it('sin "Studiul zilnic" en la estructura, su párrafo se quita', async () => {
    const p = proyecto()
    for (const l of p.lecciones) l.dia_configs.Viernes = { ...l.dia_configs.Viernes, tiene_studiul_zilnic: false }
    p.lecciones[0].campos_plan.studiulZilnic = 'ZILNIC: Psalmii 1'
    const { texto } = await generar(p)
    expect(texto).not.toContain('ZILNIC')
    expect(texto).not.toContain('&lt;studiul zilnic&gt;')
  })

  it('varios párrafos en un campo: cada uno en su párrafo, con una línea en blanco entre ellos', async () => {
    const p = proyecto()
    const tag = Object.keys(p.lecciones[0].campos_plan).find((k) => k.startsWith('texto'))!
    p.lecciones[0].campos_plan[tag] = 'Primul paragraf.\nAl doilea paragraf.'
    const base = await generarDocumento(p, {
      inicial: leer('public/plantillas/plantillaLectiune.docx'),
      repetida: leer('public/plantillas/plantillaStudiu.docx'),
    })
    const r = await generarFinal(base.datos, 'x.docx', p, null)
    const xml = await (await JSZip.loadAsync(r.datos)).file('word/document.xml')!.async('string')
    const parrafos = xml.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)!.map((x) => x.replace(/<[^>]+>/g, ''))
    const i = parrafos.indexOf('Primul paragraf.')
    expect(parrafos.slice(i, i + 3)).toEqual(['Primul paragraf.', '', 'Al doilea paragraf.'])
  })

  it('con saltos de línea dentro de un párrafo (Tab), Word no estira la línea anterior', async () => {
    const p = proyecto()
    const tag = Object.keys(p.lecciones[0].campos_plan).find((k) => k.startsWith('texto'))!
    p.lecciones[0].campos_plan[tag] = 'Primul.\nAl doilea.'
    expect((await generar(p)).settings).not.toContain('doNotExpandShiftReturn')
    p.lecciones[0].campos_plan[tag] = 'Primul.\tAl doilea.'
    expect((await generar(p)).settings).toMatch(/<w:compat><w:doNotExpandShiftReturn\/>/)
  })
})
