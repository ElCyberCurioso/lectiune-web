// Negrita y cursiva de la guía llevadas al texto importado
import { describe, expect, it } from 'vitest'
import { trozosFormato } from '../../src/modelo/formato.ts'
import { unirLineas } from '../../src/modelo/guiones.ts'
import { marcarFormato } from '../../src/pdf/formatoGuia.ts'
import type { LineaPdf } from '../../src/pdf/pagina.ts'

/** Línea con formato por tramos: [texto, estilo] ("0" normal, "1" negrita, "2" cursiva). */
function linea(...tramos: [string, string][]): LineaPdf {
  return {
    t: tramos.map(([t]) => t).join(''),
    estilos: tramos.map(([t, e]) => e.repeat(t.length)).join(''),
    fuente: 'SourceSerif',
    tam: 11,
    negrita: false,
    cursiva: false,
    x: 0,
    y: 0,
  }
}

describe('formato de la guía', () => {
  it('cursiva dentro de un párrafo, también en una palabra partida entre líneas', () => {
    const lineas = [
      linea(['profețiile s-au ', '0'], ['împli-', '2']),
      linea(['nit', '2'], [' înainte de Hristos.', '0']),
    ]
    const limpio = unirLineas(lineas.map((l) => l.t))
    expect(limpio).toBe('profețiile s-au împlinit înainte de Hristos.')
    expect(marcarFormato(limpio, lineas)).toBe('profețiile s-au *împlinit* înainte de Hristos.')
  })

  it('en una pregunta (letra base seminegrita) se marcan las referencias en negrita', () => {
    const lineas = [linea(['1 Citește ', '0'], ['Ioan 3:16', '1'], [' și ', '0'], ['5:24', '1'], [' și notează', '0'])]
    expect(marcarFormato('Citește Ioan 3:16 și 5:24 și notează', lineas)).toBe(
      'Citește **Ioan 3:16** și **5:24** și notează',
    )
  })

  it('lo que es la letra base no se marca; sin formato, el texto tal cual', () => {
    const cursiva = [linea(['Aplicația finală, toată în cursiv ', '2'], ['Ioan 3:16', '3'])]
    expect(marcarFormato('Aplicația finală, toată în cursiv Ioan 3:16', cursiva)).toBe('Aplicația finală, toată în cursiv **Ioan 3:16**')
    expect(marcarFormato('Fără nimic', [linea(['Fără nimic', '0'])])).toBe('Fără nimic')
  })

  it('negrita y cursiva a la vez se leen bien', () => {
    const lineas = [linea(['a ', '0'], ['b', '3'], [' c', '0'])]
    const r = marcarFormato('a b c', lineas)
    expect(trozosFormato(r)).toEqual([
      { texto: 'a ', negrita: false, cursiva: false },
      { texto: 'b', negrita: true, cursiva: true },
      { texto: ' c', negrita: false, cursiva: false },
    ])
  })
})
