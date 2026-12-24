// Barma's document search.
//   1. Articles named by number are always included.
//   2. Words (with legal synonyms) and meaning (embeddings) each rank every passage.
//   3. The two rankings are merged by position (reciprocal rank fusion).
//   4. A small model re-reads the best ones and grades them against the question.
// If OpenAI cannot be reached for step 2 or 4, the search still runs without it and says so.

const { toWords } = require('./text');
const { relatedWords } = require('./synonyms');
const { buildWordIndex } = require('./wordIndex');
const { articlesNamed, isArticle } = require('./articles');
const { similarity } = require('./embeddings');

const FUSION = 60;
const GRADED = 24;
const ANSWERS = 2;
const PIECE = 1500;
const OVERLAP = 200;

const LIMITATIONS = {
  meaning: 'La recherche par le sens est indisponible : seuls les mots de la question ont été comparés.',
  grading: "La relecture des passages est indisponible : leur ordre est moins fiable."
};

/** Long passages are compared piece by piece, so the end of a long article is searchable too. */
function piecesOf({ heading, text }) {
  const pieces = [];
  for (let start = 0; start === 0 || start + OVERLAP < text.length; start += PIECE - OVERLAP) {
    pieces.push(`${heading}\n${text.slice(start, start + PIECE)}`);
  }
  return pieces;
}

async function rankByMeaning(question, passages, embed) {
  const pieces = passages.flatMap((passage, at) => piecesOf(passage).map((text) => ({ at, text })));
  const [asked, ...vectors] = await embed([question, ...pieces.map((p) => p.text)]);
  const best = new Map();
  pieces.forEach(({ at }, i) => {
    best.set(at, Math.max(best.get(at) ?? -1, similarity(asked, vectors[i])));
  });
  return [...best].map(([at, score]) => ({ at, score })).sort((a, b) => b.score - a.score);
}

/**
 * passages: [{ heading, text, number? }]
 * models:   { embed(texts), grade(question, passages) }, either may be null
 * Returns { hits: [positions, best first], status, limitations }, where status is
 *   'answered'  some passages answer the question; only those are returned
 *   'weak'      passages were read, but none answers it directly
 *   'ungraded'  no second reading, so how well they answer is unknown
 */
async function search(question, passages, models, { limit = 12 } = {}) {
  const limitations = [];
  const named = articlesNamed(question);
  const cited = passages.flatMap((p, at) => (named.some((n) => isArticle(p.number, n)) ? [at] : []));

  const rankings = [buildWordIndex(passages)(toWords(question), relatedWords(question))];
  try {
    if (!models.embed) throw new Error('not configured');
    rankings.push(await rankByMeaning(question, passages, models.embed));
  } catch (err) {
    console.warn('⚠️ Search by meaning unavailable:', err.message);
    limitations.push(LIMITATIONS.meaning);
  }

  const scores = new Map(cited.map((at) => [at, 1]));
  for (const ranking of rankings) {
    ranking.forEach(({ at }, rank) => {
      scores.set(at, (scores.get(at) || 0) + 1 / (FUSION + rank + 1));
    });
  }
  // Nothing matched at all: read the document from its start rather than return nothing.
  if (!scores.size) passages.slice(0, limit).forEach((_, at) => scores.set(at, 0));
  const ordered = [...scores].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([at]) => at);

  const isCited = new Set(cited);
  const candidates = ordered.slice(0, GRADED);
  try {
    if (!models.grade) throw new Error('not configured');
    const grades = await models.grade(question, candidates.map((at) => passages[at]));
    const graded = candidates
      .map((at, i) => ({ at, i, note: isCited.has(at) ? 4 : grades[i] }))
      .sort((a, b) => b.note - a.note || a.i - b.i);
    const answers = graded.filter(({ note }) => note >= ANSWERS);
    return {
      hits: (answers.length ? answers : graded).slice(0, limit).map(({ at }) => at),
      status: answers.length ? 'answered' : 'weak',
      limitations
    };
  } catch (err) {
    console.warn('⚠️ Second reading unavailable:', err.message);
    limitations.push(LIMITATIONS.grading);
    return { hits: ordered.slice(0, limit), status: 'ungraded', limitations };
  }
}

module.exports = { search };
