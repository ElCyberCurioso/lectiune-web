// Pasos 2 y 4 contra la salida de la versión de escritorio (Python), comparando el XML canónico.
// - sintético (en el repositorio): tests/fixtures/referencia/sintetico_paso2*.docx
// - real (solo en local, carpeta referencia/ ignorada por git): referencia/word/2027T1_9_paso2*.docx
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { abrirDocumento } from '../../src/docx/documento.ts'
import { generarFinal, rellenarCamposViernes } from '../../src/docx/generarFinal.ts'
import { generarDocumento } from '../../src/docx/generarWord.ts'
import { abrirProyecto } from '../../src/modelo/proyecto.ts'
import type { Proyecto } from '../../src/modelo/tipos.ts'
import { docxCanonico } from './normalizar.ts'

const PLANTILLAS = 'public/plantillas'
const leer = (ruta: string) => new Uint8Array(readFileSync(ruta))
const plantillas = () => ({
  inicial: leer(`${PLANTILLAS}/plantillaLectiune.docx`),
  repetida: leer(`${PLANTILLAS}/plantillaStudiu.docx`),
})

/**
 * Documento final de Python como lo deja la web: el escritorio no conoce los campos opcionales del
 * viernes ("Suplimentar: <suplimentar>", "<studiul zilnic>") y deja sus marcadores; la web quita
 * esos párrafos cuando no están activados (en estos proyectos, nunca).
 */
async function finalPython(datos: Uint8Array): Promise<Uint8Array> {
  const doc = await abrirDocumento(datos)
  rellenarCamposViernes(doc, [])
  return doc.paquete.generar()
}

async function comparar(web: Uint8Array, python: Uint8Array) {
  const a = (await docxCanonico(web)).partes
  // La web activa "no expandir líneas que acaban en salto de línea" cuando hay párrafos dentro
  // de un campo (evita huecos enormes al justificar); el escritorio no
  for (const k of Object.keys(a)) {
    if (k.startsWith('settings:')) a[k] = a[k].replace(/\n<\{[^}]*\}doNotExpandShiftReturn><\/>/g, '')
  }
  const b = (await docxCanonico(python)).partes
  expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort())
  for (const k of Object.keys(b)) expect(a[k], k).toBe(b[k])
}

const casos: { nombre: string; proyecto: string; carpeta: string; prefijo: string }[] = [
  {
    nombre: 'sintético',
    proyecto: 'tests/fixtures/referencia/proyecto_sintetico.json',
    carpeta: 'tests/fixtures/referencia',
    prefijo: 'sintetico',
  },
  {
    nombre: 'real 2027T1_9',
    proyecto: 'referencia/proyecto/2027T1_9.json',
    carpeta: 'referencia/word',
    prefijo: '2027T1_9',
  },
]

for (const caso of casos) {
  const hay = existsSync(caso.proyecto) && existsSync(`${caso.carpeta}/${caso.prefijo}_paso2.docx`)
  describe.skipIf(!hay)(`Word ${caso.nombre}`, { timeout: 60_000 }, () => {
    const proyecto = (): Proyecto => abrirProyecto(readFileSync(caso.proyecto, 'utf8'), '2026-12-02')
    const python = (sufijo: string) => leer(`${caso.carpeta}/${caso.prefijo}_paso2${sufijo}.docx`)
    const estilos = leer(`${PLANTILLAS}/plantillaEstilos.docx`)

    it('paso 2 igual que Python', async () => {
      const r = await generarDocumento(proyecto(), plantillas())
      await comparar(r.datos, python(''))
    })

    it('paso 4 (sin plantilla de estilos) sobre el paso 2 de Python', async () => {
      const r = await generarFinal(python(''), `${caso.prefijo}_paso2.docx`, proyecto(), null)
      expect(r.nombre).toBe(`${caso.prefijo}_paso2_Final.docx`)
      await comparar(r.datos, await finalPython(python('_Final')))
    })

    it('paso 4 (con plantilla de estilos) sobre el paso 2 de Python', async () => {
      const r = await generarFinal(python(''), `${caso.prefijo}_paso2.docx`, proyecto(), estilos)
      await comparar(r.datos, await finalPython(python('_Final_estilos')))
    })

    it('pasos 2 + 4 completos en la web', async () => {
      const paso2 = await generarDocumento(proyecto(), plantillas())
      const r = await generarFinal(paso2.datos, paso2.nombre, proyecto(), estilos)
      await comparar(r.datos, await finalPython(python('_Final_estilos')))
    })
  })
}
