// Unión de documentos: puerto de docxcompose 1.4.0 (Composer.append) con python-docx 1.1.0,
// que es lo que hacía el paso 2 del escritorio para juntar portada y lecciones.
//
// Se conservan sus particularidades (y algún fallo) para que el resultado sea el mismo:
//   - los estilos se emparejan por nombre (los id cambian entre plantillas) y los que faltan se copian;
//   - las numeraciones se copian con ids nuevos; todos los numId nuevos de un mismo elemento
//     reciben el mismo id (docxcompose calcula el siguiente id una vez por elemento);
//   - `_insert_num` inserta delante del último w:num, no detrás;
//   - los marcadores se renumeran por separado (inicios 0…n, finales 0…n).
// Las notas al pie y los diagramas se copian de forma simplificada (más robusta que docxcompose).
import type { Element } from '@xmldom/xmldom'
import { secciones, type DocumentoWord } from './documento.ts'
import { ErrorDocx, type AvisoDocx } from './errores.ts'
import { PaqueteDocx, RT, extension, type Relacion } from './paquete.ts'
import {
  NS_A,
  NS_ASVG,
  NS_DGM,
  NS_PIC,
  NS_R,
  NS_V,
  NS_W,
  NS_WP,
  atributoR,
  atributoW,
  copiarEn,
  crearW,
  descendientes,
  descendientesConAtributo,
  descendientesW,
  hijos,
  hijosW,
  parsearXml,
  ponerAtributoR,
  ponerAtributoW,
  primerHijoW,
  quitar,
  raiz,
} from './xml.ts'

const CT_NUMBERING = 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml'

// docxcompose/templates/numbering.xml
const PLANTILLA_NUMERACION =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<w:numbering xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" ' +
  'xmlns:mo="http://schemas.microsoft.com/office/mac/office/2008/main" ' +
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
  'xmlns:mv="urn:schemas-microsoft-com:mac:vml" xmlns:o="urn:schemas-microsoft-com:office:office" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" ' +
  'xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:w10="urn:schemas-microsoft-com:office:word" ' +
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" ' +
  'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" ' +
  'xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" ' +
  'xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk" ' +
  'xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" ' +
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" ' +
  'mc:Ignorable="w14 w15 wp14"></w:numbering>'

const RELACIONES_IGNORADAS = new Set<string>([RT.IMAGE, RT.HEADER, RT.FOOTER])

// BabelFish.internal2ui de python-docx
const NOMBRES_UI: Record<string, string> = {
  caption: 'Caption',
  footer: 'Footer',
  header: 'Header',
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`heading ${i + 1}`, `Heading ${i + 1}`])),
}

const RE_INDICE_NOMBRE = /^([a-zA-Z/_-]+)([1-9][0-9]*)?/
const RE_INDICE_RID = /^rId([0-9]*)/

function entero(v: string | null): number {
  return Number.parseInt(v ?? '', 10)
}

// ---------------------------------------------------------------------------
// Estilos y numeración de un documento
// ---------------------------------------------------------------------------

async function parteRelacionada(doc: DocumentoWord, tipo: string): Promise<string | null> {
  const rel = (await doc.paquete.relaciones(doc.ruta)).porTipo(tipo)
  return rel?.ruta && doc.paquete.tiene(rel.ruta) ? rel.ruta : null
}

async function estilosDe(doc: DocumentoWord): Promise<Element | null> {
  const ruta = await parteRelacionada(doc, RT.STYLES)
  return ruta ? raiz(await doc.paquete.xml(ruta)) : null
}

async function numeracionDe(doc: DocumentoWord): Promise<Element | null> {
  const ruta = await parteRelacionada(doc, RT.NUMBERING)
  return ruta ? raiz(await doc.paquete.xml(ruta)) : null
}

function listaEstilos(estilos: Element | null): Element[] {
  return estilos ? hijosW(estilos, 'style') : []
}

function idEstilo(s: Element): string | null {
  return atributoW(s, 'styleId')
}

function nombreEstilo(s: Element): string | null {
  const n = primerHijoW(s, 'name')
  const v = n ? atributoW(n, 'val') : null
  return v === null ? null : (NOMBRES_UI[v] ?? v)
}

/** `styles.element.get_by_id(id)` */
function estiloPorId(estilos: Element | null, id: string | null): Element | null {
  return listaEstilos(estilos).find((s) => idEstilo(s) === String(id)) ?? null
}

/** Primer valor de `.//w:{nombre}/@w:val` */
function primerVal(el: Element, nombre: string): string | null {
  for (const e of descendientesW(el, nombre)) {
    const v = atributoW(e, 'val')
    if (v !== null) return v
  }
  return null
}

function numPorId(numeracion: Element, numId: string): Element | null {
  return descendientesW(numeracion, 'num').find((n) => atributoW(n, 'numId') === numId) ?? null
}

function abstractoDeNum(num: Element): string | null {
  const a = hijosW(num, 'abstractNumId')[0]
  return a ? atributoW(a, 'val') : null
}

function abstractoPorId(numeracion: Element, id: string): Element | null {
  return descendientesW(numeracion, 'abstractNum').find((a) => atributoW(a, 'abstractNumId') === id) ?? null
}

// ---------------------------------------------------------------------------
// Compositor
// ---------------------------------------------------------------------------

export class Compositor {
  private readonly maestro: DocumentoWord
  readonly avisos: AvisoDocx[] = []
  private numIds = new Map<number, number>()
  private anumIds = new Map<number, number>()
  private reiniciados = new Set<string | null>()
  private id2nombre = new Map<string | null, string | null>()
  private nombre2id = new Map<string | null, string | null>()
  private imagenes: { ruta: string; datos: Uint8Array }[] | null = null

  constructor(maestro: DocumentoWord) {
    this.maestro = maestro
  }

  /** `Document.add_page_break()` del maestro (párrafo con salto delante del sectPr del cuerpo). */
  saltoDePagina(): void {
    const doc = this.maestro.xml
    const p = crearW(doc, 'p')
    const r = crearW(doc, 'r')
    const br = crearW(doc, 'br')
    ponerAtributoW(br, 'type', 'page')
    r.appendChild(br)
    p.appendChild(r)
    const sectPr = primerHijoW(this.maestro.body, 'sectPr')
    if (sectPr) this.maestro.body.insertBefore(p, sectPr)
    else this.maestro.body.appendChild(p)
  }

  /** `Composer.append(doc)` */
  async anadir(doc: DocumentoWord): Promise<void> {
    this.numIds = new Map()
    this.anumIds = new Map()
    this.reiniciados = new Set()

    if (doc.paquete.tiene('docProps/custom.xml')) this.avisar('propiedadesPersonalizadas')

    const estilosOrigen = await estilosDe(doc)
    const estilosMaestro = await this.estilosMaestro()
    this.id2nombre = new Map(listaEstilos(estilosOrigen).map((s) => [idEstilo(s), nombreEstilo(s)]))
    this.nombre2id = new Map(listaEstilos(estilosMaestro).map((s) => [nombreEstilo(s), idEstilo(s)]))

    const body = this.maestro.body
    const sectPrMaestro = primerHijoW(body, 'sectPr')
    for (const original of hijos(doc.body)) {
      if (original.namespaceURI === NS_W && original.localName === 'sectPr') continue
      const el = copiarEn(this.maestro.xml, original)
      if (sectPrMaestro) body.insertBefore(el, sectPrMaestro)
      else body.appendChild(el)
      await this.anadirReferencias(doc.paquete, doc.ruta, this.maestro.paquete, this.maestro.ruta, el)
      await this.anadirEstilos(doc, el)
      await this.anadirNumeraciones(doc, el)
      await this.reiniciarPrimeraNumeracion(el)
      await this.anadirImagenes(doc, el)
      await this.anadirDiagramas(doc, el)
      await this.anadirFormas(doc, el)
      await this.anadirNotasAlPie(doc, el)
      for (const ref of descendientesW(el, 'headerReference', 'footerReference')) quitar(ref)
    }

    await this.anadirEstilosDeOtrasPartes(doc)
    this.renumerarMarcadores()
    await this.renumerarIds(NS_WP, 'docPr')
    await this.renumerarIds(NS_PIC, 'cNvPr')
    await this.corregirSecciones(doc)
  }

  private avisar(codigo: string, params: Record<string, string> = {}): void {
    if (!this.avisos.some((a) => a.codigo === codigo && JSON.stringify(a.params) === JSON.stringify(params))) {
      this.avisos.push({ codigo, params })
    }
  }

  private async estilosMaestro(): Promise<Element> {
    const estilos = await estilosDe(this.maestro)
    if (!estilos) throw new ErrorDocx('sinEstilos')
    return estilos
  }

  /** `numbering_part()`: la del maestro; si no tiene, se crea vacía. */
  private async numeracionMaestro(): Promise<Element> {
    const existente = await numeracionDe(this.maestro)
    if (existente) return existente
    const paq = this.maestro.paquete
    const ruta = 'word/numbering.xml'
    const xml = parsearXml(PLANTILLA_NUMERACION)
    paq.ponerXml(ruta, xml)
    await paq.registrarTipo(ruta, CT_NUMBERING)
    ;(await paq.relaciones(this.maestro.ruta)).obtenerOAnadir(RT.NUMBERING, ruta)
    return raiz(xml)
  }

  private estiloMapeado(id: string | null): string | null {
    if (!this.id2nombre.has(id)) return id
    const nombre = this.id2nombre.get(id) ?? null
    return this.nombre2id.has(nombre) ? (this.nombre2id.get(nombre) ?? null) : id
  }

  // -------------------------------------------------------------------------
  // Partes referenciadas (hipervínculos, objetos incrustados…)
  // -------------------------------------------------------------------------

  /** `add_referenced_parts` */
  private async anadirReferencias(
    paqOrigen: PaqueteDocx,
    parteOrigen: string,
    paqDestino: PaqueteDocx,
    parteDestino: string,
    el: Element,
  ): Promise<void> {
    const rels = await paqOrigen.relaciones(parteOrigen)
    for (const e of descendientesConAtributo(el, NS_R, 'id')) {
      const rId = atributoR(e, 'id') ?? ''
      const rel = rels.porId(rId)
      if (!rel) throw new ErrorDocx('relacionRota', { id: rId })
      if (RELACIONES_IGNORADAS.has(rel.tipo)) continue
      ponerAtributoR(e, 'id', await this.anadirRelacion(paqOrigen, paqDestino, parteDestino, rel))
    }
  }

  /** `add_relationship`: copia la parte de destino con el siguiente nombre libre y sus relaciones. */
  private async anadirRelacion(
    paqOrigen: PaqueteDocx,
    paqDestino: PaqueteDocx,
    parteDestino: string,
    rel: Relacion,
  ): Promise<string> {
    const relsDestino = await paqDestino.relaciones(parteDestino)
    if (rel.externa || rel.ruta === null) return relsDestino.obtenerOAnadirExterna(rel.tipo, rel.destino)

    const parte = rel.ruta
    const nombre = RE_INDICE_NOMBRE.exec(`/${parte}`)?.[1] ?? `/${parte}`
    const usados = paqDestino
      .rutas()
      .filter((p) => `/${p}`.startsWith(nombre))
      .map((p) => RE_INDICE_NOMBRE.exec(`/${p}`)?.[2])
      .filter((n): n is string => n !== undefined)
      .map(Number)
    let siguiente = 1
    while (usados.includes(siguiente)) siguiente++
    const nueva = `${nombre}${siguiente}.${extension(parte)}`.slice(1)

    paqDestino.ponerBinario(nueva, await paqOrigen.binario(parte))
    const tipo = await paqOrigen.tipoContenido(parte)
    if (tipo) await paqDestino.registrarTipo(nueva, tipo)
    const id = relsDestino.obtenerOAnadir(rel.tipo, nueva)

    const numero = (r: Relacion) => Number.parseInt(RE_INDICE_RID.exec(r.id)?.[1] ?? '', 10) || 0
    const internas = (await paqOrigen.relaciones(parte)).lista().sort((a, b) => numero(a) - numero(b))
    for (const r of internas) await this.anadirRelacion(paqOrigen, paqDestino, nueva, r)
    return id
  }

  // -------------------------------------------------------------------------
  // Estilos
  // -------------------------------------------------------------------------

  /** `add_styles` */
  private async anadirEstilos(doc: DocumentoWord, el: Element): Promise<void> {
    const estilosOrigen = await estilosDe(doc)
    const estilosMaestro = await this.estilosMaestro()
    const idsMaestro = () => listaEstilos(estilosMaestro).map(idEstilo)
    let nuestros = idsMaestro()
    const usados = [...new Set(descendientesW(el, 'tblStyle', 'pStyle', 'rStyle').map((e) => atributoW(e, 'val')))]

    for (const id of usados) {
      const nuestro = this.estiloMapeado(id)
      if (!nuestros.includes(nuestro)) {
        const origen = estiloPorId(estilosOrigen, id)
        if (origen) {
          const copia = copiarEn(estilosMaestro.ownerDocument!, origen)
          estilosMaestro.appendChild(copia)
          await this.anadirNumeraciones(doc, copia)
          const enlazado = primerVal(copia, 'link')
          if (enlazado !== null && !nuestros.includes(this.estiloMapeado(enlazado))) {
            const otro = estiloPorId(estilosOrigen, enlazado)
            if (otro) estilosMaestro.appendChild(copiarEn(estilosMaestro.ownerDocument!, otro))
          }
        }
      } else {
        // Mismo estilo en los dos: se recuerda qué abstractNum del maestro corresponde al suyo
        const origen = estiloPorId(estilosOrigen, id)
        const numId = origen && primerVal(origen, 'numId')
        if (numId !== null && numId !== undefined) {
          const numOrigen = await numeracionDe(doc)
          const num = numOrigen && numPorId(numOrigen, numId)
          const anum = num && abstractoDeNum(num)
          if (anum !== null && anum !== undefined) {
            const propio = estiloPorId(estilosMaestro, nuestro)
            const nuestroNumId = propio && primerVal(propio, 'numId')
            if (nuestroNumId !== null && nuestroNumId !== undefined) {
              const numMaestro = numPorId(await this.numeracionMaestro(), nuestroNumId)
              const nuestroAnum = numMaestro && abstractoDeNum(numMaestro)
              if (nuestroAnum !== null && nuestroAnum !== undefined) {
                this.anumIds.set(entero(anum), entero(nuestroAnum))
              }
            }
          }
        }
      }

      if (nuestro !== id && nuestro !== null) {
        for (const e of descendientesW(el, 'tblStyle', 'pStyle', 'rStyle')) {
          if (atributoW(e, 'val') === id) ponerAtributoW(e, 'val', nuestro)
        }
      }
      nuestros = idsMaestro()
    }
  }

  /** `add_styles_from_other_parts`: estilos usados en las notas al pie del documento añadido. */
  private async anadirEstilosDeOtrasPartes(doc: DocumentoWord): Promise<void> {
    const ruta = await parteRelacionada(doc, RT.FOOTNOTES)
    if (!ruta) return
    // docxcompose trabaja sobre una copia recién parseada: solo importan los estilos copiados
    const copia = raiz(await doc.paquete.xml(ruta)).cloneNode(true) as Element
    await this.anadirEstilos(doc, copia)
  }

  // -------------------------------------------------------------------------
  // Numeración
  // -------------------------------------------------------------------------

  /** `_next_numbering_ids` */
  private async siguientesIdsNumeracion(): Promise<[number, number]> {
    const numeracion = await this.numeracionMaestro()
    const nums = descendientesW(numeracion, 'num').map((n) => entero(atributoW(n, 'numId')))
    const anums = descendientesW(numeracion, 'abstractNum').map((a) => entero(atributoW(a, 'abstractNumId')))
    return [nums.length ? Math.max(...nums) + 1 : 1, anums.length ? Math.max(...anums) + 1 : 0]
  }

  /** `_insert_num`: delante del último w:num (sic) o al final. */
  private async insertarNum(num: Element): Promise<void> {
    const numeracion = await this.numeracionMaestro()
    const nums = descendientesW(numeracion, 'num')
    if (nums.length) nums[nums.length - 1].parentNode!.insertBefore(num, nums[nums.length - 1])
    else numeracion.appendChild(num)
  }

  /** `_insert_abstract_num`: delante del primer w:num o al principio. */
  private async insertarAbstracto(anum: Element): Promise<void> {
    const numeracion = await this.numeracionMaestro()
    const nums = descendientesW(numeracion, 'num')
    if (nums.length) nums[0].parentNode!.insertBefore(anum, nums[0])
    else numeracion.insertBefore(anum, numeracion.firstChild)
  }

  /** `add_numberings` */
  private async anadirNumeraciones(doc: DocumentoWord, el: Element): Promise<void> {
    const refs = descendientesW(el, 'numId')
    // set() de enteros pequeños de CPython: se recorre en orden creciente
    const ids = [...new Set(refs.map((r) => entero(atributoW(r, 'val'))))].sort((a, b) => a - b)
    if (!ids.length) return

    const [siguienteNum, siguienteAnum] = await this.siguientesIdsNumeracion()
    const origen = await numeracionDe(doc)
    if (!origen) return
    const numeracion = await this.numeracionMaestro()
    const destino = numeracion.ownerDocument!

    for (const id of ids) {
      if (this.numIds.has(id)) continue
      const num = numPorId(origen, String(id))
      if (!num) continue
      const copia = copiarEn(destino, num)
      ponerAtributoW(copia, 'numId', siguienteNum)
      this.numIds.set(id, siguienteNum)

      const ref = descendientesW(copia, 'abstractNumId')[0]
      if (!ref) continue
      const anum = entero(atributoW(ref, 'val'))
      if (!this.anumIds.has(anum)) {
        const abstracto = abstractoPorId(origen, String(anum))
        if (!abstracto) continue
        const copiaAbs = copiarEn(destino, abstracto)
        this.anumIds.set(anum, siguienteAnum)
        ponerAtributoW(ref, 'val', siguienteAnum)
        ponerAtributoW(copiaAbs, 'abstractNumId', siguienteAnum)
        const nsid = descendientesW(copiaAbs, 'nsid')[0]
        if (nsid) {
          const aleatorio = Math.trunc(1e8 * Math.random())
          ponerAtributoW(nsid, 'val', aleatorio.toString(16).toUpperCase().padStart(8, '0'))
        }
        await this.insertarAbstracto(copiaAbs)
      } else {
        ponerAtributoW(ref, 'val', this.anumIds.get(anum)!)
      }
      await this.insertarNum(copia)
    }

    for (const r of refs) {
      const v = entero(atributoW(r, 'val'))
      ponerAtributoW(r, 'val', this.numIds.get(v) ?? v)
    }
  }

  /** `restart_first_numbering`: las listas numeradas de cada documento empiezan en 1. */
  private async reiniciarPrimeraNumeracion(el: Element): Promise<void> {
    const pStyle = descendientesW(el, 'pStyle')[0]
    if (!pStyle) return
    const estilo = atributoW(pStyle, 'val')
    if (this.reiniciados.has(estilo)) return
    const elemEstilo = estiloPorId(await this.estilosMaestro(), estilo)
    if (!elemEstilo) return
    // Los estilos con nivel de esquema son títulos: no se reinician
    if (descendientesW(elemEstilo, 'outlineLvl').length) return

    let numId: string | null = null
    for (const numPr of descendientesW(el, 'numPr')) {
      for (const n of hijosW(numPr, 'numId')) {
        numId ??= atributoW(n, 'val')
      }
    }
    numId ??= primerVal(elemEstilo, 'numId')
    if (numId === null) return

    const numeracion = await this.numeracionMaestro()
    const num = numPorId(numeracion, numId)
    if (!num) return
    const anumId = descendientesW(num, 'abstractNumId').map((a) => atributoW(a, 'val'))[0]
    const anum = anumId === undefined || anumId === null ? null : abstractoPorId(numeracion, anumId)
    if (!anum) return
    const lvl0 = descendientesW(anum, 'lvl').find((l) => atributoW(l, 'ilvl') === '0')
    const fmt = lvl0 && hijosW(lvl0, 'numFmt')[0]
    if (fmt && atributoW(fmt, 'val') === 'bullet') return

    const destino = numeracion.ownerDocument!
    const nuevo = copiarEn(destino, num)
    const lvlOverride = crearW(destino, 'lvlOverride')
    ponerAtributoW(lvlOverride, 'ilvl', '0')
    const start = crearW(destino, 'startOverride')
    ponerAtributoW(start, 'val', '1')
    lvlOverride.appendChild(start)
    nuevo.appendChild(lvlOverride)
    const [siguiente] = await this.siguientesIdsNumeracion()
    ponerAtributoW(nuevo, 'numId', siguiente)
    await this.insertarNum(nuevo)

    const pPr = descendientesW(el, 'pPr').find((p) => hijosW(p, 'pStyle').some((s) => atributoW(s, 'val') === estilo))
    if (!pPr) return
    const numPr = descendientesW(pPr, 'numPr')[0]
    if (numPr) {
      let ref = hijosW(numPr, 'numId')[0]
      if (ref) {
        const anterior = entero(atributoW(ref, 'val'))
        for (const [k, v] of this.numIds) {
          if (v === anterior) {
            this.numIds.set(k, siguiente)
            break
          }
        }
      } else {
        ref = crearW(el.ownerDocument!, 'numId')
        numPr.appendChild(ref)
      }
      ponerAtributoW(ref, 'val', siguiente)
    } else {
      const doc = el.ownerDocument!
      const nuevoNumPr = crearW(doc, 'numPr')
      const ilvl = crearW(doc, 'ilvl')
      ponerAtributoW(ilvl, 'val', '0')
      const ref = crearW(doc, 'numId')
      ponerAtributoW(ref, 'val', siguiente)
      nuevoNumPr.appendChild(ilvl)
      nuevoNumPr.appendChild(ref)
      pPr.appendChild(nuevoNumPr)
    }
    this.reiniciados.add(estilo)
  }

  // -------------------------------------------------------------------------
  // Imágenes, formas VML, diagramas y notas al pie
  // -------------------------------------------------------------------------

  /** `pkg.image_parts`: partes de imagen del maestro (todas las alcanzables por relaciones). */
  private async imagenesMaestro(): Promise<{ ruta: string; datos: Uint8Array }[]> {
    if (this.imagenes) return this.imagenes
    const paq = this.maestro.paquete
    const lista: { ruta: string; datos: Uint8Array }[] = []
    const visitadas = new Set<string>()
    const pendientes = ['']
    while (pendientes.length) {
      const parte = pendientes.shift()!
      if (visitadas.has(parte)) continue
      visitadas.add(parte)
      for (const rel of (await paq.relaciones(parte)).lista()) {
        if (!rel.ruta || !paq.tiene(rel.ruta)) continue
        if (rel.tipo === RT.IMAGE && !lista.some((i) => i.ruta === rel.ruta)) {
          lista.push({ ruta: rel.ruta, datos: await paq.binario(rel.ruta) })
        }
        pendientes.push(rel.ruta)
      }
    }
    this.imagenes = lista
    return lista
  }

  /** Parte de imagen del maestro con los mismos bytes, o una nueva `word/media/image{n}.{ext}`. */
  private async imagenEnMaestro(doc: DocumentoWord, rel: Relacion | undefined, rId: string): Promise<string> {
    if (!rel?.ruta) throw new ErrorDocx('relacionRota', { id: rId })
    const datos = await doc.paquete.binario(rel.ruta)
    const imagenes = await this.imagenesMaestro()
    const igual = imagenes.find((i) => i.datos.length === datos.length && i.datos.every((b, k) => b === datos[k]))
    let ruta = igual?.ruta
    if (!ruta) {
      const usados = imagenes.map((i) => {
        const base = i.ruta.slice(i.ruta.lastIndexOf('/') + 1)
        const sinExt = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) : base
        const m = /^([a-zA-Z]+)([1-9][0-9]*)?/.exec(sinExt)
        return m?.[2] ? Number(m[2]) : null
      })
      let n = 1
      while (n <= imagenes.length && usados.includes(n)) n++
      ruta = `word/media/image${n}.${extension(rel.ruta)}`
      this.maestro.paquete.ponerBinario(ruta, datos)
      const tipo = await doc.paquete.tipoContenido(rel.ruta)
      if (tipo) await this.maestro.paquete.registrarTipo(ruta, tipo)
      imagenes.push({ ruta, datos })
    }
    return (await this.maestro.paquete.relaciones(this.maestro.ruta)).obtenerOAnadir(RT.IMAGE, ruta)
  }

  /** `add_images` */
  private async anadirImagenes(doc: DocumentoWord, el: Element): Promise<void> {
    const rels = await doc.paquete.relaciones(doc.ruta)
    for (const blip of descendientes(el, [NS_A, 'blip'], [NS_ASVG, 'svgBlip'])) {
      const rId = atributoR(blip, 'embed')
      if (rId === null) continue
      ponerAtributoR(blip, 'embed', await this.imagenEnMaestro(doc, rels.porId(rId), rId))
      const enlace = atributoR(blip, 'link')
      if (enlace) {
        const rel = rels.porId(enlace)
        if (!rel) throw new ErrorDocx('relacionRota', { id: enlace })
        ponerAtributoR(blip, 'link', await this.anadirRelacion(doc.paquete, this.maestro.paquete, this.maestro.ruta, rel))
      }
    }
  }

  /** `add_shapes`: imágenes VML (`v:shape/v:imagedata`). */
  private async anadirFormas(doc: DocumentoWord, el: Element): Promise<void> {
    const rels = await doc.paquete.relaciones(doc.ruta)
    for (const datos of descendientes(el, [NS_V, 'imagedata'])) {
      const padre = datos.parentNode as Element | null
      if (!padre || padre.namespaceURI !== NS_V || padre.localName !== 'shape') continue
      const rId = atributoR(datos, 'id')
      if (rId === null) continue
      ponerAtributoR(datos, 'id', await this.imagenEnMaestro(doc, rels.porId(rId), rId))
    }
  }

  /** `add_diagrams` (SmartArt): se copian las cuatro partes del diagrama. */
  private async anadirDiagramas(doc: DocumentoWord, el: Element): Promise<void> {
    const rels = await doc.paquete.relaciones(doc.ruta)
    for (const relIds of descendientes(el, [NS_DGM, 'relIds'])) {
      if (!relIds.hasAttributeNS(NS_R, 'dm')) continue
      for (const attr of ['dm', 'lo', 'qs', 'cs']) {
        const rId = atributoR(relIds, attr)
        if (rId === null) continue
        const rel = rels.porId(rId)
        if (!rel) throw new ErrorDocx('relacionRota', { id: rId })
        ponerAtributoR(relIds, attr, await this.anadirRelacion(doc.paquete, this.maestro.paquete, this.maestro.ruta, rel))
      }
    }
  }

  /** `add_footnotes`: las notas referenciadas se copian al final de las del maestro con ids nuevos. */
  private async anadirNotasAlPie(doc: DocumentoWord, el: Element): Promise<void> {
    const refs = descendientesW(el, 'footnoteReference')
    if (!refs.length) return
    const rutaOrigen = await parteRelacionada(doc, RT.FOOTNOTES)
    const rutaMaestro = await parteRelacionada(this.maestro, RT.FOOTNOTES)
    if (!rutaOrigen || !rutaMaestro) {
      this.avisar('notasAlPie')
      return
    }
    const origen = raiz(await doc.paquete.xml(rutaOrigen))
    const notas = raiz(await this.maestro.paquete.xml(rutaMaestro))
    let siguiente = hijos(notas).length + 1
    for (const ref of refs) {
      const id = atributoW(ref, 'id')
      const nota = descendientesW(origen, 'footnote').find((f) => atributoW(f, 'id') === id)
      if (!nota) continue
      const copia = copiarEn(notas.ownerDocument!, nota)
      notas.appendChild(copia)
      ponerAtributoW(copia, 'id', siguiente)
      ponerAtributoW(ref, 'id', siguiente)
      siguiente++
      await this.anadirReferencias(doc.paquete, rutaOrigen, this.maestro.paquete, rutaMaestro, copia)
    }
  }

  // -------------------------------------------------------------------------
  // Renumeración y secciones
  // -------------------------------------------------------------------------

  /** `renumber_bookmarks` */
  private renumerarMarcadores(): void {
    for (const nombre of ['bookmarkStart', 'bookmarkEnd']) {
      descendientesW(this.maestro.body, nombre).forEach((b, i) => ponerAtributoW(b, 'id', i))
    }
  }

  /** `renumber_docpr_ids` / `renumber_nvpicpr_ids`: cuerpo y luego cabeceras y pies. */
  private async renumerarIds(ns: string, local: string): Promise<void> {
    let n = 1
    for (const e of descendientes(this.maestro.body, [ns, local])) e.setAttribute('id', String(n++))
    for (const rel of (await this.maestro.paquete.relaciones(this.maestro.ruta)).lista()) {
      if ((rel.tipo !== RT.HEADER && rel.tipo !== RT.FOOTER) || !rel.ruta || !this.maestro.paquete.tiene(rel.ruta)) {
        continue
      }
      const parte = raiz(await this.maestro.paquete.xml(rel.ruta))
      for (const e of descendientes(parte, [ns, local])) e.setAttribute('id', String(n++))
    }
  }

  private primeraSeccionCorregida = false

  /** `fix_section_types` + `fix_header_and_footers` (solo cuando ambos tienen varias secciones). */
  private async corregirSecciones(doc: DocumentoWord): Promise<void> {
    const propias = secciones(this.maestro.body)
    const suyas = secciones(doc.body)
    if (propias.length === 1 || suyas.length === 1) return

    const primeraNueva = propias[propias.length - suyas.length]
    const ultima = propias[propias.length - 1]
    // start_type: w:type (ausente = nextPage)
    const tipoDe = (s: Element) => {
      const t = primerHijoW(s, 'type')
      return (t && atributoW(t, 'val')) ?? 'nextPage'
    }
    const ponerTipo = (s: Element, valor: string) => {
      const t = primerHijoW(s, 'type')
      if (valor === 'nextPage') {
        if (t) quitar(t)
        return
      }
      if (t) ponerAtributoW(t, 'val', valor)
      else {
        const nuevo = crearW(s.ownerDocument!, 'type')
        ponerAtributoW(nuevo, 'val', valor)
        const sucesor = ['pgSz', 'pgMar', 'paperSrc', 'pgBorders', 'lnNumType', 'pgNumType', 'cols', 'formProt',
          'vAlign', 'noEndnote', 'titlePg', 'textDirection', 'bidi', 'rtlGutter', 'docGrid', 'printerSettings',
          'sectPrChange'].map((n) => primerHijoW(s, n)).find((e) => e !== null)
        if (sucesor) s.insertBefore(nuevo, sucesor)
        else s.appendChild(nuevo)
      }
    }
    ponerTipo(primeraNueva, tipoDe(ultima))
    ponerTipo(ultima, tipoDe(suyas[suyas.length - 1]))

    if (this.primeraSeccionCorregida) return
    for (const clase of ['footer', 'header'] as const) {
      for (const tipo of ['default', 'even', 'first']) {
        const ref = hijosW(ultima, `${clase}Reference`).find((r) => atributoW(r, 'type') === tipo)
        if (!ref) continue
        const nueva = crearW(primeraNueva.ownerDocument!, `${clase}Reference`)
        ponerAtributoW(nueva, 'type', tipo)
        ponerAtributoR(nueva, 'id', atributoR(ref, 'id') ?? '')
        const sucesor = ['footnotePr', 'endnotePr', 'type', 'pgSz', 'pgMar', 'paperSrc', 'pgBorders', 'lnNumType',
          'pgNumType', 'cols', 'formProt', 'vAlign', 'noEndnote', 'titlePg', 'textDirection', 'bidi', 'rtlGutter',
          'docGrid', 'printerSettings', 'sectPrChange'].map((n) => primerHijoW(primeraNueva, n)).find((e) => e !== null)
        if (sucesor) primeraNueva.insertBefore(nueva, sucesor)
        else primeraNueva.appendChild(nueva)
      }
    }
    for (const pg of hijosW(ultima, 'pgNumType')) {
      quitar(pg)
      primeraNueva.appendChild(pg)
    }
    this.primeraSeccionCorregida = true
  }
}
