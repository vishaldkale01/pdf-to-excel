const { parseFirNode } = require('./utils/node_pdf_parser');
const path = require('path');

async function testFastPath() {
    const pdfPath = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\uploads\\extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf';
    
    console.log(`--- Testing Fast Path for ${path.basename(pdfPath)} ---`);
    
    const startTime = Date.now();
    try {
        const result = await parseFirNode(pdfPath);
        const duration = (Date.now() - startTime) / 1000;
        
        if (result.status === 'success') {
            const data = result.data[0];
            console.log('✅ Extraction SUCCESS');
            console.log(`⏱️ Duration: ${duration.toFixed(2)} seconds`);
            console.log('--- Extracted Data Sample ---');
            console.log(`District: ${data.district}`);
            console.log(`FIR No: ${data.fir_no}`);
            console.log(`Date: ${data.date}`);
            console.log(`Police Station: ${data.police_station}`);
            console.log(`Complainant: ${data.complainant}`);
            console.log(`Accused: ${data.accused_name}`);
            console.log(`Sections: ${data.sections}`);
            console.log(`Cattle: ${data.cattle_desc}`);
            console.log(`Vehicle: ${data.vehicle_desc}`);
            
            // Check if it was actually fast (usually < 2 seconds for pdftotext vs > 10 for OCR)
            if (duration < 5) {
                console.log('🚀 FAST-PATH CONFIRMED (Time < 5s)');
            } else {
                console.log('⚠️ Warning: Extraction took longer than expected for fast-path.');
            }
        } else {
            console.error('❌ Extraction FAILED:', result.message);
        }
    } catch (error) {
        console.error('❌ Unexpected Error:', error);
    }
}

testFastPath();
