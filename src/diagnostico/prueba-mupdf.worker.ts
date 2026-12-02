// Fase 0: comprueba que mupdf.js (WASM) carga en un worker del navegador y
// que escribe y vuelve a leer texto rumano en un PDF nuevo.
self.onmessage = async () => {
  const t0 = performance.now()
  try {
    const mupdf = await import('mupdf')
    const tCarga = performance.now() - t0

    const doc = new mupdf.PDFDocument()
    const fuente = new mupdf.Font('Helvetica')
    const fuentes = doc.newDictionary()
    fuentes.put('F1', doc.addFont(fuente))
    const recursos = doc.newDictionary()
    recursos.put('Font', fuentes)

    const texto = 'ș ț ă î â Ș Ț Ă Î Â'
    const hex = [...texto]
      .map((c) => fuente.encodeCharacter(c.codePointAt(0)!).toString(16).padStart(4, '0'))
      .join('')
    doc.insertPage(-1, doc.addPage([0, 0, 300, 100], 0, recursos, `BT /F1 14 Tf 20 50 Td <${hex}> Tj ET`))

    const bytes = doc.saveToBuffer('compress').asUint8Array()
    const leido = new mupdf.PDFDocument(bytes).loadPage(0).toStructuredText('').asText().trim()
    self.postMessage({
      ok: leido.replace(/ /g, ' ') === texto,
      detalle: `WASM ${Math.round(tCarga)} ms · PDF ${bytes.length} B · leído: "${leido}"`,
    })
  } catch (e) {
    self.postMessage({ ok: false, detalle: String(e) })
  }
}
