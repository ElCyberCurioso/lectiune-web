# ---------------------------------------------------------------------------
# Rueda del ratón sobre desplegables y contadores
#
# Tk trae bindings de clase que hacen que la rueda cambie el valor de un
# ttk.Combobox o un ttk.Spinbox:
#
#     bind TCombobox <MouseWheel> { ttk::combobox::Scroll %W ... }
#     bind TSpinbox  <MouseWheel> { ttk::spinbox::Scroll  %W ... }
#
# En Windows la rueda se entrega al widget que tiene el foco, no al que está
# bajo el puntero. Así que después de elegir un valor en un desplegable, basta
# con girar la rueda para desplazar la ventana —en cualquier parte de ella—
# para que ese valor cambie solo, sin que se note. Los datos acaban mal en el
# documento final.
#
# La rueda nunca debe modificar un valor ya elegido: aquí se quitan esos
# bindings de clase. Al ser de clase, una sola llamada cubre toda la
# aplicación, incluidas las ventanas que se abran después.
# ---------------------------------------------------------------------------

# Clases afectadas, en sus variantes ttk y Tk clásica.
_CLASES = ("TCombobox", "TSpinbox", "Spinbox")

# Windows y macOS usan <MouseWheel>; X11 manda botones 4 y 5.
_EVENTOS_RUEDA = ("<MouseWheel>", "<Button-4>", "<Button-5>",
                  "<Shift-MouseWheel>")


def neutralizar_rueda(widget) -> list[str]:
    """Quita los bindings de rueda de desplegables y contadores.

    Hay que llamarla una vez por intérprete Tk, con cualquier widget. Devuelve
    la lista de bindings retirados, para poder comprobarlo en las pruebas.

    Desplazar la ventana sigue funcionando con el puntero encima de estos
    campos: el desplazamiento lo manejan los bindings del propio canvas y los
    de ``bind_all``, que no se tocan aquí.
    """
    retirados: list[str] = []
    for clase in _CLASES:
        try:
            existentes = set(widget.bind_class(clase))
        except Exception:
            continue
        for evento in _EVENTOS_RUEDA:
            if evento in existentes:
                widget.unbind_class(clase, evento)
                retirados.append(f"{clase} {evento}")
    return retirados
