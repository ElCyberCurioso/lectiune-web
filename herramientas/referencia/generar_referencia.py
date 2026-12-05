"""Salidas de referencia de la versión Python, para comprobar la paridad de la web.

Importa el paquete ``lectiune`` desde la carpeta original **sin modificarla**:
no escribe ``__pycache__`` (``-B``), la caché bíblica se redirige a una copia
temporal y al final se comprueba que ningún fichero del proyecto original ha
cambiado.

Uso, desde la raíz de lectiune-web:

    ..\\lectiuneAudioGhid\\venv\\Scripts\\python.exe -B herramientas\\referencia\\generar_referencia.py [pasos]

Pasos (por defecto, todos):
    sinteticos  casos y proyectos inventados -> tests/fixtures/referencia/ (se suben al repo)
    proyecto    abrir y volver a guardar los .json reales, tags y títulos -> referencia/proyecto/
    word        pasos 2 y 4 de 2027T1_9.json -> referencia/word/
    pdf         filtro de la guía, PDF del paso 4 (Word), citas detectadas y anexo -> referencia/pdf/

Las salidas de ``referencia/`` contienen texto de la guía: están en .gitignore.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import re
import shutil
import sys
import tempfile
import types
from datetime import date, datetime, timedelta
from pathlib import Path

sys.dont_write_bytecode = True

REPO = Path(__file__).resolve().parents[2]
ORIGINAL = Path(os.environ.get("LECTIUNE_ORIGINAL", REPO.parent / "lectiuneAudioGhid")).resolve()
SALIDA = REPO / "referencia"
FIXTURES = REPO / "tests" / "fixtures" / "referencia"
# Plantillas de la web: las salidas de Python se comparan con las de la web generadas con ellas
PLANTILLAS = REPO / "public" / "plantillas"

EDICION = ORIGINAL / "ediciones" / "2027" / "trim01"
PROYECTO_BASE = EDICION / "2027T1_9.json"
GUIA_PDF = EDICION / "SB_Instructori_1_2027_BT.pdf"

if not (ORIGINAL / "lectiune").is_dir():
    sys.exit(f"No se encuentra el paquete lectiune en {ORIGINAL}")
sys.path.insert(0, str(ORIGINAL))


# ---------------------------------------------------------------------------
# Vigilancia: el proyecto original no debe cambiar
# ---------------------------------------------------------------------------

def instantanea(raiz: Path) -> dict[str, tuple[int, int]]:
    res: dict[str, tuple[int, int]] = {}
    for dirpath, dirnames, filenames in os.walk(raiz):
        dirnames[:] = [d for d in dirnames if d not in ("venv", ".git")]
        for f in filenames:
            p = os.path.join(dirpath, f)
            try:
                st = os.stat(p)
            except OSError:
                continue
            res[os.path.relpath(p, raiz)] = (st.st_size, st.st_mtime_ns)
    return res


def diferencias(antes: dict, despues: dict) -> list[str]:
    cambios = []
    for k in sorted(set(antes) | set(despues)):
        if k not in antes:
            cambios.append(f"+ {k}")
        elif k not in despues:
            cambios.append(f"- {k}")
        elif antes[k] != despues[k]:
            cambios.append(f"~ {k}")
    return cambios


# ---------------------------------------------------------------------------
# Entorno: Tk oculto y diálogos sustituidos
# ---------------------------------------------------------------------------

import tkinter as tk  # noqa: E402
from tkinter import ttk  # noqa: E402

RAIZ_TK = tk.Tk()
RAIZ_TK.withdraw()

from lectiune import biblia  # noqa: E402
from lectiune.ui import app as app_mod  # noqa: E402
from lectiune.datos import DatosLeccion  # noqa: E402
from lectiune.estructura import (  # noqa: E402
    DIA_CONFIGS_DEFAULT, DIAS_ORDEN, DiaConfig, migrar_dia_configs,
)
from lectiune.constantes import normalizar_diacriticos  # noqa: E402
from lectiune.texto import a_formato_oracion  # noqa: E402
from lectiune.referencias import detectar_en_texto  # noqa: E402

# Caché bíblica: copia temporal, para no escribir en <original>/versiculos
_CACHE_TMP = Path(tempfile.mkdtemp(prefix="lectiune_versiculos_"))
if Path(biblia._DIR_CACHE).is_dir():
    for f in Path(biblia._DIR_CACHE).glob("*.json"):
        shutil.copy2(f, _CACHE_TMP / f.name)
biblia._DIR_CACHE = str(_CACHE_TMP)


class _Dialogos:
    abrir: str | None = None
    guardar: list[str] = []
    errores: list[str] = []
    avisos: list[str] = []

    @classmethod
    def askopenfilename(cls, **_k):
        return cls.abrir

    @classmethod
    def asksaveasfilename(cls, **_k):
        return cls.guardar.pop(0)

    @classmethod
    def askyesno(cls, *_a, **_k):
        return True

    @classmethod
    def showinfo(cls, titulo, msg="", **_k):
        print(f"    [{titulo}] {msg.splitlines()[0] if msg else ''}")

    @classmethod
    def showwarning(cls, titulo, msg="", **_k):
        cls.avisos.append(f"{titulo}: {msg}")

    @classmethod
    def showerror(cls, titulo, msg="", **_k):
        cls.errores.append(f"{titulo}: {msg}")


class _Progreso:
    def __init__(self, *_a, **_k):
        pass

    def start(self):
        pass

    def after(self, _ms, fn=None, *args):
        if fn:
            fn(*args)

    def update_progress(self, *_a):
        pass

    def cerrar(self):
        pass


class _HiloSincrono:
    def __init__(self, target=None, daemon=None, args=(), kwargs=None):
        self._fn, self._args, self._kwargs = target, args, kwargs or {}

    def start(self):
        self._fn(*self._args, **self._kwargs)


app_mod.filedialog = types.SimpleNamespace(
    askopenfilename=_Dialogos.askopenfilename,
    asksaveasfilename=_Dialogos.asksaveasfilename,
)
app_mod.messagebox = types.SimpleNamespace(
    askyesno=_Dialogos.askyesno, showinfo=_Dialogos.showinfo,
    showwarning=_Dialogos.showwarning, showerror=_Dialogos.showerror,
)
app_mod.ProgressDialog = _Progreso
app_mod.threading = types.SimpleNamespace(Thread=_HiloSincrono)


class _Fecha:
    """Sustituye al DateEntry de tkcalendar (get_date devuelve un date)."""

    def __init__(self):
        self._d = date.today()

    def set_date(self, d):
        self._d = d.date() if isinstance(d, datetime) else d

    def get_date(self):
        return self._d


def nueva_app():
    """GeneradorDocumentos sin interfaz: mismas variables Tk y métodos reales."""
    a = app_mod.GeneradorDocumentos.__new__(app_mod.GeneradorDocumentos)
    a.root = RAIZ_TK
    a.idioma = "es"
    a.tema = "claro"
    a.titulo_leccion = tk.StringVar(master=RAIZ_TK)
    a.trimestre = tk.StringVar(master=RAIZ_TK)
    a.anio = tk.StringVar(master=RAIZ_TK)
    a.num_lecciones = tk.StringVar(master=RAIZ_TK, value="1")
    a.fecha_inicio = None
    a.plantilla_inicial_path = tk.StringVar(master=RAIZ_TK)
    a.plantilla_repetida_path = tk.StringVar(master=RAIZ_TK)
    a.directorio_salida_path = tk.StringVar(master=RAIZ_TK)
    a.nombre_archivo_salida = tk.StringVar(master=RAIZ_TK)
    a.plantilla_preguntas_path = tk.StringVar(master=RAIZ_TK)
    a.plantilla_estilos_path = tk.StringVar(master=RAIZ_TK)
    a.usar_plantilla_inicial = tk.BooleanVar(master=RAIZ_TK, value=True)
    a.usar_plantilla_repetida = tk.BooleanVar(master=RAIZ_TK, value=True)
    a.datos_lecciones = []
    a.ventana_editor = None
    a.fecha_entry = _Fecha()
    # Lista de lecciones real (ajusta el nº de lecciones y genera las etiquetas)
    a.frame_lista_lecciones = ttk.Frame(RAIZ_TK)
    a.canvas_lista_lecciones = tk.Canvas(RAIZ_TK)
    a.listbox_preguntas = tk.Listbox(RAIZ_TK)
    a.frame_editor_preguntas = ttk.Frame(RAIZ_TK)
    a.guardar_configuracion = lambda: None   # escribiría config.ini en el original
    return a


def etiquetas_lista(a) -> list[str]:
    return [w.cget("text") for w in a.frame_lista_lecciones.winfo_children()]


def comprobar_errores(paso: str) -> None:
    if _Dialogos.errores:
        errores = list(_Dialogos.errores)
        _Dialogos.errores.clear()
        raise RuntimeError(f"{paso}: {errores}")


def abrir(ruta: Path):
    a = nueva_app()
    _Dialogos.abrir = str(ruta)
    a.abrir_proyecto()
    comprobar_errores(f"abrir {ruta.name}")
    return a


def guardar(a, ruta: Path) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    _Dialogos.guardar.append(str(ruta))
    a.guardar_proyecto()
    comprobar_errores(f"guardar {ruta.name}")


def _serializable(o):
    if isinstance(o, (set, frozenset)):
        return sorted(o)
    return str(o)


def escribir_json(ruta: Path, datos) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8", newline="\n") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1, default=_serializable)
        f.write("\n")


def escribir_casos(ruta: Path, datos: dict) -> None:
    """Objeto con listas de casos: un caso por línea (compacto y legible en diffs)."""
    ruta.parent.mkdir(parents=True, exist_ok=True)

    def compacto(x) -> str:
        return json.dumps(x, ensure_ascii=False, separators=(",", ":"))

    partes = []
    for clave, valor in datos.items():
        if isinstance(valor, list):
            cuerpo = ",\n".join(compacto(x) for x in valor)
            partes.append(f"{compacto(clave)}:[\n{cuerpo}\n]")
        elif isinstance(valor, dict):
            cuerpo = ",\n".join(f"{compacto(k)}:{compacto(v)}" for k, v in valor.items())
            partes.append(f"{compacto(clave)}:{{\n{cuerpo}\n}}")
        else:
            partes.append(f"{compacto(clave)}:{compacto(valor)}")
    with open(ruta, "w", encoding="utf-8", newline="\n") as f:
        f.write("{\n" + ",\n".join(partes) + "\n}\n")


def generar_word(a, nombre: str, carpeta: Path, estilos: Path | None) -> dict:
    """Pasos 2 y 4 tal cual los hace la app (salida elegida en el diálogo)."""
    carpeta.mkdir(parents=True, exist_ok=True)
    # Con directorio y nombre de salida la app escribiría en la carpeta del
    # proyecto original: se vacían para que pregunte (y responda el diálogo).
    a.directorio_salida_path.set("")
    a.nombre_archivo_salida.set("")
    paso2 = carpeta / f"{nombre}_paso2.docx"
    _Dialogos.guardar.append(str(paso2))
    a.generar_documento()
    comprobar_errores(f"paso 2 {nombre}")

    salidas = {"paso2": paso2.name}
    a.plantilla_preguntas_path.set(str(paso2))
    variantes = [("final", "", f"{nombre}_paso2_Final.docx")]
    if estilos:
        variantes.append(("final_estilos", str(estilos), f"{nombre}_paso2_Final_estilos.docx"))
    for clave, ruta_estilos, fichero in variantes:
        a.plantilla_estilos_path.set(ruta_estilos)
        _Dialogos.guardar.append(str(carpeta / fichero))
        a.generar_documento_preguntas()
        comprobar_errores(f"paso 4 {nombre} ({clave})")
        salidas[clave] = fichero
    return salidas


# ---------------------------------------------------------------------------
# Casos de DiaConfig, fechas y texto
# ---------------------------------------------------------------------------

def caso_tags(dia: str, cfg_dict: dict) -> dict:
    cfg = DiaConfig.from_dict(cfg_dict)
    caso = {"dia": dia, "entrada": cfg_dict, "tags": cfg.tags(dia)}
    if cfg.to_dict() != cfg_dict:
        caso["normalizada"] = cfg.to_dict()
    return caso


def casos_tags_sinteticos() -> list[dict]:
    rnd = random.Random(2027)
    casos: list[dict] = []
    for dia in DIAS_ORDEN:
        casos.append(caso_tags(dia, DIA_CONFIGS_DEFAULT[dia].to_dict()))
        # Sin bloques: combinaciones de los campos clásicos
        for tit in (True, False):
            for ver in (True, False):
                for ref in (True, False):
                    for npar in (0, 2):
                        for concl in (True, False):
                            for npreg in (0, 3):
                                casos.append(caso_tags(dia, {
                                    "tiene_titulo": tit, "tiene_versiculo": ver,
                                    "tiene_referencia": ref, "num_parrafos": npar,
                                    "num_preguntas": npreg, "tiene_conclusion": concl,
                                    "tag_order": [], "bloques": [],
                                }))
        # Con bloques: muestras aleatorias reproducibles
        tipos = [("texto", 0), ("texto", 2), ("pregunta", 0), ("pregunta", 1),
                 ("pregunta", 3), ("conclusion", 0), ("conclusion", 2)]
        for _ in range(25):
            n = rnd.randint(1, 5)
            bloques = [dict(zip(("tipo", "num_textos"), rnd.choice(tipos))) for _ in range(n)]
            casos.append(caso_tags(dia, {
                "tiene_titulo": rnd.random() < 0.8, "tiene_versiculo": rnd.random() < 0.2,
                "tiene_referencia": rnd.random() < 0.2, "num_parrafos": rnd.randint(0, 4),
                "num_preguntas": rnd.choice([0, 1, 5, 7]), "tiene_conclusion": rnd.random() < 0.5,
                "tag_order": [], "bloques": bloques,
            }))
    # tag_order explícito, claves que faltan, tipos raros
    casos += [
        caso_tags("Lunes", {"tag_order": ["textoLunes2", "tituloLunes", "conclusionLunes"]}),
        caso_tags("Viernes", {"tag_order": ["preguntaDiaria2", "textoViernes1"], "num_preguntas": 5}),
        caso_tags("Martes", {"tag_order": None, "num_parrafos": 2}),
        caso_tags("Martes", {"tag_order": "x", "num_parrafos": 1}),
        caso_tags("Jueves", {}),
        caso_tags("Sabado", {"tiene_titulo": False, "tiene_versiculo": True,
                             "tiene_referencia": True, "num_parrafos": 0,
                             "bloques": [{"tipo": "texto", "num_textos": 0}],
                             "campo_desconocido": 1}),
        caso_tags("Domingo", {"bloques": [{"tipo": "pregunta", "num_textos": "2"},
                                          {"tipo": "conclusion"},
                                          {"tipo": "otro", "num_textos": 3},
                                          {"tipo": "texto", "num_textos": 5}]}),
        caso_tags("Viernes", {"bloques": [{"tipo": "texto", "num_textos": 0},
                                          {"tipo": "pregunta", "num_textos": 1}],
                              "num_preguntas": 3}),
    ]
    return casos


def casos_migracion() -> list[dict]:
    casos = []
    variantes = [
        {"tiene_titulo": False, "tag_order": []},
        {"tiene_titulo": True, "tag_order": []},
        {"tiene_titulo": False, "tag_order": ["textoViernes1", "preguntaDiaria1"]},
        {"tiene_titulo": False, "tag_order": ["tituloViernes", "textoViernes1"]},
        {"tiene_titulo": True, "tag_order": ["textoViernes1", "tituloViernes"]},
    ]
    for version in (1, 2):
        for v in variantes:
            cfgs = {d: DiaConfig(**DIA_CONFIGS_DEFAULT[d].to_dict()) for d in DIAS_ORDEN}
            cfgs["Viernes"] = DiaConfig.from_dict({**DIA_CONFIGS_DEFAULT["Viernes"].to_dict(), **v})
            entrada = {d: c.to_dict() for d, c in cfgs.items()}
            cambiado = migrar_dia_configs(cfgs, version)
            casos.append({"version": version, "entrada": entrada,
                          "salida": {d: c.to_dict() for d, c in cfgs.items()},
                          "cambiado": cambiado})
    # Sin viernes
    cfgs = {d: DiaConfig(**DIA_CONFIGS_DEFAULT[d].to_dict()) for d in DIAS_ORDEN if d != "Viernes"}
    entrada = {d: c.to_dict() for d, c in cfgs.items()}
    cambiado = migrar_dia_configs(cfgs, 1)
    casos.append({"version": 1, "entrada": entrada,
                  "salida": {d: c.to_dict() for d, c in cfgs.items()}, "cambiado": cambiado})
    return casos


def casos_fechas() -> dict:
    a = nueva_app()
    iso = lambda d: d.strftime("%Y-%m-%d")  # noqa: E731
    dias = []
    d = date(2026, 11, 1)
    while d <= date(2028, 1, 31):
        dias.append(d)
        d += timedelta(days=1)
    ajustar = [[iso(x), iso(a.ajustar_a_sabado(x))] for x in dias]
    rumano = [[iso(x), a.obtener_fecha_rumano(x)] for x in dias]
    semanas = []
    for x in dias[::5]:
        for i in (0, 1, 12, 13):
            semanas.append({"inicio": iso(x), "indice": i,
                            "fechas": [iso(f) for f in a.calcular_fechas_semana(x, i)]})
    # Etiquetas reales de la lista de lecciones de la pestaña 2
    listas = []
    for inicio, n in ((date(2026, 12, 26), 13), (date(2027, 4, 1), 3), (date(2027, 6, 30), 14),
                      (date(2027, 12, 29), 2)):
        a.fecha_entry.set_date(inicio)
        a.num_lecciones.set(str(n))
        a.datos_lecciones = []
        a.actualizar_lista_lecciones()
        listas.append({"inicio": iso(inicio), "num": n, "etiquetas": etiquetas_lista(a)})
    return {"ajustar_a_sabado": ajustar, "fecha_rumano": rumano,
            "semanas": semanas, "lista_lecciones": listas}


TITULOS_SINTETICOS = [
    "", "   ", "\n\t ", "DARUL \nPROFEȚIEI", "DARUL PROFEŢIEI", "darul profeției",
    "ISUS HRISTOS, MÂNTUITORUL NOSTRU", "IISUS HRISTOS ȘI DUHUL SFÂNT",
    "ÎMPĂRĂȚIA LUI DUMNEZEU", "ÎMPĂRĂŢIA LUI DUMNEZEU ESTE APROAPE",
    "VECHIUL TESTAMENT ȘI NOUL TESTAMENT", "SFÂNTA SCRIPTURĂ. SFINTELE SCRIPTURI",
    "CE ESTE OMUL? FIUL OMULUI!", "MAREA LUPTĂ: ÎNCEPUTUL", "DOMNUL ESTE PĂSTORUL MEU; NU VOI DUCE LIPSĂ",
    "ISRAELUL ÎN EGIPT ȘI BABILON", "DE LA SINAI LA GOLGOTA", "MOISE, DAVID ȘI SOLOMON",
    "ELLEN G. WHITE ȘI BIBLIA", "SATANA (LUCIFER) ÎN EDEN", "1 SAMUEL ȘI 2 SAMUEL",
    "CÂNTAREA CÂNTĂRILOR", "PLÂNGERILE LUI IEREMIA", "FAPTELE APOSTOLILOR 2",
    "MICA ȘI AMOS", "O MICA RUGĂCIUNE", "IOV, RUT ȘI TIT", "APOCALIPSA LUI IOAN",
    "EVANGHELIA DUPĂ MATEI", "1 IOAN, 2 IOAN ȘI 3 IOAN", "ŢEFANIA ŞI HAGAI",
    "TATĂL, FIUL ȘI DUHUL", "DUHUL   SFÂNT", "DUHUL\nSFÂNT", "DUMNEZEULUI",
    "A DOUA VENIRE… ȘI APOI?", "TEXT CU CIFRE 2027 ȘI 3:16", "ÎNTREBĂRI: CINE? CE? CÂND?",
    "MESIA, IEHOVA ȘI CRISTOS", "SIONUL ȘI IERUSALIMUL", "ÎN BETLEEM ȘI NAZARET",
    "ADAM ȘI EVA; NOE ȘI IOSIF", "PAVEL ȘI PETRU", "ILIE ȘI ELISEI", "IACOV ȘI IUDA",
    "DANIEL ȘI APOCALIPSA", "\ufeffTITLU CU BOM", "TITLU\x1cCU SEPARADOR", "TITLU\xa0CU NBSP",
    "TITLU\u2028CU LS", "DUPĂ-AMIAZĂ DE SABAT", "„GHILIMELE” ȘI «ALTE»", "ŞI ŢARA ŞI ŢĂRMUL",
]


def casos_texto(titulos: list[str]) -> list[list[str]]:
    vistos, res = set(), []
    for t in titulos:
        if t in vistos:
            continue
        vistos.add(t)
        res.append([t, a_formato_oracion(t)])
    return res


TEXTOS_CITAS = [
    "Citiți Ioan 3:16 și Romani 8:28.",
    "Matei 3:17; 17:5 și 18:3",
    "1 Samuel 8 vorbește despre un rege.",
    "Matei 30 nu există.",
    "Faptele apostolilor 2:38 și Faptele Apostolilor 2:41",
    "Geneza 3:9,\n10 și apoi Geneza 3:15",
    "Promisiunea lui Ioel\n2 Iată, vin zile",
    "Exodul 20:8-11 – Deuteronomul 5:12–15",
    "Ps 23:1 nu e o carte.",
    "1 Regi 3:5; 3 Regi 1:1; 2 Regi 2:11; 4 Regi 5:1",
    "Isaia 53.5 cu punct.",
    "IOAN 3:16 cu majuscule.",
    "Ţefania 3:17 cu sedilă, Țefania 3:17 cu virgulă.",
    "Ioan 1:1-3, 14 și Ioan 1:1 - 3 , 14",
    "vezi Evrei 4",
    "Iuda 1:3 și Iuda 3",
    "Luca 2:1 și 2:7",
    "Marcu 1:1;2:3",
    "1 Ioan 2:1 și Ioan 2:1",
    "Daniel 7:9,10,13,14",
    "Apocalipsa 14:6–12",
    "Psalmii 119:105.",
    "Matei 5:3-12; 6:9-13; 7:1",
    "Fapte 2:1 și Faptele 2:1",
    "Geneza1:1 fără spațiu",
    "Numeri 6:24-26 și Numeri 6:27",
    "Romani 12 și 13",
    "pagina 12 din Ioan",
    "Ioana 3:1 nu e Ioan.",
    "Rut 1:16, Tit 2:11, Mica 6:8, Amos 3:7, Iov 38:4",
    "1 Petru 5:8 și 2 Petru 3:9",
    "1 Corinteni 13:4 - 7",
    "Cântarea Cântărilor 2:1 și Plângerile lui Ieremia 3:22-23",
    "Ioan 3:16a și Ioan 3",
    "Efeseni 4\n5 Un Domn",
    "Ioan\n3:16 partido",
    "Ioan 3:\n16 partido",
    "Evrei 11:1;\n12:2",
    "Psalmii 23 și Psalmii 151",
    "Iacov 1:5 și Iacov 2",
    "Faptele\nApostolilor 1:8",
]


def caso_citas(texto: str, pagina: int = 0) -> list[dict]:
    return [{
        "slug": x.referencia.slug, "capitulo": x.referencia.capitulo,
        "rango": x.referencia.rango, "clave": x.referencia.clave,
        "etiqueta": x.referencia.etiqueta, "texto_original": x.texto_original,
        "pagina": x.pagina, "contexto": x.contexto,
    } for x in detectar_en_texto(texto, pagina)]


REFERENCIAS_PARSEAR = [
    "Geneza 1:1", "Exodul 3:1,3,5", "1 Corinteni 13:4-7", "ioan3:16", "Ioan 3", "", ":",
    "Psalmii 23: ", "Cântarea Cântărilor 2:1", "Cantarea cantarilor 2:1", "1 Regi 3:5",
    "3 Regi 1:1", "Faptele 2:38", "Fapte 2:38", "Faptele Apostolilor 2:38", "  Matei 5:3-12  ",
    "Matei 5 : 3", "Țefania 3:17", "Ţefania 3:17", "Libro 1:1", "1 Ioan 1:9",
    "Apocalipsa 14:6-12", "Iuda 1:3", "Evrei 11", "Romani 8:1:2", "1-samuel 3:10",
    "FAPTELE   APOSTOLILOR 1:8", "Plangerile lui Ieremia 3:22", "Ioan 3:16 ", "Ioan :16",
    "123 4:5", "Ioan 3:16a", "Ioan 3:16 și 17",
]


def paso_sinteticos() -> None:
    print("Sintéticos -> tests/fixtures/referencia/")
    FIXTURES.mkdir(parents=True, exist_ok=True)
    escribir_casos(FIXTURES / "casos.json", {
        "tags": casos_tags_sinteticos(),
        "migracion": casos_migracion(),
        "fechas": casos_fechas(),
        "formato_oracion": casos_texto(TITULOS_SINTETICOS),
        "normalizar_diacriticos": [[t, normalizar_diacriticos(t)]
                                   for t in ("şŞţŢ", "șȘțȚ", "Ştiinţă", "abc")],
        "parsear_referencia": [[t, list(r) if (r := biblia.parsear_referencia_biblica(t)) else None]
                               for t in REFERENCIAS_PARSEAR],
        "detectar_citas": [[t, caso_citas(t, i)] for i, t in enumerate(TEXTOS_CITAS)],
    })

    # Proyecto v1 "desordenado": lo que la app hace al abrirlo y volver a guardarlo
    v1 = FIXTURES / "proyecto_v1.json"
    escribir_json(v1, proyecto_v1())
    guardar(abrir(v1), FIXTURES / "proyecto_v1.resave.json")

    # Proyecto nuevo (menú Archivo → Nuevo) con una fecha fija
    a = nueva_app()
    a.nuevo_proyecto()
    a.fecha_entry.set_date(date(2027, 1, 2))
    nuevo = FIXTURES / "proyecto_nuevo.json"
    guardar(a, nuevo)
    guardar(abrir(nuevo), FIXTURES / "proyecto_nuevo.resave.json")

    # Proyecto v2 limpio para generar Word con las plantillas
    sint = FIXTURES / "proyecto_sintetico.json"
    escribir_json(sint, proyecto_sintetico())
    a = abrir(sint)
    guardar(a, FIXTURES / "proyecto_sintetico.resave.json")
    a.plantilla_inicial_path.set(str(PLANTILLAS / "plantillaLectiune.docx"))
    a.plantilla_repetida_path.set(str(PLANTILLAS / "plantillaStudiu.docx"))
    salidas = generar_word(a, "sintetico", FIXTURES, PLANTILLAS / "plantillaEstilos.docx")
    print(f"    Word: {salidas}")


def _cfg(dia: str, **cambios) -> dict:
    return {**DIA_CONFIGS_DEFAULT[dia].to_dict(), **cambios}


def proyecto_v1() -> dict:
    """Proyecto antiguo inventado: sin versión, claves ausentes, tipos mezclados."""
    viernes_v1 = _cfg("Viernes", tiene_titulo=False)
    return {
        "titulo_leccion": "Titlu de probă",
        "trimestre": "02",
        "anio": "2027",
        "num_lecciones": 3,
        "fecha_inicio": "2027-04-01",
        "plantilla_inicial": "C:/plantillas/plantillaLectiune.docx",
        "usar_plantilla_repetida": False,
        "lecciones": [
            {
                "titulo_estudio": "Studiul unu",
                "versiculo": "Versetul de memorat",
                "referencia": "Ioan 3:16",
                "texto_sabado": "Text sabat\ncu salt de linie\tși tab",
                "texto_viernes": "Text vineri",
                "preguntas": ["Întrebarea 1", "Întrebarea 2"],
                "dias_semana": {"Domingo": {"titulo": "Titlu duminică", "texto1": "T1"},
                                "Lunes": {}},
                "campos_plan": {"tituloLunes": "Titlu luni", "textoLunes1": "Ghilimele \" și \\ backslash"},
                "dia_configs": {"Sabado": _cfg("Sabado"), "Viernes": viernes_v1},
            },
            {
                "titulo_estudio": "Studiul doi \u2028 separator \u0001 control",
                "num_preguntas_leccion": 2,
                "preguntas_leccion": ["P1"],
                "num_versiculos_leccion": 1,
                "versiculos_leccion": [],
                "textos_biblicos": {"textoDomingo2": {"libro": "Ioan", "capitulo": "3"}},
                "dia_configs": {d: (_cfg(d, tiene_titulo=False,
                                         tag_order=["textoViernes1", "preguntaDiaria1"])
                                    if d == "Viernes" else _cfg(d)) for d in DIAS_ORDEN},
            },
            {},
        ],
    }


def proyecto_sintetico() -> dict:
    """Tres lecciones inventadas que ejercitan las variantes de generación."""
    def contenido(cfgs: dict, n: int, biblicos: dict) -> dict:
        campos = {}
        for dia in DIAS_ORDEN:
            cfg = DiaConfig.from_dict(cfgs[dia])
            for tag in cfg.tags(dia):
                if tag in biblicos:
                    continue
                if tag.startswith("titulo"):
                    campos[tag] = f"Titlu {dia} L{n}"
                elif tag == "versiculoLeccion":
                    campos[tag] = f"„Verset de memorat al lecției {n}.”"
                elif tag == "referencia":
                    campos[tag] = f"Ioan {n}:{n + 1}"
                elif tag.startswith("preguntaDiaria"):
                    campos[tag] = f"Întrebare zilnică {tag[14:]} L{n}"
                elif tag.startswith("pregunta"):
                    campos[tag] = f"Întrebare {tag} L{n}?"
                elif tag.startswith("conclusion"):
                    campos[tag] = f"Concluzie {dia} L{n}."
                elif tag.startswith("texto"):
                    campos[tag] = f"Paragraf {tag} L{n}. Șir cu diacritice: ăâîșț ĂÂÎȘȚ."
        return campos

    bloques_dia = [{"tipo": "texto", "num_textos": 0}, {"tipo": "pregunta", "num_textos": 2},
                   {"tipo": "texto", "num_textos": 0}, {"tipo": "conclusion", "num_textos": 0}]
    l1 = {d: _cfg(d) for d in DIAS_ORDEN}
    l1["Domingo"] = _cfg("Domingo", bloques=[{"tipo": "texto", "num_textos": 0}])
    l2 = {d: _cfg(d, bloques=bloques_dia) for d in DIAS_ORDEN}
    l2["Sabado"] = _cfg("Sabado", num_parrafos=0, bloques=[{"tipo": "texto", "num_textos": 0}])
    l2["Viernes"] = _cfg("Viernes", num_preguntas=3, bloques=[{"tipo": "texto", "num_textos": 0}])
    l3 = {d: _cfg(d, bloques=[{"tipo": "pregunta", "num_textos": 1},
                              {"tipo": "conclusion", "num_textos": 1}]) for d in DIAS_ORDEN}
    l3["Sabado"] = _cfg("Sabado")
    l3["Martes"] = _cfg("Martes", tag_order=["tituloMartes", "conclusionMartes", "textoMartes1"])
    l3["Viernes"] = _cfg("Viernes", num_preguntas=7)

    def biblicos(cfgs: dict, n: int) -> dict:
        res = {}
        for dia in DIAS_ORDEN:
            cfg = DiaConfig.from_dict(cfgs[dia])
            idx = 1
            for b in cfg.bloques:
                if b["tipo"] == "texto":
                    idx += 1
                    continue
                for _ in range(int(b.get("num_textos", 0))):
                    res[f"texto{dia}{idx}"] = {"libro": "Psalmii", "capitulo": str(20 + n),
                                               "rango": f"{idx}-{idx + 1}",
                                               "texto": f"{idx} Verset biblic de probă.\n{idx + 1} Alt verset."}
                    idx += 1
        return res

    lecciones = []
    for n, cfgs in enumerate((l1, l2, l3), start=1):
        bib = biblicos(cfgs, n)
        lec = DatosLeccion()
        datos = lec.to_dict()
        datos.update({
            "titulo_estudio": f"Studiul {n}: titlu de probă",
            "campos_plan": contenido(cfgs, n, bib),
            "textos_biblicos": bib,
            "dia_configs": cfgs,
        })
        lecciones.append(datos)
    # Lección 3: títulos solo en los campos antiguos (fallback _legacy_val)
    for dia in ("Domingo", "Lunes"):
        lecciones[2]["campos_plan"].pop(f"titulo{dia}", None)
        lecciones[2]["dias_semana"][dia]["titulo"] = f"Titlu vechi {dia}"
    return {
        "version": 2,
        "titulo_leccion": "Lecții de probă",
        "trimestre": "02",
        "anio": "2027",
        "num_lecciones": "3",
        "fecha_inicio": "2027-04-01",
        "plantilla_inicial": "",
        "plantilla_repetida": "",
        "directorio_salida": "",
        "nombre_archivo_salida": "",
        "usar_plantilla_inicial": True,
        "usar_plantilla_repetida": True,
        "lecciones": lecciones,
    }


# ---------------------------------------------------------------------------
# Proyectos reales
# ---------------------------------------------------------------------------

def paso_proyecto() -> None:
    print("Proyectos reales -> referencia/proyecto/")
    carpeta = SALIDA / "proyecto"
    resumen, tags, titulos = [], {}, []
    for ruta in sorted(ORIGINAL.glob("ediciones/**/*.json")):
        a = abrir(ruta)
        destino = carpeta / ruta.name
        guardar(a, destino)
        identico = destino.read_bytes() == ruta.read_bytes()
        resumen.append({"fichero": ruta.relative_to(ORIGINAL).as_posix(), "identico": identico,
                        "lecciones": len(a.datos_lecciones),
                        "lista": etiquetas_lista(a)})
        print(f"    {ruta.name}: {'idéntico' if identico else 'DISTINTO'}")
        for lec in a.datos_lecciones:
            d = lec.to_dict()
            for dia, cfg in d["dia_configs"].items():
                clave = json.dumps([dia, cfg], sort_keys=True, ensure_ascii=False)
                tags.setdefault(clave, caso_tags(dia, cfg))
            titulos.append(d["titulo_estudio"])
            titulos += [v for k, v in d["campos_plan"].items() if k.startswith("titulo")]
    titulos = [t for t in titulos if t]
    escribir_json(carpeta / "casos_proyecto.json", {
        "resumen": resumen,
        "tags": list(tags.values()),
        "formato_oracion": casos_texto(titulos + [t.upper() for t in titulos]),
    })


_CAMPOS_SIN_PARRAFOS = ("titulo", "preguntaDiaria", "versiculoLeccion", "referencia")


def parrafos_en_word(valor: str) -> str:
    """Igual que parrafosEnWord (src/docx/generarFinal.ts): cada párrafo de un campo (uno por
    línea) pasa a tabulador; un salto de línea suelto en Word se vería como un espacio."""
    v = re.sub(r"\r\n?", "\n", valor)
    v = re.sub(r"^\s*\n", "", v)
    v = re.sub(r"\s*\n\s*$", "", v)
    return re.sub(r"[ \t ]*\n\s*", "\t", v)


def proyecto_con_parrafos(ruta: Path, carpeta: Path) -> Path:
    """Copia del proyecto con los párrafos de los campos como los escribe la web y con las
    plantillas de la web."""
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    for leccion in datos.get("lecciones", []):
        campos = leccion.get("campos_plan", {})
        for tag, valor in campos.items():
            if isinstance(valor, str) and not tag.startswith(_CAMPOS_SIN_PARRAFOS):
                campos[tag] = parrafos_en_word(valor)
    datos["plantilla_inicial"] = str(PLANTILLAS / "plantillaLectiune.docx")
    datos["plantilla_repetida"] = str(PLANTILLAS / "plantillaStudiu.docx")
    copia = carpeta / ruta.name
    with open(copia, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    return copia


def paso_word() -> None:
    print("Word de 2027T1_9 -> referencia/word/")
    temporal = Path(tempfile.mkdtemp(prefix="lectiune_ref_"))
    try:
        a = abrir(proyecto_con_parrafos(PROYECTO_BASE, temporal))
        salidas = generar_word(a, "2027T1_9", SALIDA / "word", PLANTILLAS / "plantillaEstilos.docx")
    finally:
        shutil.rmtree(temporal, ignore_errors=True)
    print(f"    {salidas}")


def paso_pdf() -> None:
    print("PDF -> referencia/pdf/")
    carpeta = SALIDA / "pdf"
    carpeta.mkdir(parents=True, exist_ok=True)

    # 1. Filtro de la guía (misma lógica que filtrar_pdf)
    from pypdf import PdfReader
    from lectiune.constantes import CADENAS_PDF_NORM
    conservadas = []
    for i, page in enumerate(PdfReader(str(GUIA_PDF)).pages):
        text = page.extract_text()
        if text:
            text = normalizar_diacriticos(text)
        if text and any(s in text for s in CADENAS_PDF_NORM):
            conservadas.append(i)
    escribir_json(carpeta / "filtro.json", {"guia": GUIA_PDF.name, "conservadas": conservadas})
    print(f"    filtro: {len(conservadas)} páginas")

    # 2. PDF del paso 4 exportado con Word y anexo bíblico
    final_docx = SALIDA / "word" / "2027T1_9_paso2_Final.docx"
    if not final_docx.exists():
        raise RuntimeError("Falta el paso 4: ejecute antes el paso 'word'")
    from lectiune.exportar_pdf import docx_a_pdf
    from lectiune.anexo_pdf import crear_anexo_biblico
    import pymupdf
    final_pdf = carpeta / "2027T1_9_Final.pdf"
    docx_a_pdf(str(final_docx), str(final_pdf))

    doc = pymupdf.open(str(final_pdf))
    paginas = [doc[n].get_text() for n in range(doc.page_count)]
    doc.close()
    escribir_json(carpeta / "paginas_texto.json", paginas)
    escribir_json(carpeta / "citas.json", [caso_citas(t, n) for n, t in enumerate(paginas)])

    for nombre, opciones in (("con_textos", {}),
                             ("solo_parrafos", {"solo_parrafos": True}),
                             ("sin_comentarios", {"comentarios": False, "subrayar": False})):
        salida = carpeta / f"2027T1_9_Final_{nombre}.pdf"
        informe = crear_anexo_biblico(str(final_pdf), str(salida), **opciones)
        informe["ruta"] = salida.name
        escribir_json(carpeta / f"anexo_{nombre}.json", informe)
        print(f"    anexo {nombre}: {informe['enlaces']} enlaces, "
              f"{informe['paginas_anexo']} páginas de anexo")


PASOS = {"sinteticos": paso_sinteticos, "proyecto": paso_proyecto,
         "word": paso_word, "pdf": paso_pdf}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("pasos", nargs="*", help=" ".join(PASOS))
    pasos = parser.parse_args().pasos or list(PASOS)
    if desconocidos := [p for p in pasos if p not in PASOS]:
        parser.error(f"pasos desconocidos: {desconocidos}")

    antes = instantanea(ORIGINAL)
    try:
        for p in pasos:
            PASOS[p]()
    finally:
        cambios = diferencias(antes, instantanea(ORIGINAL))
        shutil.rmtree(_CACHE_TMP, ignore_errors=True)
        RAIZ_TK.destroy()
    if cambios:
        print("\nATENCIÓN: han cambiado ficheros en el proyecto original:")
        for c in cambios:
            print("   ", c)
        sys.exit(2)
    print("\nProyecto original intacto.")


if __name__ == "__main__":
    main()
