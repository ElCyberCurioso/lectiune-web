# Lectiune Audio Ghid — Análisis y plan de la versión web (GitHub Pages, TypeScript)

> Fecha: 2026-12-02 · Origen analizado: `D:\Proyectos\lectiuneAudioGhid` (rama `master`)
> Revisión 2: incorpora las respuestas a las preguntas P1–P10 (ver §0). Sustituye a la versión con Pyodide.
> Revisión 3: decisiones D11–D12 (§9) y resultados de la Fase 0 (§5). Esta copia (`docs/PLAN.md`) es la vigente.

---

## 0. Decisiones tomadas

| # | Decisión | Consecuencia en el plan |
|---|---|---|
| D1 | Web en **TypeScript**; la versión Python se discontinúa | Reescritura completa en TS. Sin Pyodide ni Python en el navegador |
| D2 | **Repo nuevo** | El repo actual no se toca. Ubicación y nombre: ver §9 |
| D3 | Plantillas .docx en una **carpeta del propio repo** | `public/plantillas/` (copias, no se mueven los originales). Quedan públicas en Pages |
| D4 | Pestaña 6 acepta **solo PDF** (exportado desde Word) | Se elimina la conversión por Word COM |
| D5 | Las **5 preguntas diarias del viernes** se introducen y se vuelcan en la plantilla | Comportamiento actual, que funciona (ver §1.7). Se replica tal cual |
| D6 | **Mismo formato `.json`** | Lectura y escritura del esquema v2 (+ migración v1→v2). Los proyectos antiguos abren sin cambios |
| D7 | Biblia **no empaquetada**: solo se consulta al buscar un texto | `fetch` en vivo a `biblia.resursecrestine.ro`; solo se guarda en caché lo ya consultado |
| D8 | Un usuario ahora, más en el futuro; navegador **Brave**; idioma **conmutable en caliente** | i18n completa es/ro con `vue-i18n`; diseño de ficheros compatible con Brave (§4) |
| D9 | Fuera: **pestaña 5** (PDF→Markdown) y scripts sueltos. **No se borra ni modifica nada** del proyecto actual | Solo se lee el proyecto original. Todo lo nuevo vive en el repo nuevo |
| D10 | **Vue 3 + TypeScript**; lo mantiene el usuario | Código y comentarios en español, estructura sencilla, tests de los módulos puros |

---

## 1. Análisis de la aplicación actual

### 1.1 Qué es

Aplicación de escritorio **Python 3.10 + Tkinter** ("Generador de Documentos de Lecciones") que produce el
documento trimestral de la Escuela Sabática en rumano (guía para audio) a partir de:

- la guía del instructor en PDF (`SB_Instructori_*.pdf`),
- dos plantillas Word con *tags* `<tag>` (`plantillaLectiune.docx` = portada, `plantillaStudiu.docx` = semana),
- una plantilla de estilos opcional (`plantillaEstilos.docx`, párrafos `<_ref_tipo>`),
- textos bíblicos (Cornilescu) descargados de `biblia.resursecrestine.ro`.

Punto de entrada: `generador_documentos.py` → `lectiune/ui/app.py::GeneradorDocumentos`.

### 1.2 Mapa de módulos y qué pasa con cada uno en la web

| Módulo (Python) | Rol | En la web (TS) |
|---|---|---|
| `ui/app.py` (2293 l.) | Ventana, 6 pestañas, menú **y** lógica de generación (pasos 2 y 4, PDF) | Se reparte: UI en componentes Vue, lógica en `src/docx/` y `src/pdf/` |
| `ui/formulario.py` | Editor de lección (título estudio, versículo sábado, títulos por día) | `EditorLeccion.vue` |
| `ui/diseno_plantilla.py` | Diseñador de estructura por lección/día (bloques) | `DisenadorDia.vue` + pestaña 3 |
| `ui/rueda.py`, `ui/teclado.py` | Parches Tk (rueda en combos, teclado rumano) | Solo el de la rueda (evitar que cambie `<select>`/`number` enfocados); el teclado lo resuelve el navegador |
| `datos.py` | `DatosLeccion` con `tk.StringVar` + `to_dict/from_dict` | `modelo/tipos.ts` + store Pinia |
| `estructura.py` | `DiaConfig` → lista ordenada de tags, migración v1→v2 | `modelo/estructura.ts` (puerto directo) |
| `generador.py` | Sustituir tags, expandir `<contenido…>`, estilos `<_ref_*>`, versículos en superíndice | `docx/*.ts` (JSZip + XML DOM) |
| `biblia.py` | Parseo de referencias, scraping + caché en disco (`versiculos/*.json`) | `biblia/*.ts` (`fetch` + parser + IndexedDB) |
| `referencias.py` | Detección de citas en texto, resolución | `pdf/referencias.ts` (ojo: `\b` Unicode, §7) |
| `anexo_pdf.py` | Anexo "Texte biblice" con enlaces, resaltados, subrayado | `pdf/anexo.ts` (mupdf.js, ver §2.3) |
| `exportar_pdf.py` | .docx → PDF con Word COM | **No se porta** (D4) |
| `pdf_markdown.py` | PDF → Markdown (pestaña 5) | **No se porta** (D9) |
| `texto.py` | Títulos a "formato oración" | `modelo/texto.ts` |
| `constantes.py` | Libros, capítulos, meses, cadenas de filtrado, ş→ș | `modelo/constantes.ts` |
| `i18n.py` | Textos es/ro parciales, paletas claro/oscuro | `i18n/{es,ro}.ts` completos + CSS variables |
| `plantilla_estilos.py` | Genera `plantillaEstilos.docx` | No hace falta: se sirve la copia de `public/plantillas/` |
| `plantilla_docx.py` | Generador desde `PlanTrimestre` | Código muerto: no se porta |

**Scripts fuera del paquete** (respuesta a "no entiendo a qué te refieres con dejar fuera esos scripts"): en la
raíz del proyecto hay tres programas que **no forman parte de la aplicación principal** y no se abren desde ella:

- `generador_plantillas.py`: otra ventana Tk independiente para crear plantillas .docx.
- `filtrar_pdf.py`: la misma función que la pestaña 1, pero para usar desde la línea de comandos.
- `test_ocr.py`: un experimento de reconocimiento de texto (OCR).

"Dejarlos fuera" significa **no convertirlos a la web**. No se borran ni se modifican; siguen en su sitio.

### 1.3 Modelo de datos — fichero de proyecto `.json` (estructura versión 2)

```jsonc
{
  "version": 2,
  "titulo_leccion": "Mari profeţii apocaliptice",   // título del trimestre
  "trimestre": "01", "anio": "2027", "num_lecciones": "13",   // cadenas, no números
  "fecha_inicio": "2026-12-26",
  "plantilla_inicial": "D:/…/plantillaLectiune.docx",  // rutas locales del escritorio
  "plantilla_repetida": "D:/…/plantillaStudiu.docx",
  "directorio_salida": "D:/…/trim01", "nombre_archivo_salida": "2027T1",
  "usar_plantilla_inicial": true, "usar_plantilla_repetida": true,
  "lecciones": [ {
    "titulo_estudio": "…",
    "campos_plan":     { "tituloDomingo": "…", "textoLunes1": "…", "preguntaMartes1": "…",
                         "conclusionJueves": "…", "versiculoLeccion": "…", "referencia": "Daniel 2:27,28",
                         "preguntaDiaria1": "…" },
    "textos_biblicos": { "textoDomingo2": { "libro": "Daniel", "capitulo": "2", "rango": "38", "texto": "38 …" } },
    "dia_configs": { "Lunes": { "tiene_titulo": true, "bloques": [
        {"tipo":"texto","num_textos":0}, {"tipo":"pregunta","num_textos":1},
        {"tipo":"texto","num_textos":0}, {"tipo":"conclusion","num_textos":0} ], "…": "…" } },
    // legado (se conservan por compatibilidad, ya no se editan):
    "versiculo": "", "referencia": "", "texto_sabado": "", "texto_viernes": "", "preguntas": [],
    "dias_semana": {}, "num_preguntas_leccion": 0, "preguntas_leccion": [],
    "num_versiculos_leccion": 0, "versiculos_leccion": []
  } ]
}
```

Tamaño real: 57 KB (vacío) → 468 KB (13 lecciones casi completas). Se guardan versiones incrementales a mano
(`2027T1.json`, `2027T1_1.json` … `2027T1_9.json`). Python escribe con `indent=4`, `ensure_ascii=False` y, en
Windows, fin de línea CRLF.

**Regla de tags** (`DiaConfig._default_tags`): cada día genera en orden `titulo{Dia}`, (`versiculoLeccion`,
`referencia` solo sábado) y luego recorre `bloques`:
`texto` → `texto{Dia}{n}` · `pregunta` → `pregunta{Dia}{k}` (viernes: `preguntaDiaria{k}`) + N × `texto{Dia}{n}` ·
`conclusion` → `conclusion{Dia}` + N × `texto{Dia}{n}`; el viernes añade `preguntaDiaria1..num_preguntas`.
Si `tag_order` no está vacío se usa tal cual.

### 1.4 Funcionalidades (pestañas y menú)

**Menú**: Archivo (Nuevo / Abrir / Guardar proyecto / Salir) · Idioma (es / ro) · Tema (claro / oscuro).

| Pestaña | Qué hace | Entradas → Salidas | Web |
|---|---|---|---|
| **1 – Filtrar PDF** | Conserva solo las páginas con "Duminică, ", "Luni, ", … "Sabat după-amiază" (normalizando ş/ș) | PDF guía → `*_Filtrado.pdf` | Sí |
| **2 – Generador Word** | Datos generales (título, trimestre, año, nº lecciones 1–52, fecha inicio → sábado anterior), plantillas con casilla "usar", nombre de salida. Lista "Editar Lección N (dd mes – dd mes)" → editor de lección. "Generar Documento" | 2 plantillas + datos → `2027T1.docx` | Sí |
| ↳ Editor de lección | Título del estudio; por día con su fecha en rumano: títulos; sábado: selector bíblico (libro/capítulo/versículos, "máx N", Recuperar, Referencia + Buscar, texto editable). ← → entre lecciones, "Títulos a formato oración" | `campos_plan` | Sí |
| **3 – Diseño Estructura** | Diseñador por lección (◀ ▶) y día: secciones fijas (sábado: título/versículo/referencia; viernes: título + nº preguntas diarias 0–20, por defecto 5; resto: título), bloques Texto / Pregunta (≥1 texto bíblico) / Conclusión (≥0) con ↑ ↓ ×, vista previa de tags, "Aplicar a TODAS", "Restablecer". Vista previa lección 1 | `dia_configs` | Sí |
| **4 – Rellenar contenido** | Docx del paso 2 + plantilla de estilos opcional. Editor por día según bloques: textos/conclusiones, preguntas (numeración corrida), grupos plegables "Textos bíblicos (N)" con buscador + copiar. Preguntas diarias del viernes. "Cargar datos de prueba", "Generar Documento Final" | docx + estilos → `*_Final.docx` | Sí |
| **5 – PDF a Markdown** | Extracción con formato | PDF → `.md` | **No** (D9) |
| **6 – PDF con textos bíblicos** | Detecta citas, descarga textos, anexo "Texte biblice" en orden canónico, enlaces ida/vuelta, resaltado con el versículo como comentario, subrayado, "solo citas en párrafos", informe | PDF → `*_con_textos.pdf` | Sí, solo PDF |

**Paso 2** (`generar_documento`): portada → `<tituloLeccion> <trimestre> <anio> <fechaInicioTrimestre>
<fechaFinTrimestre>` (fin = sábado inicial + N·7 − 1). Por lección, copia de Studiu con `tituloLeccion`, `trimestre`,
`anio`, `numeroLeccion`, `fechaLeccion`, `fechaLeccionTotal` ("a – b"), `tituloEstudio`, `fecha{Dia}`; tags
estructurales (`titulo*`, `versiculoLeccion`, `referencia`) desde `campos_plan` (o legado); **renombra**
`<contenido{Dia}>` → `<contenido{Dia}Leccion{N}>` y `<preguntaDiariaK>` → `<preguntaDiariaKLeccion{N}>`. Une todo
con docxcompose (salto de página entre documentos).

**Paso 4** (`generar_documento_preguntas`): numera las preguntas de estudio por lección ("N. ", sin contar las
diarias), expande cada `<contenido{Dia}LeccionN>` en un párrafo por tag clonando el formato del párrafo
`<_ref_tipo>` (de la plantilla de estilos o, si no hay, de los `<ref_*>` del propio documento); los textos con
búsqueda bíblica salen como `referencia` + versículos (número en superíndice, líneas con `<w:br/>`); TAB = salto +
sangría; borra los párrafos `<_ref_*>`; sustituye `<preguntaDiaria{k}Leccion{N}>` y limpia las sobrantes.

**Cómo une docxcompose 1.4.0** (verificado en el código instalado): copia todos los hijos de `w:body` del documento
añadido **excepto `w:sectPr`**, quita las referencias a cabeceras/pies, añade estilos que falten (mapeo por nombre),
copia las partes referenciadas por relaciones y renumera marcadores. Con plantillas de una sola sección el
resultado conserva solo la sección (y cabecera/pie) de la portada. El puerto TS solo necesita ese subconjunto.

### 1.5 Orden real de uso

1. **Pestaña 1** – filtrar el PDF de la guía.
2. **Pestaña 2** – datos generales y nº de lecciones (crea las lecciones vacías).
3. **Pestaña 3** – estructura de cada lección ("Aplicar a todas" + ajustes).
4. **Pestaña 2 → Editar lección** – título del estudio, títulos de día, versículo de memoria.
5. **Pestaña 2 → Generar Documento** → `2027T1.docx`.
6. **Pestaña 4** – contenido (párrafos, preguntas, conclusiones, textos bíblicos, 5 preguntas del viernes) →
   **Generar Final** → `2027T1_Final.docx`.
7. Revisión manual en Word y exportar a PDF → **Pestaña 6** → PDF final con anexo y enlaces.
8. Guardar el proyecto en cualquier momento (versiones `_N.json`).

### 1.6 Piezas de escritorio y su sustituto

| Pieza | Sustituto web |
|---|---|
| `filedialog`, rutas, `directorio_salida`, `config.ini`, temporales | Subir/descargar ficheros (§4), `localStorage`, IndexedDB |
| `tk.StringVar`, hilos + `after()` | Estado reactivo (Pinia) + `await` con cesión al navegador o Web Worker |
| python-docx + lxml + docxcompose | JSZip + `@xmldom/xmldom` (funciona igual en navegador, worker y tests en Node) |
| pypdf + PyMuPDF | mupdf.js (mismo motor que PyMuPDF) — pendiente de confirmar licencia (§9) |
| Word COM | Ninguno (D4) |
| `C:/Windows/Fonts/arial.ttf` | Liberation Sans (métricas idénticas a Arial, licencia SIL OFL) empaquetada |
| `requests` + BeautifulSoup + caché en disco | `fetch` + `DOMParser` + IndexedDB (verificado, §5 Fase 0) |

### 1.7 Hallazgos

1. **Preguntas diarias del viernes — corrección de mi análisis anterior**: sí funcionan. `plantillaStudiu.docx`
   contiene `<preguntaDiaria1>` … `<preguntaDiaria5>`; las dos primeras están **partidas en dos fragmentos de
   texto** dentro del XML de Word (`<preguntaDiaria` + `1>`), por eso mi primera búsqueda no las encontró. Python
   las sustituye gracias a su segundo intento (une los fragmentos del párrafo). El puerto TS debe conservar ese
   comportamiento. Mejora propuesta: si un viernes tiene más preguntas que tags en la plantilla (p. ej. 6 con una
   plantilla de 5), avisar en vez de perderlas en silencio.
2. Sin uso: `plantilla_docx.py`, `PlanTrimestre`, `plan_default`, `build_reps_desde_plan`, `borrar_primera_pagina`,
   `obtener_max_tag_pregunta` → no se portan.
3. "Cargar datos de prueba" de la pestaña 2 rellena campos **legado** → en la web, solo en modo desarrollo (`?dev`).
4. El aviso de éxito del paso 2 remite a "pestaña 3 - Rellenar preguntas" (ahora es la 4) → corregido en la web.
5. "Nuevo proyecto" no limpia rutas de plantillas ni la fecha igual que "Abrir" → unificado en la web.
6. i18n incompleta en escritorio → completa en la web.
7. La portada incluye un índice (TOC) que se actualiza en Word y párrafos `<ref_*>` de respaldo de estilos.
8. **Derechos**: el repo actual versiona `SB_Instructori_1_2027_BT.pdf`. El repo nuevo será público (Pages
   gratis): **no** debe contener la guía, los PDF filtrados, los `.json` de proyectos ni los `.docx` generados.

---

## 2. Arquitectura

### 2.1 Vista general (todo estático, nada sale del navegador salvo las consultas bíblicas)

```
┌──────────────────── Brave (GitHub Pages) ────────────────────┐
│ UI: Vue 3 + TypeScript + Pinia + vue-i18n                    │
│   stores/proyecto ── autosave ──► IndexedDB                  │
│   io/archivos: abrir/guardar .json, descargar docx/pdf       │
│   biblia/cliente: fetch → parser → caché (memoria + IDB) ────┼──► biblia.resursecrestine.ro
│                                                              │    (CORS *, solo al buscar)
│   docx/ (JSZip + xmldom): paso 2, paso 4, unión              │
│   pdf.worker (carga diferida): mupdf.js WASM                 │
│     filtrar · detectar citas · anexo + enlaces + resaltados  │
│ public/plantillas/*.docx · public/fuentes/LiberationSans*    │
└──────────────────────────────────────────────────────────────┘
```

### 2.2 Motor Word (`src/docx/`)

Reproduce la semántica de python-docx que usa el código actual, no toda la librería:

| Fichero | Contenido |
|---|---|
| `xml.ts` | Espacios de nombres, `@xmldom/xmldom` (parsear, serializar, recorrer, copiar entre documentos) |
| `paquete.ts` | Paquete OPC con JSZip: partes con caché, relaciones (`rId` libre como python-docx), `[Content_Types].xml`, siguiente nombre de parte |
| `documento.ts` | Abrir un .docx (`noEsWord`), secciones, cabecera/pie por defecto de cada sección (get-or-add de python-docx, misma plantilla XML) |
| `errores.ts` | `ErrorDocx` y `AvisoDocx` con código + parámetros (textos en `i18n` → `docx.errores` / `docx.avisos`); caracteres que lxml rechaza |
| `parrafos.ts` | `w:p` hijos directos (como `doc.paragraphs`) y celdas de tabla con la rejilla de python-docx (`gridSpan`/`vMerge` repetidos); `runs(p)` = `w:r` hijos directos; `textoRun` (`w:tab`→`	`, `w:br`/`w:cr`→`
`); `ponerTextoRun` (conserva `w:rPr`, `	`→`w:tab`, `
`→`w:br`, `xml:space="preserve"` con el `strip()` de Python) |
| `tags.ts` | `sustituirTagsParrafo` con los **dos intentos** (dentro de un run; si está partido, unir el texto en el primer run), `sustituirTagsDocumento` (cuerpo, tablas, cabeceras y pies de cada sección), `limpiarTags`, `tagsRestantes` |
| `expandir.ts` | `RE_STYLE_REF`, `tipoDeTag`, `construirMapaEstilos` (primera aparición), `limpiarReferenciasEstilo`, `expandirContenido`: clonar párrafo de referencia, formato del primer run, versículos con número en superíndice y `w:br`, TAB = `w:br` + `w:tab`, `break_after` = párrafo vacío, borrar el marcador |
| `componer.ts` | Puerto de `Composer.append` de docxcompose 1.4.0 (§1.4) con sus mismas rarezas: estilos por nombre (con `basedOn`/`next`/`link`), numeraciones y reinicio de listas, imágenes (sin duplicar), diagramas, VML, notas al pie, hipervínculos, marcadores y `docPr` renumerados, secciones, cabeceras/pies |
| `generarWord.ts` | Paso 2 completo (portada, fechas, renombrados, unión, nombre de salida, avisos) |
| `generarFinal.ts` | Paso 4 completo (numeración de preguntas, mapa de estilos, expansión, preguntas diarias, limpieza, avisos) |

Se ejecuta en el hilo principal con cesión entre lecciones (`await` + barra de progreso): son 13 documentos
pequeños. Si resultara lento, el mismo código corre en un worker sin cambios gracias a `@xmldom/xmldom`
(`DOMParser` nativo no existe dentro de los workers).

### 2.3 Motor PDF (`src/pdf/`, en un Web Worker cargado solo al abrir las pestañas 1 o 6)

**Recomendado: mupdf.js** (paquete npm oficial `mupdf`, de Artifex, mismo motor que PyMuPDF):

- `Page.search()` / `StructuredText.search()` devuelven cuadriláteros por coincidencia, igual que `page.search_for`
  → la localización de citas del anexo se porta casi línea a línea.
- `createAnnotation("Highlight")` + `setQuadPoints` + autor/contenido/opacidad → resaltado con el versículo como
  comentario; `createLink(rect, uri)` + `formatLinkURI` → enlaces internos cita ↔ anexo.
- Filtrar (pestaña 1): texto por página + borrar páginas que no casan.
- **Licencia AGPL-3.0**: obliga a publicar el código fuente de la web. El repo de Pages ya es público, así que
  basta con licenciar el repo nuevo como AGPL-3.0. Tamaño del WASM: ~10 MB, se carga solo en las pestañas PDF y
  queda en caché.

Alternativa: **pdf.js + pdf-lib** (Apache/MIT, más ligero). Inconveniente: pdf.js da posiciones por fragmento de
texto, no por carácter; habría que aproximar el rectángulo de cada cita y escribir más código propio. Más riesgo de
que el resaltado y los enlaces no caigan exactamente sobre la cita.

### 2.4 Biblia (`src/biblia/`)

- URL directa `https://biblia.resursecrestine.ro/{slug}/{cap}` (verificado: 200, `Access-Control-Allow-Origin: *`,
  versículos en `<li class="verset" id="verset_{slug}_{cap}_{n}">`; Geneza 1 → 31, Ioan 3 → 36).
- `parser.ts`: puerto de `_scrape_pagina_capitulo` (quitar número inicial, `*`, espacios/nbsp, espacio antes de
  puntuación, eliminar la copia duplicada del capítulo con el patrón de las 5 primeras palabras).
- `referencia.ts`: `normalizar` (NFKD sin diacríticos), alias, `parsearReferenciaBiblica`, `parsearRango` (`1-10,14`).
- `cliente.ts`: memoria → IndexedDB → red; solo se guarda lo consultado (D7); cola con concurrencia limitada (3–4)
  y reintentos para la pestaña 6; botón "Vaciar caché bíblica" en Ajustes.

---

## 3. Equivalencias de cálculo que hay que portar exactamente

| Función Python | Detalle a respetar |
|---|---|
| `ajustar_a_sabado` | Retroceder `(weekday − 5) % 7` días |
| `calcular_fechas_semana` / fecha rumana | `"{dd} {mes}"` con `MESES_RUMANO`; trabajar con fechas sin hora (UTC) para evitar desfases de zona horaria |
| `DiaConfig.tags()` / `_default_tags` / `migrar_dia_configs` | Incluido el caso viernes (`tiene_titulo=True`, `tituloViernes` insertado en `tag_order`) |
| `a_formato_oracion` | Listas `_FRASES_PROPIAS`, `_PALABRAS_PROPIAS`, libros ambiguos excluidos (mica, tit, rut, iov, amos) |
| `normalizar_diacriticos` | ş→ș, ţ→ț |
| `RE_REFERENCIA`, `RE_CAPITULO`, `detectar_en_texto`, `resolver` | Ver §7: `\b` de JS no reconoce letras con diacríticos |
| `anexo_pdf` | Márgenes 55/60/55, tamaños 16/10.5/9.5/8, interlineado 1.32, colores, resaltado reducido 3.1 pt, opacidad 0.30, barra 4.5 pt, subrayado a `y1 − 0.16h` de 0.5 pt, "← pag. N", orden canónico y luego por página |

---

## 4. Proyecto, ficheros y Brave

**Brave desactiva por defecto la File System Access API** (`showOpenFilePicker`, `showSaveFilePicker`,
`showDirectoryPicker`); solo se activa con una opción en `brave://flags`. Por eso la vía **principal** es la
clásica, que funciona en cualquier navegador, y la API se usa solo si está disponible:

| Acción escritorio | Web (vía principal) | Si la API está activada |
|---|---|---|
| Abrir proyecto | `<input type=file accept=.json>` + aviso "se reemplazarán los datos actuales" | `showOpenFilePicker` (recuerda el fichero) |
| Guardar proyecto | Descarga `2027T1.json` (Brave pregunta dónde o usa Descargas, según su ajuste) | "Guardar" sobrescribe el mismo fichero; "Guardar como" |
| Versiones `_N.json` | "Guardar versión" propone el siguiente sufijo leyendo el nombre del último abierto/guardado | Igual |
| Generar docx/PDF | Descarga del `Blob` con el nombre de siempre (`2027T1.docx`, `*_Final.docx`, `*_Filtrado.pdf`, `*_con_textos.pdf`) | Carpeta de trabajo con `showDirectoryPicker` y numeración `_N` como hoy |
| Plantillas | `public/plantillas/` por defecto + "Usar otra" (subir .docx, se recuerda en IndexedDB) | Igual |
| Paso 2 → paso 4 | El docx generado queda en memoria; la pestaña 4 ofrece "usar el recién generado" o subir uno editado | Igual |
| `config.ini` | `localStorage` (idioma, tema, nombre de salida, opciones) | Igual |
| — (nuevo) | Autoguardado en IndexedDB + aviso al cerrar con cambios sin guardar + "Recuperar sesión" | Igual |

**Compatibilidad del `.json`** (D6): se lee y escribe el esquema v2 con las mismas claves, `indent` 4 y
caracteres sin escapar. Las claves `plantilla_*` y `directorio_salida` se conservan intactas (la web no las usa
como rutas). Los campos legado se conservan. La web escribe también CRLF, así que el fichero sale **byte a byte
igual** que si lo guardara la versión de escritorio. Test: los 10 `.json` reales (`2027T1.json` … `2027T1_9.json`)
abiertos y guardados = re-guardado de Python, sin una sola diferencia.

---

## 5. Plan por fases

Tamaño: S (≤1 día) · M (2–4 días) · L (≥1 semana). Nada de lo siguiente escribe en `D:\Proyectos\lectiuneAudioGhid`.

### Fase 0 — Esqueleto y pruebas de viabilidad (S–M) · bloqueante
- [x] Repo nuevo: Vite 8 + Vue 3.5 + TS 6 + Pinia + vue-i18n + Vitest; `base: '/lectiune-web/'`; AGPL-3.0-or-later.
- [x] GitHub Actions (`.github/workflows/deploy.yml`): `npm ci` → `npm test` → `npm run build` → Pages.
- [x] Publicado en Pages: https://elcybercurioso.github.io/lectiune-web/
- [ ] Repetir `?diag` en Brave con Shields activos (lo comprueba el usuario en su navegador).
- [x] Descarga bíblica desde el navegador (build de producción, Chromium): HTTP 200, 36 versículos de Ioan 3, ~0,8 s.
- [x] mupdf.js 1.28.6 (Node, PDF real de la guía):
  - Filtrado: 168 → 91 páginas, **las mismas 91 que Python** y con texto idéntico (~1,2 s).
  - `search("Daniel 2:28")` → quad exacto; resaltado con autor/comentario; enlace ida → anexo y vuelta → cita.
  - Página de anexo con `addFont` (CID, Identity-H): ș ț ă î â Ș Ț Ă Î Â se pintan y se extraen bien.
    Detalle menor: con Arial los espacios se extraen como U+00A0 (mismo glifo); revisar con Liberation Sans.
- [x] mupdf.js en Web Worker en el navegador: WASM cargado en ~0,4 s (10,4 MB; 4,8 MB gzip).
- [x] JSZip + xmldom: `<preguntaDiaria1>`/`<preguntaDiaria2>` (partidos entre runs en la plantilla real) sustituidos;
      python-docx lo lee y **Word lo abre sin reparar** (exportado a PDF por COM, 7 páginas).
- [x] Liberation Sans no hace falta (ver Fase 7).
- **Salida**: librerías confirmadas; no hace falta la alternativa de §2.3.

Convención adoptada: imports con extensión `.ts` y solo sintaxis TypeScript «borrable» (`erasableSyntaxOnly`), para
que Node 22 ejecute directamente los módulos de `src/` desde los scripts de `herramientas/`.

### Fase 1 — Referencias de paridad (S) · hecha
Para comprobar que la web produce lo mismo que Python sin tocar el proyecto original:
- [x] `herramientas/referencia/generar_referencia.py [sinteticos|proyecto|word|pdf]` **importa** `lectiune` desde la
      carpeta original en solo lectura (`python -B`; caché bíblica copiada a una carpeta temporal; diálogos de Tk
      sustituidos) y comprueba al terminar, con una instantánea, que el original sigue intacto (sale con código 2 si no).
      Genera: paso 2 y paso 4 (con y sin estilos) de `2027T1_9.json`, filtro del PDF (91 páginas), texto por página,
      citas detectadas y el anexo en sus tres variantes (con textos, solo párrafos, sin comentarios).
- [x] Tablas de casos: `DiaConfig.tags()`/`from_dict` de todas las configuraciones (sintéticas y del proyecto real),
      migración, fechas, `a_formato_oracion` de todos los títulos, `normalizar_diacriticos`, `detectar_en_texto`.
- [x] Salidas reales en `referencia/` (en `.gitignore`: contienen texto de la guía). En el repo solo fixtures
      sintéticos (`tests/fixtures/referencia/`, con `-text` en `.gitattributes` para conservar el CRLF).

### Fase 2 — Modelo y proyecto (M) · hecha
- [x] `modelo/tipos.ts` (esquema v2), `estructura.ts`, `fechas.ts`, `constantes.ts`, `texto.ts`, `migracion.ts`,
      `proyecto.ts` (abrir/serializar con la misma conversión de tipos que Tk) y `python.ts` (`int()`, booleanos Tcl…).
- [x] `stores/proyecto.ts`: nuevo, abrir, guardar, guardar como, versión `_N`, marca de cambios, autoguardado en
      IndexedDB (`idb-keyval`, 0,8 s tras el último cambio) con recuperación al abrir la página, `beforeunload`.
- [x] `io/archivos.ts` con la vía principal y la mejora progresiva de §4.
- [x] Barra de archivo (Ctrl+S / Ctrl+Shift+S) y datos generales + lista de lecciones en la pestaña 2.
- [x] Tests (750): ida y vuelta del `.json` byte a byte, migración v1→v2, tags, fechas, formato oración.
      En el navegador: abrir → guardar → mismo contenido byte a byte que el re-guardado de Python.

### Fase 3 — Motor Word (L) · hecha
- [x] Módulos de §2.2.
- [x] Tests con plantillas reales: forma canónica (`tests/docx/normalizar.ts`) de documento, estilos, numeración,
      ajustes, cabeceras, pies, notas, relaciones y tipos de contenido **idéntica** a la de Python en paso 2, paso 4
      sin estilos, paso 4 con `plantillaEstilos` y pasos 2 + 4 hechos en la web; con el proyecto sintético (en el
      repo) y con `2027T1_9.json` (local), incluidas las preguntas diarias del viernes.
- [x] Unión de documentos contra docxcompose con un caso sintético que usa lo que las plantillas no tocan
      (`herramientas/referencia/generar_componer.py` → `tests/fixtures/componer/`): listas que se reinician,
      estilos con otro id, estilos y estilos enlazados que faltan, imágenes repetidas, hipervínculos, marcadores,
      tablas, varias secciones y cabecera.
- [x] Avisos `tagsSinSustituir` (sin contar los marcadores que rellena el paso 4), `preguntaViernesSinTag`
      (más preguntas que tags en la plantilla, con las lecciones afectadas) y `contenidoSinMarcador`;
      errores con código, textos en español y rumano (un test comprueba que no falta ninguno).
- [x] Tests de unidad (python-docx: `preserve`, tabuladores, caracteres no válidos, celdas combinadas, cabecera
      y pie creados; expansión; numeración de preguntas; bloque bíblico). 777 tests en total.
- [x] Word abre sin reparar todo lo generado en la web (paso 2, paso 4, unión) y da el mismo número de páginas
      que las salidas de Python (real: 94 y 168; sintético: 24 y 23; unión: 4).

### Fase 4 — Pestaña 2 + editor de lección (M) · hecha
- [x] Datos generales y lista de lecciones ("Editar Lección N (dd mes – dd mes)").
- [x] `SelectorBiblico.vue` reutilizable (libro → capítulos, "máx N", rango, Recuperar, Referencia + Buscar,
      texto editable) + `biblia/{referencia,parser,cliente}.ts` (§2.4). El nombre del libro sale de
      `modelo/constantes.ts`, así que no hace falta `libros.ts`.
- [x] `EditorLeccion.vue` (anterior / siguiente, títulos por día con fecha, versículo del sábado,
      "Títulos a formato oración").
- [x] Plantillas: por defecto las de `public/plantillas/`, casillas "usar", "Usar otra" (recordada en IndexedDB).
- [x] Generar → progreso con tiempo restante → descarga + queda en memoria para la pestaña 4, con avisos y errores.
- [x] "Cargar datos de prueba" (`?dev`) y "Vaciar caché bíblica": hechos en la Fase 8.

### Fase 5 — Pestaña 3: diseñador de estructura (M) · hecha
- [x] Navegación por lección, pestañas por día, secciones fijas (viernes: nº preguntas diarias 0–20, por defecto 5),
      bloques (añadir/↑/↓/×, nº de textos con mínimos; viernes solo "+ Texto/Párrafo"), vista previa de tags,
      "Aplicar a TODAS", "Restablecer"; vista previa de la lección 1.
- [x] Cambios al momento (sin "Aplicar y cerrar"): solo se reescribe el día que se edita, así que mirar no borra
      el `tag_order` de proyectos antiguos. "Aplicar a TODAS" y "Restablecer" piden confirmación.
- [x] Viernes sin bloques: no genera los 2 párrafos y la conclusión ocultos que dejaba el escritorio.

### Fase 6 — Pestaña 4: contenido (M–L) · hecha
- [x] Lista de lecciones + editor por día siguiendo los bloques (numeración corrida de preguntas), las preguntas
      diarias del viernes y los grupos bíblicos plegables (renderizado diferido, como hoy).
- [x] Docx de entrada (recién generado o subido) y plantilla de estilos (ninguna por defecto, como en
      `config.ini`; "Descargar plantilla de estilos" = copia de `public/plantillas/`).
- [x] "Generar Documento Final"; "Cargar datos de prueba" solo con `?dev`.
- [x] Además: un texto suelto con cita guardada se edita como bíblico (el generador ya lo trataba así) y cada
      hueco bíblico se puede vaciar.

### Fase 7 — Pestañas PDF (M–L) · hecha
- [x] 1 – Filtrar PDF (comparar la lista de páginas conservadas con Fase 1: la extracción de texto de mupdf puede
      diferir de la de pypdf).
- [x] 6 – PDF bíblico: detección → descarga de capítulos con progreso → anexo, enlaces, resaltados, subrayado,
      "solo citas en párrafos" → descarga + informe en pantalla. Comparar con el anexo de Fase 1.
- [x] Paridad (local) con `2027T1_9_Final.pdf`: mismas citas detectadas, mismas páginas filtradas y, en el anexo,
      mismos totales, mismas líneas resaltadas y mismas páginas de anexo (239 / 189 en "solo párrafos").
      Diferencia: PyMuPDF partía una cita justificada en 2–3 trozos, cada uno con su marca; mupdf.js da uno por
      línea, así que hay menos enlaces (893 frente a 937; 486 frente a 517).
- [x] La fuente integrada en mupdf (Nimbus Sans) tiene las letras rumanas: no hace falta descargar Liberation Sans.

### Fase 8 — Pulido y entrega (M)
- [x] Cadenas de la interfaz en es/ro, cambio de idioma sin recargar, recordado en `localStorage`; tema
      claro/oscuro (respetando `prefers-color-scheme` la primera vez). Quedan en español algunos detalles técnicos
      de error (p. ej. el motivo por el que un `.json` no se puede abrir).
- [x] Rueda del ratón que no cambia `<select>` ni campos numéricos enfocados.
- [ ] Prueba completa: trimestre 2027T1 de principio a fin en Brave y comparación con la versión de escritorio.
- [x] README: uso, cómo actualizar plantillas (sustituir el fichero en `public/plantillas/` y hacer push),
      despliegue, y la opción de `brave://flags` para "Guardar" sobre el mismo fichero.
- [x] "Cargar datos de prueba" de la pestaña 2 (`?dev`) y "Vaciar caché bíblica" (pestaña 6); las opciones del
      PDF se recuerdan.
- [ ] (Opcional) PWA para uso sin conexión, salvo las búsquedas bíblicas nuevas.

---

## 6. Estructura del repo nuevo

```
<repo>/
├─ .github/workflows/deploy.yml
├─ index.html · package.json · vite.config.ts · tsconfig.json · LICENSE · README.md
├─ public/
│  ├─ plantillas/plantillaLectiune.docx · plantillaStudiu.docx · plantillaEstilos.docx   (copias)
│  └─ fuentes/LiberationSans-Regular.ttf · LiberationSans-Bold.ttf                      (SIL OFL)
├─ src/
│  ├─ main.ts · App.vue
│  ├─ i18n/{index,es,ro}.ts
│  ├─ modelo/{tipos,estructura,migracion,fechas,constantes,texto}.ts
│  ├─ stores/{proyecto,ajustes}.ts
│  ├─ io/{archivos,persistencia}.ts
│  ├─ docx/{xml,paquete,documento,errores,parrafos,tags,expandir,componer,generarWord,generarFinal}.ts
│  ├─ biblia/{libros,referencia,parser,cliente}.ts
│  ├─ pdf/{pdf.worker,filtrar,referencias,anexo}.ts
│  ├─ pestanas/{FiltrarPdf,GeneradorWord,DisenoEstructura,Contenido,PdfBiblico}.vue
│  └─ componentes/{BarraArchivo,EditorLeccion,DisenadorDia,SelectorBiblico,GrupoBiblico,DialogoProgreso}.vue
├─ tests/                      (Vitest; fixtures sintéticos)
├─ herramientas/referencia/    (scripts Python de un solo uso; leen el proyecto original sin modificarlo)
└─ referencia/                 (salidas de paridad locales, en .gitignore)
```

Dependencias: `vue`, `pinia`, `vue-i18n`, `jszip`, `@xmldom/xmldom`, `idb-keyval`, `mupdf` (o `pdfjs-dist` +
`pdf-lib` + `@pdf-lib/fontkit`); desarrollo: `vite`, `typescript`, `vue-tsc`, `vitest`.

---

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| `\b` en JS solo reconoce letras ASCII: `\bși\b` o un libro que empiece por Ț fallarían | Usar `(?<![\p{L}\p{N}_])` / `(?![\p{L}\p{N}_])` con la bandera `u`; tests con los casos de Fase 1 |
| Escritura de texto rumano en el anexo con mupdf.js | Validación en Fase 0; alternativa pdf-lib + fontkit para esas páginas |
| Diferencias de extracción de texto (mupdf vs pypdf) en el filtrado | Comparar páginas conservadas con Fase 1 |
| Unión de documentos distinta a docxcompose | Puerto de `Composer.append` + comparación de todas las partes con Python (plantillas reales y caso sintético) |
| La web bíblica cambia el HTML o quita CORS | Parser aislado y probado con HTML guardado; caché de lo ya consultado; mensaje claro de error |
| Brave sin File System Access | Vía principal por subida/descarga (§4) |
| Pérdida de trabajo al cerrar la pestaña | Autosave IndexedDB + aviso al cerrar + "Recuperar sesión" |
| Material con derechos en repo público | Solo código, plantillas y fixtures sintéticos; `.gitignore` para `referencia/`, `*.pdf`, `*.json` de proyectos |
| Zona horaria al calcular fechas | Fechas sin hora en UTC; tests con 2026-12-26 |

## 8. Fuera de alcance (por ahora)

Pestaña 5 (PDF → Markdown), conversión docx → PDF, `generador_plantillas.py`, `filtrar_pdf.py`, `test_ocr.py`,
código muerto de §1.7.2. Nada de eso se borra del proyecto original.

## 9. Decisiones de la segunda ronda (confirmadas 2026-12-02)

| # | Decisión |
|---|---|
| D11 | Motor PDF: **mupdf.js**; el repo nuevo se licencia **AGPL-3.0** |
| D12 | Repo **`lectiune-web`** en la carpeta hermana `D:\Proyectos\lectiune-web` → `https://<usuario>.github.io/lectiune-web/` (`base: '/lectiune-web/'`) |
