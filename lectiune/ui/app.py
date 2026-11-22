# ---------------------------------------------------------------------------
# Aplicación principal: GeneradorDocumentos
# ---------------------------------------------------------------------------
import configparser
import json
import os
import re
import shutil
import tempfile
import threading
import time
from datetime import datetime, timedelta

import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from tkcalendar import DateEntry
from docx import Document
from docxcompose.composer import Composer
from pypdf import PdfReader, PdfWriter

from ..constantes import (
    MESES_RUMANO, CADENAS_PDF, CADENAS_PDF_NORM, normalizar_diacriticos,
    _NOMBRE_A_SLUG, _NOMBRES_LIBROS,
)
from ..pdf_markdown import pdf_a_markdown, OpcionesConversion
from ..exportar_pdf import docx_a_pdf
from ..anexo_pdf import crear_anexo_biblico
from ..i18n import _TEXTOS, TEMAS
from .rueda import neutralizar_rueda
from .teclado import instalar_correccion_teclado
from ..biblia import (
    _contar_versiculos_capitulo, _obtener_texto_versiculos,
    parsear_referencia_biblica,
)
from ..constantes import LIBROS_BIBLIA as _LIBROS_BIBLIA
from ..datos import DatosLeccion
from ..generador import (
    sustituir_tags_documento,
    limpiar_tags_en_documento,
    expandir_contenido_en_documento,
    build_style_ref_map,
    limpiar_style_refs,
    borrar_primera_pagina,
)
from .formulario import FormularioLeccion
from .diseno_plantilla import DisenoPlantillaDialog
from ..plantilla_estilos import generar_plantilla_estilos
from ..estructura import (
    TAGS_ENCABEZADO, DIAS_LABEL, DIAS_ORDEN,
    DiaConfig, DIA_CONFIGS_DEFAULT,
    VERSION_ESTRUCTURA, migrar_dia_configs,
)


class ProgressDialog(tk.Toplevel):
    """Diálogo modal de progreso con barra determinada y estimación de tiempo."""

    def __init__(self, parent: tk.Misc, titulo: str, total_pasos: int):
        super().__init__(parent)
        self.transient(parent)
        self.grab_set()
        self.resizable(False, False)
        self.title(titulo)
        self.protocol("WM_DELETE_WINDOW", lambda: None)  # no cerrable

        self._total = max(total_pasos, 1)
        self._t0: float | None = None

        c = TEMAS['claro']
        self.configure(bg=c['bg'])

        frame = ttk.Frame(self, padding=24)
        frame.pack(fill="both", expand=True)

        ttk.Label(frame, text=titulo, style="Header.TLabel").pack(pady=(0, 10))

        self._lbl_msg = ttk.Label(frame, text="Iniciando…")
        self._lbl_msg.pack(pady=(0, 6))

        self._pbar = ttk.Progressbar(frame, length=440, mode='determinate', maximum=100)
        self._pbar.pack(pady=(0, 4))

        self._lbl_pct = ttk.Label(frame, text="0 %")
        self._lbl_pct.pack()

        self._lbl_tiempo = ttk.Label(frame, text="", foreground="gray")
        self._lbl_tiempo.pack(pady=(4, 0))

        self.update_idletasks()
        # Centrar sobre la ventana padre
        px, py = parent.winfo_rootx(), parent.winfo_rooty()
        pw, ph = parent.winfo_width(), parent.winfo_height()
        self.geometry(f"+{px + pw // 2 - 240}+{py + ph // 2 - 80}")

    def start(self) -> None:
        self._t0 = time.monotonic()

    def update_progress(self, paso: int, mensaje: str = "") -> None:
        pct = min(paso / self._total * 100, 100)
        self._pbar['value'] = pct
        self._lbl_pct.configure(text=f"{int(pct)} %")
        if mensaje:
            self._lbl_msg.configure(text=mensaje)
        if self._t0 and paso > 0:
            elapsed = time.monotonic() - self._t0
            restante = elapsed / paso * (self._total - paso)
            self._lbl_tiempo.configure(
                text=f"Tiempo restante aprox.: {max(0, int(restante))} s")
        self.update_idletasks()

    def cerrar(self) -> None:
        self.grab_release()
        self.destroy()


class GeneradorDocumentos:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("Generador de Documentos de Lecciones")
        self.root.geometry("1250x850")
        self.root.minsize(800, 600)
        self.idioma = 'es'
        self.tema = 'claro'
        self._i18n: list = []  # callables que actualizan texto al cambiar idioma
        self._configurar_estilos()
        # La rueda no debe cambiar el valor de un desplegable ya elegido.
        neutralizar_rueda(self.root)
        # ș y ț llegan como "?" con el teclado rumano en Tk 8.6 (ver teclado.py).
        instalar_correccion_teclado(self.root)

        self.titulo_leccion = tk.StringVar()
        self.trimestre = tk.StringVar()
        self.anio = tk.StringVar()
        self.num_lecciones = tk.StringVar(value="1")
        self.fecha_inicio = None

        self.plantilla_inicial_path = tk.StringVar()
        self.plantilla_repetida_path = tk.StringVar()
        self.directorio_salida_path = tk.StringVar()
        self.nombre_archivo_salida = tk.StringVar()
        self.plantilla_preguntas_path = tk.StringVar()
        self.plantilla_estilos_path = tk.StringVar()
        self.usar_plantilla_inicial = tk.BooleanVar(value=True)
        self.usar_plantilla_repetida = tk.BooleanVar(value=True)

        self.datos_lecciones: list[DatosLeccion] = []
        self.ventana_editor: tk.Toplevel | None = None

        self.pdf_entrada_path = tk.StringVar()

        self.config_file = "config.ini"
        self.cargar_configuracion()

        self.crear_menu()
        self.crear_interfaz()

    # ------------------------------------------------------------------ estilos

    def _configurar_estilos(self) -> None:
        style = ttk.Style(self.root)
        style.theme_use('clam')

        c = TEMAS[self.tema]
        BG     = c['bg']
        ACCENT = c['accent']
        DARK   = c['accent_dark']
        WHITE  = c['surface']
        TEXT   = c['fg']
        BORDER = c['border']
        SURF2  = c['surface2']

        self.root.configure(bg=BG)

        UI_FONT   = ("Segoe UI", 10)
        BOLD_FONT = ("Segoe UI", 10, "bold")

        style.configure(".", font=UI_FONT, background=BG, foreground=TEXT,
                        selectbackground=ACCENT, selectforeground=c['surface'])

        style.configure("TFrame", background=BG)
        style.configure("TLabel", background=BG, foreground=TEXT)
        style.configure("TLabelframe", background=BG, bordercolor=BORDER, relief="groove")
        style.configure("TLabelframe.Label", background=BG, foreground=TEXT, font=BOLD_FONT)

        style.configure("TNotebook", background=BG, tabmargins=[2, 4, 0, 0])
        style.configure("TNotebook.Tab", font=UI_FONT, padding=[14, 7],
                        background=c['tab_bg'], foreground=c['tab_fg'])
        style.map("TNotebook.Tab",
                  background=[("selected", WHITE), ("active", BG)],
                  foreground=[("selected", ACCENT), ("active", TEXT)])

        style.configure("TEntry", fieldbackground=WHITE, bordercolor=BORDER, padding=[4, 3])
        style.configure("TCombobox", fieldbackground=WHITE, arrowcolor=TEXT)
        style.map("TCombobox", fieldbackground=[("readonly", WHITE)])
        style.configure("TSpinbox", fieldbackground=WHITE, arrowcolor=TEXT)

        style.configure("TScrollbar", background=SURF2, troughcolor=BG,
                        borderwidth=0, arrowsize=13, relief="flat")
        style.map("TScrollbar", background=[("active", BORDER)])

        style.configure("TSeparator", background=BORDER)
        style.configure("TCheckbutton", background=BG, foreground=TEXT)
        style.map("TCheckbutton", background=[("active", BG)])

        style.configure("TButton", font=UI_FONT, padding=[8, 4],
                        background=SURF2, foreground=TEXT,
                        bordercolor=BORDER, relief="flat")
        style.map("TButton",
                  background=[("active", BORDER), ("pressed", "#94A3B8")])

        style.configure("Accent.TButton", font=BOLD_FONT, padding=[10, 5],
                        background=ACCENT, foreground=c['surface'],
                        bordercolor=ACCENT, relief="flat")
        style.map("Accent.TButton",
                  background=[("active", DARK), ("pressed", DARK)],
                  foreground=[("active", c['surface']), ("pressed", c['surface'])])

        style.configure("Leccion.TButton", anchor="w", padding=[10, 7],
                        background=SURF2, foreground=TEXT,
                        bordercolor=BORDER, relief="flat")
        style.map("Leccion.TButton",
                  background=[("active", BORDER), ("pressed", "#94A3B8")])

        style.configure("Header.TLabel", font=("Segoe UI", 13, "bold"), foreground=TEXT)
        style.configure("Subheader.TLabel", font=("Segoe UI", 11, "bold"), foreground=BORDER)

    # ------------------------------------------------------------------ i18n / tema

    def T(self, key: str) -> str:
        return _TEXTOS[self.idioma].get(key, key)

    def _aplicar_idioma(self) -> None:
        for fn in self._i18n:
            try:
                fn()
            except Exception:
                pass
        self.notebook.tab(self.frame_pdf, text=self.T('tab_pdf'))
        self.notebook.tab(self.frame_word, text=self.T('tab_word'))
        self.notebook.tab(self.frame_preguntas, text=self.T('tab_preguntas'))
        self.notebook.tab(self.frame_plantilla, text=self.T('tab_plantilla'))
        self.notebook.tab(self.frame_pdf_md, text=self.T('tab_pdf_md'))
        self.notebook.tab(self.frame_pdf_biblico, text=self.T('tab_pdf_biblico'))
        self.actualizar_lista_lecciones()
        self.actualizar_lista_preguntas()
        sel = self.listbox_preguntas.curselection()
        if sel:
            self.mostrar_editor_preguntas(sel[0])

    def _cambiar_idioma(self, lang: str) -> None:
        self.idioma = lang
        self._aplicar_idioma()

    def _cambiar_tema(self, tema: str) -> None:
        self.tema = tema
        self._configurar_estilos()
        c = TEMAS[tema]
        self.root.configure(bg=c['bg'])
        if hasattr(self, 'canvas_lista_lecciones'):
            self.canvas_lista_lecciones.configure(bg=c['bg'])
        if hasattr(self, 'listbox_preguntas'):
            self.listbox_preguntas.configure(
                bg=c['surface'], fg=c['fg'],
                selectbackground=c['accent'], selectforeground=c['surface'])
        if hasattr(self, 'lbl_cadenas'):
            self.lbl_cadenas.configure(background=c['surface2'])

    # ------------------------------------------------------------------ config

    def cargar_configuracion(self) -> None:
        config = configparser.ConfigParser()
        if os.path.exists(self.config_file):
            config.read(self.config_file)
            pl = config.get('Plantillas', 'inicial', fallback='')
            if pl:
                self.plantilla_inicial_path.set(pl)
            pr = config.get('Plantillas', 'repetida', fallback='')
            if pr:
                self.plantilla_repetida_path.set(pr)
            pp = config.get('Plantillas', 'preguntas', fallback='')
            if pp:
                self.plantilla_preguntas_path.set(pp)
            pe = config.get('Plantillas', 'estilos', fallback='')
            if pe:
                self.plantilla_estilos_path.set(pe)
            ds = config.get('General', 'directorio_salida', fallback='')
            if ds:
                self.directorio_salida_path.set(ds)
            ns = config.get('General', 'nombre_salida', fallback='')
            if ns:
                self.nombre_archivo_salida.set(ns)

    def guardar_configuracion(self) -> None:
        config = configparser.ConfigParser()
        config['Plantillas'] = {
            'inicial': self.plantilla_inicial_path.get(),
            'repetida': self.plantilla_repetida_path.get(),
            'preguntas': self.plantilla_preguntas_path.get(),
            'estilos': self.plantilla_estilos_path.get(),
        }
        config['General'] = {
            'directorio_salida': self.directorio_salida_path.get(),
            'nombre_salida': self.nombre_archivo_salida.get(),
        }
        with open(self.config_file, 'w') as f:
            config.write(f)

    # ------------------------------------------------------------------ menú

    def crear_menu(self) -> None:
        menubar = tk.Menu(self.root)
        self.root.config(menu=menubar)

        archivo_menu = tk.Menu(menubar, tearoff=0)
        menubar.add_cascade(label=self.T('menu_archivo'), menu=archivo_menu)
        archivo_menu.add_command(label=self.T('menu_nuevo'), command=self.nuevo_proyecto)
        archivo_menu.add_command(label=self.T('menu_abrir'), command=self.abrir_proyecto)
        archivo_menu.add_command(label=self.T('menu_guardar'), command=self.guardar_proyecto)
        archivo_menu.add_separator()
        archivo_menu.add_command(label=self.T('menu_salir'), command=self.root.quit)

        idioma_menu = tk.Menu(menubar, tearoff=0)
        menubar.add_cascade(label=self.T('menu_idioma'), menu=idioma_menu)
        idioma_menu.add_command(label=self.T('menu_espanol'), command=lambda: self._cambiar_idioma('es'))
        idioma_menu.add_command(label=self.T('menu_rumano'), command=lambda: self._cambiar_idioma('ro'))

        tema_menu = tk.Menu(menubar, tearoff=0)
        menubar.add_cascade(label=self.T('menu_tema'), menu=tema_menu)
        tema_menu.add_command(label=self.T('menu_claro'), command=lambda: self._cambiar_tema('claro'))
        tema_menu.add_command(label=self.T('menu_oscuro'), command=lambda: self._cambiar_tema('oscuro'))

    # ------------------------------------------------------------------ proyecto

    def nuevo_proyecto(self) -> None:
        if not messagebox.askyesno("Nuevo Proyecto",
                                   "¿Estás seguro? Se perderán los cambios no guardados."):
            return
        self.titulo_leccion.set("")
        self.trimestre.set("")
        self.anio.set("")
        self.num_lecciones.set("1")
        self.fecha_entry.set_date(datetime.now())
        self.nombre_archivo_salida.set("")
        self.datos_lecciones = []
        # Limpiar editor activo en tab 3
        for widget in self.frame_editor_preguntas.winfo_children():
            widget.destroy()
        self.actualizar_lista_lecciones()
        self.actualizar_lista_preguntas()
        self._actualizar_ui_plan()

    def guardar_proyecto(self) -> None:
        filename = filedialog.asksaveasfilename(
            defaultextension=".json", filetypes=[("Archivos JSON", "*.json")])
        if not filename:
            return

        datos_proyecto = {
            "version": VERSION_ESTRUCTURA,
            "titulo_leccion": self.titulo_leccion.get(),
            "trimestre": self.trimestre.get(),
            "anio": self.anio.get(),
            "num_lecciones": self.num_lecciones.get(),
            "fecha_inicio": self.fecha_entry.get_date().strftime("%Y-%m-%d")
                            if self.fecha_entry.get_date() else "",
            "plantilla_inicial": self.plantilla_inicial_path.get(),
            "plantilla_repetida": self.plantilla_repetida_path.get(),
            "directorio_salida": self.directorio_salida_path.get(),
            "nombre_archivo_salida": self.nombre_archivo_salida.get(),
            "usar_plantilla_inicial": self.usar_plantilla_inicial.get(),
            "usar_plantilla_repetida": self.usar_plantilla_repetida.get(),
            "lecciones": [l.to_dict() for l in self.datos_lecciones],
        }

        try:
            with open(filename, 'w', encoding='utf-8') as f:
                json.dump(datos_proyecto, f, indent=4, ensure_ascii=False)
            messagebox.showinfo("Éxito", "Proyecto guardado correctamente.")
        except Exception as e:
            messagebox.showerror("Error", f"No se pudo guardar el proyecto: {e}")

    def abrir_proyecto(self) -> None:
        filename = filedialog.askopenfilename(filetypes=[("Archivos JSON", "*.json")])
        if not filename:
            return
        if not messagebox.askyesno("Abrir Proyecto",
                                   "Se reemplazarán los datos actuales. ¿Continuar?"):
            return

        try:
            with open(filename, 'r', encoding='utf-8') as f:
                dp = json.load(f)

            self.titulo_leccion.set(dp.get("titulo_leccion", ""))
            self.trimestre.set(dp.get("trimestre", ""))
            self.anio.set(dp.get("anio", ""))
            self.num_lecciones.set(dp.get("num_lecciones", "1"))

            fecha_str = dp.get("fecha_inicio", "")
            if fecha_str:
                self.fecha_entry.set_date(datetime.strptime(fecha_str, "%Y-%m-%d"))

            self.plantilla_inicial_path.set(dp.get("plantilla_inicial", ""))
            self.plantilla_repetida_path.set(dp.get("plantilla_repetida", ""))
            self.directorio_salida_path.set(dp.get("directorio_salida", ""))
            self.nombre_archivo_salida.set(dp.get("nombre_archivo_salida", ""))
            self.usar_plantilla_inicial.set(dp.get("usar_plantilla_inicial", True))
            self.usar_plantilla_repetida.set(dp.get("usar_plantilla_repetida", True))

            # Proyectos anteriores no llevan versión: se asume la 1 y se migran
            # (p. ej. para habilitar el título del viernes).
            version = int(dp.get("version", 1))

            self.datos_lecciones = []
            for l_data in dp.get("lecciones", []):
                leccion = DatosLeccion()
                leccion.from_dict(l_data)
                migrar_dia_configs(leccion.dia_configs, version)
                self.datos_lecciones.append(leccion)

            self.actualizar_lista_lecciones()
            self.actualizar_lista_preguntas()
            self._actualizar_ui_plan()
            messagebox.showinfo("Éxito", "Proyecto cargado correctamente.")

        except Exception as e:
            messagebox.showerror("Error", f"No se pudo abrir el proyecto: {e}")

    # ------------------------------------------------------------------ interfaz principal

    def crear_interfaz(self) -> None:
        self.notebook = ttk.Notebook(self.root)
        self.notebook.pack(fill='both', expand=True, padx=10, pady=10)

        self.frame_pdf = ttk.Frame(self.notebook)
        self.notebook.add(self.frame_pdf, text=self.T('tab_pdf'))
        self.crear_interfaz_pdf(self.frame_pdf)

        self.frame_word = ttk.Frame(self.notebook)
        self.notebook.add(self.frame_word, text=self.T('tab_word'))
        self.crear_interfaz_word(self.frame_word)

        # Section 3: structure editor (was tab 4)
        self.frame_plantilla = ttk.Frame(self.notebook)
        self.notebook.add(self.frame_plantilla, text=self.T('tab_plantilla'))
        self.crear_interfaz_plantilla(self.frame_plantilla)

        # Section 4: content editor — paragraphs, conclusions, questions (was tab 3)
        self.frame_preguntas = ttk.Frame(self.notebook)
        self.notebook.add(self.frame_preguntas, text=self.T('tab_preguntas'))
        self.crear_interfaz_preguntas(self.frame_preguntas)

        self.frame_pdf_md = ttk.Frame(self.notebook)
        self.notebook.add(self.frame_pdf_md, text=self.T('tab_pdf_md'))
        self.crear_interfaz_pdf_md(self.frame_pdf_md)

        self.frame_pdf_biblico = ttk.Frame(self.notebook)
        self.notebook.add(self.frame_pdf_biblico, text=self.T('tab_pdf_biblico'))
        self.crear_interfaz_pdf_biblico(self.frame_pdf_biblico)

        self.notebook.select(self.frame_word)
        self.notebook.bind("<<NotebookTabChanged>>", self.on_tab_change)

    def on_tab_change(self, event) -> None:
        notebook = event.widget
        # Index 3 = Section 4 (content editor, was index 2 before tab reorder)
        if notebook.index(notebook.select()) == 3:
            self.actualizar_lista_preguntas()

    # ------------------------------------------------------------------ tab 1: PDF

    def crear_interfaz_pdf(self, parent) -> None:
        parent.columnconfigure(1, weight=1)

        lbl_header = ttk.Label(parent, text=self.T('pdf_titulo'), style="Header.TLabel")
        lbl_header.grid(row=0, column=0, columnspan=3, pady=20)
        self._i18n.append(lambda w=lbl_header, k='pdf_titulo': w.configure(text=self.T(k)))

        lbl_entrada = ttk.Label(parent, text=self.T('pdf_entrada'))
        lbl_entrada.grid(row=1, column=0, sticky="w", padx=10)
        self._i18n.append(lambda w=lbl_entrada, k='pdf_entrada': w.configure(text=self.T(k)))

        ttk.Entry(parent, textvariable=self.pdf_entrada_path, state='readonly').grid(
            row=1, column=1, sticky="ew", padx=5)

        btn_sel = ttk.Button(parent, text=self.T('btn_seleccionar'),
                             command=self.seleccionar_pdf_entrada)
        btn_sel.grid(row=1, column=2, padx=10)
        self._i18n.append(lambda w=btn_sel, k='btn_seleccionar': w.configure(text=self.T(k)))

        lbl_buscar = ttk.Label(parent, text=self.T('pdf_buscar'))
        lbl_buscar.grid(row=2, column=0, columnspan=3, sticky="w", padx=10, pady=(20, 5))
        self._i18n.append(lambda w=lbl_buscar, k='pdf_buscar': w.configure(text=self.T(k)))

        text_cadenas = "\n".join(f"- {s}" for s in CADENAS_PDF)
        self.lbl_cadenas = ttk.Label(parent, text=text_cadenas,
                                     background=TEMAS[self.tema]['surface2'],
                                     relief="groove", padding=10)
        self.lbl_cadenas.grid(row=3, column=0, columnspan=3, padx=20, sticky="ew")

        btn_filtrar = ttk.Button(parent, text=self.T('btn_filtrar'), style="Accent.TButton",
                                 command=self.filtrar_pdf)
        btn_filtrar.grid(row=4, column=0, columnspan=3, pady=30)
        self._i18n.append(lambda w=btn_filtrar, k='btn_filtrar': w.configure(text=self.T(k)))

    def seleccionar_pdf_entrada(self) -> None:
        f = filedialog.askopenfilename(filetypes=[("Archivos PDF", "*.pdf"), ("Todos", "*.*")])
        if f:
            self.pdf_entrada_path.set(f)

    def filtrar_pdf(self) -> None:
        input_path = self.pdf_entrada_path.get()
        if not input_path or not os.path.exists(input_path):
            messagebox.showerror("Error", "Seleccione un archivo PDF válido.")
            return

        output_path = filedialog.asksaveasfilename(
            defaultextension=".pdf",
            filetypes=[("Archivos PDF", "*.pdf")],
            initialfile=os.path.splitext(os.path.basename(input_path))[0] + "_Filtrado.pdf",
        )
        if not output_path:
            return

        try:
            reader = PdfReader(input_path)
            writer = PdfWriter()
            pages_kept = 0

            for page in reader.pages:
                text = page.extract_text()
                if text:
                    text = normalizar_diacriticos(text)
                if text and any(s in text for s in CADENAS_PDF_NORM):
                    writer.add_page(page)
                    pages_kept += 1

            if pages_kept > 0:
                with open(output_path, "wb") as f:
                    writer.write(f)
                messagebox.showinfo("Éxito",
                    f"Proceso completado.\nSe guardaron {pages_kept} páginas en:\n{output_path}")
            else:
                messagebox.showwarning("Aviso",
                    "No se encontraron páginas que coincidan con los criterios.")
        except Exception as e:
            messagebox.showerror("Error", f"Ocurrió un error al procesar el PDF:\n{e}")

    # ------------------------------------------------------------------ tab 2: Word

    def crear_interfaz_word(self, parent) -> None:
        parent.columnconfigure(1, weight=1)

        def _lbl(key, row):
            w = ttk.Label(parent, text=self.T(key))
            w.grid(row=row, column=0, sticky="w", pady=5)
            self._i18n.append(lambda ww=w, k=key: ww.configure(text=self.T(k)))
            return w

        _lbl('titulo_leccion', 0)
        ttk.Entry(parent, textvariable=self.titulo_leccion).grid(row=0, column=1, sticky="ew", pady=5)

        _lbl('trimestre', 1)
        ttk.Entry(parent, textvariable=self.trimestre).grid(row=1, column=1, sticky="ew", pady=5)

        _lbl('anio', 2)
        ttk.Entry(parent, textvariable=self.anio).grid(row=2, column=1, sticky="ew", pady=5)

        _lbl('num_lecciones', 3)
        num_entry = ttk.Spinbox(parent, textvariable=self.num_lecciones, from_=1, to=52, width=5,
                                command=self.actualizar_lista_lecciones)
        num_entry.grid(row=3, column=1, sticky="w", pady=5)
        num_entry.bind('<KeyRelease>', self.actualizar_lista_lecciones)

        _lbl('fecha_inicio', 4)
        self.fecha_entry = DateEntry(parent, width=20, background='darkblue',
                                     foreground='white', borderwidth=2, date_pattern='dd/mm/yyyy')
        self.fecha_entry.grid(row=4, column=1, sticky="w", pady=5)
        self.fecha_entry.bind("<<DateEntrySelected>>", self.actualizar_lista_lecciones)

        ttk.Separator(parent, orient=tk.HORIZONTAL).grid(
            row=5, column=0, columnspan=2, sticky="ew", pady=10)

        # Plantilla Lectiune
        lbl_plect = ttk.Label(parent, text=self.T('plantilla_lectiune'))
        lbl_plect.grid(row=6, column=0, sticky="w")
        self._i18n.append(lambda w=lbl_plect, k='plantilla_lectiune': w.configure(text=self.T(k)))
        f1 = ttk.Frame(parent)
        f1.grid(row=6, column=1, sticky="ew")
        ttk.Checkbutton(f1, variable=self.usar_plantilla_inicial).pack(side="left")
        ttk.Entry(f1, textvariable=self.plantilla_inicial_path, state='readonly').pack(
            side="left", fill="x", expand=True, padx=5)
        ttk.Button(f1, text="...", width=3, command=self.seleccionar_plantilla_inicial).pack(side="left")

        # Plantilla Studiu
        lbl_pstud = ttk.Label(parent, text=self.T('plantilla_studiu'))
        lbl_pstud.grid(row=7, column=0, sticky="w")
        self._i18n.append(lambda w=lbl_pstud, k='plantilla_studiu': w.configure(text=self.T(k)))
        f2 = ttk.Frame(parent)
        f2.grid(row=7, column=1, sticky="ew")
        ttk.Checkbutton(f2, variable=self.usar_plantilla_repetida).pack(side="left")
        ttk.Entry(f2, textvariable=self.plantilla_repetida_path, state='readonly').pack(
            side="left", fill="x", expand=True, padx=5)
        ttk.Button(f2, text="...", width=3, command=self.seleccionar_plantilla_repetida).pack(side="left")

        # Directorio salida
        lbl_dir = ttk.Label(parent, text=self.T('dir_salida'))
        lbl_dir.grid(row=8, column=0, sticky="w")
        self._i18n.append(lambda w=lbl_dir, k='dir_salida': w.configure(text=self.T(k)))
        f3 = ttk.Frame(parent)
        f3.grid(row=8, column=1, sticky="ew")
        ttk.Entry(f3, textvariable=self.directorio_salida_path, state='readonly').pack(
            side="left", fill="x", expand=True)
        ttk.Button(f3, text="...", width=3, command=self.seleccionar_directorio_salida).pack(
            side="left", padx=5)

        # Nombre archivo
        lbl_nom = ttk.Label(parent, text=self.T('nombre_archivo'))
        lbl_nom.grid(row=9, column=0, sticky="w", pady=5)
        self._i18n.append(lambda w=lbl_nom, k='nombre_archivo': w.configure(text=self.T(k)))
        ttk.Entry(parent, textvariable=self.nombre_archivo_salida).grid(
            row=9, column=1, sticky="ew", pady=5)

        # Lista de lecciones
        lbl_lecc = ttk.Label(parent, text=self.T('lecciones_lbl'))
        lbl_lecc.grid(row=10, column=0, columnspan=2, sticky="w", pady=(10, 5))
        self._i18n.append(lambda w=lbl_lecc, k='lecciones_lbl': w.configure(text=self.T(k)))

        self.canvas_lista_lecciones = tk.Canvas(parent, bg=TEMAS[self.tema]['bg'],
                                                 highlightthickness=0)
        scrollbar = ttk.Scrollbar(parent, orient="vertical",
                                  command=self.canvas_lista_lecciones.yview)
        self.frame_lista_lecciones = ttk.Frame(self.canvas_lista_lecciones)

        self.frame_lista_lecciones.bind(
            "<Configure>",
            lambda e: self.canvas_lista_lecciones.configure(
                scrollregion=self.canvas_lista_lecciones.bbox("all"))
        )

        _win_id = self.canvas_lista_lecciones.create_window(
            (0, 0), window=self.frame_lista_lecciones, anchor="nw")
        self.canvas_lista_lecciones.configure(yscrollcommand=scrollbar.set)
        self.canvas_lista_lecciones.bind(
            "<Configure>",
            lambda e: self.canvas_lista_lecciones.itemconfig(_win_id, width=e.width))

        self.canvas_lista_lecciones.grid(row=11, column=0, columnspan=2, sticky="nsew")
        scrollbar.grid(row=11, column=2, sticky="ns")
        parent.rowconfigure(11, weight=1)

        def _on_mousewheel_main(event):
            self.canvas_lista_lecciones.yview_scroll(int(-1 * (event.delta / 120)), "units")

        self.frame_lista_lecciones.bind(
            '<Enter>',
            lambda e: self.canvas_lista_lecciones.bind_all("<MouseWheel>", _on_mousewheel_main))
        self.frame_lista_lecciones.bind(
            '<Leave>',
            lambda e: self.canvas_lista_lecciones.unbind_all("<MouseWheel>"))

        # Botones
        frame_botones = ttk.Frame(parent)
        frame_botones.grid(row=12, column=0, columnspan=2, pady=20)

        btn_prueba = ttk.Button(frame_botones, text=self.T('btn_prueba'),
                                command=self.rellenar_datos_prueba)
        btn_prueba.pack(side="left", padx=10)
        self._i18n.append(lambda w=btn_prueba, k='btn_prueba': w.configure(text=self.T(k)))

        btn_gen = ttk.Button(frame_botones, text=self.T('btn_generar'),
                             style="Accent.TButton", command=self.generar_documento)
        btn_gen.pack(side="left", padx=10)
        self._i18n.append(lambda w=btn_gen, k='btn_generar': w.configure(text=self.T(k)))

    def seleccionar_plantilla_inicial(self) -> None:
        f = filedialog.askopenfilename(filetypes=[("Word", "*.docx")])
        if f:
            self.plantilla_inicial_path.set(f)

    def seleccionar_plantilla_repetida(self) -> None:
        f = filedialog.askopenfilename(filetypes=[("Word", "*.docx")])
        if f:
            self.plantilla_repetida_path.set(f)

    def seleccionar_directorio_salida(self) -> None:
        d = filedialog.askdirectory()
        if d:
            self.directorio_salida_path.set(d)

    def actualizar_lista_lecciones(self, event=None) -> None:
        try:
            num = int(self.num_lecciones.get())
        except ValueError:
            return

        fecha_inicio = self.fecha_entry.get_date()
        if not fecha_inicio:
            return

        while len(self.datos_lecciones) < num:
            self.datos_lecciones.append(DatosLeccion())
        while len(self.datos_lecciones) > num:
            self.datos_lecciones.pop()

        for widget in self.frame_lista_lecciones.winfo_children():
            widget.destroy()

        fecha_actual = self.ajustar_a_sabado(fecha_inicio)

        for i in range(num):
            fecha_fin = fecha_actual + timedelta(days=6)
            texto_fecha = (
                f"{self.obtener_fecha_rumano(fecha_actual)} – "
                f"{self.obtener_fecha_rumano(fecha_fin)}"
            )
            btn = ttk.Button(
                self.frame_lista_lecciones,
                text=f"{self.T('btn_editar_leccion')} {i + 1} ({texto_fecha})",
                style="Leccion.TButton",
                command=lambda idx=i: self.abrir_editor_leccion(idx),
            )
            btn.pack(fill="x", pady=2, padx=5)
            fecha_actual += timedelta(days=7)

        self.canvas_lista_lecciones.after(
            0, lambda: self.canvas_lista_lecciones.after(
                0, lambda: self.canvas_lista_lecciones.yview_moveto(0)))

    def ajustar_a_sabado(self, fecha):
        dias_diferencia = (fecha.weekday() - 5) % 7
        return fecha - timedelta(days=dias_diferencia)

    def calcular_fechas_semana(self, fecha_inicio_trimestre, indice_leccion: int) -> list:
        fecha_base = self.ajustar_a_sabado(fecha_inicio_trimestre)
        inicio_leccion = fecha_base + timedelta(weeks=indice_leccion)
        return [inicio_leccion + timedelta(days=i) for i in range(7)]

    def obtener_fecha_rumano(self, fecha) -> str:
        mes = MESES_RUMANO[fecha.month]
        return f"{fecha.day:02d} {mes}"

    def abrir_editor_leccion(self, indice: int) -> None:
        if self.ventana_editor is not None and self.ventana_editor.winfo_exists():
            self.ventana_editor.destroy()
        fecha_inicio = self.fecha_entry.get_date()
        fechas = self.calcular_fechas_semana(fecha_inicio, indice)
        self.ventana_editor = FormularioLeccion(
            self.root, indice + 1, self.datos_lecciones[indice], fechas, self)

    def rellenar_datos_prueba(self) -> None:
        for datos in self.datos_lecciones:
            if not datos.titulo_estudio.get():
                datos.titulo_estudio.set("Título Estudio Prueba")
            if not datos.versiculo.get():
                datos.versiculo.set("Versículo Prueba")
            if not datos.referencia.get():
                datos.referencia.set("Ref 1:1")
            if not datos.texto_sabado.get():
                datos.texto_sabado.set("Texto Sábado Prueba " * 5)
            if not datos.texto_viernes.get():
                datos.texto_viernes.set("Texto Viernes Prueba " * 5)
            for i in range(5):
                if not datos.preguntas[i].get():
                    datos.preguntas[i].set(f"Pregunta viernes {i + 1}")
            for dia in ("Domingo", "Lunes", "Martes", "Miercoles", "Jueves"):
                d = datos.dias_semana[dia]
                if not d["titulo"].get():
                    d["titulo"].set(f"Título {dia}")
                if not d["texto1"].get():
                    d["texto1"].set(f"Texto 1 {dia} " * 3)
                if not d["texto2"].get():
                    d["texto2"].set(f"Texto 2 {dia} " * 2)
                if not d["conclusion"].get():
                    d["conclusion"].set(f"Conclusión {dia}")
        messagebox.showinfo("Info", "Datos de prueba cargados en las lecciones existentes.")

    def rellenar_datos_prueba_contenido(self) -> None:
        """Fill Section 4 content fields (texto, conclusión, pregunta) with test data.

        Texto tags que son slot bíblico (hijos de un bloque pregunta o
        conclusion) se omiten — su contenido debe venir de la búsqueda
        bíblica (libro/capítulo/rango), no de texto de relleno.
        """
        if not self.datos_lecciones:
            messagebox.showwarning("Aviso", "No hay lecciones. Créalas en la Sección 2.")
            return

        def _bib_slot_tags(cfg, dia: str) -> set:
            """Texto tags que viven dentro de un bloque pregunta/conclusion."""
            bib: set = set()
            if not cfg.bloques:
                return bib
            txt_idx = 1
            for bloque in cfg.bloques:
                tipo  = bloque.get("tipo")
                num_t = int(bloque.get("num_textos", 0))
                if tipo == "texto":
                    txt_idx += 1
                elif tipo in ("pregunta", "conclusion"):
                    for _ in range(num_t):
                        bib.add(f"texto{dia}{txt_idx}")
                        txt_idx += 1
            return bib

        for lec_idx, datos in enumerate(self.datos_lecciones):
            for dia in DIAS_ORDEN:
                cfg = datos.dia_configs.get(dia)
                if not cfg:
                    continue
                dia_label = DIAS_LABEL.get(dia, dia)
                bib_slots = _bib_slot_tags(cfg, dia)
                for tag in cfg.tags(dia):
                    is_content = (
                        tag.startswith("texto") or
                        tag.startswith("conclusion") or
                        tag.startswith("pregunta")
                    )
                    if not is_content:
                        continue
                    # Skip texto slots reservados para referencia/versículos
                    if tag in bib_slots:
                        continue
                    if tag not in datos.campos_plan:
                        datos.campos_plan[tag] = tk.StringVar()
                    # Only fill if currently empty
                    if datos.campos_plan[tag].get():
                        continue
                    if tag.startswith("texto"):
                        suffix = tag[len(f"texto{dia}"):]
                        datos.campos_plan[tag].set(
                            f"Texto {suffix} — {dia_label} (prueba). " * 4
                        )
                    elif tag.startswith("conclusion"):
                        datos.campos_plan[tag].set(
                            f"Conclusión — {dia_label} (prueba)."
                        )
                    elif tag.startswith("preguntaDiaria"):
                        n = tag[len("preguntaDiaria"):]
                        datos.campos_plan[tag].set(
                            f"Pregunta diaria {n} — {dia_label} (prueba)"
                        )
                    elif tag.startswith("pregunta"):
                        suffix = tag[len(f"pregunta{dia}"):]
                        datos.campos_plan[tag].set(
                            f"Pregunta {suffix} — {dia_label} (prueba)"
                        )

        # Refresh the currently displayed lesson editor if one is selected
        sel = self.listbox_preguntas.curselection()
        if sel:
            self.mostrar_editor_preguntas(sel[0])

        messagebox.showinfo("Info", "Datos de prueba de contenido cargados.")

    # ------------------------------------------------------------------ tab 4: Diseño de Plantilla

    def crear_interfaz_plantilla(self, parent) -> None:
        parent.columnconfigure(0, weight=1)
        parent.rowconfigure(4, weight=1)

        ttk.Label(parent, text="3 — Diseño de Estructura por Lección",
                  style="Header.TLabel").grid(row=0, column=0, pady=18)

        self._lbl_plan_status = ttk.Label(
            parent,
            text="Sin lecciones — créalas en la pestaña Word",
        )
        self._lbl_plan_status.grid(row=1, column=0, pady=4)

        btn_frame = ttk.Frame(parent)
        btn_frame.grid(row=2, column=0, pady=14)

        ttk.Button(btn_frame, text="Abrir diseñador de estructura",
                   style="Accent.TButton",
                   command=self._abrir_diseno_plantilla).pack(side="left", padx=8)
        ttk.Button(btn_frame, text="Restablecer estructura predeterminada",
                   command=self._usar_plan_default).pack(side="left", padx=8)

        ttk.Label(parent, text="Estructura lección 1 (ejemplo):",
                  style="Subheader.TLabel").grid(row=3, column=0, sticky="w", padx=22, pady=(8, 2))

        c = TEMAS[self.tema]
        self._plan_preview_text = tk.Text(
            parent, height=18, wrap="none",
            font=("Consolas", 9),
            bg=c.get('surface', '#FFFFFF'), fg=c['fg'],
            relief="flat", borderwidth=1,
            state="disabled",
        )
        sb_plan = ttk.Scrollbar(parent, orient="vertical",
                                command=self._plan_preview_text.yview)
        self._plan_preview_text.configure(yscrollcommand=sb_plan.set)
        self._plan_preview_text.grid(row=4, column=0, padx=20, sticky="nsew")
        sb_plan.grid(row=4, column=1, sticky="ns")

    def _abrir_diseno_plantilla(self) -> None:
        if not self.datos_lecciones:
            messagebox.showwarning(
                "Sin lecciones",
                "Crea primero las lecciones en la pestaña Word (campo 'Número de lecciones').",
            )
            return
        DisenoPlantillaDialog(
            self.root, self.datos_lecciones, self._on_diseno_aplicado, self)

    def _on_diseno_aplicado(self) -> None:
        self._actualizar_ui_plan()

    def _usar_plan_default(self) -> None:
        """Reset all lessons to default DiaConfig per day."""
        for datos in self.datos_lecciones:
            datos.dia_configs = {
                d: DiaConfig(**DIA_CONFIGS_DEFAULT[d].to_dict())
                for d in DIAS_ORDEN
            }
        self._actualizar_ui_plan()

    def _borrar_plan(self) -> None:
        """Not applicable in per-lesson model — kept for UI compat."""
        self._actualizar_ui_plan()

    def _actualizar_ui_plan(self) -> None:
        if not hasattr(self, '_lbl_plan_status'):
            return
        n = len(self.datos_lecciones)
        if n:
            self._lbl_plan_status.configure(
                text=f"{n} lección(es) configuradas — "
                     "abre el diseñador para editar la estructura por lección")
        else:
            self._lbl_plan_status.configure(
                text="Sin lecciones — créalas en la pestaña Word")

        if not hasattr(self, '_plan_preview_text'):
            return

        lines: list[str] = []
        if self.datos_lecciones:
            datos0 = self.datos_lecciones[0]
            lines.append("── Lección 1 — estructura ejemplo ──────────────────")
            lines.append("")
            for dia in DIAS_ORDEN:
                cfg   = datos0.dia_configs.get(dia)
                label = DIAS_LABEL.get(dia, dia)
                lines.append(f"── {label.upper()} ──────────────────")
                if cfg:
                    for t in cfg.tags(dia):
                        lines.append(f"  <{t}>")
                else:
                    lines.append("  (sin secciones)")
                lines.append("")
            lines.append("── NOTAS ──────────────────")
            lines.append("  Textos bíblicos asociados a preguntas/conclusiones:")
            lines.append("  cada <texto{Dia}{N}> se expande a referencia + versículos")
            lines.append("  cuando se rellena su búsqueda bíblica en la Sección 4.")
        else:
            lines.append("(Sin lecciones)")

        self._plan_preview_text.configure(state="normal")
        self._plan_preview_text.delete("1.0", "end")
        self._plan_preview_text.insert("1.0", "\n".join(lines))
        self._plan_preview_text.configure(state="disabled")

    # ------------------------------------------------------------------ tab 4: Contenido (was tab 3)

    def crear_interfaz_preguntas(self, parent) -> None:
        parent.columnconfigure(0, weight=1)
        parent.rowconfigure(2, weight=1)

        # Fila archivo entrada
        f_in = ttk.Frame(parent)
        f_in.grid(row=0, column=0, sticky="ew", padx=10, pady=(10, 4))
        lbl_arch = ttk.Label(f_in, text=self.T('archivo_word'), width=20, anchor="w")
        lbl_arch.pack(side="left")
        self._i18n.append(lambda w=lbl_arch, k='archivo_word': w.configure(text=self.T(k)))
        ttk.Entry(f_in, textvariable=self.plantilla_preguntas_path, state='readonly').pack(
            side="left", fill="x", expand=True, padx=5)
        btn_sel_p = ttk.Button(f_in, text=self.T('btn_seleccionar'),
                               command=self.seleccionar_plantilla_preguntas)
        btn_sel_p.pack(side="left")
        self._i18n.append(lambda w=btn_sel_p, k='btn_seleccionar': w.configure(text=self.T(k)))

        # Fila plantilla de estilos
        f_est = ttk.Frame(parent)
        f_est.grid(row=1, column=0, sticky="ew", padx=10, pady=(0, 8))
        ttk.Label(f_est, text="Plantilla de estilos:", width=20, anchor="w").pack(side="left")
        ttk.Entry(f_est, textvariable=self.plantilla_estilos_path, state='readonly').pack(
            side="left", fill="x", expand=True, padx=5)
        ttk.Button(f_est, text="Examinar",
                   command=self.seleccionar_plantilla_estilos).pack(side="left")
        ttk.Button(f_est, text="Generar plantilla",
                   command=self.generar_plantilla_estilos).pack(side="left", padx=(4, 0))

        # Split view
        paned = tk.PanedWindow(parent, orient=tk.HORIZONTAL)
        paned.grid(row=2, column=0, sticky="nsew", padx=10, pady=5)

        # Lista izquierda
        frame_left = ttk.Frame(paned)
        paned.add(frame_left, width=200)

        lbl_sel = ttk.Label(frame_left, text=self.T('sel_leccion'))
        lbl_sel.pack(pady=5)
        self._i18n.append(lambda w=lbl_sel, k='sel_leccion': w.configure(text=self.T(k)))

        c = TEMAS[self.tema]
        self.listbox_preguntas = tk.Listbox(
            frame_left, font=("Segoe UI", 10),
            bg=c['surface'], fg=c['fg'],
            selectbackground=c['accent'], selectforeground=c['surface'],
            relief="flat", borderwidth=1,
            highlightthickness=1, highlightbackground=c['border'],
            activestyle="none",
        )
        self.listbox_preguntas.pack(fill="both", expand=True)
        self.listbox_preguntas.bind('<<ListboxSelect>>', self.on_select_leccion_preguntas)

        # Editor derecho
        self.frame_editor_preguntas = ttk.Frame(paned)
        paned.add(self.frame_editor_preguntas)

        # Botones inferiores
        frame_bot4 = ttk.Frame(parent)
        frame_bot4.grid(row=3, column=0, pady=20)

        btn_prueba4 = ttk.Button(frame_bot4, text=self.T('btn_prueba'),
                                 command=self.rellenar_datos_prueba_contenido)
        btn_prueba4.pack(side="left", padx=10)
        self._i18n.append(lambda w=btn_prueba4, k='btn_prueba': w.configure(text=self.T(k)))

        btn_gen_fin = ttk.Button(frame_bot4, text=self.T('btn_generar_final'),
                                 style="Accent.TButton",
                                 command=self.generar_documento_preguntas)
        btn_gen_fin.pack(side="left", padx=10)
        self._i18n.append(lambda w=btn_gen_fin, k='btn_generar_final': w.configure(text=self.T(k)))

    def seleccionar_plantilla_preguntas(self) -> None:
        f = filedialog.askopenfilename(filetypes=[("Word", "*.docx")])
        if f:
            self.plantilla_preguntas_path.set(f)

    def seleccionar_plantilla_estilos(self) -> None:
        f = filedialog.askopenfilename(filetypes=[("Word", "*.docx")])
        if f:
            self.plantilla_estilos_path.set(f)
            self.guardar_configuracion()

    def generar_plantilla_estilos(self) -> None:
        ruta = filedialog.asksaveasfilename(
            title="Generar plantilla de estilos",
            defaultextension=".docx",
            filetypes=[("Word", "*.docx")],
            initialfile="plantillaEstilos.docx",
        )
        if not ruta:
            return
        try:
            generar_plantilla_estilos(ruta)
            self.plantilla_estilos_path.set(ruta)
            self.guardar_configuracion()
            messagebox.showinfo(
                "Plantilla creada",
                f"Plantilla de estilos generada:\n{ruta}\n\n"
                "Abre el archivo, aplica los formatos deseados a cada "
                "<_ref_tipo> y guárdalo.",
            )
        except Exception as exc:
            messagebox.showerror("Error", str(exc))

    def actualizar_lista_preguntas(self) -> None:
        self.listbox_preguntas.delete(0, tk.END)
        for i in range(len(self.datos_lecciones)):
            self.listbox_preguntas.insert(tk.END, f"{self.T('leccion_item')} {i + 1}")

    def on_select_leccion_preguntas(self, event) -> None:
        # Debounce: cancel any pending load triggered by a previous movement so
        # only the selection that stays stable for 150 ms actually loads.
        if hasattr(self, '_select_job') and self._select_job:
            self.root.after_cancel(self._select_job)
        self._select_job = self.root.after(150, self._cargar_leccion_seleccionada)

    def _cargar_leccion_seleccionada(self) -> None:
        self._select_job = None
        selection = self.listbox_preguntas.curselection()
        if not selection:
            return
        self.mostrar_editor_preguntas(selection[0])

    def mostrar_editor_preguntas(self, index: int) -> None:
        for widget in self.frame_editor_preguntas.winfo_children():
            widget.destroy()

        datos = self.datos_lecciones[index]

        c = TEMAS[self.tema]
        canvas = tk.Canvas(self.frame_editor_preguntas, bg=c['bg'], highlightthickness=0)
        scrollbar = ttk.Scrollbar(self.frame_editor_preguntas, orient="vertical",
                                  command=canvas.yview)
        frame_scroll = ttk.Frame(canvas)

        frame_scroll.bind(
            "<Configure>",
            lambda e: canvas.configure(scrollregion=canvas.bbox("all")))
        canvas.create_window((0, 0), window=frame_scroll, anchor="nw")
        canvas.configure(yscrollcommand=scrollbar.set)

        def _on_mousewheel(event):
            canvas.yview_scroll(int(-1 * (event.delta / 120)), "units")

        canvas.bind_all("<MouseWheel>", _on_mousewheel)

        canvas.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")

        ttk.Label(
            frame_scroll,
            text=f"Contenido — Lección {index + 1}",
            style="Subheader.TLabel",
        ).pack(pady=(10, 4))

        # Las preguntas de estudio se numeran de corrido en toda la lección
        # (domingo 1 → 1; lunes 2 → 2 y 3; …), igual que en el documento
        # original y que en el volcado final.
        contador_preg = {"n": 0}

        has_content = False
        for dia in DIAS_ORDEN:
            cfg_obj = datos.dia_configs.get(dia)
            if not cfg_obj:
                continue
            if not self._dia_tiene_contenido(cfg_obj, dia):
                continue
            has_content = True

            dia_label = DIAS_LABEL.get(dia, dia)
            lf = ttk.LabelFrame(frame_scroll, text=dia_label, padding=5)
            lf.pack(fill="x", padx=10, pady=3)
            self._render_dia(lf, datos, dia, cfg_obj, canvas, contador_preg)

        if not has_content:
            ttk.Label(
                frame_scroll,
                text="(Sin contenido configurable — define la estructura en la Sección 3)",
                foreground="gray",
            ).pack(padx=10, pady=6)

        canvas.after(0, lambda: canvas.after(0, lambda: canvas.yview_moveto(0)))

    # ── Section 4 helpers ──────────────────────────────────────────────────

    def _dia_tiene_contenido(self, cfg, dia: str) -> bool:
        """Whether a día has any tags editable in Section 4.

        Excludes tags already covered by Section 2 (FormularioLeccion):
        título del día, versiculoLeccion, referencia.
        """
        tags = cfg.tags(dia)
        return any(
            t.startswith(("texto", "conclusion", "pregunta"))
            for t in tags
        )

    def _render_dia(self, parent, datos, dia: str, cfg, canvas,
                    contador_preg: dict | None = None) -> None:
        """Render Section-4 content widgets for one día, walking bloques in order.

        Tag indices mirror ``DiaConfig._default_tags`` so the rendered tags
        match exactly what the generator expects.  Título de día,
        versiculoLeccion y referencia se omiten: ya se editan en Sección 2.

        ``contador_preg`` lleva la numeración de preguntas de estudio a lo
        largo de toda la lección (``{"n": 0}``); se comparte entre los días.
        """
        c = TEMAS[self.tema]
        if contador_preg is None:
            contador_preg = {"n": 0}

        # ── Bloques walk ──────────────────────────────────────────────────
        bloques = cfg.bloques
        if not bloques:
            # Fallback: emit from num_parrafos / num_preguntas / tiene_conclusion
            for i in range(1, cfg.num_parrafos + 1):
                self._render_text_simple(parent, datos, dia, f"texto{dia}{i}", cfg)
            if cfg.tiene_conclusion:
                self._render_text_simple(parent, datos, dia, f"conclusion{dia}", cfg)
            for i in range(1, cfg.num_preguntas + 1):
                tag = f"preguntaDiaria{i}" if dia == "Viernes" else f"pregunta{dia}{i}"
                self._render_pregunta_entry(parent, datos, dia, tag, cfg,
                                             contador_preg)
            return

        preg_idx = 1
        txt_idx  = 1
        for bloque in bloques:
            tipo  = bloque.get("tipo")
            num_t = int(bloque.get("num_textos", 0))
            if tipo == "texto":
                self._render_text_simple(parent, datos, dia,
                                          f"texto{dia}{txt_idx}", cfg)
                txt_idx += 1
            elif tipo == "pregunta":
                tag = (f"preguntaDiaria{preg_idx}" if dia == "Viernes"
                       else f"pregunta{dia}{preg_idx}")
                self._render_pregunta_entry(parent, datos, dia, tag, cfg,
                                             contador_preg)
                preg_idx += 1
                tags_bib = [f"texto{dia}{txt_idx + k}" for k in range(num_t)]
                txt_idx += num_t
                self._render_grupo_biblico(parent, datos, tags_bib, canvas)
            elif tipo == "conclusion":
                self._render_text_simple(parent, datos, dia,
                                          f"conclusion{dia}", cfg)
                tags_bib = [f"texto{dia}{txt_idx + k}" for k in range(num_t)]
                txt_idx += num_t
                self._render_grupo_biblico(parent, datos, tags_bib, canvas)

        # Viernes fixed daily questions after bloques
        if dia == "Viernes" and cfg.num_preguntas > 0:
            for i in range(1, cfg.num_preguntas + 1):
                self._render_pregunta_entry(parent, datos, dia,
                                             f"preguntaDiaria{i}", cfg,
                                             contador_preg)

    def _render_text_simple(self, parent, datos, dia: str, tag: str, cfg) -> None:
        """Plain multi-line Text widget bound to campos_plan[tag]."""
        c = TEMAS[self.tema]
        if tag not in datos.campos_plan:
            datos.campos_plan[tag] = tk.StringVar()
        var = datos.campos_plan[tag]
        etiqueta = cfg.etiqueta_tag(tag, dia)

        row = ttk.Frame(parent)
        row.pack(fill="x", padx=5, pady=2)
        ttk.Label(row, text=etiqueta, width=22, anchor="nw").pack(
            side="left", anchor="n")
        tw = tk.Text(
            row, height=3, font=("Segoe UI", 10),
            bg=c['surface'], relief="flat",
            borderwidth=1, highlightthickness=1,
            highlightbackground=c['border'], fg=c['fg'],
        )
        tw.pack(side="left", fill="x", expand=True)
        val_txt = var.get()
        if val_txt:
            tw.insert("1.0", val_txt)

        def _on_mod(e, t=tw, v=var):
            t.edit_modified(False)
            v.set(t.get("1.0", "end-1c"))

        tw.bind("<<Modified>>", _on_mod)

    def _render_pregunta_entry(self, parent, datos, dia: str, tag: str, cfg,
                               contador_preg: dict | None = None) -> None:
        """Single-line Entry for a pregunta title bound to campos_plan[tag]."""
        if tag not in datos.campos_plan:
            datos.campos_plan[tag] = tk.StringVar()
        var = datos.campos_plan[tag]

        # Preguntas de estudio: numeración corrida en toda la lección, la
        # misma que se vuelca al documento. Las preguntas diarias del viernes
        # van aparte y conservan su propia numeración.
        if contador_preg is not None and not tag.startswith("preguntaDiaria"):
            contador_preg["n"] += 1
            etiqueta = f"Pregunta {contador_preg['n']} — {DIAS_LABEL.get(dia, dia)}"
        else:
            etiqueta = cfg.etiqueta_tag(tag, dia)

        row = ttk.Frame(parent)
        row.pack(fill="x", padx=5, pady=2)
        ttk.Label(row, text=etiqueta, width=22, anchor="w").pack(side="left")
        ttk.Entry(row, textvariable=var).pack(side="left", fill="x", expand=True)

    def _render_grupo_biblico(self, parent, datos, tags: list, canvas) -> None:
        """Textos bíblicos de una pregunta/conclusión, plegados bajo ella.

        Los bloques se construyen la primera vez que se despliegan: así el
        formulario arranca compacto y solo se monta lo que se va a rellenar.
        """
        if not tags:
            return

        cont = ttk.Frame(parent)
        cont.pack(fill="x", padx=20, pady=(0, 2))
        cuerpo = ttk.Frame(cont)
        estado = {"abierto": False, "creado": False}

        btn = ttk.Button(cont, text="")
        btn.pack(anchor="w")

        def _resumen() -> str:
            con_texto = sum(
                1 for t in tags
                if datos.textos_biblicos.get(t, {}).get('texto') is not None
                and datos.textos_biblicos[t]['texto'].get().strip()
            )
            flecha = "▾" if estado["abierto"] else "▸"
            sufijo = f" — {con_texto} con texto" if con_texto else ""
            return f"{flecha} Textos bíblicos ({len(tags)}){sufijo}"

        def _toggle():
            estado["abierto"] = not estado["abierto"]
            if estado["abierto"]:
                if not estado["creado"]:
                    for t in tags:
                        self._render_bloque_biblico(cuerpo, datos, t, canvas)
                    estado["creado"] = True
                cuerpo.pack(fill="x")
            else:
                cuerpo.pack_forget()
            btn.configure(text=_resumen())

        btn.configure(text=_resumen(), command=_toggle)

    def _render_bloque_biblico(self, parent, datos, tag: str, canvas) -> None:
        """Bible-search block bound to datos.textos_biblicos[tag]."""
        c = TEMAS[self.tema]
        if tag not in datos.textos_biblicos:
            datos.textos_biblicos[tag] = {
                k: tk.StringVar() for k in ('libro', 'capitulo', 'rango', 'texto')
            }
        v = datos.textos_biblicos[tag]
        if not v['capitulo'].get():
            v['capitulo'].set("1")

        lf = ttk.LabelFrame(parent, text=f"Texto bíblico — <{tag}>")
        lf.pack(fill="x", padx=20, pady=3)

        # ── Búsqueda principal por texto (ej: Geneza 1:1, Exodul 3:1,3,5) ──
        if 'ref_input' not in v:
            ref_ini = ""
            if v['libro'].get() and v['rango'].get():
                ref_ini = (f"{v['libro'].get()} "
                           f"{v['capitulo'].get()}:{v['rango'].get()}")
            v['ref_input'] = tk.StringVar(value=ref_ini)

        ref_row = ttk.Frame(lf)
        ref_row.pack(fill="x", padx=5, pady=(6, 2))
        ttk.Label(ref_row, text="Referencia:").pack(side="left")
        entry_ref = ttk.Entry(ref_row, textvariable=v['ref_input'])
        entry_ref.pack(side="left", fill="x", expand=True, padx=(4, 6))
        ttk.Label(ref_row, text="ej: Geneza 1:1, Exodul 3:1,3,5",
                  foreground="gray").pack(side="left", padx=(0, 6))
        btn_buscar = ttk.Button(ref_row, text="Buscar", style="Accent.TButton")
        btn_buscar.pack(side="left")

        ttk.Label(lf, text="Búsqueda manual:", foreground="gray").pack(
            anchor="w", padx=5, pady=(2, 0))

        ctrl = ttk.Frame(lf)
        ctrl.pack(fill="x", padx=5, pady=(0, 2))

        ttk.Label(ctrl, text=self.T('lbl_libro')).grid(row=0, column=0, sticky="w")
        cb_libro = ttk.Combobox(ctrl, textvariable=v['libro'],
                                values=_NOMBRES_LIBROS, width=24, state="readonly")
        cb_libro.grid(row=0, column=1, padx=(2, 8))

        ttk.Label(ctrl, text=self.T('lbl_capitulo')).grid(row=0, column=2, sticky="w")
        cb_cap = ttk.Combobox(ctrl, textvariable=v['capitulo'], width=5, state="readonly")
        cb_cap.grid(row=0, column=3, padx=(2, 8))

        ttk.Label(ctrl, text=self.T('lbl_versiculos')).grid(row=0, column=4, sticky="w")
        entry_rango = ttk.Entry(ctrl, textvariable=v['rango'], width=14)
        entry_rango.grid(row=0, column=5, padx=(2, 6))

        lbl_hint = ttk.Label(ctrl, text=self.T('lbl_hint'), foreground="gray")
        lbl_hint.grid(row=0, column=6, padx=(0, 6))

        lbl_max = ttk.Label(ctrl, text="", foreground="#555555", width=8)
        lbl_max.grid(row=0, column=7, padx=(0, 6))

        lbl_estado = ttk.Label(ctrl, text="", foreground="gray", width=14)
        lbl_estado.grid(row=0, column=8, padx=(0, 4))

        btn_fetch = ttk.Button(ctrl, text=self.T('btn_recuperar'),
                               style="Accent.TButton")
        btn_fetch.grid(row=0, column=9, padx=(0, 4))

        btn_copy = ttk.Button(ctrl, text="⎘", width=3)
        btn_copy.grid(row=0, column=10, padx=(0, 4))

        txt_frame = ttk.Frame(lf)
        txt_frame.pack(fill="x", padx=5, pady=(0, 5))
        txt_resultado = tk.Text(
            txt_frame, height=4, wrap="word", state="disabled",
            background=c['muted'], font=("Segoe UI", 10), relief="flat",
            borderwidth=1, highlightthickness=1, highlightbackground=c['border'],
            fg=c['fg'],
        )
        sb_txt = ttk.Scrollbar(txt_frame, orient="vertical",
                               command=txt_resultado.yview)
        txt_resultado.configure(yscrollcommand=sb_txt.set)
        txt_resultado.pack(side="left", fill="x", expand=True)
        sb_txt.pack(side="right", fill="y")

        texto_guardado = v['texto'].get()
        if texto_guardado:
            txt_resultado.configure(state="normal")
            txt_resultado.insert("1.0", texto_guardado)
            txt_resultado.configure(state="disabled")
            lbl_estado.configure(text=self.T('estado_guardado'), foreground="green")

        def _copiar(tw=txt_resultado, le=lbl_estado):
            texto = tw.get("1.0", "end-1c").strip()
            if texto:
                self.root.clipboard_clear()
                self.root.clipboard_append(texto)
                if le.winfo_exists():
                    le.configure(text="✓ Copiado", foreground="#2563EB")
                    le.after(1500, lambda: le.configure(
                        text=self.T('estado_guardado') if le.winfo_exists() else "",
                        foreground="green") if le.winfo_exists() else None)

        btn_copy.configure(command=_copiar)

        def _poblar_capitulos(libro_var=v['libro'], cap_var=v['capitulo'],
                              cb=cb_cap, lbl_m=lbl_max):
            slug = _NOMBRE_A_SLUG.get(libro_var.get(), "")
            from ..constantes import CAPITULOS_POR_LIBRO
            n_caps = CAPITULOS_POR_LIBRO.get(slug, 0)
            valores = [str(x) for x in range(1, n_caps + 1)]
            cb['values'] = valores
            if cap_var.get() not in valores:
                cap_var.set("1" if valores else "")
            lbl_m.configure(text="")

        def _on_libro_sel(event, fn=_poblar_capitulos):
            fn()

        def _on_capitulo_sel(event, libro_var=v['libro'], cap_var=v['capitulo'],
                              lbl_m=lbl_max):
            slug = _NOMBRE_A_SLUG.get(libro_var.get(), "")
            cap = cap_var.get()
            if not slug or not cap:
                return
            lbl_m.configure(text="cargando…", foreground="orange")
            lbl_m.update_idletasks()

            def _fetch_count(s=slug, c=cap, lbl=lbl_m):
                n = _contar_versiculos_capitulo(s, c)

                def _upd():
                    if lbl.winfo_exists():
                        lbl.configure(text=f"(máx {n})", foreground="#555555")

                lbl.after(0, _upd)

            threading.Thread(target=_fetch_count, daemon=True).start()

        cb_libro.bind("<<ComboboxSelected>>", _on_libro_sel)
        cb_cap.bind("<<ComboboxSelected>>", _on_capitulo_sel)
        _poblar_capitulos()

        if v['libro'].get() and v['capitulo'].get():
            slug_ini = _NOMBRE_A_SLUG.get(v['libro'].get(), "")
            cap_ini = v['capitulo'].get()
            if slug_ini and cap_ini:
                def _fetch_ini(s=slug_ini, c=cap_ini, lbl=lbl_max):
                    n = _contar_versiculos_capitulo(s, c)

                    def _upd():
                        if lbl.winfo_exists():
                            lbl.configure(text=f"(máx {n})", foreground="#555555")

                    lbl.after(0, _upd)

                threading.Thread(target=_fetch_ini, daemon=True).start()

        def _recuperar(libro_var=v['libro'], cap_var=v['capitulo'],
                        rango_var=v['rango'], texto_var=v['texto'],
                        txt_w=txt_resultado, lbl_e=lbl_estado):
            slug = _NOMBRE_A_SLUG.get(libro_var.get(), "")
            cap = cap_var.get()
            rango = rango_var.get().strip()
            if not slug:
                messagebox.showwarning("Aviso", "Seleccione un libro.")
                return
            if not cap:
                messagebox.showwarning("Aviso", "Seleccione un capítulo.")
                return
            if not rango:
                messagebox.showwarning("Aviso", "Indique los versículos (ej: 1-5,8).")
                return
            lbl_e.configure(text=self.T('estado_recuperando'), foreground="orange")
            lbl_e.update_idletasks()

            def _fetch(s=slug, c=cap, r=rango,
                        tv=texto_var, tw=txt_w, le=lbl_e):
                try:
                    texto = _obtener_texto_versiculos(s, c, r)

                    def _upd():
                        if not tw.winfo_exists():
                            return
                        tv.set(texto)
                        tw.configure(state="normal")
                        tw.delete("1.0", "end")
                        tw.insert("1.0", texto if texto
                                  else "(No se encontraron versículos)")
                        tw.configure(state="disabled")
                        if le.winfo_exists():
                            le.configure(
                                text=self.T('estado_recuperado') if texto
                                     else self.T('estado_sin_res'),
                                foreground="green" if texto else "red",
                            )

                    tw.after(0, _upd)
                except Exception as exc:
                    def _err(e=str(exc), le=le, tw_ref=tw):
                        if le.winfo_exists():
                            le.configure(text="Error", foreground="red")
                        messagebox.showerror("Error al recuperar", e)

                    tw.after(0, _err)

            threading.Thread(target=_fetch, daemon=True).start()

        btn_fetch.configure(command=_recuperar)

        # ── Búsqueda por texto: parsea "Geneza 1:1" y rellena los campos ──
        _slug_a_nombre = {slug: nombre for nombre, slug in _LIBROS_BIBLIA}

        def _buscar(ref_var=v['ref_input'], libro_var=v['libro'],
                    cap_var=v['capitulo'], rango_var=v['rango']):
            parsed = parsear_referencia_biblica(ref_var.get())
            if not parsed:
                messagebox.showwarning(
                    "Referencia no válida",
                    "Formato esperado: Libro Capítulo:Versículos\n"
                    "Ej: Geneza 1:1, Exodul 3:1,3,5, 1 Corinteni 13:4-7")
                return
            slug, capitulo, rango = parsed
            nombre = _slug_a_nombre.get(slug, "")
            libro_var.set(nombre)
            cap_var.set(capitulo)
            rango_var.set(rango)
            _poblar_capitulos()
            _recuperar()

        btn_buscar.configure(command=_buscar)
        entry_ref.bind("<Return>", lambda _e: _buscar())


    # ------------------------------------------------------------------ generación documentos

    def generar_documento(self) -> None:
        # ── Validaciones (hilo principal) ─────────────────────────────────
        if not self.titulo_leccion.get() or not self.trimestre.get() or not self.anio.get():
            messagebox.showerror("Error", "Complete los campos generales")
            return
        if not self.fecha_entry.get_date():
            messagebox.showerror("Error", "Indique fecha de inicio")
            return

        usar_inicial = self.usar_plantilla_inicial.get()
        usar_repetida = self.usar_plantilla_repetida.get()

        if usar_inicial and not self.plantilla_inicial_path.get():
            messagebox.showerror("Error", "Seleccione plantilla lectiune")
            return
        if usar_repetida and not self.plantilla_repetida_path.get():
            messagebox.showerror("Error", "Seleccione plantilla studiu")
            return

        num_lecciones = len(self.datos_lecciones)
        if num_lecciones == 0:
            messagebox.showerror("Error", "Número de lecciones debe ser mayor a 0")
            return

        # ── Capturar datos antes de pasar al hilo ─────────────────────────
        # (Los StringVars deben leerse en el hilo principal)
        titulo       = self.titulo_leccion.get()
        trimestre    = self.trimestre.get()
        anio         = self.anio.get()
        fecha_inicio = self.fecha_entry.get_date()
        path_inicial = self.plantilla_inicial_path.get()
        path_rep     = self.plantilla_repetida_path.get()
        dir_salida   = self.directorio_salida_path.get()
        nom_salida   = self.nombre_archivo_salida.get()

        # Snapshot de datos de lecciones (dicts serializables)
        snap_lecciones = [d.to_dict() for d in self.datos_lecciones]
        # Pedir ruta de guardado si no hay configuración
        ruta_fija: str | None = None
        if not (dir_salida and nom_salida):
            ruta_fija = filedialog.asksaveasfilename(
                defaultextension=".docx",
                filetypes=[("Word", "*.docx")],
                initialdir=dir_salida or None,
                initialfile=nom_salida or "Documento_Generado.docx",
            )
            if not ruta_fija:
                return

        # ── Progreso ──────────────────────────────────────────────────────
        total_pasos = (1 if usar_inicial else 0) + num_lecciones + 2
        dlg = ProgressDialog(self.root, "Generando documento Word…", total_pasos)
        dlg.start()

        def _ejecutar():
            paso = 0
            temp_files: list[str] = []

            def _paso(msg: str = "") -> None:
                nonlocal paso
                paso += 1
                dlg.after(0, lambda p=paso, m=msg: dlg.update_progress(p, m))

            try:
                fecha_sabado_ini = self.ajustar_a_sabado(fecha_inicio)
                fecha_fin = fecha_sabado_ini + timedelta(days=(num_lecciones * 7) - 1)
                docs_para_unir: list[str] = []

                if usar_inicial:
                    _paso("Procesando portada…")
                    tmp = tempfile.NamedTemporaryFile(delete=False, suffix='.docx')
                    tmp.close()
                    temp_files.append(tmp.name)
                    shutil.copy2(path_inicial, tmp.name)
                    doc_ini = Document(tmp.name)
                    sustituir_tags_documento(doc_ini, {
                        '<tituloLeccion>': titulo,
                        '<trimestre>': trimestre,
                        '<anio>': anio,
                        '<fechaInicioTrimestre>': self.obtener_fecha_rumano(fecha_sabado_ini),
                        '<fechaFinTrimestre>': self.obtener_fecha_rumano(fecha_fin),
                    })
                    doc_ini.save(tmp.name)
                    docs_para_unir.append(tmp.name)

                if usar_repetida:
                    dias_nombres = ['Sabado', 'Domingo', 'Lunes', 'Martes',
                                    'Miercoles', 'Jueves', 'Viernes']

                    def _legacy_val(tag: str, lec: dict) -> str:
                        """Fallback: read new-style tag from old fixed fields."""
                        if tag == "versiculoLeccion": return lec.get("versiculo", "")
                        if tag == "referencia":       return lec.get("referencia", "")
                        if tag == "textoSabado1":     return lec.get("texto_sabado", "")
                        if tag == "textoViernes1":    return lec.get("texto_viernes", "")
                        if tag.startswith("preguntaDiaria"):
                            n = int(tag[len("preguntaDiaria"):]) - 1
                            return (lec.get("preguntas") or [""] * 5)[n] \
                                   if n < 5 else ""
                        for d in ("Domingo", "Lunes", "Martes", "Miercoles", "Jueves"):
                            dd = lec.get("dias_semana", {}).get(d, {})
                            if tag == f"titulo{d}":     return dd.get("titulo", "")
                            if tag == f"texto{d}1":     return dd.get("texto1", "")
                            if tag == f"texto{d}2":     return dd.get("texto2", "")
                            if tag == f"conclusion{d}": return dd.get("conclusion", "")
                        return ""

                    for i, lec_dict in enumerate(snap_lecciones):
                        num_lec = i + 1
                        _paso(f"Procesando lección {num_lec} / {num_lecciones}…")
                        tmp_rep = tempfile.NamedTemporaryFile(delete=False, suffix='.docx')
                        tmp_rep.close()
                        temp_files.append(tmp_rep.name)
                        shutil.copy2(path_rep, tmp_rep.name)

                        doc_rep = Document(tmp_rep.name)
                        fechas  = self.calcular_fechas_semana(fecha_inicio, i)

                        reps: dict = {
                            '<tituloLeccion>': titulo,
                            '<trimestre>':     trimestre,
                            '<anio>':          anio,
                            '<numeroLeccion>': num_lec,
                            '<fechaLeccion>':  self.obtener_fecha_rumano(fechas[0]),
                            '<fechaLeccionTotal>': (
                                f"{self.obtener_fecha_rumano(fechas[0])} – "
                                f"{self.obtener_fecha_rumano(fechas[6])}"
                            ),
                            '<tituloEstudio>': lec_dict['titulo_estudio'],
                        }
                        for j, f in enumerate(fechas):
                            reps[f'<fecha{dias_nombres[j]}>'] = \
                                self.obtener_fecha_rumano(f)

                        # Rename <contenidoDia> → <contenidoDiaLeccionN>
                        # (supports templates that use a single block-tag per day
                        #  instead of individual field tags)
                        for dia in DIAS_ORDEN:
                            reps[f'<contenido{dia}>'] = \
                                f'<contenido{dia}Leccion{num_lec}>'

                        # Rename <preguntaDiariaN> → <preguntaDiariaNLeccionM>
                        # (Viernes daily questions sit directly in the template,
                        #  not inside a <contenidoViernes> block)
                        viernes_cfg_d = lec_dict.get("dia_configs", {}).get("Viernes")
                        if viernes_cfg_d:
                            for tag in DiaConfig.from_dict(viernes_cfg_d).tags("Viernes"):
                                if tag.startswith("preguntaDiaria"):
                                    reps[f'<{tag}>'] = f'<{tag}Leccion{num_lec}>'

                        # Section 2: fill structural tags (titles, versiculo,
                        # referencia) via sustituir. Content tags (texto,
                        # conclusion, pregunta) are left for Section 4
                        # expansion via <contenidoDia>.
                        dia_cfgs   = lec_dict.get("dia_configs", {})
                        campos_pln = lec_dict.get("campos_plan", {})
                        for dia in DIAS_ORDEN:
                            cfg_d = dia_cfgs.get(dia)
                            if not cfg_d:
                                continue
                            cfg = DiaConfig.from_dict(cfg_d)
                            for tag in cfg.tags(dia):
                                is_structural = (
                                    tag.startswith("titulo") or
                                    tag in ("versiculoLeccion", "referencia")
                                )
                                if is_structural:
                                    val = campos_pln.get(tag) or _legacy_val(tag, lec_dict)
                                    reps[f'<{tag}>'] = val

                        sustituir_tags_documento(doc_rep, reps)
                        doc_rep.save(tmp_rep.name)
                        docs_para_unir.append(tmp_rep.name)

                if not docs_para_unir:
                    raise RuntimeError("No se generó contenido.")

                _paso("Uniendo documentos…")
                doc_maestro = Document(docs_para_unir[0])
                composer = Composer(doc_maestro)
                for doc_path in docs_para_unir[1:]:
                    doc_maestro.add_page_break()
                    composer.append(Document(doc_path))

                _paso("Guardando…")
                if ruta_fija:
                    ruta_final = ruta_fija
                else:
                    nombre = nom_salida if nom_salida.lower().endswith('.docx') \
                             else nom_salida + '.docx'
                    ruta_final = os.path.join(dir_salida, nombre)
                    base, ext = os.path.splitext(ruta_final)
                    contador = 1
                    while os.path.exists(ruta_final):
                        ruta_final = f"{base}_{contador}{ext}"
                        contador += 1

                composer.save(ruta_final)
                self.guardar_configuracion()

                dlg.after(0, dlg.cerrar)
                dlg.after(0, lambda r=ruta_final: messagebox.showinfo(
                    "Éxito",
                    f"Documento generado correctamente:\n{r}\n\n"
                    "Ahora vaya a la pestaña '3 - Rellenar preguntas' y seleccione este archivo."))

            except Exception as e:
                dlg.after(0, dlg.cerrar)
                dlg.after(0, lambda err=str(e): messagebox.showerror("Error", err))
            finally:
                for f in temp_files:
                    try:
                        os.unlink(f)
                    except OSError:
                        pass

        threading.Thread(target=_ejecutar, daemon=True).start()

    def generar_documento_preguntas(self) -> None:
        # ── Validaciones (hilo principal) ─────────────────────────────────
        input_path = self.plantilla_preguntas_path.get()
        if not input_path or not os.path.exists(input_path):
            messagebox.showerror("Error", "Seleccione el archivo de entrada (generado en paso 2)")
            return

        output_path = filedialog.asksaveasfilename(
            defaultextension=".docx",
            filetypes=[("Word", "*.docx")],
            initialfile=os.path.splitext(os.path.basename(input_path))[0] + "_Final.docx",
        )
        if not output_path:
            return

        # Snapshot de datos antes de pasar al hilo (incluye textos_biblicos vía to_dict)
        snap_lecciones = [d.to_dict() for d in self.datos_lecciones]
        estilos_path = self.plantilla_estilos_path.get().strip()

        # ── Numerar preguntas de estudio por lección ──────────────────────
        # Cada lección reinicia contador en 1. Prefijo "N. " aplicado a las
        # preguntas de estudio (pregunta{Dia}N). Las preguntas diarias del
        # viernes (preguntaDiaria*) NO se cuentan ni se numeran: son texto
        # plano, aparte.
        for lec_dict in snap_lecciones:
            campos   = dict(lec_dict.get("campos_plan", {}))
            dia_cfgs = lec_dict.get("dia_configs", {})
            q_counter = 0
            for dia in DIAS_ORDEN:
                cfg_d = dia_cfgs.get(dia)
                if not cfg_d:
                    continue
                for tag in DiaConfig.from_dict(cfg_d).tags(dia):
                    if (not tag.startswith("pregunta")
                            or tag.startswith("preguntaDiaria")):
                        continue
                    q_counter += 1
                    val = campos.get(tag, "")
                    if val:
                        campos[tag] = f"{q_counter}. {val}"
            lec_dict["campos_plan"] = campos

        # ── Progreso ──────────────────────────────────────────────────────
        num_lecciones = len(snap_lecciones)
        total_pasos = num_lecciones + 3   # N lecciones + sustituir + limpiar + guardar
        dlg = ProgressDialog(self.root, "Generando documento final…", total_pasos)
        dlg.start()

        def _ejecutar():
            paso = 0

            def _paso(msg: str = "") -> None:
                nonlocal paso
                paso += 1
                dlg.after(0, lambda p=paso, m=msg: dlg.update_progress(p, m))

            try:
                shutil.copy2(input_path, output_path)
                doc = Document(output_path)

                # ── Mapa de estilos: plantilla externa si existe ──────────
                # Si el usuario indicó una plantilla de estilos, sus <_ref_*>
                # se usan como referencia de formato. Si no, se busca dentro
                # del propio documento (compat con plantillas antiguas).
                if estilos_path and os.path.exists(estilos_path):
                    style_doc = Document(estilos_path)
                    style_ref_map = build_style_ref_map(style_doc)
                else:
                    style_ref_map = build_style_ref_map(doc)

                # ── Expand <contenidoDiaLeccionN> placeholders ────────────
                # These are inserted by section 2. Each placeholder is
                # replaced by the ordered tag-value pairs from campos_plan.
                for i, lec_dict in enumerate(snap_lecciones):
                    _paso(f"Procesando lección {i + 1} / {num_lecciones}…")
                    campos    = lec_dict.get("campos_plan", {})
                    bib_tags  = lec_dict.get("textos_biblicos", {})
                    dia_cfgs  = lec_dict.get("dia_configs", {})
                    num_lec   = i + 1
                    for dia in DIAS_ORDEN:
                        cfg_d = dia_cfgs.get(dia)
                        if not cfg_d:
                            continue
                        cfg   = DiaConfig.from_dict(cfg_d)
                        tags  = cfg.tags(dia)
                        # Pairs: (tag, value, break_after). break_after inserta
                        # una línea en blanco tras el párrafo para que no salga
                        # todo apiñado.
                        pairs: list = []
                        for t in tags:
                            # Sección 2 ya rellena título/versículo/referencia
                            # de la semana vía FormularioLeccion; evitar
                            # duplicado en sección 4.
                            if (t.startswith("titulo") or
                                    t in ("versiculoLeccion", "referencia")):
                                continue
                            # Preguntas diarias del viernes se rellenan aparte
                            # (tags fijos <preguntaDiariaN>); no van aquí para
                            # no duplicarlas.
                            if t.startswith("preguntaDiaria"):
                                continue
                            bib = bib_tags.get(t)
                            if t.startswith("texto") and bib and bib.get('libro'):
                                cap   = bib.get('capitulo', '')
                                rango = bib.get('rango', '')
                                ref_str = f"{bib['libro']} {cap}:{rango}".strip()
                                # Bloque bíblico: referencia + versículos van
                                # juntos (sin línea en blanco entre ellos) y la
                                # línea en blanco se pone al final del bloque.
                                pairs.append(("referencia", ref_str, False))
                                # Texto bíblico → <ref_versiculo> style. Alias
                                # "versiculoLeccion" para que tipo_de_tag
                                # devuelva "versiculo".
                                pairs.append(
                                    ("versiculoLeccion", bib.get('texto', ''), True)
                                )
                            else:
                                pairs.append((t, campos.get(t, ""), True))
                        expandir_contenido_en_documento(
                            doc, f"<contenido{dia}Leccion{num_lec}>",
                            pairs, style_ref_map,
                        )
                limpiar_style_refs(doc)

                # ── Fill Viernes preguntaDiaria tags (renombradas por lección) ──
                reps: dict = {}
                for i, lec_dict in enumerate(snap_lecciones):
                    num_lec  = i + 1
                    campos   = lec_dict.get("campos_plan", {})
                    viernes_cfg_d = lec_dict.get("dia_configs", {}).get("Viernes")
                    if viernes_cfg_d:
                        for tag in DiaConfig.from_dict(viernes_cfg_d).tags("Viernes"):
                            if tag.startswith("preguntaDiaria"):
                                reps[f'<{tag}Leccion{num_lec}>'] = campos.get(tag, "")

                _paso("Sustituyendo etiquetas…")
                sustituir_tags_documento(doc, reps)

                _paso("Limpiando etiquetas sin uso…")
                limpiar_tags_en_documento(doc, re.compile(r'<preguntaDiaria\d+Leccion\d+>'))

                _paso("Guardando…")
                doc.save(output_path)

                dlg.after(0, dlg.cerrar)
                dlg.after(0, lambda p=output_path: messagebox.showinfo(
                    "Éxito", f"Documento final generado:\n{p}"))

            except Exception as e:
                dlg.after(0, dlg.cerrar)
                dlg.after(0, lambda err=str(e): messagebox.showerror("Error", err))

        threading.Thread(target=_ejecutar, daemon=True).start()

    # ------------------------------------------------------------------ tab 5: PDF a Markdown

    # ------------------------------------------------------ tab 6: PDF bíblico

    def crear_interfaz_pdf_biblico(self, parent) -> None:
        parent.columnconfigure(1, weight=1)
        parent.rowconfigure(6, weight=1)

        c = TEMAS[self.tema]

        lbl_h = ttk.Label(parent, text=self.T('pdfbib_titulo'), style="Header.TLabel")
        lbl_h.grid(row=0, column=0, columnspan=3, pady=16)
        self._i18n.append(lambda w=lbl_h, k='pdfbib_titulo': w.configure(text=self.T(k)))

        lbl_in = ttk.Label(parent, text=self.T('pdfbib_entrada'))
        lbl_in.grid(row=1, column=0, sticky="w", padx=10)
        self._i18n.append(lambda w=lbl_in, k='pdfbib_entrada': w.configure(text=self.T(k)))

        self._pdfbib_entrada = tk.StringVar()
        ttk.Entry(parent, textvariable=self._pdfbib_entrada, state='readonly').grid(
            row=1, column=1, sticky="ew", padx=5)
        ttk.Button(parent, text="...", width=3,
                   command=self._pdfbib_seleccionar).grid(row=1, column=2, padx=10)

        self._pdfbib_subrayar = tk.BooleanVar(value=True)
        cb = ttk.Checkbutton(parent, variable=self._pdfbib_subrayar,
                             text=self.T('pdfbib_subrayar'))
        cb.grid(row=2, column=0, columnspan=3, sticky="w", padx=14, pady=(8, 0))
        self._i18n.append(lambda w=cb, k='pdfbib_subrayar': w.configure(text=self.T(k)))

        self._pdfbib_comentarios = tk.BooleanVar(value=True)
        cb2 = ttk.Checkbutton(parent, variable=self._pdfbib_comentarios,
                              text=self.T('pdfbib_comentarios'))
        cb2.grid(row=3, column=0, columnspan=3, sticky="w", padx=14)
        self._i18n.append(lambda w=cb2, k='pdfbib_comentarios': w.configure(text=self.T(k)))

        self._pdfbib_solo_parrafos = tk.BooleanVar(value=False)
        cb3 = ttk.Checkbutton(parent, variable=self._pdfbib_solo_parrafos,
                              text=self.T('pdfbib_solo_parrafos'))
        cb3.grid(row=4, column=0, columnspan=3, sticky="w", padx=14)
        self._i18n.append(lambda w=cb3, k='pdfbib_solo_parrafos': w.configure(text=self.T(k)))

        btn = ttk.Button(parent, text=self.T('pdfbib_generar'), style="Accent.TButton",
                         command=self._pdfbib_generar)
        btn.grid(row=5, column=0, columnspan=3, pady=16)
        self._i18n.append(lambda w=btn, k='pdfbib_generar': w.configure(text=self.T(k)))

        self._pdfbib_informe = tk.Text(
            parent, height=14, wrap="word", font=("Consolas", 9),
            bg=c.get('surface', '#FFFFFF'), fg=c['fg'],
            relief="flat", borderwidth=1, state="disabled",
        )
        self._pdfbib_informe.grid(row=6, column=0, columnspan=3,
                                  sticky="nsew", padx=20, pady=(0, 16))

    def _pdfbib_seleccionar(self) -> None:
        ruta = filedialog.askopenfilename(filetypes=[
            ("Documentos Word o PDF", "*.docx *.pdf"),
            ("Word", "*.docx"), ("PDF", "*.pdf"),
        ])
        if ruta:
            self._pdfbib_entrada.set(ruta)

    def _pdfbib_escribir_informe(self, lineas: list) -> None:
        self._pdfbib_informe.configure(state="normal")
        self._pdfbib_informe.delete("1.0", "end")
        self._pdfbib_informe.insert("1.0", "\n".join(lineas))
        self._pdfbib_informe.configure(state="disabled")

    def _pdfbib_generar(self) -> None:
        entrada = self._pdfbib_entrada.get()
        if not entrada or not os.path.exists(entrada):
            messagebox.showerror("Error", "Seleccione un archivo .docx o .pdf válido.")
            return

        es_docx = entrada.lower().endswith(".docx")
        salida = filedialog.asksaveasfilename(
            defaultextension=".pdf", filetypes=[("PDF", "*.pdf")],
            initialfile=os.path.splitext(os.path.basename(entrada))[0] + "_con_textos.pdf",
        )
        if not salida:
            return

        subrayar = self._pdfbib_subrayar.get()
        comentarios = self._pdfbib_comentarios.get()
        solo_parrafos = self._pdfbib_solo_parrafos.get()
        dlg = ProgressDialog(self.root, "Generando PDF con textos bíblicos…", 100)
        dlg.start()

        # Reparto aproximado de la barra entre las fases del proceso.
        pesos = {
            "Convirtiendo a PDF":     (0, 10),
            "Buscando referencias":   (10, 20),
            "Recuperando versículos": (20, 75),
            "Componiendo el anexo":   (75, 85),
            "Enlazando":              (85, 97),
            "Guardando":              (97, 100),
        }

        def _progreso(fase, hechas, total):
            ini, fin = pesos.get(fase, (0, 100))
            pct = ini + (fin - ini) * (hechas / max(total, 1))
            dlg.after(0, lambda p=int(pct), m=f"{fase}…": dlg.update_progress(p, m))

        def _ejecutar():
            temporales = []
            try:
                ruta_pdf = entrada
                if es_docx:
                    _progreso("Convirtiendo a PDF", 0, 1)
                    tmp = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')
                    tmp.close()
                    temporales.append(tmp.name)
                    ruta_pdf = docx_a_pdf(entrada, tmp.name)
                    _progreso("Convirtiendo a PDF", 1, 1)

                informe = crear_anexo_biblico(
                    ruta_pdf, salida, progreso=_progreso,
                    subrayar=subrayar, comentarios=comentarios,
                    solo_parrafos=solo_parrafos)

                def _fin():
                    dlg.cerrar()
                    lineas = [
                        f"PDF generado: {informe['ruta']}",
                        "",
                        f"Páginas totales      : {informe['paginas_totales']}"
                        f"  ({informe['paginas_anexo']} de anexo)",
                        f"Referencias halladas : {informe['apariciones']}"
                        f"  ({informe['unicas']} únicas)",
                        f"Entradas del anexo   : {informe['resueltas']}"
                        f"  (una por cita y página de origen)",
                        f"Enlaces creados      : {informe['enlaces']}",
                        f"Comentarios emergentes: {informe['comentarios']}",
                        f"Omitidas (versículo ya volcado): "
                        f"{informe.get('fuera_de_parrafo', 0)}",
                    ]
                    if informe['sin_resolver']:
                        lineas += ["", "Sin texto (revise la referencia en el documento):"]
                        lineas += [f"  - {r}" for r in informe['sin_resolver']]
                    if informe.get('no_localizadas'):
                        lineas += ["", "Detectadas pero no situadas en la página:"]
                        lineas += [f"  - {r}" for r in informe['no_localizadas']]
                    self._pdfbib_escribir_informe(lineas)
                    messagebox.showinfo(
                        "PDF generado",
                        f"{informe['enlaces']} referencias enlazadas.\n\n{informe['ruta']}")

                self.root.after(0, _fin)

            except Exception as exc:
                def _err(e=str(exc)):
                    dlg.cerrar()
                    self._pdfbib_escribir_informe([f"Error: {e}"])
                    messagebox.showerror("Error", e)

                self.root.after(0, _err)
            finally:
                for t in temporales:
                    try:
                        os.unlink(t)
                    except OSError:
                        pass

        threading.Thread(target=_ejecutar, daemon=True).start()

    def crear_interfaz_pdf_md(self, parent) -> None:
        parent.columnconfigure(1, weight=1)
        parent.rowconfigure(5, weight=1)

        c = TEMAS[self.tema]

        # Header
        lbl_h = ttk.Label(parent, text=self.T('pdfmd_titulo'), style="Header.TLabel")
        lbl_h.grid(row=0, column=0, columnspan=3, pady=16)
        self._i18n.append(lambda w=lbl_h, k='pdfmd_titulo': w.configure(text=self.T(k)))

        # Input file
        lbl_in = ttk.Label(parent, text=self.T('pdfmd_entrada'))
        lbl_in.grid(row=1, column=0, sticky="w", padx=10)
        self._i18n.append(lambda w=lbl_in, k='pdfmd_entrada': w.configure(text=self.T(k)))

        self._pdfmd_entrada = tk.StringVar()
        ttk.Entry(parent, textvariable=self._pdfmd_entrada, state='readonly').grid(
            row=1, column=1, sticky="ew", padx=5)
        btn_sel = ttk.Button(parent, text="...", width=3,
                             command=self._pdfmd_seleccionar)
        btn_sel.grid(row=1, column=2, padx=10)

        # Options
        lf_opts = ttk.LabelFrame(parent, text=self.T('pdfmd_opciones'), padding=8)
        lf_opts.grid(row=2, column=0, columnspan=3, sticky="ew", padx=10, pady=8)
        self._i18n.append(lambda w=lf_opts, k='pdfmd_opciones': w.configure(text=self.T(k)))

        self._pdfmd_omitir_pags = tk.BooleanVar(value=True)
        self._pdfmd_negrita     = tk.BooleanVar(value=True)
        self._pdfmd_cursiva     = tk.BooleanVar(value=True)
        self._pdfmd_saltos      = tk.BooleanVar(value=False)
        self._pdfmd_delta       = tk.DoubleVar(value=2.0)

        cb1 = ttk.Checkbutton(lf_opts, variable=self._pdfmd_omitir_pags,
                              text=self.T('pdfmd_omitir_pags'))
        cb1.grid(row=0, column=0, sticky="w", padx=6, pady=2)
        self._i18n.append(lambda w=cb1, k='pdfmd_omitir_pags': w.configure(text=self.T(k)))

        cb2 = ttk.Checkbutton(lf_opts, variable=self._pdfmd_negrita,
                              text=self.T('pdfmd_negrita_titulo'))
        cb2.grid(row=0, column=1, sticky="w", padx=6, pady=2)
        self._i18n.append(lambda w=cb2, k='pdfmd_negrita_titulo': w.configure(text=self.T(k)))

        cb3 = ttk.Checkbutton(lf_opts, variable=self._pdfmd_cursiva,
                              text=self.T('pdfmd_cursiva_enfasis'))
        cb3.grid(row=1, column=0, sticky="w", padx=6, pady=2)
        self._i18n.append(lambda w=cb3, k='pdfmd_cursiva_enfasis': w.configure(text=self.T(k)))

        cb4 = ttk.Checkbutton(lf_opts, variable=self._pdfmd_saltos,
                              text=self.T('pdfmd_saltos_pagina'))
        cb4.grid(row=1, column=1, sticky="w", padx=6, pady=2)
        self._i18n.append(lambda w=cb4, k='pdfmd_saltos_pagina': w.configure(text=self.T(k)))

        lbl_delta = ttk.Label(lf_opts, text=self.T('pdfmd_delta'))
        lbl_delta.grid(row=2, column=0, sticky="w", padx=6, pady=(4, 2))
        self._i18n.append(lambda w=lbl_delta, k='pdfmd_delta': w.configure(text=self.T(k)))
        ttk.Spinbox(lf_opts, from_=0.5, to=10.0, increment=0.5, width=6,
                    textvariable=self._pdfmd_delta,
                    format="%.1f").grid(row=2, column=1, sticky="w", padx=6, pady=(4, 2))

        # Convert button
        btn_conv = ttk.Button(parent, text=self.T('pdfmd_convertir'),
                              style="Accent.TButton",
                              command=self._pdfmd_convertir)
        btn_conv.grid(row=3, column=0, columnspan=3, pady=10)
        self._i18n.append(lambda w=btn_conv, k='pdfmd_convertir': w.configure(text=self.T(k)))

        # Status label
        self._pdfmd_lbl_status = ttk.Label(parent, text="", foreground="gray")
        self._pdfmd_lbl_status.grid(row=4, column=0, columnspan=3, pady=(0, 4))

        # Preview text area (scrollable, editable)
        txt_frame = ttk.Frame(parent)
        txt_frame.grid(row=5, column=0, columnspan=3, sticky="nsew", padx=10, pady=(0, 6))
        txt_frame.columnconfigure(0, weight=1)
        txt_frame.rowconfigure(0, weight=1)

        self._pdfmd_preview = tk.Text(
            txt_frame, wrap="word",
            font=("Consolas", 10),
            bg=c.get('surface', '#FFFFFF'), fg=c['fg'],
            relief="flat", borderwidth=1,
            undo=True,
        )
        sb_txt = ttk.Scrollbar(txt_frame, orient="vertical",
                               command=self._pdfmd_preview.yview)
        self._pdfmd_preview.configure(yscrollcommand=sb_txt.set)
        self._pdfmd_preview.grid(row=0, column=0, sticky="nsew")
        sb_txt.grid(row=0, column=1, sticky="ns")

        # Bottom action buttons
        btn_row = ttk.Frame(parent)
        btn_row.grid(row=6, column=0, columnspan=3, pady=(2, 12))

        btn_copy = ttk.Button(btn_row, text=self.T('pdfmd_copiar'),
                              command=self._pdfmd_copiar)
        btn_copy.pack(side="left", padx=6)
        self._i18n.append(lambda w=btn_copy, k='pdfmd_copiar': w.configure(text=self.T(k)))

        btn_save = ttk.Button(btn_row, text=self.T('pdfmd_guardar'),
                              command=self._pdfmd_guardar)
        btn_save.pack(side="left", padx=6)
        self._i18n.append(lambda w=btn_save, k='pdfmd_guardar': w.configure(text=self.T(k)))

    # -- PDF→MD actions ------------------------------------------------

    def _pdfmd_seleccionar(self) -> None:
        path = filedialog.askopenfilename(
            title="Seleccionar PDF",
            filetypes=[("PDF", "*.pdf"), ("Todos", "*.*")],
        )
        if path:
            self._pdfmd_entrada.set(path)

    def _pdfmd_convertir(self) -> None:
        ruta = self._pdfmd_entrada.get().strip()
        if not ruta or not os.path.exists(ruta):
            messagebox.showerror("Error", "Seleccione un archivo PDF válido.")
            return

        opciones = OpcionesConversion(
            omitir_numeros_pagina=self._pdfmd_omitir_pags.get(),
            negrita_como_titulo=self._pdfmd_negrita.get(),
            cursiva_como_enfasis=self._pdfmd_cursiva.get(),
            agregar_saltos_pagina=self._pdfmd_saltos.get(),
            delta_minimo_titulo=self._pdfmd_delta.get(),
        )

        self._pdfmd_lbl_status.configure(text="Convirtiendo…", foreground="orange")
        self._pdfmd_lbl_status.update_idletasks()

        def _worker(r=ruta, o=opciones):
            try:
                md = pdf_a_markdown(r, o)

                def _upd():
                    if not self._pdfmd_preview.winfo_exists():
                        return
                    self._pdfmd_preview.delete("1.0", "end")
                    self._pdfmd_preview.insert("1.0", md)
                    lineas = md.count("\n") + 1
                    chars  = len(md)
                    self._pdfmd_lbl_status.configure(
                        text=(f"{lineas} {self.T('pdfmd_lineas')}  ·  "
                              f"{chars} {self.T('pdfmd_chars')}"),
                        foreground="green",
                    )

                self._pdfmd_preview.after(0, _upd)

            except ImportError as exc:
                self._pdfmd_preview.after(
                    0, lambda e=str(exc): messagebox.showerror(
                        "Dependencia faltante", e))
                self._pdfmd_preview.after(
                    0, lambda: self._pdfmd_lbl_status.configure(
                        text="Error — pymupdf no instalado", foreground="red"))

            except Exception as exc:
                self._pdfmd_preview.after(
                    0, lambda e=str(exc): messagebox.showerror("Error en conversión", e))
                self._pdfmd_preview.after(
                    0, lambda: self._pdfmd_lbl_status.configure(
                        text="Error en conversión", foreground="red"))

        threading.Thread(target=_worker, daemon=True).start()

    def _pdfmd_copiar(self) -> None:
        texto = self._pdfmd_preview.get("1.0", "end-1c")
        if not texto.strip():
            return
        self.root.clipboard_clear()
        self.root.clipboard_append(texto)
        self._pdfmd_lbl_status.configure(text="✓ Copiado al portapapeles",
                                          foreground="#2563EB")
        self.root.after(
            2000,
            lambda: self._pdfmd_lbl_status.configure(
                text="", foreground="gray"
            ) if self._pdfmd_lbl_status.winfo_exists() else None,
        )

    def _pdfmd_guardar(self) -> None:
        texto = self._pdfmd_preview.get("1.0", "end-1c")
        if not texto.strip():
            messagebox.showwarning("Aviso", "El área de texto está vacía.")
            return
        entrada = self._pdfmd_entrada.get()
        nombre_inicial = (
            os.path.splitext(os.path.basename(entrada))[0] + ".md"
            if entrada else "salida.md"
        )
        ruta_out = filedialog.asksaveasfilename(
            title="Guardar Markdown",
            defaultextension=".md",
            filetypes=[("Markdown", "*.md"), ("Texto", "*.txt"), ("Todos", "*.*")],
            initialfile=nombre_inicial,
        )
        if not ruta_out:
            return
        try:
            with open(ruta_out, "w", encoding="utf-8") as f:
                f.write(texto)
            self._pdfmd_lbl_status.configure(
                text=f"✓ Guardado: {os.path.basename(ruta_out)}", foreground="green")
        except Exception as exc:
            messagebox.showerror("Error al guardar", str(exc))
