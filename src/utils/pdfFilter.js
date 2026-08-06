const pdfParse = require('pdf-parse');
const { PDFDocument } = require('pdf-lib');

/**
 * Optimizes a PDF for menu extraction by removing blank and cover pages.
 * @param {Buffer} pdfBuffer 
 * @returns {Promise<Buffer>} Optimized PDF buffer or original if scanned.
 */
async function optimizeMenuPdf(pdfBuffer) {
  try {
    const pageTexts = [];
    
    // Custom page render to capture text per page
    function render_page(pageData) {
      const render_options = {
        normalizeWhitespace: true,
        disableCombineTextItems: false
      };
      
      return pageData.getTextContent(render_options).then(function(textContent) {
        let lastY, text = '';
        for (let item of textContent.items) {
          if (lastY == item.transform[5] || !lastY) {
            text += item.str;
          } else {
            text += '\n' + item.str;
          }
          lastY = item.transform[5];
        }
        pageTexts.push(text);
        return text;
      });
    }

    let options = {
      pagerender: render_page
    };

    // Extract text
    await pdfParse(pdfBuffer, options);

    // Calculate total character count to detect scanned PDFs
    const totalChars = pageTexts.reduce((acc, curr) => acc + curr.trim().length, 0);
    
    // If < 50 chars total across all pages, it's likely a scanned document.
    // We shouldn't filter pages in this case, just pass it to the AI as is.
    if (totalChars < 50) {
      console.log('Detected scanned PDF (very low text content). Skipping heuristic filter.');
      return pdfBuffer;
    }

    // Heuristics
    const PRICE_REGEX = /\d+\.?\d*\s*(?:INR|Rs\.?|₹|\$|€|£)|\b(?:INR|Rs\.?|₹|\$|€|£)\s*\d+\.?\d*/gi;
    const MENU_KEYWORDS = /starters|main course|beverages|drinks|desserts|appetizers|menu|price|soup|salad|veg|non-veg/i;

    const pagesToKeep = [];

    pageTexts.forEach((text, index) => {
      const cleaned = text.trim();
      const length = cleaned.length;
      
      if (length < 50) {
        // Drop page: likely blank or just a large logo
        return;
      }

      // Keep if it has numbers/prices or food keywords
      // Menus might just have lists of numbers without currency symbols like "150", "200"
      const hasPrices = PRICE_REGEX.test(cleaned) || /\b\d{2,4}\b/.test(cleaned); // basic numbers check for prices
      const hasKeywords = MENU_KEYWORDS.test(cleaned);

      if (hasPrices || hasKeywords) {
        pagesToKeep.push(index);
      }
    });

    // If we dropped all pages by mistake, fallback to original to be safe
    if (pagesToKeep.length === 0 || pagesToKeep.length === pageTexts.length) {
      return pdfBuffer;
    }

    // Reconstruct PDF with only kept pages
    const originalPdfDoc = await PDFDocument.load(pdfBuffer);
    const newPdfDoc = await PDFDocument.create();

    const copiedPages = await newPdfDoc.copyPages(originalPdfDoc, pagesToKeep);
    copiedPages.forEach((page) => newPdfDoc.addPage(page));

    const optimizedBuffer = await newPdfDoc.save();
    console.log(`Optimized PDF: Kept ${pagesToKeep.length}/${pageTexts.length} pages.`);
    
    return Buffer.from(optimizedBuffer);

  } catch (error) {
    console.error('Error optimizing PDF:', error);
    // On error, fallback to original buffer
    return pdfBuffer;
  }
}

module.exports = {
  optimizeMenuPdf
};
