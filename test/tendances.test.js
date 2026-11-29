// Tableau de bord : tendance (derniers debriefs contre les précédents), récurrences par thème, évolution dans le temps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';
import {
  tendance,
  tendanceTexte,
  chrono,
  recurrences,
  evolution,
  douzeDerniersMois,
  SIGNAUX,
  THEMES,
  POINTS_MAX
} from '../js/tendances.js';
import { kpis } from '../js/stats.js';
import { loadQ } from './helpers.js';

var q = loadQ();

/** Fiche datée ; fn(f) y ajoute des réponses. */
function mk(date, fn) {
  var f = M.newFiche(q, 'pilote');
  M.setValue(q, f, 'date', date);
  f.cree = date + 'T08:00:00.000Z';
  if (fn) fn(f);
  return f;
}
var signal = (r, id) => r.themes.flatMap((t) => t.signaux).find((s) => s.id === id);
var row = (r, id, v) => signal(r, id).rows.find((x) => x.v === v);

test('tendance : pas avant 6 fiches, puis les k derniers contre les k précédents', () => {
  var on = (x) => x === 1;
  assert.equal(tendance([1, 1, 1, 1, 1], on), null);
  assert.deepEqual(tendance([0, 0, 0, 1, 1, 1], on), { sens: 'hausse', recents: 3, precedents: 0, k: 3 });
  assert.equal(tendance([1, 1, 0, 0, 0, 0], on).sens, 'baisse');
  // Un seul debrief d'écart ne fait pas une tendance
  assert.equal(tendance([0, 0, 0, 0, 0, 1], on).sens, 'stable');
  // Au plus les 10 derniers contre les 10 précédents
  var long = Array(30).fill(0).concat(Array(10).fill(1));
  assert.deepEqual(tendance(long, on), { sens: 'hausse', recents: 10, precedents: 0, k: 10 });
  assert.equal(
    tendanceTexte(tendance([0, 0, 0, 1, 1, 1], on)),
    'En hausse : 3 des 3 derniers, contre 0 des 3 précédents'
  );
  assert.equal(tendanceTexte(tendance([0, 1, 0, 0, 1, 0], on)), 'Stable : 1 des 3 derniers, 1 des 3 précédents');
  assert.equal(tendanceTexte(null), '');
});

test('chrono : de la plus ancienne à la plus récente, sans modifier la liste', () => {
  var l = [mk('2026-03-01'), mk('2025-12-01'), mk('2026-01-15')];
  assert.deepEqual(
    chrono(l).map((f) => f.answers.date),
    ['2025-12-01', '2026-01-15', '2026-03-01']
  );
  assert.equal(l[0].answers.date, '2026-03-01');
});

test('chaque signal suivi désigne un champ et un thème qui existent', () => {
  var idx = M.indexFields(q);
  var themes = THEMES.map((t) => t.id);
  var vus = new Set();
  for (var s of SIGNAUX) {
    assert.ok(!vus.has(s.id), 'identifiant unique : ' + s.id);
    vus.add(s.id);
    assert.ok(themes.includes(s.theme), s.id + ' : thème');
    var e = idx[s.key];
    assert.ok(e, s.id + ' : champ ' + s.key);
    var keys = (s.base || []).concat(
      s.si ? [s.si.key] : [],
      s.detail ? [s.detail.key] : [],
      s.aussi ? [s.aussi.key] : []
    );
    for (var k of keys) assert.ok(idx[k], s.id + ' : champ ' + k);
    var opts =
      s.type === 'grille'
        ? e.field.rows
        : s.type === 'items'
          ? M.optionsOf(
              q,
              e.field.fields.find((f) => f.key === s.sub)
            )
          : M.optionsOf(q, e.field);
    assert.ok(opts.length, s.id + ' : options');
    for (var v of (s.sauf || []).concat(s.seulement || [], Object.keys(s.libelles || {})))
      assert.ok(
        opts.some((o) => o.v === v),
        s.id + ' : option ' + v
      );
    if (s.type === 'grille')
      assert.ok(
        e.field.values.some((o) => o.v === s.valeur),
        s.id + ' : valeur'
      );
  }
});

test('récurrences : part des debriefs, tendance, série en cours, debriefs concernés', () => {
  var batt = (f) => M.tap(q, f, 'f1', 'batteries-pas-chargees');
  var pret = (f) => M.tap(q, f, 'f1', 'tout-pret');
  var fiches = [
    mk('2026-01-10', pret),
    mk('2026-02-10', pret),
    mk('2026-03-10', batt),
    mk('2026-04-10', pret),
    mk('2026-05-10', batt),
    mk('2026-06-10', batt),
    mk('2026-07-10', batt),
    mk('2026-08-10') // F1 sans réponse : hors de la base
  ];
  var r = recurrences(q, fiches.slice().reverse());
  var s = signal(r, 'materiel-depart');
  assert.equal(s.base, 7);
  assert.equal(s.rows.length, 1, '« Tout était prêt » est écarté');
  var b = s.rows[0];
  assert.equal(b.id, 'materiel-depart:batteries-pas-chargees');
  assert.equal(b.n, 4);
  assert.equal(b.pct, 57);
  assert.deepEqual(b.tendance, { sens: 'hausse', recents: 3, precedents: 1, k: 3 });
  assert.equal(b.serie, 3);
  assert.equal(b.derniere, '2026-07-10');
  assert.deepEqual(
    b.fiches.map((f) => f.answers.date),
    ['2026-07-10', '2026-06-10', '2026-05-10', '2026-03-10'],
    "la plus récente d'abord"
  );
  assert.deepEqual(
    r.points.map((p) => p.id),
    ['materiel-depart:batteries-pas-chargees']
  );
  assert.equal(r.points[0].signal, 'Matériel au départ');
});

test('récurrences : un point isolé ne revient pas, et le classement se limite aux plus fréquents', () => {
  var une = recurrences(q, [mk('2026-01-10', (f) => M.tap(q, f, 'f11', 'humidite')), mk('2026-02-10')]);
  assert.equal(row(une, 'anomalies', 'humidite').n, 1);
  assert.deepEqual(une.points, []);
  // Beaucoup de points récurrents : seuls les premiers sont classés, le total reste connu
  var tout = (f) => {
    M.tap(q, f, 'c1', 'oui');
    ['obstacle', 'perte-liaison', 'relief', 'meteo', 'tiers', 'energie', 'humain', 'autre'].forEach((c) =>
      M.tap(q, f, 'c1_categories', c)
    );
    ['helice', 'choc-rayure', 'humidite'].forEach((v) => M.tap(q, f, 'f11', v));
  };
  var r = recurrences(q, [mk('2026-01-10', tout), mk('2026-02-10', tout)]);
  assert.equal(r.nbPoints, 11);
  assert.equal(r.points.length, POINTS_MAX);
});

test('quasi-incidents : la catégorie décrite en F7 compte même si C1 est à « Non »', () => {
  var f = mk('2026-05-01', (x) => {
    M.tap(q, x, 'c1', 'non');
    var it = M.addItem(q, x, 'f7');
    M.tapItem(q, x, 'f7', it.id, 'categorie', 'relief');
    M.tapItem(q, x, 'f7', it.id, 'moment', 'retour');
  });
  var g = mk('2026-06-01', (x) => {
    M.tap(q, x, 'c1', 'oui');
    M.tap(q, x, 'c1_categories', 'relief');
  });
  var r = recurrences(q, [f, g, mk('2026-07-01', (x) => M.tap(q, x, 'c1', 'non'))]);
  assert.equal(signal(r, 'quasi').base, 3);
  assert.equal(row(r, 'quasi', 'relief').n, 2);
  // Le moment ne porte que sur les quasi-incidents décrits, et n'entre pas dans « Ce qui revient »
  assert.equal(signal(r, 'quasi-moment').base, 1);
  assert.equal(signal(r, 'quasi-moment').point, false);
});

test('grilles, conditions et précisions : « Pas bien », tâches faute de second, capacités', () => {
  var f = mk('2026-05-01', (x) => {
    M.setGrid(q, x, 'f8', 'autonomie', 'pas-bien');
    M.setGrid(q, x, 'f8', 'zoom', 'bien');
    M.tap(q, x, 'f10', 'oui');
    M.tap(q, x, 'f10_taches', 'batteries');
    M.tap(q, x, 'f14', 'vol-nuit');
    M.tapPerOption(q, x, 'f14_issue', 'vol-nuit', 'oui');
    M.tap(q, x, 'f6_obstacles_reperes', 'cable');
    M.tapPerOption(q, x, 'f6_obstacles_trajectoire', 'cable', 'sur-trajectoire');
  });
  var g = mk('2026-06-01', (x) => {
    M.tap(q, x, 'c4', 'autonomie-energie'); // préremplit Autonomie à « Pas bien »
    M.tap(q, x, 'f10', 'non-preferable');
    M.tap(q, x, 'f10_taches', 'batteries');
    M.tap(q, x, 'f14', 'vol-nuit');
    M.tapPerOption(q, x, 'f14_issue', 'vol-nuit', 'non');
    M.tap(q, x, 'f13_levier', 'rien');
  });
  var r = recurrences(q, [f, g]);
  assert.equal(row(r, 'materiel', 'autonomie').n, 2);
  assert.equal(row(r, 'materiel', 'zoom'), undefined);
  // Les tâches ne comptent que si le second manquait
  assert.equal(signal(r, 'second-taches').base, 2);
  assert.equal(row(r, 'second-taches', 'batteries').n, 1);
  assert.equal(row(r, 'second', 'non-preferable').l, 'Pas de second, alors que ça aurait été préférable');
  assert.equal(row(r, 'capacites', 'vol-nuit').detail, "dont 1 où elle aurait changé l'issue");
  assert.equal(row(r, 'obstacles', 'cable').detail, 'dont 1 sur la trajectoire');
  assert.deepEqual(signal(r, 'leviers').rows, [], '« Rien » est écarté, la base reste');
});

test('une réponse masquée par le parcours non engagé ne compte pas', () => {
  var f = mk('2026-05-01', (x) => {
    M.tap(q, x, 'c4', 'capteur');
    M.tap(q, x, 'c2', 'non-engage');
    M.tap(q, x, 'ne1', 'meteo');
  });
  var r = recurrences(q, [f]);
  assert.equal(signal(r, 'manques'), undefined);
  assert.equal(row(r, 'non-engage', 'meteo').n, 1);
  assert.equal(signal(r, 'apports'), undefined, '« Non engagé » n’est pas un apport');
});

test('évolution : par mois avec les mois vides, puis par trimestre et par année', () => {
  var qi = (f) => M.tap(q, f, 'c1', 'oui');
  var ne = (f) => M.tap(q, f, 'c2', 'non-engage');
  var ev = evolution(q, [mk('2025-11-03', qi), mk('2026-01-20'), mk('2026-01-21', ne)]);
  assert.equal(ev.grain, 'mois');
  assert.deepEqual(
    ev.periodes.map((p) => [p.id, p.l, p.n, p.quasi, p.nonEngage]),
    [
      ['2025-11', 'nov. 2025', 1, 1, 0],
      ['2025-12', 'déc. 2025', 0, 0, 0],
      ['2026-01', 'janv. 2026', 2, 0, 1]
    ]
  );
  assert.equal(ev.periodes[0].tick, 'nov. 2025');
  var t = evolution(q, [mk('2024-02-10'), mk('2026-05-10')]);
  assert.equal(t.grain, 'trimestre');
  assert.equal(t.periodes.length, 10);
  assert.equal(t.periodes[0].l, 'T1 2024');
  assert.equal(t.periodes[9].l, 'T2 2026');
  assert.equal(t.periodes[9].fin, true);
  var a = evolution(q, [mk('2019-02-10'), mk('2026-05-10')]);
  assert.equal(a.grain, 'annee');
  assert.deepEqual(
    a.periodes.map((p) => p.tick),
    ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026']
  );
  assert.deepEqual(evolution(q, []).periodes, []);
});

test('12 derniers mois : de date à date', () => {
  var l = [mk('2025-11-29'), mk('2025-11-30'), mk('2026-11-29'), mk('2026-12-01')];
  assert.deepEqual(
    douzeDerniersMois(l, '2026-11-29').map((f) => f.answers.date),
    ['2025-11-30', '2026-11-29']
  );
});

test('indicateurs : tendance sur les taux quand il y a assez de recul, jamais sur « terminés »', () => {
  var oui = (f) => M.tap(q, f, 'c1', 'oui');
  var non = (f) => M.tap(q, f, 'c1', 'non');
  var l = [non, non, non, oui, oui, oui].map((fn, i) => mk('2026-0' + (i + 1) + '-10', fn));
  var k = (id, list) => kpis(q, list).find((x) => x.id === id);
  assert.deepEqual(k('quasi', l).tendance, { sens: 'hausse', recents: 3, precedents: 0, k: 3 });
  assert.equal(k('quasi', l).v, '50 %');
  assert.equal(k('quasi', l).detail, '3 sur 6 renseignés');
  assert.equal(k('engages', l).tendance.sens, 'stable');
  assert.equal(k('engages', l).detail, '6 sur 6');
  assert.equal(k('termines', l).tendance, null);
  assert.equal(k('quasi', l.slice(0, 5)).tendance, null);
  assert.equal(k('total', l).tendance, undefined);
});
