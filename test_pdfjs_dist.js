const fs = require('fs');

// Polyfills for Node.js to use pdfjs-dist
global.DOMMatrix = class DOMMatrix {
    constructor() {
        this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
    }
};
global.ImageData = class ImageData {
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.data = new Uint8ClampedArray(width * height * 4);
    }
};

const pdfPath = 'c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\uploads\\extracted_1772965371432_BHANDARA_WARTHI_2025_0098,2025_10_04_2025 21_05_38.pdf';

async function extractText() {
    let pdfjsLib;
    try {
        pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    } catch (e) {
        console.error('Failed to import pdfjs-dist:', e);
        return;
    }

    const data = new Uint8Array(fs.readFileSync(pdfPath));
    const loadingTask = pdfjsLib.getDocument({
        data,
        disableFontFace: true,
        verbosity: 0
    });

    const pdf = await loadingTask.promise;
    console.log(`PDF loaded: ${pdf.numPages} pages`);

    let fullText = '';
    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map(item => item.str).join(' ');
        fullText += pageText + '\n';
    }

    console.log('--- pdfjs-dist output ---');
    const lines = fullText.split('\n');
    const nameLine = lines.find(l => l.includes('Name (नाव):') || l.includes('नाव'));
    if (nameLine) {
        console.log(`Line found: ${nameLine.trim()}`);
    } else {
        console.log(fullText.substring(0, 500));
    }
    console.log('--- end pdfjs-dist ---');
}

extractText().catch(err => {
    console.error('Extraction failed:', err);
});
