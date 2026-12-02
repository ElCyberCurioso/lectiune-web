import { ref, watchEffect } from 'vue'

export type Tema = 'claro' | 'oscuro'

const CLAVE = 'lectiune.tema'

function temaInicial(): Tema {
  const v = localStorage.getItem(CLAVE)
  if (v === 'claro' || v === 'oscuro') return v
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

export const tema = ref<Tema>(temaInicial())

watchEffect(() => {
  document.documentElement.dataset.tema = tema.value
  localStorage.setItem(CLAVE, tema.value)
})
