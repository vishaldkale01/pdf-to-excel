const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const pdfPath = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\uploads\\extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf';
const POPPLER_BIN_PATH = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\poppler-24.02.0\\Library\\bin';
const pdftotextPath = path.join(POPPLER_BIN_PATH, 'pdftotext.exe');

function runPdftotext(args, outName) {
    const command = `"${pdftotextPath}" ${args.join(' ')} "${pdfPath}" "${outName}"`;
    console.log(`Running: ${command}`);
    try {
        execSync(command, {
            env: { ...process.env, PATH: `${POPPLER_BIN_PATH};${process.env.PATH}` }
        });
        const content = fs.readFileSync(outName, 'utf8');
        console.log(`--- Result for ${args.join(' ')} ---`);
        const lines = content.split('\n');
        const nameLineIdx = lines.findIndex(l => l.includes('Name (नाव):'));
        if (nameLineIdx !== -1) {
            console.log('Line 0:', lines[nameLineIdx].trim());
            if (lines[nameLineIdx+1]) console.log('Line +1:', lines[nameLineIdx+1].trim());
            if (lines[nameLineIdx+2]) console.log('Line +2:', lines[nameLineIdx+2].trim());
        } else {
            console.log('Name line not found');
            // Print first few lines of "6." section
            const sec6Idx = lines.findIndex(l => l.includes('6.   Complainant'));
            if (sec6Idx !== -1) {
                console.log('Section 6 start:', lines.slice(sec6Idx, sec6Idx + 5).join('\n'));
            }
        }
        console.log('--- End Result ---\n');
    } catch (e) {
        console.error(`Failed with args ${args.join(' ')}: ${e.message}`);
    }
}

runPdftotext(['-layout', '-enc', 'UTF-8'], 'out_layout.txt');
runPdftotext(['-enc', 'UTF-8'], 'out_default.txt');
runPdftotext(['-raw', '-enc', 'UTF-8'], 'out_raw.txt');
runPdftotext(['-fixed', '12', '-enc', 'UTF-8'], 'out_fixed.txt');
