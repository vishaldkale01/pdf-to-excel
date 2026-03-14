const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const pdfPath = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\uploads\\extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf';
const POPPLER_BIN_PATH = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\poppler-24.02.0\\Library\\bin';
const pdftotextPath = path.join(POPPLER_BIN_PATH, 'pdftotext.exe');

function dumpChars(args) {
    const outName = 'dump.txt';
    const command = `"${pdftotextPath}" ${args.join(' ')} "${pdfPath}" "${outName}"`;
    try {
        execSync(command, { env: { ...process.env, PATH: `${POPPLER_BIN_PATH};${process.env.PATH}` } });
        const content = fs.readFileSync(outName, 'utf8');
        const lines = content.split('\n');
        const nameLine = lines.find(l => l.includes('Name (नाव):'));
        if (nameLine) {
            console.log(`--- Dump for ${args.join(' ')} ---`);
            console.log(`Original: ${nameLine.trim()}`);
            for(let i=0; i<nameLine.length; i++) {
                const c = nameLine[i];
                console.log(`Pos ${i}: '${c}' (U+${c.charCodeAt(0).toString(16).padStart(4, '0')})`);
            }
            console.log('--- End Dump ---\n');
        }
    } catch (e) {}
}

dumpChars(['-layout', '-enc', 'UTF-8']);
dumpChars(['-raw', '-enc', 'UTF-8']);
