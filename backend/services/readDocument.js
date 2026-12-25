// Full text of an uploaded PDF: normal pages are read directly, scanned ones by the vision model.

const { PDFDocument } = require('pdf-lib');
const { readPdf } = require('./readPdf');

const PARALLEL = 4;
const maxScannedPages = () => Number(process.env.OCR_MAX_PAGES) || 100;

async function onePage(source, index) {
  const single = await PDFDocument.create();
  const [page] = await single.copyPages(source, [index]);
  single.addPage(page);
  return single.save();
}

/**
 * transcribe(pagePdf) returns the text of a one-page PDF.
 * Returns { text, scanned, unread }: how many pages were read by the model, and the numbers of
 * the scanned pages whose text is missing.
 */
async function readDocument(buffer, { transcribe }) {
  const pages = await readPdf(buffer);
  const scans = pages.flatMap((page, index) => (page.scanned ? [index] : []));
  const unread = scans.slice(maxScannedPages());
  const queue = scans.slice(0, maxScannedPages());
  let scanned = 0;

  if (queue.length) {
    let source = null;
    try {
      source = await PDFDocument.load(buffer);
    } catch (err) {
      console.error('❌ Scanned PDF cannot be split into pages:', err.message);
      unread.push(...queue.splice(0));
    }
    const work = async () => {
      while (queue.length) {
        const index = queue.shift();
        try {
          const text = await transcribe(await onePage(source, index));
          if (text) pages[index].text = text;
          scanned++;
        } catch (err) {
          console.error(`❌ Page ${index + 1} could not be read:`, err.message);
          unread.push(index);
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
  }

  return {
    text: pages.map((page) => page.text).filter(Boolean).join('\n\n'),
    scanned,
    unread: unread.sort((a, b) => a - b).map((index) => index + 1)
  };
}

/** What the person who uploaded the file must know, in French. */
function readingWarnings({ text, scanned, unread }) {
  const warnings = [];
  if (scanned && text) {
    warnings.push(
      `Document scanné : ${scanned} page(s) transcrite(s) par une IA. Vérifiez les chiffres, les dates et les noms importants dans le PDF d'origine.`
    );
  }
  if (unread.length) {
    warnings.push(
      `Page(s) non lue(s) : ${unread.join(', ')}. Barma ne pourra pas répondre sur leur contenu. Vous pouvez réessayer en ajoutant à nouveau le PDF.`
    );
  } else if (!text) {
    warnings.push("Le PDF est enregistré, mais aucun texte n'y a été trouvé. Barma ne pourra pas répondre à des questions sur ce document.");
  }
  return warnings;
}

module.exports = { readDocument, readingWarnings };
