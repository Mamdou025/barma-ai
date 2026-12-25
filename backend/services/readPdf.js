// Text of each page of a PDF, one line per printed line: the segmenter finds articles by their
// line starts. A page that is only a picture is marked as scanned.

const FEW_CHARACTERS = 50;
const MANY_DRAWINGS = 300; // text saved as shapes instead of letters

async function readPage(page, OPS) {
  const { items } = await page.getTextContent();
  let text = '';
  let lastY = null;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const y = item.transform[5];
    const newLine = item.str && lastY !== null && Math.abs(y - lastY) > (item.height || 8) * 0.6;
    if (newLine && text && !text.endsWith('\n')) text += '\n';
    text += item.str;
    if (item.str) lastY = y;
    if (item.hasEOL && !text.endsWith('\n')) text += '\n';
  }
  text = text.trim();
  if (text.replace(/\s/g, '').length >= FEW_CHARACTERS) return { text, scanned: false };

  const { fnArray } = await page.getOperatorList();
  const pictures = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject];
  const scanned = fnArray.length > MANY_DRAWINGS || fnArray.some((fn) => pictures.includes(fn));
  return { text, scanned };
}

/** [{ text, scanned }], one entry per page. */
async function readPdf(buffer) {
  const { getDocumentProxy, getResolvedPDFJS } = await import('unpdf');
  const { OPS } = await getResolvedPDFJS();
  // A copy: the reader takes over the memory it is given.
  const pdf = await getDocumentProxy(Uint8Array.from(buffer), { verbosity: 0 });
  try {
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) pages.push(await readPage(await pdf.getPage(n), OPS));
    return pages;
  } finally {
    await pdf.loadingTask?.destroy();
  }
}

module.exports = { readPdf };
