import { createI18n } from 'vue-i18n'
import es from './es'
import ro from './ro'

export type Idioma = 'es' | 'ro'

const CLAVE = 'lectiune.idioma'

function idiomaGuardado(): Idioma {
  const v = localStorage.getItem(CLAVE)
  return v === 'ro' ? 'ro' : 'es'
}

export const i18n = createI18n({
  legacy: false,
  locale: idiomaGuardado(),
  fallbackLocale: 'es',
  messages: { es, ro },
})

function aplicarIdioma(idioma: Idioma): void {
  document.documentElement.lang = idioma
  document.title = i18n.global.t('app.titulo')
}
aplicarIdioma(idiomaGuardado())

/** Cambia el idioma en caliente y lo recuerda para la próxima visita. */
export function cambiarIdioma(idioma: Idioma): void {
  i18n.global.locale.value = idioma
  localStorage.setItem(CLAVE, idioma)
  aplicarIdioma(idioma)
}
