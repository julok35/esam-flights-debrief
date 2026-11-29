// Questionnaire 2.2 : météo. C6 à chaud (conditions pendant le vol), F15 à froid (effet sur le vol, prévision).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'yaml';
import * as M from '../js/model.js';
import { toMarkdown, frontmatter } from '../js/markdown.js';
import { readNote } from '../js/importer.js';
import { computeStats } from '../js/stats.js';
import { recurrences } from '../js/tendances.js';
import { loadQ } from './helpers.js';

var q = loadQ();
var qu = (id) => q.questions.find((x) => x.id === id);
var fm = (f) => parse(/^---\n([\s\S]*?)\n---\n/.exec(toMarkdown(q, f))[1]);

test('C6 et F15 : place dans le questionnaire, parcours engagé seulement', () => {
  assert.equal(qu('C6').phase, 'chaud');
  assert.equal(qu('F15').phase, 'vol');
  var f = M.newFiche(q);
  assert.deepEqual(
    M.phaseQuestions(q, f, 'chaud').map((x) => x.id),
    ['C1', 'C2', 'C3', 'C4', 'C5', 'C6']
  );
  assert.deepEqual(
    M.phaseQuestions(q, f, 'vol').map((x) => x.id),
    ['F7', 'F8', 'F9', 'F10', 'F15']
  );
  M.tap(q, f, 'c6', 'vent');
  M.tap(q, f, 'c2', 'non-engage');
  assert.equal(M.fieldVisible(q, 'c6', f), false);
  assert.equal(M.fieldVisible(q, 'f15_effets', f), false);
  assert.deepEqual(frontmatter(q, f).c6, [], 'une réponse masquée par le parcours court ne sort pas');
});

test('C6 : choix multiple, « Rien de notable » exclusif', () => {
  var f = M.newFiche(q);
  M.tap(q, f, 'c6', 'neige');
  M.tap(q, f, 'c6', 'vent');
  assert.deepEqual(f.answers.c6, ['vent', 'neige'], 'ordre du questionnaire');
  M.tap(q, f, 'c6', 'rien');
  assert.deepEqual(f.answers.c6, ['rien']);
  M.tap(q, f, 'c6', 'froid');
  assert.deepEqual(f.answers.c6, ['froid']);
  assert.equal(f.statut, 'chaud-en-cours', 'C6 fait partie du debrief à chaud');
});

test('F15 : effets (« Aucun effet » exclusif), prévision, complète quand les deux sont renseignés', () => {
  var f = M.newFiche(q);
  var etat = () => M.questionEtat(q, qu('F15'), f);
  assert.equal(etat().entamee, false);
  M.tap(q, f, 'f15_effets', 'vol-ecourte');
  M.tap(q, f, 'f15_effets', 'image-degradee');
  assert.deepEqual(etat().manques, ['La météo correspondait-elle à la prévision ?']);
  M.tap(q, f, 'f15_prevision', 'non-pire');
  assert.equal(etat().complete, true);
  M.tap(q, f, 'f15_effets', 'aucun');
  assert.deepEqual(f.answers.f15_effets, ['aucun']);
  assert.equal(f.statut, 'froid-en-cours');
});

test('note : C6 et F15 dans le frontmatter et le corps, reprise à l’identique', () => {
  var f = M.newFiche(q);
  M.tap(q, f, 'c6', 'vent');
  M.tap(q, f, 'c6', 'froid');
  M.tap(q, f, 'f15_effets', 'autonomie-reduite');
  M.tap(q, f, 'f15_prevision', 'pas-de-prevision');
  M.setValue(q, f, 'f15_commentaire', 'Rafales en crête, batteries à 5 °C');
  var md = toMarkdown(q, f);
  var y = fm(f);
  assert.equal(y.questionnaire_version, '2.2');
  assert.deepEqual(y.c6, ['vent', 'froid']);
  assert.deepEqual(y.f15_effets, ['autonomie-reduite']);
  assert.equal(y.f15_prevision, 'pas-de-prevision');
  assert.match(
    md,
    /\*\*C6\. « Quelles conditions météo pendant le vol \? »\*\*\n\n- Réponse : Vent fort ou rafales, Froid \(0 °C ou moins\)/
  );
  assert.match(md, /- La météo correspondait-elle à la prévision \? : Pas de prévision consultée/);
  assert.match(md, /> Rafales en crête, batteries à 5 °C/);
  assert.deepEqual(readNote(q, md).fiche, JSON.parse(JSON.stringify(f)));
});

test('fiche 2.1 sans météo : lisible, exportable, comptée ; C6 et F15 restent simplement à renseigner', () => {
  var f = M.newFiche(q);
  f.questionnaire_version = '2.1';
  M.tap(q, f, 'c1', 'non');
  f.questionnaire_version = '2.1'; // comme enregistrée avant la 2.2
  var y = fm(f);
  assert.equal(y.questionnaire_version, '2.1', 'la version d’origine est gardée tant que la fiche n’est pas modifiée');
  assert.deepEqual(y.c6, []);
  assert.equal(y.f15_prevision, null);
  assert.equal(computeStats(q, [f]).total, 1);
  var r = M.resteAFaire(q, f);
  assert.ok(r.phases.find((p) => p.id === 'chaud').questions.some((x) => x.id === 'C6'));
});

test('tableau de bord : thème Météo, conditions et effets récurrents, rappel de la météo citée ailleurs', () => {
  var mk = (date, fn) => {
    var f = M.newFiche(q);
    M.setValue(q, f, 'date', date);
    fn(f);
    return f;
  };
  var vent = (f) => {
    M.tap(q, f, 'c6', 'vent');
    M.tap(q, f, 'f15_effets', 'vol-ecourte');
    M.tap(q, f, 'f15_prevision', 'non-pire');
  };
  var calme = (f) => {
    M.tap(q, f, 'c6', 'rien');
    M.tap(q, f, 'f15_effets', 'aucun');
    M.tap(q, f, 'f15_prevision', 'oui');
  };
  var r = recurrences(q, [
    mk('2026-01-10', vent),
    mk('2026-02-10', calme),
    mk('2026-03-10', (f) => {
      vent(f);
      M.tap(q, f, 'c1', 'oui');
      M.tap(q, f, 'c1_categories', 'meteo');
      M.tap(q, f, 'c1_categories', 'relief');
    }),
    mk('2026-04-10', (f) => {
      M.tap(q, f, 'c2', 'non-engage');
      M.tap(q, f, 'ne1', 'meteo');
    })
  ]);
  var meteo = r.themes.find((t) => t.id === 'meteo');
  var s = (id) => meteo.signaux.find((x) => x.id === id);
  assert.equal(s('meteo-conditions').base, 3, 'le debrief non engagé ne répond pas à C6');
  assert.deepEqual(
    s('meteo-conditions').rows.map((x) => [x.v, x.n]),
    [['vent', 2]],
    '« Rien de notable » est écarté'
  );
  assert.deepEqual(
    s('meteo-effets').rows.map((x) => [x.v, x.n]),
    [['vol-ecourte', 2]]
  );
  assert.equal(s('meteo-prevision').rows[0].l, 'Pire que la prévision');
  // Rappels : seulement l'option météo, hors classement (déjà comptée dans son thème d'origine)
  assert.deepEqual(
    s('meteo-quasi').rows.map((x) => x.v),
    ['meteo']
  );
  assert.equal(s('meteo-quasi').point, false);
  assert.equal(s('meteo-non-engage').rows[0].n, 1);
  assert.deepEqual(
    r.points.map((p) => p.id),
    ['meteo-conditions:vent', 'meteo-effets:vol-ecourte', 'meteo-prevision:non-pire']
  );
});
