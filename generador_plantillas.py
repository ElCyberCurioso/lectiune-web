#!/usr/bin/env python3
"""
Generador de Plantillas Word
Lee una plantilla .docx con tags <tag>, permite definir orden y tipo de cada tag,
y genera una nueva plantilla Word con esa configuración.
"""

import tkinter as tk
from tkinter import ttk, filedialog, messagebox
import re
import json
import os
import copy
from docx import Document
from docx.shared import Pt, RGBColor

TAG_TYPES = [
    "Texto",
    "Número",
    "Fecha",
    "Imagen",
    "Lista",
    "Tabla",
    "Booleano",
    "Email",
    "URL",
    "Moneda",
]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def extract_tags_from_doc(path: str) -> list[str]:
    """Return sorted unique tags found in paragraphs and tables."""
    doc = Document(path)
    found = set()

    def scan_text(text):
        for m in re.finditer(r"<(\w+)>", text):
            found.add(m.group(1))

    for para in doc.paragraphs:
        scan_text(para.text)
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for para in cell.paragraphs:
                    scan_text(para.text)

    return sorted(found)


def build_tag_para_map(doc: Document) -> dict:
    """Map tag → first paragraph that contains it."""
    mapping = {}
    for para in doc.paragraphs:
        for m in re.finditer(r"<(\w+)>", para.text):
            tag = m.group(1)
            if tag not in mapping:
                mapping[tag] = para
    return mapping


def copy_paragraph_to_doc(new_doc: Document, src_para) -> object:
    """Deep-copy a paragraph (runs + formatting) into new_doc."""
    new_para = new_doc.add_paragraph()
    new_para._p.clear()

    if src_para._p.pPr is not None:
        new_para._p.append(copy.deepcopy(src_para._p.pPr))

    for run in src_para.runs:
        new_run = new_para.add_run(run.text)
        if run._r.rPr is not None:
            new_run._r.rPr = copy.deepcopy(run._r.rPr)

    return new_para


def add_meta_paragraph(doc: Document, label: str, tipo: str):
    """Add a small grey italic annotation paragraph."""
    meta = doc.add_paragraph()
    run = meta.add_run(f"  [{label}  —  Tipo: {tipo}]")
    run.font.color.rgb = RGBColor(0xAA, 0xAA, 0xAA)
    run.font.size = Pt(8)
    run.font.italic = True


# ---------------------------------------------------------------------------
# Tag dialog
# ---------------------------------------------------------------------------

class TagDialog(tk.Toplevel):
    """Modal dialog to create/edit a template item."""

    def __init__(self, parent, tag="", tipo="Texto", etiqueta=""):
        super().__init__(parent)
        self.title("Configurar Tag")
        self.resizable(False, False)
        self.grab_set()
        self.result = None

        pad = {"padx": 10, "pady": 6}

        ttk.Label(self, text="Tag:").grid(row=0, column=0, sticky="w", **pad)
        self._tag = tk.StringVar(value=tag)
        ttk.Entry(self, textvariable=self._tag, width=22).grid(row=0, column=1, **pad)

        ttk.Label(self, text="Tipo:").grid(row=1, column=0, sticky="w", **pad)
        self._tipo = tk.StringVar(value=tipo)
        ttk.Combobox(
            self, textvariable=self._tipo, values=TAG_TYPES,
            state="readonly", width=19
        ).grid(row=1, column=1, **pad)

        ttk.Label(self, text="Etiqueta:").grid(row=2, column=0, sticky="w", **pad)
        self._etiqueta = tk.StringVar(value=etiqueta or tag)
        ttk.Entry(self, textvariable=self._etiqueta, width=22).grid(row=2, column=1, **pad)

        btn_frame = ttk.Frame(self)
        btn_frame.grid(row=3, column=0, columnspan=2, pady=8)
        ttk.Button(btn_frame, text="Aceptar", command=self._confirm).pack(side="left", padx=5)
        ttk.Button(btn_frame, text="Cancelar", command=self.destroy).pack(side="left", padx=5)

        self.wait_window()

    def _confirm(self):
        tag = self._tag.get().strip()
        if not tag:
            messagebox.showwarning("Aviso", "El tag no puede estar vacío.", parent=self)
            return
        self.result = {
            "tag": tag,
            "tipo": self._tipo.get(),
            "etiqueta": self._etiqueta.get().strip() or tag,
        }
        self.destroy()


# ---------------------------------------------------------------------------
# Main application
# ---------------------------------------------------------------------------

class TemplateGeneratorApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Generador de Plantillas Word")
        self.root.geometry("960x680")
        self.root.resizable(True, True)

        self.source_path = tk.StringVar()
        self.output_path = tk.StringVar()
        self.detected_tags: list[str] = []
        self.template_items: list[dict] = []  # [{tag, tipo, etiqueta}, ...]

        self._build_ui()

    # ------------------------------------------------------------------
    # UI construction
    # ------------------------------------------------------------------

    def _build_ui(self):
        self._build_top()
        self._build_middle()
        self._build_bottom()

    def _build_top(self):
        frame = ttk.LabelFrame(self.root, text="Plantilla Base (.docx)", padding=8)
        frame.pack(fill="x", padx=10, pady=(8, 4))

        ttk.Entry(frame, textvariable=self.source_path, width=65).pack(side="left", padx=(0, 5))
        ttk.Button(frame, text="Examinar", command=self._browse_source).pack(side="left")
        ttk.Button(frame, text="Analizar Tags", command=self._analyze_tags).pack(side="left", padx=6)

    def _build_middle(self):
        frame = ttk.Frame(self.root)
        frame.pack(fill="both", expand=True, padx=10, pady=4)

        # Left: detected tags
        left = ttk.LabelFrame(frame, text="Tags detectados en plantilla", padding=5)
        left.pack(side="left", fill="both", expand=True, padx=(0, 6))

        self._tags_lb = tk.Listbox(left, selectmode="extended", width=28, activestyle="dotbox")
        scrollL = ttk.Scrollbar(left, orient="vertical", command=self._tags_lb.yview)
        self._tags_lb.configure(yscrollcommand=scrollL.set)
        scrollL.pack(side="right", fill="y")
        self._tags_lb.pack(fill="both", expand=True)
        self._tags_lb.bind("<Double-1>", lambda _e: self._add_selected_tags())

        ttk.Button(left, text=">> Agregar selección", command=self._add_selected_tags).pack(pady=(6, 2))
        ttk.Button(left, text=">> Agregar nuevo tag", command=self._add_new_tag).pack(pady=(0, 4))

        # Right: template definition
        right = ttk.LabelFrame(frame, text="Definición de plantilla  (doble-click = editar)", padding=5)
        right.pack(side="right", fill="both", expand=True)

        cols = ("tag", "tipo", "etiqueta")
        self._tree = ttk.Treeview(right, columns=cols, show="headings", height=18, selectmode="browse")
        self._tree.heading("tag", text="Tag")
        self._tree.heading("tipo", text="Tipo")
        self._tree.heading("etiqueta", text="Etiqueta / Nombre")
        self._tree.column("tag", width=130, anchor="center")
        self._tree.column("tipo", width=100, anchor="center")
        self._tree.column("etiqueta", width=180)
        scrollR = ttk.Scrollbar(right, orient="vertical", command=self._tree.yview)
        self._tree.configure(yscrollcommand=scrollR.set)
        scrollR.pack(side="right", fill="y")
        self._tree.pack(fill="both", expand=True)
        self._tree.bind("<Double-1>", self._edit_item)

        btns = ttk.Frame(right)
        btns.pack(fill="x", pady=(5, 0))
        ttk.Button(btns, text="↑ Subir", command=self._move_up).pack(side="left", padx=2)
        ttk.Button(btns, text="↓ Bajar", command=self._move_down).pack(side="left", padx=2)
        ttk.Button(btns, text="Editar", command=self._edit_item).pack(side="left", padx=2)
        ttk.Button(btns, text="Eliminar", command=self._remove_item).pack(side="left", padx=2)
        ttk.Button(btns, text="Limpiar todo", command=self._clear_all).pack(side="right", padx=2)

    def _build_bottom(self):
        out_frame = ttk.LabelFrame(self.root, text="Archivo de salida", padding=8)
        out_frame.pack(fill="x", padx=10, pady=(4, 4))

        ttk.Entry(out_frame, textvariable=self.output_path, width=60).pack(side="left", padx=(0, 5))
        ttk.Button(out_frame, text="Examinar", command=self._browse_output).pack(side="left")

        actions = ttk.Frame(self.root)
        actions.pack(fill="x", padx=10, pady=(2, 8))
        ttk.Button(actions, text="Guardar config JSON", command=self._save_config).pack(side="left", padx=4)
        ttk.Button(actions, text="Cargar config JSON", command=self._load_config).pack(side="left", padx=4)
        ttk.Button(
            actions, text="  Generar Plantilla Word  ",
            command=self._generate_template
        ).pack(side="right", padx=4)

    # ------------------------------------------------------------------
    # Actions
    # ------------------------------------------------------------------

    def _browse_source(self):
        path = filedialog.askopenfilename(
            title="Seleccionar plantilla base",
            filetypes=[("Word", "*.docx"), ("Todos", "*.*")]
        )
        if path:
            self.source_path.set(path)
            self._analyze_tags()

    def _analyze_tags(self):
        path = self.source_path.get().strip()
        if not path or not os.path.exists(path):
            messagebox.showerror("Error", "Selecciona un archivo .docx válido.")
            return
        try:
            tags = extract_tags_from_doc(path)
            self.detected_tags = tags
            self._tags_lb.delete(0, tk.END)
            for t in tags:
                self._tags_lb.insert(tk.END, f"<{t}>")
            messagebox.showinfo("Análisis completado", f"{len(tags)} tag(s) único(s) encontrado(s).")
        except Exception as exc:
            messagebox.showerror("Error al analizar", str(exc))

    def _add_selected_tags(self):
        indices = self._tags_lb.curselection()
        if not indices:
            messagebox.showwarning("Aviso", "Selecciona al menos un tag de la lista.")
            return
        for i in indices:
            tag = self.detected_tags[i]
            dlg = TagDialog(self.root, tag=tag, etiqueta=tag)
            if dlg.result:
                self.template_items.append(dlg.result)
        self._refresh_tree()

    def _add_new_tag(self):
        dlg = TagDialog(self.root)
        if dlg.result:
            self.template_items.append(dlg.result)
            self._refresh_tree()

    def _refresh_tree(self):
        self._tree.delete(*self._tree.get_children())
        for item in self.template_items:
            self._tree.insert("", "end", values=(f"<{item['tag']}>", item["tipo"], item["etiqueta"]))

    def _selected_index(self) -> int | None:
        sel = self._tree.selection()
        if not sel:
            return None
        return self._tree.index(sel[0])

    def _edit_item(self, _event=None):
        idx = self._selected_index()
        if idx is None:
            return
        item = self.template_items[idx]
        dlg = TagDialog(self.root, tag=item["tag"], tipo=item["tipo"], etiqueta=item["etiqueta"])
        if dlg.result:
            self.template_items[idx] = dlg.result
            self._refresh_tree()
            # Reselect same row
            children = self._tree.get_children()
            if idx < len(children):
                self._tree.selection_set(children[idx])

    def _remove_item(self):
        idx = self._selected_index()
        if idx is None:
            return
        self.template_items.pop(idx)
        self._refresh_tree()

    def _move_up(self):
        idx = self._selected_index()
        if idx is None or idx == 0:
            return
        self.template_items[idx - 1], self.template_items[idx] = (
            self.template_items[idx], self.template_items[idx - 1]
        )
        self._refresh_tree()
        self._tree.selection_set(self._tree.get_children()[idx - 1])

    def _move_down(self):
        idx = self._selected_index()
        if idx is None or idx >= len(self.template_items) - 1:
            return
        self.template_items[idx], self.template_items[idx + 1] = (
            self.template_items[idx + 1], self.template_items[idx]
        )
        self._refresh_tree()
        self._tree.selection_set(self._tree.get_children()[idx + 1])

    def _clear_all(self):
        if messagebox.askyesno("Confirmar", "¿Limpiar toda la definición de plantilla?"):
            self.template_items.clear()
            self._refresh_tree()

    def _browse_output(self):
        path = filedialog.asksaveasfilename(
            title="Guardar plantilla generada",
            defaultextension=".docx",
            filetypes=[("Word", "*.docx")]
        )
        if path:
            self.output_path.set(path)

    # ------------------------------------------------------------------
    # Config persistence
    # ------------------------------------------------------------------

    def _save_config(self):
        path = filedialog.asksaveasfilename(
            title="Guardar configuración",
            defaultextension=".json",
            filetypes=[("JSON", "*.json")]
        )
        if not path:
            return
        config = {
            "source": self.source_path.get(),
            "output": self.output_path.get(),
            "items": self.template_items,
        }
        with open(path, "w", encoding="utf-8") as f:
            json.dump(config, f, ensure_ascii=False, indent=2)
        messagebox.showinfo("Guardado", f"Configuración guardada en:\n{path}")

    def _load_config(self):
        path = filedialog.askopenfilename(
            title="Cargar configuración",
            filetypes=[("JSON", "*.json")]
        )
        if not path:
            return
        try:
            with open(path, encoding="utf-8") as f:
                config = json.load(f)
            self.source_path.set(config.get("source", ""))
            self.output_path.set(config.get("output", ""))
            self.template_items = config.get("items", [])
            self._refresh_tree()
            if self.source_path.get() and os.path.exists(self.source_path.get()):
                self._analyze_tags()
            messagebox.showinfo("Cargado", "Configuración cargada.")
        except Exception as exc:
            messagebox.showerror("Error", str(exc))

    # ------------------------------------------------------------------
    # Generation
    # ------------------------------------------------------------------

    def _generate_template(self):
        if not self.template_items:
            messagebox.showwarning("Aviso", "Agrega al menos un tag a la definición.")
            return

        out = self.output_path.get().strip()
        if not out:
            out = filedialog.asksaveasfilename(
                title="Guardar plantilla generada",
                defaultextension=".docx",
                filetypes=[("Word", "*.docx")]
            )
            if not out:
                return
            self.output_path.set(out)

        src = self.source_path.get().strip()

        try:
            if src and os.path.exists(src):
                doc = self._build_from_source(src)
            else:
                doc = self._build_blank()

            doc.save(out)
            messagebox.showinfo("Listo", f"Plantilla generada correctamente:\n{out}")
        except Exception as exc:
            messagebox.showerror("Error al generar", str(exc))

    def _build_from_source(self, src_path: str) -> Document:
        """
        Crea un nuevo documento copiando los párrafos de la plantilla fuente
        que contienen cada tag, en el orden definido.
        Si un tag no existe en la fuente, se inserta como párrafo simple.
        """
        src_doc = Document(src_path)
        tag_para_map = build_tag_para_map(src_doc)

        new_doc = Document()
        # Remove default empty paragraph
        for p in list(new_doc.paragraphs):
            p._element.getparent().remove(p._element)

        for item in self.template_items:
            tag = item["tag"]
            if tag in tag_para_map:
                copy_paragraph_to_doc(new_doc, tag_para_map[tag])
            else:
                para = new_doc.add_paragraph()
                para.add_run(f"<{tag}>")

            add_meta_paragraph(new_doc, item["etiqueta"], item["tipo"])

        return new_doc

    def _build_blank(self) -> Document:
        """Genera plantilla sin fuente: párrafo simple por tag."""
        doc = Document()
        for p in list(doc.paragraphs):
            p._element.getparent().remove(p._element)

        for item in self.template_items:
            para = doc.add_paragraph()
            para.add_run(f"<{item['tag']}>")
            add_meta_paragraph(doc, item["etiqueta"], item["tipo"])

        return doc


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    root = tk.Tk()
    app = TemplateGeneratorApp(root)
    root.mainloop()
