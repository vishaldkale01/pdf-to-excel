const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const pdfPath = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\uploads\\extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf';
const POPPLER_BIN_PATH = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\poppler-24.02.0\\Library\\bin';
const pdftotextPath = path.join(POPPLER_BIN_PATH, 'pdftotext.exe');

const outputTxt = 'pdftotext_output.txt';

const args = ['-layout', '-enc', 'UTF-8', pdfPath, outputTxt];

console.log(`Running: ${pdftotextPath} ${args.join(' ')}`);

const child = spawn(pdftotextPath, args, {
    env: { ...process.env, PATH: `${POPPLER_BIN_PATH};${process.env.PATH}` }
});

child.on('close', (code) => {
    if (code === 0) {
        console.log('pdftotext completed successfully.');
        if (fs.existsSync(outputTxt)) {
            const content = fs.readFileSync(outputTxt, 'utf8');
            console.log('--- Text Start ---');
            console.log(content.substring(0, 2000)); // Show first 2000 chars
            console.log('--- Text End ---');
        }
    } else {
        console.error(`pdftotext failed with code ${code}`);
    }
});
