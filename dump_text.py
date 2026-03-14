import sys
import json
from utils.pdf_parser import *

def dump_info(pdf_path):
    # ── 1. TEXT EXTRACTION ────────────────────────────────────────────
    plumber_pages = []
    try:
        with pdfplumber.open(pdf_path) as p:
            for page in p.pages: plumber_pages.append(page.extract_text() or '')
    except Exception as e:
        print("Pdfplumber error", e)
    clean = strip_cids('\n'.join(plumber_pages))

    try:
        images = convert_from_path(pdf_path, poppler_path=POPPLER_PATH, dpi=300)
        ocr_config = r'--oem 3 --psm 4'
        pages_raw = []
        for i, img in enumerate(images, 1):
            txt = pytesseract.image_to_string(img, lang="mar+eng+osd", config=ocr_config)
            pages_raw.append(txt)
    except Exception as e:
        print(f"OCR Error: {e}", file=sys.stderr)
        return

    raw = '\n'.join(pages_raw)
    raw = strip_page_breaks(raw)
    sec = chunk_sections(raw)

    with open("dump_raw.txt", "w", encoding="utf-8") as f:
        f.write("--- RAW ---\n")
        f.write(raw)
        f.write("\n\n--- CLEAN ---\n")
        f.write(clean)
    
    with open("dump_secs.json", "w", encoding="utf-8") as f:
        json.dump(sec, f, ensure_ascii=False, indent=2)

    print("Dumped to dump_raw.txt and dump_secs.json")

if __name__ == "__main__":
    dump_info(sys.argv[1])
