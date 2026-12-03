import { protegerRueda } from './rueda.ts'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { i18n } from './i18n'
import './estilos.css'

createApp(App).use(createPinia()).use(i18n).mount('#app')
protegerRueda()

// Sin conexión: solo en la versión publicada (en desarrollo estorbaría a la recarga en caliente)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}))
}
