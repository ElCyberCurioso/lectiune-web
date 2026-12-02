// Unión de documentos contra docxcompose (caso sintético de herramientas/referencia/generar_componer.py):
// numeraciones que se reinician, estilos emparejados por nombre o copiados, imágenes repetidas y
// nuevas, hipervínculos, marcadores, tablas y documentos con varias secciones.
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { Compositor } from '../../src/docx/componer.ts'
import { abrirDocumento } from '../../src/docx/documento.ts'
import { docxCanonico } from './normalizar.ts'

const DIR = 'tests/fixtures/componer'
const leer = (n: string) => new Uint8Array(readFileSync(`${DIR}/${n}.docx`))

async function componer(): Promise<Uint8Array> {
  const maestro = await abrirDocumento(leer('maestro'))
  const c = new Compositor(maestro)
  for (const n of ['anexo1', 'anexo2']) {
    c.saltoDePagina()
    await c.anadir(await abrirDocumento(leer(n)))
  }
  return maestro.paquete.generar()
}

describe('Compositor (docxcompose)', () => {
  it('une igual que docxcompose', async () => {
    const a = (await docxCanonico(await componer())).partes
    const b = (await docxCanonico(leer('compuesto'))).partes
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort())
    for (const k of Object.keys(b)) expect(a[k], k).toBe(b[k])
  })

  it('las imágenes enlazadas tienen los mismos bytes', async () => {
    const web = await JSZip.loadAsync(await componer())
    const py = await JSZip.loadAsync(leer('compuesto'))
    const medios = Object.keys(py.files).filter((f) => f.startsWith('word/media/'))
    expect(medios.length).toBe(2)
    for (const f of medios) {
      expect(await web.file(f)?.async('base64'), f).toBe(await py.file(f)!.async('base64'))
    }
  })
})
