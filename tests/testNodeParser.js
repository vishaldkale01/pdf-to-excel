const { parseFirNode } = require('../utils/node_pdf_parser');
const path = require('path');
const fs = require('fs');

async function runTest() {
    const testPdf = path.join(__dirname, '../ref/33.pdf'); // The 33.pdf sample
    
    if (!fs.existsSync(testPdf)) {
        console.error(`Test PDF not found: ${testPdf}`);
        return;
    }

    console.log(`Starting Node.js Parser Test on: ${path.basename(testPdf)}`);
    console.time('NodeParserExecution');

    try {
        const result = await parseFirNode(testPdf);
        console.timeEnd('NodeParserExecution');

        if (result.status === 'success') {
            console.log('SUCCESS: Extracted Data:');
            console.log(JSON.stringify(result.data, null, 2));
            
            // Basic validation
            const data = result.data[0];
            if (data.accused_name && data.accused_name !== 'अनोळखी') {
                console.log('✅ Accused Names found correctly.');
            } else {
                console.log('❌ Accused Names missing or marked as unknown.');
            }
        } else {
            console.error('FAILED:', result.message);
        }
    } catch (err) {
        console.error('CRITICAL ERROR during test:', err);
    }
}

runTest();
