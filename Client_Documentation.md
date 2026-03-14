# Client User Guide
## PDF to Excel Automation System

Welcome to the simple user guide for the PDF to Excel Automation System. This guide explains how the system works without relying on complex technical language.

---

### 1. What the System Does
This system takes your PDF files (like invoices, receipts, or reports) structured as tables and automatically pulls the data out. Instead of typing everything manually, you upload the PDFs, and the system instantly turns them into clean Excel spreadsheets.

### 2. How to Upload a PDF
You or your software team will use an interface to send files to the system. You can:
- **Upload a single PDF**: Just pick one file. When you do, the system will look at the name and suggest if it should update an existing Excel file with a similar name, or create a brand new one.
- **Upload multiple PDFs at once**: Select up to 10 files at a time.
- **Upload a ZIP file**: Have a folder full of 100 PDFs? Zip them up and upload the ZIP. The system will unpack it and process all of them automatically.

### 3. What Output Files are Generated?
For every PDF you upload, the system creates **one exact matching Excel file**.
*Example: If you upload March_Sales.pdf, you get back March_Sales_processed.xlsx.*

Inside this new Excel file, you will find 3 separate tabs (sheets) at the bottom:
- **Sheet 1 (Cleaned Data)**: Your actual data, neatly arranged in columns and rows. Empty rows are removed, and messy text is cleaned up.
- **Sheet 2 (Processing Summary)**: A quick report showing how many records were found, the timestamp of when it happened, and if any errors occurred.
- **Sheet 3 (Error Log)**: If a specific row had missing mandatory info or weirdly formatted dates, it gets detailed here so you know what to check manually.

### 4. What is the Master File?
In addition to the single files, the system maintains a "Database" file called the **Master File**.
Every time you process a new PDF, the system grabs the clean data from it and tacks it onto the end of the Master File. Over time, this Master File becomes your single source of truth containing *all* processed data.

### 5. How Duplicate Protection Works
To ensure the Master File remains accurate:
- The system checks every new row to see if it perfectly matches a row already inside the Master File.
- If it spots a duplicate, it instantly throws it away and only adds the brand new rows.
- You can safely upload the same PDF twice; the system is smart enough not to double-count the data.

### 6. What Happens if a File Has an Error?
There are two main types of errors:
*   **Row Errors**: If a single row is missing a required column (like a missing 'Amount'), it is skipped and noted in the Error Log sheet. The rest of the good rows still get processed.
*   **Structure Errors**: If you upload a PDF whose columns don't match the Master File at all (like uploading an Employee List into the Sales database), the system will refuse to append the data to the Master File to protect it from being corrupted. It will still generate the single file for you to inspect.

### 7. Data Safety Explanation
Your data is processed precisely. Numbers that look like text are safely converted to real measurable numbers, and invisible formatting characters are purged. If the system cannot figure out the structure of a PDF (for example, if a scanned image is used instead of a real table), it will log a warning indicating that the result relies on guesswork, allowing you to double-check it.

---

### Future Scope & Dashboard Integration

Currently, this system works as an invisible engine behind the scenes. However, it is built to support the following future features:

- **Excel Dashboard with Charts**: Visual graphs built right into the Master File.
- **Auto-generated PDF Summary Report**: Get a PDF email detailing what was extracted today.
- **Data Analytics Dashboard (Web-based)**: A full website where you can view nice charts and search the data easily.
- **User Login System**: Secure the tool with usernames and passwords.
- **Role-based Access**: Give some users "upload only" rights, and managers "view master file" rights.
- **Scheduled Auto-processing**: We can set the system to automatically grab PDFs from a network folder every night.
- **AI-based Anomaly Detection**: AI that highlights numbers that look suspiciously high or low before adding them to the Master.
- **API Integration Support**: Connect this directly to your accounting software.
- **Cloud Deployment**: Move this to AWS or Azure for infinite storage.
- **OCR for Scanned PDFs**: In the future, we can add optical character recognition to read data out of basic pictures or flattened scans.
- **Email Auto-Report Feature**: Receive an automatic email summarizing any errors that occurred during the day's processing.

*(Note: The above are powerful upgrades that can be activated in upcoming development phases based on your needs).*
