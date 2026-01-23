const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const { EXCEL_COLUMNS } = require('../constants/columns');

const RETRY_LIMIT = 2;

async function extractPageRecords({ imagePath, apiKey, modelId, sessionId, pageNumber }) {
  if (!apiKey) throw new Error('NANONETS_API_KEY not configured');

  for (let attempt = 1; attempt <= RETRY_LIMIT + 1; attempt++) {
    try {
      const formData = new FormData();
      formData.append('file', fs.createReadStream(imagePath));

      const url = buildNanoNetsUrl(modelId);

      const response = await axios.post(url, formData, {
        auth: { username: apiKey, password: '' },
        headers: formData.getHeaders(),
        timeout: 60000
      });

      const { rows, pageFields } = parseNanoNetsData(response.data);

      const records = rows.length
        ? rows.map((row, idx) =>
            normalizeRecord({ ...pageFields, ...row }, sessionId, pageNumber, idx + 1)
          )
        : [normalizeRecord(pageFields, sessionId, pageNumber, 1)];

      return { success: true, records };

    } catch (error) {
      if (attempt <= RETRY_LIMIT) continue;

      return {
        success: false,
        error: error.message || 'NanoNets extraction failed',
        records: []
      };
    }
  }
}

function buildNanoNetsUrl(modelId) {
  return modelId
    ? `https://app.nanonets.com/api/v2/OCR/Model/${modelId}/LabelFile/`
    : 'https://app.nanonets.com/api/v2/OCR/FullText/';
}

/* ================================
   Parse NanoNets Response
================================ */

function parseNanoNetsData(response) {
  const results = response?.result || response?.results || [];
  const rows = [];
  const pageFields = {};

  for (const item of results) {
    const predictions = item.prediction || [];

    // Page-level fields
    for (const field of predictions) {
      if (!Array.isArray(field.cells)) {
        const key = normalizeKey(field.label);
        const value = extractValue(field);
        if (key && value && !pageFields[key]) {
          pageFields[key] = value;
        }
      }
    }

    // Table rows
    const tables = predictions.filter(p => Array.isArray(p.cells));
    for (const table of tables) {
      const tableRows = buildRowsFromCells(table.cells);
      rows.push(...tableRows);
    }
  }

  return { rows, pageFields };
}

function buildRowsFromCells(cells) {
  const grid = {};

  for (const cell of cells) {
    if (!grid[cell.row]) grid[cell.row] = {};
    grid[cell.row][cell.col] = extractValue(cell);
  }

  const rowIndexes = Object.keys(grid).map(Number).sort((a, b) => a - b);
  if (rowIndexes.length <= 1) return [];

  const headerRow = grid[rowIndexes[0]];
  const headers = Object.values(headerRow).map(h => normalizeKey(h));

  const rows = [];

  for (let i = 1; i < rowIndexes.length; i++) {
    const rowData = grid[rowIndexes[i]];
    const rowObj = {};

    Object.keys(rowData).forEach((colIdx, index) => {
      const key = headers[index] || `col_${index}`;
      rowObj[key] = rowData[colIdx];
    });

    rows.push(rowObj);
  }

  return rows;
}

/* ================================
   Record Normalization
================================ */

function normalizeRecord(rawFields, sessionId, pageNumber, recordIndex) {
  const record = {
    sessionId,
    pageNumber,
    recordIndex
  };

  for (const col of EXCEL_COLUMNS) {
    record[col] = findBestValue(rawFields, col);
  }

  if (!record.card_no) {
    record.card_no = rawFields.card_no || rawFields.id || '';
  }

  if (record.sr_no) {
    record.sr_no = sanitizeSerialNumber(record.sr_no);
  }

  return record;
}

/* ================================
   Smart Column Mapping
================================ */

function findBestValue(rawFields, columnName) {
  const target = normalizeKey(columnName);

  for (const [key, value] of Object.entries(rawFields || {})) {
    const normalizedKey = normalizeKey(key);

    if (normalizedKey === target) return value;

    if (normalizedKey.includes(target) || target.includes(normalizedKey)) {
      return value;
    }
  }

  return '';
}

/* ================================
   Utilities
================================ */

function extractValue(obj) {
  return obj?.text || obj?.ocr_text || obj?.value || '';
}

function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function sanitizeSerialNumber(srNo) {
  const m = String(srNo).match(/^(\d+)/);
  return m ? m[1] : '';
}

module.exports = {
  extractPageRecords
};
