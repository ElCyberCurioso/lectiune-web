// Fechas del trimestre (port de ajustar_a_sabado, calcular_fechas_semana y obtener_fecha_rumano).
// Se trabaja con fechas sin hora en UTC: ningún cálculo depende de la zona horaria del navegador.

import { MESES_RUMANO } from './constantes.ts'

/** Fecha de calendario "YYYY-MM-DD". */
export type FechaIso = string

const DIA_MS = 86_400_000
const RE_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/

function aUtc(fecha: FechaIso): Date {
  const m = RE_ISO.exec(fecha)
  if (!m) throw new Error(`Fecha no válida: ${fecha}`)
  const [a, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(a, mes - 1, dia))
  d.setUTCFullYear(a) // años < 100
  if (d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) throw new Error(`Fecha no válida: ${fecha}`)
  return d
}

function aIso(d: Date): FechaIso {
  const a = String(d.getUTCFullYear()).padStart(4, '0')
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dia = String(d.getUTCDate()).padStart(2, '0')
  return `${a}-${m}-${dia}`
}

/** Valida y normaliza ("2026-1-5" → "2026-01-05", como strptime + strftime). Lanza si no es válida. */
export function normalizarFecha(fecha: string): FechaIso {
  return aIso(aUtc(fecha))
}

export function esFechaValida(fecha: string): boolean {
  try {
    aUtc(fecha)
    return true
  } catch {
    return false
  }
}

export function sumarDias(fecha: FechaIso, dias: number): FechaIso {
  return aIso(new Date(aUtc(fecha).getTime() + dias * DIA_MS))
}

/** Hoy en la zona del usuario, como fecha de calendario. */
export function hoy(): FechaIso {
  const d = new Date()
  return aIso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())))
}

/** Retrocede al sábado anterior (o el mismo día si ya es sábado). */
export function ajustarASabado(fecha: FechaIso): FechaIso {
  // weekday() de Python: lunes = 0 … domingo = 6; getUTCDay(): domingo = 0 … sábado = 6
  const weekday = (aUtc(fecha).getUTCDay() + 6) % 7
  return sumarDias(fecha, -((((weekday - 5) % 7) + 7) % 7))
}

/** Los 7 días (sábado → viernes) de la lección `indice` (0 = primera). */
export function calcularFechasSemana(inicioTrimestre: FechaIso, indice: number): FechaIso[] {
  const inicio = sumarDias(ajustarASabado(inicioTrimestre), 7 * indice)
  return Array.from({ length: 7 }, (_, i) => sumarDias(inicio, i))
}

/** "05 ianuarie". */
export function fechaRumano(fecha: FechaIso): string {
  const d = aUtc(fecha)
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MESES_RUMANO[d.getUTCMonth() + 1]}`
}

/** "26 decembrie – 01 ianuarie": rango de la lección `indice`, como en la lista de la pestaña 2. */
export function rangoLeccion(inicioTrimestre: FechaIso, indice: number): string {
  const dias = calcularFechasSemana(inicioTrimestre, indice)
  return `${fechaRumano(dias[0])} – ${fechaRumano(dias[6])}`
}

/** Primer sábado y último día del trimestre (portada: fechaInicioTrimestre / fechaFinTrimestre). */
export function limitesTrimestre(inicioTrimestre: FechaIso, numLecciones: number): [FechaIso, FechaIso] {
  const ini = ajustarASabado(inicioTrimestre)
  return [ini, sumarDias(ini, numLecciones * 7 - 1)]
}
