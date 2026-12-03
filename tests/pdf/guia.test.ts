// Troceo de la guía por lección y día (texto sintético)
import { describe, expect, it } from 'vitest'
import { segmentarGuia } from '../../src/pdf/guia.ts'

const PIE = 'Ghid de test • Trimestrul 1'

function pagina(...lineas: string[]) {
  return [' ', PIE, ...lineas, ' ', '7'].join('\n')
}

const PAGINAS = [
  pagina('Cuprins', 'Sabat după-amiază, <dată> ......', 'Luni, <dată> ......'),
  pagina('Studiul 1: Primul titlu', 'Sabat după-amiază, 2 ianuarie', 'Text de sabat.'),
  pagina('Duminică, 3 ianuarie', 'Subtitlu', ' ', 'Un paragraf care', 'continuă pe pagina'),
  pagina('următoare.', ' ', '1. O întrebare?'),
  pagina('Luni, 4 ianuarie', 'Text de luni.'),
  pagina('Studiul 2 – Al doilea', 'Vineri, 15 ianuarie', 'Text de vineri.'),
]

describe('guía de estudio', () => {
  it('separa lecciones y días e ignora el índice, cabeceras y números de página', () => {
    const g = segmentarGuia(PAGINAS)
    expect(g.map((l) => [l.numero, l.titulo, Object.keys(l.dias)])).toEqual([
      [1, 'Primul titlu', ['Sabado', 'Domingo', 'Lunes']],
      [2, 'Al doilea', ['Viernes']],
    ])
    const domingo = g[0].dias.Domingo!
    expect(domingo.encabezado).toBe('Duminică, 3 ianuarie')
    expect(domingo.texto).not.toContain(PIE)
    expect(domingo.texto).not.toMatch(/^7$/m)
    // El párrafo que cruza de página sigue unido
    expect(domingo.texto).toContain('continuă pe pagina\nurmătoare.')
    expect(g[1].dias.Viernes!.texto).toBe('Text de vineri.')
  })

  it('reconoce los días con ş/ţ con cedilla', () => {
    const g = segmentarGuia([pagina('Studiul 3: T', 'Marţi, 5 ianuarie', 'x')])
    expect(Object.keys(g[0].dias)).toEqual(['Martes'])
  })
})
