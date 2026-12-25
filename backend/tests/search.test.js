const { test } = require('node:test');
const assert = require('node:assert/strict');
const { toWords } = require('../services/search/text');
const { relatedWords } = require('../services/search/synonyms');
const { articlesNamed, isArticle } = require('../services/search/articles');
const { retrieveGraph } = require('../services/retriever_graph');
const { sampleDocuments } = require('./samples');

console.warn = () => {};
const OFF = { embed: null, grade: null };
const code = (id, articles) => ({
  id,
  name: id,
  // The heading makes the segmenter recognise a legal text, however short.
  full_text: `Loi sur les essais\nTITRE I\nDISPOSITIONS GÉNÉRALES\n${Object.entries(articles)
    .map(([number, body]) => `Article ${number} — ${body}`)
    .join('\n')}`
});
const refs = ({ sourcesUsed }) => sourcesUsed.map((s) => `${s.doc_id}:${s.ref}`);

test('forms of the same word match', () => {
  const [a, b, c, d] = toWords('licencier licencié licenciement licenciements');
  assert.ok(a === b && b === c && c === d);
});

test('synonyms work both ways and need the whole expression', () => {
  assert.ok(relatedWords('Combien de vacances ?').includes(toWords('congés')[0]));
  assert.ok(relatedWords('les congés payés').includes(toWords('vacances')[0]));
  assert.deepEqual(relatedWords('la surface du local'), []);
});

test('articles named in a question', () => {
  assert.deepEqual(articlesNamed("Que dit l'article L.29 ?"), ['L29']);
  assert.deepEqual(articlesNamed('art. L 1234-5'), ['L1234-5']);
  assert.deepEqual(articlesNamed('et L29 ?'), ['L29']);
  assert.deepEqual(articlesNamed('articles 5 à 7'), ['5', '6', '7']);
  assert.deepEqual(articlesNamed("il a 5 jours, un délai de 15 jours ou d'un mois"), []);
  assert.ok(isArticle('L. 20', '20') && isArticle('L.20', 'L20') && !isArticle('L.120', '20'));
});

test('every sample PDF is readable', async () => {
  for (const doc of await sampleDocuments()) assert.ok(doc.full_text.length > 500, doc.name);
});

test('an article named by number comes first, from every selected document', async () => {
  const documents = [
    code('A', { 1: 'Objet du bail.', 2: 'Loyer de cent euros.', 3: 'Charges.' }),
    code('B', { 1: 'Objet du travail.', 2: 'Salaire de deux cents euros.', 3: 'Horaires.' })
  ];
  const result = await retrieveGraph({ message: "Que dit l'article 2 ?", documents, models: OFF });
  assert.deepEqual(refs(result).slice(0, 2).sort(), ['A:2', 'B:2']);
  assert.match(result.contextText, /cent euros/);
  assert.match(result.contextText, /deux cents euros/);
});

test('numbers of the French codes are kept whole', async () => {
  const documents = [code('C', { 'L1234-5': 'Préavis non exécuté.', 'L.1234-6': 'Autre règle.' })];
  const result = await retrieveGraph({ message: 'article L1234-5', documents, models: OFF });
  assert.equal(result.sourcesUsed[0].ref, 'L1234-5');
});

test('only passages graded as answers are kept, with the articles they refer to', async () => {
  const documents = [
    code('A', {
      1: 'Préavis\nLe préavis suit les conditions de l’article 3.',
      2: 'Préavis\nCe titre parle du préavis en général.',
      3: 'Conditions\nIl faut un écrit.'
    })
  ];
  const grade = async (_q, passages) => passages.map((p) => (p.number === '1' ? 3 : 1));
  const result = await retrieveGraph({ message: 'Quel préavis ?', documents, models: { embed: null, grade } });
  assert.equal(result.status, 'answered');
  assert.deepEqual(refs(result), ['A:1', 'A:3']);
});

test('says so when no passage answers', async () => {
  const documents = [code('A', { 1: 'Le loyer est de cent euros.', 2: 'Le bail dure neuf ans.' })];
  const grade = async (_q, passages) => passages.map(() => 0);
  const result = await retrieveGraph({ message: 'Quel est le loyer du parking ?', documents, models: { embed: null, grade } });
  assert.equal(result.status, 'weak');
  assert.ok(result.sourcesUsed.length > 0);
});

test('keeps working and warns when OpenAI fails', async () => {
  const fail = async () => { throw new Error('down'); };
  const documents = [code('A', { 1: 'Le loyer est de cent euros.', 2: 'Le bail dure neuf ans.' })];
  const result = await retrieveGraph({ message: 'Montant du loyer ?', documents, models: { embed: fail, grade: fail } });
  assert.equal(result.sourcesUsed[0].ref, '1');
  assert.equal(result.limitations.length, 2);
});

test('a document without text is reported', async () => {
  const result = await retrieveGraph({ message: 'x', documents: [{ id: 'A', name: 'scan', full_text: '' }], models: OFF });
  assert.equal(result.status, 'no_text');
});

test('the end of a long article is searched by meaning', async () => {
  const documents = [code('A', { 1: `Long\n${'mot '.repeat(1000)}clause secrète`, 2: 'Court.' })];
  const embed = async (texts) => texts.map((t) => (/secrète|cachée/.test(t) ? [1, 0] : [0, 1]));
  const result = await retrieveGraph({ message: 'cachée', documents, models: { embed, grade: null } });
  assert.equal(result.sourcesUsed[0].ref, '1');
});

test('vectors are requested once, then reused', async () => {
  const { embed } = require('../services/search/embeddings');
  let sent = 0;
  const openai = {
    embeddings: {
      create: async ({ input }) => {
        sent += input.length;
        return { data: input.map(() => ({ embedding: [1, 2] })) };
      }
    }
  };
  const texts = Array.from({ length: 200 }, (_, i) => `texte ${i}`);
  assert.equal((await embed(texts, { openai })).length, 200);
  await embed(['nouvelle question', ...texts], { openai });
  assert.equal(sent, 201);
});
