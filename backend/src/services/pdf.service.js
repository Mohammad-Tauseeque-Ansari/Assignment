const pdf = require('pdf-poppler');
const path = require('path');
const fs = require('fs-extra');

/**
 * Convert PDF to individual page images (sequential)
 * @param {string} pdfPath
 * @param {string} outputDir
 * @returns {Promise<Array<string>>}
 */
async function convertPdfToImages(pdfPath, outputDir) {
  try {
    await fs.ensureDir(outputDir);

    const options = {
      format: 'png',
      out_dir: outputDir,
      out_prefix: 'page',
      page: null
    };

    await pdf.convert(pdfPath, options);

    const files = await fs.readdir(outputDir);
    const imageFiles = files
      .filter(file => file.startsWith('page') && file.endsWith('.png'))
      .sort((a, b) => {
        const pageA = parseInt(a.match(/page-(\d+)/)?.[1] || '0', 10);
        const pageB = parseInt(b.match(/page-(\d+)/)?.[1] || '0', 10);
        return pageA - pageB;
      })
      .map(file => path.join(outputDir, file));

    return imageFiles;
  } catch (error) {
    console.error('Error converting PDF to images:', error);
    throw new Error(`PDF to image conversion failed: ${error.message}`);
  }
}

module.exports = {
  convertPdfToImages
};

