import re

text_for_io = """(2) Directed (Name of 1.0.) (तपास अधिका-याचे नाव): Rank (हृद्‌दा): पोलीस हवालदार
VIJAYSING SHRIRANG ZAKARDE

No. (%.): POBN62915 to take up the Investigation (तपास करण्याचे अधिकार"""

def get_io():
    rank = ''
    # Using a stronger match: finding 'Rank' followed by some garbage up to a colon, then capturing the rest of line
    m_rank = re.search(r'(?:Rank|हुद्दा|हृद्‌दा)[^:]*:\s*([^\n\(0-9]+)', text_for_io, re.IGNORECASE)
    if m_rank:
        rank = m_rank.group(1).strip()
        
    name = ''
    lines = text_for_io.splitlines()
    for i, l in enumerate(lines):
        if 'Directed' in l or 'तपास अधिका-याचे' in l:
            if i + 1 < len(lines) and lines[i+1].strip():
                name = lines[i+1].strip()
            elif bool(re.search(r'[A-Za-z\u0900-\u097F\s]{5,}', re.sub(r'Rank.*?$', '', l, flags=re.IGNORECASE).replace('Directed', '').replace('(Name of 1.0.)', '').replace('(तपास अधिका-याचे नाव):', ''))):
                name = re.sub(r'Rank.*?$', '', l, flags=re.IGNORECASE).replace('Directed', '').replace('(Name of 1.0.)', '').replace('(तपास अधिका-याचे नाव):', '').strip()
            
    return name, rank

print("IO:", get_io())
