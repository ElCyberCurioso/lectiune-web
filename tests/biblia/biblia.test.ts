import { DOMParser } from '@xmldom/xmldom'
import { describe, expect, it } from 'vitest'
import { rangoCompleto, textoVersiculos } from '../../src/biblia/cliente.ts'
import { extraerVersiculos, limpiarVersiculo, type DocumentoHtml } from '../../src/biblia/parser.ts'
import { normalizar, parsearRango, parsearReferenciaBiblica, parsearReferenciaOCapitulo } from '../../src/biblia/referencia.ts'

describe('referencias', () => {
  it.each([
    ['Geneza 1:1', 'geneza', '1', '1'],
    ['  exodul 3:1,3,5 ', 'exodul', '3', '1,3,5'],
    ['1 Corinteni 13:4-7', '1-corinteni', '13', '4-7'],
    ['Ioan3:16', 'ioan', '3', '16'],
    ['TEFANIA 1 : 2', 'tefania', '1', '2'],
    ['2 Regi 4:1', '2-imparati', '4', '1'],
    ['Cântarea Cântărilor 2:1', 'cantarea-cantarilor', '2', '1'],
  ])('%s', (texto, slug, capitulo, rango) => {
    expect(parsearReferenciaBiblica(texto)).toEqual({ slug, capitulo, rango })
  })

  it.each(['', 'Geneza 1', 'Geneza:3', 'Inventado 1:1', 'Ioan 3:'])('no reconoce %j', (texto) => {
    expect(parsearReferenciaBiblica(texto)).toBeNull()
  })

  it('normalizar y rangos', () => {
    expect(normalizar('  Judecătorii  ')).toBe('judecatorii')
    expect(parsearRango('5-7, 1,6,x,3-y,')).toEqual([1, 5, 6, 7])
    expect(parsearRango('7-5')).toEqual([])
  })
})

describe('capítulo entero', () => {
  it.each([
    ['Ioan 2', { slug: 'ioan', capitulo: '2', rango: '' }],
    ['Ioan 2:', { slug: 'ioan', capitulo: '2', rango: '' }],
    [' 1 Corinteni 13 ', { slug: '1-corinteni', capitulo: '13', rango: '' }],
    ['Ioan 3:16', { slug: 'ioan', capitulo: '3', rango: '16' }],
  ])('%j', (texto, esperado) => {
    expect(parsearReferenciaOCapitulo(texto)).toEqual(esperado)
  })

  it.each(['', 'Ioan', 'Ioan 22', 'Inventado 1', 'Ioan 0'])('no reconoce %j', (texto) => {
    expect(parsearReferenciaOCapitulo(texto)).toBeNull()
  })

  it('el rango completo vuelca todos los versículos', () => {
    const cap = { 1: 'a', 2: 'b', 3: 'c' }
    expect(rangoCompleto(cap)).toBe('1-3')
    expect(textoVersiculos(cap, rangoCompleto(cap))).toBe(['1 a', '2 b', '3 c'].join('\n'))
  })
})

describe('parser', () => {
  it('limpia número, asteriscos y espacios antes de puntuación', () => {
    expect(limpiarVersiculo('16 Fiindcă *atât de  mult ** , a iubit .', 16)).toBe('Fiindcă atât de mult, a iubit.')
  })

  it('quita la primera copia de un versículo duplicado', () => {
    const v = 'La început, Dumnezeu a făcut cerurile'
    expect(limpiarVersiculo(`1 ${v} x ${v} și pământul.`, 1)).toBe(`${v} și pământul.`)
  })

  it('extrae los li.verset y compone el rango', () => {
    const html =
      '<html><body><ul><li class="verset" id="verset_ioan_3_1"><span>1</span> Era un om<sup>*</sup> .</li>' +
      '<li class="otro" id="x_2">no</li><li class="verset x" id="verset_ioan_3_2"><b>2</b>El a venit</li></ul></body></html>'
    const cap = extraerVersiculos(new DOMParser().parseFromString(html, 'text/html') as unknown as DocumentoHtml)
    expect(cap).toEqual({ 1: 'Era un om.', 2: 'El a venit' })
    expect(textoVersiculos(cap, '2,1,9')).toBe('1 Era un om.\n2 El a venit')
  })
})
