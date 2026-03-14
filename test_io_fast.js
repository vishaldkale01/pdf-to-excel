const fs = require('fs');

const parserFile = fs.readFileSync('./utils/node_pdf_parser.js', 'utf8');

// evaluate the functions locally
eval(parserFile.replace('module.exports =', 'let b ='));

const raw = fs.readFileSync('dump_raw.txt', 'utf8');
const sec = chunkSections(raw);
const s13 = sec['13'] || raw;

console.log("---- IO Details ----");
console.log(extractIoDetails(s13, raw));

console.log("---- Officer Details ----");
console.log(extractStationOfficerDetails(s13, raw));
