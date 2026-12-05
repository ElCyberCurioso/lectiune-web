// Guiones de corte y párrafos en texto copiado de un PDF; párrafos de un campo en Word
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { generarDocumento } from '../../src/docx/generarWord.ts'
import { abrirProyecto } from '../../src/modelo/proyecto.ts'
import { generarFinal, parrafosEnWord } from '../../src/docx/generarFinal.ts'
import { guionDeCorte, parrafosDeLineas, textoPegado, unirLineas, vocabulario } from '../../src/modelo/guiones.ts'
import { parrafosDeTexto } from '../../src/modelo/reparto.ts'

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
  it('cada salto de línea pasa a tabulador (salto con sangría)', () => {
    expect(parrafosEnWord('Unu.\nDoi.\r\n\tTrei.\n')).toBe('Unu.\tDoi.\tTrei.')
    expect(parrafosEnWord('\tCu retragere')).toBe('\tCu retragere')
    expect(parrafosEnWord('Fără salt ')).toBe('Fără salt ')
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

  it('cada lección rellena su aparición de los marcadores', async () => {
    const p = proyecto()
    p.lecciones[0].campos_plan.studiulZilnic = 'ZILNIC: Psalmii 1'
    p.lecciones[1].campos_plan.studiulZilnic = 'ZILNIC: Psalmii 2'
    p.lecciones[1].campos_plan.suplimentarAutor = 'Ellen G. White, cap. 3'
    const { texto, avisos } = await generar(p)
    expect(texto.indexOf('ZILNIC: Psalmii 1')).toBeLessThan(texto.indexOf('ZILNIC: Psalmii 2'))
    expect(texto).not.toContain('&lt;studiul zilnic&gt;')
    expect(texto).toContain('Ellen G. White, cap. 3')
    // La lección 1 no tiene autor: su marcador se queda, como en el escritorio
    expect(texto).toContain('&lt;autor, carte și capitol&gt;')
    expect(avisos.filter((a) => a.codigo === 'campoViernesSinMarcador')).toEqual([])
  })

  it('el opcional sin marcador en la plantilla avisa', async () => {
    const p = proyecto()
    p.lecciones[0].campos_plan.suplimentar = 'Ceva în plus'
    const { avisos } = await generar(p)
    expect(avisos).toContainEqual({ codigo: 'campoViernesSinMarcador', params: { tag: '<suplimentar>', leccion: '1' } })
  })

  it('con párrafos dentro de un campo, Word no estira la línea anterior al salto', async () => {
    const p = proyecto()
    expect((await generar(p)).settings).not.toContain('doNotExpandShiftReturn')
    const tag = Object.keys(p.lecciones[0].campos_plan).find((k) => k.startsWith('texto'))!
    p.lecciones[0].campos_plan[tag] = 'Primul.\nAl doilea.'
    expect((await generar(p)).settings).toMatch(/<w:compat><w:doNotExpandShiftReturn\/>/)
  })
})
