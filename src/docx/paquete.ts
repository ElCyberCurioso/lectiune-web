// Acceso a las partes de un .docx (zip): XML parseados en caché, binarios, relaciones y
// tipos de contenido, con la semántica de python-docx (docx.opc) que usaba el escritorio.
//
// Las rutas de las partes van sin barra inicial ("word/document.xml"), como en el zip.
import JSZip from 'jszip'
import type { Document } from '@xmldom/xmldom'
import { NS_CT, NS_REL, hijos, parsearXml, raiz, serializarXml } from './xml.ts'

const RT_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'

/** Tipos de relación (docx.opc.constants.RELATIONSHIP_TYPE). */
export const RT = {
  OFFICE_DOCUMENT: `${RT_BASE}officeDocument`,
  STYLES: `${RT_BASE}styles`,
  SETTINGS: `${RT_BASE}settings`,
  NUMBERING: `${RT_BASE}numbering`,
  HEADER: `${RT_BASE}header`,
  FOOTER: `${RT_BASE}footer`,
  FOOTNOTES: `${RT_BASE}footnotes`,
  IMAGE: `${RT_BASE}image`,
  DIAGRAM_DATA: `${RT_BASE}diagramData`,
  DIAGRAM_LAYOUT: `${RT_BASE}diagramLayout`,
  DIAGRAM_QUICK_STYLE: `${RT_BASE}diagramQuickStyle`,
  DIAGRAM_COLORS: `${RT_BASE}diagramColors`,
} as const

const CT_BASE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'

/** Tipos de contenido (docx.opc.constants.CONTENT_TYPE). */
export const CT = {
  HEADER: `${CT_BASE}header+xml`,
  FOOTER: `${CT_BASE}footer+xml`,
  NUMBERING: `${CT_BASE}numbering+xml`,
  STYLES: `${CT_BASE}styles+xml`,
} as const

const CABECERA_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

// ---------------------------------------------------------------------------
// Rutas (posixpath de Python)
// ---------------------------------------------------------------------------

function carpeta(ruta: string): string {
  const i = ruta.lastIndexOf('/')
  return i < 0 ? '' : ruta.slice(0, i)
}

function segmentos(ruta: string): string[] {
  const out: string[] = []
  for (const s of ruta.split('/')) {
    if (s === '' || s === '.') continue
    if (s === '..') out.pop()
    else out.push(s)
  }
  return out
}

/** Ruta de la parte a la que apunta `destino` (Target de una relación) desde la parte `origen`. */
export function resolverDestino(origen: string, destino: string): string {
  if (destino.startsWith('/')) return segmentos(destino).join('/')
  return segmentos(`${carpeta(origen)}/${destino}`).join('/')
}

/** `PackURI.relative_ref`: Target relativo de `ruta` visto desde la parte `origen`. */
export function referenciaRelativa(origen: string, ruta: string): string {
  const base = segmentos(carpeta(origen))
  const destino = segmentos(ruta)
  let comun = 0
  while (comun < base.length && comun < destino.length && base[comun] === destino[comun]) comun++
  return [...Array<string>(base.length - comun).fill('..'), ...destino.slice(comun)].join('/')
}

/** "word/document.xml" → "word/_rels/document.xml.rels"; "" (el paquete) → "_rels/.rels". */
export function rutaRelaciones(parte: string): string {
  const dir = carpeta(parte)
  const nombre = parte.slice(dir.length ? dir.length + 1 : 0)
  return `${dir ? `${dir}/` : ''}_rels/${nombre}.rels`
}

/** `PackURI.ext`: extensión sin punto ("" si no hay). */
export function extension(ruta: string): string {
  const nombre = ruta.slice(ruta.lastIndexOf('/') + 1)
  const punto = nombre.lastIndexOf('.')
  return punto <= 0 ? '' : nombre.slice(punto + 1)
}

// ---------------------------------------------------------------------------
// Relaciones
// ---------------------------------------------------------------------------

export interface Relacion {
  id: string
  tipo: string
  /** Target tal cual está en el .rels */
  destino: string
  externa: boolean
  /** Parte de destino ya resuelta (null si es externa) */
  ruta: string | null
}

export class Relaciones {
  private readonly doc: Document
  private readonly parte: string
  private readonly alModificar: () => void

  constructor(doc: Document, parte: string, alModificar: () => void) {
    this.doc = doc
    this.parte = parte
    this.alModificar = alModificar
  }

  /** En el orden del .rels (el de `part.rels.values()` en python-docx). */
  lista(): Relacion[] {
    return hijos(raiz(this.doc))
      .filter((e) => e.localName === 'Relationship')
      .map((e) => {
        const destino = e.getAttribute('Target') ?? ''
        const externa = e.getAttribute('TargetMode') === 'External'
        return {
          id: e.getAttribute('Id') ?? '',
          tipo: e.getAttribute('Type') ?? '',
          destino,
          externa,
          ruta: externa ? null : resolverDestino(this.parte, destino),
        }
      })
  }

  porId(id: string): Relacion | undefined {
    return this.lista().find((r) => r.id === id)
  }

  /** Primera relación de un tipo (`part_with_reltype` / `part_related_by`). */
  porTipo(tipo: string): Relacion | undefined {
    return this.lista().find((r) => r.tipo === tipo)
  }

  /** `_next_rId`: el primer rId{n} libre. */
  siguienteId(): string {
    const usados = new Set(this.lista().map((r) => r.id))
    for (let n = 1; ; n++) if (!usados.has(`rId${n}`)) return `rId${n}`
  }

  /** `rels.get_or_add(reltype, part)` / `relate_to`: rId de la relación con esa parte. */
  obtenerOAnadir(tipo: string, ruta: string): string {
    const existente = this.lista().find((r) => r.tipo === tipo && !r.externa && r.ruta === ruta)
    return existente ? existente.id : this.anadir(tipo, referenciaRelativa(this.parte, ruta), false)
  }

  /** `rels.get_or_add_ext_rel(reltype, target_ref)`. */
  obtenerOAnadirExterna(tipo: string, destino: string): string {
    const existente = this.lista().find((r) => r.tipo === tipo && r.externa && r.destino === destino)
    return existente ? existente.id : this.anadir(tipo, destino, true)
  }

  private anadir(tipo: string, destino: string, externa: boolean): string {
    const id = this.siguienteId()
    const e = this.doc.createElementNS(NS_REL, 'Relationship')
    e.setAttribute('Id', id)
    e.setAttribute('Type', tipo)
    e.setAttribute('Target', destino)
    if (externa) e.setAttribute('TargetMode', 'External')
    raiz(this.doc).appendChild(e)
    this.alModificar()
    return id
  }
}

// ---------------------------------------------------------------------------
// Paquete
// ---------------------------------------------------------------------------

export class PaqueteDocx {
  private readonly xmls = new Map<string, Document>()
  private readonly relacionesCache = new Map<string, Relaciones>()
  private readonly zip: JSZip

  private constructor(zip: JSZip) {
    this.zip = zip
  }

  static async abrir(datos: ArrayBuffer | Uint8Array): Promise<PaqueteDocx> {
    return new PaqueteDocx(await JSZip.loadAsync(datos))
  }

  tiene(ruta: string): boolean {
    return this.xmls.has(ruta) || this.zip.file(ruta) !== null
  }

  /** Todas las partes (ficheros) del paquete, incluidas las añadidas. */
  rutas(): string[] {
    const out = new Set<string>()
    this.zip.forEach((ruta, f) => {
      if (!f.dir) out.add(ruta)
    })
    for (const ruta of this.xmls.keys()) out.add(ruta)
    return [...out]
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

  ponerXml(ruta: string, doc: Document): void {
    this.xmls.set(ruta, doc)
  }

  async binario(ruta: string): Promise<Uint8Array> {
    const doc = this.xmls.get(ruta)
    if (doc) return new TextEncoder().encode(serializarXml(doc))
    const f = this.zip.file(ruta)
    if (!f) throw new Error(`El docx no contiene ${ruta}`)
    return f.async('uint8array')
  }

  ponerBinario(ruta: string, datos: Uint8Array): void {
    this.xmls.delete(ruta)
    this.zip.file(ruta, datos)
  }

  /** Relaciones de una parte ("" = las del paquete). Si no tiene .rels se crea al añadir la primera. */
  async relaciones(parte: string): Promise<Relaciones> {
    let rels = this.relacionesCache.get(parte)
    if (!rels) {
      const ruta = rutaRelaciones(parte)
      const existe = this.tiene(ruta)
      const doc = existe ? await this.xml(ruta) : parsearXml(`${CABECERA_XML}<Relationships xmlns="${NS_REL}"/>`)
      rels = new Relaciones(doc, parte, () => {
        if (!this.xmls.has(ruta)) this.xmls.set(ruta, doc)
      })
      this.relacionesCache.set(parte, rels)
    }
    return rels
  }

  /** Parte principal (`main_document_part`), normalmente "word/document.xml". */
  async partePrincipal(): Promise<string> {
    const rel = (await this.relaciones('')).porTipo(RT.OFFICE_DOCUMENT)
    if (!rel?.ruta) throw new Error('El fichero no es un documento de Word (falta la parte principal)')
    return rel.ruta
  }

  /** Tipo de contenido de una parte según [Content_Types].xml (Override y luego Default). */
  async tipoContenido(ruta: string): Promise<string | null> {
    const tipos = hijos(raiz(await this.xml('[Content_Types].xml')))
    const nombre = `/${ruta}`.toLowerCase()
    for (const e of tipos) {
      if (e.localName === 'Override' && (e.getAttribute('PartName') ?? '').toLowerCase() === nombre) {
        return e.getAttribute('ContentType')
      }
    }
    const ext = extension(ruta).toLowerCase()
    for (const e of tipos) {
      if (e.localName === 'Default' && (e.getAttribute('Extension') ?? '').toLowerCase() === ext) {
        return e.getAttribute('ContentType')
      }
    }
    return null
  }

  /** Declara el tipo de contenido de una parte nueva (Override si el Default no coincide). */
  async registrarTipo(ruta: string, tipo: string): Promise<void> {
    if ((await this.tipoContenido(ruta)) === tipo) return
    const doc = await this.xml('[Content_Types].xml')
    const nombre = `/${ruta}`
    for (const e of hijos(raiz(doc))) {
      if (e.localName === 'Override' && (e.getAttribute('PartName') ?? '').toLowerCase() === nombre.toLowerCase()) {
        e.setAttribute('ContentType', tipo)
        return
      }
    }
    const e = doc.createElementNS(NS_CT, 'Override')
    e.setAttribute('PartName', nombre)
    e.setAttribute('ContentType', tipo)
    raiz(doc).appendChild(e)
  }

  /** `package.next_partname(plantilla)`: primer número libre (`nombre(1)`, `nombre(2)`…). */
  siguienteNombre(nombre: (n: number) => string): string {
    for (let n = 1; ; n++) if (!this.tiene(nombre(n))) return nombre(n)
  }

  async generar(): Promise<Uint8Array> {
    for (const [ruta, doc] of this.xmls) this.zip.file(ruta, serializarXml(doc))
    return this.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  }
}

