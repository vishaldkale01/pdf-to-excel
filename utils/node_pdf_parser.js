const pdf = require('pdf-poppler');
const Tesseract = require('tesseract.js');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

/**
 * Node.js implementation of the Marathi FIR PDF Parser.
 * Mirrors the logic and regex patterns from pdf_parser.py.
 */

const GARBAGE_KW = [
    'वर्ष', 'वय', 'आरोपी', 'कलम', 'पोलीस', 'ठाणे', 'जिल्हा',
    'प्राणी', 'किमत', 'अंदाजे', 'मुद्देमाल', 'मालमत्ता',
    'हस्तगत', 'वजन', 'शेत', 'मूल्य', 'रकम', 'रुपये',
    'Town', 'Village', 'Tehsil', 'District', 'State', 'Alias', 'Relative',
    'Name', 'Address', 'S.No', 'Present', 'ब.नं', 'बकल', 'टपाल' , '(फ्ता)!'
];

const POPPLER_BIN_PATH = path.join(__dirname, '../poppler-24.02.0/Library/bin');

/**
 * Strips recurring page-break artifacts (the NCRB form header/footer printed
 * on every page of the FIR). This lets the section parser see a multi-page
 * table as a single continuous block.
 */
function stripPageBreaks(text) {
    return text
        // NCRB header with form number line
        .replace(/N\.C\.R\.B\s*\([^)]*\)\n?[^\n]{0,120}\n?/gi, '\n')
        // Standalone NCRB Marathi parenthetical
        .replace(/\(एन\.सी\.आर\.बी\)[^\n]{0,80}/gi, '')
        // Form number pattern like "1.1.7.-। (एकीकृत अन् वेषणफॉर्म - १)"
        .replace(/\d[\d\.\-]+[\u0964\u0965\u093c]*\s*\([^)]*[Ff]\u093e\u0930\u092e[^)]*\)/gi, '')
        .replace(/एन\.सी\.आर\.बी[^\n]{0,80}/gi, '');
}

/**
 * Splits raw text into logical FIR sections using positional sorting.
 */
function chunkSections(rawText) {
    const ANCHORS = [
        ['1',  /(?:District|जिल्हा|FIR\s*No|FIRST INFORMATION)/i],
        ['2',  /(?:Acts|Sections|अधिनियम|कलम)/i],
        ['3',  /(?:Occurrence|गुन्ह्याची\s*माहिती|ग ु न्éया)/i],
        ['4',  /(?:Type\s*o[fए]\s*In[fए]ormation|माहितीचा\s*प्रकार|मादह ि)/i],
        ['5',  /(?:Place\s*o[fए]\s*Occurrence|घटनास्थळ)/i],
        ['6',  /(?:Complainant|Informant|तक्रारदार|Đaš)/i],
        ['7',  /(?:Details\s*o[fए]\s*known|suspected.*?accused|आरोपी)/i],
        ['8',  /(?:Reasons|विलंबाची\s*कारणे)/i],
        ['9',  /(?:Particulars\s*o[fए]\s*properties|मालमत्तेचा\s*तपशील)/i],
        ['10', /(?:Total\s*value|एकूण\s*मूल्य)/i],
        ['11', /(?:Rank|हवालिार|Directed|तपास\s*अधिकार)/i],
        ['12', /(?:Information\s*contents|हकिकत)/i],
        ['13', /(?:Action\s*taken|कारवाई)/i],
    ];

    let foundOffsets = [];
    const marDigits = ['०','१','२','३','४','५','६','७','८','९'];

    for (const [secNum, anchor] of ANCHORS) {
        let digitPat;
        if (secNum.length === 1) {
            const mDigit = marDigits[parseInt(secNum)];
            digitPat = `[${secNum}${mDigit}]`;
        } else {
            const mDigit = secNum.split('').map(d => marDigits[parseInt(d)]).join('');
            digitPat = `(?:${secNum}|${mDigit})`;
        }

        // Make Section 1 anchor very permissive (might not be at start of line)
        const boundary = (secNum === '1') ? '' : '(?:^|\\n)[ \\t]*';
        const fullPat = new RegExp(`${boundary}(?:${digitPat}[^\\n]{0,100}?)?(?=${anchor.source})`, 'mi');
        
        const match = fullPat.exec(rawText);
        if (match) {
            foundOffsets.push({ secNum, start: match.index });
        }
    }

    foundOffsets.sort((a, b) => a.start - b.start);

    const sections = {};
    for (let i = 0; i < foundOffsets.length; i++) {
        const { secNum, start } = foundOffsets[i];
        const end = (i + 1 < foundOffsets.length) ? foundOffsets[i + 1].start : rawText.length;
        sections[secNum] = rawText.substring(start, end).trim();
    }
    return sections;
}

function cleanName(raw) {
    if (!raw) return '';

    // 1. Remove English field labels and standard prefixes
    let cleaned = raw
        .replace(/\d+\.?\s*Name\s*\(नाव\):/gi, '')
        .replace(/\(a\)\s*Name\s*\(नाव\):/gi, '')
        .replace(/Name\s*\(नाव\):/gi, '')
        .replace(/Complainant\s*\/\s*Informant/i, '')
        .replace(/\(नाव\):/g, '');

    // 2. Merge fragmented Marathi characters (separated by single spaces)
    const marathiRange = '[\u0900-\u097F]';
    const marathiMark = '[\u093E-\u094D\u0900-\u0903\u093C]';

    // Heuristic for fragmented Marathi: join if 1 space
    for (let i = 0; i < 3; i++) {
        // Always join marks to preceding char even with multiple spaces
        cleaned = cleaned.replace(new RegExp(`(${marathiRange})\\s+(${marathiMark})`, 'g'), '$1$2');
        // Join Marathi characters separated by exactly one space (intra-word fragmentation)
        cleaned = cleaned.replace(new RegExp(`(${marathiRange})\\s(${marathiRange})`, 'g'), '$1$2');
    }

    const lines = cleaned
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);

    const parts = [];

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];

        // Skip headers that might be in the block
        if (/(?:Details|particulars|S\.\s*No|Name\s*\(नाव\)|Alias|Relative|Address|Present)/i.test(line)) continue;

        // remove row numbers at start of line
        line = line.replace(/^[0-9\u0966-\u096F]{1,3}[\.\)\s]+/, '');

        // remove alias
        line = line.replace(/(उर्फ|alias).*$/i, '');

        // remove OCR/Encoding junk
        line = line.replace(/\(cid:\d+\)/g, '');
        line = line.replace(/[`']/g, '');

        // Remove (a), (b) etc
        line = line.replace(/^\([a-z]\)\s*/i, '');

        line = line.trim();
        if (!line) continue;

        // stop if we hit another field label
        if (/(?:Father['s/]*|Husband['s/]*|Date of Birth|Nationality|Occupation|Address|UID|Phone|Mobile|नाव|वडिलांचे|पलिचे|जन्म|राष्ट्रीयत्व|व्यवसाय|पत्ता|Alias|Relative|Town|Village)/i.test(line)) {
            const labelIdx = line.search(/(?:Father['s/]*|Husband['s/]*|Date of Birth|Nationality|Occupation|Address|UID|Phone|Mobile|नाव|वडिलांचे|पलिचे|जन्म|राष्ट्रीयत्व|व्यवसाय|पत्ता|Alias|Relative|Town|Village)/i);
            if (labelIdx === 0) break;
            const before = line.substring(0, labelIdx).trim();
            if (before && /[\u0900-\u097F]/.test(before)) parts.push(before);
            break;
        }

        if (/[\u0900-\u097F]/.test(line)) {
            parts.push(line.replace(/\.$/, ''));
        } else if (parts.length > 0 && /^[A-Z\s\(\)]+$/.test(line)) {
            parts.push(line);
        }
    }

    return parts.join(' ').replace(/\s+/g, ' ').trim();
}


function isValid(name){

    if(!name || name.length < 3) return false;

    const lower = name.toLowerCase();

    return !GARBAGE_KW.some(k => lower.includes(k));
}


function extractNamesFromSection7(sec7) {
    if (!sec7) return [];
    
    // Normalize: remove section header
    let text = sec7.replace(/7\.\s*Details\s*of\s*known[\s\S]{0,300}?Relative's\s*Name[\s\S]{0,100}?\n/is, '');
    
    const names = [];
    const lines = text.split('\n').map(l => l.trim());
    
    let currentBlock = [];
    
    for (const line of lines) {
        // Detect start of a new row.
        const rowStartMatch = /^[0-9\u0966-\u096F]{1,2}[\.\)\s]/.exec(line);
        
        if (rowStartMatch && !/^\d{2}\/\d{2}\/\d{4}/.test(line) && !/S\.\s*No|नाव|Alias|Relative/i.test(line)) { 
            if (currentBlock.length > 0) {
                const name = cleanName(currentBlock.join('\n'));
                if (isValid(name)) names.push(name);
            }
            currentBlock = [line];
        } else if (currentBlock.length > 0) {
            // Stop if we hit sub-fields
            if (/(?:Town\/Village|श र \/ गाव|Alias|Relative|Address|गाव)/i.test(line)) {
                const labelIdx = line.search(/(?:Town\/Village|श र \/ गाव|Alias|Relative|Address|गाव)/i);
                if (labelIdx > 0) {
                    let pre = line.substring(0, labelIdx).trim();
                    // Remove leading junk like "1. " from the subfield line if it was accidentally captured
                    pre = pre.replace(/^[0-9\u0966-\u096F]{0,2}[\.\)\s]+$/, '');
                    if (pre) currentBlock.push(pre);
                }
                const name = cleanName(currentBlock.join('\n'));
                if (isValid(name)) names.push(name);
                currentBlock = [];
            } else {
                currentBlock.push(line);
            }
        }
    }
    
    if (currentBlock.length > 0) {
        const name = cleanName(currentBlock.join('\n'));
        if (isValid(name)) names.push(name);
    }

    return [...new Set(names)];
}


function extractNamesFromSection12(sec12){

    const names = [];

    const pattern =
        /(?:नाव|नावे|आरोपी)\s*[,:]?\s*([\u0900-\u097F\s]{6,120})/g;

    let match;

    while((match = pattern.exec(sec12)) !== null){

        const candidate = cleanName(match[1]);

        if(isValid(candidate)){
            names.push(candidate);
        }
    }

    return [...new Set(names)];
}


function extractAccusedNames(sec7, sec12){

    let names = extractNamesFromSection7(sec7);

    // fallback to section 12
    if(names.length === 0 && sec12){
        names = extractNamesFromSection12(sec12);
    }

    return names.length
        ? names.join(', ')
        : 'अनोळखी';
}


function extractSections(sec2, sec12 = '') {
    if (!sec2 || sec2.length < 5) return 'N/A';
    
    // Merge fragmented Marathi in section 2
    const marathiRange = '[\u0900-\u097F]';
    const marathiMark = '[\u093E-\u094D\u0900-\u0903\u093C]';
    let text = sec2;
    for (let i = 0; i < 3; i++) {
        text = text.replace(new RegExp(`(${marathiRange})\\s+(${marathiMark})`, 'g'), '$1$2');
        // Allow merging with up to 2 spaces for sections as they are often more sparse
        text = text.replace(new RegExp(`(${marathiRange})\\s{1,2}(${marathiRange})`, 'g'), '$1$2');
    }

    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const results = [];
    let currentAct = "";
    let currentSections = [];

    const processLine = (line) => {
        const parts = line.split(/[\s,]/);
        const lastPart = parts[parts.length - 1].trim();
        const isSection = /1[\|\u00a6\u01c0\u0965]1/i.test(lastPart) || 
                          /11\(1\)/.test(lastPart) || 
                          (/^[0-9\u0966-\u096F]{1,3}[a-z\u0920-\u097F]*$/i.test(lastPart) && !/^[0-9\u0966-\u096F]{4}$/.test(lastPart));

        if (isSection) {
            currentSections.push(lastPart);
            const actPrefix = line.substring(0, line.length - lastPart.length).trim();
            return actPrefix;
        }
        return line;
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        
        // Skip Header
        if (i === 0 && /S\.No|अ\.क्र\.|Acts|अधिनियम|Sections|कलम/i.test(line)) continue;

        const rowMatch = /^([0-9\u0966-\u096F]+)[\.\s\)]+\s*(.*)/.exec(line);
        
        if (rowMatch) {
            if (currentAct || currentSections.length > 0) {
                const fullSec = [...new Set(currentSections)].join(', ');
                results.push(fullSec ? `${currentAct.trim()} (${fullSec})` : currentAct.trim());
            }
            currentSections = [];
            currentAct = processLine(rowMatch[2]);
        } else {
            const actPart = processLine(line);
            if (actPart) currentAct += (currentAct ? " " : "") + actPart;
        }
    }

    if (currentAct || currentSections.length > 0) {
        const fullSec = [...new Set(currentSections)].join(', ');
        results.push(fullSec ? `${currentAct.trim()} (${fullSec})` : currentAct.trim());
    }

    return results.length > 0 ? results.join(' | ') : sec2.substring(0, 100);
}


function extractDistrict(sec1, fullText = '') {
    const textToSearch = (sec1 + ' ' + fullText).substring(0, 1500);
    const m = /(?:District|जिल्हा)[^:\n]*[:\-]\s*([\u0900-\u097F\sA-Za-z]+)/i.exec(textToSearch);
    if (m) {
        let val = m[1].trim();
        // Remove trailing English labels that might be attached
        val = val.replace(/(?:Year|वष|पोलीस|Police|ठाणे).*$/i, '').trim();
        const parts = val.split(/[\s,]+/);
        if (parts[0].length > 2) return parts[0];
    }
    return 'Unknown';
}

function extractPoliceStation(sec1, fullText = '') {
    const textToSearch = (sec1 + ' ' + fullText).substring(0, 2000);
    const m = /(?:P\.S\.|Police\s*Station|ठाणे)[^:\n]*[:\-]\s*([\u0900-\u097F\sA-Za-z]+)/i.exec(textToSearch);
    if (m) {
        let val = m[1].trim();
        val = val.replace(/(?:Year|वष|पोलीस|Police|ठाणे).*$/i, '').trim();
        const parts = val.split(/[\s,]+/);
        if (parts[0].length > 2) return parts[0];
        // If first part too short, maybe it's the next word
        if (parts.length > 1 && parts[1].length > 2) return parts[1];
    }
    return 'Unknown';
}

function extractFirNo(sec1) {
    const mNum = /FIR\s*No\.?\s*[^:]*:\s*(\d{2,}\/\d{4})/i.exec(sec1);
    if (mNum) return mNum[1];
    const m2 = /FIR\s*No\.?\s*[^:]*:\s*(\d+)/i.exec(sec1);
    const mYear = /Year\s*[^:]*:\s*(\d{4})/i.exec(sec1);
    if (m2 && mYear) return `${m2[1]}/${mYear[1]}`;
    if (m2) return m2[1];
    return 'Unknown';
}

function extractDate(sec1, sec3) {
    const patterns = [
        /\d{2}[\/\-]\d{2}[\/\-]\d{4}\s+\d{2}:\d{2}/,
        /\d{2}[\/\-]\d{2}[\/\-]\d{4}/
    ];
    for (const text of [sec1, sec3]) {
        if (!text) continue;
        for (const p of patterns) {
            const m = p.exec(text);
            if (m) return m[0];
        }
    }
    return '';
}

function extractDistanceFromPs(sec5, rawFallback = '') {
    for (const text of [sec5, rawFallback]) {
        if (!text) continue;
        const m = /(?:Direction and distance|\u0926\u093f\u0936\u093e\s*\u0906\u0923\u093f\s*\u0905\u0902\u0924\u0930)[^\n:]*[:\-]?\s*([^\n\(]+)/i.exec(text);
        if (m) {
            let val = m[1].trim();
            val = val.replace(/^.*?अंतर\):\s*/i, '');
            val = val.split(/Beat|\u092c\u0940\u091f|\s\(b\)/i)[0].trim();
            if (val && val.toLowerCase() !== 'from 1.8.') return val;
        }
    }
    return '';
}

function extractLocation(sec5, fallbackText = '') {
    const lines = sec5.split('\n').map(l => l.trim()).filter(l => l.length > 5);
    
    // Look for a line containing "Address" or "पत्ता"
    for (let i = 0; i < lines.length; i++) {
        if (/(?:Address|\u092a\u0924\u094d\u0924\u093e)/i.test(lines[i])) {
            const m = /[:\-]\s*(.*)$/.exec(lines[i]);
            if (m && m[1].trim().length > 5) return m[1].trim();
            // If the line just had the label, the next line might be the address
            if (i + 1 < lines.length && lines[i+1].length > 10) return lines[i+1];
        }
    }

    // Fallback: Check for direction/distance line
    for (const line of lines) {
        if (/(?:Direction|\u0926\u093f\u0936\u093e)/i.test(line)) {
            const m = /[:\-]\s*(.*)$/.exec(line);
            if (m) return m[1].trim().split(/\s*Beat/i)[0].trim();
        }
    }

    return 'Unknown';
}

function extractComplainantName(sec6) {
    if (!sec6) return 'Unknown';
    
    // Improved multi-line extraction for Complainant Name
    const lines = sec6.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    
    let nameLines = [];
    let capturing = false;
    
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        
        // Search for the Name field start
        if (/(?:Name|\u0928\u093e\u0935)\s*[\(\u0928\u093e\u0935\)]*[:\-]/i.test(line)) {
            capturing = true;
            nameLines.push(line);
            continue;
        }
        
        if (capturing) {
            // Stop if we hit the next field (Father's/Husband's name etc)
            if (/(?:Father's|Husband's|नाव|वडिलांचे|पलिचे|Date of Birth|जन्म)/i.test(line)) {
                break;
            }
            nameLines.push(line);
        }
    }
    
    if (nameLines.length > 0) {
        const result = cleanName(nameLines.join('\n'));
        if (result && result.length > 3) return result;
    }

    // Direct search for all-caps English name pattern as total fallback
    const capsMatch = /[A-Z]{3,}\s[A-Z]{3,}(?:\s[A-Z]{3,})?/.exec(sec6);
    if (capsMatch) return capsMatch[0];

    return 'Unknown';
}

function extractComplainantMobile(sec6, rawFallback = '') {
    for (const text of [sec6, rawFallback]) {
        if (!text) continue;
        const m = /(?:Mobile|\u092e\u094b\u092c?\u093e[\u0908\u0907]\u0932)\s*(?:No|\u0915\u094d\u0930\.?)?\s*[^:\d]*[:\-]?\s*([\+\d\-\s]{10,15})/i.exec(text);
        if (m) {
            let val = m[1].trim().split('\n')[0].trim();
            if (val.replace(/[\-\s]/g, '').length >= 10) return val;
        }
    }
    return '';
}

function extractCattleAndVehicle(sec9, sec12 = '') {
    const cattleParts = [];
    const vehicleParts = [];
    const numWords = { 'एक': 1, 'दोन': 2, 'तीन': 3, 'तिन': 3, 'चार': 4, 'पाच': 5, 'सहा': 6, 'सात': 7, 'आठ': 8, 'नऊ': 9 };

    function normalizeVehicle(v) {
        return v.replace(/\s+/g, '').replace(/[\-.]/g, '').toUpperCase();
    }

    function addVehicle(v) {
        const norm = normalizeVehicle(v);
        if (norm.length < 5) return;
        
        let isSub = false;
        for (let i = 0; i < vehicleParts.length; i++) {
            const existing = normalizeVehicle(vehicleParts[i]);
            if (norm.includes(existing)) {
                vehicleParts[i] = v; // Keep the more complete one
                isSub = true;
                break;
            }
            if (existing.includes(norm)) {
                isSub = true;
                break;
            }
        }
        if (!isSub) vehicleParts.push(v);
    }

    // Pre-correct known OCR artifacts in vehicle numbers: 1' → T, 1. → I
    function preCorrectVehicleOCR(text) {
        return text
            .replace(/1[`'\u2019]/g, 'T')   // 1' → T (most common OCR miss for T)
            .replace(/1\./g, 'I');            // 1. → I
    }

    // Broad regex: handles MH/Mh, spaces/dashes, mixed-case letters as series code
    const vehicleRegex = /(?:[A-Z]{2})\s*[\-]?\s*\d{1,2}\s*[\-]?\s*[A-Z]{1,2}\s*[\-]?\s*\d{4}/gi;
    [sec9, sec12].forEach(source => {
        if (!source) return;
        const corrected = preCorrectVehicleOCR(source);
        let m;
        vehicleRegex.lastIndex = 0;
        while ((m = vehicleRegex.exec(corrected)) !== null) {
            addVehicle(m[0].trim());
        }
    });


    const numWordsRx = 'एक|दोन|तीन|तिन|चार|पाच|सहा|सात|आठ|नऊ';
    const CATTLE_PATTERNS = [
        // Standard same-line patterns
        { pat: new RegExp(`(\\d+|${numWordsRx})\\s*(?:बैल|नर\\s*बैल)`, 'g'), label: 'बैल' },
        { pat: new RegExp(`(\\d+|${numWordsRx})\\s*(?:गाय|माद्या\\s*गाय)`, 'g'), label: 'गाय' },
        { pat: new RegExp(`(\\d+|${numWordsRx})\\s*वासर(?:ू|े)`, 'g'), label: 'वासरू' },
        { pat: new RegExp(`(\\d+|${numWordsRx})\\s*(?:गोवंश|जनावर)`, 'g'), label: 'जनावर' },
        // Multi-line OCR: count word then newline then keyword within 60 chars
        { pat: new RegExp(`(${numWordsRx})[\\s\\S]{0,60}?(?:गोवंश|बैल|गाय|वासर)`, 'g'), label: 'जनावर' },
    ];

    // KG/Meat pattern (slaughtered animals)
    const kgPat = /(\d+)\s*(?:किग्र|किलो|KG)/gi;
    const kgAll = sec9 + sec12;
    let km;
    while ((km = kgPat.exec(kgAll)) !== null) {
        const entry = `${km[1]} KG मांस`;
        if (!cattleParts.includes(entry)) cattleParts.push(entry);
    }

    [sec9, sec12].forEach(source => {
        if (!source) return;
        CATTLE_PATTERNS.forEach(({ pat, label }) => {
            let m;
            while ((m = pat.exec(source)) !== null) {
                const valStr = m[1];
                const val = /^\d+$/.test(valStr) ? parseInt(valStr) : (numWords[valStr] || 1);
                const entry = `${val} ${label}`;
                if (!cattleParts.includes(entry)) cattleParts.push(entry);
            }
        });
    });

    // Fallback: if still no cattle found, try कत्तल keyword with a kg value
    if (cattleParts.length === 0) {
        const kattFallback = /कत्तल[\s\S]{0,60}?(\d+)\s*(?:किग्र|किलो|KG)/i.exec(sec9 + sec12);
        if (kattFallback) cattleParts.push(`${kattFallback[1]} KG मांस`);
    }

    return {
        cattleDesc: cattleParts.join(' | ') || 'गोवंश (बैल)',
        vehicleDesc: vehicleParts.join(' | ')
    };
}

function extractPropertyValue(sec10, rawFallback = '') {
    for (const text of [sec10, rawFallback]) {
        const m = /(?:Total\s*value|एकूण\s*मुल्य|मालमत्तेचे|किंमत)[^:\d]*[:\-]?\s*([\d,]{2,})/i.exec(text);
        if (m) return m[1];
        const allNums = text.match(/[\d,]{4,}/g);
        if (allNums) return allNums[allNums.length - 1];
    }
    return '0';
}

function extractIoName(sec11, fallbackText = '') {
    for (const text of [sec11, fallbackText]) {
        if (!text) continue;
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
            if (/(?:Directed|investigation|तपास)/i.test(lines[i]) && /(?:I\.?O\.?|L\.?O\.?|Officer|अधिकारी)/i.test(lines[i])) {
                for (let j = 1; j <= 3; j++) {
                    if (i + j < lines.length) {
                        const candidate = lines[i + j].trim();
                        if (/[A-Z]{5,}/.test(candidate)) return candidate;
                    }
                }
            }
        }
        const m = /(?:Directed|I\.?O\.?|L\.?O\.?|Officer)[^:\n]{0,50}[:\-]\s*([A-Z][A-Za-z\s\.]{5,50})/i.exec(text);
        if (m) return m[1].trim();
    }
    return 'Unknown';
}

function extractIoDetails(sec13, fallbackText = '') {
    let name = '', rank = '', number = '';
    for (const text of [sec13, fallbackText]) {
        if (!text) continue;
        const textForIo = text.split(/Signature of Officer|\u0920\u093e\u0923\u0947 \u092a\u094d\u0930\u092d\u093e\u0930\u0940/i)[0];
        
        if (!rank) {
            const mRank = /(?:Rank|\u0939\u0941\u0926\u094d\u0926\u093e|\u0939\u0943\u0926\u094d\u200c\u0926\u093e)[^\n:]*:\s*([^\n]+)/i.exec(textForIo);
            if (mRank) {
                let rVal = mRank[1].trim();
                rVal = rVal.replace(/^\):?\s*/, '');
                rank = rVal.split('\n')[0].split(/No\.?|\u0915\u094d\u0930\.?/i)[0].trim();
            }
        }
        
        if (!number) {
            if (/POBN/i.test(textForIo)) {
                // Tesseract JS sometimes reads 6 as G and 5 as S in POBN62915 => POBNG291S
                const mPobn = /(POBN[A-Z0-9]+)/i.exec(textForIo);
                if (mPobn) number = mPobn[1].toUpperCase();
            } else {
                const mNo = /(?:No\.|क्र\.)[^\nA-Z0-9]*([A-Z0-9\u0966-\u096F]{4,})/i.exec(textForIo);
                if (mNo) number = mNo[1].trim();
            }
        }
        
        if (!name) {
            const lines = textForIo.split('\n');
            for (let i = 0; i < lines.length; i++) {
                const l = lines[i];
                if (/Directed|\u0924\u092a\u093e\u0938 \u0905\u0927\u093f\u0915\u093e-\u092f\u093e\u091a\u0947/i.test(l)) {
                    if (i + 1 < lines.length && lines[i+1].trim()) {
                        name = lines[i+1].trim();
                    } else {
                        let noRank = l.replace(/Rank.*?$/i, '').replace(/Directed/i, '').replace(/\(Name of 1\.0\.\)/i, '').replace(/\(\u0924\u092a\u093e\u0938 \u0905\u0927\u093f\u0915\u093e-\u092f\u093e\u091a\u0947 \u0928\u093e\u0935\):/i, '');
                        if (/[A-Za-z\u0900-\u097F\s]{5,}/.test(noRank)) {
                            name = noRank.trim();
                        }
                    }
                    break;
                }
            }
        }
        
        if (name || rank || number) break;
    }
    return { io_name: name, io_rank: rank, io_no: number };
}

function extractStationOfficerDetails(sec13, fallbackText = '') {
    let name = '', rank = '', number = '';
    for (const text of [sec13, fallbackText]) {
        if (!text) continue;
        
        let block = '';
        const mBlock1 = /Signature of Officer in charge(.*)/is.exec(text);
        if (mBlock1) block = mBlock1[1];
        else {
            const mBlock2 = /\u0920\u093e\u0923\u0947 \u092a\u094d\u0930\u092d\u093e\u0930\u0940(.*)/is.exec(text);
            if (mBlock2) block = mBlock2[1];
        }
        
        if (block) {
            const mName = /(?:Name|\u0928\u093e\u0935)[^\n:]*:\s*([^\n]+)/i.exec(block);
            const nPart1 = mName ? mName[1].trim() : '';
            
            const lines = block.split('\n');
            let nPart2 = '';
            for (let i = 0; i < lines.length; i++) {
                const l = lines[i];
                if (/Name|\u0928\u093e\u0935/i.test(l)) {
                    for (let j = 1; j < 4; j++) {
                        if (i + j < lines.length) {
                            const l2 = lines[i+j].trim();
                            if (!l2) continue;
                            const l2Cleaned = l2.replace(/of the complainant\s*\/\s*informant/i, '').trim();
                            if (l2Cleaned && !/Rank|\u0939\u0941\u0926\u094d\u0926\u093e|No\.|\u0915\u094d\u0930\./i.test(l2Cleaned)) {
                                nPart2 = l2Cleaned;
                            }
                            break;
                        }
                    }
                    break;
                }
            }
            
            name = `${nPart1} ${nPart2}`.trim();
            if (name) name = name.split(/Rank|\u0939\u0941\u0926\u094d\u0926\u093e|No|\u0915\u094d\u0930/i)[0].trim();
            
            const mRank = /(?:Rank|\u0939\u0941\u0926\u094d\u0926\u093e)[^\n:]*:\s*([^\n]+)/i.exec(block);
            if (mRank) {
                let rVal = mRank[1].trim();
                rVal = rVal.split(/No|\u0915\u094d\u0930/i)[0].trim();
                rank = rVal;
            }
            
            const mNo = /(?:No|\u0915\u094d\u0930)\.?[\)\s:\-]*([A-Za-z0-9]+)/i.exec(block);
            if (mNo) number = mNo[1].trim();
            
            if (name || rank || number) return { officer_name: name, officer_rank: rank, officer_no: number };
        }
    }
    return { officer_name: name, officer_rank: rank, officer_no: number };
}

/**
 * Custom page render handler to prevent pdf.js from merging/normalizing text items.
 * This preserves the raw character stream for the Legacy Font Decoder.
 */
async function renderPageRaw(pageData) {
    const renderOptions = {
        normalizeWhitespace: false,
        disableCombineTextItems: true
    };

    return pageData.getTextContent(renderOptions)
        .then(function(textContent) {
            let lastY, text = '';
            for (let item of textContent.items) {
                if (lastY == item.transform[5] || !lastY) {
                    text += item.str;
                } else {
                    text += '\n' + item.str;
                }
                lastY = item.transform[5];
            }
            return text;
        });
}

/**
 * Direct text extraction using pdf-parse (based on pdf.js).
 * Preserves legacy font characters better than pdftotext for selectable PDFs.
 */
async function extractTextDirectly(pdfPath) {
    try {
        const pdfParse = require('pdf-parse');
        const dataBuffer = fs.readFileSync(pdfPath);
        
        console.error(`[Node Parser] Attempting raw text extraction for ${path.basename(pdfPath)}...`);
        
        const options = {
            pagerender: renderPageRaw
        };

        const data = await pdfParse(dataBuffer, options);
        return data.text;
    } catch (error) {
        console.error(`[Node Parser] Extraction failed: ${error.message}`);
        return null;
    }
}

/**
 * Heuristic to check if the extracted text is "valid" FIR content.
 */
function isValidExtraction(text) {
    if (!text || text.length < 500) return false;
    
    // Check for both English and decoded Marathi indicators
    const indicators = [
        'FIRST INFORMATION REPORT',
        'N.C.R.B',
        'District',
        'नाव',
        'पोलीस'
    ];
    
    const matchCount = indicators.filter(kw => text.includes(kw)).length;
    return matchCount >= 2;
}

/**
 * Heuristic to detect if the extracted Marathi text is high quality.
 */
function isQualityExtraction(data) {
    if (!data || !data.complainant) return false;
    
    const name = data.complainant;
    const consonants = name.match(/[\u0915-\u0939\u0958-\u095F]/g) || [];
    const marks = name.match(/[\u093E-\u094D\u0900-\u0903\u093C]/g) || [];
    
    if (marks.length > 0 && consonants.length === 0) return false;
    
    // Check for "floating matra placeholders" like ". ि."
    if (/\.\s*[\u093E-\u094D]\./.test(name)) return false;

    return true;
}

/**
 * Decodes legacy Marathi font characters and fixes visual reordering issues.
 */
function decodeLegacyMarathi(text) {
    if (!text) return text;

    // Direct character mappings discovered from PDF inspection
    const directMap = {
        '\u0124': 'प्र', // Ĥ
        '\u022a': 'ो',   // Ȫ
        '\u00a1': 'ह',   // ¡
        '\u009a': 'र',   // š
        '\u0094': 'प',   // ”
        '\u0096': 'ब',   // –
        '\u01d3': 'न',   // Ǔ
        '\u0080': 'क',   // €
        '\u009c': 'ळ',   // œ
        '\u00d7': 'त्य', // ×
        '\u01d5': 'ु',   // Ǖ
        '\u01d9': 'ू',   // Ǚ
        '\u00d6': 'ण्य', // Ö
        '\u00e3': 'ल्या', // ã
        '\u0228': 'ॉर',  // Ȩ
        '\u0110': 'त',   // Đ
        '\u00e8': 'स्थ', // è
        '\u0249': 'ो',   // ɉ
        '\u0092': 'ि',   // ’ 
        '\u036a': 'ि',   // ͪ
        '\u0367': 'ि',   // ͧ
        '\u01d4': 'ि',   // ǔ
        // New problematic PDF mappings
        '\u0066': 'ए',   // f 
        '\u005c': 'अ',   // \
        '\u012e': 'श्र', // Į
        '\u0232': 'ं',   // Ȳ
        '\u029c': 'धा',  // ʜ
        '\u0236': 'े',   // ȶ
        '\u026e': 'द्द', // ɮ
        '\u00cd': 'च',   // Í
        '\u00db': 'न्',  // Ü
        '\u005b': 'र्',  // [
        '\u01d7': 'ू',   // Ǘ
        '\u0369': 'ि'    // ͩ
    };

    let decoded = text;

    // Detect Font Type B (Problematic secondary font)
    const isFontB = text.includes('\u012e') || text.includes('\u0232') || text.includes('\u029c');
    
    if (isFontB) {
        decoded = decoded.split('\u093f').join('द');
    }

    // Use placeholders for marks that need reordering to avoid collision with mapped 'द'
    const REORDER_PLACEHOLDER = '###MARK###';
    
    // Vowel variants that need swapping
    const marksToReorder = ['\u036a', '\u01d4', '\u0369', '\u0367'];
    if (!isFontB) marksToReorder.push('\u093f');

    for (const mark of marksToReorder) {
        decoded = decoded.split(mark).join(REORDER_PLACEHOLDER);
    }

    // Direct character mappings
    for (const [garbled, unicode] of Object.entries(directMap)) {
        if (garbled === '\u093f' || marksToReorder.includes(garbled)) continue;
        decoded = decoded.split(garbled).join(unicode);
    }

    // Now reorder the placeholders
    const reorderRegex = new RegExp(`(${REORDER_PLACEHOLDER})([\u0905-\u0939\u0958-\u095F])`, 'g');
    decoded = decoded.replace(reorderRegex, '$2$1');

    // Finally convert placeholders to the actual 'i' vowel
    decoded = decoded.split(REORDER_PLACEHOLDER).join('\u093f');

    decoded = decoded.replace(/धच/g, 'चि');
    decoded = decoded.replace(/ििे/g, 'विवि');
    decoded = decoded.replace(/तकर्/g, 'तक्र'); // Common correction for Đ mapping

    return decoded;
}

async function parseFirNode(pdfPath) {
    // 1. Try Faithful Text Extraction
    let rawText = await extractTextDirectly(pdfPath);
    
    if (!rawText) {
        return { status: 'error', message: 'Read error.', pdf_source: path.basename(pdfPath) };
    }

    // 2. Decode legacy font characters
    const decodedText = decodeLegacyMarathi(rawText);
    
    if (isValidExtraction(decodedText)) {
        console.error(`[Node Parser] Extraction & Decoding SUCCESS for ${path.basename(pdfPath)}.`);
        return processExtractedText(decodedText, pdfPath);
    }
    
    console.error(`[Node Parser] Extraction failed or invalid for ${path.basename(pdfPath)}. OCR is strictly disabled.`);
    return { 
        status: 'error', 
        message: 'Direct extraction failed or invalid. PDF may be scanned (non-selectable) or heavily corrupted. OCR is disabled.',
        pdf_source: path.basename(pdfPath)
    };
}

/**
 * Extracted common logic to process text (from OCR or direct) into FIR data object.
 */
function processExtractedText(combinedText, pdfPath) {
    const sec = chunkSections(stripPageBreaks(combinedText));
    
    const s1 = sec['1'] || combinedText;
    const s2 = sec['2'] || '';
    const s3 = sec['3'] || '';
    const s5 = sec['5'] || '';
    const s6 = sec['6'] || '';
    const s7 = sec['7'] || '';
    const s9 = sec['9'] || '';
    const s10 = sec['10'] || '';
    const s11 = sec['11'] || '';
    const s12 = sec['12'] || '';
    const s13 = sec['13'] || '';

    // Pass combinedText as the fallback to guarantee we search the entire document
    const { cattleDesc, vehicleDesc } = extractCattleAndVehicle(s9, combinedText);
    const legalSections = extractSections(s2, combinedText);
    
    let ioNameExt = extractIoName(s11, combinedText);
    const district = extractDistrict(s1, combinedText);
    const ioDetails = extractIoDetails(s13, combinedText);
    const officerDetails = extractStationOfficerDetails(s13, combinedText);

    const ioName = ioDetails.io_name && ioDetails.io_name !== 'Unknown' ? ioDetails.io_name : ioNameExt;

    return {
        status: 'success',
        data: [{
            district: district,
            fir_no: extractFirNo(s1),
            date: extractDate(s1, s3),
            police_station: extractPoliceStation(s1, combinedText),
            distance_from_ps: extractDistanceFromPs(s5, combinedText),
            location: extractLocation(s5, combinedText),
            complainant: extractComplainantName(s6),
            complainant_mobile: extractComplainantMobile(s6, combinedText),
            accused_name: extractAccusedNames(s7, combinedText),
            property_value: extractPropertyValue(s10, combinedText),
            io_name: ioName,
            io_rank: ioDetails.io_rank,
            io_no: ioDetails.io_no,
            officer_name: officerDetails.officer_name,
            officer_rank: officerDetails.officer_rank,
            officer_no: officerDetails.officer_no,
            sections: legalSections,
            cattle_desc: cattleDesc,
            vehicle_desc: vehicleDesc,
            pdf_source: path.basename(pdfPath)
        }]
    };
}

module.exports = {
    parseFirNode,
    chunkSections,
    extractAccusedNames
};
