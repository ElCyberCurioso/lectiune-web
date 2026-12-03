// Lectura de la guía por tipos de letra (bloques sintéticos: ni texto ni maquetación reales)
import { describe, expect, it } from 'vitest'
import { analizarGuia, comoTextoGuia, limpiar, unirLineas } from '../../src/pdf/importar.ts'
import type { BloquePdf, LineaPdf } from '../../src/pdf/pagina.ts'
import { referenciasEnOrden } from '../../src/pdf/referencias.ts'

const SERIFA = 'SourceSerifVariable-Roman'
const SANS = 'SourceSansPro-Regular'
const SEMI = 'SourceSansPro-Semibold'
const CURSIVA = 'SourceSansPro-SemiboldIt'

let y = 0
function l(t: string, fuente: string, tam: number, extra: Partial<LineaPdf> = {}): LineaPdf {
  y += 12
  return {
    t, fuente, tam,
    negrita: /semibold|bold/i.test(fuente),
    cursiva: /It$|Italic/.test(fuente),
    x: 50, y, ...extra,
  }
}
const serifa = (...ts: string[]): BloquePdf => ts.map((t) => l(t, SERIFA, 10.5))
const pregunta = (...ts: string[]): BloquePdf => ts.map((t) => l(t, SEMI, 10.5))

const PAGINAS: BloquePdf[][] = [
  // Portada del sábado
  [
    [l('3', 'Bold', 109.5)],
    [l('UN TITLU', SEMI, 22), l('DE PROBĂ:', SEMI, 22)],
    [l('MATEI 5:1-3', SEMI, 22)],
    [l('|\tSabat după-amiază', SEMI, 9.5)],
    [l('DE STUDIAT: Geneza 1; Ioan 1:1-5', SEMI, 10)],
    [l('DE MEMORAT: „Un verset inventat pentru', SEMI, 10.5), l('probă” (Ioan 3:16)', CURSIVA, 10.5)],
    serifa('Primul paragraf al', 'sabatului.'),
    [l('Notă de subsol', SANS, 8)],
    [l('Ghid de test • pag. 7', 'Helvetica', 6)],
  ],
  // Un día con todo
  [
    [l('|\tDuminică, 4 ianuarie', SEMI, 9.5), l('UN CAPITOL', SEMI, 13)],
    [l('SUBTITLU MIC', SANS, 11)],
    // mupdf junta párrafo y pregunta en un bloque: se parte donde cambia la letra
    [...serifa('Un paragraf despre cu-', 'vinte și într-', 'o zi frumoasă­', 'mente scrisă', '; apoi alt-', 'ceva.'),
      ...pregunta('1 \tCitește Geneza 1:1 și Psalmii 23,', 'apoi răspunde!')],
    // Tabla pequeña detrás de la pregunta: sus filas van con ella
    [l('Text\tVerset', SANS, 8.5, { y: 500 }), l('Geneza 1:1\t____', SANS, 8.5, { y: 512 })],
    serifa('Al doilea paragraf.'),
    pregunta('2 2 _Ce observi în Ioan 1:1-3?'),
    [l('Ce înseamnă Ioan 3:16 pentru tine?', CURSIVA, 10.5)],
    [l('7', SANS, 9)],
  ],
  // Día con título en la misma línea que la fecha y una tabla suelta
  [
    [l('|\tLuni, 5 ianuarie UN ALT TITLU', SEMI, 9.5)],
    [l('Tabel fără întrebare', SANS, 8)],
    serifa('Text de luni.'),
  ],
  // Viernes: texto, "ZILNIC" y preguntas diarias (la continuación de una puede venir con serifa)
  [
    [l('|\tVineri, 9 ianuarie', SEMI, 9.5)],
    serifa('Gânduri de vineri.'),
    [l('ZILNIC: Geneza 2', SEMI, 10)],
    [l('1.\t Prima întrebare zi-', SEMI, 11), l('lnică?', SERIFA, 10.5)],
    [l('2.\t A doua întrebare?', SEMI, 11)],
  ],
  // La misma lección repetida con menos días (índice): se queda la completa
  [[l('3', 'Bold', 109.5)], [l('|\tMarți, 6 ianuarie', SEMI, 9.5)], serifa('Altceva.')],
]

describe('unir líneas de un párrafo', () => {
  it('quita el guion de corte, pero no el de "într-o" o "s-a"', () => {
    expect(unirLineas(['un cu-', 'vânt'])).toBe('un cuvânt')
    expect(unirLineas(['ne-', 'am dus'])).toBe('ne-am dus')
    expect(unirLineas(['într-', 'o zi'])).toBe('într-o zi')
    expect(unirLineas(['s-', 'a dus'])).toBe('s-a dus')
    expect(unirLineas(['Nord-', 'Vest'])).toBe('Nord-Vest')
  })

  it('une sin espacio tras un guion blando y antes de la puntuación', () => {
    expect(unirLineas(['frumoasă­', 'mente'])).toBe('frumoasămente')
    expect(unirLineas(['Ioan 1:1', '; Geneza 2', '!'])).toBe('Ioan 1:1; Geneza 2!')
  })

  it('limpia espacios, tabuladores y guiones blandos', () => {
    expect(limpiar(' a\t b­ c ')).toBe('a b c')
  })
})

describe('analizar la guía por tipos de letra', () => {
  const [lec] = analizarGuia(PAGINAS)

  it('lee número, título y etiquetas de la lección', () => {
    expect(analizarGuia(PAGINAS)).toHaveLength(1)
    expect(lec.numero).toBe(3)
    expect(lec.titulo).toBe('UN TITLU DE PROBĂ: MATEI 5:1-3')
    expect(lec.deStudiat).toBe('Geneza 1; Ioan 1:1-5')
    expect(lec.memorat).toBe('„Un verset inventat pentru probă” (Ioan 3:16)')
    expect(lec.zilnic).toBe('Geneza 2')
    expect(Object.keys(lec.dias)).toEqual(['Sabado', 'Domingo', 'Lunes', 'Viernes'])
  })

  it('sábado: solo los párrafos (sin notas pequeñas ni pies)', () => {
    expect(lec.dias.Sabado?.segmentos).toEqual([{ tipo: 'texto', texto: 'Primul paragraf al sabatului.' }])
  })

  it('un día: título, párrafos, preguntas con su tabla y conclusión', () => {
    const d = lec.dias.Domingo!
    expect(d.encabezado).toBe('Duminică, 4 ianuarie')
    expect(d.titulo).toBe('UN CAPITOL')
    expect(d.segmentos).toEqual([
      { tipo: 'texto', texto: 'Un paragraf despre cuvinte și într-o zi frumoasămente scrisă; apoi altceva.' },
      { tipo: 'pregunta', texto: 'Citește Geneza 1:1 și Psalmii 23, apoi răspunde!\tText — Verset\tGeneza 1:1' },
      { tipo: 'texto', texto: 'Al doilea paragraf.' },
      { tipo: 'pregunta', texto: 'Ce observi în Ioan 1:1-3?' },
      { tipo: 'conclusion', texto: 'Ce înseamnă Ioan 3:16 pentru tine?' },
    ])
    expect(d.tablasOmitidas).toBe(0)
  })

  it('título en la línea de la fecha y tablas sueltas contadas', () => {
    const d = lec.dias.Lunes!
    expect(d.titulo).toBe('UN ALT TITLU')
    expect(d.tablasOmitidas).toBe(1)
    expect(d.segmentos).toEqual([{ tipo: 'texto', texto: 'Text de luni.' }])
  })

  it('viernes: texto y preguntas diarias sin número', () => {
    expect(lec.dias.Viernes?.segmentos).toEqual([{ tipo: 'texto', texto: 'Gânduri de vineri.' }])
    expect(lec.diarias).toEqual(['Prima întrebare zilnică?', 'A doua întrebare?'])
  })

  it('como texto para el pegado inteligente: párrafos separados y preguntas numeradas', () => {
    const g = comoTextoGuia(lec)
    expect(g.dias.Lunes).toEqual({ encabezado: 'Luni, 5 ianuarie', texto: 'Text de luni.' })
    expect(g.dias.Viernes?.texto).toBe('Gânduri de vineri.\n\n1. Prima întrebare zilnică?\n\n2. A doua întrebare?')
    expect(g.dias.Domingo?.texto.split('\n\n').map((p) => p.slice(0, 3))).toEqual(['Un ', '1. ', 'Al ', '2. ', 'Ce '])
  })
})

describe('referencias en orden', () => {
  it('devuelve las citas en el orden del texto, también capítulos enteros', () => {
    expect(referenciasEnOrden('Vezi Psalmii 23, apoi Ioan 3:16; 4:1-2 și Geneza 1:1').map((r) => [r.slug, r.capitulo, r.rango])).toEqual([
      [expect.any(String), 23, ''],
      [expect.any(String), 3, '16'],
      [expect.any(String), 4, '1-2'],
      [expect.any(String), 1, '1'],
    ])
  })
})
