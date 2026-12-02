// Abrir y guardar ficheros desde el navegador.
//
// Vía principal (cualquier navegador, Brave incluido): <input type=file> para abrir y descarga
// de un Blob para guardar. Si el navegador tiene la File System Access API (Chrome, Edge, o Brave
// con la opción de brave://flags), se usa para que "Guardar" sobrescriba el mismo fichero.

export interface TipoFichero {
  descripcion: string
  mime: string
  extensiones: string[]
}

export const TIPO_JSON: TipoFichero = { descripcion: 'Proyecto', mime: 'application/json', extensiones: ['.json'] }
export const TIPO_DOCX: TipoFichero = {
  descripcion: 'Word',
  mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  extensiones: ['.docx'],
}
export const TIPO_PDF: TipoFichero = { descripcion: 'PDF', mime: 'application/pdf', extensiones: ['.pdf'] }

// Tipos mínimos de la File System Access API (no están en lib.dom)
interface ManejadorEscritura {
  write(datos: Blob): Promise<void>
  close(): Promise<void>
}
export interface ManejadorFichero {
  readonly name: string
  getFile(): Promise<File>
  createWritable(): Promise<ManejadorEscritura>
}
interface OpcionesSelector {
  types?: { description: string; accept: Record<string, string[]> }[]
  suggestedName?: string
  excludeAcceptAllOption?: boolean
}
interface VentanaFsAccess {
  showOpenFilePicker?: (o?: OpcionesSelector) => Promise<ManejadorFichero[]>
  showSaveFilePicker?: (o?: OpcionesSelector) => Promise<ManejadorFichero>
}

const ventana = (typeof window === 'undefined' ? {} : window) as VentanaFsAccess

export function hayFsAccess(): boolean {
  return typeof ventana.showOpenFilePicker === 'function' && typeof ventana.showSaveFilePicker === 'function'
}

function opciones(tipo: TipoFichero, nombre?: string): OpcionesSelector {
  return {
    types: [{ description: tipo.descripcion, accept: { [tipo.mime]: tipo.extensiones } }],
    suggestedName: nombre,
  }
}

export interface FicheroAbierto {
  fichero: File
  /** Solo con File System Access API: permite volver a escribir en el mismo fichero. */
  manejador: ManejadorFichero | null
}

function esCancelacion(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError'
}

/** Selector de ficheros clásico. Resuelve `null` si se cancela. */
function elegirConInput(tipo: TipoFichero): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = [...tipo.extensiones, tipo.mime].join(',')
    input.style.display = 'none'
    input.addEventListener('change', () => {
      resolve(input.files?.[0] ?? null)
      input.remove()
    })
    input.addEventListener('cancel', () => {
      resolve(null)
      input.remove()
    })
    document.body.append(input)
    input.click()
  })
}

/** Pide un fichero al usuario. `null` si cancela. */
export async function abrirFichero(tipo: TipoFichero): Promise<FicheroAbierto | null> {
  if (hayFsAccess()) {
    try {
      const [manejador] = await ventana.showOpenFilePicker!(opciones(tipo))
      return { fichero: await manejador.getFile(), manejador }
    } catch (e) {
      if (esCancelacion(e)) return null
      // Cualquier otro fallo (permisos, política del navegador): vía clásica
    }
  }
  const fichero = await elegirConInput(tipo)
  return fichero ? { fichero, manejador: null } : null
}

function aBlob(datos: Blob | Uint8Array | string, tipo: TipoFichero): Blob {
  if (datos instanceof Blob) return datos
  return new Blob([datos as BlobPart], { type: tipo.mime })
}

/** Descarga `datos` con el nombre indicado (el navegador decide la carpeta o pregunta). */
export function descargar(datos: Blob | Uint8Array | string, nombre: string, tipo: TipoFichero): void {
  const url = URL.createObjectURL(aBlob(datos, tipo))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.style.display = 'none'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Escribe en un fichero ya abierto con la File System Access API. */
export async function escribirEn(manejador: ManejadorFichero, datos: Blob | Uint8Array | string, tipo: TipoFichero): Promise<void> {
  const w = await manejador.createWritable()
  await w.write(aBlob(datos, tipo))
  await w.close()
}

export interface Guardado {
  nombre: string
  manejador: ManejadorFichero | null
}

/**
 * "Guardar como": con la API, selector de guardado (devuelve el manejador para los siguientes
 * "Guardar"); sin ella, descarga. `null` si el usuario cancela el selector.
 */
export async function guardarComo(datos: Blob | Uint8Array | string, nombre: string, tipo: TipoFichero): Promise<Guardado | null> {
  if (hayFsAccess()) {
    try {
      const manejador = await ventana.showSaveFilePicker!(opciones(tipo, nombre))
      await escribirEn(manejador, datos, tipo)
      return { nombre: manejador.name, manejador }
    } catch (e) {
      if (esCancelacion(e)) return null
    }
  }
  descargar(datos, nombre, tipo)
  return { nombre, manejador: null }
}

/** "2027T1.json" → "2027T1_1.json"; "2027T1_9.json" → "2027T1_10.json". */
export function siguienteVersion(nombre: string): string {
  const m = /^(.*?)(?:_(\d+))?(\.[^.]+)?$/.exec(nombre)!
  const base = m[1] || 'proyecto'
  const n = m[2] ? Number(m[2]) + 1 : 1
  return `${base}_${n}${m[3] ?? '.json'}`
}

/** Añade la extensión si falta (como `nombre_salida + '.docx'` en escritorio). */
export function conExtension(nombre: string, extension: string): string {
  return nombre.toLowerCase().endsWith(extension.toLowerCase()) ? nombre : nombre + extension
}
