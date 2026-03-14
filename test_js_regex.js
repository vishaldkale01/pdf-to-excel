const fs = require('fs');
const { chunkSections } = require('./utils/node_pdf_parser');

const text = fs.readFileSync('dump_raw.txt', 'utf8');
const sec = chunkSections(text);
const s13 = sec['13'] || text;

const textForIo = s13.split(/Signature of Officer|\u0920\u093e\u0923\u0947 \u092a\u094d\u0930\u092d\u093e\u0930\u0940/i)[0];

let number = '';
if (/POBN/i.test(textForIo)) {
    const mPobn = /(POBN\d+)/i.exec(textForIo);
    if (mPobn) number = mPobn[1].toUpperCase();
} else {
    const mNo = /(?:No\.|क्र\.)[^\nA-Z0-9]*([A-Z0-9]{4,})/i.exec(textForIo);
    if (mNo) number = mNo[1].trim();
}
console.log("No:", number);

let name = '';
const lines = textForIo.split('\n');
for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/Directed|\u0924\u092a\u093e\u0938 \u0905\u0927\u093f\u0915\u093e-\u092f\u093e\u091a\u0947/i.test(l)) {
        if (i + 1 < lines.length && lines[i+1].trim()) {
            name = lines[i+1].trim();
        }
        break;
    }
}
console.log("Name:", name);
