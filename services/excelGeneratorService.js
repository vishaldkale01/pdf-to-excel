const { exec } = require('child_process');
const path = require('path');
const logger = require('../logs/logger');
const fs = require('fs');

class ExcelGeneratorService {
    
    static async generateSingleExcel(cleanedData, processingErrors, originalFileName, outputDir, targetExcelFile = null) {
        try {
            const processedName = path.parse(originalFileName).name + '_processed.xlsx';
            const pFilePath = path.join(outputDir, processedName);

            logger.info(`Generating Excel in Node.js for ${originalFileName}`);
            const { createExcel } = require('../utils/excelGenerator');
            await createExcel(cleanedData, pFilePath);

            logger.info('Successfully saved Excel file using Node.js: ' + pFilePath);
            return pFilePath;

            /* 
            // PYTHON EXCEL LOGIC (COMMENTED OUT)
            return new Promise((resolve, reject) => {
                // ... original code ...
                const dataTempPath = path.join(outputDir, `temp_data_${Date.now()}.json`);
                fs.writeFileSync(dataTempPath, JSON.stringify(cleanedData));

                const errorsTempPath = path.join(outputDir, `temp_errors_${Date.now()}.json`);
                fs.writeFileSync(errorsTempPath, JSON.stringify(processingErrors));

                const pythonScriptPath = path.join(__dirname, '../utils/pdf_parser.py');
                
                let command = `python "${pythonScriptPath}" --mode single --data "${dataTempPath}" --output "${pFilePath}"`;
                if (targetExcelFile) {
                    command += ` --target "${targetExcelFile}"`;
                }

                logger.info(`Calling Python Excel Manager for ${originalFileName}`);
                
                exec(command, (error, stdout, stderr) => {
                    if (fs.existsSync(dataTempPath)) fs.unlinkSync(dataTempPath);
                    if (fs.existsSync(errorsTempPath)) fs.unlinkSync(errorsTempPath);

                    if (error) {
                        logger.error(`Python Excel Error for ${originalFileName}: ${stderr}`);
                        return reject(new Error(`Excel Generation Failed: ${stderr || error.message}`));
                    }

                    try {
                        const result = JSON.parse(stdout);
                        if (result.status === 'success') {
                            logger.info('Successfully saved Excel file using Python: ' + result.file);
                            resolve(result.file);
                        } else {
                            reject(new Error(result.message || 'Unknown Python error'));
                        }
                    } catch (parseError) {
                        reject(new Error(`Failed to parse Python output: ${stdout}`));
                    }
                });
            });
            */
        } catch (error) {
            logger.error('Failed to generate Excel in Node.js for ' + originalFileName + ': ' + error.message);
            throw new Error('Excel Generation Failed: ' + error.message);
        }
    }
}

module.exports = ExcelGeneratorService;