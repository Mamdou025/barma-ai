// Turns French legal text into comparable words: lower case, no accents, no filler words, and
// common endings removed so that "licencier", "licencié" and "licenciement" match each other.

const FILLER = new Set(`
a ai ainsi alors apres au aucun aucune aussi autre aux avant avec avoir c ca car ce ceci cela ces cet
cette ceux chaque chez ci comme comment d dans de depuis des dit document doit donc dont du elle elles en
encore entre es est et etaient etait etant ete etre eu expliquer explique fait faire faut il ils j je l la
le les leur leurs lors lorsque lui m ma mais me mes moi moins mon n ne ni non nos notre nous on ont ou par
parle parler pas peut peuvent peux plus pour pourquoi pourrait puis puisque qu quand que quel quelle
quelles quels qui quoi s sa sans se selon ses si sien soi soit son sont sous sur t ta te tel telle tes toi
ton tous tout toute toutes tres tu un une vers vos votre vous y
`.trim().split(/\s+/));

const ENDINGS = [
  'issements', 'issement', 'ements', 'ement', 'ations', 'ation', 'ateurs', 'ateur',
  'ees', 'ee', 'es', 'er', 'e', 's', 'x'
];
const MIN_STEM = 5;

function simplify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ');
}

function stem(word) {
  if (/\d/.test(word)) return word;
  if (word.length > 4 && word.endsWith('aux')) return `${word.slice(0, -3)}al`;
  for (const ending of ENDINGS) {
    if (word.endsWith(ending) && word.length - ending.length >= MIN_STEM) {
      return word.slice(0, -ending.length);
    }
  }
  return word.length > 3 ? word.replace(/[sx]$/, '') : word;
}

/** The meaningful words of a text, in order, repeats kept. */
function toWords(text) {
  const found = simplify(text).match(/[a-z0-9]+/g) || [];
  return found.filter((w) => !FILLER.has(w) && (w.length > 1 || /\d/.test(w))).map(stem);
}

module.exports = { simplify, toWords };
