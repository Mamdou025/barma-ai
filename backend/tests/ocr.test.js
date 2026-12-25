const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument } = require('pdf-lib');
const { readPdf } = require('../services/readPdf');
const { readDocument, readingWarnings } = require('../services/readDocument');
const { transcribePage } = require('../services/ocr');

console.error = () => {};
const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
const LINE = 'Article 1 - Un texte assez long pour ne pas passer pour une page scannee.';

/** 'text', 'scan' or 'blank' pages. Scans get a width that identifies them once split. */
async function pdfOf(...kinds) {
  const pdf = await PDFDocument.create();
  const picture = await pdf.embedPng(DOT);
  kinds.forEach((kind, i) => {
    const page = pdf.addPage([500 + i, 700]);
    if (kind === 'text') page.drawText(LINE, { x: 20, y: 600, size: 10 });
    if (kind === 'scan') page.drawImage(picture, { x: 0, y: 0, width: 500, height: 700 });
  });
  return Buffer.from(await pdf.save());
}
const pageIndex = async (pagePdf) => {
  const pdf = await PDFDocument.load(pagePdf);
  assert.equal(pdf.getPageCount(), 1);
  return pdf.getPage(0).getWidth() - 500;
};

test('only pictures without text count as scans', async () => {
  const pages = await readPdf(await pdfOf('text', 'scan', 'blank'));
  assert.deepEqual(pages.map((p) => p.scanned), [false, true, false]);
});

test('a mixed document keeps its page order and only scans are sent', async () => {
  const sent = [];
  const reading = await readDocument(await pdfOf('scan', 'text', 'scan'), {
    transcribe: async (page) => {
      const index = await pageIndex(page);
      sent.push(index);
      return `SCAN ${index}`;
    }
  });
  assert.deepEqual(sent.sort(), [0, 2]);
  assert.equal(reading.text, `SCAN 0\n\n${LINE}\n\nSCAN 2`);
  assert.equal(reading.scanned, 2);
  assert.match(readingWarnings(reading)[0], /2 page\(s\) transcrite/);
});

test('a page that fails is named and the others are kept', async () => {
  const reading = await readDocument(await pdfOf('scan', 'scan', 'scan'), {
    transcribe: async (page) => {
      if ((await pageIndex(page)) === 1) throw new Error('down');
      return 'lu';
    }
  });
  assert.equal(reading.text, 'lu\n\nlu');
  assert.deepEqual(reading.unread, [2]);
  assert.match(readingWarnings(reading)[1], /non lue\(s\) : 2\./);
});

test('pages over the limit are reported, not dropped silently', async () => {
  process.env.OCR_MAX_PAGES = '1';
  try {
    const reading = await readDocument(await pdfOf('scan', 'scan', 'scan'), { transcribe: async () => 'lu' });
    assert.deepEqual(reading.unread, [2, 3]);
  } finally {
    delete process.env.OCR_MAX_PAGES;
  }
});

test('a normal PDF never calls the model', async () => {
  const reading = await readDocument(await pdfOf('text', 'blank'), { transcribe: () => assert.fail() });
  assert.deepEqual(readingWarnings(reading), []);
});

test('a refused or cut-short page is an error, never document text', async () => {
  const reply = (choice) => ({ openai: { chat: { completions: { create: async () => ({ choices: [choice] }) } } } });
  const page = Buffer.from('x');
  assert.equal(await transcribePage(page, reply({ message: { content: '{"texte":" Bonjour "}' } })), 'Bonjour');
  await assert.rejects(transcribePage(page, reply({ message: { refusal: 'Désolé' } })));
  await assert.rejects(transcribePage(page, reply({ finish_reason: 'length', message: { content: '{"tex' } })));
});
