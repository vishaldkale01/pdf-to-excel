"""
FIR PDF → Excel Extractor  (Akola/Akot, 2025)
"""
import pdfplumber, re, os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

import pytesseract
from pdf2image import convert_from_path

# ─── TESSERACT OCR CONFIGURATION ─────────────────────────────────────────────
os.environ['TESSDATA_PREFIX'] = r"C:\Users\VAIBHAV\Desktop\pdf-to-excel-api\tessdata"
POPPLER_PATH = r"C:\Users\VAIBHAV\Desktop\pdf-to-excel-api\poppler-24.02.0\Library\bin"
pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

def strip_cids(text):
    return re.sub(r'\(cid:\d+\)', '', text)

CATTLE_KW  = ['गोव','गाय','बैल','मांस','किलो','कलो','कत','तकड','ोठोठे','ाढे गा','बल ']
VEHICLE_KW = ['गाडी','ाकल','वाहन','माक','चेस','chassis']
VREG       = re.compile(r'[A-Z]{2}\s*\d{2}|MH\s*\d{2}|Mh\s*\d{2}', re.IGNORECASE)

def classify_desc(desc):
    """Split a description cell into (cattle_text, vehicle_text)."""
    has_cattle  = any(k in desc for k in CATTLE_KW)
    has_vehicle = any(k in desc for k in VEHICLE_KW) or bool(VREG.search(desc))
    if has_cattle and has_vehicle:
        # Mixed — split at vehicle keyword or registration
        parts = re.split(r'((?:[A-Z]{2}\s*\d{2}|Mh\s*\d{2}|गाडी\s*माक))', desc, maxsplit=1)
        if len(parts) >= 3:
            return parts[0].strip(), (parts[1]+parts[2]).strip()
        return desc, ''
    elif has_vehicle:
        return '', desc
    elif has_cattle:
        return desc, ''
    return '', ''

# OCR mis-reads of vehicle series letters (e.g., 'T' → '1\'' or 'I' → '1')
_OCR_VEHICLE_FIXES = [
    (re.compile(r"1['`\u2019]", re.IGNORECASE), 'T'),  # 1' → T
    (re.compile(r"1\."),                         'I'),  # 1. → I
]

def _normalize_vehicle_no(raw_reg):
    """Normalize a raw vehicle registration string: transliterate Marathi, remove OCR junk."""
    marathi_map = {
        'एम': 'M', 'एच': 'H', 'एल': 'L', 'एल्': 'L', 'आर': 'R', 'एस': 'S',
        'ओ': 'O', 'पी': 'P', 'टी': 'T', 'ए': 'A', 'ह': 'H', 'इ': 'E', 'अ': 'A'
    }
    s = raw_reg.strip()
    # Apply Marathi transliteration first
    for mar, eng in marathi_map.items():
        s = s.replace(mar, eng)
    # Apply OCR character fixes (e.g. 1' → T) BEFORE stripping
    for pat, repl in _OCR_VEHICLE_FIXES:
        s = pat.sub(repl, s)
    # Keep only alphanumeric + hyphen, collapse whitespace
    s = re.sub(r'[^A-Z0-9\-]', '', ''.join(s.split()).upper())
    return s

def extract_vehicle_numbers(text):
    """
    Find all MH vehicle registration numbers in text.
    Handles OCR variants where T→1' or I→1, Mh mixed case, etc.
    Pattern: <StateCode>-<DistrictNo>-<SeriesLetter>-<UniqueNo>
    e.g.  MH-29-T-6639  or mangled  Mh 291' 6639
    """
    # Pre-correct common OCR artifacts in the text before applying regex
    corrected = text
    for pat, repl in _OCR_VEHICLE_FIXES:
        corrected = pat.sub(lambda m, r=repl: r, corrected)

    v_regex = (
        r'((?:MH|एम\s*एच|एम\s*ह|प\s*एच|एम\s*इ|एम\s*अ|ए\s*एच|एम\s*श|एम\s*\n\s*एच)'
        r'[\s\-]*[\d\u0966-\u096F]{1,2}[\s\-]*'
        r'(?:[A-Z]{1,2}|[\u0900-\u097F]{1,3})'
        r'[\s\-]*[\d\u0966-\u096F]{4})'
    )
    v_matches = re.findall(v_regex, corrected, re.IGNORECASE)

    seen = set()
    all_regs = []
    for r in v_matches:
        normalized = _normalize_vehicle_no(r)
        if len(normalized) > 5 and normalized not in seen:
            seen.add(normalized)
            all_regs.append(normalized)

    return ' | '.join(all_regs[:3]) if all_regs else ''

# ─── PAGE-BREAK ARTIFACT STRIPPER ────────────────────────────────────────────

# These patterns appear repeatedly in FIR PDFs at every page boundary.
# They are form headers/footers and should be removed before section splitting.
_PAGE_BREAK_PATTERNS = [
    re.compile(r'N\.C\.R\.B\s*\(.*?\)\s*\n?.*?एकीकृत.*?फॉर्म.*?\n?', re.IGNORECASE | re.DOTALL),
    re.compile(r'1\s*[\.\-]\s*1\s*[\.\-].*?एकीकृत.*?फॉर्म[^\\n]{0,80}', re.IGNORECASE),
    re.compile(r'एन\.सी\.आर\.बी[^\n]{0,80}', re.IGNORECASE),
    re.compile(r'\(एन\.सी\.आर\.बी\)[^\n]{0,80}', re.IGNORECASE),
]

def strip_page_breaks(text):
    """Remove NCRB form header/footer lines that appear at every page boundary."""
    for pat in _PAGE_BREAK_PATTERNS:
        text = pat.sub('\n', text)
    return text


# ─── SECTION SPLITTER ────────────────────────────────────────────────────────

def chunk_sections(raw_text):
    """
    Split the full OCR text into a dict keyed by section number (as string).
    Uses known FIR section keywords to anchor each boundary, making it robust
    to OCR noise where random numbers appear in the text.
    Returns: {'1': 'text of sec 1', '2': 'text of sec 2', ...}
    """
def chunk_sections(raw_text):
    """
    Splits the raw OCR text into logical sections based on FIR standard headers.
    Uses a linear search to ensure sections are found in the correct order.
    """
    # Keys must be strings in numerical order for the linear search to follow the FIR structure
    ANCHORS = [
        ('1',  r'District|\u091c\u093f\u0932\u094d\u0939\u093e|FIR\s*No'),
        ('2',  r'Acts|Sections|\u0905\u0927\u093f\u0928\u093f\u092f\u092e|\u0915\u0932\u092e'),
        ('3',  r'Occurrence|\u0917\u0941\u0928\u094d\u0939\u094d\u092f\u093e\u091a\u0940\s*\u092e\u093e\u0939\u093f\u0924\u0940'),
        ('4',  r'Type\s*of\s*Information|\u092e\u093e\u0939\u093f\u0924\u0940\u091a\u093e\s*\u092a\u094d\u0930\u0915\u093e\u0930'),
        ('5',  r'Place\s*of\s*Occurrence|\u0918\u091f\u0928\u093e\u0938\u094d\u0925\u0933'),
        ('6',  r'Complainant|Informant|\u0924\u0915\u094d\u0930\u093e\u0930\u0926\u093e\u0930'),
        ('7',  r'Details\s*of\s*known|suspected.*?accused|\u0906\u0930\u094b\u092a\u0940\u0902\u091a\u0947\s*\u0938\u0902\u092a\u0942\u0930\u094d\u0923\s*\u0924\u092a\u0936\u0940\u0932'),
        ('8',  r'Reasons\s*for\s*delay|\u0935\u093f\u0932\u0902\u092c\u093e\u091a\u0940\s*\u0915\u093e\u0930\u0923\u0947'),
        ('9',  r'Particulars\s*of\s*properties|\u092e\u093e\u0932\u092e\u0924\u094d\u0924\u0947\u091a\u093e\s*\u0924\u092a\u0936\u0940\u0932'),
        ('10', r'Total\s*value|\u092e\u093e\u0932\u092e\u0924\u094d\u0924\u0947\u091a\u0947\s*\u090f\u0915\u0942\u0923\s*\u092e\u0941\u0932\u094d\u092f'),
        ('11', r'Directed|I\.O\.|\u0924\u092a\u093e\u0938\s*\u0905\u0927\u093f\u0915\u093e\u0930\u094d\u092f\u093e\u091a\u0947\s*\u0928\u093e\u0935'),
        ('12', r'Information\s*contents|First\s*Information\s*contents|\u0939\u0915\u093f[\u0915\u0917]\u0924'),
        ('13', r'Action\s*taken|Signature\s*of\s*Officer|\u0915\u0947\u0932\u0947\u0932\u0940\s*\u0915\u093e\u0930\u0935\u093e\u0908|\u0920\u093e\u0923\u0947\s*\u092a\u094d\u0930\u092d\u093e\u0930\u0940\s*\u0905\u0927\u093f\u0915\u093e\u0930\u094d\u092f\u093e\u091a\u0940\s*\u0938\u094d\u0935\u093e\u0915\u094d\u0937\u0930\u0940'),
    ]

    found_offsets = []
    mar_digits = ['०','१','२','३','४','५','६','७','८','९']

    for sec_num, anchor in ANCHORS:
        # Build a regex that handles 1 or 2 digits (ASCII or Marathi)
        if len(sec_num) == 1:
            m_digit = mar_digits[int(sec_num)]
            digit_pat = f"[{sec_num}{m_digit}]"
        else:
            m_digit = "".join(mar_digits[int(d)] for d in sec_num)
            digit_pat = f"(?:{sec_num}|{m_digit})"
            
        full_pat = re.compile(
            r'(?:^|\n)[ \t]*(?:' + digit_pat + r'[^\n]{0,100}?)?(?=' + anchor + r')',
            re.IGNORECASE | re.MULTILINE
        )
        
        # Search independently for each section from the start of the whole text
        m = full_pat.search(raw_text)
        if m:
            found_offsets.append((sec_num, m.start()))

    found_offsets.sort(key=lambda x: x[1])

    # Cut segments based on sorted offsets
    sections = {}
    for i in range(len(found_offsets)):
        num, start = found_offsets[i]
        end = found_offsets[i+1][1] if i+1 < len(found_offsets) else len(raw_text)
        sections[num] = raw_text[start:end].strip()
        
    return sections


# ─── SECTION 1: FIR Header ───────────────────────────────────────────────────

def extract_district(sec1, clean=''):
    """Section 1: District (जिल्हा) label."""
    for text in [sec1, clean]:
        m = re.search(r'(?:District|जिल्हा)\s*[\(]?[^\)]*[\)]?\s*[:\-]\s*([\u0900-\u097FA-Za-z]+)', text, re.IGNORECASE)
        if m:
            val = m.group(1).strip().split()[0]
            if val: return val
    return 'Unknown'

def _normalize_digits(text):
    """Convert Marathi/Devanagari digits to ASCII digits."""
    marathi_digits = '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f'
    for i, d in enumerate(marathi_digits):
        text = text.replace(d, str(i))
    return text

def extract_fir_no(sec1):
    """Section 1: FIR No. (प्रथम खबर क्र.) + Year."""
    s = _normalize_digits(sec1)  # ensure ASCII digits
    y = re.search(r'Year.*?[:\-]\s*(20\d{2})', s, re.IGNORECASE)
    year = y.group(1) if y else _extract_year_fallback(s)

    m = re.search(r'FIR\s*No\.?.*?[:\-]\s*(\d{4})', s, re.IGNORECASE)
    if not m: m = re.search(r'(?:प्रथम\s*खबर|खबर\s*क्र)[^\d]*(\d{4})', s)
    if not m: m = re.search(r'0*(\d{4})\b', s)  # last resort: zero-padded 4-digit
    if m: return f"{m.group(1)}/{year}"
    return ''

def _extract_year_fallback(text):
    m = re.search(r'(20[2-3]\d)', text)
    return m.group(1) if m else '2025'

def extract_date(sec1, sec3=''):
    """
    Section 1: 'Date and Time of FIR'. Cross-verify with Section 3 'Date from'.
    Returns DD/MM/YYYY.
    """
    def _parse_date(text):
        m = re.search(r'(\d{2}/\d{2}/\d{4})', text)
        if m:
            parts = m.group(1).split('/')
            if int(parts[0]) <= 31 and int(parts[1]) <= 12:
                return m.group(1)
        return None

    date_s1 = _parse_date(sec1)
    date_s3 = _parse_date(sec3) if sec3 else None

    if date_s1 and date_s3 and date_s1 == date_s3:
        return date_s1       # Perfect match ✓
    if date_s1 and date_s3 and date_s1 != date_s3:
        return date_s1       # Prefer Section 1 (official registration date)
    return date_s1 or date_s3 or ''

def extract_police_station(sec1):
    """Section 1: P.S. (पोलीस ठाणे) label — robust to OCR spacing variations."""
    s = _normalize_digits(sec1)
    # Try several OCR-variant patterns for the P.S. label
    patterns = [
        r'P\.?S\.?\s*[\(]?[\u0900-\u097F\s]*ठाणे[\)]?\s*[:\-]\s*([\u0900-\u097F][^\n\(]+)',
        r'पोलीस\s*ठाणे\s*[:\-]\s*([\u0900-\u097F][^\n\(]+)',
        r'ठाणे[\)\s]*[:\-]\s*([\u0900-\u097F][^\n\(]+)',
    ]
    for pat in patterns:
        m = re.search(pat, s, re.IGNORECASE)
        if m:
            ps = m.group(1).strip()
            ps = re.sub(r'Year.*|FIR.*|\d{4}', '', ps, flags=re.IGNORECASE).strip()
            ps = re.sub(r'[^\u0900-\u097FA-Za-z\s]', '', ps).strip()
            if len(ps) > 1:
                return ps
    return ''


# ─── SECTION 2: Acts & Sections ──────────────────────────────────────────────

def extract_sections(sec2, sec12=''):
    """
    Section 2: Extract only the 'Sections' column data.
    """
    if not sec2 or len(sec2) < 5: return 'N/A'
    
    lines = [l.strip() for l in sec2.split('\n') if l.strip()]
    results = []
    curr_act = ""
    curr_secs = []
    
    def process_line(line):
        parts = re.split(r'[\s,]', line)
        last_p = parts[-1].strip()
        is_sec = any(p in last_p for p in ['11(1)', '1॥1', '1|1', '1¦1']) or \
                 (re.match(r'^[0-9\u0966-\u096F]{1,3}[a-zA-Z\u0900-\u097F]*$', last_p) and not re.match(r'^[0-9\u0966-\u096F]{4}$', last_p))
        if is_sec:
            prefix = line[:line.rfind(last_p)].strip()
            return prefix, last_p
        return line, None

    for i, line in enumerate(lines):
        if i == 0 and any(h in line for h in ['Acts', 'अधिनियम', 'Sections', 'कलम']): continue
        
        row_match = re.match(r'^([0-9\u0966-\u096F]+)[\.\s\)]+\s*(.*)', line)
        if row_match:
            if curr_act or curr_secs:
                full_s = ', '.join(dict.fromkeys(curr_secs))
                results.append(f"{curr_act.strip()} ({full_s})" if full_s else curr_act.strip())
            curr_secs = []
            prefix, sec = process_line(row_match.group(2))
            curr_act = prefix
            if sec: curr_secs.append(sec)
        else:
            prefix, sec = process_line(line)
            if prefix: curr_act = (curr_act + " " + prefix).strip()
            if sec: curr_secs.append(sec)
                
    if curr_act or curr_secs:
        full_s = ', '.join(dict.fromkeys(curr_secs))
        results.append(f"{curr_act.strip()} ({full_s})" if full_s else curr_act.strip())
        
    return ' | '.join(results) if results else sec2[:100]


# ─── SECTION 5: Place of Occurrence ─────────────────────────────────────────

def extract_distance_from_ps(sec5, raw_fallback=''):
    """Section 5: Direction and distance from P.S. (पोलिस ठाण्या पासून दिशा आणि अंतर)."""
    for text in [sec5, raw_fallback]:
        if text:
            # Handles "1.8." OCR noise for "P.S."
            m = re.search(r'(?:Direction and distance|दिशा\s*आणि\s*अंतर)[^\n:]*[:\-]?\s*([^\n\(]+)', text, re.IGNORECASE)
            if m: 
                val = m.group(1).strip()
                val = re.sub(r'^.*?अंतर\)?\s*:\s*', '', val) # Strip anything up to "अंतर): "
                val = re.sub(r'^[\):\-\s]+', '', val) # Strip leading punctuation
                val = re.split(r'Beat|बीट|\s\(b\)', val, flags=re.IGNORECASE)[0].strip()
                if val and val.lower() != 'from 1.8.': return val
    return ''

def extract_location(sec5, raw_fallback=''):
    """Section 5: Address (पत्ता) sub-field."""
    for text in [sec5, raw_fallback]:
        if text:
            m = re.search(r'(?:Address|पत्ता)\s*[\(]?[^\)]*[\)]?\s*[:\-]\s*([^\n]+)', text, re.IGNORECASE)
            if m: return m.group(1).strip()
    # Broader fallback within section 5
    if sec5:
        lines = [l.strip() for l in sec5.splitlines() if len(l.strip()) > 10]
        return lines[0] if lines else ''
    return ''


# ─── SECTION 6: Complainant ──────────────────────────────────────────────────
def extract_complainant_name(sec6):
    """Section 6: Complainant/Informant (तक्रारदार) label."""
    m = re.search(r'(?:\([^\)]+\)?|)\s*(?:Name|नाव)\s*[\(नाव\)]*[\s\:\-]*([^\n0-9]+)', sec6, re.IGNORECASE)
    if m:
        val = m.group(1).strip()
        # Sometimes rank like 'omens' or belt numbers leak due to OCR. 
        # Clean it up simply if it's too long or has weird artifacts, but keep it basic.
        val = re.split(r'ब\s*नं', val)[0].strip()
        if len(val) > 3: return val
    return 'Unknown'

def extract_complainant_mobile(sec6, raw_fallback=''):
    """Section 6: Complainant/Informant Mobile (मोबाईल क्र.)."""
    for text in [sec6, raw_fallback]:
        if text:
            m = re.search(r'(?:Mobile|मोब?ा[ईइ]ल)\s*(?:No|क्र\.?)?\s*[^:\d]*[:\-]?\s*([\+\d\-\s]{10,15})', text, re.IGNORECASE)
            if m: 
                val = m.group(1).strip()
                if len(val.replace('-', '').replace(' ', '')) >= 10:
                    return val
    return ''


# ─── SECTION 7: Accused Details ──────────────────────────────────────────────

def extract_accused_names(sec7, sec12=''):
    """
    Primary source: Section 7 structured table (Name column).
    If Section 7 yields valid names, return them.
    Only if Section 7 is empty, fallback to Section 12 narrative (आरोपी नामे).
    """
    GARBAGE_KW = [
        'वर्ष', 'वय', 'आरोपी', 'कलम', 'पोलीस', 'ठाणे', 'जिल्हा',
        'प्राणी', 'किमत', 'अंदाजे', 'मुद्देमाल', 'मालमत्ता',
        'हस्तगत', 'वजन', 'शेत', 'मूल्य', 'रकम', 'रुपये',
        'Town', 'Village', 'Tehsil', 'District', 'State', 'Alias', 'Relative',
        'Name', 'Address', 'S.No', 'Present', 'ब.नं', 'बकल', 'टपाल'
    ]

    def _clean_name(raw):
        # Process line by line to handle interleaved column wrapping (C1 Line1 C2 Line1 \n C1 Line2 C2 Line2)
        lines = [l.strip() for l in raw.split('\n') if l.strip()]
        name_parts = []
        
        # Extended markers (headers) that indicate where the address column starts
        # Included Marathi equivalents for Town, Village, Tehsil, District, State, etc.
        MARKERS = r'(?:\s*\d\.\s*Town|\bTown|\bVillage|\bTehsil|\bPolice|\bDistrict|\bState|\bAlias|\bRelative|रा\.|राहणार|शहर|गाव|तहसील|पोलीस|जिल्हा|राज्य)'
        
        for line in lines:
            # Cut each line at the first sign of an address/header marker
            part = re.split(MARKERS, line, flags=re.IGNORECASE)[0].strip()
            # Split by comma (often separates name from address in mangled lines)
            part = part.split(',')[0].strip()
            # Also cut at opening parenthesis if it's likely an address label like (पत्ता)
            part = re.split(r'\(', part)[0].strip()
            
            # Remove leading serial digits (ASCII or Marathi) if stuck in the segment
            part = re.sub(r'^[0-9\u0966-\u096F]+[\s\.]+', '', part)
            
            # If the part looks strictly like a mangled English address segment (excluding (cid:) markers), skip it
            # e.g. "des", "3", "375hlalT"
            if re.match(r'^[A-Za-z0-9\s]+$', part) and not re.search(r'cid', part, re.I):
                continue

            if part:
                name_parts.append(part)
        
        n = ' '.join(name_parts).strip()
        # Clean trailing noise (trailing digits, dots, separators)
        n = re.sub(r'[\s\d\.\,\-\|]+$', '', n)
        return n.strip()

    def _is_valid(name):
        if len(name) < 3: return False
        return not any(kw.lower() in name.lower() for kw in GARBAGE_KW)

    names_s7  = []
    names_s12 = []

    # ── Source A: Section 7 table rows ──
    # Rows look like: 1  मो.तौशीक ... OR ७. १. ...
    # Split by serial numbers (handles both ASCII and Marathi digits)
    rows_raw = re.split(r'\n\s*[0-9\u0966-\u096F]+[\.\s]+', '\n' + sec7) 
    for r in rows_raw[1:]:
        n = _clean_name(r)
        if _is_valid(n): 
            names_s7.append(n)

    if names_s7:
        # If we got names from the structured table, trust them completely.
        # Deduplicate and return immediately.
        final = []
        for i, n1 in enumerate(names_s7):
            if not any(i != j and n1 in n2 for j, n2 in enumerate(names_s7)):
                final.append(n1)
        return ', '.join(final)

    # ── Source B: Section 12 narrative ──
    name_block = sec12
    m_narr = re.search(
        r'(?:आरोपी नामे|आरोपितांनी|आरोपींचे\s*नाव)\s+(.*?)(?:\s+कलम|सविनय|गुन्हा|इतर|मुद्देमाल|प्राणी|किमत|अंदाजे|$)',
        sec12, re.DOTALL | re.IGNORECASE
    )
    if m_narr:
        name_block = m_narr.group(1).strip()
    
    # Numbered list: 1. Name\n 2. Name
    # Support dots (.), spaces and Marathi characters.
    # CRITICAL: Restrict to 1 or 2 digits to avoid matching belt numbers like 1955
    p = re.compile(
        r'(?:\s|^)(?:[0-9\u0966-\u096F]{1,2})[\.\s]+([\u0900-\u097F\s\u200c\u200d\.\(cid\:0-9\)]+?)'
        r'(?=\s*(?:[0-9\u0966-\u096F]{1,2})[\.\s]|\s+वय|वर्ष|रा\s+|याने|$)',
        re.DOTALL
    )
    for val in p.findall(name_block):
        n = _clean_name(val)
        if _is_valid(n): names_s12.append(n)

    if not names_s12:
        # Sentence-based fallback: look for names after "नाव" or "आरोपी-" headers
        # e.g. "त्यांनी त्यांचे नाव, शे.सलमान शे.रहमान, मोहम्मंद तोौसिब, शे.आसीफ, परुष"
        m_sent = re.search(
            r'(?:नाव|नावे)\s*[,:]\s*([\u0900-\u097F\s\.\,]{10,250}?)'
            r'(?:\s+वय|वर्ष|परुष|स्त्री|सविनय|गुन्हा|कलम|इतर|$)',
            name_block, re.IGNORECASE | re.DOTALL
        )
        if m_sent:
            # Segment by comma and cleaned
            candidates = re.split(r'[,|]', m_sent.group(1))
            for c in candidates:
                n = _clean_name(c)
                if _is_valid(n): names_s12.append(n)

    # Substring dedup (keep longest)
    final = []
    # Sort by length descending so we keep longer names over substrings
    names_s12.sort(key=len, reverse=True)
    for n in names_s12:
        if not any(n != existing and n in existing for existing in final):
            final.append(n)

    return ', '.join(final) if final else 'अनोळखी'


# ─── SECTION 9: Property Table ───────────────────────────────────────────────

def extract_cattle_and_vehicle(sec9, sec12=''):
    """
    Section 9: Parse the property particulars table.
    Rows with 'वाहन'/'Vehicle' category → vehicle numbers.
    Rows with 'प्राणी'/'Animal' category → cattle counts.
    Cross-verify vehicle numbers from Section 12 narrative.
    """
    cattle_parts  = []
    vehicle_parts = []
    seen_vehicles = set()

    def _add_vehicle(v):
        n = _normalize_vehicle_no(v)
        # remove hyphens for comparison
        comp = n.replace('-', '')
        if len(comp) > 5:
            # Check if this new number is a substring of any existing number or vice versa
            is_sub = False
            to_remove = []
            for existing in vehicle_parts:
                ec = existing.replace('-', '')
                if comp in ec:
                    is_sub = True
                    break
                elif ec in comp:
                    to_remove.append(existing)
            if not is_sub:
                for rem in to_remove:
                    vehicle_parts.remove(rem)
                vehicle_parts.append(n)

    # ── Vehicles from Section 9 description text ──
    v_found = extract_vehicle_numbers(sec9)
    if v_found:
        for v in v_found.split(' | '): _add_vehicle(v)

    # ── Vehicles cross-check from Section 12 ──
    v_found12 = extract_vehicle_numbers(sec12)
    if v_found12:
        for v in v_found12.split(' | '): _add_vehicle(v)

    # ── Cattle patterns ──
    # Support digits and Marathi number words
    num_map = {'एक':1, 'दोन':2, 'तीन':3, 'तिन':3, 'चार':4, 'पाच':5, 'सहा':6, 'सात':7, 'आठ':8, 'नऊ':9}
    num_words_rx = r'एक|दोन|तीन|तिन|चार|पाच|सहा|सात|आठ|नऊ'
    
    CATTLE_PATTERNS = [
        (rf'(\d+|{num_words_rx})\s*(?:बैल|नर\s*बैल)',         'बैल'),
        (rf'(\d+|{num_words_rx})\s*(?:गाय|माद्या\s*गाय)',      'गाय'),
        (rf'(\d+|{num_words_rx})\s*वासर(?:ू|े)',               'वासरू'),
        (rf'(\d+|{num_words_rx})\s*(?:गोवंश|जनावर)',           'जनावर'),
        # Multi-line OCR span
        (rf'({num_words_rx})[\s\S]{{0,60}}?(?:गोवंश|बैल|गाय|वासर)', 'जनावर'),
    ]
    for source in [sec9, sec12]:
        if source:
            for pattern, label in CATTLE_PATTERNS:
                for m in re.finditer(pattern, source):
                    val_str = m.group(1)
                    val = int(val_str) if val_str.isdigit() else num_map.get(val_str, 1)
                    entry = f"{val} {label}"
                    if entry not in cattle_parts:
                        cattle_parts.append(entry)

    # ── KG/Meat pattern (slaughtered animals) ──
    for m in re.finditer(r'(\d+)\s*(?:किग्र|किलो|KG)', sec9 + sec12, re.IGNORECASE):
        entry = f"{m.group(1)} KG मांस"
        if entry not in cattle_parts:
            cattle_parts.append(entry)

    # ── Fallback: कत्तल with KG ──
    if not cattle_parts:
        m_katt = re.search(r'कत्तल[\s\S]{0,60}?(\d+)\s*(?:किग्र|किलो|KG)', sec9 + sec12, re.IGNORECASE)
        if m_katt: cattle_parts.append(f"{m_katt.group(1)} KG मांस")

    cattle_desc  = ' | '.join(cattle_parts) if cattle_parts else 'गोवंश (बैल)'
    vehicle_desc = ' | '.join(vehicle_parts) if vehicle_parts else ''
    return cattle_desc, vehicle_desc


# ─── SECTION 10: Property Value ──────────────────────────────────────────────

def extract_property_value(sec10, raw_fallback=''):
    """Section 10: Total value of property (In Rs/-)."""
    for text in [sec10, raw_fallback]:
        m = re.search(r'(?:Total\s*value|एकूण\s*मुल्य|मालमत्तेचे)[^:\d]*[:\-]?\s*([\d,]+)', text, re.IGNORECASE)
        if m: return m.group(1)
        # Just a bare number at start of section 10 text
        m2 = re.search(r'([\d,]{3,})', text)
        if m2: return m2.group(1)
    return '0'


# ─── SECTION 11 & 13: I.O. and Officer Details ───────────────────────────────

def extract_io_name(sec11, clean_fallback=''):
    """Section 11 / PDFPlumber clean text: Directed (Name of I.O.)."""
    for text in [sec11, clean_fallback]:
        lines = text.splitlines()
        for i, line in enumerate(lines):
            if 'Directed' in line and 'I.O.' in line and i+1 < len(lines):
                io = lines[i+1].strip()
                # Stop if it hit Rank
                io = re.split(r'Rank|हुद्दा', io, flags=re.IGNORECASE)[0].strip()
                if re.search(r'[A-Za-z]{3,}', io):
                    return io
        # Also try inline pattern for Marathi/English
        m = re.search(r'(?:Name of I\.O\.|अधिका-याचे नाव)[\)\s:\-]*([A-Za-z\u0900-\u097F\s]{5,50})', text)
        if m: 
            val = m.group(1).strip()
            val = re.split(r'Rank|हुद्दा|No', val, flags=re.IGNORECASE)[0].strip()
            return val
    return 'Unknown'

def extract_io_details(sec13, clean_fallback=''):
    """Section 13 (or full text): Directed (Name of I.O.), Rank, and No."""
    name, rank, number = '', '', ''
    for text in [sec13, clean_fallback]:
        if text:
            # Avoid the signature block matching for IO
            text_for_io = re.split(r'Signature of Officer|ठाणे प्रभारी', text, maxsplit=1, flags=re.IGNORECASE)[0]
            
            if not rank:
                m_rank = re.search(r'(?:Rank|हुद्दा|हृद्‌दा)[^\n]*?(?:[:\-]\s*)?([^\n\(0-9]+)', text_for_io, re.IGNORECASE)
                if m_rank:
                    r_val = m_rank.group(1).strip()
                    r_val = re.sub(r'^\):?\s*', '', r_val)
                    rank = r_val.split('\n')[0].strip()
            
            if not number:
                # Catch POBN first as it's the most common and distinct format
                if 'POBN' in text_for_io.upper():
                    m_pobn = re.search(r'(POBN\d+)', text_for_io, flags=re.IGNORECASE)
                    if m_pobn: number = m_pobn.group(1).upper()
                else:
                    m_no = re.search(r'(?:No\.|क्र\.)\s*[\)\-:]?\s*([A-Z0-9\u0966-\u096F]{4,})', text_for_io, re.DOTALL | re.IGNORECASE)
                    if m_no: 
                        number = m_no.group(1).strip()
                    
            if not name:
                lines = text_for_io.splitlines()
                for i, l in enumerate(lines):
                    if 'Directed' in l or 'तपास अधिका-याचे' in l:
                        if i + 1 < len(lines) and lines[i+1].strip():
                            name = lines[i+1].strip()
                        elif bool(re.search(r'[A-Za-z\u0900-\u097F\s]{5,}', re.sub(r'Rank.*?$', '', l, flags=re.IGNORECASE).replace('Directed', '').replace('(Name of 1.0.)', '').replace('(तपास अधिका-याचे नाव):', ''))):
                            name = re.sub(r'Rank.*?$', '', l, flags=re.IGNORECASE).replace('Directed', '').replace('(Name of 1.0.)', '').replace('(तपास अधिका-याचे नाव):', '').strip()
                        break

        if name or rank or number:
            break
            
    return name, rank, number

def extract_station_officer_details(sec13, clean_fallback=''):
    """Section 13 (end): Signature of Officer in charge - Name, Rank, and No."""
    name, rank, number = '', '', ''
    # The signature block is usually near the end of sec 13 and contains "Signature of Officer in charge"
    for text in [sec13, clean_fallback]:
        if text:
            m_block = re.search(r'Signature of Officer in charge(.*)', text, re.DOTALL | re.IGNORECASE)
            if not m_block:
                m_block = re.search(r'ठाणे प्रभारी(.*)', text, re.DOTALL | re.IGNORECASE)
            
            if m_block:
                block = m_block.group(1)
                
                m_name = re.search(r'(?:Name|नाव)[^\n:]*:\s*([^\n]+)', block, re.IGNORECASE)
                n_part1 = m_name.group(1).strip() if m_name else ''
                
                # Check if the next line has leftover name parts (like "Andhare" hanging at end)
                lines = block.splitlines()
                n_part2 = ''
                for i, l in enumerate(lines):
                    if 'Name' in l or 'नाव' in l:
                        # Scan next few lines for remainder of the name, skipping empty lines
                        for j in range(1, 4):
                            if i + j < len(lines):
                                l2 = lines[i+j].strip()
                                if not l2: 
                                    continue
                                
                                l2_cleaned = re.sub(r'(?i)of the complainant\s*/\s*informant', '', l2).strip()
                                if l2_cleaned and not re.search(r'Rank|हुद्दा|No\.|क्र\.', l2_cleaned):
                                    n_part2 = l2_cleaned
                                break
                        break
                        
                name = f"{n_part1} {n_part2}".strip()
                if name: name = re.split(r'Rank|हुद्दा|¡Ǖɮिा|No|क्र|Đ\.', name, flags=re.IGNORECASE)[0].strip()
                
                m_rank = re.search(r'(?:Rank|हुद्दा|¡Ǖɮिा)[^\n:]*:\s*([^\n]+)', block, re.IGNORECASE)
                if m_rank:
                    r_val = m_rank.group(1).strip()
                    r_val = re.split(r'No|क्र', r_val, flags=re.IGNORECASE)[0].strip()
                    rank = r_val
                
                
                m_no = re.search(r'(?:No|क्र|Đ)\.?[^\n]*?[\)\s:\-]+([A-Za-z0-9]+)', block, re.IGNORECASE)
                if m_no: 
                    n_val = m_no.group(1).strip()
                    if n_val.lower() != 'rank': number = n_val
                
                if name or rank or number:
                    return name, rank, number
    return name, rank, number


def parse_fir(pdf_path):
    data = {}

    # ── 1. TEXT EXTRACTION ────────────────────────────────────────────
    plumber_pages = []
    try:
        with pdfplumber.open(pdf_path) as p:
            for page in p.pages: plumber_pages.append(page.extract_text() or '')
    except: pass
    clean = strip_cids('\n'.join(plumber_pages))

    try:
        images = convert_from_path(pdf_path, poppler_path=POPPLER_PATH, dpi=300)
        ocr_config = r'--oem 3 --psm 4'
        pages_raw = []
        for i, img in enumerate(images, 1):
            sys.stderr.write(f"  [OCR] Processing page {i}/{len(images)}...\n")
            sys.stderr.flush()
            txt = pytesseract.image_to_string(img, lang="mar+eng+osd", config=ocr_config)
            pages_raw.append(txt)
    except Exception as e:
        print(f"OCR Error: {e}", file=sys.stderr); return {}

    raw = '\n'.join(pages_raw)
    raw = strip_page_breaks(raw)  # remove NCRB page-break artifacts first

    # ── 2. CHUNK BY SECTION NUMBER ────────────────────────────────────
    sec = chunk_sections(raw)
    # Also chunk the PDFPlumber output for IO name extraction
    clean_sec = chunk_sections(clean)

    s1  = sec.get('1',  raw)     # FIR Header
    s2  = sec.get('2',  '')      # Acts & Sections
    s3  = sec.get('3',  '')      # Occurrence (date cross-check)
    s5  = sec.get('5',  '')      # Place of Occurrence
    s7  = sec.get('7',  '')      # Accused table
    s9  = sec.get('9',  '')      # Property table
    s10 = sec.get('10', '')      # Total property value
    s11 = sec.get('11', '')      # IO details
    s12 = sec.get('12', raw)     # Narrative (fallback = full text)
    s13 = sec.get('13', raw)     # Action taken & Officer details

    # Clean-text equivalents for IO name and Officer Details
    cs11 = clean_sec.get('11', clean)

    # ── 3. FIELD EXTRACTION (each from its dedicated section) ─────────
    data['district']       = extract_district(s1, clean)
    data['fir_no']         = extract_fir_no(s1)
    data['date']           = extract_date(s1, s3)             # cross-check s1 vs s3
    data['police_station'] = extract_police_station(s1)
    data['distance_from_ps'] = extract_distance_from_ps(s5, raw)
    data['location']       = extract_location(s5, raw)
    data['complainant']    = extract_complainant_name(sec.get('6', ''))
    data['complainant_mobile'] = extract_complainant_mobile(sec.get('6', ''), raw)
    data['accused_name']   = extract_accused_names(s7, raw)   # s7 primary, full-text fallback
    data['property_value'] = extract_property_value(s10, raw) # s10 primary, full-text fallback
    
    io_n1 = extract_io_name(s11, cs11)       # s11 OCR, cs11 plumber fallback
    io_n2, io_r, io_no = extract_io_details(s13, clean)
    data['io_name']        = io_n2 if io_n2 and io_n2 != 'Unknown' else io_n1
    data['io_rank']        = io_r
    data['io_no']          = io_no
    
    off_n, off_r, off_no = extract_station_officer_details(s13, clean)
    data['officer_name']   = off_n
    data['officer_rank']   = off_r
    data['officer_no']     = off_no
    
    data['sections']       = extract_sections(s2, raw)        # s2 primary, full-text fallback

    c_desc, v_desc = extract_cattle_and_vehicle(s9, raw)      # s9 primary, full-text fallback
    data['cattle_desc']  = c_desc
    data['vehicle_desc'] = v_desc
    data['pdf_source']   = os.path.basename(pdf_path)

    return data


FIR_HEADERS = (
    'अ.क्र.', 'दिनांक', 'पोलीस स्टेशन', 'एफ.आय.आर.नं.',
    'तक्रारदार', 'तक्रारदार मोबाईल क्र.', 'आरोपीचे नांव',
    'पोलिस ठाण्या पासून दिशा', 'ठिकाण / वाहन प्रकार', 'गोवंश संख्या',
    'गोशाळा', 'गाडी क्र. / वाहन', 'मुद्देमाल किंमत (रु.)',
    'तपास अधिकारी हुद्दा व क्र.', 'ठाणे प्रभारी अधिकारी', 'कलम', 'PDF संदर्भ'
)

# Earlier single-sheet exports had 17 data cells but only 14 labels.
LEGACY_HEADERS = (
    'अ.क्र.', 'दिनांक', 'पोलीस स्टेशन', 'एफ.आय.आर.नं.', 'तक्रारदार', 'आरोपीचे नांव',
    'ठिकाण / वाहन प्रकार', 'गोवंश संख्या', 'गोशाळा', 'गाडी क्र. / वाहन',
    'मुद्देमाल किंमत (रु.)', 'तपास अधिकारी', 'कलम', 'PDF संदर्भ'
)


def ensure_fir_headers(ws):
    """Initialize a blank header or repair the known legacy layout without touching data."""
    current = tuple(cell.value for cell in ws[1])
    if any(value is not None for value in current):
        size = len(LEGACY_HEADERS)
        if current[:size] != LEGACY_HEADERS or any(value is not None for value in current[size:]):
            return

    fill = PatternFill("solid", start_color="1F4E78")
    font = Font(name="Arial", bold=True, size=11, color="FFFFFF")
    edge = Side(border_style="thin", color="000000")
    for col, label in enumerate(FIR_HEADERS, 1):
        cell = ws.cell(row=1, column=col, value=label)
        cell.font = font
        cell.fill = fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = Border(left=edge, right=edge, top=edge, bottom=edge)
    ws.row_dimensions[1].height = 40
    ws.freeze_panes = "A2"


def refresh_summary(wb):
    """Rebuild the four summary values from the saved rows, including earlier uploads."""
    data = wb["ALL FIR"]
    summary = wb["Summary"] if "Summary" in wb.sheetnames else wb.create_sheet("Summary")
    summary.column_dimensions['A'].width = 30
    summary.column_dimensions['B'].width = 30
    stations = {}
    dates = []
    count = 0
    for row in data.iter_rows(min_row=2, max_col=13):
        if row[0].value is None:
            continue
        count += 1
        if row[2].value:
            stations[str(row[2].value)] = None
        if row[1].value:
            dates.append(str(row[1].value))
        # Excel SUM ignores numbers stored as text by the standalone Python parser.
        amount = row[12]
        if isinstance(amount.value, str):
            number = amount.value.strip().replace(',', '')
            if re.fullmatch(r'\d+(?:\.\d+)?', number):
                amount.value = float(number) if '.' in number else int(number)

    total = f"=SUM('ALL FIR'!M2:M{data.max_row})" if count else 0
    values = [
        ('एकूण FIR संख्या', count),
        ('पोलीस स्टेशन', ', '.join(stations)),
        ('एकूण मुद्देमाल किंमत (रु.)', total),
        ('कालावधी', f"{dates[0]} ते {dates[-1]}" if dates else ''),
    ]
    for index, (label, value) in enumerate(values, 1):
        summary.cell(index, 1, label).font = Font(name="Arial", bold=True, size=12)
        summary.cell(index, 2).value = value


def create_excel(records, output_file):
    wb  = Workbook()
    ws  = wb.active
    ws.title = "ALL FIR"

    df  = Font(name="Arial", size=10)
    ca  = Alignment(horizontal="center", vertical="center", wrap_text=True)
    la  = Alignment(horizontal="left",   vertical="center", wrap_text=True)
    t   = Side(border_style="thin", color="000000")
    bdr = Border(left=t, right=t, top=t, bottom=t)
    link_font = Font(name="Arial", size=10, color="0563C1", underline="single")

    ensure_fir_headers(ws)
    widths  = [6, 14, 16, 14, 30, 20, 38, 30, 32, 32, 12, 28, 16, 40, 40, 42, 35]

    for ri, r in enumerate(records, 2):
        # Format combined IO details
        io_comb = str(r.get('io_name', '')).strip()
        if r.get('io_rank'): io_comb = f"{io_comb}, {r.get('io_rank')}"
        if r.get('io_no'):   io_comb = f"{io_comb} ({r.get('io_no')})"
        io_comb = io_comb.strip(", ").strip()

        # Format combined Officer in Charge details
        off_comb = str(r.get('officer_name', '')).strip()
        if r.get('officer_rank'): off_comb = f"{off_comb}, {r.get('officer_rank')}"
        if r.get('officer_no'):   off_comb = f"{off_comb} ({r.get('officer_no')})"
        off_comb = off_comb.strip(", ").strip()

        vals = [
            ri-1, r.get('date', ''), r.get('police_station', ''), r.get('fir_no', ''),
            r.get('complainant', 'Unknown'), r.get('complainant_mobile', ''), r.get('accused_name', ''), 
            r.get('distance_from_ps', ''), r.get('location', ''), r.get('cattle_desc', ''),
            '',                  # गोशाळा
            r.get('vehicle_desc', ''),   r.get('property_value', ''),
            io_comb, off_comb, r.get('sections', ''),
            r.get('pdf_source', '')
        ]
        for ci, v in enumerate(vals, 1):
            c = ws.cell(row=ri, column=ci, value=v)
            c.font=df; c.border=bdr
            c.alignment = ca if ci == 1 else la
            
            if ci == 17 and v and str(v).lower().endswith('.pdf'):
                c.hyperlink = v
                c.font = link_font
                
            if ri % 2 == 0:
                c.fill = PatternFill(start_color="F9F9F9", end_color="F9F9F9", fill_type="solid")
        ws.row_dimensions[ri].height = 55

    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    refresh_summary(wb)
    wb.save(output_file)
    # print(f"\n✅ Excel saved → {output_file}")  <-- This was breaking JSON parsing in API mode


def update_master_file(new_records, output_dir, master_mode='sheet'):
    from openpyxl import load_workbook, Workbook
    from openpyxl.styles import PatternFill, Font, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    import os
    
    # Universal formatting tokens
    ca = Alignment(horizontal="center", vertical="center", wrap_text=True)
    la = Alignment(horizontal="left",   vertical="center", wrap_text=True)
    t = Side(border_style="thin", color="000000")
    bdr = Border(left=t, right=t, top=t, bottom=t)
    link_font = Font(name="Arial", size=10, color="0563C1", underline="single")
    widths = [6, 14, 16, 14, 30, 20, 38, 30, 32, 32, 12, 28, 16, 40, 40, 42, 35]
    
    # helper to process one record into a sheet
    def append_to_sheet(ws, r, current_sr):
        # Ensure column widths are set if this is a new sheet/row
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w

        fir = str(r.get('fir_no', r.get('एफ.आय.आर.नं.', ''))).strip()
        ps  = str(r.get('police_station', r.get('पोलीस स्टेशन', ''))).strip()
        dt  = str(r.get('date', r.get('दिनांक', ''))).strip()
        
        # Format combined IO details
        io_comb = str(r.get('io_name', str(r.get('तपास अधिकारी हुद्दा व क्र.', '')))).strip()
        if r.get('io_rank') and r.get('io_rank') not in io_comb: 
            io_comb = f"{io_comb}, {r.get('io_rank')}"
        if r.get('io_no') and str(r.get('io_no')) not in io_comb:   
            io_comb = f"{io_comb} ({r.get('io_no')})"
        io_comb = io_comb.strip(", ").strip()

        # Format combined Officer in Charge details
        off_comb = str(r.get('officer_name', str(r.get('ठाणे प्रभारी अधिकारी', '')))).strip()
        if r.get('officer_rank') and r.get('officer_rank') not in off_comb: 
            off_comb = f"{off_comb}, {r.get('officer_rank')}"
        if r.get('officer_no') and str(r.get('officer_no')) not in off_comb:   
            off_comb = f"{off_comb} ({r.get('officer_no')})"
        off_comb = off_comb.strip(", ").strip()

        row_idx = ws.max_row + 1
        vals = [
            current_sr + 1, dt, ps, fir,
            r.get('complainant', r.get('तक्रारदार', 'Unknown')),
            r.get('complainant_mobile', r.get('तक्रारदार मोबाईल क्र.', '')),
            r.get('accused_name', r.get('आरोपीचे नांव', '')),
            r.get('distance_from_ps', r.get('पोलिस ठाण्या पासून दिशा', '')),
            r.get('location', r.get('ठिकाण / वाहन प्रकार', '')),
            r.get('cattle_desc', r.get('गोवंश संख्या', '')),
            '',
            r.get('vehicle_desc', r.get('गाडी क्र. / वाहन', '')),
            r.get('property_value', r.get('मुद्देमाल किंमत (रु.)', '')),
            io_comb, 
            off_comb,
            r.get('sections', r.get('कलम', '')),
            r.get('pdf_source', r.get('PDF संदर्भ', ''))
        ]
        for ci, v in enumerate(vals, 1):
            c = ws.cell(row=row_idx, column=ci, value=v)
            c.border = bdr
            c.alignment = ca if ci == 1 else la
            
            if ci == 17 and v and str(v).lower().endswith('.pdf'):
                c.hyperlink = v
                c.font = link_font
                
            if row_idx % 2 == 0:
                c.fill = PatternFill(start_color="F9F9F9", end_color="F9F9F9", fill_type="solid")
        ws.row_dimensions[row_idx].height = 55
        return True

    added_total = 0
    
    if master_mode == 'sheet':
        # Single file, multiple sheets by district
        master_path = os.path.join(output_dir, "FIR_Master_Consolidated.xlsx")
        if not os.path.exists(master_path):
            wb = Workbook()
            wb.active.title = "Default"
            wb.save(master_path)
        
        wb = load_workbook(master_path)
        
        for r in new_records:
            dist = r.get('district', 'General').strip()
            if dist not in wb.sheetnames:
                ws = wb.create_sheet(dist)
                ensure_fir_headers(ws)
            ws = wb[dist]
            last_sr = 0
            if ws.max_row > 1:
                try: last_sr = int(ws.cell(row=ws.max_row, column=1).value or 0)
                except: pass
            
            # Check duplicates (FIR+PS+Date)
            exists = False
            fir = str(r.get('fir_no', '')).strip()
            ps  = str(r.get('police_station', '')).strip()
            dt  = str(r.get('date', '')).strip()
            for row in range(2, ws.max_row + 1):
                if str(ws.cell(row=row, column=4).value) == fir and \
                   str(ws.cell(row=row, column=3).value) == ps and \
                   str(ws.cell(row=row, column=2).value) == dt:
                    exists = True; break
            
            if not exists:
                append_to_sheet(ws, r, last_sr)
                added_total += 1
        
        if "Default" in wb.sheetnames and len(wb.sheetnames) > 1:
            wb.remove(wb["Default"])
        wb.save(master_path)

    elif master_mode == 'single':
        # Single file, ONE single sheet for all data
        master_path = os.path.join(output_dir, "FIR_Master_Consolidated.xlsx")
        sheet_name = "ALL FIR"
        if os.path.exists(master_path):
            wb = load_workbook(master_path)
            ws = wb[sheet_name] if sheet_name in wb.sheetnames else wb.create_sheet(sheet_name)
        else:
            wb = Workbook()
            ws = wb.active
            ws.title = sheet_name
        ensure_fir_headers(ws)

        for r in new_records:
            last_sr = 0
            if ws.max_row > 1:
                try: last_sr = int(ws.cell(row=ws.max_row, column=1).value or 0)
                except: pass
            
            # Check duplicates (FIR+PS+Date)
            exists = False
            fir = str(r.get('fir_no', '')).strip()
            ps  = str(r.get('police_station', '')).strip()
            dt  = str(r.get('date', '')).strip()
            for row in range(2, ws.max_row + 1):
                if str(ws.cell(row=row, column=4).value) == fir and \
                   str(ws.cell(row=row, column=3).value) == ps and \
                   str(ws.cell(row=row, column=2).value) == dt:
                    exists = True; break
            
            if not exists:
                append_to_sheet(ws, r, last_sr)
                added_total += 1
        
        wb.save(master_path)

    else:
        # Separate files by district
        for r in new_records:
            dist = r.get('district', 'Unknown').strip()
            dist_path = os.path.join(output_dir, f"{dist}_Master.xlsx")
            
            if not os.path.exists(dist_path):
                create_excel([r], dist_path)
                added_total += 1
                continue
            
            wb = load_workbook(dist_path)
            ws = wb["ALL FIR"]
            last_sr = 0
            if ws.max_row > 1:
                try: last_sr = int(ws.cell(row=ws.max_row, column=1).value or 0)
                except: pass
            
            # Duplicate check
            exists = False
            fir = str(r.get('fir_no', '')).strip()
            ps  = str(r.get('police_station', '')).strip()
            dt  = str(r.get('date', '')).strip()
            for row in range(2, ws.max_row + 1):
                if str(ws.cell(row=row, column=4).value) == fir and \
                   str(ws.cell(row=row, column=3).value) == ps and \
                   str(ws.cell(row=row, column=2).value) == dt:
                    exists = True; break
            
            if not exists:
                append_to_sheet(ws, r, last_sr)
                added_total += 1
            # A duplicate upload can still repair a stale summary from an older workbook.
            refresh_summary(wb)
            wb.save(dist_path)
                
    return added_total

def main():
    import argparse, json
    parser = argparse.ArgumentParser(description='Maharashtra FIR PDF Parser to JSON')
    parser.add_argument('--pdf', help='Path to PDF file to parse')
    parser.add_argument('--mode', choices=['parse', 'single', 'master'], default='parse')
    parser.add_argument('--data', help='JSON path for excel generation modes')
    parser.add_argument('--output', help='Output file path OR directory')
    parser.add_argument('--master-mode', choices=['sheet', 'file', 'single'], default='sheet')
    args = parser.parse_args()

    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
        
    # MODE 1: PARSE PDF (API)
    if args.pdf and args.mode == 'parse':
        try:
            data = parse_fir(args.pdf)
            result = {"status": "success", "data": [data]}
            if args.output:
                with open(args.output, 'w', encoding='utf-8') as f:
                    json.dump(result, f, ensure_ascii=False, indent=2)
            print(json.dumps(result, ensure_ascii=False))
        except Exception as e:
            print(json.dumps({"status": "error", "message": str(e)}))
            sys.exit(1)

    # MODE 2: GENERATE SINGLE EXCEL (API)
    elif args.mode == 'single' and args.data:
        try:
            # Handle both JSON string and File Path
            if os.path.exists(args.data):
                with open(args.data, 'r', encoding='utf-8') as f:
                    records = json.load(f)
            else:
                records = json.loads(args.data)
            
            create_excel(records, args.output)
            print(json.dumps({"status": "success", "file": args.output}))
        except Exception as e:
            print(f"DEBUG Error in single mode: {e}", file=sys.stderr)
            print(json.dumps({"status": "error", "message": str(e)}))
            sys.exit(1)
            
    # MODE 3: APPEND TO MASTER (API)
    elif args.mode == 'master' and args.data:
        try:
            if os.path.exists(args.data):
                with open(args.data, 'r', encoding='utf-8') as f:
                    records = json.load(f)
            else:
                records = json.loads(args.data)
            
            # Node.js now passes output directory instead of single file path
            added = update_master_file(records, args.output, master_mode=args.master_mode)
            print(json.dumps({"status": "success", "added": added}))
        except Exception as e:
            print(f"DEBUG Error in master mode: {e}", file=sys.stderr)
            print(json.dumps({"status": "error", "message": str(e)}))
            sys.exit(1)

    # DEFAULT: LOCAL FOLDER TEST
    else:
        folder = "ref"
        output = "FIR_Master_V2.xlsx"
        if not os.path.exists(folder):
            print("Usage: python pdf_parser.py --pdf <file>")
            return
            
        pdfs = sorted(set(f for f in os.listdir(folder) if f.lower().endswith('.pdf')))
        records = []
        for i, fname in enumerate(pdfs, 1):
            path = os.path.join(folder, fname)
            print(f"[{i}/{len(pdfs)}] Processing {path}")
            try:
                rec = parse_fir(path)
                records.append(rec)
            except Exception as e:
                print(f"  Error: {e}")
        if records:
            create_excel(records, output)

if __name__ == "__main__":
    main()
    