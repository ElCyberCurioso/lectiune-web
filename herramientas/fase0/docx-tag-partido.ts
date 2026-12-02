// Fase 0: genera un .docx con las preguntas diarias sustituidas para abrirlo en Word.
// Uso: node herramientas/fase0/docx-tag-partido.ts
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PaqueteDocx } from '../../src/docx/paquete.ts'
import { parrafosParaSustituir } from '../../src/docx/parrafos.ts'
import { sustituirTagsParrafo } from '../../src/docx/tags.ts'
import { primerHijoW } from '../../src/docx/xml.ts'

const entrada = new URL('../../public/plantillas/plantillaStudiu.docx', import.meta.url)
const carpeta = new URL('../../referencia/fase0/', import.meta.url)
const salida = new URL('studiu_preguntas.docx', carpeta)

const paquete = await PaqueteDocx.abrir(await readFile(entrada))
const doc = await paquete.xml('word/document.xml')
const body = primerHijoW(doc.documentElement!, 'body')!

const reemplazos: Record<string, string> = {
  '<tituloEstudio>': 'Studiu de probă',
  '<numeroLeccion>': '1',
  '<tituloViernes>': 'Pentru studiu suplimentar',
}
for (let k = 1; k <= 5; k++) reemplazos[`<preguntaDiaria${k}>`] = `Întrebarea ${k}: ș ț ă î â?\tcu tab`

for (const p of parrafosParaSustituir(body)) sustituirTagsParrafo(p, reemplazos)

await mkdir(carpeta, { recursive: true })
await writeFile(salida, await paquete.generar())
console.log(salida.pathname)
