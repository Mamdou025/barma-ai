// backend/services/retriever_graph.js
// Splits the selected documents into articles or sections, searches them, then adds the articles
// that the best results refer to, and those that refer to them.

const { segmentWholeDocument } = require('./segmenter');
const { search } = require('./search');
const { articlesNamed, isArticle } = require('./search/articles');
const { embed } = require('./search/embeddings');
const { grade } = require('./search/rerank');

const MAX_DOCUMENT_CHARS = 5_000_000;
const MAX_BODY_CHARS = 8000;
const MAX_LINKED = 6;

// Loaded on first use, so that the search can be tested without any key.
async function loadDocuments(ids) {
  const { supabase } = require('../utils/supabaseClient');
  const { data, error } = await supabase
    .from('documents')
    .select('id, name, full_text')
    .in('id', ids);
  if (error) throw new Error(`Supabase fetch documents failed: ${error.message}`);
  return data || [];
}

function defaultModels() {
  const openai = require('../utils/openaiClient');
  const rerankOff = String(process.env.SEARCH_RERANK || '').toLowerCase() === 'false';
  return {
    embed: (texts) => embed(texts, { openai }),
    grade: rerankOff ? null : (question, passages) => grade(question, passages, { openai })
  };
}

function passagesOf(doc) {
  const { segments = [], edges = [] } = segmentWholeDocument({
    documentId: doc.id,
    title: doc.name,
    text: doc.full_text || '',
    maxPreviewChars: MAX_DOCUMENT_CHARS
  });
  return segments
    .filter((seg) => (seg.text || '').trim())
    .map((seg) => ({
      docId: doc.id,
      docTitle: doc.name || '',
      seg,
      number: seg.meta?.number || null,
      heading: seg.section_path || seg.meta?.rubric || '',
      text: seg.text.trim(),
      citations: edges.filter(
        (e) => e.from === seg.id && (e.type === 'citesCase' || e.type === 'citesStatute')
      )
    }));
}

/** Articles of the same document that the hits refer to, or that refer to the hits. */
function linkedTo(hits, passages) {
  const bodyRefs = passages.map((p) =>
    p.number ? articlesNamed(p.text.split('\n').slice(1).join('\n')) : []
  );
  const taken = new Set(hits);
  const linked = [];
  for (const hit of hits) {
    if (!passages[hit].number) continue;
    passages.forEach((other, at) => {
      if (taken.has(at) || other.docId !== passages[hit].docId) return;
      const outgoing = bodyRefs[hit].some((ref) => isArticle(other.number, ref));
      const incoming = bodyRefs[at].some((ref) => isArticle(passages[hit].number, ref));
      if (outgoing || incoming) {
        taken.add(at);
        linked.push(at);
      }
    });
  }
  return linked.slice(0, MAX_LINKED);
}

function contextBlock(passage, marker) {
  const title = passage.docTitle ? `${passage.docTitle} — ` : '';
  const section = passage.seg.section_path || (passage.seg.label || 'segment').toUpperCase();
  let body = passage.text;
  if (body.length > MAX_BODY_CHARS) body = `${body.slice(0, MAX_BODY_CHARS).trimEnd()} […]`;
  const cites = passage.citations.map((e) => {
    const kind = e.type === 'citesCase' ? 'Cause' : 'Disposition';
    return `- ${kind}: ${String(e.surface || '').replace(/\s+/g, ' ').trim()} (${e.to_ref})`;
  });
  return `【${marker}】${title}${section}\n${body}${cites.length ? `\n\nCitations détectées:\n${cites.join('\n')}` : ''}`;
}

async function retrieveGraph({
  message,
  document_ids,
  maxSegments = 16,
  documents = null,
  models = null
}) {
  const docs = documents || (await loadDocuments(document_ids));
  const passages = docs.flatMap(passagesOf);
  if (!passages.length) {
    return { contextText: '', sourcesUsed: [], docIds: [], status: 'no_text', limitations: [] };
  }

  const { hits, status, limitations } = await search(
    message,
    passages,
    models || defaultModels(),
    { limit: Math.max(1, Math.ceil(maxSegments * 0.75)) }
  );
  const linked = status === 'weak' ? [] : linkedTo(hits, passages);
  const chosen = [...hits, ...linked].slice(0, maxSegments).map((at) => passages[at]);

  return {
    contextText: chosen
      .map((passage, i) => contextBlock(passage, i + 1))
      .join(`\n\n${'-'.repeat(60)}\n\n`),
    // One source per numbered block, so the UI can show "【2】 Article L.29".
    sourcesUsed: chosen.map((passage, i) => ({
      marker: i + 1,
      doc_id: passage.docId,
      seg_id: passage.seg.id,
      ref: passage.number,
      section_path: passage.seg.section_path || null,
      text_preview: passage.text.slice(0, 120)
    })),
    docIds: [...new Set(chosen.map((p) => p.docId))],
    status,
    limitations
  };
}

module.exports = { retrieveGraph };
