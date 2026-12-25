// EDIT THIS LIST to teach the search new vocabulary. Each line groups wordings that mean the same
// thing in a legal document; a question using one of them is also searched with the others.
// Only group true equivalents: a near miss brings back the wrong article.

const { toWords } = require('./text');

const GROUPS = [
  ['CDI', 'contrat à durée indéterminée'],
  ['CDD', 'contrat à durée déterminée'],
  ['SARL', 'société à responsabilité limitée'],
  ['SA', 'société anonyme'],
  ['SAS', 'société par actions simplifiée'],
  ['SCI', 'société civile immobilière'],
  ['GIE', "groupement d'intérêt économique"],
  ['RGPD', 'règlement général sur la protection des données'],
  ['TVA', 'taxe sur la valeur ajoutée'],
  ['CGV', 'conditions générales de vente'],
  ['RCCM', 'registre du commerce et du crédit mobilier'],
  ['OHADA', "organisation pour l'harmonisation en Afrique du droit des affaires"],
  ['salaire', 'rémunération', 'paie', 'appointements'],
  ['salarié', 'travailleur', 'employé'],
  ['vacances', 'congés payés', 'congé annuel'],
  ['renvoi', 'licenciement', 'renvoyer', 'virer'],
  ['caution', 'dépôt de garantie'],
  ['locataire', 'preneur'],
  ['propriétaire', 'bailleur'],
  ['payer', 'paiement', 'règlement du prix'],
  ['livrer', 'livraison'],
  ['adresse de la société', 'siège social', 'siège'],
  ['nom de la société', 'dénomination sociale', 'dénomination'],
  ['dirigeant', 'gérant', 'gérance'],
  ['données personnelles', 'données à caractère personnel'],
  ['accouchement', 'maternité', 'grossesse', 'enceinte'],
  ['heures sup', 'heures supplémentaires'],
  ['syndicat', 'organisation syndicale']
].map((group) => group.map(toWords));

const containsRun = (words, run) =>
  words.some((_, at) => run.every((word, i) => words[at + i] === word));

/** Extra words to search for, on top of the question's own. */
function relatedWords(question) {
  const asked = toWords(question);
  const extra = new Set();
  for (const group of GROUPS) {
    if (!group.some((run) => run.length && containsRun(asked, run))) continue;
    group.flat().forEach((word) => extra.add(word));
  }
  asked.forEach((word) => extra.delete(word));
  return [...extra];
}

module.exports = { relatedWords };
