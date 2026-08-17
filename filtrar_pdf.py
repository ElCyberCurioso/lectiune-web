import os
from pypdf import PdfReader, PdfWriter

from lectiune.constantes import CADENAS_PDF, normalizar_diacriticos

def filter_pdf_pages(input_path, output_path, search_strings):
    if not os.path.exists(input_path):
        print(f"Error: El archivo de entrada '{input_path}' no existe.")
        return

    try:
        reader = PdfReader(input_path)
        writer = PdfWriter()
        
        pages_kept = 0
        
        for i, page in enumerate(reader.pages):
            text = page.extract_text()
            if text:
                # El PDF puede traer diacríticos con cedilla o con coma
                text = normalizar_diacriticos(text)
                # Check if any of the search strings are in the text
                # Using a simple substring check. 
                # Note: text extraction might not be perfect, spaces might vary.
                found = False
                for s in search_strings:
                    if normalizar_diacriticos(s) in text:
                        found = True
                        break
                
                if found:
                    writer.add_page(page)
                    pages_kept += 1
                    # print(f"Página {i+1} añadida.") # Optional verbose logging
            else:
                print(f"Advertencia: No se pudo extraer texto de la página {i+1}.")

        if pages_kept > 0:
            with open(output_path, "wb") as f:
                writer.write(f)
            print(f"Proceso completado. Se guardaron {pages_kept} páginas en '{output_path}'.")
        else:
            print("No se encontraron páginas que coincidan con los criterios de búsqueda.")

    except Exception as e:
        print(f"Ocurrió un error al procesar el PDF: {e}")

if __name__ == "__main__":
    input_pdf = "SB_Instructori_2_2026_BT.pdf"
    output_pdf = "SB_Instructori_2_2026_BT_Filtrado.pdf"
    
    # Cadenas a buscar
    target_strings = CADENAS_PDF

    print(f"Iniciando filtrado de '{input_pdf}'...")
    filter_pdf_pages(input_pdf, output_pdf, target_strings)

