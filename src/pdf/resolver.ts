// Descarga el texto de cada cita única (en el hilo principal: el parser usa DOMParser)
import { obtenerCapitulo, textoVersiculos, type Capitulo } from '../biblia/cliente.ts'
import { clave, etiqueta, type Referencia } from './referencias.ts'

const SIMULTANEAS = 4
const INTENTOS = 3

/** `{clave: texto}`; las que no se pudieron descargar se omiten. */
export async function resolver(
  referencias: Referencia[],
  progreso?: (hechas: number, total: number, etiqueta: string) => void,
  obtener: (slug: string, capitulo: number) => Promise<Capitulo> = obtenerCapitulo,
): Promise<Record<string, string>> {
  const unicas = [...new Map(referencias.map((r) => [clave(r), r])).values()]
  const res: Record<string, string> = {}
  let siguiente = 0
  let hechas = 0

  async function capitulo(r: Referencia): Promise<Capitulo> {
    for (let intento = 1; ; intento++) {
      try {
        return await obtener(r.slug, r.capitulo)
      } catch (e) {
        if (intento === INTENTOS) throw e
        await new Promise((resolver) => setTimeout(resolver, 500 * intento))
      }
    }
  }

  async function trabajar() {
    while (siguiente < unicas.length) {
      const r = unicas[siguiente++]
      try {
        const datos = await capitulo(r)
        const rango = r.rango || `1-${Math.max(0, ...Object.keys(datos).map(Number))}`
        const texto = textoVersiculos(datos, rango)
        if (texto) res[clave(r)] = texto
      } catch {
        // queda en "sin resolver"
      }
      progreso?.(++hechas, unicas.length, etiqueta(r))
    }
  }

  await Promise.all(Array.from({ length: SIMULTANEAS }, trabajar))
  return res
}
