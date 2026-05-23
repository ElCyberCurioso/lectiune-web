import pytesseract
from pdf2image import convert_from_path
import re

def clean_text(text):
    # 1. eliminar palabras cortadas con guión por salto de línea
    text = re.sub(r'-\n', '', text)

    # 2. convertir saltos simples en espacio
    text = re.sub(r'(?<!\n)\n(?!\n)', ' ', text)

    # 3. normalizar espacios múltiples
    text = re.sub(r'\s+', ' ', text)

    # 4. mantener párrafos (doble salto)
    text = re.sub(r' ?\n\n ?', '\n\n', text)

    return text.strip()


def ocr_pdf(path):
    images = convert_from_path(path, dpi=300)

    full_text = ""

    for img in images:
        raw_text = pytesseract.image_to_string(img, lang="spa+eng")
        full_text += raw_text + "\n"

    return clean_text(full_text)


text = ocr_pdf("documento.pdf")

print(text)