// La rueda del ratón no cambia campos numéricos ni desplegables enfocados: se les quita el foco
// y la página se desplaza con normalidad (equivale a ui/rueda.py del escritorio).
export function protegerRueda(documento: Document = document): void {
  documento.addEventListener(
    'wheel',
    (e) => {
      const campo = documento.activeElement
      if (campo !== e.target || !campo) return
      if (campo.matches('input[type="number"], select')) (campo as HTMLElement).blur()
    },
    { passive: true, capture: true },
  )
}
