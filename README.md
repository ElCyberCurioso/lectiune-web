# lectiune-web

Versión web (GitHub Pages) del generador de documentos de lecciones: genera el documento Word
trimestral a partir de las plantillas, rellena el contenido de cada lección y añade al PDF final
un anexo con los textos bíblicos citados.

Todo funciona en el navegador. Los proyectos (`.json`) se abren y se guardan como ficheros; nada
se sube a ningún servidor. Lo único que sale del navegador son las consultas a
`biblia.resursecrestine.ro` cuando se busca un texto.

El plan completo está en [docs/PLAN.md](docs/PLAN.md).

## Uso

Web publicada: https://elcybercurioso.github.io/lectiune-web/

1. **Paso 1 – Filtrar PDF:** sube la guía del instructor y descarga `*_Filtrado.pdf`. Con
   «Recortar los bordes por las marcas de corte» (activado por defecto), cada página queda del
   tamaño final tras el corte de imprenta, sin sangrado ni marcas (según la TrimBox del PDF).
2. **Paso 2 – Generador Word:** rellena los datos generales y el número de lecciones.
3. **Paso 2 → Editar Lección:** título del estudio, títulos de cada día y versículo del sábado.
4. **Paso 3 – Estructura y contenido:** en cada día, «Editar estructura» añade, quita o mueve
   párrafos, preguntas y conclusiones, cambia el número de textos bíblicos y las secciones fijas
   (título, versículo, preguntas diarias del viernes); el texto ya escrito se mueve con su bloque.
   Después se rellenan textos, preguntas, conclusiones y textos bíblicos.
5. **Paso 2 → Generar Documento** (o directamente «Generar documento completo» en el paso 3):
   descarga el `.docx` del trimestre. Si se cambian las secciones fijas después, conviene volver a
   generarlo.
6. **Paso 3 → Generar Documento Final:** descarga `*_Final.docx`. La plantilla de estilos es
   opcional. Los ficheros PDF y Word también se pueden arrastrar sobre su recuadro.
7. Revisa el documento en Word y expórtalo a PDF.
8. **Paso 4 – PDF con textos bíblicos:** sube ese PDF y descarga `*_con_textos.pdf`, con el anexo
   «Texte biblice» enlazado.

Guarda el proyecto (Ctrl+S) cuando quieras; los `.json` son los mismos que usa la versión de
escritorio. Además hay una copia automática en el navegador, que se recupera al volver a abrir la
página, pero no sustituye a guardar el fichero.

### Atajos y ayudas

- **Teclado:** Alt+1…4 cambia de paso, Alt+0 pliega o despliega la barra lateral, Alt+←/→ de lección, Ctrl+Z / Ctrl+Y deshace y rehace
  cambios del proyecto (fuera de los campos de texto) y `?` muestra la lista.
- **Barra lateral:** estado de cada paso, porcentaje rellenado del paso 3, proyectos recientes y
  «Siguiente paso» al pie. Se puede plegar (botón junto al título o Alt+0) a un carril con los
  pasos, guardar y deshacer, y el contenido ocupa entonces todo el ancho; se recuerda.
- **Paso 3:**
  - «Editar estructura» en cada día: subir, bajar, quitar e insertar bloques entre los existentes;
    si se va a borrar algo escrito pide confirmación (y Ctrl+Z lo deshace). En los días con
    estructura antigua (orden de etiquetas explícito) el texto no se reubica y se avisa;
  - «Herramientas de estructura»: aplicar la estructura a un rango de lecciones o a todas, copiar
    un día a otros días, modelos de estructura con nombre (se quedan en el navegador) y restablecer;
  - revisión de pendientes con enlace a cada campo;
  - vista previa de la lección;
  - «Pegar texto…» reparte un bloque entre preguntas (párrafos numerados), textos y conclusión;
  - con la guía en PDF cargada, «Rellenar desde la guía» hace lo mismo con el texto de ese día (el
    PDF solo se lee en memoria);
  - «Importar desde la guía…» lee la guía por tipos de letra y propone, para esta lección o todas,
    la estructura de cada día, el título, párrafos, preguntas (con las filas de sus tablas),
    conclusión, preguntas diarias del viernes, el versículo de «DE MEMORAT» y un texto bíblico por
    cada cita de las preguntas. Se revisa antes de aplicar (por defecto solo lo vacío) y se aplica
    en un solo paso de deshacer;
  - los huecos bíblicos se rellenan con las citas escritas en los textos del día;
  - «Descargar los versículos del trimestre» deja los capítulos listos para trabajar sin conexión;
  - sin documento de entrada, «Generar documento completo» hace el del paso 2 y el final seguidos.
- Los documentos Word se generan en un *worker*, sin congelar la página.
- La web publicada es instalable (PWA) y funciona sin conexión tras la primera visita.

En el paso 4 hay un botón para vaciar la caché bíblica. Con `?dev` en la URL aparecen los botones
«Cargar datos de prueba» (pasos 2 y 3).

## Desarrollo

Requisitos: Node 22 o superior.

```bash
npm install
npm run dev        # http://localhost:5173/lectiune-web/
npm test           # tests (Vitest)
npm run build      # comprobación de tipos + build en dist/
npm run preview    # sirve dist/ en http://localhost:4173/lectiune-web/
```

Añadiendo `?diag` a la URL aparece la pestaña de diagnóstico, que comprueba en el navegador real
la descarga bíblica, el motor PDF (mupdf.js) y la plantilla Word.

## Plantillas

Las plantillas por defecto están en `public/plantillas/`. Para cambiar una, sustituye el fichero
(mismo nombre) y haz push: el sitio se vuelve a publicar solo. Para usar otra plantilla sin tocar el
repositorio, pulsa «Usar otra…» (el navegador la recuerda).

## Despliegue

1. En GitHub: *Settings → Pages → Build and deployment → Source: GitHub Actions*.
2. Cada push a `main` ejecuta `.github/workflows/deploy.yml` (tests + build + publicación).

## Brave

Brave desactiva por defecto la API que permite a una web sobrescribir un fichero local. La app
funciona igualmente: abre los ficheros con el selector normal y guarda descargándolos. Si se
activa *File System Access API* en `brave://flags`, «Guardar» sobrescribe el mismo `.json`.

## Qué no debe subirse a este repo (es público)

La guía del instructor en PDF, los PDF generados, los `.json` de proyectos y los `.docx`
generados. `.gitignore` ya excluye `*.pdf`, `referencia/` y `proyectos/`.

## Licencia

[AGPL-3.0-or-later](LICENSE), la misma que [mupdf.js](https://mupdf.readthedocs.io/), del que
depende este proyecto.
