# ---------------------------------------------------------------------------
# Corrección de la entrada por teclado de ș y ț (rumano)
#
# Tk 8.6 en Windows pasa el carácter tecleado por la página de códigos ANSI de
# la distribución de teclado activa. El teclado rumano usa cp1250, que tiene
# ş y ţ con cedilla pero NO ș y ț con coma (U+0219 / U+021B), que es lo que
# produce el teclado «Rumano (Estándar)». Resultado: al teclearlas, el campo
# recibe "?" en su lugar. ă, â e î sí existen en cp1250 y llegan bien.
#
# El carácter correcto no se pierde del todo: Tk lo conserva en el keysym del
# evento (keysym_num = 0x219 para ș). Aquí se añade, después de la inserción
# estándar de cada clase de campo de texto, un paso que detecta ese "?" falso
# y lo sustituye por el carácter que de verdad se tecleó.
#
# Un "?" tecleado de verdad no se toca: su keysym es el de "?" (63).
# ---------------------------------------------------------------------------
import tkinter as tk

# Clases de widget que insertan texto al teclear.
_CLASES_TEXTO = ("Entry", "TEntry", "TCombobox", "Spinbox", "TSpinbox", "Text")

# Tk/X11 codifica los keysym Unicode fuera de Latin-1 sumando este prefijo.
_PREFIJO_UNICODE = 0x01000000


def caracter_real(event) -> str | None:
    """Devuelve el carácter que se tecleó si Tk lo entregó como "?" por error."""
    if event.char != "?":
        return None
    codigo = event.keysym_num
    if codigo >= _PREFIJO_UNICODE:
        codigo -= _PREFIJO_UNICODE
    # ASCII (incluido el propio "?") o fuera de rango: no hay nada que corregir.
    if codigo <= 0x7F or codigo > 0x10FFFF:
        return None
    real = chr(codigo)
    return real if real.isprintable() else None


def _es_editable(widget) -> bool:
    try:
        return str(widget.cget("state")) not in ("disabled", "readonly")
    except tk.TclError:
        return True


def _corregir(event) -> None:
    real = caracter_real(event)
    if real is None:
        return
    w = event.widget
    if not _es_editable(w):
        return
    try:
        if w.winfo_class() == "Text":
            if w.get("insert -1c") == "?":
                w.delete("insert -1c")
                w.insert("insert", real)
        else:
            pos = int(w.index("insert"))
            if pos > 0 and w.get()[pos - 1] == "?":
                w.delete(pos - 1)
                w.insert(pos - 1, real)
    except (tk.TclError, AttributeError, ValueError):
        pass


def instalar_correccion_teclado(widget) -> list[str]:
    """Activa la corrección en todos los campos de texto de la aplicación.

    Se engancha a los bindings de clase con ``add="+"``: la inserción normal
    de Tk sigue ocurriendo y este paso corre justo detrás, en el mismo evento.
    Basta con llamarla una vez; cubre también las ventanas que se abran luego.
    Devuelve las clases enganchadas.
    """
    for clase in _CLASES_TEXTO:
        widget.bind_class(clase, "<KeyPress>", _corregir, add="+")
    return list(_CLASES_TEXTO)
