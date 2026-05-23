"""
Generador de Documentos de Lecciones — punto de entrada.

La lógica está organizada en el paquete `lectiune/`:
  lectiune/constantes.py    — datos estáticos (libros, meses, cadenas PDF)
  lectiune/i18n.py          — textos UI (_TEXTOS) y paletas de color (TEMAS)
  lectiune/biblia.py        — scraping de versículos bíblicos
  lectiune/datos.py         — modelo DatosLeccion
  lectiune/generador.py     — funciones puras de manipulación Word
  lectiune/ui/formulario.py — ventana FormularioLeccion
  lectiune/ui/app.py        — clase principal GeneradorDocumentos
"""
import tkinter as tk

from lectiune.ui.app import GeneradorDocumentos


def main() -> None:
    root = tk.Tk()
    GeneradorDocumentos(root)
    root.mainloop()


if __name__ == "__main__":
    main()
