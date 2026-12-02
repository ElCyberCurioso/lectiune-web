// Esquema del fichero de proyecto .json (versión 2), con las mismas claves y el mismo orden
// que escribe la versión de escritorio (guardar_proyecto + DatosLeccion.to_dict).

import type { Dia, DiaConfig, DiaLegado } from './estructura.ts'

export interface TextoBiblico {
  libro: string
  capitulo: string
  rango: string
  texto: string
}

/** Campos de la estructura antigua de Domingo a Jueves. */
export interface DiaLegadoDatos {
  titulo: string
  texto1: string
  texto2: string
  conclusion: string
}

export interface Leccion {
  titulo_estudio: string
  // Campos antiguos (se conservan y sirven de respaldo en el paso 2)
  versiculo: string
  referencia: string
  texto_sabado: string
  texto_viernes: string
  preguntas: string[]
  dias_semana: Record<DiaLegado, DiaLegadoDatos>
  num_preguntas_leccion: number
  preguntas_leccion: string[]
  num_versiculos_leccion: number
  versiculos_leccion: TextoBiblico[]
  // Estructura actual
  /** tag → texto (títulos, versículo, referencia, textos, preguntas, conclusiones…) */
  campos_plan: Record<string, string>
  /** tag de un hueco bíblico (p. ej. "textoDomingo2") → búsqueda y versículos */
  textos_biblicos: Record<string, TextoBiblico>
  dia_configs: Record<Dia, DiaConfig>
}

export interface Proyecto {
  version: number
  titulo_leccion: string
  trimestre: string
  anio: string
  /** Texto, como en el Spinbox de escritorio ("13"). */
  num_lecciones: string
  /** "YYYY-MM-DD" */
  fecha_inicio: string
  // Rutas de escritorio: la web no las usa, pero se conservan al guardar
  plantilla_inicial: string
  plantilla_repetida: string
  directorio_salida: string
  nombre_archivo_salida: string
  usar_plantilla_inicial: boolean
  usar_plantilla_repetida: boolean
  lecciones: Leccion[]
}
