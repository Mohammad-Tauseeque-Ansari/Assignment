const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const { EXCEL_COLUMNS } = require('../constants/columns');

const RETRY_LIMIT = 2; // number of retries after first attempt

/**
 * NanoNets OCR extraction for a single page image.
 * Requirement: return array of person records per page.
 */
async function extractPageRecords({ imagePath, apiKey, modelId, sessionId, pageNumber }) {
  if (!apiKey) throw new Error('NANONETS_API_KEY not configured');

  let lastError = null;
  for (let attempt = 1; attempt <= RETRY_LIMIT + 1; attempt++) {
    try {
      const formData = new FormData();
      formData.append('file', fs.createReadStream(imagePath));

      const url = buildNanoNetsUrl(modelId);

      const response = await axios.post(url, formData, {
        auth: { username: apiKey, password: '' },
        headers: formData.getHeaders(),
        timeout: 60000,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024
      });

      const { pageFields, tableRows } = parseNanoNetsResponse(response.data);

      const records = tableRows.length
        ? tableRows.map((rowFields, idx) =>
            normalizeToRecord({
              sessionId,
              pageNumber,
              recordIndex: idx + 1,
              rowFields,
              pageFields
            })
          )
        : [
            normalizeToRecord({
              sessionId,
              pageNumber,
              recordIndex: 1,
              rowFields: {},
              pageFields
            })
          ];

      return { success: true, records, rawResponse: response.data };
    } catch (error) {
      lastError = error;
      if (attempt <= RETRY_LIMIT) {
        console.warn(`NanoNets attempt ${attempt} failed, retrying...`, error.message);
        continue;
      }
      return {
        success: false,
        error: error.message || 'NanoNets extraction failed',
        rawResponse: error.response?.data || null,
        records: []
      };
    }
  }
}

function buildNanoNetsUrl(modelId) {
  const trimmed = modelId && String(modelId).trim();
  return trimmed
    ? `https://app.nanonets.com/api/v2/OCR/Model/${trimmed}/LabelFile/`
    : 'https://app.nanonets.com/api/v2/OCR/FullText/';
}

/**
 * Parse NanoNets response:
 * - pageFields: prediction fields (key-values)
 * - tableRows: array of row objects built from table cells
 */
function parseNanoNetsResponse(response) {
  const empty = { pageFields: {}, tableRows: [] };
  if (!response || typeof response !== 'object') return empty;

  const resultsArray = response.result || response.results || [];

  const pageFields = {};
  const tableRows = [];

  for (const resultItem of resultsArray) {
    const prediction = resultItem?.prediction || resultItem?.predictions || [];

    // 1) Collect non-table prediction fields as pageFields
    for (const field of prediction) {
      if (!field || typeof field !== 'object') continue;
      if (Array.isArray(field.cells)) continue; // table
      const k = safeText(field.label);
      const v = safeText(extractValue(field));
      if (!k || !v) continue;
      // keep first non-empty; don't overwrite
      if (!pageFields[k]) pageFields[k] = v;
    }

    // 2) Collect table rows
    const tableFields = prediction.filter(f => Array.isArray(f?.cells));
    for (const tableField of tableFields) {
      const grid = buildGrid(tableField.cells);
      const headerMapping = inferHeaderMapping(grid);
      const dataRows = buildRowObjectsFromGrid(grid, headerMapping);
      dataRows.forEach(r => tableRows.push(r));
    }
  }

  return { pageFields, tableRows };
}

function buildGrid(cells) {
  /** @type {Record<number, Record<number, { text: string, label: string }>>} */
  const grid = {};
  if (!Array.isArray(cells)) return grid;

  for (const cell of cells) {
    if (!cell || typeof cell !== 'object') continue;
    const r = Number.isFinite(cell.row) ? cell.row : 0;
    const c = Number.isFinite(cell.col) ? cell.col : 0;
    if (!grid[r]) grid[r] = {};
    grid[r][c] = {
      text: safeText(extractValue(cell)),
      label: safeText(cell.label)
    };
  }
  return grid;
}

function inferHeaderMapping(grid) {
  // Try to detect a header row and map its columns to our stable EXCEL_COLUMNS.
  const rowIdxs = Object.keys(grid).map(n => parseInt(n, 10)).sort((a, b) => a - b);
  if (!rowIdxs.length) return { headerRowIndex: -1, colToColumn: {} };

  const candidateRowIdx = rowIdxs[0];
  const headerRow = grid[candidateRowIdx] || {};
  const colIdxs = Object.keys(headerRow).map(n => parseInt(n, 10)).sort((a, b) => a - b);
  if (!colIdxs.length) return { headerRowIndex: -1, colToColumn: {} };

  const colToColumn = {};
  let mappedCount = 0;

  for (const colIdx of colIdxs) {
    const headerText = safeText(headerRow[colIdx]?.text || headerRow[colIdx]?.label);
    if (!headerText) continue;
    const best = pickBestColumn(headerText);
    if (best.score >= 0.45 && !Object.values(colToColumn).includes(best.column)) {
      colToColumn[colIdx] = best.column;
      mappedCount++;
    }
  }

  // Heuristic: if we mapped at least 2 headers, treat it as real header.
  if (mappedCount >= 2) {
    return { headerRowIndex: candidateRowIdx, colToColumn };
  }
  return { headerRowIndex: -1, colToColumn: {} };
}

function buildRowObjectsFromGrid(grid, headerMapping) {
  const rowIdxs = Object.keys(grid).map(n => parseInt(n, 10)).sort((a, b) => a - b);
  if (!rowIdxs.length) return [];

  const startIdx = headerMapping.headerRowIndex >= 0 ? headerMapping.headerRowIndex + 1 : rowIdxs[0];
  const rows = [];

  for (const r of rowIdxs) {
    if (r < startIdx) continue;
    const row = grid[r] || {};
    const cols = Object.keys(row).map(n => parseInt(n, 10)).sort((a, b) => a - b);
    if (!cols.length) continue;

    const rowObj = {};
    for (const c of cols) {
      const cell = row[c];
      const text = safeText(cell?.text);
      if (!text) continue;

      const mappedCol = headerMapping.colToColumn[c];
      if (mappedCol) {
        rowObj[mappedCol] = text;
        continue;
      }

      // fallback: use cell label if present, else col_N
      const label = safeText(cell?.label);
      const k = label || `col_${c}`;
      if (!rowObj[k]) rowObj[k] = text;
    }

    if (Object.keys(rowObj).length) rows.push(rowObj);
  }

  return rows;
}

/**
 * Normalize OCR fields (page + row) into required DB/Excel shape.
 * - No field missing: empty string
 * - Marathi vs English detection by script
 */
function normalizeToRecord({ sessionId, pageNumber, recordIndex, rowFields, pageFields }) {
  const mergedRaw = mergeRawFields(pageFields, rowFields);

  const record = {
    sessionId,
    pageNumber,
    recordIndex,
    rawFields: mergedRaw
  };

  // Initialize all Excel columns
  for (const col of EXCEL_COLUMNS) record[col] = '';

  // Map columns (skip name fields - handled by fillNames)
  const nameFields = new Set(['full_name_m', 'full_name_e', 'first_name_m', 'first_name_e', 
                               'middle_name_m', 'middle_name_e', 'last_name_m', 'last_name_e']);
  
  for (const col of EXCEL_COLUMNS) {
    if (!nameFields.has(col)) {
      record[col] = findValueForColumn(mergedRaw, col);
    }
  }

  // Value-based fills for key columns when still empty
  if (!record.age) record.age = guessAge(mergedRaw);
  if (!record.mobile_no) record.mobile_no = guessMobile(mergedRaw);
  if (!record.sex_e) record.sex_e = guessSexEnglish(mergedRaw);
  if (!record.sex_m) record.sex_m = guessSexMarathi(mergedRaw);

  // Names: derive Marathi/English full name from best candidates
  fillNames(record, mergedRaw);

  // Prefer row-level card_no (unique per person) over page-level
  const rowCardNo = rowFields?.card_no || rowFields?.ID || rowFields?.id;
  const pageCardNo = pageFields?.card_no || pageFields?.ID || pageFields?.id;
  
  if (rowCardNo) {
    record.card_no = safeText(rowCardNo);
  } else if (pageCardNo && !record.card_no) {
    console.warn(`⚠️  Using page-level card_no for page ${pageNumber}, record ${recordIndex}. This may cause duplicates.`);
    record.card_no = safeText(pageCardNo);
  } else if (!record.card_no && record.ID) {
    record.card_no = record.ID;
  }

  // Ensure sr_no is a single value (no range expansion)
  record.sr_no = sanitizeSerialNumber(record.sr_no);

  return record;
}

function mergeRawFields(pageFields, rowFields) {
  const out = {};
  const add = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      const key = safeText(k);
      const val = safeText(v);
      if (!key) continue;
      if (out[key]) continue; // keep first
      out[key] = val;
    }
  };
  add(pageFields);
  add(rowFields);
  return out;
}

function findValueForColumn(raw, columnName) {
  const entries = Object.entries(raw || {});
  if (!entries.length) return '';

  const target = normalizeKey(columnName);
  const targetTokens = tokenize(target);

  let best = { score: 0, value: '' };

  for (const [k, v] of entries) {
    const value = safeText(v);
    if (!value) continue;

    const nk = normalizeKey(k);
    if (!nk) continue;

    // exact-ish match
    if (nk === target) return value;

    // token similarity
    const score = tokenSimilarity(tokenize(nk), targetTokens);
    if (score > best.score) best = { score, value };
  }

  // Loose threshold: we prefer empty string over wrong mapping
  return best.score >= 0.5 ? best.value : '';
}

function pickBestColumn(headerText) {
  const h = normalizeKey(headerText);
  const ht = tokenize(h);
  let best = { column: '', score: 0 };
  for (const col of EXCEL_COLUMNS) {
    const ct = tokenize(normalizeKey(col));
    const score = tokenSimilarity(ht, ct);
    if (score > best.score) best = { column: col, score };
  }
  return best;
}

function tokenSimilarity(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return 0;
  const a = new Set(aTokens);
  const b = new Set(bTokens);
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

function tokenize(s) {
  return safeText(s)
    .split(/_+/g)
    .map(t => t.trim())
    .filter(Boolean);
}

function normalizeKey(label) {
  return safeText(label)
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_\u0900-\u097F]/g, ''); // keep devanagari too
}

function safeText(v) {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : String(v);
  return s.trim();
}

function extractValue(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  return obj.text ?? obj.ocr_text ?? obj.value ?? obj.content ?? '';
}

function hasDevanagari(text) {
  return /[\u0900-\u097F]/.test(String(text || ''));
}

function guessAge(raw) {
  for (const v of Object.values(raw || {})) {
    const s = safeText(v);
    const m = s.match(/\b(\d{1,3})\b/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 1 && n <= 120) return String(n);
    }
  }
  return '';
}

function guessMobile(raw) {
  for (const v of Object.values(raw || {})) {
    const s = safeText(v).replace(/\D/g, '');
    if (s.length === 10) return s;
  }
  return '';
}

function guessSexEnglish(raw) {
  for (const v of Object.values(raw || {})) {
    const s = safeText(v).toLowerCase();
    if (!s) continue;
    if (/\bmale\b/.test(s) || s === 'm') return 'Male';
    if (/\bfemale\b/.test(s) || s === 'f') return 'Female';
  }
  return '';
}

function guessSexMarathi(raw) {
  for (const v of Object.values(raw || {})) {
    const s = safeText(v);
    if (!s) continue;
    if (s.includes('पुरुष')) return 'पुरुष';
    if (s.includes('महिला') || s.includes('स्त्री')) return 'महिला';
  }
  return '';
}

/**
 * Sanitize serial number: ensure it's a single value, not a range.
 * If it's a range like "1-5", keep only the first number.
 * If it's empty or invalid, return empty string.
 */
function sanitizeSerialNumber(srNo) {
  const s = safeText(srNo);
  if (!s) return '';
  
  // Extract first number, handling ranges like "1-5" or "1 to 5"
  const match = s.match(/^(\d+)/);
  return match ? match[1] : s;
}

function fillNames(record, raw) {
  const nameCandidates = [];
  for (const [k, v] of Object.entries(raw || {})) {
    const key = normalizeKey(k);
    if (!key) continue;
    if (key.includes('name') || /[\u0900-\u097F]/.test(k)) {
      const val = safeText(v);
      if (val) nameCandidates.push(val);
    }
  }

  // Prefer explicit full_name fields if already mapped
  if (!record.full_name_m || !record.full_name_e) {
    for (const n of nameCandidates) {
      if (hasDevanagari(n) && !record.full_name_m) record.full_name_m = n;
      if (!hasDevanagari(n) && !record.full_name_e) record.full_name_e = n;
      if (record.full_name_m && record.full_name_e) break;
    }
  }

  // Split full names into parts if parts missing
  if (record.full_name_m && (!record.first_name_m || !record.last_name_m)) {
    const parts = record.full_name_m.split(/\s+/).filter(Boolean);
    if (!record.first_name_m) record.first_name_m = parts[0] || '';
    if (!record.last_name_m) record.last_name_m = parts.length >= 2 ? parts[parts.length - 1] : '';
    if (!record.middle_name_m && parts.length > 2) record.middle_name_m = parts.slice(1, -1).join(' ');
  }
  if (record.full_name_e && (!record.first_name_e || !record.last_name_e)) {
    const parts = record.full_name_e.split(/\s+/).filter(Boolean);
    if (!record.first_name_e) record.first_name_e = parts[0] || '';
    if (!record.last_name_e) record.last_name_e = parts.length >= 2 ? parts[parts.length - 1] : '';
    if (!record.middle_name_e && parts.length > 2) record.middle_name_e = parts.slice(1, -1).join(' ');
  }

  // Compose full names if missing but parts present
  if (!record.full_name_m) {
    const composed = [record.first_name_m, record.middle_name_m, record.last_name_m].map(safeText).filter(Boolean).join(' ');
    record.full_name_m = composed;
  }
  if (!record.full_name_e) {
    const composed = [record.first_name_e, record.middle_name_e, record.last_name_e].map(safeText).filter(Boolean).join(' ');
    record.full_name_e = composed;
  }
}

module.exports = {
  extractPageRecords
};
