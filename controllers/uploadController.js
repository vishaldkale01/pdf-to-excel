const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const logger = require('../logs/logger');
const pdfParserService = require('../services/pdfParserService');
const validationService = require('../services/validationService');
const excelGeneratorService = require('../services/excelGeneratorService');
const masterFileService = require('../services/masterFileService');
const normalizationService = require('../services/normalizationService');

const outputDir = process.env.OUTPUT_DIR || path.join(__dirname, '../output');

const validationConfig = {
    requiredColumns: ['police_station', 'fir_no'], 
    dateColumns: ['date'],     
    uniqueKeyColumns: ['fir_no', 'police_station', 'date'] 
};

exports.handleUpload = async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ error: 'No files uploaded.' });
        }

        const { targetExcelFile, masterMode = 'sheet' } = req.body; 
        
        if (!fs.existsSync(outputDir)) {
             fs.mkdirSync(outputDir, { recursive: true });
        }

        let processQueue = [];
        let cleanupQueue = [];
        
        for (const file of req.files) {
            const ext = path.extname(file.originalname).toLowerCase();
            
            if (ext === '.pdf') {
                processQueue.push({
                   path: file.path,
                   originalName: file.originalname
                });
                cleanupQueue.push(file.path);
            } else if (ext === '.zip') {
                const zipPath = file.path;
                cleanupQueue.push(zipPath);
                
                try {
                    const zip = new AdmZip(zipPath);
                    const zipEntries = zip.getEntries();
                    
                    zipEntries.forEach(zipEntry => {
                        if (!zipEntry.isDirectory && zipEntry.entryName.toLowerCase().endsWith('.pdf')) {
                            const extractPath = path.join(path.dirname(zipPath), 'extracted_' + Date.now() + '_' + zipEntry.entryName);
                            fs.writeFileSync(extractPath, zipEntry.getData());
                            processQueue.push({
                                path: extractPath,
                                originalName: zipEntry.entryName
                            });
                            cleanupQueue.push(extractPath);
                        }
                    });
                } catch (zipError) {
                    logger.error('Failed to process ZIP file ' + file.originalname + ': ' + zipError.message);
                    return res.status(400).json({ error: 'Invalid or corrupted ZIP file: ' + file.originalname });
                }
            }
        }

        if (processQueue.length === 0) {
             return res.status(400).json({ error: 'No valid PDF files found.' });
        }

        let actualTargetExcelFile = null;
        if (processQueue.length === 1 && targetExcelFile) {
             actualTargetExcelFile = targetExcelFile;
        }

        const summary = {
            totalFiles: processQueue.length,
            successfulConversions: 0,
            failedConversions: 0,
            masterMergeSuccess: 0,
            masterMergeFailures: 0,
            details: []
        };

        const os = require('os');
        const coresToFree = parseInt(process.env.CORES_TO_FREE || '1');
        const totalCores = os.cpus().length;
        let MAX_CONCURRENT_PARSING = totalCores - coresToFree;
        
        if (MAX_CONCURRENT_PARSING < 1) {
            logger.warn(`CORES_TO_FREE (${coresToFree}) is >= total cores (${totalCores}). Forcing at least 1 parallel worker.`);
            MAX_CONCURRENT_PARSING = 1;
        }
        
        logger.info(`Concurreny Config: Total Cores=${totalCores}, Cores to Free=${coresToFree}, Active Workers=${MAX_CONCURRENT_PARSING}`);
        
        const results = [];

        // Helper to process a single PDF (Parsing phase)
        const parseFile = async (pdf) => {
            try {
                logger.info('Starting to process ' + pdf.originalName);
                const { headers, data: rawExtractedData, structureUnclear } = await pdfParserService.parsePdf(pdf.path);
                
                // Override the internal temporary path with the actual uploaded filename
                if (rawExtractedData && Array.isArray(rawExtractedData)) {
                    rawExtractedData.forEach(record => {
                        record.pdf_source = pdf.originalName;
                    });
                }
                
                return { pdf, headers, rawExtractedData, structureUnclear, status: 'parsed' };
            } catch (error) {
                return { pdf, error: error.message, status: 'failed' };
            }
        };

        // Process in chunks to limit concurrency
        for (let i = 0; i < processQueue.length; i += MAX_CONCURRENT_PARSING) {
            const chunk = processQueue.slice(i, i + MAX_CONCURRENT_PARSING);
            const chunkResults = await Promise.all(chunk.map(pdf => parseFile(pdf)));
            results.push(...chunkResults);
        }

        // Sequential Phase: Post-processing, Master Sync, and Individual File Generation
        for (const resItem of results) {
            const pdf = resItem.pdf;
            
            if (resItem.status === 'failed') {
                logger.error('Error processing ' + pdf.originalName + ': ' + resItem.error);
                logger.logProcessing(pdf.originalName, 0, 1, 'Failed', { errorMessage: resItem.error });
                
                summary.failedConversions++;
                summary.details.push({
                    file: pdf.originalName,
                    status: 'Failed',
                    error: resItem.error,
                    masterMergeStatus: 'Skipped'
                });
                continue;
            }

            try {
                const { rawExtractedData, structureUnclear } = resItem;
                
                // NEW: Normalize data according to strict schema
                const extractedData = normalizationService.normalizeRecords(rawExtractedData);

                const { validData, errors: validationErrors, isValidForMaster } = validationService.processExtractedData(extractedData, validationConfig);
                
                const currentFileErrors = [...validationErrors];
                if (structureUnclear) currentFileErrors.push('Warning: PDF structural mapping was ambiguous. Created synthetic columns.');

                let generatedExcelPath = null;
                const safeFileName = pdf.originalName.replace(/[\\\/]/g, '_');
                
                // Only generate individual files if explicitly requested via 'file' mode
                if (masterMode === 'file') {
                    generatedExcelPath = await excelGeneratorService.generateSingleExcel(
                          validData, 
                          currentFileErrors, 
                          safeFileName, 
                          outputDir, 
                          actualTargetExcelFile
                    );
                } else {
                    generatedExcelPath = "Merged into Master File";
                }

                let masterStatus = 'Skipped (Validation Failed)';
                if (!structureUnclear && validData.length > 0) {
                     try {
                          await masterFileService.appendToMaster(validData, pdf.originalName, currentFileErrors, masterMode);
                          masterStatus = 'Success' + (currentFileErrors.length > 0 ? ' (With Warnings)' : '');
                          summary.masterMergeSuccess++;
                     } catch (masterError) {
                          masterStatus = 'Failed: ' + masterError.message;
                          summary.masterMergeFailures++;
                     }
                } else if (structureUnclear) {
                     masterStatus = 'Skipped (Unclear Structure)';
                     summary.masterMergeFailures++; 
                     logger.logMasterMerge(pdf.originalName, 0, 'Skipped', { reason: 'Structure Unclear' });
                } else if (validData.length === 0) {
                     summary.masterMergeFailures++;
                     logger.logMasterMerge(pdf.originalName, 0, 'Skipped', { reason: 'No Valid Data Extracted' });
                }

                logger.logProcessing(pdf.originalName, validData.length, currentFileErrors.length, 'Success');

                // Copy original PDF
                const finalPdfPath = path.join(outputDir, pdf.originalName);
                if (!fs.existsSync(finalPdfPath)) {
                    fs.copyFileSync(pdf.path, finalPdfPath);
                }

                summary.successfulConversions++;
                summary.details.push({
                    file: pdf.originalName,
                    status: 'Converted',
                    recordsCleaned: validData.length,
                    validationErrorsCount: currentFileErrors.length,
                    generatedExcelFile: generatedExcelPath,
                    masterMergeStatus: masterStatus
                });

            } catch (fileError) {
                logger.error('Error post-processing ' + pdf.originalName + ': ' + fileError.message);
                summary.failedConversions++;
                summary.details.push({
                    file: pdf.originalName,
                    status: 'Failed',
                    error: fileError.message,
                    masterMergeStatus: 'Skipped'
                });
            }
        }

        cleanupQueue.forEach(filePath => {
             try {
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                }
             } catch (cleanupErr) {
                logger.error('Cleanup failed for ' + filePath + ': ' + cleanupErr.message);
             }
        });

        res.status(200).json({
            message: 'Processing complete',
            summary
        });

    } catch (error) {
         logger.error('Critical error in upload handler: ' + error.message);
         res.status(500).json({ error: 'An unexpected internal server error occurred.' });
    }
};
