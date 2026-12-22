# PDF to Excel for Maharashtra FIRs

Turn scanned First Information Reports (FIRs) into Excel registers with Marathi column headings. Upload one PDF per FIR, or batch several PDFs in a ZIP. The app reads Marathi and English text, extracts fields from numbered FIR sections and links each row to its source PDF.

Use the browser interface for manual uploads or the [HTTP API](#http-api) for batch jobs. The parser expects the Maharashtra FIR form layout. Invoices, arbitrary tables and multiple FIRs combined into one PDF fall outside its scope.

> [!IMPORTANT]
> Run the app in a trusted environment. The API has no sign-in, and the server keeps PDF copies alongside the workbooks. Use redacted samples for testing. Keep real records, logs and generated files out of Git.

[Quick start](#quick-start) · [Workbook layouts](#workbook-layouts) · [HTTP API](#http-api) · [Configuration](#configuration) · [Troubleshooting](#checks-and-troubleshooting)

## Quick start

Use **Windows or macOS** with Git, Node.js (22.13+ recommended), npm and Python (3.12 recommended) with pip. The bundled [pdf-poppler](https://www.npmjs.com/package/pdf-poppler) package exits on Linux. Allow network access on the first OCR run so [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/performance.md) can cache the `mar` and `eng` language data.

### 1. Install the dependencies

```sh
git clone https://github.com/vishaldkale01/pdf-to-excel.git
cd pdf-to-excel
npm ci
```

Choose the commands for your shell. Keep the virtual environment active when starting the server. Node calls `python` to write master workbooks, and the Python script imports all four packages even when it only writes Excel files.

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install openpyxl pdfplumber pytesseract pdf2image
Copy-Item .env.example .env
```

**macOS**

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install openpyxl pdfplumber pytesseract pdf2image
cp .env.example .env
```

### 2. Provide the local logger

A fresh clone is missing `logs/logger.js` because [`.gitignore`](.gitignore) excludes the whole `logs/` directory. The server requires this module at startup. If you already have a logger, keep it. Otherwise, create the `logs` directory and save the following as `logs/logger.js` for local use.

```js
module.exports = {
  info: console.info,
  warn: console.warn,
  error: console.error,
  logProcessing: console.info,
  logMasterMerge: console.info
}
```

This minimal logger writes to the terminal. Its output can include filenames and record identifiers.

### 3. Process your first FIR

```sh
npm start
```

1. Open [localhost:3000](http://localhost:3000) and drop a redacted FIR PDF onto the page.
2. Choose **Single File (Sheets by District)** and click **Process All Files**.
3. Under **Recent Extractions**, download `FIR_Master_Consolidated.xlsx`. Open the district tab and compare the row with the source PDF.

For a batch, upload up to **10 files per request**, each up to **50 MiB**. Each ZIP counts as one upload. Put PDFs at the archive root because nested directories can cause extraction to fail. Use distinct filenames so the original PDF links stay accurate.

## Workbook layouts

| Browser option | API `masterMode` | Files written to `OUTPUT_DIR` |
| --- | --- | --- |
| Single File (Sheets by District) | `sheet` (default) | `FIR_Master_Consolidated.xlsx` with a tab for each district |
| Single File (One Sheet) | `single` | The same consolidated workbook with an `ALL FIR` tab |
| Separate Files (One per District) | `file` | `<district>_Master.xlsx` and a separate `<name>_processed.xlsx` for each PDF |

**Start with `sheet` mode.** Switching between `sheet` and `single` writes to different tabs in the same file. Existing rows stay on their original tabs. Use a separate output directory to try a different layout.

The standard register has 17 columns. District determines where a row goes. It has no separate column.

| Columns | Contents |
| --- | --- |
| A–D | Serial number, date and time, police station, FIR number |
| E–G | Complainant, mobile number, accused names |
| H–M | Direction from the station, location, cattle details, shelter, vehicle, property value in rupees |
| N–Q | Investigating officer, officer in charge, legal sections, source PDF link |

Keep the workbook and source PDFs together so the relative links in **PDF संदर्भ** work. Downloading an XLSX alone leaves the PDFs on the server. Reusing a filename can replace the individual workbook while retaining the earlier PDF copy.

### What to check before using the data

- **OCR accuracy.** Compare names, sections, dates, vehicle numbers and amounts with the PDF. The parser can supply fallback values for missing fields, including a cattle description. Mobile number, station distance, shelter and officer-in-charge columns can be blank.
- **Validation and duplicates.** The app checks the FIR number, station and date format. A row with warnings can still reach the master. Each destination sheet skips an existing FIR number + police station + full date/time match. Re-uploading a corrected PDF with the same key leaves the old row in place.
- **One-sheet layout.** A new `single` workbook has 14 headers for 17 values. If the consolidated file already exists, the new `ALL FIR` tab can lack headers. Check the column positions above.
- **District totals.** In `file` mode, the district master's `Summary` is created with the first record and stays unchanged on append. Its value formula uses column J. Calculate totals from column M of `ALL FIR` after checking the amounts.

## HTTP API

The server listens on `http://localhost:3000` by default. The examples use curl from the repository root. In Windows PowerShell, use `curl.exe`.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/upload` | Process multipart uploads and return a per-PDF summary |
| GET | `/api/results` | List master workbooks and up to 15 recent individual workbooks |
| GET | `/api/download/:filename` | Fetch an output file by its URL-encoded filename |
| GET | `/api/files/suggest?filename=demo.pdf` | Find workbook paths using the first five characters of the filename stem, or fewer for short names |

### Upload and download

Replace `demo.pdf` with your own redacted sample. Repeat the `files` field to send multiple PDFs or ZIPs. Omit `masterMode` to use `sheet`.

```sh
curl -F "files=@demo.pdf" -F "masterMode=sheet" http://localhost:3000/api/upload
curl http://localhost:3000/api/results
curl -o register.xlsx http://localhost:3000/api/download/FIR_Master_Consolidated.xlsx
```

A single PDF in `sheet` mode returns a response like this.

```json
{
  "message": "Processing complete",
  "summary": {
    "totalFiles": 1,
    "successfulConversions": 1,
    "failedConversions": 0,
    "masterMergeSuccess": 1,
    "masterMergeFailures": 0,
    "details": [
      {
        "file": "demo.pdf",
        "status": "Converted",
        "recordsCleaned": 1,
        "validationErrorsCount": 0,
        "generatedExcelFile": "Merged into Master File",
        "masterMergeStatus": "Success"
      }
    ]
  }
}
```

An HTTP 200 or a success message in the browser means the batch finished. Inspect each entry in `summary.details` for `status`, `validationErrorsCount` and `masterMergeStatus`. A conversion can succeed while the merge fails. A successful merge can add zero rows if the record already exists.

Use `/api/results` to get filenames for downloads. The suggestion endpoint returns server paths and can include master files. The upload controller accepts `targetExcelFile` for a single queued PDF, but the current ExcelJS writer always uses the source filename.

## Configuration

The [example configuration](.env.example) lists the available settings. Edit `.env` and restart the server from the repository root.

| Variable | Example default | Effect |
| --- | --- | --- |
| `PORT` | `3000` | Browser and API port |
| `UPLOAD_DIR` | `./uploads` | Temporary uploads and extracted PDFs |
| `OUTPUT_DIR` | `./output` | Persistent workbooks and PDF copies. Use a private directory outside the repository for real records. |
| `CORES_TO_FREE` | `1` | OCR batch size is the logical CPU count minus this value, with a minimum of one. Increase it to reduce memory use. |
| `PARSER_ENGINE` | `node` | The service currently selects Node.js unconditionally. Changing this setting has no effect. |
| `LOG_DIR` | `./logs` | The console logger above ignores this setting. The module path stays `logs/logger.js`. |

## How the code fits together

1. [Express](index.js) serves the [browser UI](public/) and mounts the [API routes](routes/api.js). [Multer](utils/uploadConfig.js) saves the uploads.
2. The [upload controller](controllers/uploadController.js) expands ZIPs, processes PDFs in parallel batches and writes the results sequentially within each request.
3. The [parser service](services/pdfParserService.js) calls the [Node parser](utils/node_pdf_parser.js). Poppler renders the pages as JPEGs, Tesseract.js reads the text and section-specific rules produce one record per PDF.
4. [Normalization](services/normalizationService.js) cleans field values. [Validation](services/validationService.js) checks required fields, dates and duplicates.
5. [ExcelJS](utils/excelGenerator.js) writes individual workbooks in `file` mode. The [master service](services/masterFileService.js) runs [Python and openpyxl](utils/pdf_parser.py) for all three master layouts. The Python script also contains a standalone OCR path with machine-specific Windows paths.

## Checks and troubleshooting

Run these checks with the virtual environment active. The parser check reads `ref/33.pdf` and prints extracted fields, so keep the terminal output private.

```sh
python -c "import openpyxl, pdfplumber, pytesseract, pdf2image"
node tests/testNodeParser.js
```

For a merge check, point `OUTPUT_DIR` at an empty test directory, restart the server and upload the same redacted PDF twice in `sheet` mode. Verify that the district tab contains one data row for the matching key. The [test scripts](tests/) run individually. Some write workbooks into `output/`. `npm test` is a placeholder and exits with an error.

| Symptom | What to check |
| --- | --- |
| `Cannot find module './logs/logger'` or `../logs/logger` | Follow [the logger setup](#2-provide-the-local-logger) and check the filename. |
| `linux is NOT supported.` | Run the current app on Windows or macOS. The Node dependency checks the OS before conversion. |
| OCR stalls on the first file | Check access to the language downloads and write permissions in the working directory. |
| Conversion succeeds but the register is missing | Read `masterMergeStatus`, check the Python imports in the server shell, close the workbook in Excel and confirm the output directory is writable. |
| A ZIP is rejected | Try a flat ZIP with PDF entries at the root, or upload one PDF directly to isolate the issue. |
