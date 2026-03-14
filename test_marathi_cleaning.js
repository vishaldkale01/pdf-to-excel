
function cleanName(raw) {
    if (!raw) return '';
    
    // 1. Remove English field labels and standard prefixes
    // This helps prevent them from interfering with Marathi merging
    let cleaned = raw
        .replace(/\(a\)\s*Name\s*\(नाव\):/i, '')
        .replace(/\d+\.?\s*Name/i, '')
        .replace(/Complainant\s*\/\s*Informant/i, '')
        .replace(/\(नाव\):/g, '');

    // 2. Merge fragmented Marathi characters (separated by single spaces)
    // We target: [MChar] [MChar] OR [MChar] [Matra]
    // MChar: \u0905-\u0939, \u0958-\u095F
    // Matra/Mark: \u093E-\u094D, \u0900-\u0903, \u093C
    
    const marathiRange = '[\u0900-\u097F]';
    
    // Merge if there's exactly one space between Marathi characters
    // We repeat this to handle multiple fragments in a row
    for(let i=0; i<5; i++) {
        cleaned = cleaned.replace(new RegExp(`(${marathiRange})\\s(${marathiRange})`, 'g'), '$1$2');
    }

    const lines = cleaned
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);

    const parts = [];

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];

        // remove row numbers at start of line
        line = line.replace(/^[0-9\u0966-\u096F]+[\.\)\s]+/, '');

        // remove alias
        line = line.replace(/(उर्फ|alias).*$/i, '');

        // remove OCR junk
        line = line.replace(/\(cid:\d+\)/g, '');

        // Remove (a), (b) etc
        line = line.replace(/^\([a-z]\)\s*/i, '');

        line = line.trim();
        if (!line) continue;

        // stop if we hit another field
        if (/Father's|Husband's|Date of Birth|Occupation|Address|UID/i.test(line)) break;
        if (/Town\/Village|Town|Village/i.test(line)) {
             // extract everything before the keyword if it's on the same line
             const before = line.split(/Town\/Village|Town|Village/i)[0].trim();
             if (before && /[\u0900-\u097F]/.test(before)) parts.push(before);
             break;
        }

        if (/[\u0900-\u097F]/.test(line)) {
            parts.push(line.replace(/\.$/, ''));
        }
    }

    return parts.join(' ').replace(/\s+/g, ' ').trim();
}

const testCases = [
    {
        input: "(a) Name (नाव): . ि. वण ा ाराव\nाटील",
        expected: ". प्रवीण बाबाराव पाटील" 
    },
    {
        input: "अं ष धचंतामण\nा े",
        expected: "अंशु चिं तामणी ढाणे" 
    },
    {
         input: "6. Complainant / Informant ( ा िा / माद ि िेणा ा):\n(a) Name (नाव): . ि. वण ा ाराव\nाटील",
         expected: ". प्रवीण बाबाराव पाटील"
    },
    {
         input: "अं ष धचंतामण\nा े\n1. Town/Village (श र / गाव):",
         expected: "अंशुचिंतामणी ढाणे"
    }
];

console.log("Testing Marathi Cleaning Logic (V2):");
testCases.forEach((tc, i) => {
    const result = cleanName(tc.input);
    console.log(`Test ${i+1}:`);
    console.log(`  Input: ${JSON.stringify(tc.input)}`);
    console.log(`  Output: ${JSON.stringify(result)}`);
});
