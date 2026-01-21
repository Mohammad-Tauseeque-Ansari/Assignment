## PDF → OCR → Database → Excel

Production-ready multi-record extraction: Angular frontend, Express backend, MongoDB storage, NanoNets OCR, and Excel export. Each PDF page can contain many voter cards; every detected row is persisted and exported.

### Tech Stack
- Angular 16, RxJS, minimal CSS (no UI frameworks)
- Node.js + Express, pdf-poppler, Axios + FormData, NanoNets OCR
- MongoDB + Mongoose
- ExcelJS for spreadsheet generation

### Key Behaviors
- Sequential OCR per page (no parallel fan-out)
- Timeout retries (2) for NanoNets
- Graceful per-page failure; continue remaining pages
- Table parsing → row objects; supports label + table models
- Dynamic Excel headers; one row per person; nested fields flattened

## Setup
1) Prerequisites  
- Node 16+, MongoDB, NanoNets API key + model ID  
- Poppler installed and on PATH (`pdftoppm` should work)

2) Backend
```
cd backend
npm install
cp .env.example .env   # then fill values
npm start              # http://localhost:5000
```

3) Frontend
```
cd frontendd
npm install
ng serve             # http://localhost:4200
```

### Environment (.env in backend)
| Variable | Description |
| --- | --- |
| `MONGODB_URI` | Mongo connection string |
| `NANONETS_API_KEY` | NanoNets API key |
| `NANONETS_MODEL_ID` | NanoNets model ID (required) |
| `PORT` | Optional, default 5000 |

## Folder Structure
```
backend/
  src/
    config/database.js
    index.js
    models/
      Record.js
      Session.js
    services/
      pdf.service.js
      ocr.service.js
      excel.service.js
frontendd/
  src/app/
    app.component.{ts,html,css}
```

## Backend Flow
1. Upload PDF → saved to `uploads/`
2. Convert to page images (`pdf-poppler`)
3. For each page (sequential):
   - Send image to NanoNets with retry on timeout (2 retries)
   - Parse full `prediction` array; table cells → row objects
   - Build records with voterId/cardNumber, name, age, gender, houseNumber + `rawFields`
   - Persist each record (sessionId, pageNumber, recordIndex) in MongoDB
4. Generate Excel: stable columns = metadata + dynamic headers from flattened `rawFields`
5. Respond with sessionId + Excel filename

Models  
- `Session`: sessionId, originalFileName, pageCount, status, excelFileName, error  
- `Record`: sessionId, pageNumber, recordIndex, voterId, name, age, gender, houseNumber, rawFields, createdAt

## API
- `POST /upload` (multipart `file`): processes PDF, returns `{recordId, sessionId, pagesProcessed, recordsCount, extractionResults[], excelFile}`
- `GET /download/:recordId`: download generated Excel
- `GET /download`: latest Excel (fallback)
- `GET /health`: service + Mongo status

## Frontend UX
- Centered card with drag & drop upload
- File name preview; prevents multiple uploads while processing
- Progress steps: Uploading → Converting → Extracting → Generating Excel
- Loader + disable buttons during processing; download disabled until ready
- Success and error alerts; reset button

## Excel Output
- One row per person/record
- Columns: `sessionId, pageNumber, recordIndex, voterId, name, age, gender, houseNumber` + dynamic columns from flattened `rawFields` (stable alphabetical order)

## Limitations
- Requires Poppler binary on PATH
- OCR quality depends on NanoNets model and input clarity
- If zero records are extracted, request fails with clear error

## Troubleshooting
- Poppler missing: ensure `pdftoppm -h` works
- OCR errors: confirm `NANONETS_API_KEY` and `NANONETS_MODEL_ID`
- DB errors: verify `MONGODB_URI` and Mongo service
- Excel missing: check backend logs and `outputs/` folder
