const path = require('path');
const fs = require('fs');
const { parseFirNode } = require('./utils/node_pdf_parser');

async function test() {
    const pdfPath = path.join(__dirname, 'uploads', 'extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf');
    
    if (!fs.existsSync(pdfPath)) {
        console.error('File not found:', pdfPath);
        return;
    }

    const start = Date.now();
    const result = await parseFirNode(pdfPath);
    const end = Date.now();

    console.log('Result:', JSON.stringify(result, null, 2));
    console.log(`Duration: ${(end - start) / 1000}s`);
}

test().catch(console.error);
