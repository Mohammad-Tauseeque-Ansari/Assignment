require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');

// Import services
const { connectDatabase } = require('./config/database');
const { convertPdfToImages } = require('./services/pdf.service');
const { extractPageRecords } = require('./services/ocr.service');
const { generateExcel } = require('./services/excel.service');
const ExtractedData = require('./models/ExtractedData');
const mongoose = require('mongoose');

const app = express();
app.use(cors());
app.use(express.json());

// Ensure uploads and outputs directories exist
const uploadsDir = path.join(__dirname, '../uploads');
const outputsDir = path.join(__dirname, '../outputs');
const imagesDir = path.join(__dirname, '../images');

[uploadsDir, outputsDir, imagesDir].forEach(dir => {
  fs.ensureDirSync(dir);
});

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${file.originalname}`;
    cb(null, uniqueName);
  }
});

const upload = multer({ 
  storage: storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  },
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit
  }
});

// Connect to MongoDB
connectDatabase().catch(err => {
  console.error('Failed to connect to database:', err);
  process.exit(1);
});

/**
 * POST /upload - Upload PDF and process it
 */
app.post('/upload', upload.single('file'), async (req, res) => {
  const sessionId = uuidv4();
  let pdfPath = null;
  let imagesDirPath = null;

  try {
    // Validate file upload
    if (!req.file) {
      return res.status(400).json({ 
        error: 'No file uploaded',
        success: false 
      });
    }

    pdfPath = req.file.path;
    console.log(`📄 Processing PDF: ${req.file.originalname} (Session: ${sessionId})`);

    // Step 1: Convert PDF to images (page-wise)
    console.log('🖼️  Converting PDF to images...');
    imagesDirPath = path.join(imagesDir, sessionId);
    await fs.ensureDir(imagesDirPath);

    const imageFiles = await convertPdfToImages(pdfPath, imagesDirPath);
    console.log(`✅ Converted ${imageFiles.length} pages to images`);

    if (imageFiles.length === 0) {
      throw new Error('No images generated from PDF');
    }

    // Step 2: Process each image with NanoNets
    console.log('🤖 Extracting data with NanoNets OCR...');
    const nanoNetsApiKey = process.env.NANONETS_API_KEY;
    const nanoNetsModelId = process.env.NANONETS_MODEL_ID || null;

    if (!nanoNetsApiKey) {
      throw new Error('NANONETS_API_KEY not configured in environment variables');
    }

    const extractionResults = [];
    // Track seen card_nos across ALL pages in this session
    const sessionSeenCardNos = new Set();

    for (let i = 0; i < imageFiles.length; i++) {
      const imagePath = imageFiles[i];
      const pageNumber = i + 1;

      console.log(`  Processing page ${pageNumber}/${imageFiles.length}...`);

      let extractionResult;
      try {
        extractionResult = await extractPageRecords({
          imagePath,
          apiKey: nanoNetsApiKey,
          modelId: nanoNetsModelId,
          sessionId,
          pageNumber
        });
      } catch (err) {
        extractionResult = {
          success: false,
          error: err.message || 'NanoNets extraction failed',
          rawResponse: err.response?.data || null,
          records: []
        };
      }

      if (!extractionResult?.success) {
        console.warn(`⚠️  Page ${pageNumber} extraction failed: ${extractionResult.error}`);
        extractionResults.push({ pageNumber, success: false, error: extractionResult.error, fieldsCount: 0 });
        continue;
      }

      if (mongoose.connection.readyState !== 1) {
        throw new Error('MongoDB connection not ready. Please check database connection.');
      }

      const recordsToSave = extractionResult.records || [];
      if (!recordsToSave.length) {
        console.warn(`⚠️  No records parsed for page ${pageNumber}`);
        extractionResults.push({ pageNumber, success: true, fieldsCount: 0 });
        continue;
      }

      try {
        // Deduplicate by card_no: keep first occurrence across ALL pages, skip duplicates
        const uniqueRecords = [];
        
        for (const record of recordsToSave) {
          // Normalize card_no: trim, uppercase for case-insensitive matching
          const cardNo = String(record.card_no || '').trim().toUpperCase();
          
          // Skip records without card_no (invalid)
          if (!cardNo) {
            console.warn(`  ⚠️  Skipping record without card_no on page ${pageNumber}, recordIndex ${record.recordIndex}`);
            continue;
          }
          
          // Skip if card_no already seen in this session (across all pages)
          if (sessionSeenCardNos.has(cardNo)) {
            console.warn(`  ⚠️  Skipping duplicate card_no: ${cardNo} on page ${pageNumber}, recordIndex ${record.recordIndex} (already seen in this session)`);
            continue;
          }
          
          // Mark as seen and add to unique records
          sessionSeenCardNos.add(cardNo);
          // Store normalized card_no back in record for consistency
          record.card_no = cardNo;
          uniqueRecords.push(record);
        }

        // Save only unique records
        let savedCount = 0;
        for (const record of uniqueRecords) {
          // Double-check DB for existing card_no in this session (safety check)
          const existing = await ExtractedData.findOne({
            sessionId: sessionId,
            card_no: record.card_no
          });
          
          if (existing) {
            console.warn(`  ⚠️  Skipping duplicate card_no in DB: ${record.card_no}`);
            continue;
          }
          
          const extractedData = new ExtractedData(record);
          await extractedData.save();
          savedCount++;
        }

        console.log(`  ✅ Page ${pageNumber} records saved (${savedCount} unique rows saved, ${recordsToSave.length - uniqueRecords.length} duplicates skipped)`);
        extractionResults.push({ pageNumber, success: true, fieldsCount: savedCount });
      } catch (saveError) {
        console.error(`  ❌ Failed to save page ${pageNumber} to database:`, saveError);
        extractionResults.push({ pageNumber, success: false, error: `Database save failed: ${saveError.message}`, fieldsCount: 0 });
        continue;
      }
    }

    // Verify data was saved to database
    const savedRecordsCount = await ExtractedData.countDocuments({ sessionId: sessionId });
    console.log(`📊 Total records saved to database: ${savedRecordsCount}`);
    
    if (savedRecordsCount === 0) {
      console.warn('⚠️  Warning: No records were saved to database for this session');
    }

    // Step 4: Generate Excel from MongoDB data
    console.log('📊 Generating Excel file...');
    const allRecords = await ExtractedData.find({ sessionId: sessionId })
      .sort({ pageNumber: 1, recordIndex: 1 });

    console.log(`📋 Found ${allRecords.length} records in database for session ${sessionId}`);

    // Final deduplication by card_no (keep first occurrence)
    // This is a safety net - duplicates should already be prevented during save
    const deduplicatedRecords = [];
    const cardNoSet = new Set();
    const cardNoMap = new Map(); // Track first occurrence for better logging
    
    for (const record of allRecords) {
      // Normalize card_no: trim, uppercase for case-insensitive matching
      const cardNo = String(record.card_no || '').trim().toUpperCase();
      
      if (!cardNo) {
        console.warn(`⚠️  Skipping record without card_no in Excel generation (page ${record.pageNumber}, record ${record.recordIndex})`);
        continue;
      }
      
      if (cardNoSet.has(cardNo)) {
        const firstOccurrence = cardNoMap.get(cardNo);
        console.warn(`⚠️  Skipping duplicate card_no in Excel: ${cardNo} (first seen at page ${firstOccurrence.pageNumber}, record ${firstOccurrence.recordIndex})`);
        continue;
      }
      
      cardNoSet.add(cardNo);
      cardNoMap.set(cardNo, { pageNumber: record.pageNumber, recordIndex: record.recordIndex });
      deduplicatedRecords.push(record);
    }

    const duplicatesRemoved = allRecords.length - deduplicatedRecords.length;
    if (duplicatesRemoved > 0) {
      console.warn(`⚠️  WARNING: Found ${duplicatesRemoved} duplicate records in database! This should not happen if deduplication worked correctly.`);
    }
    console.log(`📋 Deduplicated to ${deduplicatedRecords.length} unique records (${duplicatesRemoved} duplicates removed)`);

    const excelFileName = `extracted_${sessionId}.xlsx`;
    const excelPath = path.join(outputsDir, excelFileName);

    try {
      await generateExcel(deduplicatedRecords, excelPath);
      
      // Verify Excel file was created
      if (await fs.pathExists(excelPath)) {
        const stats = await fs.stat(excelPath);
        console.log(`✅ Excel file generated: ${excelFileName} (${(stats.size / 1024).toFixed(2)} KB)`);
      } else {
        throw new Error('Excel file was not created');
      }
    } catch (excelError) {
      console.error('❌ Excel generation error:', excelError);
      throw new Error(`Excel generation failed: ${excelError.message}`);
    }

    res.json({
      success: true,
      message: 'PDF processed successfully',
      recordId: sessionId,
      sessionId,
      pagesProcessed: imageFiles.length,
      extractionResults,
      excelFile: excelFileName
    });

  } catch (error) {
    console.error('❌ Error processing PDF:', error);
    console.error('Error stack:', error.stack);

    // Cleanup on error
    try {
      if (pdfPath && await fs.pathExists(pdfPath)) {
        await fs.remove(pdfPath);
      }
      if (imagesDirPath && await fs.pathExists(imagesDirPath)) {
        await fs.remove(imagesDirPath);
      }
    } catch (cleanupError) {
      console.error('Cleanup error:', cleanupError);
    }

    // Provide helpful error messages
    const msg = error.message || 'Failed to process PDF';
    const errorMessages = {
      'NANONETS_API_KEY': 'NanoNets API key not configured. Please set NANONETS_API_KEY in .env file.',
      'MongoDB': 'Database connection failed. Please ensure MongoDB is running.',
      'mongoose': 'Database connection failed. Please ensure MongoDB is running.',
      'poppler': 'PDF conversion failed. Please ensure Poppler is installed and in PATH.',
      'pdftoppm': 'PDF conversion failed. Please ensure Poppler is installed and in PATH.',
      'No images generated': 'Could not convert PDF to images. The PDF might be corrupted or password-protected.'
    };
    const errorMessage = Object.entries(errorMessages).find(([key]) => msg.includes(key))?.[1] || msg;

    const response = {
      success: false,
      error: errorMessage,
      sessionId
    };
    if (process.env.NODE_ENV === 'development') {
      response.details = error.stack;
    }
    res.status(500).json(response);
  }
});

/**
 * GET /download/:recordId - Download Excel file
 */
app.get('/download/:recordId', async (req, res) => {
  try {
    const { recordId } = req.params;
    const excelFileName = `extracted_${recordId}.xlsx`;
    const excelPath = path.join(outputsDir, excelFileName);

    if (!await fs.pathExists(excelPath)) {
      return res.status(404).json({
        success: false,
        error: 'Excel file not found. Please process the PDF first.'
      });
    }

    res.download(excelPath, excelFileName, (err) => {
      if (err) {
        console.error('Download error:', err);
        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            error: 'Failed to download file'
          });
        }
      }
    });

  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to download file'
    });
  }
});

app.get('/download', async (req, res) => {
  try {
    const files = await fs.readdir(outputsDir);
    const excelFiles = await Promise.all(
      files
        .filter(file => file.endsWith('.xlsx'))
        .map(async file => {
          const filePath = path.join(outputsDir, file);
          const stats = await fs.stat(filePath);
          return { name: file, path: filePath, time: stats.mtime };
        })
    );
    excelFiles.sort((a, b) => b.time - a.time);

    if (excelFiles.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'No Excel file found. Please process a PDF first.'
      });
    }

    res.download(excelFiles[0].path, excelFiles[0].name, (err) => {
      if (err && !res.headersSent) {
        console.error('Download error:', err);
        res.status(500).json({ success: false, error: 'Failed to download file' });
      }
    });
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to download file' });
  }
});

/**
 * GET /health - Health check endpoint
 */
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    nanonets: process.env.NANONETS_API_KEY ? 'configured' : 'not configured'
  });
});

/**
 * GET /test - Test endpoint for debugging
 */
app.get('/test', (req, res) => {
  res.json({
    message: 'Backend is working!',
    timestamp: new Date().toISOString(),
    env: {
      hasMongoUri: !!process.env.MONGODB_URI,
      hasNanoNetsKey: !!process.env.NANONETS_API_KEY,
      port: process.env.PORT || 5000
    }
  });
});

// Error handling middleware (must be after all routes)
app.use((err, req, res, next) => {
  console.error('Error middleware caught:', err);
  
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 400 : 400;
    const message = err.code === 'LIMIT_FILE_SIZE' 
      ? 'File too large. Maximum size is 50MB.'
      : err.message || 'File upload error';
    return res.status(status).json({
      success: false,
      error: message
    });
  }
  
  res.status(500).json({
    success: false,
    error: err.message || 'Internal server error'
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Backend server running on http://localhost:${PORT}`);
  console.log(`📁 Uploads directory: ${uploadsDir}`);
  console.log(`📁 Outputs directory: ${outputsDir}`);
});
