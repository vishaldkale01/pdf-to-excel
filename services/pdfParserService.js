const fs = require('fs');
const { spawn } = require('child_process');
const path = require('path');
const logger = require('../logs/logger');
const { parseFirNode } = require('../utils/node_pdf_parser');

class PdfParserService {
    
    static async parsePdf(filePath) {
        // const engine = process.env.PARSER_ENGINE || 'python';
        const engine = 'node'; // Forced to Node for pure Node stack
        
        if (engine === 'node') {
            logger.info(`Using Node.js Parser for ${path.basename(filePath)}`);
            try {
                const result = await parseFirNode(filePath);
                if (result.status === 'success') {
                    return {
                        headers: result.data.length > 0 ? Object.keys(result.data[0]) : [],
                        data: result.data,
                        structureUnclear: result.data.length === 0 || !result.data[0]['fir_no']
                    };
                } else {
                    throw new Error(result.message || 'Node.js parsing error');
                }
            } catch (error) {
                logger.error(`Node.js Parser failed for ${path.basename(filePath)}: ${error.message}`);
                throw error;
                /* 
                // PYTHON FALLBACK (COMMENTED OUT)
                logger.warn(`Node.js Parser failed... Falling back to Python...`);
                return this.parsePdfPython(filePath);
                */
            }
        }
        // return this.parsePdfPython(filePath);
    }

    static async parsePdfPython(filePath) {
        return new Promise((resolve, reject) => {
            try {
                const outputDir = process.env.OUTPUT_DIR || path.join(__dirname, '../output');
                if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

                const outputTempPath = path.join(outputDir, `parse_result_${Date.now()}.json`);
                const pythonScriptPath = path.join(__dirname, '../utils/pdf_parser.py');
                
                const pythonProcess = spawn('python', [pythonScriptPath, '--pdf', filePath, '--output', outputTempPath]);

                logger.info(`Started Python Parser (PID: ${pythonProcess.pid}) for ${path.basename(filePath)}`);

                pythonProcess.stdout.on('data', (data) => {
                    console.log(`[Python STDOUT] ${data.toString().trim()}`);
                });

                pythonProcess.stderr.on('data', (data) => {
                    console.error(`[Python PROGRESS] ${data.toString().trim()}`);
                });

                pythonProcess.on('close', (code) => {
                    // Small delay to ensure Windows releases file lock after process close
                    setTimeout(() => {
                        try {
                            if (code !== 0) {
                                this.cleanupTempFile(outputTempPath);
                                return reject(new Error(`PDF Parsing Failed with exit code ${code}`));
                            }

                            if (!fs.existsSync(outputTempPath)) {
                                 return reject(new Error('Python parser did not generate output file'));
                            }

                            const result = JSON.parse(fs.readFileSync(outputTempPath, 'utf8'));
                            this.cleanupTempFile(outputTempPath);

                            if (result.status === 'success') {
                                resolve({
                                    headers: result.data.length > 0 ? Object.keys(result.data[0]) : [],
                                    data: result.data,
                                    structureUnclear: result.data.length === 0 || !result.data[0]['fir_no']
                                });
                            } else {
                                reject(new Error(result.message || 'Unknown Python parsing error'));
                            }
                        } catch (err) {
                            this.cleanupTempFile(outputTempPath);
                            reject(new Error(`Failed to handle Python completion: ${err.message}`));
                        }
                    }, 150); // 150ms delay for Windows file locking
                });

            } catch (error) {
                logger.error('Failed to initiate Python Parser: ' + error.message);
                reject(error);
            }
        });
    }

    static cleanupTempFile(filePath) {
        try {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
        } catch (err) {
            // Log but don't crash if cleanup fails (it's non-critical)
            logger.warn(`Non-critical: Temp file cleanup failed for ${filePath}: ${err.message}`);
        }
    }
}

module.exports = PdfParserService;