// Plantillas del paso 2 elegidas al revés: se reconocen por sus tags y se usan en su sitio
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { generarDocumento, rolDeTags, rolPlantilla } from '../../src/docx/generarWord.ts'
import { abrirProyecto } from '../../src/modelo/proyecto.ts'
import { docxCanonico } from './normalizar.ts'

const leer = (r: string) => new Uint8Array(readFileSync(r))
const portada = () => leer('public/plantillas/plantillaLectiune.docx')
const estudio = () => leer('public/plantillas/plantillaStudiu.docx')
const proyecto = () => abrirProyecto(readFileSync('tests/fixtures/referencia/proyecto_sintetico.json', 'utf8'), '2026-12-02')

describe('rol de las plantillas', () => {
  it('por sus tags', () => {
    expect(rolDeTags(['<tituloLeccion>', '<trimestre>', '<anio>'])).toBe('inicial')
    expect(rolDeTags(['<tituloLeccion>', '<numeroLeccion>', '<fechaSabado>'])).toBe('repetida')
    expect(rolDeTags(['<contenidoLunes>'])).toBe('repetida')
    expect(rolDeTags(['<otro>'])).toBeNull()
  })

  it('las plantillas incluidas', async () => {
    expect(await rolPlantilla(portada())).toBe('inicial')
    expect(await rolPlantilla(estudio())).toBe('repetida')
  })

  it('cruzadas: el documento sale igual que en su orden y con aviso', async () => {
    const bien = await generarDocumento(proyecto(), { inicial: portada(), repetida: estudio() })
    const cruzadas = await generarDocumento(proyecto(), { inicial: estudio(), repetida: portada() })
    expect(await docxCanonico(cruzadas.datos)).toEqual(await docxCanonico(bien.datos))
    expect(cruzadas.avisos[0]).toEqual({ codigo: 'plantillasIntercambiadas', params: {} })
    expect(bien.avisos.some((a) => a.codigo.startsWith('plantilla'))).toBe(false)
  })

  it('una sola dudosa: no se cambia pero se avisa', async () => {
    const p = proyecto()
    p.usar_plantilla_repetida = false
    const r = await generarDocumento(p, { inicial: estudio(), repetida: null })
    expect(r.avisos[0]).toEqual({ codigo: 'plantillaDudosa', params: { clase: 'inicial' } })
  })
})
