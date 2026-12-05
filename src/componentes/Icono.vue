<script lang="ts">
// Iconos de trazo (24×24) dibujados para esta aplicación; heredan el color del texto.
const TRAZOS = {
  nuevo: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M12 11v6', 'M9 14h6'],
  abrir: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  guardar: ['M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 3v5h7V3', 'M7 21v-7h10v7'],
  guardarComo: ['M4 20h4L19 9l-4-4L4 16z', 'M13 7l4 4'],
  version: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  sol: [
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4',
    'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4',
  ],
  luna: ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'],
  filtrar: ['M3 5h18l-7 8v6l-4-2v-4z'],
  word: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M9 13h6', 'M9 17h6'],
  estructura: ['M4 4h16v6H4z', 'M4 14h7v6H4z', 'M15 14h5v6h-5z'],
  contenido: ['M4 20h4L19 9l-4-4L4 16z', 'M13 7l4 4', 'M14 20h6'],
  biblia: ['M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z', 'M5 19.5A1.5 1.5 0 0 0 6.5 21H19', 'M12 6.5v7', 'M9.5 9h5'],
  descargar: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
  subir: ['M12 16V4', 'M7 9l5-5 5 5', 'M5 20h14'],
  arriba: ['M12 19V5', 'M6 11l6-6 6 6'],
  abajo: ['M12 5v14', 'M6 13l6 6 6-6'],
  cerrar: ['M6 6l12 12', 'M18 6L6 18'],
  mas: ['M12 5v14', 'M5 12h14'],
  copiar: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  papelera: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'],
  check: ['M5 12l5 5 9-10'],
  alerta: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 8v5', 'M12 16.5v.5'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v5', 'M12 7.5v.5'],
  atras: ['M15 6l-6 6 6 6'],
  adelante: ['M9 6l6 6-6 6'],
  diag: ['M3 12h4l3-8 4 16 3-8h4'],
  idioma: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M3 12h18', 'M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9s1.3-6.4 3.8-9z'],
  varita: ['M5 19L17 7', 'M15 5l4 4', 'M19 3v2', 'M21 5h-2', 'M8 3v2', 'M9 4H7'],
  restablecer: ['M4 12a8 8 0 1 0 2.3-5.7', 'M4 4v4h4'],
  capas: ['M12 3l9 5-9 5-9-5z', 'M3 13l9 5 9-5'],
  deshacer: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
  rehacer: ['M15 14l5-5-5-5', 'M20 9H10a6 6 0 0 0 0 12h3'],
  reloj: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'],
  teclado: ['M3 6h18v12H3z', 'M7 10h.01', 'M11 10h.01', 'M15 10h.01', 'M7 14h10'],
  ojo: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  pegar: ['M9 4h6v3H9z', 'M15 5h3v16H6V5h3', 'M9 12h6', 'M9 16h4'],
  nube: ['M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z', 'M12 11v6', 'M9.5 14.5L12 17l2.5-2.5'],
  rayo: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  panel: ['M4 4h16v16H4z', 'M9.5 4v16'],
} as const

export type NombreIcono = keyof typeof TRAZOS
</script>

<script setup lang="ts">
defineProps<{ nombre: NombreIcono }>()
</script>

<template>
  <svg
    class="icono"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="(d, i) in TRAZOS[nombre]" :key="i" :d="d" />
  </svg>
</template>

<style scoped>
.icono {
  width: 1.15em;
  height: 1.15em;
  flex-shrink: 0;
}
</style>
