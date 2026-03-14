import sys
import pdfplumber
import pytesseract
import os
from pdf2image import convert_from_path
from utils.pdf_parser import chunk_sections, extract_complainant_name

pdf_path = sys.argv[1]

# Set environment
os.environ['TESSDATA_PREFIX'] = r"C:\Users\VAIBHAV\Desktop\pdf-to-excel-api\tessdata"
POPPLER_PATH = r"C:\Users\VAIBHAV\Desktop\pdf-to-excel-api\poppler-24.02.0\Library\bin"
pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

# Text Extraction
plumber_pages = []
try:
    with pdfplumber.open(pdf_path) as p:
        for page in p.pages:
            plumber_pages.append(page.extract_text() or '')
except Exception as e:
    print("plumber err", e)
    pass

clean = '\n'.join(plumber_pages)

try:
    images = convert_from_path(pdf_path, poppler_path=POPPLER_PATH, dpi=300)
    pages_raw = []
    print(f"Pages to OCR: {len(images)}")
    for img in images:
        txt = pytesseract.image_to_string(img, lang="mar+eng+osd", config=r'--oem 3 --psm 4')
        pages_raw.append(txt)
    raw = '\n'.join(pages_raw)
except Exception as e:
    print(f"OCR Error: {e}")
    raw = ""

sec_raw = chunk_sections(raw)
s6_raw = sec_raw.get('6', '')

print("--- S6 (RAW) ---")
print(s6_raw)

name = extract_complainant_name(s6_raw)
print("\n--- Extracted Name ---")
print(name)

# Let's also check Plumber
sec_clean = chunk_sections(clean)
name_clean = extract_complainant_name(sec_clean.get('6', ''))
print("\n--- Extracted Name (Plumber) ---")
print(name_clean)

with open('dump_s6_new_pdf.txt', 'w', encoding='utf-8') as f:
    f.write(s6_raw)
with open('dump_s6_clean_new_pdf.txt', 'w', encoding='utf-8') as f:
    f.write(sec_clean.get('6', ''))
