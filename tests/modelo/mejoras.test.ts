// Revisión de pendientes, copiar estructura (rango, día, modelos), citas y pegado inteligente
import { describe, expect, it } from 'vitest'
import { capitulosProyecto, citasDia, repartirCitas } from '../../src/modelo/citas.ts'
import { contenidoLeccion } from '../../src/modelo/contenido.ts'
import { aplicarARango, configDesdeEditor, copiarDia } from '../../src/modelo/disenador.ts'
import { tagsDia } from '../../src/modelo/estructura.ts'
import { aplicarModelo, borrarModelo, guardarModelo, leerModelos } from '../../src/modelo/modelos.ts'
import { leccionVacia } from '../../src/modelo/proyecto.ts'
import { parrafosDeTexto, repartirTexto } from '../../src/modelo/reparto.ts'
import { pendientesLeccion, pendientesProyecto, resumen } from '../../src/modelo/revision.ts'

const fijas = { tiene_titulo: true, tiene_versiculo: false, tiene_referencia: false, num_preguntas: 0 }

function leccionDomingo() {
  const l = leccionVacia()
  l.dia_configs.Domingo = configDesdeEditor('Domingo', fijas, [
    { tipo: 'pregunta', num_textos: 1 },
    { tipo: 'texto', num_textos: 0 },
    { tipo: 'pregunta', num_textos: 1 },
    { tipo: 'conclusion', num_textos: 0 },
  ])
  return l
}

function almacen() {
  const datos = new Map<string, string>()
  return { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) }
}

describe('revisión de pendientes', () => {
  it('lista los campos vacíos y deja de hacerlo al rellenarlos', () => {
    const l = leccionDomingo()
    const antes = pendientesLeccion(l)
    expect(antes.some((p) => p.tag === 'titulo_estudio' && p.donde === 'editor')).toBe(true)
    expect(antes.filter((p) => p.dia === 'Domingo' && p.donde === 'contenido').map((p) => p.tag)).toEqual([
      'preguntaDomingo1', 'textoDomingo1', 'textoDomingo2', 'preguntaDomingo2', 'textoDomingo3', 'conclusionDomingo',
    ])
    l.campos_plan.preguntaDomingo1 = '¿Algo?'
    l.textos_biblicos.textoDomingo1 = { libro: 'Ioan', capitulo: '3', rango: '16', texto: '16 …' }
    const despues = pendientesLeccion(l).map((p) => p.tag)
    expect(despues).not.toContain('preguntaDomingo1')
    expect(despues).not.toContain('textoDomingo1')
  })

  it('resume por tipo y omite las lecciones completas', () => {
    const l = leccionDomingo()
    const r = resumen(pendientesLeccion(l).filter((p) => p.dia === 'Domingo'))
    expect(r.pregunta).toBe(2)
    expect(r.conclusion).toBe(1)
    expect(pendientesProyecto([l, l]).map((x) => x.leccion)).toEqual([0, 1])
  })
})

describe('reutilizar estructura', () => {
  it('aplica a un rango sin tocar el origen ni lo de fuera', () => {
    const lecciones = [leccionDomingo(), leccionVacia(), leccionVacia(), leccionVacia()]
    const fuera = JSON.stringify(lecciones[3].dia_configs)
    expect(aplicarARango(lecciones, 0, 0, 2)).toBe(2)
    expect(tagsDia(lecciones[2].dia_configs.Domingo, 'Domingo')).toEqual(tagsDia(lecciones[0].dia_configs.Domingo, 'Domingo'))
    expect(JSON.stringify(lecciones[3].dia_configs)).toBe(fuera)
    // Copias independientes
    lecciones[1].dia_configs.Domingo.num_parrafos = 99
    expect(lecciones[0].dia_configs.Domingo.num_parrafos).not.toBe(99)
  })

  it('copia los bloques de un día conservando el título del destino', () => {
    const l = leccionDomingo()
    l.dia_configs.Lunes = configDesdeEditor('Lunes', { ...fijas, tiene_titulo: false }, [])
    copiarDia(l, 'Domingo', ['Lunes'])
    expect(tagsDia(l.dia_configs.Lunes, 'Lunes')).toEqual([
      'preguntaLunes1', 'textoLunes1', 'textoLunes2', 'preguntaLunes2', 'textoLunes3', 'conclusionLunes',
    ])
  })

  it('el viernes solo recibe los bloques que admite', () => {
    const l = leccionDomingo()
    copiarDia(l, 'Domingo', ['Viernes'])
    expect(tagsDia(l.dia_configs.Viernes, 'Viernes').some((t) => t.startsWith('preguntaViernes'))).toBe(false)
  })

  it('guarda, reemplaza, aplica y borra modelos', () => {
    const a = almacen()
    guardarModelo('  Normal ', leccionDomingo(), a)
    guardarModelo('Normal', leccionVacia(), a)
    guardarModelo('Corta', leccionDomingo(), a)
    const lista = leerModelos(a)
    expect(lista.map((m) => m.nombre)).toEqual(['Corta', 'Normal'])
    const lecciones = [leccionVacia(), leccionVacia(), leccionVacia()]
    expect(aplicarModelo(lista[0], lecciones, 1, 5)).toBe(2)
    expect(tagsDia(lecciones[2].dia_configs.Domingo, 'Domingo')).toContain('conclusionDomingo')
    expect(borrarModelo('Corta', a).map((m) => m.nombre)).toEqual(['Normal'])
  })

  it('ignora un almacén estropeado', () => {
    expect(leerModelos({ getItem: () => '{no es json' })).toEqual([])
  })
})

describe('citas de los textos', () => {
  it('detecta las citas del día en orden y sin repetir', () => {
    const l = leccionDomingo()
    l.campos_plan.preguntaDomingo1 = 'Citiți Ioan 3:16 și Geneza 1:1-3.'
    l.campos_plan.preguntaDomingo2 = 'Comparați cu Ioan 3:16; Romani 8:28.'
    expect(citasDia(l, 'Domingo').map((c) => c.texto)).toEqual(['Ioan 3:16', 'Geneza 1:1-3', 'Romani 8:28'])
  })

  it('reparte las citas libres entre los huecos vacíos', () => {
    const l = leccionDomingo()
    l.campos_plan.preguntaDomingo1 = 'Ioan 3:16, Geneza 1:1'
    l.textos_biblicos.textoDomingo3 = { libro: 'Ioan', capitulo: '3', rango: '16', texto: '16 …' }
    const tags = contenidoLeccion(l).find((d) => d.dia === 'Domingo')!.elementos.flatMap((e) => (e.tipo === 'biblico' ? e.tags : []))
    const r = repartirCitas(l, tags, citasDia(l, 'Domingo'))
    expect(r.map((x) => [x.tag, x.cita.texto])).toEqual([['textoDomingo1', 'Geneza 1:1']])
  })

  it('reúne los capítulos del proyecto sin repetir', () => {
    const l = leccionDomingo()
    l.campos_plan.referencia = 'Ioan 3:16'
    l.campos_plan.textoDomingo2 = 'Vezi Ioan 3:1-5 și Faptele apostolilor 2:1.'
    l.textos_biblicos.textoDomingo1 = { libro: 'Geneza', capitulo: '1', rango: '1', texto: '' }
    const caps = capitulosProyecto([l, l]).map((c) => `${c.slug} ${c.capitulo}`)
    expect(caps).toHaveLength(3)
    expect(caps).toContain('geneza 1')
  })
})

describe('pegado inteligente', () => {
  const TEXTO = [
    'Un subtitlu scurt',
    '',
    'Primul paragraf, rupt pe două',
    'rânduri, cu des-',
    'părțire.',
    '',
    '1. Prima întrebare',
    'continuă aici?',
    '',
    'Al doilea paragraf.',
    '',
    '2. A doua întrebare?',
    '',
    'Al treilea.',
    '',
    'Al patrulea.',
  ].join('\n')

  it('une las líneas, detecta preguntas numeradas y el subtítulo', () => {
    const p = parrafosDeTexto(TEXTO)
    expect(p[0]).toEqual({ texto: 'Un subtitlu scurt', pregunta: false, titulo: true })
    expect(p[1].texto).toBe('Primul paragraf, rupt pe două rânduri, cu des-părțire.')
    expect(p.filter((x) => x.pregunta).map((x) => x.texto)).toEqual(['Prima întrebare continuă aici?', 'A doua întrebare?'])
  })

  it('sin numeración, son preguntas las que acaban en «?»', () => {
    expect(parrafosDeTexto('Text.\n\nCe credeți?').map((p) => p.pregunta)).toEqual([false, true])
  })

  it('reparte en el orden del día; el último texto recibe lo que sobra', () => {
    const l = leccionDomingo()
    l.campos_plan.textoDomingo2 = 'ya escrito'
    const elementos = contenidoLeccion(l).find((d) => d.dia === 'Domingo')!.elementos
    const r = repartirTexto(parrafosDeTexto(TEXTO), elementos, l.campos_plan)
    expect(r.map((a) => [a.tag, a.valor, a.ocupado])).toEqual([
      ['preguntaDomingo1', 'Prima întrebare continuă aici?', false],
      ['textoDomingo2', 'Primul paragraf, rupt pe două rânduri, cu des-părțire.', true],
      ['preguntaDomingo2', 'A doua întrebare?', false],
      ['conclusionDomingo', 'Al doilea paragraf.\nAl treilea.\nAl patrulea.', false],
    ])
  })
})
