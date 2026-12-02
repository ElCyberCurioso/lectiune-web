// Forma canónica de un .docx para comparar la salida web con la de Python (python-docx +
// docxcompose): XML sin declaraciones de espacios de nombres, atributos ordenados, sin espacios
// entre etiquetas (python-docx los quita al leer) y con los w:nsid aleatorios neutralizados.
import JSZip from 'jszip'
import type { Element, Node } from '@xmldom/xmldom'
import { parsearXml } from '../../src/docx/xml.ts'
import { extension, resolverDestino, rutaRelaciones } from '../../src/docx/paquete.ts'

const NS_XMLNS = 'http://www.w3.org/2000/xmlns/'
const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

function canon(n: Node): string {
  if (n.nodeType === 3 || n.nodeType === 4) return escapar(n.nodeValue ?? '')
  if (n.nodeType !== 1) return ''
  const el = n as Element
  const attrs: string[] = []
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes.item(i)!
    if (a.namespaceURI === NS_XMLNS || a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue
    let v = a.value
    if (el.namespaceURI === NS_W && el.localName === 'nsid' && a.localName === 'val') v = 'ALEATORIO'
    attrs.push(`{${a.namespaceURI ?? ''}}${a.localName}="${escapar(v)}"`)
  }
  attrs.sort()
  const hijos: Node[] = []
  let conElementos = false
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1) conElementos = true
    hijos.push(c)
  }
  const contenido = hijos
    .filter((c) => !(conElementos && (c.nodeType === 3 || c.nodeType === 4) && !(c.nodeValue ?? '').trim()))
    .map(canon)
    .join('')
  return `<{${el.namespaceURI ?? ''}}${el.localName}${attrs.length ? ` ${attrs.join(' ')}` : ''}>${contenido}</>`
}

function escapar(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
}

/** XML canónico con un salto de línea antes de cada elemento (diferencias legibles). */
export function xmlCanonico(texto: string): string {
  const doc = parsearXml(texto)
  return canon(doc.documentElement!).replace(/<\{/g, '\n<{')
}

export interface DocxCanonico {
  /** parte lógica → contenido canónico */
  partes: Record<string, string>
}

async function leerTexto(zip: JSZip, ruta: string): Promise<string | null> {
  const f = zip.file(ruta)
  return f ? f.async('string') : null
}

async function tipos(zip: JSZip): Promise<(ruta: string) => string | null> {
  const ct = parsearXml((await leerTexto(zip, '[Content_Types].xml')) ?? '')
  const overrides = new Map<string, string>()
  const defaults = new Map<string, string>()
  const raiz = ct.documentElement!
  for (let c = raiz.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue
    const e = c as Element
    if (e.localName === 'Override') overrides.set((e.getAttribute('PartName') ?? '').toLowerCase(), e.getAttribute('ContentType') ?? '')
    if (e.localName === 'Default') defaults.set((e.getAttribute('Extension') ?? '').toLowerCase(), e.getAttribute('ContentType') ?? '')
  }
  return (ruta) => overrides.get(`/${ruta}`.toLowerCase()) ?? defaults.get(extension(ruta).toLowerCase()) ?? null
}

/**
 * Partes comparables: documento, estilos, numeración, ajustes, cabeceras y pies, notas, relaciones
 * del documento (Id, tipo, destino resuelto) y tipo de contenido de cada parte relacionada.
 */
export async function docxCanonico(datos: Uint8Array | ArrayBuffer): Promise<DocxCanonico> {
  const zip = await JSZip.loadAsync(datos)
  const tipoDe = await tipos(zip)
  const relsPaquete = parsearXml((await leerTexto(zip, '_rels/.rels')) ?? '')
  let principal = 'word/document.xml'
  for (let c = relsPaquete.documentElement!.firstChild; c; c = c.nextSibling) {
    const e = c as Element
    if (c.nodeType === 1 && (e.getAttribute('Type') ?? '').endsWith('/officeDocument')) {
      principal = resolverDestino('', e.getAttribute('Target') ?? '')
    }
  }

  const partes: Record<string, string> = {}
  partes.document = xmlCanonico((await leerTexto(zip, principal)) ?? '')
  partes['tipo:document'] = tipoDe(principal) ?? ''

  const rels = parsearXml((await leerTexto(zip, rutaRelaciones(principal))) ?? '')
  const lineas: string[] = []
  for (let c = rels.documentElement!.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue
    const e = c as Element
    const id = e.getAttribute('Id') ?? ''
    const tipo = (e.getAttribute('Type') ?? '').replace(/^.*\//, '')
    const externa = e.getAttribute('TargetMode') === 'External'
    const destino = externa ? (e.getAttribute('Target') ?? '') : resolverDestino(principal, e.getAttribute('Target') ?? '')
    lineas.push(`${id} ${tipo} ${destino}${externa ? ' (externa)' : ''}`)
    if (externa) continue
    partes[`tipo:${id}`] = tipoDe(destino) ?? ''
    if (['styles', 'numbering', 'settings', 'header', 'footer', 'footnotes', 'endnotes'].includes(tipo)) {
      const texto = await leerTexto(zip, destino)
      partes[`${tipo}:${id}`] = texto === null ? '(falta)' : xmlCanonico(texto)
      if (tipo === 'header' || tipo === 'footer') partes[`ruta:${id}`] = destino
    }
  }
  partes.rels = lineas.sort().join('\n')
  return { partes }
}
