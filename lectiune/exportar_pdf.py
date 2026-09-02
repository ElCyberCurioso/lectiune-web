# ---------------------------------------------------------------------------
# Exportación de .docx a PDF usando Microsoft Word (COM)
# ---------------------------------------------------------------------------
import os
import shutil
import tempfile
import threading

# Formato de exportación de Word: wdExportFormatPDF
_WD_EXPORT_PDF = 17

# Si Word abre un diálogo modal (documento bloqueado, conversión de formato…)
# se queda esperando para siempre, y como corre invisible no se ve nada.
# Pasado este tiempo se aborta y se informa.
_LIMITE_SEGUNDOS = 240


class ErrorExportacion(RuntimeError):
    """Fallo al convertir el documento a PDF."""


def _comprobar_dependencias() -> None:
    try:
        import win32com.client  # noqa: F401
    except ImportError as exc:
        raise ErrorExportacion(
            "pywin32 no está instalado.\n"
            "Ejecute:  pip install pywin32"
        ) from exc


def _convertir(ruta_docx: str, ruta_pdf: str) -> None:
    """Abre el documento en Word y lo exporta. Bloqueante."""
    import pythoncom
    import win32com.client

    pythoncom.CoInitialize()
    word = None
    doc = None
    try:
        try:
            word = win32com.client.DispatchEx("Word.Application")
        except Exception as exc:
            raise ErrorExportacion(
                "No se pudo iniciar Microsoft Word.\n"
                "Compruebe que está instalado."
            ) from exc

        word.Visible = False
        word.DisplayAlerts = 0          # wdAlertsNone

        try:
            doc = word.Documents.Open(
                ruta_docx,
                ConfirmConversions=False,   # sin diálogo de conversión
                ReadOnly=True,
                AddToRecentFiles=False,
                Revert=False,
                Visible=False,
            )
            doc.ExportAsFixedFormat(OutputFileName=ruta_pdf,
                                    ExportFormat=_WD_EXPORT_PDF)
        except Exception as exc:
            raise ErrorExportacion(f"Word no pudo convertir el documento:\n{exc}") from exc
    finally:
        if doc is not None:
            try:
                doc.Close(SaveChanges=False)
            except Exception:
                pass
        if word is not None:
            try:
                word.Quit()
            except Exception:
                pass
        pythoncom.CoUninitialize()


def docx_a_pdf(ruta_docx: str, ruta_pdf: str | None = None,
               limite_segundos: int = _LIMITE_SEGUNDOS) -> str:
    """Convierte *ruta_docx* a PDF con Word y devuelve la ruta del PDF.

    Word trabaja sobre una copia temporal: si el documento original está
    abierto en Word o LibreOffice, su bloqueo haría que Word esperase
    indefinidamente en un diálogo que nadie puede ver.
    """
    _comprobar_dependencias()

    ruta_docx = os.path.abspath(ruta_docx)
    if not os.path.exists(ruta_docx):
        raise ErrorExportacion(f"No existe el archivo:\n{ruta_docx}")

    if not ruta_pdf:
        ruta_pdf = os.path.splitext(ruta_docx)[0] + ".pdf"
    ruta_pdf = os.path.abspath(ruta_pdf)

    tmp = tempfile.NamedTemporaryFile(delete=False, suffix='.docx')
    tmp.close()
    try:
        try:
            shutil.copy2(ruta_docx, tmp.name)
        except OSError as exc:
            raise ErrorExportacion(
                f"No se pudo leer el documento:\n{exc}") from exc

        # La llamada a Word puede bloquearse: se vigila desde fuera.
        fallo: dict = {}

        def _trabajo():
            try:
                _convertir(tmp.name, ruta_pdf)
            except BaseException as exc:      # se relanza en el hilo llamante
                fallo['exc'] = exc

        hilo = threading.Thread(target=_trabajo, daemon=True)
        hilo.start()
        hilo.join(limite_segundos)

        if hilo.is_alive():
            raise ErrorExportacion(
                f"Word no respondió en {limite_segundos} segundos.\n\n"
                "Suele deberse a una instancia de Word bloqueada de un intento "
                "anterior. Cierre Word (o termine WINWORD.EXE en el "
                "Administrador de tareas) y vuelva a intentarlo."
            )
        if 'exc' in fallo:
            raise fallo['exc']
    finally:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass

    if not os.path.exists(ruta_pdf):
        raise ErrorExportacion("Word terminó sin generar el PDF.")

    return ruta_pdf
