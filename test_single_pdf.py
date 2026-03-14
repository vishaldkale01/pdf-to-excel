import sys
import os
from utils.pdf_parser import parse_fir, create_excel

if sys.platform == 'win32':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

def check_single_pdf(pdf_path):
    if not os.path.exists(pdf_path):
        print(f"Error: File not found at '{pdf_path}'")
        return
    
    print(f"--- Processing: {os.path.basename(pdf_path)} ---")
    try:
        data = parse_fir(pdf_path)
        print("\n[ Extracted Data ]")
        for key, value in data.items():
            print(f"{key.ljust(15)} : {value}")
            
        # Optional: Save it to a single Excel file to check formatting
        output_excel = os.path.basename(pdf_path).replace('.pdf', '_test_output.xlsx')
        create_excel([data], output_excel)
        print(f"\n✅ Single Excel generated: {output_excel}")
        
    except Exception as e:
        print(f"❌ Error parsing file: {e}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python test_single_pdf.py <path_to_pdf>")
        print("Example: python test_single_pdf.py ref/AKOLA_AKOT-FILE_2025_0350,2025_15_07_2025 20_12_00.pdf")
    else:
        pdf_path = sys.argv[1]
        check_single_pdf(pdf_path)
