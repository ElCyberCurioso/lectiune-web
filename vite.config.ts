/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// El sitio se publica en https://<usuario>.github.io/lectiune-web/
export default defineConfig({
  base: '/lectiune-web/',
  plugins: [vue()],
  build: {
    // mupdf.js usa top-level await
    target: 'esnext',
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    // mupdf carga su .wasm con import.meta.url: no debe pre-empaquetarse
    exclude: ['mupdf'],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
