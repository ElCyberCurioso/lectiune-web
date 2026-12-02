import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tagsDia } from '../../src/modelo/estructura.ts'
import {
  ErrorProyecto, abrirProyecto, ajustarLecciones, leccionVacia, proyectoNuevo, serializarProyecto,
} from '../../src/modelo/proyecto.ts'
import { FIXTURES, ORIGINAL, REFERENCIA, hayOriginal, hayReferencia, leerJson } from './referencia.ts'

const leer = (ruta: string) => readFileSync(ruta, 'utf-8')

describe('abrir y guardar como la versión de escritorio', () => {
  it.each(['proyecto_v1', 'proyecto_sintetico', 'proyecto_nuevo'])('%s', (nombre) => {
    const esperado = leer(join(FIXTURES, `${nombre}.resave.json`))
    const p = abrirProyecto(leer(join(FIXTURES, `${nombre}.json`)), '2000-01-01')
    expect(serializarProyecto(p)).toBe(esperado)
    // Volver a abrir lo guardado no cambia nada
    expect(serializarProyecto(abrirProyecto(esperado))).toBe(esperado)
  })

  it('v1: migra el viernes y completa lo que falta', () => {
    const p = abrirProyecto(leer(join(FIXTURES, 'proyecto_v1.json')))
    expect(p.version).toBe(2)
    expect(p.num_lecciones).toBe('3')
    expect(p.lecciones).toHaveLength(3)
    expect(p.lecciones[0].dia_configs.Viernes.tiene_titulo).toBe(true)
    expect(p.lecciones[1].dia_configs.Viernes.tag_order[0]).toBe('tituloViernes')
    expect(tagsDia(p.lecciones[0].dia_configs.Viernes, 'Viernes')[0]).toBe('tituloViernes')
    expect(p.lecciones[0].preguntas).toHaveLength(5)
    expect(p.lecciones[1].preguntas_leccion).toEqual(['P1', ''])
  })
})

describe.skipIf(!hayReferencia || !hayOriginal)('proyectos reales: guardar da los mismos bytes que Python', () => {
  const resumen = hayReferencia
    ? leerJson<{ resumen: { fichero: string }[] }>(join(REFERENCIA, 'proyecto', 'casos_proyecto.json')).resumen
    : []
  it.each(resumen.map((r) => r.fichero))('%s', (fichero) => {
    const original = leer(join(ORIGINAL, fichero))
    const python = leer(join(REFERENCIA, 'proyecto', basename(fichero)))
    expect(serializarProyecto(abrirProyecto(original))).toBe(python)
  })
})

describe('nº de lecciones', () => {
  it('añade o quita lecciones como actualizar_lista_lecciones', () => {
    const tres = ajustarLecciones([], '3')
    expect(tres).toHaveLength(3)
    expect(ajustarLecciones(tres, ' 2 ')).toHaveLength(2)
    expect(ajustarLecciones(tres, 'x')).toBe(tres)
    expect(ajustarLecciones(tres, '')).toBe(tres)
    expect(ajustarLecciones(tres, '-1')).toHaveLength(0)
  })

  it('proyecto nuevo: una lección vacía y conserva las plantillas', () => {
    const anterior = { ...proyectoNuevo(), plantilla_inicial: 'x.docx', usar_plantilla_repetida: false }
    const p = proyectoNuevo(anterior, '2027-01-02')
    expect(p.lecciones).toEqual([leccionVacia()])
    expect(p.plantilla_inicial).toBe('x.docx')
    expect(p.usar_plantilla_repetida).toBe(false)
    expect(p.fecha_inicio).toBe('2027-01-02')
  })
})

describe('errores', () => {
  it.each([
    ['no es JSON', '{'],
    ['no es un objeto', '[]'],
    ['fecha mal escrita', '{"fecha_inicio": "02/01/2027"}'],
    ['versión no numérica', '{"version": "dos"}'],
    ['lección que no es un objeto', '{"lecciones": [1]}'],
  ])('%s', (_nombre, texto) => {
    expect(() => abrirProyecto(texto)).toThrow(ErrorProyecto)
  })

  it('sin fecha conserva la actual', () => {
    expect(abrirProyecto('{}', '2027-03-04').fecha_inicio).toBe('2027-03-04')
  })
})
