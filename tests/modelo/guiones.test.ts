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

  it('activados en la estructura, cada lección rellena su aparición de los marcadores', async () => {
    const p = proyecto()
    for (const l of p.lecciones) l.dia_configs.Viernes = { ...l.dia_configs.Viernes, tiene_studiul_zilnic: true }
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

  it('la estructura guarda las opciones solo si están activadas', () => {
    const cfg = configDesdeEditor('Viernes', { ...fijasDe(configPorDefecto('Viernes')), tiene_suplimentar: true }, [])
    expect(cfg.tiene_suplimentar).toBe(true)
    expect('tiene_studiul_zilnic' in cfg).toBe(false)
    expect(diaConfigDesdeDict(JSON.parse(JSON.stringify(cfg))).tiene_suplimentar).toBe(true)
    expect('tiene_suplimentar' in configPorDefecto('Viernes')).toBe(false)
  })

  it('con párrafos dentro de un campo, Word no estira la línea anterior al salto', async () => {
    const p = proyecto()
    expect((await generar(p)).settings).not.toContain('doNotExpandShiftReturn')
    const tag = Object.keys(p.lecciones[0].campos_plan).find((k) => k.startsWith('texto'))!
    p.lecciones[0].campos_plan[tag] = 'Primul.\nAl doilea.'
    expect((await generar(p)).settings).toMatch(/<w:compat><w:doNotExpandShiftReturn\/>/)
  })
})
