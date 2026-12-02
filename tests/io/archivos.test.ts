import { describe, expect, it } from 'vitest'
import { conExtension, siguienteVersion } from '../../src/io/archivos.ts'

describe('siguienteVersion', () => {
  it.each([
    ['2027T1.json', '2027T1_1.json'],
    ['2027T1_1.json', '2027T1_2.json'],
    ['2027T1_9.json', '2027T1_10.json'],
    ['2027T1_10.json', '2027T1_11.json'],
    ['proyecto', 'proyecto_1.json'],
    ['mi.proyecto_3.json', 'mi.proyecto_4.json'],
    ['.json', 'proyecto_1.json'],
  ])('%s → %s', (nombre, esperado) => {
    expect(siguienteVersion(nombre)).toBe(esperado)
  })
})

describe('conExtension', () => {
  it('añade la extensión solo si falta', () => {
    expect(conExtension('Lectiune', '.docx')).toBe('Lectiune.docx')
    expect(conExtension('Lectiune.docx', '.docx')).toBe('Lectiune.docx')
    expect(conExtension('Lectiune.DOCX', '.docx')).toBe('Lectiune.DOCX')
  })
})
