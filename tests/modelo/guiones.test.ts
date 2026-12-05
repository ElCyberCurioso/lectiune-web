// Guiones de corte y párrafos en texto copiado de un PDF; párrafos de un campo en Word
import { describe, expect, it } from 'vitest'
import { parrafosEnWord } from '../../src/docx/generarFinal.ts'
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
