# PDF → OCR → Database → Excel

Production‑ready multi‑record extraction system using Angular frontend, Express backend, MongoDB storage, NanoNets OCR, and Excel export.

Each PDF page can contain multiple voter records. Every detected row is normalized, stored in MongoDB, and exported into a structured Excel file.

---

## Tech Stack

**Frontend**

* Angular 16
* RxJS
* Minimal CSS (no UI frameworks)

**Backend**

* Node.js + Express
* pdf-poppler (PDF → Image)
* Axios + FormData
* NanoNets OCR API

**Database & Export**

* MongoDB + Mongoose
* ExcelJS

---

## System Flow (High Level)

```
Angular UI
   |
POST /upload (PDF)
   |
Node.js Backend
   |
PDF → Images (Poppler)
   |
OCR (NanoNets)
   |
Normalize + Deduplicate
   |
MongoDB
   |
Generate Excel
   |
GET /download/:recordId
```

---

## Key Behaviors

* Sequential OCR processing (page by page)
* OCR retry on timeout (2 retries)
* Per‑page failure handling (continues remaining pages)
* Supports both label fields and table‑based OCR models
* Fixed Excel schema + flattened raw fields
* One row per person

---

## System Requirements

* Node.js 16 or higher
* MongoDB running locally or remotely
* NanoNets API key and Model ID
* Poppler installed (`pdftoppm` available in PATH)
* Internet connection (for OCR API)
* Recommended: 4GB+ RAM

---

## Installation (Step by Step)

### 1. Clone repository

```bash
git clone <repository-url>
cd project-folder
```

---

### 2. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
npm start
```

Backend will run at:

```
http://localhost:5000
```

---

### 3. Frontend Setup

```bash
cd frontendd
npm install
ng serve
```

Frontend will run at:

```
http://localhost:4200
```

---

## Poppler Installation (Required)

### Windows

1. Download from:
   [https://github.com/oschwartz10612/poppler-windows/releases](https://github.com/oschwartz10612/poppler-windows/releases)
2. Extract to:
   `C:\poppler`
3. Add to system PATH:
   `C:\poppler\Library\bin`
4. Restart terminal
5. Verify:

```bash
pdftoppm -h
```

---

### Linux (Ubuntu / Debian)

```bash
sudo apt update
sudo apt install poppler-utils
```

---

### macOS

```bash
brew install poppler
```

---

## Environment Variables (.env)

Create `.env` file inside `backend/` folder:

```env
MONGODB_URI=mongodb://localhost:27017/pdf-extraction
NANONETS_API_KEY=your_api_key_here
NANONETS_MODEL_ID=your_model_id_here
PORT=5000
```

---

## Folder Structure

```
backend/
  src/
    config/
      database.js
    constants/
      column.js
    models/
      ExtractedData.js
    services/
      excel.service.js
      ocr.service.js
      pdf.service.js
    index.js

frontendd/
  src/app/
    app.component.css
    app.component.html
    app.component.ts
```

---

## Backend Processing Flow

1. PDF uploaded → saved in `uploads/`
2. Convert PDF to images using Poppler → images saved in images/<sessionId>/
3. For each page:

   * Send image to NanoNets OCR
   * Parse prediction JSON
   * Extract table rows + label fields
   * Normalize to fixed schema
   * Deduplicate by voter/card number
   * Save to MongoDB
4. Generate Excel file using ExcelJS
5. Save file in `outputs/`
6. Respond with sessionId / recordId

---

## Database Models

### Session

* sessionId
* originalFileName
* pageCount
* status
* excelFileName
* error

### Record

* sessionId
* pageNumber
* recordIndex
* voterId / cardNumber
* name
* age
* gender
* houseNumber
* rawFields
* createdAt

Database name:
  pdf-extraction

Collection name:
  extracteddatas
---

## API Endpoints

### Upload PDF

```
POST /upload
Content-Type: multipart/form-data
Field: file
```

Response example:

```json
{
  "recordId": "uuid",
  "pagesProcessed": 5,
  "recordsCount": 120,
  "excelFile": "extracted_uuid.xlsx"
}
```

---

### Download Excel

```
GET /download/:recordId
```

---

### Health Check

```
GET /health
```

---

## Excel Output Format

* One row per person
* Fixed columns:

```
sessionId
pageNumber
recordIndex
voterId
name
age
gender
houseNumber
```

* Additional columns auto-generated from flattened `rawFields`
* Stable column ordering

---

## Performance Notes

* Processing time increases linearly with number of pages
* OCR API response time is the main bottleneck
* Large PDFs (10+ pages) may take several minutes

---

## Known Limitations

* Requires Poppler installed locally
* OCR accuracy depends on NanoNets model training
* Sequential OCR (no parallel processing)
* Internet required for OCR

---

## Troubleshooting

### Poppler not found

```bash
pdftoppm -h
```

If not working, check PATH.

---

### OCR errors

* Verify API key
* Verify model ID
* Check internet connection

---

### Database connection error

* Ensure MongoDB service is running
* Verify `MONGODB_URI`

---

### Excel file missing

* Check `outputs/` folder
* Check backend logs

---

## Manager Level Summary

Users upload a PDF file from the Angular UI. The backend converts it into images, extracts structured data using OCR, stores the records in MongoDB, generates an Excel report, and provides it for download through a REST API.

---

## License

Internal project – for evaluation and testing purposes.
