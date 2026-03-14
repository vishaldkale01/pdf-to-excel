function extractComplainantName(sec6) {
    if (!sec6) return 'Unknown';
    const lines = sec6.split('\n').map(l => l.trim()).filter(l => l.length > 2);
    
    // Loosened check to ignore OCR artifacts like "®" or "(3)" before "Name"
    for (let i = 0; i < lines.length; i++) {
        if (/(?:Name|\u0928\u093e\u0935)\s*[\(\u0928\u093e\u0935\)]*[:\-]/i.test(lines[i])) {
            const m = /(?:Name|\u0928\u093e\u0935)[^\n:]*[:\-]\s*([^\n0-9]+)/i.exec(lines[i]);
            if (m) {
                let val = m[1].trim();
                val = val.split(/\u092c\s*\u0928\u0902/)[0].trim(); // 'ब नं' fallback split
                if (val.length > 5) return val;
            }
            // Check next line for all-caps or Marathi name
            if (i + 1 < lines.length && lines[i+1].length > 5) return lines[i+1];
        }
    }

    const capsMatch = /[A-Z]{3,}\s[A-Z]{3,}(?:\s[A-Z]{3,})?/.exec(sec6);
    if (capsMatch) return capsMatch[0];

    return 'Unknown';
}

const text1 = `Complainant / Informant (तक्कारदार / माहिती देणारा):
® Name (नाव): ए एस आय विजय श्रीरंग ome
ब नं 1609 पो स्टे उरळ`;

const text2 = `Complainant / Informant (तक्कारदार / माहिती देणारा):
(3) Name (नाव): ए एस आय विजय श्रीरंग ors`;

const text3 = `Complainant / Informant (तक्कारदार / माहिती देणारा):
(a) Name (नाव): 
VILAS MAROTRAO JADHAV`;

console.log(extractComplainantName(text1));
console.log(extractComplainantName(text2));
console.log(extractComplainantName(text3));
