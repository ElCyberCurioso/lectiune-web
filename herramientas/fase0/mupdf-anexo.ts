// Fase 0: viabilidad de mupdf.js para las pestañas 1 y 6.
//  A) Filtrado: las páginas elegidas por mupdf coinciden con el *_Filtrado.pdf de Python.
//  B) Anexo: resaltado con comentario, enlaces ida/vuelta y texto rumano con fuente incrustada.
// Uso: node herramientas/fase0/mupdf-anexo.ts <guia.pdf> <guia_Filtrado.pdf> <fuente.ttf>
// Lee los PDF en solo lectura; escribe en referencia/fase0/ (fuera de git).
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import * as mupdf from 'mupdf'

const [rutaGuia, rutaFiltrado, rutaFuente] = process.argv.slice(2)
const carpeta = new URL('../../referencia/fase0/', import.meta.url)
await mkdir(carpeta, { recursive: true })

const CADENAS = ['Duminică, ', 'Luni, ', 'Marți, ', 'Miercuri, ', 'Joi, ', 'Vineri, ', 'Sabat după-amiază']
const normalizar = (s: string) => s.replace(/ş/g, 'ș').replace(/ţ/g, 'ț').replace(/Ş/g, 'Ș').replace(/Ţ/g, 'Ț')
const textoPagina = (doc: mupdf.Document, i: number) => doc.loadPage(i).toStructuredText('preserve-whitespace').asText()

// ── A) Filtrado ──────────────────────────────────────────────────────────────
{
  const t0 = performance.now()
  const guia = new mupdf.PDFDocument(await readFile(rutaGuia))
  const total = guia.countPages()
  const conservar: number[] = []
  for (let i = 0; i < total; i++) {
    const t = normalizar(textoPagina(guia, i))
    if (CADENAS.some((c) => t.includes(c))) conservar.push(i)
  }
  for (let i = total - 1; i >= 0; i--) if (!conservar.includes(i)) guia.deletePage(i)
  const bytes = guia.saveToBuffer('garbage=3,compress').asUint8Array()
  await writeFile(new URL('filtrado_mupdf.pdf', carpeta), bytes)

  const python = new mupdf.PDFDocument(await readFile(rutaFiltrado))
  const nPython = python.countPages()
  let iguales = 0
  for (let j = 0; j < Math.min(nPython, conservar.length); j++) {
    if (textoPagina(python, j) === textoPagina(guia, j)) iguales++
  }
  console.log(`A) guía ${total} págs → mupdf conserva ${conservar.length}, Python ${nPython}; ` +
    `páginas idénticas ${iguales}/${nPython} (${Math.round(performance.now() - t0)} ms)`)
}

// ── B) Anexo ─────────────────────────────────────────────────────────────────
{
  const doc = new mupdf.PDFDocument(await readFile(rutaFiltrado))
  const RE = /\b(Daniel|Matei|Ioan|Apocalipsa|Isaia|Romani|Evrei|Geneza|Luca|Marcu)\s+\d{1,3}:\d{1,3}(?:[-–,]\d{1,3})*/

  // Primera cita que aparezca en el documento
  let paginaCita = -1
  let literal = ''
  for (let i = 0; i < doc.countPages() && paginaCita < 0; i++) {
    const m = RE.exec(textoPagina(doc, i))
    if (m) {
      paginaCita = i
      literal = m[0]
    }
  }
  if (paginaCita < 0) throw new Error('No se encontró ninguna cita de prueba')

  const pagina = doc.loadPage(paginaCita)
  const aciertos = pagina.search(literal, '')
  const quads = aciertos[0]
  const xs = quads.flatMap((q) => [q[0], q[2], q[4], q[6]])
  const ys = quads.flatMap((q) => [q[1], q[3], q[5], q[7]])
  const rectCita: mupdf.Rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]

  const resalte = pagina.createAnnotation('Highlight')
  resalte.setColor([0.72, 0.83, 1.0])
  resalte.setQuadPoints(quads)
  resalte.setOpacity(0.3)
  resalte.setAuthor(literal)
  resalte.setContents('16 Fiindcă atât de mult a iubit Dumnezeu lumea… ș ț ă î â Ș Ț Ă Î Â')
  resalte.update()

  // Página de anexo con Arial/Liberation incrustada como fuente CID (Unicode completo)
  const fuente = new mupdf.Font('AnexoSans', await readFile(rutaFuente))
  const refFuente = doc.addFont(fuente)
  const fuentes = doc.newDictionary()
  fuentes.put('F1', refFuente)
  const recursos = doc.newDictionary()
  recursos.put('Font', fuentes)

  const [ancho, alto] = [595.28, 841.89]
  const hex = (s: string) =>
    [...s].map((c) => fuente.encodeCharacter(c.codePointAt(0)!).toString(16).padStart(4, '0')).join('')
  const anchoTexto = (s: string, tam: number) =>
    [...s].reduce((a, c) => a + fuente.advanceGlyph(fuente.encodeCharacter(c.codePointAt(0)!)) * tam, 0)
  const lineas: [string, number, number][] = [
    ['Texte biblice', 16, 60],
    [`${literal}  ← pag. ${paginaCita + 1}`, 10.5, 90],
    ['16 Fiindcă atât de mult a iubit Dumnezeu lumea, că a dat pe singurul Lui Fiu…', 9.5, 106],
    ['Diacritice: ș ț ă î â — Ș Ț Ă Î Â', 9.5, 122],
  ]
  const contenido = lineas
    .map(([t, tam, y]) => `BT /F1 ${tam} Tf 55 ${(alto - y).toFixed(2)} Td <${hex(t)}> Tj ET`)
    .join('\n')
  doc.insertPage(-1, doc.addPage([0, 0, ancho, alto], 0, recursos, contenido))
  const iAnexo = doc.countPages() - 1

  // Enlace cita → anexo y "← pag. N" → cita
  const destino = (page: number, y: number) =>
    doc.formatLinkURI({ type: 'XYZ', chapter: 0, page, x: 0, y, width: 0, height: 0, zoom: 0 })
  pagina.createLink(rectCita, destino(iAnexo, 75))
  const anexo = doc.loadPage(iAnexo)
  const xVuelta = 55 + anchoTexto(`${literal}  `, 10.5)
  anexo.createLink([xVuelta, 80, xVuelta + anchoTexto('← pag. 99', 10.5), 93], destino(paginaCita, rectCita[1] - 20))

  const bytes = doc.saveToBuffer('garbage=3,compress').asUint8Array()
  await writeFile(new URL('anexo_prueba.pdf', carpeta), bytes)

  // Verificación: se reabre lo guardado
  const v = new mupdf.PDFDocument(bytes)
  const textoAnexo = textoPagina(v, iAnexo)
  const pCita = v.loadPage(paginaCita)
  const enlacesIda = pCita.getLinks().map((l) => v.resolveLink(l))
  const enlacesVuelta = v.loadPage(iAnexo).getLinks().map((l) => v.resolveLink(l))
  const anot = pCita.getAnnotations().find((a) => a.getType() === 'Highlight')
  console.log(`B) cita "${literal}" en pág. ${paginaCita + 1}; ${quads.length} quad(s)`)
  console.log(`   anexo pág. ${iAnexo + 1}: diacríticos extraídos OK = ${textoAnexo.includes('ș ț ă î â — Ș Ț Ă Î Â')}`)
  console.log(`   enlace ida → pág. ${enlacesIda.map((n) => n + 1).join(',')}; vuelta → pág. ${enlacesVuelta.map((n) => n + 1).join(',')}`)
  console.log(`   resaltado: autor="${anot?.getAuthor()}", comentario con diacríticos = ${anot?.getContents().includes('ș ț')}`)
  console.log(`   tamaño: ${(bytes.length / 1024).toFixed(0)} KB`)
}
