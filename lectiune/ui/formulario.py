# ---------------------------------------------------------------------------
# Ventana de edición de una lección individual (FormularioLeccion)
# ---------------------------------------------------------------------------
import threading
import tkinter as tk
from tkinter import ttk, messagebox

from ..constantes import (
    MESES_RUMANO, _NOMBRE_A_SLUG, _NOMBRES_LIBROS, CAPITULOS_POR_LIBRO,
    LIBROS_BIBLIA,
)
from ..i18n import TEMAS
from ..biblia import (
    _contar_versiculos_capitulo, _obtener_texto_versiculos,
    parsear_referencia_biblica,
)
from ..texto import a_formato_oracion

_SLUG_A_NOMBRE = {slug: nombre for nombre, slug in LIBROS_BIBLIA}


class FormularioLeccion(tk.Toplevel):
    def __init__(self, parent, numero: int, datos, fechas: list, app):
        super().__init__(parent)
        self.fechas = fechas
        self.numero = numero
        self.datos = datos
        self.app = app

        # Variables de los campos de título mostrados en esta ventana.
        # Las rellena crear_campos() y las usa convertir_titulos_a_oracion().
        self.vars_titulos: list[tk.StringVar] = []

        self.title(f"Editar Lección {numero}")
        self.geometry("1000x780")
        c = TEMAS[self.app.tema]
        self.configure(bg=c['bg'])

        content_frame = ttk.Frame(self)
        content_frame.pack(side="top", fill="both", expand=True)

        canvas = tk.Canvas(content_frame, bg=c['bg'], highlightthickness=0)
        scrollbar = ttk.Scrollbar(content_frame, orient="vertical", command=canvas.yview)
        self.scrollable_frame = ttk.Frame(canvas)

        self.scrollable_frame.bind(
            "<Configure>",
            lambda e: canvas.configure(scrollregion=canvas.bbox("all"))
        )

        canvas.create_window((0, 0), window=self.scrollable_frame, anchor="nw")
        canvas.configure(yscrollcommand=scrollbar.set)

        canvas.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")

        self.crear_campos()
        self.crear_botones_navegacion()

        # Enlazar rueda del ratón en todos los widgets (después de crear_campos)
        def _scroll(event):
            canvas.yview_scroll(int(-1 * (event.delta / 120)), "units")

        def _bind_scroll(widget):
            widget.bind("<MouseWheel>", _scroll)
            widget.bind("<Button-4>", lambda e: canvas.yview_scroll(-1, "units"))
            widget.bind("<Button-5>", lambda e: canvas.yview_scroll(1, "units"))
            for child in widget.winfo_children():
                _bind_scroll(child)

        _bind_scroll(self.scrollable_frame)
        canvas.bind("<MouseWheel>", _scroll)

    def obtener_texto_fecha(self, fecha) -> str:
        mes = MESES_RUMANO[fecha.month]
        return f"{fecha.day:02d} {mes}"

    def _crear_selector_versiculo(self, frame, versiculo_var: tk.StringVar,
                                   referencia_var: tk.StringVar, row_start: int = 0) -> None:
        """Inserta el selector libro/capítulo/rango y área de versículo en `frame`."""
        c = TEMAS[self.app.tema]

        # Intentar pre-rellenar pickers desde la referencia existente ("Libro Cap:Rango")
        _libro_var = tk.StringVar()
        _cap_var = tk.StringVar(value="1")
        _rango_var = tk.StringVar()

        ref_actual = referencia_var.get().strip()
        for nombre in _NOMBRES_LIBROS:
            if ref_actual.startswith(nombre):
                resto = ref_actual[len(nombre):].strip()
                if ':' in resto:
                    cap_str, rango_str = resto.split(':', 1)
                    if cap_str.strip().isdigit():
                        _libro_var.set(nombre)
                        _cap_var.set(cap_str.strip())
                        _rango_var.set(rango_str.strip())
                break

        # ── Fila de controles ──────────────────────────────────────────────
        ctrl = ttk.Frame(frame)
        ctrl.grid(row=row_start, column=0, columnspan=2, sticky="ew", padx=5, pady=(4, 2))

        ttk.Label(ctrl, text=self.app.T('lbl_libro')).grid(row=0, column=0, sticky="w")
        cb_libro = ttk.Combobox(ctrl, textvariable=_libro_var,
                                values=_NOMBRES_LIBROS, width=24, state="readonly")
        cb_libro.grid(row=0, column=1, padx=(2, 8))

        ttk.Label(ctrl, text=self.app.T('lbl_capitulo')).grid(row=0, column=2, sticky="w")
        cb_cap = ttk.Combobox(ctrl, textvariable=_cap_var, width=5, state="readonly")
        cb_cap.grid(row=0, column=3, padx=(2, 8))

        ttk.Label(ctrl, text=self.app.T('lbl_versiculos')).grid(row=0, column=4, sticky="w")
        ttk.Entry(ctrl, textvariable=_rango_var, width=12).grid(row=0, column=5, padx=(2, 6))

        ttk.Label(ctrl, text=self.app.T('lbl_hint'), foreground="gray").grid(
            row=0, column=6, padx=(0, 6))

        lbl_max = ttk.Label(ctrl, text="", foreground="#555555", width=8)
        lbl_max.grid(row=0, column=7, padx=(0, 6))

        lbl_estado = ttk.Label(ctrl, text="", foreground="gray", width=14)
        lbl_estado.grid(row=0, column=8, padx=(0, 4))

        btn_fetch = ttk.Button(ctrl, text=self.app.T('btn_recuperar'), style="Accent.TButton")
        btn_fetch.grid(row=0, column=9)

        # ── Referencia: editable a mano, se llena auto desde el picker y
        #    sirve también como buscador (igual que en la sección 4) ────────
        ttk.Label(frame, text=self.app.T('referencia')).grid(
            row=row_start + 1, column=0, sticky="w", padx=5, pady=(2, 0))

        ref_row = ttk.Frame(frame)
        ref_row.grid(row=row_start + 1, column=1, padx=5, pady=2, sticky="ew")

        entry_ref = ttk.Entry(ref_row, textvariable=referencia_var)
        entry_ref.pack(side="left", fill="x", expand=True, padx=(0, 6))
        ttk.Label(ref_row, text="ej: Geneza 1:1, Exodul 3:1,3,5",
                  foreground="gray").pack(side="left", padx=(0, 6))
        btn_buscar = ttk.Button(ref_row, text="Buscar", style="Accent.TButton")
        btn_buscar.pack(side="left")

        # ── Área de texto del versículo (editable) ─────────────────────────
        ttk.Label(frame, text=self.app.T('versiculo')).grid(
            row=row_start + 2, column=0, sticky="nw", padx=5, pady=(2, 0))

        txt_frame = ttk.Frame(frame)
        txt_frame.grid(row=row_start + 2, column=1, padx=5, pady=(2, 5), sticky="ew")

        txt_vers = tk.Text(txt_frame, height=3, width=60, wrap="word",
                           font=("Segoe UI", 10), bg=c['muted'], relief="flat",
                           borderwidth=1, highlightthickness=1,
                           highlightbackground=c['border'], fg=c['fg'])
        sb_vers = ttk.Scrollbar(txt_frame, orient="vertical", command=txt_vers.yview)
        txt_vers.configure(yscrollcommand=sb_vers.set)
        txt_vers.pack(side="left", fill="both", expand=True)
        sb_vers.pack(side="right", fill="y")

        # Mostrar texto existente en versiculo
        texto_existente = versiculo_var.get()
        if texto_existente:
            txt_vers.insert("1.0", texto_existente)
            lbl_estado.configure(text=self.app.T('estado_guardado'), foreground="green")

        def _on_vers_modified(event):
            txt_vers.edit_modified(False)
            versiculo_var.set(txt_vers.get("1.0", "end-1c"))

        txt_vers.bind("<<Modified>>", _on_vers_modified)

        # ── Lógica de capítulos ────────────────────────────────────────────
        def _poblar_capitulos():
            slug = _NOMBRE_A_SLUG.get(_libro_var.get(), "")
            n_caps = CAPITULOS_POR_LIBRO.get(slug, 0)
            valores = [str(x) for x in range(1, n_caps + 1)]
            cb_cap['values'] = valores
            if _cap_var.get() not in valores:
                _cap_var.set("1" if valores else "")
            lbl_max.configure(text="")

        def _on_libro_sel(event):
            _poblar_capitulos()

        def _on_capitulo_sel(event):
            slug = _NOMBRE_A_SLUG.get(_libro_var.get(), "")
            cap = _cap_var.get()
            if not slug or not cap:
                return
            lbl_max.configure(text="cargando…", foreground="orange")
            lbl_max.update_idletasks()

            def _fetch(s=slug, c_=cap, lbl=lbl_max):
                n = _contar_versiculos_capitulo(s, c_)

                def _upd():
                    if lbl.winfo_exists():
                        lbl.configure(text=f"(máx {n})", foreground="#555555")

                lbl.after(0, _upd)

            threading.Thread(target=_fetch, daemon=True).start()

        cb_libro.bind("<<ComboboxSelected>>", _on_libro_sel)
        cb_cap.bind("<<ComboboxSelected>>", _on_capitulo_sel)
        _poblar_capitulos()

        # Cargar máx versículos si ya hay libro/capítulo
        if _libro_var.get() and _cap_var.get():
            slug_ini = _NOMBRE_A_SLUG.get(_libro_var.get(), "")
            cap_ini = _cap_var.get()
            if slug_ini and cap_ini:
                def _fetch_ini(s=slug_ini, c_=cap_ini, lbl=lbl_max):
                    n = _contar_versiculos_capitulo(s, c_)

                    def _upd():
                        if lbl.winfo_exists():
                            lbl.configure(text=f"(máx {n})", foreground="#555555")

                    lbl.after(0, _upd)

                threading.Thread(target=_fetch_ini, daemon=True).start()

        # ── Recuperar / Buscar ─────────────────────────────────────────────
        def _aplicar_referencia() -> bool:
            """Vuelca el texto del campo Referencia sobre los desplegables.

            Devuelve True si la referencia se pudo interpretar.
            """
            parsed = parsear_referencia_biblica(referencia_var.get())
            if not parsed:
                return False
            slug, capitulo, rango = parsed
            _libro_var.set(_SLUG_A_NOMBRE.get(slug, ""))
            _cap_var.set(capitulo)
            _rango_var.set(rango)
            _poblar_capitulos()
            return True

        def _recuperar():
            slug = _NOMBRE_A_SLUG.get(_libro_var.get(), "")
            cap = _cap_var.get()
            rango = _rango_var.get().strip()

            # Sin libro elegido en el desplegable: intentar con la referencia
            # escrita a mano (ej: "Ioan 3:16").
            if not slug and _aplicar_referencia():
                slug = _NOMBRE_A_SLUG.get(_libro_var.get(), "")
                cap = _cap_var.get()
                rango = _rango_var.get().strip()

            if not slug:
                messagebox.showwarning(
                    "Aviso",
                    "Seleccione un libro o escriba la referencia "
                    "(ej: Ioan 3:16).")
                return
            if not cap:
                messagebox.showwarning("Aviso", "Seleccione un capítulo.")
                return
            if not rango:
                messagebox.showwarning("Aviso", "Indique los versículos (ej: 1-5,8).")
                return

            lbl_estado.configure(text=self.app.T('estado_recuperando'), foreground="orange")
            lbl_estado.update_idletasks()
            ref_str = f"{_libro_var.get()} {cap}:{rango}"

            def _fetch(s=slug, c_=cap, r=rango, ref=ref_str):
                try:
                    texto = _obtener_texto_versiculos(s, c_, r)

                    def _upd():
                        if not txt_vers.winfo_exists():
                            return
                        txt_vers.delete("1.0", "end")
                        txt_vers.insert("1.0", texto if texto else "")
                        versiculo_var.set(texto)
                        referencia_var.set(ref)
                        if lbl_estado.winfo_exists():
                            lbl_estado.configure(
                                text=self.app.T('estado_recuperado') if texto
                                     else self.app.T('estado_sin_res'),
                                foreground="green" if texto else "red",
                            )

                    txt_vers.after(0, _upd)
                except Exception as exc:
                    def _err(e=str(exc)):
                        if lbl_estado.winfo_exists():
                            lbl_estado.configure(text="Error", foreground="red")
                        messagebox.showerror("Error al recuperar", e)

                    txt_vers.after(0, _err)

            threading.Thread(target=_fetch, daemon=True).start()

        btn_fetch.configure(command=_recuperar)

        def _buscar():
            """Busca a partir de la referencia escrita, sin usar el desplegable."""
            if not _aplicar_referencia():
                messagebox.showwarning(
                    "Referencia no válida",
                    "Formato esperado: Libro Capítulo:Versículos\n"
                    "Ej: Geneza 1:1, Exodul 3:1,3,5, 1 Corinteni 13:4-7")
                return
            _recuperar()

        btn_buscar.configure(command=_buscar)
        entry_ref.bind("<Return>", lambda _e: _buscar())

    def _get_plan_var(self, tag: str) -> tk.StringVar:
        if tag not in self.datos.campos_plan:
            self.datos.campos_plan[tag] = tk.StringVar()
        return self.datos.campos_plan[tag]

    def _crear_campos_desde_dia_configs(self) -> None:
        """Render input fields driven by datos.dia_configs (per-lesson structure)."""
        from ..estructura import DIAS_LABEL, DIAS_ORDEN
        c = TEMAS[self.app.tema]

        dia_fechas = {
            "Sabado":    self.fechas[0],
            "Domingo":   self.fechas[1],
            "Lunes":     self.fechas[2],
            "Martes":    self.fechas[3],
            "Miercoles": self.fechas[4],
            "Jueves":    self.fechas[5],
            "Viernes":   self.fechas[6],
        }

        for dia in DIAS_ORDEN:
            cfg = self.datos.dia_configs.get(dia)
            if not cfg:
                continue

            tags = cfg.tags(dia)
            fecha     = dia_fechas.get(dia)
            dia_label = DIAS_LABEL.get(dia, dia)
            fecha_str = self.obtener_texto_fecha(fecha) if fecha else ""
            cabecera  = f"{dia_label}, {fecha_str}" if fecha_str else dia_label

            frame_dia = ttk.LabelFrame(self.scrollable_frame, text=cabecera)
            frame_dia.pack(fill="x", padx=10, pady=5)
            frame_dia.columnconfigure(1, weight=1)

            row = 0

            # Versículo/referencia — special multi-row selector widget
            if "versiculoLeccion" in tags or "referencia" in tags:
                v_var = self._get_plan_var("versiculoLeccion")
                r_var = self._get_plan_var("referencia")
                self._crear_selector_versiculo(frame_dia, v_var, r_var, row_start=row)
                row += 3

            for tag in tags:
                if tag in ("versiculoLeccion", "referencia"):
                    continue

                # Section 2 editor: only show structural tags (título per day).
                # Paragraph, conclusion and question content is edited in Section 4.
                if not tag.startswith("titulo"):
                    continue

                var      = self._get_plan_var(tag)
                etiqueta = cfg.etiqueta_tag(tag, dia)
                self.vars_titulos.append(var)

                ttk.Label(frame_dia, text=etiqueta).grid(
                    row=row, column=0, sticky="w", padx=5, pady=2)
                ttk.Entry(frame_dia, textvariable=var, width=80).grid(
                    row=row, column=1, padx=5, pady=2, sticky="ew")
                row += 1

    def crear_campos(self) -> None:
        self.vars_titulos = []

        # Título del estudio — always shown
        frame_titulo = ttk.Frame(self.scrollable_frame)
        frame_titulo.pack(fill="x", padx=10, pady=5)
        ttk.Label(frame_titulo, text=self.app.T('titulo_estudio')).pack(side="left")
        ttk.Entry(frame_titulo, textvariable=self.datos.titulo_estudio, width=80).pack(
            side="left", padx=5, fill="x", expand=True)
        self.vars_titulos.append(self.datos.titulo_estudio)

        # Always use per-lesson dia_configs for field layout
        self._crear_campos_desde_dia_configs()

    def convertir_titulos_a_oracion(self) -> None:
        """Pasa todos los títulos de la lección a formato oración."""
        convertidos = 0
        for var in self.vars_titulos:
            original = var.get()
            nuevo = a_formato_oracion(original)
            if nuevo != original:
                var.set(nuevo)
                convertidos += 1

        if convertidos:
            messagebox.showinfo(
                "Formato oración",
                f"Se convirtieron {convertidos} título(s) a formato oración.",
                parent=self,
            )
        else:
            messagebox.showinfo(
                "Formato oración",
                "Los títulos ya estaban en formato oración.",
                parent=self,
            )

    def crear_botones_navegacion(self) -> None:
        frame_nav = ttk.Frame(self)
        frame_nav.pack(side="bottom", fill="x", pady=10, padx=10)

        if self.numero > 1:
            ttk.Button(frame_nav, text=self.app.T('btn_anterior'),
                       command=self.ir_anterior).pack(side="left")

        total = len(self.app.datos_lecciones)
        if self.numero < total:
            ttk.Button(frame_nav, text=self.app.T('btn_siguiente'),
                       command=self.ir_siguiente).pack(side="right")

        ttk.Button(frame_nav, text=self.app.T('btn_formato_oracion'),
                   command=self.convertir_titulos_a_oracion).pack()

    def ir_anterior(self) -> None:
        self.app.abrir_editor_leccion(self.numero - 2)

    def ir_siguiente(self) -> None:
        self.app.abrir_editor_leccion(self.numero)

    def actualizar_texto(self, text_widget, string_var) -> None:
        text_widget.edit_modified(False)
        string_var.set(text_widget.get("1.0", "end-1c"))
