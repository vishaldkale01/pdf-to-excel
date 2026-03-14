const ExcelJS = require('exceljs');
const path = require('path');

/**
 * Replicates the Python create_excel logic in Node.js using exceljs.
 */
async function createExcel(records, outputFile) {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('ALL FIR');

    const headers = [
        'अ.क्र.', 'दिनांक', 'पोलीस स्टेशन', 'एफ.आय.आर.नं.',
        'तक्रारदार', 'तक्रारदार मोबाईल क्र.', 'आरोपीचे नांव',
        'पोलिस ठाण्या पासून दिशा', 'ठिकाण / वाहन प्रकार', 'गोवंश संख्या', 'गोशाळा',
        'गाडी क्र. / वाहन', 'मुद्देमाल किंमत (रु.)',
        'तपास अधिकारी हुद्दा व क्र.', 'ठाणे प्रभारी अधिकारी', 'कलम', 'PDF संदर्भ'
    ];

    const widths = [6, 14, 16, 14, 30, 20, 38, 30, 32, 32, 12, 28, 16, 40, 40, 42, 35];

    // Header Styling
    const headerRow = sheet.addRow(headers);
    headerRow.height = 40;
    headerRow.eachCell((cell, colNumber) => {
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF1F4E78' }
        };
        cell.font = {
            name: 'Arial',
            bold: true,
            size: 11,
            color: { argb: 'FFFFFFFF' }
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' }
        };
    });

    // Add Records
    records.forEach((r, index) => {
        // Format combined IO details
        let ioComb = (r.io_name || '').trim();
        if (r.io_rank) ioComb += `, ${r.io_rank}`;
        if (r.io_no) ioComb += ` (${r.io_no})`;
        ioComb = ioComb.replace(/^, /, '').trim();

        // Format combined Officer in Charge details
        let offComb = (r.officer_name || '').trim();
        if (r.officer_rank) offComb += `, ${r.officer_rank}`;
        if (r.officer_no) offComb += ` (${r.officer_no})`;
        offComb = offComb.replace(/^, /, '').trim();

        const rowValues = [
            index + 1,
            r.date || '',
            r.police_station || '',
            r.fir_no || '',
            r.complainant || 'Unknown',
            r.complainant_mobile || '',
            r.accused_name || '',
            r.distance_from_ps || '',
            r.location || '',
            r.cattle_desc || '',
            '', // गोशाळा
            r.vehicle_desc || '',
            r.property_value || '',
            ioComb,
            offComb,
            r.sections || '',
            r.pdf_source || ''
        ];

        const row = sheet.addRow(rowValues);
        row.height = 55;

        row.eachCell((cell, colNumber) => {
            cell.font = { name: 'Arial', size: 10 };
            cell.border = {
                top: { style: 'thin' },
                left: { style: 'thin' },
                bottom: { style: 'thin' },
                right: { style: 'thin' }
            };
            cell.alignment = {
                vertical: 'middle',
                horizontal: colNumber === 1 ? 'center' : 'left',
                wrapText: true
            };

            // Alternating row color
            if (row.number % 2 === 0) {
                cell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFF9F9F9' }
                };
            }

            // PDF Hyperlink (Column 17)
            if (colNumber === 17 && cell.value && typeof cell.value === 'string' && cell.value.toLowerCase().endsWith('.pdf')) {
                cell.value = {
                    text: cell.value,
                    hyperlink: cell.value,
                    tooltip: cell.value
                };
                cell.font = {
                    name: 'Arial',
                    size: 10,
                    color: { argb: 'FF0563C1' },
                    underline: true
                };
            }
        });
    });

    // Set Column Widths
    sheet.columns = widths.map((w, i) => ({ width: w }));

    sheet.views = [{ state: 'frozen', ySplit: 1, xSplit: 0 }];

    // Summary Sheet
    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.getColumn(1).width = 30;
    summarySheet.getColumn(2).width = 30;

    const boldFont = { name: 'Arial', bold: true, size: 12 };
    const n = records.length;

    const summaryData = [
        ['एकूण FIR संख्या', n],
        ['पोलीस स्टेशन', records.length > 0 ? records[0].police_station : ''],
        ['एकूण मुद्देमाल किंमत (रु.)', { formula: `SUM('ALL FIR'!M2:M${n + 1})` }],
        ['कालावधी', records.length > 0 ? `${records[0].date} ते ${records[n - 1].date}` : '']
    ];

    summaryData.forEach(row => {
        const addedRow = summarySheet.addRow(row);
        addedRow.getCell(1).font = boldFont;
    });

    await workbook.xlsx.writeFile(outputFile);
    return outputFile;
}

module.exports = { createExcel };
