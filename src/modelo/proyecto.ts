// Abrir y guardar proyectos .json con la misma semántica que la versión de escritorio
// (abrir_proyecto + DatosLeccion.from_dict + migración + ajuste del nº de lecciones,
//  y guardar_proyecto + DatosLeccion.to_dict).

import {
  DIAS_ORDEN, DIAS_SEMANA_LEGADO, configPorDefecto, copiarDiaConfig, diaConfigDesdeDict,
  type Dia, type DiaConfig, type DiaLegado,
} from './estructura.ts'
import { hoy, normalizarFecha, type FechaIso } from './fechas.ts'
import { VERSION_ESTRUCTURA, migrarDiaConfigs } from './migracion.ts'
import { booleanoTk, entero, enteroTk, esObjeto, obtener, textoTk } from './python.ts'
import type { DiaLegadoDatos, Leccion, Proyecto, TextoBiblico } from './tipos.ts'

export class ErrorProyecto extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorProyecto'
  }
}

const CLAVES_BIBLICO = ['libro', 'capitulo', 'rango', 'texto'] as const
const CLAVES_DIA_LEGADO = ['titulo', 'texto1', 'texto2', 'conclusion'] as const

function textoBiblicoDesde(v: unknown): TextoBiblico {
  return Object.fromEntries(CLAVES_BIBLICO.map((k) => [k, textoTk(obtener(v, k, ''))])) as unknown as TextoBiblico
}

function textoBiblicoVacio(): TextoBiblico {
  return { libro: '', capitulo: '', rango: '', texto: '' }
}

function diaLegadoVacio(): DiaLegadoDatos {
  return { titulo: '', texto1: '', texto2: '', conclusion: '' }
}

function iterable(v: unknown): unknown[] {
  if (Array.isArray(v)) return v
  if (typeof v === 'string') return [...v]
  if (esObjeto(v)) return Object.keys(v)
  return []
}

function entradas(v: unknown): [string, unknown][] {
  return esObjeto(v) ? Object.entries(v) : []
}

/** `DatosLeccion().to_dict()`: lección nueva con las estructuras por defecto. */
export function leccionVacia(): Leccion {
  return {
    titulo_estudio: '',
    versiculo: '',
    referencia: '',
    texto_sabado: '',
    texto_viernes: '',
    preguntas: ['', '', '', '', ''],
    dias_semana: Object.fromEntries(DIAS_SEMANA_LEGADO.map((d) => [d, diaLegadoVacio()])) as Record<DiaLegado, DiaLegadoDatos>,
    num_preguntas_leccion: 0,
    preguntas_leccion: [],
    num_versiculos_leccion: 0,
    versiculos_leccion: [],
    campos_plan: {},
    textos_biblicos: {},
    dia_configs: Object.fromEntries(DIAS_ORDEN.map((d) => [d, configPorDefecto(d)])) as Record<Dia, DiaConfig>,
  }
}

/** `DatosLeccion.from_dict` seguido de `to_dict`. */
export function leccionDesdeDict(data: unknown): Leccion {
  if (!esObjeto(data)) throw new ErrorProyecto(`Lección no válida: ${JSON.stringify(data)}`)
  const l = leccionVacia()
  l.titulo_estudio = textoTk(obtener(data, 'titulo_estudio', ''))
  l.versiculo = textoTk(obtener(data, 'versiculo', ''))
  l.referencia = textoTk(obtener(data, 'referencia', ''))
  l.texto_sabado = textoTk(obtener(data, 'texto_sabado', ''))
  l.texto_viernes = textoTk(obtener(data, 'texto_viernes', ''))

  const preguntas = iterable(obtener(data, 'preguntas', []))
  for (let i = 0; i < l.preguntas.length && i < preguntas.length; i++) l.preguntas[i] = textoTk(preguntas[i])

  const dias = obtener(data, 'dias_semana', {})
  for (const dia of DIAS_SEMANA_LEGADO) {
    const info = obtener(dias, dia, {})
    for (const k of CLAVES_DIA_LEGADO) l.dias_semana[dia][k] = textoTk(obtener(info, k, ''))
  }

  // Preguntas y versículos dinámicos (campos antiguos): se rellenan hasta el número indicado
  const numPreg = obtener(data, 'num_preguntas_leccion', 0)
  l.num_preguntas_leccion = enteroTk(numPreg)
  l.preguntas_leccion = iterable(obtener(data, 'preguntas_leccion', [])).map(textoTk)
  while (l.preguntas_leccion.length < l.num_preguntas_leccion) l.preguntas_leccion.push('')

  const numVers = obtener(data, 'num_versiculos_leccion', 0)
  l.num_versiculos_leccion = enteroTk(numVers)
  l.versiculos_leccion = iterable(obtener(data, 'versiculos_leccion', [])).map(textoBiblicoDesde)
  while (l.versiculos_leccion.length < l.num_versiculos_leccion) l.versiculos_leccion.push(textoBiblicoVacio())

  l.campos_plan = Object.fromEntries(entradas(obtener(data, 'campos_plan', {})).map(([k, v]) => [k, textoTk(v)]))
  l.textos_biblicos = Object.fromEntries(
    entradas(obtener(data, 'textos_biblicos', {})).map(([k, v]) => [k, textoBiblicoDesde(v)]),
  )

  const guardadas = obtener(data, 'dia_configs', {})
  for (const dia of DIAS_ORDEN) {
    l.dia_configs[dia] = esObjeto(guardadas) && Object.hasOwn(guardadas, dia)
      ? diaConfigDesdeDict(guardadas[dia])
      : configPorDefecto(dia)
  }
  return l
}

function copiarBiblico(v: TextoBiblico): TextoBiblico {
  return { libro: v.libro, capitulo: v.capitulo, rango: v.rango, texto: v.texto }
}

function copiarDiaLegado(d: DiaLegadoDatos): DiaLegadoDatos {
  return { titulo: d.titulo, texto1: d.texto1, texto2: d.texto2, conclusion: d.conclusion }
}

/** Copia con las claves en el orden de `to_dict` (la que se escribe en el .json). */
export function leccionADict(l: Leccion): Leccion {
  return {
    titulo_estudio: l.titulo_estudio,
    versiculo: l.versiculo,
    referencia: l.referencia,
    texto_sabado: l.texto_sabado,
    texto_viernes: l.texto_viernes,
    preguntas: [...l.preguntas],
    dias_semana: Object.fromEntries(
      DIAS_SEMANA_LEGADO.map((d) => [d, copiarDiaLegado(l.dias_semana[d])]),
    ) as Record<DiaLegado, DiaLegadoDatos>,
    num_preguntas_leccion: l.num_preguntas_leccion,
    preguntas_leccion: [...l.preguntas_leccion],
    num_versiculos_leccion: l.num_versiculos_leccion,
    versiculos_leccion: l.versiculos_leccion.map(copiarBiblico),
    campos_plan: { ...l.campos_plan },
    textos_biblicos: Object.fromEntries(
      Object.entries(l.textos_biblicos).map(([t, v]) => [t, copiarBiblico(v)]),
    ),
    dia_configs: Object.fromEntries(
      Object.entries(l.dia_configs).map(([d, c]) => [d, copiarDiaConfig(c)]),
    ) as Record<Dia, DiaConfig>,
  }
}

/** Nº de lecciones como lo interpreta `int()`; `null` si el texto no es un entero. */
export function numLeccionesValido(num: string): number | null {
  try {
    return entero(num)
  } catch {
    return null
  }
}

/**
 * Ajusta la lista al nº de lecciones (como `actualizar_lista_lecciones`): añade lecciones
 * vacías o quita las últimas. Si el número no es válido, la deja igual.
 */
export function ajustarLecciones(lecciones: Leccion[], numLecciones: string): Leccion[] {
  const n = numLeccionesValido(numLecciones)
  if (n === null) return lecciones
  const res = lecciones.slice(0, Math.max(n, 0))
  while (res.length < n) res.push(leccionVacia())
  return res
}

/**
 * `nuevo_proyecto`: vacía los datos generales y las lecciones (queda una).
 * Como en escritorio, se conservan las plantillas, la carpeta de salida y las casillas "usar".
 */
export function proyectoNuevo(anterior?: Proyecto, fecha: FechaIso = hoy()): Proyecto {
  return {
    version: VERSION_ESTRUCTURA,
    titulo_leccion: '',
    trimestre: '',
    anio: '',
    num_lecciones: '1',
    fecha_inicio: fecha,
    plantilla_inicial: anterior?.plantilla_inicial ?? '',
    plantilla_repetida: anterior?.plantilla_repetida ?? '',
    directorio_salida: anterior?.directorio_salida ?? '',
    nombre_archivo_salida: '',
    usar_plantilla_inicial: anterior?.usar_plantilla_inicial ?? true,
    usar_plantilla_repetida: anterior?.usar_plantilla_repetida ?? true,
    lecciones: [leccionVacia()],
  }
}

/**
 * `abrir_proyecto`: interpreta el texto de un .json (v1 o v2) y devuelve el proyecto ya migrado.
 * `fechaActual` se mantiene si el fichero no trae `fecha_inicio`, como hace la app de escritorio.
 */
export function abrirProyecto(texto: string, fechaActual: FechaIso = hoy()): Proyecto {
  let dp: unknown
  try {
    dp = JSON.parse(texto.replace(/^﻿/, ''))
  } catch (e) {
    throw new ErrorProyecto(`JSON no válido: ${(e as Error).message}`)
  }
  if (!esObjeto(dp)) throw new ErrorProyecto('El fichero no contiene un proyecto')

  try {
    const fechaStr = obtener(dp, 'fecha_inicio', '')
    let fecha = fechaActual
    if (fechaStr) {
      if (typeof fechaStr !== 'string') throw new ErrorProyecto(`fecha_inicio no válida: ${JSON.stringify(fechaStr)}`)
      fecha = normalizarFecha(fechaStr)
    }
    // Proyectos sin versión: se asume la 1 y se migran (título del viernes)
    const version = entero(obtener(dp, 'version', 1))
    const lecciones = iterable(obtener(dp, 'lecciones', [])).map((datos) => {
      const l = leccionDesdeDict(datos)
      migrarDiaConfigs(l.dia_configs, version)
      return l
    })
    const numLecciones = textoTk(obtener(dp, 'num_lecciones', '1'))
    return {
      version: VERSION_ESTRUCTURA,
      titulo_leccion: textoTk(obtener(dp, 'titulo_leccion', '')),
      trimestre: textoTk(obtener(dp, 'trimestre', '')),
      anio: textoTk(obtener(dp, 'anio', '')),
      num_lecciones: numLecciones,
      fecha_inicio: fecha,
      plantilla_inicial: textoTk(obtener(dp, 'plantilla_inicial', '')),
      plantilla_repetida: textoTk(obtener(dp, 'plantilla_repetida', '')),
      directorio_salida: textoTk(obtener(dp, 'directorio_salida', '')),
      nombre_archivo_salida: textoTk(obtener(dp, 'nombre_archivo_salida', '')),
      usar_plantilla_inicial: booleanoTk(obtener(dp, 'usar_plantilla_inicial', true)),
      usar_plantilla_repetida: booleanoTk(obtener(dp, 'usar_plantilla_repetida', true)),
      lecciones: ajustarLecciones(lecciones, numLecciones),
    }
  } catch (e) {
    if (e instanceof ErrorProyecto) throw e
    throw new ErrorProyecto((e as Error).message)
  }
}

/** `guardar_proyecto`: mismo texto que escribe la versión de escritorio en Windows (indent 4, CRLF). */
export function serializarProyecto(p: Proyecto): string {
  const datos = {
    version: VERSION_ESTRUCTURA,
    titulo_leccion: p.titulo_leccion,
    trimestre: p.trimestre,
    anio: p.anio,
    num_lecciones: p.num_lecciones,
    fecha_inicio: p.fecha_inicio,
    plantilla_inicial: p.plantilla_inicial,
    plantilla_repetida: p.plantilla_repetida,
    directorio_salida: p.directorio_salida,
    nombre_archivo_salida: p.nombre_archivo_salida,
    usar_plantilla_inicial: p.usar_plantilla_inicial,
    usar_plantilla_repetida: p.usar_plantilla_repetida,
    lecciones: p.lecciones.map(leccionADict),
  }
  // Los saltos de línea dentro de los textos van escapados (\n): solo cambian los de la estructura
  return JSON.stringify(datos, null, 4).replace(/\n/g, '\r\n')
}
