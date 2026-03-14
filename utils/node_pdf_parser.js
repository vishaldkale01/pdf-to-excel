const pdf = require('pdf-poppler');
const Tesseract = require('tesseract.js');
const path = require('path');
const fs = require('fs');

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
        ['1',  /District|\u091c\u093f\u0932\u094d\u0939\u093e|FIR\s*No/i],
        ['2',  /Acts|Sections|\u0905\u0927\u093f\u0928\u093f\u092f\u092e|\u0915\u0932\u092e/i],
        ['3',  /Occurrence|\u0917\u0941\u0928\u094d\u0939\u094d\u092f\u093e\u091a\u0940\s*\u092e\u093e\u0939\u093f\u0924\u0940/i],
        ['4',  /Type\s*of\s*Information|\u092e\u093e\u0939\u093f\u0924\u0940\u091a\u093e\s*\u092a\u094d\u0930\u0915\u093e\u0930/i],
        ['5',  /Place\s*of\s*Occurrence|\u0918\u091f\u0928\u093e\u0938\u094d\u0925\u0933/i],
        ['6',  /Complainant|Informant|\u0924\u0915\u094d\u0930\u093e\u0930\u0926\u093e\u0930/i],
        ['7',  /Details\s*of\s*known|suspected.*?accused|\u0906\u0930\u094b\u092a\u0940\u0902\u091a\u0947\s*\u0938\u0902\u092a\u0942\u0930\u094d\u0923\s*\u0924\u092a\u0936\u0940\u0932/i],
        ['8',  /Reasons\s*for\s*delay|\u0935\u093f\u0932\u0902\u092c\u093e\u091a\u0940\s*\u0915\u093e\u0930\u0923\u0947/i],
        ['9',  /Particulars\s*of\s*properties|\u092e\u093e\u0932\u092e\u0924\u094d\u0924\u0947\u091a\u093e\s*\u0924\u092a\u0936\u0940\u0932/i],
        ['10', /Total\s*value|\u092e\u093e\u0932\u092e\u0924\u094d\u0924\u0947\u091a\u0947\s*\u090f\u0915\u0942\u0923\s*\u092e\u0941\u0932\u094d\u092f/i],
        ['11', /Directed|I\.O\.|\u0924\u092a\u093e\u0938\s*\u0905\u0927\u093f\u0915\u093e\u0930\u094d\u092f\u093e\u091a\u0947\s*\u0928\u093e\u0935/i],
        ['12', /Information\s*contents|First\s*Information\s*contents|\u0939\u0915\u093f[\u0915\u0917]\u0924/i],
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

        const fullPat = new RegExp(`(?:^|\\n)[ \\t]*(?:${digitPat}[^\\n]{0,100}?)?(?=${anchor.source})`, 'mi');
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

function cleanName(raw){

    const lines = raw
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);

    const parts = [];

    for(let i = 0; i < lines.length; i++){

        let line = lines[i];

        // remove row numbers
        line = line.replace(/^[0-9\u0966-\u096F]+[\.\)]?\s*/, '');

        // remove alias
        line = line.replace(/(उर्फ|alias).*$/i,'');

        // remove OCR junk
        line = line.replace(/\(cid:\d+\)/g,'');

        line = line.split('(')[0];
        line = line.split(',')[0];

        line = line.trim();

        if(!line) continue;

        // if line contains Town/Village, extract name before it
        if(/Town\/Village|Town|Village/i.test(line)){

            const namePart = line.split(/\d+\.\s*Town/i)[0].trim();

            if(namePart && /[\u0900-\u097F]/.test(namePart)){
                parts.push(namePart);
            }

            // look at next line for surname
            if(lines[i+1]){

                const surname = lines[i+1]
                    .split('.')[0]
                    .trim()
                    .split(' ')[0];

                if(/[\u0900-\u097F]/.test(surname)){
                    parts.push(surname);
                }
            }

            break;
        }

        if(/[\u0900-\u097F]/.test(line)){
            parts.push(line.replace(/\.$/, ''));
        }
    }

    return parts.join(' ').replace(/\s+/g,' ').trim();
}


function isValid(name){

    if(!name || name.length < 3) return false;

    const lower = name.toLowerCase();

    return !GARBAGE_KW.some(k => lower.includes(k));
}


function extractNamesFromSection7(sec7){

    const names = [];

    // split accused rows
    const blocks = sec7.split(/\n\s*[0-9\u0966-\u096F]{1,2}\s*[\.\)]?\s+/);

    for(let block of blocks){

        const name = cleanName(block);

        if(isValid(name)){
            names.push(name);
        }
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
    
    const lines = sec2.split('\n').map(l => l.trim()).filter(l => l.length > 0);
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
        const val = m[1].trim().split(/[\s,]+/)[0];
        if (val.length > 2) return val;
    }
    return 'Unknown';
}

function extractPoliceStation(sec1) {
    const m = /(?:P\.S\.|Police\s*Station|ठाणे)[^:\n]*[:\-]\s*([\u0900-\u097F\sA-Za-z]+)/i.exec(sec1);
    if (m) {
        const val = m[1].trim().split(/[\s,]+/)[0];
        if (val.length > 2) return val;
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
    const lines = sec6.split('\n').map(l => l.trim()).filter(l => l.length > 2);
    
    // Look for "(a) Name" or "(a) नाव" or "(०) Name" etc.
    for (let i = 0; i < lines.length; i++) {
        if (/\([a-z0-9\u0966-\u096F]\)?\s*(?:Name|\u0928\u093e\u0935)/i.test(lines[i])) {
            const m = /[:\-]\s*(.*)$/.exec(lines[i]);
            if (m && m[1].trim().length > 5) return m[1].trim();
            // Check next line for all-caps or Marathi name
            if (i + 1 < lines.length && lines[i+1].length > 5) return lines[i+1];
        }
    }

    // Direct search for all-caps name pattern
    const capsMatch = /[A-Z]{3,}\s[A-Z]{3,}(?:\s[A-Z]{3,})?/.exec(sec6);
    if (capsMatch) return capsMatch[0];

    return 'Unknown';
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

async function parseFirNode(pdfPath) {
    const tmpDir = path.join(__dirname, '../temp_ocr_' + Date.now());
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

    try {
        console.error(`[Node Parser] Converting PDF to images: ${path.basename(pdfPath)}`);
        
        const opts = {
            format: 'jpeg',
            out_dir: tmpDir,
            out_prefix: path.basename(pdfPath, path.extname(pdfPath)),
            page: null
        };

        const oldPath = process.env.PATH;
        process.env.PATH = POPPLER_BIN_PATH + path.delimiter + process.env.PATH;
        await pdf.convert(pdfPath, opts);
        process.env.PATH = oldPath;

        const files = fs.readdirSync(tmpDir).filter(f => f.endsWith('.jpg')).sort();
        const worker = await Tesseract.createWorker(['mar', 'eng']);
        
        let combinedText = '';
        for (let i = 0; i < files.length; i++) {
            const imgPath = path.join(tmpDir, files[i]);
            console.error(`[Node Parser] OCR Page ${i + 1}/${files.length}...`);
            const { data: { text } } = await worker.recognize(imgPath);
            combinedText += text + '\n';
        }

        await worker.terminate();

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

        // Pass combinedText as the fallback to guarantee we search the entire document
        // This solves the issue where page breaks cause text to land in unexpected sections
        const { cattleDesc, vehicleDesc } = extractCattleAndVehicle(s9, combinedText);
        const legalSections = extractSections(s2, combinedText);

        // CLEANUP
        files.forEach(f => fs.unlinkSync(path.join(tmpDir, f)));
        fs.rmdirSync(tmpDir);

        return {
            status: 'success',
            data: [{
                district: extractDistrict(s1, combinedText),
                fir_no: extractFirNo(s1),
                date: extractDate(s1, s3),
                police_station: extractPoliceStation(s1),
                location: extractLocation(s5, combinedText),
                complainant: extractComplainantName(s6),
                accused_name: extractAccusedNames(s7, combinedText),
                property_value: extractPropertyValue(s10, combinedText),
                io_name: extractIoName(s11, combinedText),
                sections: legalSections,
                cattle_desc: cattleDesc,
                vehicle_desc: vehicleDesc,
                pdf_source: path.basename(pdfPath)
            }]
        };

    } catch (error) {
        console.error(`[Node Parser] Error: ${error.message}`);
        try {
            const files = fs.readdirSync(tmpDir);
            files.forEach(f => fs.unlinkSync(path.join(tmpDir, f)));
            fs.rmdirSync(tmpDir);
        } catch (e) {}
        return { status: 'error', message: error.message };
    }
}

module.exports = {
    parseFirNode,
    chunkSections,
    extractAccusedNames
};
