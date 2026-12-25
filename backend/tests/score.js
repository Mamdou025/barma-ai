// npm run search:score — how often the right article is found among all the sample documents.
// Without OPENAI_API_KEY only the word search is scored. Run it after changing the search.
const { retrieveGraph } = require('../services/retriever_graph');
const { sampleDocuments } = require('./samples');
const questions = require('./questions.json');

async function score(label, documents, models) {
  let first = 0;
  let topThree = 0;
  const missed = [];
  for (const { question, document, article } of questions) {
    const { sourcesUsed } = await retrieveGraph({ message: question, documents, models });
    const rank = sourcesUsed.findIndex((s) => s.doc_id === document && s.ref === article);
    if (rank === 0) first++;
    if (rank >= 0 && rank < 3) topThree++;
    else missed.push(`${question} (${document}, article ${article})`);
  }
  console.log(`${label}: first ${first}/${questions.length}, top three ${topThree}/${questions.length}`);
  missed.forEach((m) => console.log(`   missed: ${m}`));
}

(async () => {
  const documents = await sampleDocuments();
  console.warn = () => {};
  await score('Words only', documents, { embed: null, grade: null });
  if (!process.env.OPENAI_API_KEY) return console.log('Set OPENAI_API_KEY to score the full search.');
  const openai = require('../utils/openaiClient');
  const embed = (t) => require('../services/search/embeddings').embed(t, { openai });
  const grade = (q, p) => require('../services/search/rerank').grade(q, p, { openai });
  await score('Meaning and words', documents, { embed, grade: null });
  await score('Full search', documents, { embed, grade });
})();
