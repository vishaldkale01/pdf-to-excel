const fs = require('fs');
const pdf = require('pdf-parse');

const pdfPath = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\uploads\\extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf';

let dataBuffer = fs.readFileSync(pdfPath);

pdf(dataBuffer).then(function(data) {
    const text = data.text;
    const lines = text.split('\n');
    console.log('--- pdf-parse output ---');
    const nameLine = lines.find(l => l.includes('Name (नाव):'));
    if (nameLine) {
        console.log(`Original: ${nameLine.trim()}`);
        for(let i=0; i<nameLine.length; i++) {
            const c = nameLine[i];
            console.log(`Pos ${i}: '${c}' (U+${c.charCodeAt(0).toString(16).padStart(4, '0')})`);
        }
    } else {
        console.log('Name line not found. First 500 chars:');
        console.log(text.substring(0, 500));
    }
    console.log('--- end pdf-parse ---');
}).catch(err => {
    console.error(err);
});
