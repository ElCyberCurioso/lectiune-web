from __future__ import annotations

import tkinter as tk
from tkinter import ttk, messagebox

from ..estructura import (
    DiaConfig, DIA_CONFIGS_DEFAULT,
    DIAS_ORDEN, DIAS_LABEL,
)
from ..i18n import TEMAS

_BADGE  = {"pregunta": "#5b9bd5", "conclusion": "#70ad47", "texto": "#e07b39"}
_BLABEL = {"pregunta": "Pregunta", "conclusion": "Conclusión", "texto": "Texto/Párr."}


def _auto_bloques(cfg: DiaConfig, dia: str) -> list[dict]:
    """Convert legacy num_parrafos/num_preguntas/tiene_conclusion → initial bloques."""
    bloques: list[dict] = []
    if dia in ("Sabado", "Viernes"):
        # Sábado: textos independientes; Viernes: textos antes de las preguntas fijas
        for _ in range(max(cfg.num_parrafos, 1)):
            bloques.append({"tipo": "texto", "num_textos": 0})
    else:
        for _ in range(cfg.num_preguntas):
            bloques.append({"tipo": "pregunta", "num_textos": 1})
        if cfg.tiene_conclusion:
            bloques.append({"tipo": "conclusion", "num_textos": cfg.num_parrafos})
        elif cfg.num_parrafos > 0 and not bloques:
            bloques.append({"tipo": "conclusion", "num_textos": cfg.num_parrafos})
    return bloques


class DisenoPlantillaDialog(tk.Toplevel):
    """
    Per-lesson, per-day content structure editor.  All days use the bloques
    editor; Sábado and Viernes have additional fixed-section controls.
    """

    def __init__(
        self,
        parent: tk.Widget,
        datos_lecciones: list,
        callback,
        app,
    ) -> None:
        super().__init__(parent)
        self.title("Diseño de estructura por lección")
        self.geometry("860x640")
        self.minsize(700, 500)
        self.resizable(True, True)
        self.grab_set()

        self.app             = app
        self.callback        = callback
        self.datos_lecciones = datos_lecciones

        self.configure(bg=TEMAS[app.tema]['bg'])

        self._idx = tk.IntVar(value=0)

        # {dia: {var_name: tk.Variable}}
        self._day_vars:              dict[str, dict[str, tk.Variable]] = {}
        # {dia: list[{"tipo": str, "num_textos_var": tk.IntVar}]}
        self._day_bloques:           dict[str, list[dict]]             = {}
        # {dia: ttk.Frame} — rebuilt on every bloques change
        self._day_bloques_container: dict[str, ttk.Frame]              = {}
        # {dia: ttk.Label}
        self._preview_lbls:          dict[str, ttk.Label]              = {}

        if not datos_lecciones:
            ttk.Label(
                self,
                text="No hay lecciones. Créelas en la pestaña Word primero.",
                style="Header.TLabel",
            ).pack(expand=True)
            ttk.Button(self, text="Cerrar", command=self.destroy).pack(pady=16)
            return

        self._build_ui()
        self._load_leccion(0)

    # ── Shell ────────────────────────────────────────────────────────────────

    def _build_ui(self) -> None:
        total = len(self.datos_lecciones)

        top = ttk.Frame(self, padding=(8, 6))
        top.pack(fill="x")
        ttk.Button(top, text="◀", width=2, command=self._anterior).pack(side="left")
        self._lbl_nav = ttk.Label(top, text=f"Lección  1 / {total}",
                                  width=16, anchor="center")
        self._lbl_nav.pack(side="left", padx=4)
        ttk.Button(top, text="▶", width=2, command=self._siguiente).pack(side="left")

        ttk.Separator(self, orient="horizontal").pack(fill="x", pady=(4, 0))

        self._nb = ttk.Notebook(self)
        self._nb.pack(fill="both", expand=True, padx=8, pady=6)
        self._nb.bind("<<NotebookTabChanged>>", lambda _: self._refresh_preview())

        self._day_frames: dict[str, ttk.Frame] = {}
        for dia in DIAS_ORDEN:
            fr = ttk.Frame(self._nb)
            self._nb.add(fr, text=DIAS_LABEL[dia])
            self._day_frames[dia] = fr

        bot = ttk.Frame(self, padding=(8, 4))
        bot.pack(fill="x")
        ttk.Button(bot, text="Aplicar a TODAS las lecciones",
                   command=self._aplicar_todas).pack(side="left", padx=4)
        ttk.Button(bot, text="Aplicar y cerrar",
                   style="Accent.TButton",
                   command=self._aplicar).pack(side="right", padx=4)

    # ── Navigation ───────────────────────────────────────────────────────────

    def _anterior(self) -> None:
        idx = self._idx.get()
        if idx > 0:
            self._save_current()
            self._load_leccion(idx - 1)

    def _siguiente(self) -> None:
        idx = self._idx.get()
        if idx < len(self.datos_lecciones) - 1:
            self._save_current()
            self._load_leccion(idx + 1)

    def _load_leccion(self, idx: int) -> None:
        self._idx.set(idx)
        self._lbl_nav.configure(
            text=f"Lección  {idx + 1} / {len(self.datos_lecciones)}")

        datos = self.datos_lecciones[idx]
        self._day_vars.clear()
        self._day_bloques.clear()
        self._day_bloques_container.clear()
        self._preview_lbls.clear()

        for dia in DIAS_ORDEN:
            cfg = datos.dia_configs.get(dia, DiaConfig(**DIA_CONFIGS_DEFAULT[dia].to_dict()))
            self._build_day_editor(self._day_frames[dia], dia, cfg)

        self._refresh_preview()

    # ── Day editor ───────────────────────────────────────────────────────────

    def _build_day_editor(self, parent: ttk.Frame, dia: str, cfg: DiaConfig) -> None:
        for w in parent.winfo_children():
            w.destroy()

        c   = TEMAS[self.app.tema]
        main = ttk.Frame(parent, padding=12)
        main.pack(fill="both", expand=True)

        v: dict[str, tk.Variable] = {}
        self._day_vars[dia] = v

        # ── Fixed sections (dia-specific) ─────────────────────────────────
        fixed = ttk.LabelFrame(main, text="Secciones fijas", padding=8)
        fixed.pack(fill="x", pady=(0, 10))

        if dia == "Sabado":
            v["tiene_titulo"]     = tk.BooleanVar(value=cfg.tiene_titulo)
            v["tiene_versiculo"]  = tk.BooleanVar(value=cfg.tiene_versiculo)
            v["tiene_referencia"] = tk.BooleanVar(value=cfg.tiene_referencia)
            ttk.Checkbutton(fixed, text="Título",
                            variable=v["tiene_titulo"],
                            command=lambda d=dia: self._refresh_preview_dia(d)
                            ).pack(side="left", padx=8)
            ttk.Checkbutton(fixed, text="Versículo de memoria",
                            variable=v["tiene_versiculo"],
                            command=lambda d=dia: self._refresh_preview_dia(d)
                            ).pack(side="left", padx=8)
            ttk.Checkbutton(fixed, text="Referencia bíblica",
                            variable=v["tiene_referencia"],
                            command=lambda d=dia: self._refresh_preview_dia(d)
                            ).pack(side="left", padx=8)

        elif dia == "Viernes":
            v["tiene_titulo"]  = tk.BooleanVar(value=cfg.tiene_titulo)
            nq = cfg.num_preguntas if cfg.num_preguntas > 0 else 5
            v["num_preguntas"] = tk.IntVar(value=nq)
            ttk.Checkbutton(fixed, text="Título",
                            variable=v["tiene_titulo"],
                            command=lambda d=dia: self._refresh_preview_dia(d)
                            ).pack(side="left", padx=8)
            ttk.Label(fixed, text="Preguntas diarias al final:").pack(
                side="left", padx=(20, 4))
            sp_nq = ttk.Spinbox(fixed, from_=0, to=20, width=4,
                                textvariable=v["num_preguntas"])
            sp_nq.configure(command=lambda d=dia: self._refresh_preview_dia(d))
            sp_nq.bind("<KeyRelease>", lambda e, d=dia: self._refresh_preview_dia(d))
            sp_nq.pack(side="left")

        else:
            # Domingo – Jueves
            v["tiene_titulo"]     = tk.BooleanVar(value=cfg.tiene_titulo)
            v["tiene_versiculo"]  = tk.BooleanVar(value=False)
            v["tiene_referencia"] = tk.BooleanVar(value=False)
            ttk.Checkbutton(fixed, text="Título",
                            variable=v["tiene_titulo"],
                            command=lambda d=dia: self._refresh_preview_dia(d)
                            ).pack(side="left", padx=8)

        # ── Bloques editor ────────────────────────────────────────────────
        outer = ttk.LabelFrame(main, text="Bloques de contenido", padding=6)
        outer.pack(fill="both", expand=True, pady=(0, 8))

        container = ttk.Frame(outer)
        container.pack(fill="both", expand=True)
        self._day_bloques_container[dia] = container

        source = cfg.bloques if cfg.bloques else _auto_bloques(cfg, dia)
        self._day_bloques[dia] = [
            {"tipo": b["tipo"],
             "num_textos_var": tk.IntVar(value=int(b.get("num_textos", 0)))}
            for b in source
        ]
        self._rebuild_bloques_display(dia)

        # Add-block buttons
        add_row = ttk.Frame(outer)
        add_row.pack(fill="x", pady=(8, 0))
        ttk.Button(add_row, text="+ Texto/Párrafo",
                   command=lambda d=dia: self._add_bloque(d, "texto")
                   ).pack(side="left", padx=4)
        if dia != "Viernes":
            ttk.Button(add_row, text="+ Pregunta",
                       command=lambda d=dia: self._add_bloque(d, "pregunta")
                       ).pack(side="left", padx=4)
            ttk.Button(add_row, text="+ Conclusión",
                       command=lambda d=dia: self._add_bloque(d, "conclusion")
                       ).pack(side="left", padx=4)

        # ── Preview ───────────────────────────────────────────────────────
        ttk.Label(main, text="Etiquetas en orden:", foreground="gray").pack(
            anchor="w", pady=(4, 2))
        lbl = ttk.Label(main, text="", font=("Consolas", 9),
                        foreground=c['accent'], wraplength=700, justify="left")
        lbl.pack(anchor="w")
        self._preview_lbls[dia] = lbl
        self._refresh_preview_dia(dia)

    # ── Bloques CRUD ─────────────────────────────────────────────────────────

    def _rebuild_bloques_display(self, dia: str) -> None:
        container = self._day_bloques_container.get(dia)
        if container is None or not container.winfo_exists():
            return
        for w in container.winfo_children():
            w.destroy()

        bloques = self._day_bloques.get(dia, [])

        if not bloques:
            ttk.Label(container,
                      text="Sin bloques — añade contenido con los botones de abajo.",
                      foreground="gray").pack(pady=12)
            self._refresh_preview_dia(dia)
            return

        for i, bloque in enumerate(bloques):
            row  = ttk.Frame(container)
            row.pack(fill="x", pady=3, padx=4)
            tipo = bloque["tipo"]

            tk.Label(row, text=_BLABEL.get(tipo, tipo), width=12,
                     bg=_BADGE.get(tipo, "#888"), fg="white",
                     font=("Segoe UI", 9, "bold"),
                     relief="flat", padx=4).pack(side="left", padx=(0, 10))

            if tipo != "texto":
                ttk.Label(row, text="Textos tras él:").pack(side="left")
                min_textos = 1 if tipo == "pregunta" else 0
                sp = ttk.Spinbox(row, from_=min_textos, to=10, width=4,
                                 textvariable=bloque["num_textos_var"])
                if tipo == "pregunta" and bloque["num_textos_var"].get() < 1:
                    bloque["num_textos_var"].set(1)
                sp.configure(command=lambda d=dia: self._refresh_preview_dia(d))
                sp.bind("<KeyRelease>", lambda e, d=dia: self._refresh_preview_dia(d))
                sp.pack(side="left", padx=(4, 14))
            else:
                ttk.Label(row, text="(párrafo independiente)",
                          foreground="gray").pack(side="left", padx=(0, 14))

            if i > 0:
                ttk.Button(row, text="↑", width=2,
                           command=lambda d=dia, idx=i: self._move_bloque(d, idx, -1)
                           ).pack(side="left", padx=2)
            if i < len(bloques) - 1:
                ttk.Button(row, text="↓", width=2,
                           command=lambda d=dia, idx=i: self._move_bloque(d, idx, 1)
                           ).pack(side="left", padx=2)
            ttk.Button(row, text="×", width=2,
                       command=lambda d=dia, idx=i: self._remove_bloque(d, idx)
                       ).pack(side="left", padx=(6, 0))

        self._refresh_preview_dia(dia)

    def _add_bloque(self, dia: str, tipo: str) -> None:
        # pregunta: forzar mínimo 1 texto bíblico; conclusion: default 1 (editable);
        # texto independiente: sin sub-textos
        if tipo == "pregunta":
            initial = 1
        elif tipo == "conclusion":
            initial = 1
        else:
            initial = 0
        self._day_bloques.setdefault(dia, []).append(
            {"tipo": tipo, "num_textos_var": tk.IntVar(value=initial)})
        self._rebuild_bloques_display(dia)

    def _remove_bloque(self, dia: str, idx: int) -> None:
        bloques = self._day_bloques.get(dia, [])
        if 0 <= idx < len(bloques):
            bloques.pop(idx)
        self._rebuild_bloques_display(dia)

    def _move_bloque(self, dia: str, idx: int, direction: int) -> None:
        bloques = self._day_bloques.get(dia, [])
        new_idx = idx + direction
        if 0 <= new_idx < len(bloques):
            bloques[idx], bloques[new_idx] = bloques[new_idx], bloques[idx]
        self._rebuild_bloques_display(dia)

    # ── Current config snapshot ──────────────────────────────────────────────

    def _current_cfg(self, dia: str) -> DiaConfig:
        v = self._day_vars.get(dia)
        if not v:
            return DiaConfig(**DIA_CONFIGS_DEFAULT[dia].to_dict())

        raw    = self._day_bloques.get(dia, [])
        bloques = [
            {"tipo": b["tipo"], "num_textos": max(0, b["num_textos_var"].get())}
            for b in raw
        ]
        base = dict(
            bloques=bloques,
            tag_order=[],
            num_preguntas=sum(1 for b in bloques if b["tipo"] == "pregunta"),
            num_parrafos=sum(b["num_textos"] for b in bloques),
            tiene_conclusion=any(b["tipo"] == "conclusion" for b in bloques),
        )

        if dia == "Sabado":
            return DiaConfig(
                tiene_titulo=bool(v["tiene_titulo"].get()),
                tiene_versiculo=bool(v["tiene_versiculo"].get()),
                tiene_referencia=bool(v["tiene_referencia"].get()),
                **base,
            )
        if dia == "Viernes":
            try:
                nq = max(0, int(v["num_preguntas"].get() or 0))
            except (ValueError, TypeError):
                nq = 5
            return DiaConfig(
                tiene_titulo=bool(v["tiene_titulo"].get()),
                num_preguntas=nq,   # overrides base value for fixed daily Qs
                bloques=bloques,
                tag_order=[],
            )
        # Domingo – Jueves
        return DiaConfig(
            tiene_titulo=bool(v["tiene_titulo"].get()),
            **base,
        )

    # ── Preview ──────────────────────────────────────────────────────────────

    def _refresh_preview_dia(self, dia: str) -> None:
        lbl = self._preview_lbls.get(dia)
        if lbl is None or not lbl.winfo_exists():
            return
        tags = self._current_cfg(dia).tags(dia)
        lbl.configure(
            text="  ".join(f"<{t}>" for t in tags) if tags else "(sin etiquetas)")

    def _refresh_preview(self, *_) -> None:
        try:
            tab_idx = self._nb.index(self._nb.select())
            dia     = DIAS_ORDEN[tab_idx]
        except (tk.TclError, IndexError):
            return
        self._refresh_preview_dia(dia)

    # ── Save ─────────────────────────────────────────────────────────────────

    def _save_current(self) -> None:
        idx   = self._idx.get()
        datos = self.datos_lecciones[idx]
        for dia in DIAS_ORDEN:
            if dia not in self._day_vars:
                continue
            datos.dia_configs[dia] = self._current_cfg(dia)

    # ── Actions ──────────────────────────────────────────────────────────────

    def _aplicar_todas(self) -> None:
        self._save_current()
        src   = self.datos_lecciones[self._idx.get()]
        clone = {d: DiaConfig.from_dict(c.to_dict()) for d, c in src.dia_configs.items()}
        for i, datos in enumerate(self.datos_lecciones):
            if i != self._idx.get():
                datos.dia_configs = {d: DiaConfig.from_dict(c.to_dict())
                                     for d, c in clone.items()}
        messagebox.showinfo(
            "Aplicado",
            f"Estructura de lección {self._idx.get() + 1} copiada a todas.",
            parent=self,
        )

    def _aplicar(self) -> None:
        self._save_current()
        self.callback()
        self.destroy()
