// v-autoalto: el textarea crece (o encoge) para mostrar todo su texto sin barra de desplazamiento.
// Se ajusta al escribir, cuando cambia el valor desde fuera (deshacer, importar…) y cuando cambia
// el ancho del campo (el texto se reparte en más o menos líneas).
import type { Directive } from 'vue'

const observadores = new WeakMap<HTMLTextAreaElement, { ro: ResizeObserver; ancho: number }>()

function ajustar(el: HTMLTextAreaElement) {
  if (!el.isConnected) return
  // Con 'auto' el navegador puede recortar el documento y mover la página: se conserva el scroll
  const x = window.scrollX
  const y = window.scrollY
  el.style.height = 'auto'
  const bordes = el.offsetHeight - el.clientHeight
  el.style.height = `${el.scrollHeight + bordes}px`
  if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y)
}

const alEscribir = (e: Event) => ajustar(e.target as HTMLTextAreaElement)

export const vAutoalto: Directive<HTMLTextAreaElement> = {
  mounted(el) {
    el.style.overflowY = 'hidden'
    el.style.resize = 'none'
    el.addEventListener('input', alEscribir)
    const estado = { ro: new ResizeObserver(() => {
      if (el.clientWidth === estado.ancho) return
      estado.ancho = el.clientWidth
      ajustar(el)
    }), ancho: el.clientWidth }
    estado.ro.observe(el)
    observadores.set(el, estado)
    ajustar(el)
  },
  updated(el) {
    ajustar(el)
  },
  unmounted(el) {
    el.removeEventListener('input', alEscribir)
    observadores.get(el)?.ro.disconnect()
    observadores.delete(el)
  },
}
