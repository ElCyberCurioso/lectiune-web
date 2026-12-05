// Campos opcionales del viernes: rellenan los marcadores sueltos de la plantilla de estudio
// ("Suplimentar: <suplimentar>" y "<studiul zilnic>"). Se activan en la estructura del día, como
// el título o las preguntas diarias ("Studiul zilnic" viene activado). El texto va en
// `campos_plan` con un nombre propio y lo coloca el paso 4, uno por lección. Si no se activan (o quedan vacíos), su párrafo se quita.
import { opcionViernes, type DiaConfig, type OpcionViernes } from './estructura.ts'

export interface CampoViernes {
  /** Clave en `campos_plan` */
  campo: 'suplimentar' | 'studiulZilnic'
  /** Marcador tal como está en la plantilla */
  marcador: string
  /** Opción de la estructura del viernes que lo activa */
  opcion: OpcionViernes
}

export const CAMPOS_VIERNES: readonly CampoViernes[] = [
  { campo: 'suplimentar', marcador: '<suplimentar>', opcion: 'tiene_suplimentar' },
  { campo: 'studiulZilnic', marcador: '<studiul zilnic>', opcion: 'tiene_studiul_zilnic' },
]

/** "ZILNIC:" delante del estudio diario, como en la guía. */
export const ETIQUETA_ZILNIC = 'ZILNIC: '

/** Campos del viernes activados en su estructura. */
export const camposViernesActivos = (cfg: DiaConfig | undefined): CampoViernes[] =>
  CAMPOS_VIERNES.filter((c) => opcionViernes(cfg, c.opcion))
