// Semántica de Python/Tk que hay que imitar al leer los .json de la versión de escritorio

/** Veracidad de Python: listas y objetos vacíos son falsos. */
export function verdadero(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0
  if (v && typeof v === 'object') return Object.keys(v).length > 0
  return Boolean(v)
}

const ENTERO_PY = /^[\t\n\v\f\r \x1c-\x1f\x85\xa0]*([+-]?\d+(?:_\d+)*)[\t\n\v\f\r \x1c-\x1f\x85\xa0]*$/

/** `int(x)` de Python para números, booleanos y cadenas decimales ("2", " +3 ", "1_000"). */
export function entero(v: unknown): number {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`int() no admite ${v}`)
    return Math.trunc(v)
  }
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string') {
    const m = ENTERO_PY.exec(v)
    if (m) return Number.parseInt(m[1].replaceAll('_', ''), 10)
  }
  throw new Error(`int() no admite ${JSON.stringify(v)}`)
}

/** Lo que devuelve `tk.StringVar.get()` tras `set(v)` con un valor leído de JSON. */
export function textoTk(v: unknown): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return v ? '1' : '0'
  if (v === null || v === undefined) return 'None'
  return JSON.stringify(v)
}

/** `tk.IntVar.get()`: entero, o el entero de un decimal ("2.7" → 2). */
export function enteroTk(v: unknown): number {
  if (typeof v === 'string' && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v)) {
    return Math.trunc(Number(v))
  }
  return entero(v)
}

const VERDADEROS_TCL = new Set(['1', 'true', 'yes', 'on', 't', 'tr', 'tru', 'y', 'ye'])
const FALSOS_TCL = new Set(['0', 'false', 'no', 'off', 'f', 'fa', 'fal', 'fals', 'n', 'of'])

/** `tk.BooleanVar.get()`. */
export function booleanoTk(v: unknown): boolean {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    if (VERDADEROS_TCL.has(s)) return true
    if (FALSOS_TCL.has(s)) return false
    if (/^[+-]?\d+$/.test(s)) return Number(s) !== 0
  }
  throw new Error(`valor booleano no válido: ${JSON.stringify(v)}`)
}

/** `dict.get(clave, defecto)` sobre algo que puede no ser un objeto. */
export function obtener(obj: unknown, clave: string, defecto: unknown): unknown {
  if (obj && typeof obj === 'object' && !Array.isArray(obj) && Object.hasOwn(obj, clave)) {
    return (obj as Record<string, unknown>)[clave]
  }
  return defecto
}

export function esObjeto(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}
