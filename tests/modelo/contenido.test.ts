import { describe, expect, it } from 'vitest'
import { configDesdeEditor } from '../../src/modelo/disenador.ts'
import { contenidoLeccion, rellenarPrueba } from '../../src/modelo/contenido.ts'
import { leccionVacia } from '../../src/modelo/proyecto.ts'

const fijas = { tiene_titulo: true, tiene_versiculo: false, tiene_referencia: false, num_preguntas: 2 }

function leccion() {
  const l = leccionVacia()
  l.dia_configs.Domingo = configDesdeEditor('Domingo', fijas, [
    { tipo: 'pregunta', num_textos: 2 },
    { tipo: 'texto', num_textos: 0 },
    { tipo: 'conclusion', num_textos: 1 },
  ])
  l.dia_configs.Lunes = configDesdeEditor('Lunes', fijas, [{ tipo: 'pregunta', num_textos: 1 }])
  return l
}

const dia = (l: ReturnType<typeof leccion>, d: string) => contenidoLeccion(l).find((x) => x.dia === d)?.elementos

describe('contenido de la pestaña 4', () => {
  it('agrupa los textos bíblicos y numera las preguntas de corrido', () => {
    const l = leccion()
    expect(dia(l, 'Domingo')).toEqual([
      { tipo: 'pregunta', tag: 'preguntaDomingo1', numero: 1 },
      { tipo: 'biblico', tags: ['textoDomingo1', 'textoDomingo2'] },
      { tipo: 'texto', tag: 'textoDomingo3' },
      { tipo: 'conclusion', tag: 'conclusionDomingo' },
      { tipo: 'biblico', tags: ['textoDomingo4'] },
    ])
    expect(dia(l, 'Lunes')?.[0]).toMatchObject({ numero: 2 })
    expect(dia(l, 'Viernes')?.filter((e) => e.tipo === 'pregunta')).toEqual([
      { tipo: 'pregunta', tag: 'preguntaDiaria1', numero: null },
      { tipo: 'pregunta', tag: 'preguntaDiaria2', numero: null },
      { tipo: 'pregunta', tag: 'preguntaDiaria3', numero: null },
      { tipo: 'pregunta', tag: 'preguntaDiaria4', numero: null },
      { tipo: 'pregunta', tag: 'preguntaDiaria5', numero: null },
    ])
    expect(dia(l, 'Martes')).toBeUndefined()
  })

  it('un texto suelto con cita guardada se edita como bíblico', () => {
    const l = leccion()
    l.textos_biblicos.textoDomingo3 = { libro: 'Ioan', capitulo: '3', rango: '16', texto: '16 …' }
    expect(dia(l, 'Domingo')?.[2]).toEqual({ tipo: 'biblico', tags: ['textoDomingo3'] })
  })

  it('datos de prueba: no pisa lo escrito ni toca los huecos bíblicos', () => {
    const l = leccion()
    l.campos_plan.preguntaDomingo1 = 'mía'
    rellenarPrueba([l])
    expect(l.campos_plan.preguntaDomingo1).toBe('mía')
    expect(l.campos_plan.textoDomingo3).toContain('prueba')
    expect(l.campos_plan.textoDomingo1).toBeUndefined()
  })
})
