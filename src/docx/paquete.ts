// Acceso a las partes de un .docx (zip) con caché de los XML ya parseados.
import JSZip from 'jszip'
import type { Document } from '@xmldom/xmldom'
import { parsearXml, serializarXml } from './xml.ts'

export class PaqueteDocx {
  private readonly xmls = new Map<string, Document>()
  private readonly zip: JSZip

  private constructor(zip: JSZip) {
    this.zip = zip
  }

  static async abrir(datos: ArrayBuffer | Uint8Array): Promise<PaqueteDocx> {
    return new PaqueteDocx(await JSZip.loadAsync(datos))
  }

  tiene(ruta: string): boolean {
    return this.zip.file(ruta) !== null
  }

  async xml(ruta: string): Promise<Document> {
    let doc = this.xmls.get(ruta)
    if (!doc) {
      const f = this.zip.file(ruta)
      if (!f) throw new Error(`El docx no contiene ${ruta}`)
      doc = parsearXml(await f.async('string'))
      this.xmls.set(ruta, doc)
    }
    return doc
  }

  async generar(): Promise<Uint8Array> {
    for (const [ruta, doc] of this.xmls) this.zip.file(ruta, serializarXml(doc))
    return this.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  }
}
