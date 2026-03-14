import re
block = "No. (Đ.): 16301000"
m_no = re.search(r'(?:No|क्र)\.?[\)\s:\-]*([A-Za-z0-9]+)', block, re.IGNORECASE)
if m_no: print("Original:", m_no.group(1).strip())
else: print("Original: NO MATCH!")
