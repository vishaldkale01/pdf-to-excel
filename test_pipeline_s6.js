const { parseFirNode, chunkSections } = require('./utils/node_pdf_parser');
const pdfPath = "c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\ref\\AKOLA_URAL_2025_0190,2025_05_06_2025 15_05_21.pdf";

async function run() {
    // Let's modify parseFirNode logic slightly in-memory just to dump sec['6']
    const fs = require('fs');
    const pdfParserStr = fs.readFileSync('./utils/node_pdf_parser.js', 'utf8');
    
    // Evaluate the file's text in our scope so we can hook into it
    eval(pdfParserStr.replace('module.exports = {', 'const exports_temp = {'));
    
    const sec6 = await new Promise((resolve, reject) => {
        // We'll run the OCR pipeline and snatch sec6 right before it returns
        const originalExtractComplainantName = extractComplainantName;
        extractComplainantName = function(sec6, combined) {
            fs.writeFileSync('debug_s6_pipeline.txt', sec6 || '');
            return originalExtractComplainantName(sec6);
        };
        
        parseFirNode(pdfPath).then(resolve).catch(reject);
    });
}
run();
