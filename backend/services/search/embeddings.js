// Search by meaning. Vectors are kept in memory, so a document is only sent to OpenAI the first
// time it is asked about after the server starts, not on every question.

const crypto = require('crypto');

const MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-large';
const DIMENSIONS = 1024;
const BATCH = 96;
const PARALLEL = 4;
const MAX_KEPT = 8000; // about 35 MB

const kept = new Map();
const keyOf = (text) => crypto.createHash('sha256').update(`${MODEL}\n${text}`).digest('base64');

async function embed(texts, { openai }) {
  const keys = texts.map(keyOf);
  const vectors = new Map();
  const missing = new Map();
  keys.forEach((key, i) => {
    const vector = kept.get(key);
    if (vector) {
      kept.delete(key); // move to the end: recently used
      kept.set(key, vector);
      vectors.set(key, vector);
    } else missing.set(key, texts[i]);
  });

  const todo = [...missing];
  const batches = [];
  for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
  const run = async () => {
    for (let batch = batches.shift(); batch; batch = batches.shift()) {
      const { data } = await openai.embeddings.create({
        model: MODEL,
        dimensions: DIMENSIONS,
        input: batch.map(([, text]) => text),
        encoding_format: 'float'
      });
      if (data.length !== batch.length) throw new Error('OpenAI returned too few vectors');
      data.forEach(({ embedding }, i) => {
        const vector = Float32Array.from(embedding);
        vectors.set(batch[i][0], vector);
        kept.set(batch[i][0], vector);
      });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, run));
  while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value);
  return keys.map((key) => vectors.get(key));
}

function similarity(a, b) {
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return dot / (Math.sqrt(aa * bb) || 1e-8);
}

module.exports = { embed, similarity };
