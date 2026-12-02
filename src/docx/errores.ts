// Errores de generación con código y parámetros para traducirlos en la interfaz
// (clave i18n `docx.errores.<codigo>`).

export class ErrorDocx extends Error {
  readonly codigo: string
  readonly params: Record<string, string>

  constructor(codigo: string, params: Record<string, string> = {}) {
    super(`${codigo} ${JSON.stringify(params)}`)
    this.name = 'ErrorDocx'
    this.codigo = codigo
    this.params = params
  }
}

/** Aviso que no impide generar el documento (tags sin sustituir, contenido que no cabe…). */
export interface AvisoDocx {
  codigo: string
  params: Record<string, string>
}

// lxml rechaza los caracteres de control (salvo \t \n \r), U+FFFE/U+FFFF y los sustitutos sueltos
// (con la bandera u un par sustituto válido es un solo carácter: el rango solo atrapa los sueltos)
const RE_NO_XML = /[\x00-\x08\x0b\x0c\x0e-\x1f￾￿\ud800-\udfff]/u

/** Igual que lxml al asignar `.text`: error si el texto no es representable en XML. */
export function comprobarTextoXml(texto: string): void {
  const m = RE_NO_XML.exec(texto)
  if (m) {
    const cp = m[0].codePointAt(0) ?? 0
    throw new ErrorDocx('caracterNoValido', {
      caracter: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
      texto: texto.length > 60 ? `${texto.slice(0, 60)}…` : texto,
    })
  }
}
