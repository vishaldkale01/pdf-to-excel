const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const uploadConfig = require('../utils/uploadConfig');
const uploadController = require('../controllers/uploadController');
const fileController = require('../controllers/fileController');

// Define API routes

// File Upload Route
// Expects multipart/form-data with a 'files' array field
router.post('/upload', uploadConfig.array('files', 10), uploadController.handleUpload);

// File Suggestion Route
router.get('/files/suggest', fileController.suggestSimilarFiles);

// List processed results
router.get('/results', (req, res) => {
    const outputDir = process.env.OUTPUT_DIR || path.join(__dirname, '../output');
    try {
        if (!fs.existsSync(outputDir)) return res.json({ results: [], masterFile: null });
        
        const files = fs.readdirSync(outputDir)
            .filter(f => f.endsWith('.xlsx'))
            .sort((a, b) => fs.statSync(path.join(outputDir, b)).mtime - fs.statSync(path.join(outputDir, a)).mtime);
        
        const masterFiles = files.filter(f => f.includes('Master'));
        const individualResults = files.filter(f => !f.includes('Master') && !f.includes('extracted')).slice(0, 15);
        
        res.json({ results: individualResults, masterFiles });
    } catch (err) {
        res.status(500).json({ error: 'Failed to list results' });
    }
});

// Download file
router.get('/download/:filename', (req, res) => {
    const filename = req.params.filename;
    const outputDir = process.env.OUTPUT_DIR || path.join(__dirname, '../output');
    const filePath = path.join(outputDir, filename);
    
    if (fs.existsSync(filePath)) {
        res.sendFile(path.resolve(filePath));
    } else {
        res.status(404).json({ error: 'File not found' });
    }
});

module.exports = router;
