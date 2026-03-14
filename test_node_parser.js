const { parseFirNode } = require('./utils/node_pdf_parser');
const path = require('path');

const pdfs = [
    'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\uploads\\extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf',
    'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\output\\AKOLA_URAL_2025_0190,2025_05_06_2025 15_05_21.pdf'
];

async function runTests() {
    for (const pdfPath of pdfs) {
        console.log(`\nTesting Node Parser on: ${path.basename(pdfPath)}`);
        const start = Date.now();
        try {
            const result = await parseFirNode(pdfPath);
            const end = Date.now();
            
            console.log(`Status: ${result.status}`);
            if (result.status === 'success') {
                const data = result.data[0];
                console.log('--- Extracted Data ---');
                console.log(`P.S.: ${data.police_station}`);
                console.log(`District: ${data.district}`);
                console.log(`Complainant: ${data.complainant}`);
                console.log(`Accused: ${data.accused_name_list || data.accused_name}`);
                console.log(`FIR No: ${data.fir_no}`);
                console.log(`Date: ${data.date}`);
                console.log(`Sections: ${data.sections}`);
                console.log('----------------------');
                console.log(`Duration: ${(end - start) / 1000}s`);
            } else {
                console.log(`Error: ${result.message}`);
            }
        } catch (error) {
            console.error(`Test failed: ${error.message}`);
        }
    }
}

runTests();
