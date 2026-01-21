const ExcelJS = require('exceljs');
const fs = require('fs-extra');
const path = require('path');
const { EXCEL_COLUMNS } = require('../constants/columns');

async function generateExcel(records, outputPath) {
  if (!records || records.length === 0) {
    throw new Error('No records found to generate Excel');
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Extracted Data');

  // Requirement: headers exactly as column list; stable order; one row per person.
  worksheet.columns = EXCEL_COLUMNS.map(header => ({
    header,
    key: header,
    width: Math.max(header.length + 2, 12)
  }));

  records.forEach(record => {
    const cleanRecord = normalizeRecord(record);
    const row = {};
    EXCEL_COLUMNS.forEach(col => {
      row[col] = cleanRecord?.[col] ?? '';
    });
    worksheet.addRow(row);
  });

  worksheet.getRow(1).font = { bold: true };
  autosizeColumns(worksheet);

  await fs.ensureDir(path.dirname(outputPath));
  await workbook.xlsx.writeFile(outputPath);
}

module.exports = {
  generateExcel
};

function normalizeRecord(record) {
  return record?.toObject?.({ depopulate: true, flattenMaps: true }) || record || {};
}

function autosizeColumns(worksheet) {
  worksheet.columns.forEach(column => {
    let maxLength = String(column.header || '').length;
    column.eachCell({ includeEmpty: true }, cell => {
      const value = cell.value ?? '';
      const length = String(value).length;
      if (length > maxLength) maxLength = length;
    });
    column.width = Math.min(Math.max(maxLength + 2, 12), 60);
  });
}

