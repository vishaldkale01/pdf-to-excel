# PDF to Excel Automation System

A robust, production-ready Node.js/Express API designed to automate the conversion of tabular data from PDF files into structured Excel documents. It handles single PDFs, multiple PDFs, and ZIP archives containing PDFs.

## Features

- **PDF to Excel Conversion**: Extracts table-like data from PDFs into cleanly formatted Excel sheets.
- **Master File System**: Appends valid, cleaned data from multiple uploads into a central \Master_Data.xlsx\ file.
- **Smart Update/Suggestion Logic**: Suggests existing Excel files for updating when uploading a single PDF, preventing unnecessary duplication.
- **Robust Validation**: Cleans empty rows, trims whitespace, converts numeric strings, and checks for exact structural matches before merging to the Master file.
- **Duplicate Prevention**: Detects and removes exact row duplicates internally before appending to the master file.
- **Structured Logging**: Maintains detailed logs for processing events (\processing.log\), errors (\error.log\), and master file updates (\master_merge.log\).

## Prerequisites

- Node.js (v18+ recommended)
- npm (Node Package Manager)
- Python 3.8+ (with `pandas` and `openpyxl`)

## Installation & Setup

1. **Install Dependencies**
   Navigate to the project directory and run:
   \\\ash
   npm install
   \\\

2. **Environment Configuration**
   Copy the example environment file:
   \\\ash
   cp .env.example .env
   \\\
   Edit \.env\ to configure your \PORT\, \UPLOAD_DIR\, \OUTPUT_DIR\, and \LOG_DIR\ if you wish to deviate from the defaults.

3. **Start the Server**
   \\\ash
   # Development
   npm run dev (if setup with nodemon)
   
   # Production
   npm start
   \\\
   By default, the server runs on \http://localhost:3000\.

## API Endpoints

### 1. Suggest Existing Files
**GET \/api/files/suggest?filename=yourfile.pdf\**

When a user selects a single PDF to upload, hit this endpoint passing the original filename to check if similar Excel files already exist in the output directory.

**Response (Success):**
\\\json
{
  "uploadedFilename": "invoice_march.pdf",
  "suggestions": [
     "output\\\\invoice_march_processed.xlsx",
     "output\\\\invoice_feb_processed.xlsx"
  ]
}
\\\

### 2. Upload and Process Files
**POST \/api/upload\**
**Content-Type**: \multipart/form-data\

- **Body Parameters:**
  - \iles\: Array of files (PDFs or ZIPs). Limit: 10 files per request.
  - \	argetExcelFile\ (Optional): Absolute or relative path to an existing Excel file (e.g., returned from the \/suggest\ endpoint). Only applicable if uploading exactly *one* PDF.

**Sample Curl Request:**
\\\ash
curl -X POST -F "files=@/path/to/invoice.pdf" http://localhost:3000/api/upload
\\\

**Response (Success):**
\\\json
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
        "file": "invoice.pdf",
        "status": "Converted",
        "recordsCleaned": 45,
        "validationErrorsCount": 0,
        "generatedExcelFile": "output\\\\invoice_processed.xlsx",
        "masterMergeStatus": "Success"
      }
    ]
  }
}
\\\

## System Architecture

- **Controllers (\/controllers\)**: Handle incoming HTTP requests and format responses.
- **Services (\/services\)**: Contain core business logic.
  - \pdfParserService.js\: Extracts text and uses heuristics to find tables.
  - \alidationService.js\: Cleans strings, removes empties, parses numbers.
  - \excelGeneratorService.js\: Creates the single file output.
  - \masterFileService.js\: Handles appending to the central database Excel file safely.
- **Utils (\/utils\)**: Helper configurations (like Multer upload config).
- **Logs (\/logs\)**: Winston logger configuration.

## Master File Logic Explanation

The Master File (\Master_Data.xlsx\) acts as a central database. 
1. **Structural Integrity**: Before appending data, the system checks if the column headers of the incoming PDF *exactly* match the existing headers in the Master File. If they don't, the merge is rejected to prevent data corruption.
2. **De-duplication**: When appending, it compares incoming rows against existing rows in the \Consolidated_Data\ sheet. If a row entirely matches an existing row, it is skipped.
3. **Audit Trails**: All uploads are logged in the \Upload_Log\ sheet, and any structural errors are documented in the \Error_Log\ sheet.

## Future Scope & Dashboard Integration

While fully functional as a headless API, this system is designed to act as the backbone for future enhancements:

- **Data Analytics Dashboard (Web-based)**: Connect a React/Vue frontend to visualize the extracted data.
- **Excel Dashboard with Charts**: Extend the \masterFileService\ to automatically generate pivot tables and charts within the Master File.
- **Auto-generated PDF Summary Report**: Generate a polished PDF report summarizing the daily or weekly extraction metrics.
- **User Login System & Role-Based Access**: Secure the upload endpoints and generated files behind user authentication.
- **Scheduled Auto-processing**: Implement cron jobs to automatically sweep a specific network folder and process new PDFs without manual upload.
- **AI-Based Anomaly Detection**: Integrate AI to flag unusual financial amounts or inconsistent data patterns in the extracted text before merging it to the Master File.
- **OCR for Scanned PDFs**: Replace the basic text-extraction library with an OCR solution (like Tesseract.js or a cloud API) to handle flattened images or scanned documents.
- **Email Auto-Report Feature**: Automatically send an email summary of the \master_merge.log\ to stakeholders on a schedule.
- **Cloud Deployment**: Containerize with Docker for easy deployment to AWS/Azure/GCP, utilizing cloud storage (S3) instead of the local filesystem for \uploads\ and \output\.
