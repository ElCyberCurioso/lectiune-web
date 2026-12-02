# lectiune-web

Versión web (GitHub Pages) del generador de documentos de lecciones: genera el documento Word
trimestral a partir de las plantillas, rellena el contenido de cada lección y añade al PDF final
un anexo con los textos bíblicos citados.

Todo funciona en el navegador. Los proyectos (`.json`) se abren y se guardan como ficheros; nada
se sube a ningún servidor. Lo único que sale del navegador son las consultas a
`biblia.resursecrestine.ro` cuando se busca un texto.

El plan completo está en [docs/PLAN.md](docs/PLAN.md).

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
(mismo nombre) y haz push: el sitio se vuelve a publicar solo.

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
