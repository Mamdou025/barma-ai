// The five sample PDFs of the frontend, read and split the way the app does it.
const fs = require('fs');
const path = require('path');
const { readPdf } = require('../services/readPdf');

const FOLDER = path.join(__dirname, '../../frontend/public/samples');

const textOf = async (buffer) => (await readPdf(buffer)).map((page) => page.text).join('\n\n');

async function sampleDocuments() {
  const files = fs.readdirSync(FOLDER).filter((f) => f.endsWith('.pdf'));
  return Promise.all(
    files.map(async (file) => {
      const name = file.replace('.pdf', '');
      return { id: name, name, full_text: await textOf(fs.readFileSync(path.join(FOLDER, file))) };
    })
  );
}

module.exports = { sampleDocuments };
