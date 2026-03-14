const { createExcel } = require('./utils/excelGenerator');
const path = require('path');

async function runTest() {
    const mockData = [
        {
            date: '05/06/2025 15:05',
            police_station: 'उरळ',
            fir_no: '0190/2025',
            complainant: 'ए एस आय विजय श्रीरंग',
            complainant_mobile: '91-9822673707',
            accused_name: 'सुभाष ग्यानदेव वैराळे, ज्ञानेश्वर पुंजाजी अमरावते',
            distance_from_ps: 'पूर्व, 15 कि.मी.',
            location: 'ग्राम टाकळी निमकर्दी ते खंडाळा,बाळापुर',
            cattle_desc: '2 बैल | 3 जनावर',
            vehicle_desc: 'MH30L4607',
            property_value: '1,40,000',
            io_name: 'VIJAYSING SHRIRANG ZAKARDE',
            io_rank: 'पोलीस हवालदार',
            io_no: 'POBN62915',
            officer_name: 'Abhishek Wasudevrao Andhare',
            officer_rank: 'SI (Sub-Inspector)',
            officer_no: '16301000',
            sections: 'प्राण यांचा छळ प्रतिबंधक अधिनियम, १९६०',
            pdf_source: 'test_fir.pdf'
        }
    ];

    const outputPath = path.join(__dirname, 'output', 'test_node_excel.xlsx');
    console.log(`Generating test Excel at: ${outputPath}`);
    
    await createExcel(mockData, outputPath);
    console.log('Excel generated successfully!');
}

runTest().catch(console.error);
