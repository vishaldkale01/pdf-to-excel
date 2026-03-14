import re

sec6 = """
Complainant / Informant (तक्कारदार / माहिती देणारा):

(9) Name (नाव): ए एस आय विजय श्रीरंग omens
ब नं 1609 पो स्टे उरळ

(9)  Father's/Husband's Name (वडिलांचे/पतीचे नाव):
"""

m = re.search(r'(?:\([^\)]+\)?|)\s*(?:Name|\u0928\u093e\u0935)\s*[\(\u0928\u093e\u0935\)]*[\s\:\-]*([^\n0-9]+)', sec6, re.IGNORECASE)
if m:
    val = m.group(1).strip()
    val = re.split(r'ब\s*नं', val)[0].strip()
    print("Match:", val)
else:
    print("NO MATCH")
