# ---------------------------------------------------------------------------
# Anexo de textos bíblicos en el PDF final
#
# Detecta las referencias del cuerpo del documento, añade al final un anexo
# con el texto de cada una y las enlaza en ambos sentidos con anotaciones
# /Link (acción GoTo), que es el único mecanismo de PDF con soporte
# universal: funciona en cualquier lector, también en móvil.
# ---------------------------------------------------------------------------
from __future__ import annotations

import os
import re

from .constantes import LIBROS_BIBLIA, normalizar_diacriticos
from .referencias import Aparicion, detectar_en_texto, resolver

# Arial cubre los diacríticos rumanos (ș ț ă î â); las fuentes base-14 del
# PDF (Helvetica y compañía) los destrozan.
_FUENTE_REGULAR = "C:/Windows/Fonts/arial.ttf"
_FUENTE_NEGRITA = "C:/Windows/Fonts/arialbd.ttf"

_ORDEN_LIBROS = {slug: i for i, (_, slug) in enumerate(LIBROS_BIBLIA)}

# Medidas del anexo (en puntos)
_MARGEN_X    = 55
_MARGEN_SUP  = 60
_MARGEN_INF  = 55
_TAM_TITULO  = 16
_TAM_ENTRADA = 10.5
_TAM_CUERPO  = 9.5
_TAM_ORIGEN  = 8
_INTERLINEA  = 1.32

_COLOR_ENLACE = (0.12, 0.35, 0.70)
_COLOR_GRIS   = (0.42, 0.42, 0.42)
_COLOR_RESALTE = (0.72, 0.83, 1.00)
_COLOR_ICONO  = (1, 1, 1)

# Marca que salta al anexo, en puntos. Va pegada a la cita, y el hueco que el
# texto deja ahí es de 3 pt de mediana (nunca menos de 2), así que es una barra
# estrecha; la zona pulsable sí es mayor que el dibujo.
_ANCHO_BARRA        = 4.5
_ANCHO_MINIMO_BARRA = 1.8
_ANCHO_PULSABLE     = 5.0
_SEPARACION_ICONO   = 0.2
# PyMuPDF dibuja el resaltado 3,1 pt más ancho por lado que el rectángulo
# que se le pasa; se compensa al crearlo.
_MARGEN_ANOTACION = 3.1
_COLOR_NEGRO  = (0, 0, 0)

_TITULO_ANEXO = "Texte biblice"
_ETIQUETA_VOLVER = "\u2190 pag."   # ← pag. 12, 45


class ErrorAnexo(RuntimeError):
    """Fallo al construir el anexo de textos bíblicos."""


def _cargar_fuentes():
    import pymupdf
    if not os.path.exists(_FUENTE_REGULAR):
        raise ErrorAnexo(
            f"No se encontró la fuente {_FUENTE_REGULAR}.\n"
            "Es necesaria para escribir los diacríticos rumanos."
        )
    negrita = _FUENTE_NEGRITA if os.path.exists(_FUENTE_NEGRITA) else _FUENTE_REGULAR
    return (pymupdf.Font(fontfile=_FUENTE_REGULAR),
            pymupdf.Font(fontfile=negrita),
            negrita)


def _envolver(texto: str, fuente, tam: float, ancho: float) -> list[str]:
    """Parte *texto* en líneas que quepan en *ancho* puntos."""
    lineas: list[str] = []
    for parrafo in (texto or "").split('\n'):
        palabras = parrafo.split()
        if not palabras:
            lineas.append("")
            continue
        actual = palabras[0]
        for palabra in palabras[1:]:
            prueba = f"{actual} {palabra}"
            if fuente.text_length(prueba, tam) <= ancho:
                actual = prueba
            else:
                lineas.append(actual)
                actual = palabra
        lineas.append(actual)
    return lineas


class _Lienzo:
    """Va escribiendo líneas y abre página nueva cuando se acaba el hueco."""

    def __init__(self, doc, ancho: float, alto: float, fuentes: tuple):
        self.doc = doc
        self.ancho = ancho
        self.alto = alto
        self.f_reg, self.f_neg, self.nombre_negrita = fuentes
        self.page = None
        self.y = 0.0

    @property
    def ancho_util(self) -> float:
        return self.ancho - 2 * _MARGEN_X

    def nueva_pagina(self) -> None:
        self.page = self.doc.new_page(width=self.ancho, height=self.alto)
        self.page.insert_font(fontname="F0", fontfile=_FUENTE_REGULAR)
        self.page.insert_font(fontname="F1", fontfile=self.nombre_negrita)
        self.y = _MARGEN_SUP

    def asegurar(self, alto_necesario: float) -> None:
        if self.page is None or self.y + alto_necesario > self.alto - _MARGEN_INF:
            self.nueva_pagina()

    def escribir(self, lineas: list[str], tam: float, negrita: bool = False,
                 color=_COLOR_NEGRO, x: float | None = None) -> None:
        salto = tam * _INTERLINEA
        for linea in lineas:
            self.asegurar(salto)
            self.page.insert_text(
                (x if x is not None else _MARGEN_X, self.y + tam),
                linea, fontname="F1" if negrita else "F0",
                fontsize=tam, color=color,
            )
            self.y += salto


def _clave_orden(ref) -> tuple:
    primer_versiculo = int(ref.rango.split('-')[0].split(',')[0] or 0)
    return (_ORDEN_LIBROS.get(ref.slug, 999), ref.capitulo, primer_versiculo)


# Letras que debe tener el párrafo, aparte de la propia cita, para
# considerarlo texto corrido. Los versículos ya volcados por la aplicación
# llevan la referencia en un párrafo suelto, sin nada más.
_MIN_LETRAS_PARRAFO = 20

# Palabras del versículo que se buscan en la página para saber si el texto ya
# está volcado, y mínimo de caracteres para que la comparación sea fiable.
# Se usan pocas palabras porque la justificación del documento parte palabras
# con guion ("do-meniile") y una sonda larga fallaría por eso.
_PALABRAS_SONDA = 6
_MIN_SONDA = 18

_RE_SOLO_LETRAS = re.compile(r'[^a-zăâîșț ]+')


def _normalizar_busqueda(texto: str) -> str:
    """Deja solo letras minúsculas y espacios, para comparar textos."""
    limpio = normalizar_diacriticos(texto or "").lower().replace('\xad', '')
    limpio = _RE_SOLO_LETRAS.sub(' ', limpio)
    return re.sub(r'\s+', ' ', limpio).strip()


def _sondas_versiculo(texto: str) -> list[str]:
    """Sondas del primer y del último versículo del pasaje.

    Se exigen las dos: si la página solo trae el primer versículo, el pasaje
    no está volcado entero (un "Romani 7:15-24" citado en la prosa suele
    reproducir únicamente el versículo 15) y el enlace sigue haciendo falta.
    """
    lineas = [l for l in (texto or "").split('\n') if l.strip()]
    if not lineas:
        return []
    extremos = [lineas[0]] if len(lineas) == 1 else [lineas[0], lineas[-1]]
    sondas = []
    for linea in extremos:
        limpia = re.sub(r'^\s*\d+\s*', '', linea)
        sondas.append(" ".join(
            _normalizar_busqueda(limpia).split()[:_PALABRAS_SONDA]))
    return sondas


def _parrafos_de_pagina(page) -> list:
    """Devuelve [(rect, texto)] de cada bloque de texto de la página."""
    import pymupdf
    salida = []
    for bloque in page.get_text("dict").get("blocks", []):
        lineas = bloque.get("lines")
        if not lineas:
            continue
        texto = " ".join(
            "".join(s["text"] for s in linea.get("spans", []))
            for linea in lineas
        )
        salida.append((pymupdf.Rect(bloque["bbox"]), texto))
    return salida


def _en_parrafo(rect, parrafos: list, cita: str) -> bool:
    """True si *rect* cae en un párrafo con texto propio además de la cita.

    Sirve para descartar las referencias que la aplicación ya volcó como
    bloque de versículo (la referencia va sola en su párrafo) y quedarse solo
    con las que aparecen dentro de la prosa.
    """
    for zona, texto in parrafos:
        if not _dentro(rect, zona, umbral=0.5):
            continue
        # En minúsculas: el documento escribe "Faptele apostolilor" donde la
        # lista canónica dice "Faptele Apostolilor", y si no se resta bien el
        # nombre del libro parecería que el párrafo tiene texto propio.
        resto = " ".join(texto.split()).lower()
        for trozo in cita.lower().split():
            resto = resto.replace(trozo, " ", 1)
        letras = sum(1 for c in resto if c.isalpha())
        return letras >= _MIN_LETRAS_PARRAFO
    return False


def _dentro(rect, zona, umbral: float = 0.7) -> bool:
    """True si *rect* queda mayoritariamente dentro de *zona*."""
    area = abs(rect.get_area())
    if area <= 0:
        return False
    comun = rect & zona
    return not comun.is_empty and abs(comun.get_area()) / area >= umbral


def _borde_de_cita(rect, palabras: list, aparta: float = 0.0):
    """Devuelve (x tras la cita, x de lo siguiente en la línea).

    La puntuación pegada a la cita — el ")." de "(Geneza 3:9-19)." — forma una
    sola palabra que empieza antes de que la cita termine, así que hay que
    saltarla o el icono la taparía.
    """
    medio = (rect.y0 + rect.y1) / 2
    en_linea = [w for w in palabras if abs((w[1] + w[3]) / 2 - medio) < 4]

    borde = max([rect.x1 + aparta] +
                [w[2] for w in en_linea if w[0] <= rect.x1 and w[2] > rect.x1 + 0.3])
    siguientes = [w[0] for w in en_linea if w[0] > borde - 0.5]
    return borde, (min(siguientes) if siguientes else None)


def _dibujar_icono(page, rect, palabras: list, obstaculos: list,
                   aparta: float = 0.0):
    """Dibuja la marca de "ir al texto" pegada a la cita.

    El hueco que deja el texto tras una cita es de 3 pt de mediana y nunca
    baja de 2, así que la marca es una barra estrecha que siempre cabe ahí
    sin tapar nada. Es un dibujo vectorial, no un carácter: no depende de que
    la fuente tenga el glifo.

    Devuelve (rectángulo dibujado, zona pulsable). La zona es más ancha que
    el dibujo — invadir el blanco de al lado no molesta a la vista y hace la
    marca alcanzable con el dedo — pero nunca pisa otra cita.
    """
    import pymupdf

    borde, siguiente = _borde_de_cita(rect, palabras, aparta)
    tope = siguiente if siguiente is not None else page.rect.width - 1

    ancho = max(_ANCHO_MINIMO_BARRA,
                min(_ANCHO_BARRA, tope - borde - 2 * _SEPARACION_ICONO))
    x = min(borde + _SEPARACION_ICONO, page.rect.width - ancho - 1)

    alto = rect.height * 0.80
    base = rect.y1 - rect.height * 0.14          # a la altura de la línea base
    caja = pymupdf.Rect(x, base - alto, x + ancho, base)
    page.draw_rect(caja, color=None, fill=_COLOR_ENLACE, radius=0.35)

    # Zona pulsable: se ensancha hasta topar con la siguiente cita.
    derecha = x + max(ancho, _ANCHO_PULSABLE)
    for otro in obstaculos:
        if otro.x0 >= caja.x1 and not (otro.y0 > rect.y1 or otro.y1 < rect.y0):
            derecha = min(derecha, otro.x0 - 0.3)
    zona = pymupdf.Rect(caja.x0 - 0.3, rect.y0 - 1,
                        max(derecha, caja.x1 + 0.3), rect.y1 + 1)
    return caja, zona


def _ya_ocupado(rect, ocupados: list, umbral: float = 0.5) -> bool:
    """True si *rect* pisa más de *umbral* de su área un rectángulo ya enlazado."""
    area = abs(rect.get_area())
    if area <= 0:
        return True
    for otro in ocupados:
        comun = rect & otro
        if not comun.is_empty and abs(comun.get_area()) / area > umbral:
            return True
    return False


def crear_anexo_biblico(ruta_pdf: str, ruta_salida: str | None = None,
                        progreso=None, subrayar: bool = True,
                        comentarios: bool = True,
                        solo_parrafos: bool = False) -> dict:
    """Añade a *ruta_pdf* un anexo de textos bíblicos con enlaces de ida y vuelta.

    Con ``comentarios`` cada referencia lleva además el versículo como
    comentario de una anotación de resaltado: los lectores que muestran
    comentarios (Acrobat, Foxit, Xodo, Okular, Preview…) lo enseñan al pulsar
    sobre la cita, sin salir de la página. Donde no se muestran, el enlace al
    anexo sigue funcionando igual.

    Por defecto se enlazan **todas** las referencias detectadas, incluidas las
    que encabezan un versículo ya volcado en el documento. Activando
    ``solo_parrafos`` se omiten esas últimas y quedan solo las citas cuyo texto
    no está ya impreso en la misma página.

    ``progreso`` es un callable ``(fase, hechas, total)`` opcional.
    Devuelve un informe con los totales y las referencias no resueltas.
    """
    try:
        import pymupdf
    except ImportError as exc:
        raise ErrorAnexo(
            "pymupdf no está instalado.\nEjecute:  pip install pymupdf"
        ) from exc

    if not os.path.exists(ruta_pdf):
        raise ErrorAnexo(f"No existe el archivo:\n{ruta_pdf}")

    if not ruta_salida:
        base, ext = os.path.splitext(ruta_pdf)
        ruta_salida = f"{base}_con_textos{ext}"

    def _avisar(fase, hechas, total):
        if progreso:
            progreso(fase, hechas, total)

    doc = pymupdf.open(ruta_pdf)
    try:
        paginas_cuerpo = doc.page_count

        # ── 1. Detectar ───────────────────────────────────────────────────
        apariciones: list[Aparicion] = []
        for n in range(paginas_cuerpo):
            _avisar("Buscando referencias", n + 1, paginas_cuerpo)
            apariciones += detectar_en_texto(doc[n].get_text(), n)

        if not apariciones:
            raise ErrorAnexo("No se encontró ninguna referencia bíblica.")

        # ── 2. Resolver el texto de cada referencia única ─────────────────
        textos = resolver(
            (a.referencia for a in apariciones),
            progreso=lambda h, t, _e: _avisar("Recuperando versículos", h, t),
        )

        # ── 3. Localizar cada referencia sobre su página ──────────────────
        # Se agrupa por (página, referencia). Una misma cita en dos páginas
        # distintas genera dos entradas de anexo, cada una con su enlace de
        # vuelta: así el lector regresa siempre al punto del que salió.
        grupos: dict[tuple[int, str], dict] = {}
        fuera_de_parrafo = 0
        omitidas: set[tuple[int, str]] = set()
        for n in range(paginas_cuerpo):
            _avisar("Localizando referencias", n + 1, paginas_cuerpo)
            page = doc[n]
            ocupados: list = []
            parrafos = _parrafos_de_pagina(page) if solo_parrafos else []
            pagina_norm = _normalizar_busqueda(page.get_text()) if solo_parrafos else ""
            ya_volcado: dict[str, bool] = {}
            # Primero las referencias más largas, para que "Geneza 3:9,10"
            # reclame su hueco antes de que lo intente "Geneza 3:9".
            de_la_pagina = sorted((x for x in apariciones if x.pagina == n),
                                  key=lambda x: len(x.texto_original), reverse=True)
            for a in de_la_pagina:
                clave = a.referencia.clave
                if clave not in textos:
                    continue

                # Si el versículo ya está impreso en esta página (la aplicación
                # lo volcó al generar el documento), no hace falta enlazar
                # ninguna de sus citas: el texto está a la vista.
                if solo_parrafos:
                    if clave not in ya_volcado:
                        sondas = _sondas_versiculo(textos[clave])
                        ya_volcado[clave] = bool(sondas) and all(
                            len(s) >= _MIN_SONDA and s in pagina_norm
                            for s in sondas)
                    if ya_volcado[clave]:
                        fuera_de_parrafo += 1
                        omitidas.add((n, clave))
                        continue

                aguja = " ".join(a.texto_original.split())

                if a.contexto:
                    # Continuación de una cita compuesta ("17:5" dentro de
                    # "Matei 3:17; 17:5"): solo valen los hallazgos que caen
                    # dentro de la cita completa.
                    zonas = page.search_for(" ".join(a.contexto.split()))
                    candidatos = [r for r in page.search_for(aguja)
                                  if any(_dentro(r, z) for z in zonas)]
                else:
                    candidatos = page.search_for(aguja)

                for rect in candidatos:
                    # "Geneza 3:9" también casa dentro de "Geneza 3:9,10": si
                    # otra referencia más larga ya ocupa ese hueco, se descarta.
                    if _ya_ocupado(rect, ocupados):
                        continue

                    # Solo interesan las citas dentro del texto corrido: las que
                    # encabezan un versículo ya volcado no necesitan enlace.
                    if solo_parrafos and not _en_parrafo(
                            rect, parrafos, a.contexto or a.texto_original):
                        fuera_de_parrafo += 1
                        omitidas.add((n, a.referencia.clave))
                        continue

                    ocupados.append(rect)
                    grupo = grupos.setdefault(
                        (n, a.referencia.clave),
                        {"ref": a.referencia, "rects": []})
                    grupo["rects"].append(rect)

        if not grupos:
            raise ErrorAnexo(
                "No se pudo situar ninguna referencia sobre las páginas.")

        # ── 4. Anexo al final ─────────────────────────────────────────────
        base = doc[0].rect
        fuentes = _cargar_fuentes()
        f_reg, f_neg, _ = fuentes
        lienzo = _Lienzo(doc, base.width, base.height, fuentes)
        lienzo.nueva_pagina()
        lienzo.escribir([_TITULO_ANEXO], _TAM_TITULO, negrita=True)
        lienzo.y += _TAM_TITULO * 0.6

        # Orden canónico de la Biblia y, dentro de cada referencia, por la
        # página desde la que se cita.
        entradas = sorted(
            grupos.items(),
            key=lambda kv: (_clave_orden(kv[1]["ref"]), kv[0][0]),
        )

        destinos: dict[tuple[int, str], tuple[int, float]] = {}
        vueltas: list[tuple[int, object, int, float]] = []

        for i, ((pagina, clave), grupo) in enumerate(entradas, start=1):
            _avisar("Componiendo el anexo", i, len(entradas))
            ref = grupo["ref"]
            # La web de origen mezcla cedilla y coma; se unifica como en el resto
            # de la aplicacion.
            texto_ref = normalizar_diacriticos(textos[clave])
            cuerpo = _envolver(texto_ref, f_reg, _TAM_CUERPO, lienzo.ancho_util)

            # Título y cuerpo no deben separarse: se reserva el bloque inicial.
            alto_bloque = _TAM_ENTRADA * _INTERLINEA + _TAM_CUERPO * _INTERLINEA * 2
            lienzo.asegurar(alto_bloque)

            destinos[(pagina, clave)] = (lienzo.page.number, lienzo.y)

            # Cabecera de la entrada + enlace de vuelta a la cita de origen
            y_cabecera = lienzo.y
            lienzo.escribir([ref.etiqueta], _TAM_ENTRADA, negrita=True,
                            color=_COLOR_ENLACE)

            texto_vuelta = f"{_ETIQUETA_VOLVER} {pagina + 1}"
            ancho_vuelta = f_reg.text_length(texto_vuelta, _TAM_ORIGEN)
            x_vuelta = lienzo.ancho - _MARGEN_X - ancho_vuelta
            lienzo.page.insert_text(
                (x_vuelta, y_cabecera + _TAM_ENTRADA), texto_vuelta,
                fontname="F0", fontsize=_TAM_ORIGEN, color=_COLOR_GRIS,
            )
            # Se vuelve a la altura de la primera cita de esa página.
            y_cita = min(r.y0 for r in grupo["rects"])
            vueltas.append((
                lienzo.page.number,
                pymupdf.Rect(x_vuelta - 3, y_cabecera - 2,
                             x_vuelta + ancho_vuelta + 3,
                             y_cabecera + _TAM_ENTRADA + 4),
                pagina,
                y_cita,
            ))

            lienzo.escribir(cuerpo, _TAM_CUERPO)
            lienzo.y += _TAM_CUERPO * 0.9

        # ── 5. Enlaces del cuerpo hacia su entrada del anexo ──────────────
        enlaces = 0
        palabras_pagina: dict[int, list] = {}
        # Todas las citas de cada página: el icono no debe caer sobre ninguna.
        obstaculos_pagina: dict[int, list] = {}
        for (pag, _c), g in grupos.items():
            obstaculos_pagina.setdefault(pag, []).extend(g["rects"])
        for i, ((pagina, clave), grupo) in enumerate(grupos.items(), start=1):
            _avisar("Enlazando", i, len(grupos))
            pag_destino, y_destino = destinos[(pagina, clave)]
            page = doc[pagina]
            etiqueta = grupo["ref"].etiqueta
            comentario = normalizar_diacriticos(textos[clave]) if comentarios else ""
            aparta = 0.0
            if pagina not in palabras_pagina:
                palabras_pagina[pagina] = page.get_text("words")
            obstaculos = obstaculos_pagina.setdefault(pagina, [])

            for rect in grupo["rects"]:
                # La cita lleva el comentario; el salto al anexo va en un icono
                # aparte, porque si se solapan, el comentario se come la
                # pulsación y el enlace resulta imposible de acertar.
                if comentario:
                    # Resaltado y no nota adhesiva: el icono de la nota
                    # ensucia la página y aquí hay cientos de citas.
                    # El rectángulo va encogido porque el resaltado se dibuja
                    # 3,1 pt más ancho por cada lado; sin encogerlo, su zona
                    # de pulsación se comería el icono de al lado.
                    # En citas muy estrechas ("17:5") no se puede encoger los
                    # 3,1 pt sin invertir el rectángulo: se encoge lo que cabe
                    # y el icono se aparta lo que haya quedado sin compensar.
                    merma = min(_MARGEN_ANOTACION, max(0.0, (rect.width - 4) / 2))
                    aparta = _MARGEN_ANOTACION - merma
                    anot = page.add_highlight_annot(pymupdf.Rect(
                        rect.x0 + merma, rect.y0, rect.x1 - merma, rect.y1))
                    anot.set_info(title=etiqueta, content=comentario)
                    anot.set_colors(stroke=_COLOR_RESALTE)
                    anot.set_opacity(0.30)
                    anot.update()

                caja, zona = _dibujar_icono(page, rect, palabras_pagina[pagina],
                                            obstaculos, aparta)
                obstaculos.append(caja)
                page.insert_link({
                    "kind": pymupdf.LINK_GOTO,
                    "from": zona,
                    "page": pag_destino,
                    "to": pymupdf.Point(0, max(y_destino - 12, 0)),
                })
                enlaces += 1

                if subrayar:
                    # Justo bajo la línea base: el borde inferior del rect
                    # incluye el hueco de los descendentes y el subrayado
                    # acabaría pegado al renglón siguiente.
                    y = rect.y1 - rect.height * 0.16
                    page.draw_line(pymupdf.Point(rect.x0, y),
                                   pymupdf.Point(rect.x1, y),
                                   color=_COLOR_ENLACE, width=0.5)

        # ── 6. Enlaces de vuelta ──────────────────────────────────────────
        for pag_anexo, rect, pag_destino, y_cita in vueltas:
            doc[pag_anexo].insert_link({
                "kind": pymupdf.LINK_GOTO,
                "from": rect,
                "page": pag_destino,
                "to": pymupdf.Point(0, max(y_cita - 40, 0)),
            })

        _avisar("Guardando", 1, 1)
        doc.save(ruta_salida, garbage=3, deflate=True)

        sin_resolver = sorted(
            {a.referencia.etiqueta for a in apariciones
             if a.referencia.clave not in textos}
        )
        # Detectadas y con texto, pero que no se pudieron situar en la página
        # (por tanto sin enlace): se informa para poder revisarlas.
        no_localizadas = sorted(
            {a.referencia.etiqueta for a in apariciones
             if a.referencia.clave in textos
             and (a.pagina, a.referencia.clave) not in grupos
             and (a.pagina, a.referencia.clave) not in omitidas}
        )
        return {
            "ruta": ruta_salida,
            "apariciones": len(apariciones),
            "unicas": len({a.referencia.clave for a in apariciones}),
            "resueltas": len(entradas),
            "sin_resolver": sin_resolver,
            "no_localizadas": no_localizadas,
            "enlaces": enlaces,
            "comentarios": enlaces if comentarios else 0,
            "fuera_de_parrafo": fuera_de_parrafo,
            "paginas_anexo": doc.page_count - paginas_cuerpo,
            "paginas_totales": doc.page_count,
        }
    finally:
        doc.close()
