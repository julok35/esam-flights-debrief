// Cartes enregistrées : trajectoires compactées sans perte utile, rapprochement des vols et des debriefs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as K from '../js/cartes.js';
import * as C from '../js/couverture.js';
import { srt, airdata } from './vol-fictif.js';

var VOL = {
  lat: 45.3,
  lon: 5.84,
  abs: 1050,
  debut: Date.UTC(2026, 11, 5, 9, 0, 0),
  etapes: [
    { s: 20, x: 30, y: 10, haut: 100, cap: 350, site: -90, ecran: 'large' },
    { s: 60, x: -40, y: 80, haut: 90, cap: 20, site: -40, ecran: 'zoom' }
  ]
};
var lus = () => ({
  srts: ['S', 'T'].map((x) => C.lireSrt(srt(VOL, x), 'DJI_1_0001_' + x + '.SRT')),
  logs: [C.lireLog(airdata(VOL), 'a.csv')]
});

test('trajectoires compactées puis relues : mêmes regards, à la précision utile, et même texte une deuxième fois', async () => {
  var f = lus();
  var texte = await K.compacter(f);
  assert.match(texte, /^gz:/);
  assert.ok(texte.length < 12000, texte.length + ' caractères');
  var r = await K.decompacter(texte);
  assert.deepEqual(
    r.srts.map((s) => [s.nom, s.suffixe, s.mesures.length]),
    f.srts.map((s) => [s.nom, s.suffixe, s.mesures.length])
  );
  var a = C.regards(C.constituerVols(f.srts, f.logs), 'ecran');
  var b = C.regards(C.constituerVols(r.srts, r.logs), 'ecran');
  assert.equal(b.length, a.length);
  a.forEach(function (x, i) {
    assert.equal(b[i].cam, x.cam);
    assert.ok(Math.abs(b[i].lat - x.lat) < 1e-6 && Math.abs(b[i].cap - x.cap) < 0.06 && Math.abs(b[i].t - x.t) < 2);
  });
  assert.equal(await K.compacter(r), texte);
});

test('même intervention reconnue par ses vols, bornes de recherche rendues au bon vol', () => {
  var f = lus();
  var vols = C.constituerVols(f.srts, []);
  vols.forEach(function (v) {
    v.auto = { debut: v.debut, fin: v.fin };
    v.phase = { debut: v.debut + 5000, fin: v.fin };
  });
  var c = K.nouvelle(vols, null);
  assert.equal(c.jour, '2026-12-05');
  c.phases = K.phasesModifiees(vols);
  assert.equal(K.memeIntervention([c], vols), c);
  assert.equal(K.memeIntervention([c], [{ debut: VOL.debut + 9e6, fin: VOL.debut + 9.1e6 }]), undefined);
  // Le log ajouté ensuite fait commencer le vol plus tôt : les bornes suivent quand même
  var avec = C.constituerVols(f.srts, f.logs);
  avec.forEach((v) => (v.phase = { debut: v.debut, fin: v.fin }));
  K.appliquerPhases(avec, c.phases);
  assert.equal(avec[0].phase.debut, vols[0].debut + 5000);
  vols[0].phase = { ...vols[0].auto };
  assert.deepEqual(K.phasesModifiees(vols), []);
});

test('debriefs proposés : même jour d’abord, sans carte avant ceux qui en ont une', () => {
  var f = (id, date) => ({ debrief_id: id, answers: { date: date } });
  var c = { carte_id: 'x', jour: '2026-12-05', debrief_id: null };
  var l = K.fichesPossibles(
    [f('a', '2026-12-20'), f('b', '2026-12-05'), f('c', '2026-12-05'), f('d', '2026-01-01')],
    [c, { carte_id: 'y', debrief_id: 'b' }],
    c
  );
  assert.deepEqual(
    l.map((x) => x.fiche.debrief_id),
    ['c', 'b', 'a', 'd']
  );
  assert.deepEqual(
    l.map((x) => x.prise),
    [false, true, false, false]
  );
});

test('script SQL des cartes : accès réservé aux membres, rien pour les visiteurs', () => {
  var s = readFileSync(new URL('../supabase/migrations/20261225170000_cartes.sql', import.meta.url), 'utf8');
  assert.match(s, /alter table public\.cartes enable row level security/);
  assert.equal((s.match(/create policy .* on public\.cartes for \w+ to authenticated/g) || []).length, 3);
  assert.equal((s.match(/est_membre\(\)/g) || []).length, 4);
  assert.match(s, /revoke all on public\.cartes from anon/);
  assert.doesNotMatch(s, /grant [^;]*\banon\b/);
});

test('zone de vol gardée avec la carte ; un vol ajouté ensuite n’en a pas', () => {
  var v = [
    { debut: 0, fin: 100000, zone: [[1000, 2000]] },
    { debut: 200000, fin: 300000 }
  ];
  var z = K.zoneDe(v);
  assert.deepEqual(z, [{ debut: 0, fin: 100000, moments: [[1000, 2000]] }]);
  var n = [
    { debut: 500, fin: 100000 },
    { debut: 200000, fin: 300000 }
  ];
  K.appliquerZone(n, z);
  assert.deepEqual([n[0].zone, n[1].zone], [[[1000, 2000]], undefined]);
  assert.equal(K.zoneDe([v[1]]), null);
});
