const masterFileService = require('../services/masterFileService');
const excelGeneratorService = require('../services/excelGeneratorService');
const fs = require('fs');
const path = require('path');

async function verifyImprovements() {
    console.log('--- Verifying Premium Excel and Master Logic ---');
    
    const outputDir = path.join(__dirname, '../output');
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

    const testMasterPath = path.join(outputDir, 'Test_Master.xlsx');
    masterFileService.masterFilePath = testMasterPath; // Override for testing

    if (fs.existsSync(testMasterPath)) {
        console.log('Cleaning up old test master...');
        fs.unlinkSync(testMasterPath);
    }

    const mockData = [
        {
            'अ.क्र': 1,
            'दिनांक': '01/01/2026',
            'पोलीस स्टेशन': 'अकोट फाईल',
            'एफ.आय.आर': '101/2026',
            'आरोपीचे नांव': 'Test Accused',
            'ठिकाण/वाहन प्रकार': 'TATA (MH 01 AB 1234)',
            'चालकाचे नाव': 'Test Driver',
            'गौवंश संख्या': '5 गोवंश',
            'कलम': '5, 9',
            'जप्त मुद्देमाल': '50,000'
        }
    ];

    try {
        console.log('1. Testing Premium Excel Generation...');
        const excelPath = await excelGeneratorService.generateSingleExcel(mockData, [], 'test.pdf', outputDir);
        console.log(`✅ Single Excel generated at: ${excelPath}`);

        console.log('\n2. Testing Master Append and Serial Increment...');
        await masterFileService.appendToMaster(mockData, 'test.pdf', []);
        
        const moreData = [
            {
                'अ.क्र': 1, // Should be overwritten to 2
                'दिनांक': '02/01/2026',
                'पोलीस स्टेशन': 'अकोट फाईल',
                'एफ.आय.आर': '102/2026',
                'आरोपीचे नांव': 'Accused 2',
                'ठिकाण/वाहन प्रकार': 'BOLERO',
                'चालकाचे नाव': 'Driver 2',
                'गौवंश संख्या': '2 बैल',
                'कलम': '11',
                'जप्त मुद्देमाल': '20,000'
            }
        ];
        await masterFileService.appendToMaster(moreData, 'test2.pdf', []);
        console.log('✅ Master append and increment logic executed. Check logs for added count.');

        console.log('\n3. Testing Duplicate Detection (should ignore duplicate)...');
        await masterFileService.appendToMaster(mockData, 'test_duplicate.pdf', []);
        console.log('✅ Duplicate test executed. Check logs (should show 0 records added).');

        console.log('\n--- Verification Script Completed ---');
    } catch (err) {
        console.error('❌ Verification FAILED:', err);
    }
}

verifyImprovements();
