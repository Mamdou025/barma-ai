// Word search (Okapi BM25): rare words count more than frequent ones, and a long article does not
// win just because it is long.

const { toWords } = require('./text');

const SATURATION = 1.5;
const LENGTH_EFFECT = 0.75;
const HEADING_WEIGHT = 2;
const RELATED_WEIGHT = 0.6;

function buildWordIndex(passages) {
  const entries = passages.map(({ heading, text }) => {
    const counts = new Map();
    const count = (words, by) => words.forEach((w) => counts.set(w, (counts.get(w) || 0) + by));
    count(toWords(heading), HEADING_WEIGHT);
    count(toWords(text), 1);
    return { counts, length: [...counts.values()].reduce((a, b) => a + b, 0) };
  });
  const having = new Map();
  entries.forEach(({ counts }) => {
    for (const word of counts.keys()) having.set(word, (having.get(word) || 0) + 1);
  });
  const meanLength = entries.reduce((sum, e) => sum + e.length, 0) / (entries.length || 1) || 1;

  /** Positions of the matching passages, best first. */
  return function searchWords(words, related = []) {
    const wanted = new Map(related.map((w) => [w, RELATED_WEIGHT]));
    words.forEach((w) => wanted.set(w, 1));
    return entries
      .map(({ counts, length }, at) => {
        let score = 0;
        for (const [word, weight] of wanted) {
          const n = counts.get(word);
          if (!n) continue;
          const df = having.get(word);
          const rarity = Math.log(1 + (entries.length - df + 0.5) / (df + 0.5));
          const damping = SATURATION * (1 - LENGTH_EFFECT + LENGTH_EFFECT * (length / meanLength));
          score += (weight * rarity * n * (SATURATION + 1)) / (n + damping);
        }
        return { at, score };
      })
      .filter((hit) => hit.score > 0)
      .sort((a, b) => b.score - a.score || a.at - b.at);
  };
}

module.exports = { buildWordIndex };
