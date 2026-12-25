// Finds articles named by number: "article L.29", "art. L 1234-5", "L29", "articles 5 à 7".

const MAX_RANGE = 30;

/** One spelling per article number: "L. 29", "l.29" and "L29" all become "L29". */
const canon = (number) =>
  String(number || '')
    .toUpperCase()
    .replace(/^([A-Z]+)[\s.]*/, '$1')
    .replace(/\s+/g, '');

const REFERENCE =
  /(\barticles?\s+|\barts?\b\.?\s*)?(?<![\p{L}\d])((?:LO|LP|LR|L|R|D|A)(\.\s?|\s)?)?(\d+(?:[.-]\d+)*)(?![\p{L}\d])/giu;
const RANGE = /\barticles?\s+(\d+)\s*(?:à|au|[–—-])\s*(\d+)(?![\d.])/giu;

/** Article numbers a text names. A bare number ("15 jours", "a 5 ans") is not a reference. */
function articlesNamed(text) {
  const source = String(text || '');
  const found = new Set();
  for (const [, keyword, prefix = '', gap = '', number] of source.matchAll(REFERENCE)) {
    const letters = prefix.replace(/[\s.]/g, '');
    const standsAlone =
      letters && letters === letters.toUpperCase() && (gap.includes('.') || !gap || letters !== 'A');
    if (keyword || standsAlone) found.add(canon(letters + number));
  }
  for (const [, from, to] of source.matchAll(RANGE)) {
    if (to - from > MAX_RANGE) continue;
    for (let n = Number(from); n <= Number(to); n++) found.add(String(n));
  }
  return [...found];
}

/** Whether an article's number is the one asked for. "20" also finds "L.20". */
function isArticle(number, asked) {
  if (!number) return false;
  const own = canon(number);
  return own === asked || (/^\d/.test(asked) && own.replace(/^[A-Z]+/, '') === asked);
}

module.exports = { articlesNamed, isArticle };
