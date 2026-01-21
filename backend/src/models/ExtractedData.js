const mongoose = require('mongoose');
const { EXCEL_COLUMNS } = require('../constants/columns');

const ExtractedDataSchema = new mongoose.Schema({
  sessionId: {
    type: String,
    required: true,
    index: true
  },
  pageNumber: {
    type: Number,
    required: true
  },
  recordIndex: {
    type: Number,
    required: true
  },
  // All Excel columns (stable list)
  ...EXCEL_COLUMNS.reduce((acc, key) => {
    acc[key] = { type: String, default: '' };
    return acc;
  }, {}),
  rawFields: {
    type: Object,
    default: {}
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  minimize: false // keep empty objects intact
});

// Compound index for efficient queries
ExtractedDataSchema.index({ sessionId: 1, pageNumber: 1, recordIndex: 1 });

module.exports = mongoose.model('ExtractedData', ExtractedDataSchema);

