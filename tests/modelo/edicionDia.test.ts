// Editar la estructura de un día con contenido: el texto y los textos bíblicos siguen a su bloque
import { describe, expect, it } from 'vitest'
import {
  bloquesEditor, configDesdeEditor, contenidoPerdido, editarDia, operaciones, reubicable, tagsDeBloques,
} from '../../src/modelo/disenador.ts'
import { DIAS_ORDEN, configPorDefecto, tagsDia, type Bloque } from '../../src/modelo/estructura.ts'
import { leccionVacia } from '../../src/modelo/proyecto.ts'
import type { Leccion } from '../../src/modelo/tipos.ts'

const fijas = { tiene_titulo: true, tiene_versiculo: false, tiene_referencia: false, num_preguntas: 0 }
const biblico = (texto: string) => ({ libro: 'Ioan', capitulo: '3', rango: '16', texto })

/** Lunes: párrafo, pregunta con 2 textos y conclusión con 1, todo escrito. */
function leccion(): Leccion {
  const l = leccionVacia()
  l.dia_configs.Lunes = configDesdeEditor('Lunes', fijas, [
    { tipo: 'texto', num_textos: 0 },
    { tipo: 'pregunta', num_textos: 2 },
    { tipo: 'conclusion', num_textos: 1 },
  ])
  l.campos_plan.textoLunes1 = 'P1'
  l.campos_plan.preguntaLunes1 = 'Q1'
  l.textos_biblicos.textoLunes2 = biblico('V2')
  l.textos_biblicos.textoLunes3 = biblico('V3')
  l.campos_plan.conclusionLunes = 'C'
  l.textos_biblicos.textoLunes4 = biblico('V4')
  return l
}
const bloques = (l: Leccion): Bloque[] => bloquesEditor(l.dia_configs.Lunes, 'Lunes')

describe('edición de un día con contenido', () => {
  it('tagsDeBloques separa el tag de cada bloque y los de sus textos', () => {
    const l = leccion()
    expect(tagsDeBloques('Lunes', bloques(l))).toEqual([
      { propio: 'textoLunes1', huecos: [] },
      { propio: 'preguntaLunes1', huecos: ['textoLunes2', 'textoLunes3'] },
      { propio: 'conclusionLunes', huecos: ['textoLunes4'] },
    ])
    expect(tagsDeBloques('Viernes', [{ tipo: 'texto', num_textos: 0 }, { tipo: 'texto', num_textos: 0 }]))
      .toEqual([{ propio: 'textoViernes1', huecos: [] }, { propio: 'textoViernes2', huecos: [] }])
  })

  it('las estructuras por defecto se pueden reorganizar', () => {
    for (const dia of DIAS_ORDEN) expect(reubicable(configPorDefecto(dia), dia), dia).toBe(true)
  })

  it('insertar un párrafo al principio desplaza el contenido con su bloque', () => {
    const l = leccion()
    const cambio = operaciones.anadir(bloques(l), 0, 'texto')
    expect(contenidoPerdido(l, 'Lunes', cambio)).toEqual([])
    editarDia(l, 'Lunes', cambio)
    expect(l.campos_plan.textoLunes1).toBeUndefined()
    expect(l.campos_plan.textoLunes2).toBe('P1')
    expect(l.campos_plan.preguntaLunes1).toBe('Q1')
    expect(l.textos_biblicos.textoLunes3?.texto).toBe('V2')
    expect(l.textos_biblicos.textoLunes4?.texto).toBe('V3')
    expect(l.textos_biblicos.textoLunes5?.texto).toBe('V4')
    expect(l.campos_plan.conclusionLunes).toBe('C')
    expect(tagsDia(l.dia_configs.Lunes, 'Lunes')).toContain('textoLunes5')
  })

  it('subir la pregunta lleva consigo sus textos bíblicos', () => {
    const l = leccion()
    editarDia(l, 'Lunes', operaciones.mover(bloques(l), 1, -1))
    expect(bloques(l).map((b) => b.tipo)).toEqual(['pregunta', 'texto', 'conclusion'])
    expect(l.campos_plan.preguntaLunes1).toBe('Q1')
    expect(l.textos_biblicos.textoLunes1?.texto).toBe('V2')
    expect(l.textos_biblicos.textoLunes2?.texto).toBe('V3')
    expect(l.campos_plan.textoLunes1).toBeUndefined()
    expect(l.campos_plan.textoLunes3).toBe('P1')
    expect(l.textos_biblicos.textoLunes3).toBeUndefined()
    expect(l.textos_biblicos.textoLunes4?.texto).toBe('V4')
  })

  it('quitar un bloque avisa de lo que se pierde y no toca el resto', () => {
    const l = leccion()
    const cambio = operaciones.quitar(bloques(l), 1)
    expect(contenidoPerdido(l, 'Lunes', cambio)).toEqual(['preguntaLunes1', 'textoLunes2', 'textoLunes3'])
    editarDia(l, 'Lunes', cambio)
    expect(l.campos_plan.preguntaLunes1).toBeUndefined()
    expect(l.campos_plan.textoLunes1).toBe('P1')
    expect(l.campos_plan.conclusionLunes).toBe('C')
    expect(l.textos_biblicos.textoLunes2?.texto).toBe('V4')
    expect(l.textos_biblicos.textoLunes3).toBeUndefined()
  })

  it('menos textos bíblicos: se pierden los últimos de ese bloque', () => {
    const l = leccion()
    const cambio = operaciones.textos(bloques(l), 1, 1)
    expect(contenidoPerdido(l, 'Lunes', cambio)).toEqual(['textoLunes3'])
    editarDia(l, 'Lunes', cambio)
    expect(l.textos_biblicos.textoLunes2?.texto).toBe('V2')
    expect(l.textos_biblicos.textoLunes3?.texto).toBe('V4')
    expect(l.textos_biblicos.textoLunes4).toBeUndefined()
  })

  it('más textos bíblicos: los huecos nuevos quedan vacíos', () => {
    const l = leccion()
    editarDia(l, 'Lunes', operaciones.textos(bloques(l), 1, 3))
    expect(l.textos_biblicos.textoLunes4).toBeUndefined()
    expect(l.textos_biblicos.textoLunes5?.texto).toBe('V4')
  })

  it('los huecos vacíos no cuentan como contenido perdido', () => {
    const l = leccion()
    delete l.textos_biblicos.textoLunes3
    expect(contenidoPerdido(l, 'Lunes', operaciones.textos(bloques(l), 1, 1))).toEqual([])
  })

  it('cambiar las secciones fijas no mueve el contenido', () => {
    const l = leccion()
    editarDia(l, 'Lunes', operaciones.fijas(bloques(l), { tiene_titulo: false }))
    expect(tagsDia(l.dia_configs.Lunes, 'Lunes')[0]).toBe('textoLunes1')
    expect(l.campos_plan.textoLunes1).toBe('P1')
    expect(l.textos_biblicos.textoLunes4?.texto).toBe('V4')
  })

  it('un día sin bloques recibe el primero', () => {
    const l = leccionVacia()
    editarDia(l, 'Martes', operaciones.anadir(bloquesEditor(l.dia_configs.Martes, 'Martes'), 0, 'pregunta'))
    expect(tagsDia(l.dia_configs.Martes, 'Martes')).toEqual(['tituloMartes', 'preguntaMartes1', 'textoMartes1'])
  })

  it('estructura antigua con orden explícito: cambia la estructura sin mover el texto', () => {
    const l = leccion()
    l.dia_configs.Lunes = { ...l.dia_configs.Lunes, tag_order: ['textoLunes1', 'conclusionLunes'] }
    expect(reubicable(l.dia_configs.Lunes, 'Lunes')).toBe(false)
    const cambio = operaciones.anadir(bloques(l), 0, 'texto')
    expect(contenidoPerdido(l, 'Lunes', cambio)).toEqual([])
    editarDia(l, 'Lunes', cambio)
    expect(l.dia_configs.Lunes.tag_order).toEqual([])
    expect(l.campos_plan.textoLunes1).toBe('P1')
    expect(l.textos_biblicos.textoLunes2?.texto).toBe('V2')
  })
})
