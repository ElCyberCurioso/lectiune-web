import { describe, expect, it } from 'vitest'
import { aplicarATodas, bloquesEditor, configDesdeEditor, restablecerEstructura } from '../../src/modelo/disenador.ts'
import { DIAS_ORDEN, configPorDefecto, tagsDia } from '../../src/modelo/estructura.ts'
import { leccionVacia } from '../../src/modelo/proyecto.ts'

const fijas = { tiene_titulo: true, tiene_versiculo: true, tiene_referencia: true, num_preguntas: 5 }

describe('diseñador de estructura', () => {
  it('editar un día sin cambios conserva los tags por defecto', () => {
    for (const dia of DIAS_ORDEN) {
      const cfg = configPorDefecto(dia)
      const nueva = configDesdeEditor(dia, cfg, bloquesEditor(cfg, dia))
      expect(tagsDia(nueva, dia), dia).toEqual(tagsDia(cfg, dia))
    }
  })

  it('numera textos y preguntas a través de los bloques', () => {
    const cfg = configDesdeEditor('Lunes', fijas, [
      { tipo: 'pregunta', num_textos: 2 },
      { tipo: 'texto', num_textos: 0 },
      { tipo: 'conclusion', num_textos: 0 },
      { tipo: 'pregunta', num_textos: 1 },
    ])
    expect(tagsDia(cfg, 'Lunes')).toEqual([
      'tituloLunes', 'preguntaLunes1', 'textoLunes1', 'textoLunes2', 'textoLunes3',
      'conclusionLunes', 'preguntaLunes2', 'textoLunes4',
    ])
    expect(cfg).toMatchObject({ tiene_versiculo: false, num_parrafos: 3, num_preguntas: 2, tiene_conclusion: true })
  })

  it('la pregunta exige al menos un texto', () => {
    const cfg = { ...configPorDefecto('Lunes'), bloques: [{ tipo: 'pregunta' as const, num_textos: 0 }] }
    expect(bloquesEditor(cfg, 'Lunes')).toEqual([{ tipo: 'pregunta', num_textos: 1 }])
  })

  it('viernes: preguntas diarias al final; sin bloques no aparecen tags ocultos', () => {
    const con = configDesdeEditor('Viernes', { ...fijas, num_preguntas: 2 }, [{ tipo: 'texto', num_textos: 0 }])
    expect(tagsDia(con, 'Viernes')).toEqual(['tituloViernes', 'textoViernes1', 'preguntaDiaria1', 'preguntaDiaria2'])
    const sin = configDesdeEditor('Viernes', { ...fijas, num_preguntas: 99 }, [])
    expect(tagsDia(sin, 'Viernes')).toHaveLength(21)
    expect(bloquesEditor(sin, 'Viernes')).toEqual([])
  })

  it('aplicar a todas copia sin compartir objetos; restablecer', () => {
    const lecciones = [leccionVacia(), leccionVacia()]
    lecciones[1].dia_configs.Lunes = configDesdeEditor('Lunes', fijas, [{ tipo: 'texto', num_textos: 0 }])
    aplicarATodas(lecciones, 1)
    expect(lecciones[0].dia_configs).toEqual(lecciones[1].dia_configs)
    expect(lecciones[0].dia_configs.Lunes.bloques).not.toBe(lecciones[1].dia_configs.Lunes.bloques)
    restablecerEstructura(lecciones)
    expect(lecciones[1].dia_configs.Lunes).toEqual(configPorDefecto('Lunes'))
  })
})
