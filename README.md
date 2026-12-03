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

1. **Paso 1 – Filtrar PDF:** sube la guía del instructor y descarga `*_Filtrado.pdf`.
2. **Paso 2 – Generador Word:** rellena los datos generales y el número de lecciones.
3. **Paso 3 – Diseño de estructura:** define los bloques de cada día («Aplicar a TODAS» y ajustes).
4. **Paso 2 → Editar Lección:** título del estudio, títulos de cada día y versículo del sábado.
5. **Paso 2 → Generar Documento:** descarga el `.docx` del trimestre.
6. **Paso 4 – Rellenar contenido:** textos, preguntas, conclusiones y textos bíblicos; «Generar
   Documento Final» descarga `*_Final.docx`. La plantilla de estilos es opcional. Los ficheros PDF y
   Word también se pueden arrastrar sobre su recuadro.
7. Revisa el documento en Word y expórtalo a PDF.
8. **Paso 5 – PDF con textos bíblicos:** sube ese PDF y descarga `*_con_textos.pdf`, con el anexo
   «Texte biblice» enlazado.

Guarda el proyecto (Ctrl+S) cuando quieras; los `.json` son los mismos que usa la versión de
escritorio. Además hay una copia automática en el navegador, que se recupera al volver a abrir la
página, pero no sustituye a guardar el fichero.

En el paso 5 hay un botón para vaciar la caché bíblica. Con `?dev` en la URL aparecen los botones
«Cargar datos de prueba» (pasos 2 y 4).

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
