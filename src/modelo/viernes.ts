// Campos fijos del viernes que la plantilla de estudio lleva sueltos, sin el formato de los tags
// del proyecto: "Suplimentar: <autor, carte și capitol>", "<text suplimentar>", "<studiul zilnic>"
// y, opcional, "<suplimentar>". Se guardan en `campos_plan` con un nombre propio y los rellena el
// paso 4, uno por lección.

export interface CampoViernes {
  /** Clave en `campos_plan` */
  campo: 'suplimentarAutor' | 'textoSuplimentar' | 'studiulZilnic' | 'suplimentar'
  /** Marcador tal como está en la plantilla */
  marcador: string
  /** Varias líneas (párrafos) */
  largo: boolean
  /**
   * No se muestra hasta que se añade, y vacío se quita del documento. Los demás, vacíos, dejan
   * el marcador como el escritorio.
   */
  opcional: boolean
}

export const CAMPOS_VIERNES: readonly CampoViernes[] = [
  { campo: 'suplimentarAutor', marcador: '<autor, carte și capitol>', largo: false, opcional: false },
  { campo: 'textoSuplimentar', marcador: '<text suplimentar>', largo: true, opcional: false },
  { campo: 'suplimentar', marcador: '<suplimentar>', largo: true, opcional: true },
  { campo: 'studiulZilnic', marcador: '<studiul zilnic>', largo: false, opcional: false },
]

/** "ZILNIC:" delante del estudio diario, como en la guía. */
export const ETIQUETA_ZILNIC = 'ZILNIC: '
