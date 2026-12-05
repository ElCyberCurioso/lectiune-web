// Propuesta de importación desde la guía y su aplicación (lección sintética)
import { describe, expect, it } from 'vitest'
import {
  CLAVE_MEMORAT, TITULO_VIERNES, aplicarPlanes, claveEstructura, claveHueco, descargarTextos, descargasDe, planificar,
  seleccionInicial, tituloDesdeGuia,
} from '../../src/modelo/importacion.ts'
import { tagsDia } from '../../src/modelo/estructura.ts'
import { leccionVacia } from '../../src/modelo/proyecto.ts'
import type { LeccionPdf } from '../../src/pdf/importar.ts'

const GUIA: LeccionPdf = {
  numero: 1,
  titulo: 'UN TITLU DE PROBĂ (II): MATEI 5:1-3',
  deStudiat: '',
  memorat: '„Un verset inventat” (Ioan 3:16)',
  suplimentar: '',
  zilnic: 'Geneza 2',
  diarias: ['Prima?', 'A doua?'],
  dias: {
    Sabado: { encabezado: 'Sabat după-amiază', titulo: '', tablasOmitidas: 0, segmentos: [
      { tipo: 'texto', texto: 'Unu.' }, { tipo: 'texto', texto: 'Doi.' },
    ] },
    Domingo: { encabezado: 'Duminică, 4 ianuarie', titulo: 'UN CAPITOL', tablasOmitidas: 1, segmentos: [
      { tipo: 'texto', texto: 'Primul.' },
      { tipo: 'texto', texto: 'Al doilea.' },
      { tipo: 'pregunta', texto: 'Citește Geneza 1:1 și Psalmii 23!' },
      { tipo: 'pregunta', texto: 'Ce crezi?' },
      { tipo: 'conclusion', texto: 'Gândește-te la Ioan 3:16 și Psalmii 1.' },
      { tipo: 'texto', texto: 'O notă.' },
      { tipo: 'conclusion', texto: 'Încă una.' },
    ] },
    Viernes: { encabezado: 'Vineri, 9 ianuarie', titulo: '', tablasOmitidas: 0, segmentos: [{ tipo: 'texto', texto: 'Gânduri.' }] },
  },
}

describe('título desde la guía', () => {
  it('formato oración, sin la referencia final y con números romanos', () => {
    expect(tituloDesdeGuia('UN TITLU DE PROBĂ (II): MATEI 5:1-3')).toBe('Un titlu de probă (II)')
    expect(tituloDesdeGuia('O ÎNTREBARE:')).toBe('O întrebare')
  })
})

describe('planificar la importación', () => {
  const l = leccionVacia()
  const plan = planificar(l, 0, GUIA)
  const dia = (d: string) => plan.dias.find((x) => x.dia === d)!

  it('título de la lección y versículo de memoria', () => {
    expect(plan.titulo).toMatchObject({ tag: 'titulo_estudio', valor: 'Un titlu de probă (II)', actual: '' })
    expect(plan.memorat).toMatchObject({ texto: 'Ioan 3:16', cita: { capitulo: 3, rango: '16' } })
  })

  it('sábado: un solo texto con los párrafos', () => {
    expect(dia('Sabado').campos).toEqual([expect.objectContaining({ tag: 'textoSabado1', valor: 'Unu.\nDoi.' })])
  })

  it('día con bloques: estructura, campos y un hueco por cita en el orden de los tags', () => {
    const d = dia('Domingo')
    expect(d.cambia).toBe(true)
    expect(d.tablasOmitidas).toBe(1)
    const tags = tagsDia(d.config, 'Domingo')
    // Párrafos seguidos en un campo; la segunda conclusión pasa a texto
    expect(d.campos.map((c) => [c.tag, c.tipo, c.valor])).toEqual([
      ['tituloDomingo', 'titulo', 'Un capitol'],
      [tags[1], 'texto', 'Primul.\nAl doilea.'],
      [tags[2], 'pregunta', 'Citește Geneza 1:1 și Psalmii 23!'],
      [tags[5], 'pregunta', 'Ce crezi?'],
      [tags[7], 'conclusion', 'Gândește-te la Ioan 3:16 și Psalmii 1.'],
      [tags[9], 'texto', 'O notă.\nÎncă una.'],
    ])
    // Pregunta: todas sus citas (también capítulos); sin citas, un hueco vacío; conclusión: solo versículos
    expect(d.huecos.map((h) => [h.tag, h.cita.capitulo, h.cita.rango])).toEqual([
      [tags[3], 1, '1'],
      [tags[4], 23, ''],
      [tags[8], 3, '16'],
    ])
    expect(tags[6]).toMatch(/^texto/)
  })

  it('viernes: título fijo, texto, preguntas diarias y «ZILNIC»', () => {
    expect(dia('Viernes').campos.map((c) => [c.tag, c.valor])).toEqual([
      ['tituloViernes', TITULO_VIERNES],
      ['textoViernes1', 'Gânduri.'],
      ['preguntaDiaria1', 'Prima?'],
      ['preguntaDiaria2', 'A doua?'],
      ['studiulZilnic', 'ZILNIC: Geneza 2'],
    ])
  })

  it('no propone lo que ya es igual', () => {
    const igual = leccionVacia()
    igual.titulo_estudio = 'Un titlu de probă (II)'
    igual.campos_plan.textoSabado1 = 'Unu.\nDoi.'
    const p = planificar(igual, 0, GUIA)
    expect(p.titulo).toBeNull()
    expect(p.dias.find((x) => x.dia === 'Sabado')!.campos).toEqual([])
  })
})

describe('selección y aplicación', () => {
  it('por defecto: lo vacío y la estructura de los días sin contenido', () => {
    const l = leccionVacia()
    const plan = planificar(l, 0, GUIA)
    const s = seleccionInicial([plan])
    expect(s.has('0|titulo_estudio')).toBe(true)
    expect(s.has(`0|${CLAVE_MEMORAT}`)).toBe(true)
    expect(s.has(`0|${claveEstructura('Domingo')}`)).toBe(true)
    expect(s.has(`0|${claveHueco(plan.dias.find((d) => d.dia === 'Domingo')!.huecos[0].tag)}`)).toBe(true)
  })

  it('con contenido y otra estructura: el día no se marca', () => {
    const l = leccionVacia()
    // Estructura propia distinta de la de la guía, con una pregunta ya escrita
    l.dia_configs.Domingo = { ...l.dia_configs.Domingo, bloques: [{ tipo: 'pregunta', num_textos: 1 }], num_preguntas: 1, num_parrafos: 0, tiene_conclusion: false }
    const tag = tagsDia(l.dia_configs.Domingo, 'Domingo').find((t) => !t.startsWith('titulo'))!
    l.campos_plan[tag] = 'Escrito a mano'
    const plan = planificar(l, 0, GUIA)
    const d = plan.dias.find((x) => x.dia === 'Domingo')!
    expect(d.conContenido).toBe(true)
    const s = seleccionInicial([plan])
    expect([...s].filter((k) => d.campos.some((c) => k === `0|${c.tag}`) || k === `0|${claveEstructura('Domingo')}`)).toEqual([])
    // Aunque se marque un campo, sin la estructura nueva no se aplica
    s.add(`0|${d.campos[1].tag}`)
    aplicarPlanes([l], [plan], s)
    expect(l.campos_plan[tag]).toBe('Escrito a mano')
    expect(l.campos_plan[d.campos[1].tag] ?? '').not.toBe(d.campos[1].valor)
  })

  it('descarga los textos marcados y lo aplica todo de una vez', async () => {
    const l = leccionVacia()
    const plan = planificar(l, 0, GUIA)
    const s = seleccionInicial([plan])
    const domingo = plan.dias.find((d) => d.dia === 'Domingo')!
    // Un hueco desmarcado no se descarga
    s.delete(`0|${claveHueco(domingo.huecos[2].tag)}`)
    const lista = descargasDe([plan], s)
    expect(lista.map((d) => d.tag)).toEqual(['versiculoLeccion', domingo.huecos[0].tag, domingo.huecos[1].tag])

    const pedidos: string[] = []
    const { textos, fallos } = await descargarTextos(
      lista,
      async (slug, cap): Promise<Record<number, string>> => {
        pedidos.push(`${slug} ${cap}`)
        if (cap === 23) return { 1: 'a', 2: 'b', 3: 'c' }
        return { 1: 'x', 16: 'y' }
      },
      (cap, rango) => `${rango}:${Object.keys(cap).length}`,
    )
    expect(fallos).toBe(0)
    expect(pedidos).toHaveLength(3)
    // Nada se toca hasta aplicar
    expect(l.campos_plan.versiculoLeccion).toBeUndefined()

    aplicarPlanes([l], [plan], s, textos)
    expect(l.titulo_estudio).toBe('Un titlu de probă (II)')
    expect(l.campos_plan.referencia).toBe('Ioan 3:16')
    expect(l.campos_plan.versiculoLeccion).toBe('16:2')
    expect(l.dia_configs.Domingo).toEqual(domingo.config)
    expect(l.campos_plan.tituloDomingo).toBe('Un capitol')
    // Capítulo entero: rango completo
    expect(l.textos_biblicos[domingo.huecos[1].tag]).toMatchObject({ capitulo: '23', rango: '1-3', texto: '1-3:3' })
    expect(l.textos_biblicos[domingo.huecos[0].tag]).toMatchObject({ capitulo: '1', rango: '1' })
    expect(l.textos_biblicos[domingo.huecos[2].tag]).toBeUndefined()
  })

  it('una descarga que falla cuenta como fallo y no se aplica', async () => {
    const plan = planificar(leccionVacia(), 0, GUIA)
    const lista = descargasDe([plan], seleccionInicial([plan]))
    const r = await descargarTextos(lista, async () => { throw new Error('sin red') }, () => 'x')
    expect(r).toEqual({ textos: [], fallos: lista.length })
  })
})
