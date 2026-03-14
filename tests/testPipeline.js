const normalizationService = require('../services/normalizationService');
const validationService = require('../services/validationService');
const masterFileService = require('../services/masterFileService');
const excelGeneratorService = require('../services/excelGeneratorService');
const path = require('path');
const fs = require('fs');

async function testPipeline() {
    console.log('--- Testing Normalization Pipeline ---');

    const outputDir = path.join(__dirname, '../output');
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

    // Use a test master file
    const testMaster = path.join(outputDir, 'Pipeline_Test_Master.xlsx');
    masterFileService.masterFilePath = testMaster;
    if (fs.existsSync(testMaster)) fs.unlinkSync(testMaster);

    const rawData = [
        {
            'दिनांक': '15/07/2025',
            'पोलीस स्टेशन': 'अकोट फाइल',
            'एफ.आय.आर': '350/2025', // Should be numeric 3502025 or split? User said "numeric only"
            'आरोपीचे नांव': 'अब्दुल आरिफ',
            'ठिकाण/वाहन प्रकार': 'MH29T6639',
            'चालकाचे नाव': '',
            'गौवंश संख्या': '2 बैल (50 KG)', // Should be 2
            'गोशाळा': '',
            'गाडी मालकाचे नांव': '',
            'Extra Field': 'Should be filtered'
        },
        {
            'दिनांक': '15/07/2025 20:12', // Keep time
            'पोलीस स्टेशन': ' अकोट फाइल ', // Trim
            'एफ.आय.आर': '350/2025', // Duplicate check
            'आरोपीचे नांव': '', // Set to अनोळखी
            'ठिकाण/वाहन प्रकार': 'MH29T6639',
            'गौवंश संख्या': '50 KG' // If count missing but KG exists, use numeric. Actually logic says 50.
        }
    ];

    try {
        console.log('1. Normalizing Data...');
        const normalized = normalizationService.normalizeRecords(rawData);
        console.log('Normalized Row 1:', JSON.stringify(normalized[0], null, 2));
        
        if (normalized.length !== 1) {
            console.error(`❌ Deduplication failed locally. Expected 1, got ${normalized.length}`);
        } else {
            console.log('✅ Local deduplication passed.');
        }

        console.log('\n2. Validating Data...');
        const { validData, errors } = validationService.processExtractedData(normalized, { dateColumns: ['दिनांक'] });
        console.log('Validation Errors:', errors);

        console.log('\n3. Generating Premium Excel...');
        const excelPath = await excelGeneratorService.generateSingleExcel(validData, errors, 'pipeline_test.pdf', outputDir);
        console.log(`✅ Excel generated: ${excelPath}`);

        console.log('\n4. Appending to Master...');
        await masterFileService.appendToMaster(validData, 'pipeline_test.pdf', errors);
        console.log('✅ Master merge completed.');

        console.log('\n--- Pipeline Test Success ---');
    } catch (err) {
        console.error('❌ Pipeline Test Failed:', err);
    }
}

testPipeline();
