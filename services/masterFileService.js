const { exec } = require('child_process');
const path = require('path');
const logger = require('../logs/logger');
const fs = require('fs');

class MasterFileService {
    
    constructor() {
        this.masterFileName = 'AKOLA_AKOT_FIR_Master.xlsx';
        this.outputDir = process.env.OUTPUT_DIR || path.join(__dirname, '../output');
        this.masterFilePath = path.join(this.outputDir, this.masterFileName);
    }

    async appendToMaster(cleanedData, originalFileName, uploadErrors, masterMode = 'sheet') {
        if (!cleanedData || cleanedData.length === 0) {
            logger.warn('No valid data to append to Master from ' + originalFileName);
            return;
        }

        return new Promise((resolve, reject) => {
            try {
                // Write data and errors to temp files
                const dataTempPath = path.join(this.outputDir, `temp_master_data_${Date.now()}.json`);
                fs.writeFileSync(dataTempPath, JSON.stringify(cleanedData));

                const errorsTempPath = path.join(this.outputDir, `temp_master_err_${Date.now()}.json`);
                fs.writeFileSync(errorsTempPath, JSON.stringify(uploadErrors));

                const pythonScriptPath = path.join(__dirname, '../utils/pdf_parser.py');
                
                // Use the output directory instead of a single file path
                const command = `python "${pythonScriptPath}" --mode master --master-mode "${masterMode}" --data "${dataTempPath}" --output "${this.outputDir}"`;

                logger.info(`Calling Python Master Manager for ${originalFileName} with mode: ${masterMode}`);

                exec(command, (error, stdout, stderr) => {
                    // Cleanup temp files
                    if (fs.existsSync(dataTempPath)) fs.unlinkSync(dataTempPath);
                    if (fs.existsSync(errorsTempPath)) fs.unlinkSync(errorsTempPath);

                    if (error) {
                        logger.error(`Python Master Error for ${originalFileName}: ${stderr}`);
                        return reject(new Error(`Master Append Failed: ${stderr || error.message}`));
                    }

                    try {
                        const result = JSON.parse(stdout);
                        if (result.status === 'success') {
                            logger.logMasterMerge(originalFileName, result.added, 'Success', { totalRowsProcessed: cleanedData.length });
                            resolve(result.added);
                        } else {
                            reject(new Error(result.message || 'Unknown Python error'));
                        }
                    } catch (parseError) {
                        reject(new Error(`Failed to parse Python output: ${stdout}`));
                    }
                });

            } catch (error) {
                logger.error('Failed to initiate Python Master append for ' + originalFileName + ': ' + error.message);
                reject(error);
            }
        });
    }
}

module.exports = new MasterFileService();