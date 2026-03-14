const { parseFirNode } = require('./utils/node_pdf_parser');

async function test() {
    console.log("Starting JS PDF Parser test...");
    const pdfPath = "c:\\Users\\VAIBHAV\\Desktop\\pdf-to-excel-api\\ref\\AKOLA_URAL_2025_0190,2025_05_06_2025 15_05_21.pdf";
    const result = await parseFirNode(pdfPath);
    console.log(JSON.stringify(result, null, 2));
}

test().catch(console.error);
