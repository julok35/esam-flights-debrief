// Ce qui reste à renseigner avant de clore un debrief : questions attendues, complètes, sans objet ; résumé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';
import { aVerifier } from '../js/coherence.js';
import { loadQ, fiche20 } from './helpers.js';

var q = loadQ();
var qu = (id) => q.questions.find((x) => x.id === id);
var etat = (f, id) => M.questionEtat(q, qu(id), f);
var ids = (r, phase) => (r.phases.find((p) => p.id === phase) || { questions: [] }).questions.map((x) => x.id);

test('fiche neuve : toutes les questions attendues restent à faire, sauf F7 (sans objet sans quasi-incident)', () => {
  var f = M.newFiche(q);
  var r = M.resteAFaire(q, f);
  assert.deepEqual(ids(r, 'chaud'), ['C1', 'C2', 'C3', 'C4', 'C5', 'C6']);
  assert.deepEqual(ids(r, 'vol'), ['F8', 'F9', 'F10', 'F15'], "F7 n'est pas attendue tant que C1 n'ouvre aucune fiche");
  assert.equal(r.questions, 20);
  assert.deepEqual(
    r.entete.map((x) => x.key),
    ['patrouille', 'animaux', 'lieu'],
    'date et espèce sont préremplies'
  );
  assert.deepEqual(M.phaseProgress(q, f, 'vol'), { done: 0, total: 4 });
  assert.match(
    M.resteResume(r),
    /^Reste 20 questions \(À chaud 6, Prépa 3, .*\) et 3 champs de la fiche \(Numéro Pat'rouille, /
  );
});

test('une case exclusive vaut réponse (C3 « Pas d’indice exploitable », C5 « Pas emportée »)', () => {
  var f = M.newFiche(q);
  M.tap(q, f, 'c3_source', 'collier-gps');
  assert.deepEqual(etat(f, 'C3').manques, ['Écart horizontal', 'Écart vertical']);
  assert.equal(etat(f, 'C3').entamee, true);
  M.tap(q, f, 'c3_aucun', true);
  assert.equal(etat(f, 'C3').complete, true);
  M.tap(q, f, 'c5_power2000_absente', true);
  assert.deepEqual(etat(f, 'C5').manques, ['Paires de batteries TB30 encore chargées et opérationnelles']);
  M.setValue(q, f, 'c5_tb30', 0);
  assert.equal(etat(f, 'C5').complete, true, 'zéro batterie est une réponse');
});

test('C1 : la catégorie est attendue si « Oui », et chaque quasi-incident ouvert en F7 est à détailler', () => {
  var f = M.newFiche(q);
  M.tap(q, f, 'c1', 'non');
  assert.equal(etat(f, 'C1').complete, true);
  assert.equal(etat(f, 'F7').attendue, false);
  M.tap(q, f, 'c1', 'oui');
  assert.deepEqual(etat(f, 'C1').manques, ['Catégories']);
  M.tap(q, f, 'c1_categories', 'obstacle');
  M.tap(q, f, 'c1_categories', 'relief');
  assert.equal(etat(f, 'C1').complete, true);
  assert.deepEqual(etat(f, 'F7').manques, ['2 quasi-incidents à détailler']);
  M.setItemValue(q, f, 'f7', f.answers.f7[0].id, 'faits', 'Branche à 2 m');
  assert.deepEqual(etat(f, 'F7').manques, ['1 quasi-incident à détailler']);
  // Fiche supprimée à la main : plus rien à détailler pour elle
  M.removeItem(q, f, 'f7', f.answers.f7[1].id);
  assert.equal(etat(f, 'F7').complete, true);
  assert.deepEqual(M.phaseProgress(q, f, 'vol'), { done: 1, total: 5 });
});

test('champs conditionnels, facultatifs et sans objet', () => {
  var f = M.newFiche(q);
  M.tap(q, f, 'f3', 'complete');
  assert.equal(etat(f, 'F3').complete, true, 'rien de plus à demander si la préparation est complète');
  M.tap(q, f, 'f3', 'partielle');
  assert.deepEqual(etat(f, 'F3').manques, ['Ce qui manquait', 'Pourquoi']);
  // Grille : une ligne confirmée suffit ; les obstacles repérés sont facultatifs, leur position ne l'est pas
  assert.deepEqual(etat(f, 'F6').manques, ['Grille : au moins une ligne à confirmer']);
  M.setGrid(q, f, 'f6', 'abri', 'neutre');
  assert.equal(etat(f, 'F6').complete, true);
  M.tap(q, f, 'f6_obstacles_reperes', 'cable');
  assert.deepEqual(etat(f, 'F6').manques, [
    'Position par rapport à la trajectoire (Câble (téléphérique, remontée, forestier))'
  ]);
  M.tapPerOption(q, f, 'f6_obstacles_trajectoire', 'cable', 'hors-trajectoire');
  assert.equal(etat(f, 'F6').complete, true);
  // F13 : « maîtrisable » est sans objet si rien n'aurait accéléré la recherche
  M.tap(q, f, 'f13_levier', 'materiel');
  assert.deepEqual(etat(f, 'F13').manques, ["Maîtrisable par l'ESAM"]);
  M.tap(q, f, 'f13_levier', 'rien');
  assert.equal(etat(f, 'F13').complete, true);
  // F14 : une réponse par capacité cochée, rien pour « Aucune »
  M.tap(q, f, 'f14', 'vol-nuit');
  assert.deepEqual(etat(f, 'F14').manques, ["Aurait-elle changé l'issue ? (Vol de nuit)"]);
  M.tap(q, f, 'f14', 'aucune');
  assert.equal(etat(f, 'F14').complete, true);
  // F10 : libellé selon la réponse
  M.tap(q, f, 'f10', 'non-preferable');
  assert.deepEqual(etat(f, 'F10').manques, ['Quelles tâches auraient dû être couvertes ?']);
});

test('parcours non engagé complet : plus rien à renseigner, la fiche est prête à clore', () => {
  var f = M.newFiche(q);
  M.setValue(q, f, 'patrouille', '2026-200');
  M.setValue(q, f, 'animaux', 'Nala');
  M.setValue(q, f, 'lieu', 'Taillefer');
  M.tap(q, f, 'c1', 'non');
  M.tap(q, f, 'c2', 'non-engage');
  assert.deepEqual(ids(M.resteAFaire(q, f), 'chaud'), [], 'C3 à C6 masquées ne sont pas attendues');
  M.tap(q, f, 'ne1', 'meteo');
  M.tap(q, f, 'f14', 'aucune');
  var r = M.resteAFaire(q, f);
  assert.equal(r.total, 0);
  assert.equal(M.resteResume(r), 'Tout est renseigné, reste à clore');
});

test('fiche 2.0 : le volume saisi autrefois vaut réponse à F12', () => {
  var f = fiche20();
  assert.equal(etat(f, 'F12').attendue, false, 'rien à demander : la durée est remplacée par le volume saisi');
  assert.ok(!ids(M.resteAFaire(q, f), 'derushage').includes('F12'));
});

test('fiches à vérifier : un debrief non terminé indique ce qui lui reste', () => {
  var f = M.newFiche(q);
  M.tap(q, f, 'c1', 'non');
  M.finishHot(q, f);
  var v = aVerifier(q, [f]);
  assert.deepEqual(
    v.nonTermines[0].raisons.map((x) => x.id),
    ['statut', 'reste']
  );
  assert.match(v.nonTermines[0].raisons[1].l, /^Reste 19 questions/);
  M.finishAll(q, f);
  assert.equal(aVerifier(q, [f]).nonTermines.length, 0);
});
