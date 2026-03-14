const fs = require('fs');
const path = require('path');
const logger = require('../logs/logger');

function getBaseName(filename) {
    return path.parse(filename).name.toLowerCase();
}

exports.suggestSimilarFiles = (req, res) => {
    try {
        const { filename } = req.query;
        
        if (!filename) {
            return res.status(400).json({ error: 'Filename query parameter is required.' });
        }

        const outputDir = process.env.OUTPUT_DIR || path.join(__dirname, '../output');
        
        if (!fs.existsSync(outputDir)) {
             return res.json({ suggestions: [] });
        }

        const existingFiles = fs.readdirSync(outputDir).filter(f => f.endsWith('.xlsx') && f !== 'Master_Data.xlsx');
        const searchBaseName = getBaseName(filename);
        
        const suggestions = existingFiles.filter(file => {
            const fileBaseName = getBaseName(file);
            if (fileBaseName === searchBaseName) return true;
            const prefixLen = Math.min(5, searchBaseName.length);
            return fileBaseName.startsWith(searchBaseName.substring(0, prefixLen));
        });

        res.json({
            uploadedFilename: filename,
            suggestions: suggestions.map(s => path.join(outputDir, s)) 
        });

    } catch (error) {
        logger.error('Error in file suggestion API: ' + error.message);
        res.status(500).json({ error: 'Failed to retrieve file suggestions.' });
    }
};