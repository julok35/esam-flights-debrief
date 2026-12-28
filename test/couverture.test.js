// Carte de couverture : lecture des fichiers, optique, projection sur un relief dont la réponse est connue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/couverture.js';
import { plan } from '../js/ign.js';
import { srt, airdata } from './vol-fictif.js';

var VOL = {
  lat: 45.3,
  lon: 5.84,
  abs: 1050, // 50 m de trop par rapport au sol à 1000 m : hauteur sur l'ellipsoïde
  debut: Date.UTC(2026, 11, 5, 9, 0, 0),
  etapes: [
    { s: 5, x: 0, y: 0, haut: 100, cap: 0, site: -90, ecran: 'large', rec: false },
    { s: 10, x: 0, y: 0, haut: 100, cap: 0, site: -90, ecran: 'large' },
    { s: 20, x: 0, y: 0, haut: 100, cap: 0, site: -90, ecran: 'thermique' },
    { s: 5, x: 0, y: 0, haut: 100, cap: 0, site: -90, ecran: 'zoom' }
  ]
};
/** Relief carré autour du décollage, altitude donnée par fn(x, y). */
function terrain(fn, demi, pas) {
  var n = (2 * demi) / pas;
  var z = new Float32Array(n * n);
  var zmin = Infinity;
  for (var j = 0; j < n; j++)
    for (var i = 0; i < n; i++) {
      var v = fn(-demi + (i + 0.5) * pas, demi - (j + 0.5) * pas);
      z[j * n + i] = v;
      zmin = Math.min(zmin, v);
    }
  return { w: n, h: n, pas: pas, x0: -demi, y1: demi, z: z, zmin: zmin };
}
var surface = (t, pas) => t.reduce((s, v) => s + (v > 0 ? pas * pas : 0), 0);
var fixe = (cam, f, cap, site) => ({
  vol: 1,
  cam: cam,
  f: f,
  dt: 1,
  cap: cap,
  site: site,
  haut: 100,
  abs: 1100,
  lat: 45.3,
  lon: 5.84
});
var place = (r) => ({ r: r, x: 0, y: 0, z: 1100, opt: C.optique(r.cam, r.f) });

test('SRT : position, nacelle, focale, heure de Paris convertie en temps universel, été comme hiver', () => {
  var s = C.lireSrt(srt(VOL, 'S'), 'DJI_20261205100005_0001_S.SRT');
  assert.equal(s.suffixe, 'S');
  assert.equal(s.mesures[0].t, VOL.debut + 5000);
  assert.equal(s.mesures[0].site, -90);
  assert.equal(C.parisVersUtc(2026, 7, 1, 12, 0, 0), Date.UTC(2026, 6, 1, 10));
  assert.equal(C.parisVersUtc(2026, 12, 25, 12, 0, 0, 40), Date.UTC(2026, 11, 25, 11) + 40);
});

test('SRT réel (DJI, bascule thermique / grand angle dans le flux Screen) : une ligne exacte du fichier', () => {
  var bloc = (n, v, f) =>
    n +
    '\n00:00:0' +
    v +
    ',000 --> 00:00:0' +
    v +
    ',033\n<font size="28">FrameCnt: ' +
    n +
    ', DiffTime: 33ms\n2025-07-07 09:53:4' +
    v +
    '.633\n[focal_len: ' +
    f +
    '] [dzoom_ratio: 1.00], [latitude: 31.913009] [longitude: 130.879469] [rel_alt: 623.694 abs_alt: 1593.461] [gb_yaw: 106.8 gb_pitch: -32.1 gb_roll: 0.0] </font>\n';
  var s = C.lireSrt([bloc(1, 1, '40.00'), bloc(2, 2, '24.00')].join('\n'), 'DJI_20250707095343_0011_S.SRT');
  assert.deepEqual(
    s.mesures.map((m) => C.camera(m, 'S', false).cam),
    ['thermique', 'large']
  );
  assert.equal(s.mesures[0].haut, 623.694);
  assert.equal(s.mesures[0].abs, 1593.461);
});

test('Airdata : pieds convertis, durée prise sur le compteur en millisecondes ; mauvais fichiers refusés', () => {
  var l = C.lireLog(airdata(VOL), 'a.csv').mesures;
  assert.equal(l[0].t, VOL.debut);
  assert.ok(Math.abs(l[l.length - 1].haut - 100) < 0.01);
  assert.ok(Math.abs(l[l.length - 1].abs - 1150) < 0.01);
  assert.throws(() => C.lireLog('a,b\n1,2', 'x.csv'), /Airdata/);
  assert.throws(() => C.lireSrt('bonjour', 'x.srt'), /sous-titres/);
});

test('caméra lue dans la focale : un fichier _Z à 24 mm contient le grand angle, focales réelles reconnues', () => {
  assert.equal(C.camera({ focale: 24 }, 'Z', false).cam, 'large');
  assert.equal(C.camera({ focale: 120 }, 'S', false).cam, 'zoom');
  assert.equal(C.camera({ focale: 40 }, 'S', false).cam, 'thermique');
  assert.equal(C.camera({ focale: 4.5 }, 'S', true).cam, 'large');
  assert.equal(C.camera({ focale: 9.1 }, 'S', true).cam, 'thermique');
  assert.equal(C.camera({ focale: 21 }, 'S', true).cam, 'zoom');
});

test('regards : écran suivi caméra par caméra, temps sans film pris dans Airdata, sans rien compter deux fois', () => {
  var vols = C.constituerVols(
    ['S', 'T', 'W'].map((x) => C.lireSrt(srt(VOL, x), 'DJI_1_0001_' + x + '.SRT')),
    [C.lireLog(airdata(VOL), 'a.csv')]
  );
  assert.equal(vols.length, 1);
  assert.ok(C.ecartHorloge(vols[0]) < 1);
  var somme = (l, cam) => l.filter((r) => r.cam === cam).reduce((s, r) => s + r.dt, 0);
  var e = C.regards(vols, 'ecran');
  assert.ok(Math.abs(somme(e, 'large') - 10) < 0.6);
  assert.ok(Math.abs(somme(e, 'thermique') - 20) < 0.6);
  assert.ok(Math.abs(somme(e, 'zoom') - 5) < 0.6);
  assert.ok(somme(e, 'inconnue') > 3 && somme(e, 'inconnue') < 5.1);
  var w = C.regards(vols, 'enregistre');
  assert.ok(Math.abs(somme(w, 'thermique') - 35) < 0.6);
  assert.equal(somme(w, 'inconnue'), 0);
});

test('à la verticale sur terrain plat : surface vue égale à la surface du champ', async () => {
  var g = terrain(() => 1000, 150, 1);
  for (var [cam, f] of [
    ['large', 24],
    ['thermique', 40],
    ['zoom', 120]
  ]) {
    var p = place(fixe(cam, f, 30, -90));
    var r = await C.cumuler(g, [p], 0);
    var attendu = 4 * p.opt.th * 100 * p.opt.tv * 100;
    var vu = surface(r.couches[0].temps, 1);
    assert.ok(Math.abs(vu / attendu - 1) < 0.05, cam + ' ' + vu + ' / ' + attendu);
  }
  // Grand angle à 24 mm : diagonale de 84 degrés, celle de la fiche technique, sur le capteur 4/3 entier
  var o = C.optique('large', 24);
  assert.ok(Math.abs((2 * Math.atan(Math.hypot(o.th, (o.th * 3) / 4)) * 180) / Math.PI - 84) < 0.5);
});

test('direction : cap au nord puis à l’est, la zone vue est bien devant la caméra', async () => {
  var g = terrain(() => 1000, 600, 4);
  for (var [cap, dx, dy] of [
    [0, 0, 1],
    [90, 1, 0],
    [180, 0, -1]
  ]) {
    var t = (await C.cumuler(g, [place(fixe('zoom', 120, cap, -20))], 0)).couches[0].temps;
    var sx = 0,
      sy = 0,
      n = 0;
    t.forEach((v, k) => {
      if (v) {
        n += 1;
        sx += g.x0 + (k % g.w) * 4;
        sy += g.y1 - Math.floor(k / g.w) * 4;
      }
    });
    var d = (sx / n) * dx + (sy / n) * dy;
    assert.ok(d > 220 && d < 400, 'cap ' + cap + ' : ' + d);
    assert.ok(Math.abs((sx / n) * dy - (sy / n) * dx) < 10);
  }
});

test('relief : derrière une crête, rien n’est vu ; la portée limite la thermique', async () => {
  var g = terrain((x, y) => (y > 200 && y < 220 ? 1130 : 1000), 600, 4);
  var p = place(fixe('large', 24, 0, -10));
  var t = (await C.cumuler(g, [p], 0)).couches[0].temps;
  var vuEn = (x, y) => t[Math.floor((g.y1 - y) / 4) * g.w + Math.floor((x - g.x0) / 4)] > 0;
  assert.ok(vuEn(0, 202), 'face de la crête');
  assert.ok(!vuEn(0, 300), 'derrière la crête');
  assert.equal(C.voit(g, p, 0, 300, 0), 0);
  assert.ok(C.voit(g, p, 0, 202, 0) > 200);
  assert.ok(C.portee(C.optique('thermique', 40), 2) < 220);
  assert.ok(C.portee(C.optique('large', 24), 2) > 600);
});

test('altitude calée sur le sol au décollage, pas sur l’altitude absolue du drone ; passages datés dans le rush', () => {
  var vols = C.constituerVols([C.lireSrt(srt(VOL, 'S'), 'DJI_1_0001_S.SRT')], [C.lireLog(airdata(VOL), 'a.csv')]);
  var g = terrain(() => 1000, 300, 2);
  var places = C.placer(g, plan(VOL.lat, VOL.lon).repere, vols, C.regards(vols, 'ecran'));
  assert.equal(vols[0].calage, 'sol');
  assert.ok(Math.abs(places.find((p) => p.r.cam === 'zoom').z - 1100) < 0.5);
  var l = C.passages(g, places, 0, 0, 2);
  assert.equal(l[0].cam, 'thermique');
  assert.ok(Math.abs(l[0].video - 10) < 0.5 && Math.abs(l[0].duree - 20) < 0.6);
  assert.equal(l[0].fichier, 'DJI_1_0001_S.SRT');
});

test('plan local : aller-retour des coordonnées, distances au sol', () => {
  var p = plan(45.3, 5.84);
  var a = p.repere(45.31, 5.85);
  var r = p.inverse(a.x, a.y);
  assert.ok(Math.abs(r.lat - 45.31) < 1e-9 && Math.abs(r.lon - 5.85) < 1e-9);
  assert.ok(Math.abs(a.y - 1113) < 4, String(a.y));
});

test('Open DroneLog : export en mètres ou en pieds, heure prise dans les métadonnées, guillemets respectés', () => {
  var meta =
    '"' +
    JSON.stringify({ format: 'Open DroneLog CSV Export', start_time: '2026-12-05T09:00:00Z', notes: 'a, b' }).replace(
      /"/g,
      '""'
    ) +
    '"';
  var csv = (u, k) =>
    'time_s,lat,lng,altitude_' +
    u +
    ',height_' +
    u +
    ',vps_height_' +
    u +
    ',cell_voltages,gimbal_pitch_deg,gimbal_roll_deg,gimbal_yaw_deg,messages,metadata\n' +
    '0,45.3,5.84,' +
    456 * k +
    ',0,0,"[3.5,3.6]",0,0,-90,"[{""message"":""Vol, près d\'une ligne""}]",' +
    meta +
    '\n' +
    '0.5,45.3,5.84,' +
    556 * k +
    ',' +
    100 * k +
    ',0,"[3.5,3.6]",-30,0,-90,,\n';
  for (var [u, k] of [
    ['m', 1],
    ['ft', 3.28084]
  ]) {
    var m = C.lireLog(csv(u, k), 'odl.csv').mesures;
    assert.equal(m[1].t, Date.UTC(2026, 11, 5, 9, 0, 0, 500));
    assert.ok(Math.abs(m[1].haut - 100) < 0.01 && Math.abs(m[1].abs - 556) < 0.01);
    assert.equal(m[1].site, -30);
    assert.equal(m[1].cap, -90);
  }
});

// Aller rapide de 40 s, recherche lente de 5 min, retour rapide de 40 s
var MISSION = {
  lat: 45.3,
  lon: 5.84,
  abs: 1050,
  debut: Date.UTC(2026, 11, 5, 9, 0, 0),
  etapes: [
    { s: 10, x: 0, y: 0, haut: 50, cap: 0, site: 0, ecran: 'large' },
    { s: 30, x: 0, y: 300, haut: 80, cap: 0, site: -10, ecran: 'large' },
    { s: 150, x: 150, y: 350, haut: 80, cap: 90, site: -50, ecran: 'thermique' },
    { s: 150, x: 0, y: 400, haut: 80, cap: 270, site: -50, ecran: 'zoom' },
    { s: 30, x: 0, y: 20, haut: 50, cap: 180, site: 0, ecran: 'large' },
    { s: 15, x: 0, y: 0, haut: 0, cap: 180, site: 0, ecran: 'large' },
    { s: 5, x: 0, y: 0, haut: 0, cap: 180, site: 0, ecran: 'large' }
  ]
};
var lu = (vol, nom) => C.lireSrt(srt(vol, 'S'), nom);

test("phases : l'aller et le retour rapides sont mis de côté, la recherche gardée", () => {
  var v = C.constituerVols([lu(MISSION, 'DJI_1_0001_S.SRT')], [])[0];
  var p = C.recherche(v);
  var a = (p.debut - v.debut) / 1000;
  var b = (p.fin - v.debut) / 1000;
  assert.ok(a > 30 && a < 50, 'début ' + a);
  assert.ok(b > 325 && b < 350, 'fin ' + b);
});

test('phases : un vol lent du début à la fin est gardé presque en entier', () => {
  var lent = { ...MISSION, etapes: [{ s: 200, x: 100, y: 50, haut: 60, cap: 0, site: -60, ecran: 'thermique' }] };
  var v = C.constituerVols([lu(lent, 'DJI_1_0001_S.SRT')], [])[0];
  var p = C.recherche(v);
  assert.ok(p.fin - p.debut > 0.6 * (v.fin - v.debut));
});

test("altitude sans log : le film qui finit au sol cale son vol, et l'erreur mesurée sert aux autres", () => {
  var enVol = {
    ...MISSION,
    debut: MISSION.debut + 1800000,
    etapes: MISSION.etapes.map((e, i) => ({ ...e, rec: i > 1 && i < 4 }))
  };
  var vols = C.constituerVols([lu(MISSION, 'DJI_1_0001_S.SRT'), lu(enVol, 'DJI_2_0002_S.SRT')], []);
  assert.equal(vols.length, 2);
  assert.ok(vols[0].deco && !vols[1].deco);
  var g = terrain(() => 1000, 600, 4);
  var places = C.placer(g, plan(45.3, 5.84).repere, vols, C.regards(vols, 'ecran'));
  assert.deepEqual(
    vols.map((v) => v.calage),
    ['sol', 'vols']
  );
  var z = places.filter((x) => x.r.vol === 2 && x.r.cam === 'zoom')[0].z;
  assert.ok(Math.abs(z - 1080) < 1.5, 'altitude ' + z);
  C.placer(g, plan(45.3, 5.84).repere, [vols[1]], []);
  assert.equal(vols[1].calage, 'aucun');
});

test('calcul réparti : additionner deux moitiés donne le même résultat que tout calculer', async () => {
  var g = terrain((x) => 1000 + x / 10, 300, 3);
  var vols = C.constituerVols([lu(VOL, 'DJI_1_0001_S.SRT')], []);
  var places = C.placer(g, plan(45.3, 5.84).repere, vols, C.regards(vols, 'ecran'));
  var tout = await C.cumuler(g, places, 1);
  var m = Math.floor(places.length / 2);
  var deux = C.fusionner([await C.cumuler(g, places.slice(0, m), 1), await C.cumuler(g, places.slice(m), 1)]);
  assert.equal(deux.couches.length, tout.couches.length);
  tout.couches.forEach((c) => assert.deepEqual(deux.couches.find((x) => x.cam === c.cam).temps, c.temps));
});

test('recherche plus bas que le décollage : hauteur négative acceptée, passage à zéro en vol jamais pris pour le sol', () => {
  var bas = {
    ...MISSION,
    etapes: [
      { s: 10, x: 0, y: 0, haut: 40, cap: 0, site: 0, ecran: 'large', rec: false },
      { s: 30, x: 0, y: 300, haut: -60, cap: 0, site: -10, ecran: 'large' },
      { s: 200, x: 150, y: 350, haut: -60, cap: 90, site: -50, ecran: 'thermique' },
      { s: 30, x: 0, y: 20, haut: 40, cap: 180, site: 0, ecran: 'large' }
    ]
  };
  var v = C.constituerVols([lu(bas, 'DJI_1_0001_S.SRT')], [])[0];
  assert.equal(v.deco, null);
  var p = C.recherche(v);
  assert.ok((p.debut - v.debut) / 1000 > 15 && (p.fin - p.debut) / 1000 > 180);
  // Au sol au début du film : repéré, à la bonne place
  var sol = {
    ...MISSION,
    etapes: [{ s: 6, x: 0, y: 0, haut: 0, cap: 0, site: 0, ecran: 'large' }].concat(MISSION.etapes)
  };
  var d = C.constituerVols([lu(sol, 'DJI_1_0001_S.SRT')], [])[0].deco;
  assert.ok(Math.abs(d.lat - 45.3) < 1e-5 && d.haut === 0);
});

test("phases : une pause juste après le décollage ne fait pas commencer la recherche avant l'arrivée sur zone", () => {
  var pause = {
    ...MISSION,
    etapes: [
      { s: 15, x: 0, y: 0, haut: 60, cap: 0, site: 0, ecran: 'large' },
      { s: 25, x: 0, y: 10, haut: 60, cap: 0, site: 0, ecran: 'large' }, // pause au-dessus du décollage
      { s: 60, x: 0, y: 700, haut: 100, cap: 0, site: -10, ecran: 'large' },
      { s: 200, x: 100, y: 760, haut: 100, cap: 90, site: -50, ecran: 'thermique' },
      { s: 60, x: 0, y: 20, haut: 60, cap: 180, site: 0, ecran: 'large' },
      { s: 25, x: 0, y: 5, haut: 60, cap: 180, site: 0, ecran: 'large' },
      { s: 15, x: 0, y: 5, haut: 0, cap: 180, site: 0, ecran: 'large' }
    ]
  };
  var v = C.constituerVols([lu(pause, 'DJI_1_0001_S.SRT')], [])[0];
  var p = C.recherche(v);
  var a = (p.debut - v.debut) / 1000;
  var b = (p.fin - v.debut) / 1000;
  assert.ok(a > 85 && a < 105, 'début ' + a);
  assert.ok(b > 290 && b < 315, 'fin ' + b);
});

test('zone entourée : points dans le tracé, moments regroupés, courte sortie ignorée', () => {
  var carre = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10]
  ];
  assert.ok(C.dansTrace(carre, 5, 5));
  assert.ok(!C.dansTrace(carre, 15, 5) && !C.dansTrace(carre, -1, 5));
  assert.ok(!C.dansTrace([], 5, 5));
  var pts = [0, 1, 2, 3, 6, 7, 30, 31].map((s) => ({ t: s * 1000, dedans: s !== 2 }));
  assert.deepEqual(C.moments(pts), [
    [-500, 7500],
    [29500, 31500]
  ]);
  assert.deepEqual(C.moments([{ t: 0, dedans: false }]), []);
});

// Recherche : positions tenues puis déplacements, deux caméras. Chaque variante ne manque qu'un critère.
var CHERCHE = [
  { s: 10, x: 0, y: 0, haut: 80, cap: 0, site: -60, ecran: 'large' },
  { s: 20, x: 60, y: 0, haut: 80, cap: 0, site: -60, ecran: 'thermique' },
  { s: 10, x: 60, y: 0, haut: 80, cap: 0, site: -60, ecran: 'large' },
  { s: 20, x: 120, y: 0, haut: 80, cap: 0, site: -60, ecran: 'thermique' }
];
function evalues(etapes, options) {
  var vol = { ...VOL, etapes: etapes };
  var o = options || {};
  var vols = C.constituerVols(
    (o.flux || ['S']).map((x) => C.lireSrt(srt(vol, x), 'DJI_1_0001_' + x + '.SRT')),
    [C.lireLog(airdata(vol), 'a.csv')]
  );
  var g = terrain(o.sol || (() => 1000), 1200, 8);
  var places = C.placer(g, plan(VOL.lat, VOL.lon).repere, vols, C.regards(vols, o.source || 'ecran'));
  C.evaluer(g, vols, places);
  return places;
}
/** Part du temps écartée par un critère. */
function ecarte(places, k) {
  var s = (l) => l.reduce((a, p) => a + p.r.dt, 0);
  return s(places.filter((p) => p.r.manque.includes(k))) / s(places);
}

test('zone scannée : un vol lent, avec arrêts et caméras alternées, remplit tous les critères', () => {
  var p = evalues([{ s: 10, x: 0, y: 0, haut: 80, cap: 0, site: -60, ecran: 'large', rec: false }].concat(CHERCHE));
  assert.deepEqual(
    ['vitesse', 'arrets', 'cameras', 'sol'].map((k) => ecarte(p, k)),
    [0, 0, 0, 0]
  );
});

test('zone scannée : au-delà de 10 m/s, le passage ne compte pas', () => {
  // 40 s à 15 m/s entre deux arrêts
  var p = evalues([
    { s: 20, x: 60, y: 0, haut: 80, cap: 0, site: -60, ecran: 'large' },
    { s: 10, x: 60, y: 0, haut: 80, cap: 0, site: -60, ecran: 'thermique' },
    { s: 40, x: 660, y: 0, haut: 80, cap: 0, site: -60, ecran: 'large' },
    { s: 10, x: 660, y: 0, haut: 80, cap: 0, site: -60, ecran: 'thermique' }
  ]);
  assert.ok(Math.abs(ecarte(p, 'vitesse') - 0.5) < 0.05, String(ecarte(p, 'vitesse')));
  assert.equal(ecarte(p, 'arrets'), 0);
  assert.equal(ecarte(p, 'cameras'), 0);
});

test('zone scannée : sans arrêt à moins d’une minute, le moment ne compte pas', () => {
  // Arrêt de 10 s, puis 200 s à 5 m/s sans arrêt : seule la première minute est proche d'un arrêt
  var p = evalues([
    { s: 1, x: 0, y: 0, haut: 80, cap: 0, site: -60, ecran: 'large' },
    { s: 10, x: 0, y: 0, haut: 80, cap: 0, site: -60, ecran: 'thermique' },
    { s: 200, x: 1000, y: 0, haut: 80, cap: 0, site: -60, ecran: 'large' }
  ]);
  assert.ok(Math.abs(ecarte(p, 'arrets') - 140 / 211) < 0.03, String(ecarte(p, 'arrets')));
  // Une hésitation plus courte que 3 s n'est pas un arrêt
  var m = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((s) => ({
    t: s * 1000,
    lat: 45.3 + (s < 4 ? s : s < 6 ? 4 : s - 2) * 5e-5,
    lon: 5.84,
    haut: 80
  }));
  assert.deepEqual(C.allure(m).arrets, []);
});

test('zone scannée : une seule caméra pendant plus d’une minute écarte le moment ; caméra inconnue, rien n’est écarté', () => {
  var etapes = [CHERCHE[0], { s: 200, x: 20, y: 0, haut: 80, cap: 0, site: -60, ecran: 'thermique' }];
  var p = evalues(etapes);
  assert.ok(Math.abs(ecarte(p, 'cameras') - 140 / 210) < 0.03, String(ecarte(p, 'cameras')));
  // Toutes les caméras enregistrées : c'est toujours l'écran qui dit s'il y a eu alternance
  var tout = evalues(etapes, { flux: ['S', 'T', 'W'], source: 'enregistre' });
  assert.ok(ecarte(tout, 'cameras') > 0.5);
  assert.equal(ecarte(evalues(etapes, { flux: ['T'], source: 'enregistre' }), 'cameras'), 0);
});

test('zone scannée : hauteur jugée au-dessus du sol survolé, pas du décollage', () => {
  // Le terrain tombe de 200 m à 30 m à l'est du décollage : 80 m de hauteur de vol font alors 280 m au-dessus du sol
  var p = evalues(CHERCHE, { sol: (x) => (x > 30 ? 800 : 1000) });
  p.forEach((x) => assert.equal(x.r.manque.includes('sol'), x.x > 32, 'x = ' + x.x));
});

test('zone scannée : le terrain à plus de 200 m de la caméra ne compte pas, même à l’image', async () => {
  var g = terrain(() => 1000, 600, 4);
  var p = place(fixe('large', 24, 0, -20));
  var loin = (t) => t.reduce((m, v, k) => (v ? Math.max(m, g.y1 - Math.floor(k / g.w) * 4) : m), 0);
  assert.ok(loin((await C.cumuler(g, [p], 0)).couches[0].temps) > 500);
  var pres = loin((await C.cumuler(g, [p], 0, null, 200)).couches[0].temps);
  assert.ok(pres > 160 && pres < 180, String(pres)); // 173 m au sol, vus de 100 m de haut
  assert.equal(C.passages(g, [p], 0, 250, 0, 200).length, 0);
  assert.equal(C.passages(g, [p], 0, 250, 0).length, 1);
});

test('dégradé : la case la moins vue à 0, la plus vue à 1, un point fixé longtemps ne tasse pas le reste', () => {
  assert.equal(C.bornesDegrade(new Float32Array(10)), null);
  // 1000 cases de 1 à 60 s, des cases jamais vues, et un point fixé 10 minutes
  var val = new Float32Array(1101);
  for (var i = 0; i < 1000; i++) val[i] = 1 + (59 * i) / 999;
  val[1100] = 600;
  var b = C.bornesDegrade(val);
  assert.ok(b.min >= 1 && b.min < 3, String(b.min));
  assert.ok(b.max > 57 && b.max <= 61, String(b.max));
  var d = C.degre(b);
  assert.equal(d(1), 0);
  assert.equal(d(600), 1);
  assert.ok(d(5) < d(20) && d(20) < d(50));
  assert.ok(Math.abs(d(C.milieuDegrade(b)) - 0.5) < 1e-9);
  // Partout la même durée : tout est au plus regardé
  assert.equal(C.degre(C.bornesDegrade(new Float32Array(5).fill(12)))(12), 1);
});
