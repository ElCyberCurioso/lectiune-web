import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizarDiacriticos } from '../../src/modelo/constantes.ts'
import { DIAS_ORDEN, copiarDiaConfig, diaConfigDesdeDict, tagsDia, type Dia, type DiaConfig } from '../../src/modelo/estructura.ts'
import { ajustarASabado, calcularFechasSemana, fechaRumano, normalizarFecha, rangoLeccion } from '../../src/modelo/fechas.ts'
import { migrarDiaConfigs } from '../../src/modelo/migracion.ts'
import { aFormatoOracion } from '../../src/modelo/texto.ts'
import { REFERENCIA, casos, hayReferencia, leerJson } from './referencia.ts'

const json = (x: unknown) => JSON.stringify(x)

describe('DiaConfig: tags y from_dict (casos sintéticos de Python)', () => {
  it.each(casos.tags.map((c, i) => [i, c] as const))('caso %i', (_i, c) => {
    const cfg = diaConfigDesdeDict(c.entrada)
    expect(json(copiarDiaConfig(cfg))).toBe(json(c.normalizada ?? c.entrada))
    expect(tagsDia(cfg, c.dia)).toEqual(c.tags)
  })
})

describe.skipIf(!hayReferencia)('DiaConfig: todas las configuraciones de los proyectos reales', () => {
  const reales = hayReferencia
    ? leerJson<{ tags: typeof casos.tags }>(join(REFERENCIA, 'proyecto', 'casos_proyecto.json')).tags
    : []
  it(`${reales.length} configuraciones`, () => {
    for (const c of reales) {
      const cfg = diaConfigDesdeDict(c.entrada)
      expect(json(copiarDiaConfig(cfg))).toBe(json(c.normalizada ?? c.entrada))
      expect(tagsDia(cfg, c.dia)).toEqual(c.tags)
    }
  })
})

describe('migración v1 → v2', () => {
  it.each(casos.migracion.map((c, i) => [i, c] as const))('caso %i', (_i, c) => {
    const cfgs = Object.fromEntries(
      Object.entries(c.entrada).map(([d, v]) => [d, diaConfigDesdeDict(v)]),
    ) as Partial<Record<Dia, DiaConfig>>
    expect(migrarDiaConfigs(cfgs, c.version)).toBe(c.cambiado)
    expect(json(cfgs)).toBe(json(c.salida))
  })
})

describe('fechas', () => {
  const f = casos.fechas
  it('ajustar_a_sabado', () => {
    for (const [entrada, salida] of f.ajustar_a_sabado) expect(ajustarASabado(entrada), entrada).toBe(salida)
  })
  it('fecha en rumano', () => {
    for (const [entrada, salida] of f.fecha_rumano) expect(fechaRumano(entrada), entrada).toBe(salida)
  })
  it('calcular_fechas_semana', () => {
    for (const s of f.semanas) expect(calcularFechasSemana(s.inicio, s.indice)).toEqual(s.fechas)
  })
  it('lista de lecciones de la pestaña 2', () => {
    for (const l of f.lista_lecciones) {
      expect(l.etiquetas).toHaveLength(l.num)
      l.etiquetas.forEach((etiqueta, i) => {
        expect(etiqueta).toBe(`Editar Lección ${i + 1} (${rangoLeccion(l.inicio, i)})`)
      })
    }
  })
  it('normaliza y rechaza fechas como strptime', () => {
    expect(normalizarFecha('2026-1-5')).toBe('2026-01-05')
    expect(() => normalizarFecha('2026-02-30')).toThrow()
    expect(() => normalizarFecha('26-01-05')).toThrow()
    expect(() => normalizarFecha('2026-01-05 ')).toThrow()
  })
})

describe('texto', () => {
  it.each(casos.formato_oracion)('a_formato_oracion(%j)', (entrada, salida) => {
    expect(aFormatoOracion(entrada)).toBe(salida)
  })
  it.each(casos.normalizar_diacriticos)('normalizar_diacriticos(%j)', (entrada, salida) => {
    expect(normalizarDiacriticos(entrada)).toBe(salida)
  })
})

describe.skipIf(!hayReferencia)('texto: títulos de los proyectos reales', () => {
  const reales = hayReferencia
    ? leerJson<{ formato_oracion: [string, string][] }>(join(REFERENCIA, 'proyecto', 'casos_proyecto.json')).formato_oracion
    : []
  it(`${reales.length} títulos`, () => {
    for (const [entrada, salida] of reales) expect(aFormatoOracion(entrada), entrada).toBe(salida)
  })
})

it('DIAS_ORDEN', () => {
  expect(DIAS_ORDEN).toEqual(['Sabado', 'Domingo', 'Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes'])
})
