// Text of a PDF, one line per printed line: the segmenter finds articles by their line starts.

async function readPdf(buffer) {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer), { verbosity: 0 });
  try {
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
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
      pages.push(text.trim());
    }
    return pages.join('\n\n').trim();
  } finally {
    await pdf.loadingTask?.destroy();
  }
}

module.exports = { readPdf };
