require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pdfParserService = require('../services/pdfParserService');
const validationService = require('../services/validationService');
const excelGeneratorService = require('../services/excelGeneratorService');
const masterFileService = require('../services/masterFileService');
const normalizationService = require('../services/normalizationService');

const refDir = path.join(__dirname, '../ref');
const outputDir = path.join(__dirname, '../output');

async function runRealSampleTest() {
    console.log('--- Starting Real PDF Sample Test ---');
    
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    const files = fs.readdirSync(refDir).filter(f => f.toLowerCase().endsWith('.pdf'));
    console.log(`Found ${files.length} PDF files in ref directory.`);

    for (const fileName of files) {
        console.log(`\n--- Processing: ${fileName} ---`);
        const filePath = path.join(refDir, fileName);

        try {
            // 1. Parse PDF
            console.log('1. Parsing PDF...');
            const { headers, data: rawExtractedData, structureUnclear } = await pdfParserService.parsePdf(filePath);
            console.log(`Extracted ${rawExtractedData.length} raw records.`);

            // 2. Normalize
            console.log('2. Normalizing Data...');
            const normalizedData = normalizationService.normalizeRecords(rawExtractedData);

            // 3. Validate
            console.log('3. Validating Data...');
            const { validData, errors, isValidForMaster } = validationService.processExtractedData(normalizedData, {
                requiredColumns: [],
                dateColumns: [],
                uniqueKeyColumns: []
            });
            
            const currentFileErrors = [...errors];
            if (structureUnclear) currentFileErrors.push('Warning: PDF structural mapping was ambiguous.');

            // 4. Generate Excel
            console.log('4. Generating Python Excel...');
            const generatedPath = await excelGeneratorService.generateSingleExcel(
                validData,
                currentFileErrors,
                fileName,
                outputDir
            );
            console.log(`✅ Excel generated: ${generatedPath}`);

            // 5. Append to Master
            if (isValidForMaster && !structureUnclear && validData.length > 0) {
                console.log('5. Appending to Master...');
                const added = await masterFileService.appendToMaster(validData, fileName, currentFileErrors);
                console.log(`✅ Master merge completed. Added ${added} records.`);
            } else {
                console.log('5. Skipping Master Merge (Validation failed or data empty).');
            }

        } catch (error) {
            console.error(`❌ Error processing ${fileName}:`, error.message);
        }
    }

    console.log('\n--- Real PDF Sample Test Complete ---');
}

runRealSampleTest().catch(console.error);
