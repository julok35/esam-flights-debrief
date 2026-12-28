/* Cartes de couverture enregistrées sur l'appareil, reliées ou non à un debrief. Base IndexedDB à part (esam-cartes),
 * pour ne pas toucher à celle des fiches. Deux tables : « cartes » (titre, vols, debrief relié, bornes de recherche :
 * léger, lu en liste) et « donnees » (trajectoires compactées, lues à l'ouverture d'une carte seulement).
 * Une carte : { carte_id, cree, maj, titre, jour, debrief_id, vols: [{ debut, fin }], phases: [{ debut, fin, de, a }],
 * zone: [{ debut, fin, moments }] ou null, compter: 'recherche', 'zone' ou 'tout',
 * criteres: [clés de CRITERES appliquées] (absent : toutes), donnees_id }. Synchronisation : cloud.js, table « cartes ». */
import { uid } from './model.js';

var DB = 'esam-cartes';
var TOMBES = 'esam-cartes-suppressions';
var dbp = null;

function ouvrir() {
  if (!dbp)
    dbp = new Promise(function (ok, ko) {
      if (typeof indexedDB === 'undefined') return ko(new Error('Enregistrement impossible sur ce navigateur.'));
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () {
        r.result.createObjectStore('cartes', { keyPath: 'carte_id' });
        r.result.createObjectStore('donnees', { keyPath: 'carte_id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  return dbp;
}
function tx(table, mode, fn) {
  return ouvrir().then(
    (db) =>
      new Promise(function (ok, ko) {
        var t = db.transaction(table, mode);
        var r = fn(t.objectStore(table));
        t.oncomplete = () => ok(r && r.result);
        t.onerror = t.onabort = () => ko(t.error);
      })
  );
}

/** Toutes les cartes, la plus récente intervention d'abord. */
export function lister() {
  return tx('cartes', 'readonly', (s) => s.getAll()).then((l) =>
    l.sort((a, b) => (b.vols[0] ? b.vols[0].debut : 0) - (a.vols[0] ? a.vols[0].debut : 0))
  );
}
export function lire(id) {
  return tx('cartes', 'readonly', (s) => s.get(id));
}
export function ecrire(carte) {
  return tx('cartes', 'readwrite', (s) => s.put(JSON.parse(JSON.stringify(carte))));
}
/** Trajectoires d'une carte : { carte_id, id, texte, envoye }, ou undefined si elles ne sont pas sur l'appareil. */
export function lireDonnees(id) {
  return tx('donnees', 'readonly', (s) => s.get(id));
}
export function ecrireDonnees(d) {
  return tx('donnees', 'readwrite', (s) => s.put(d));
}
/** Retire une carte de l'appareil sans la noter comme supprimée (suppression venue d'un autre appareil). */
export function retirer(id) {
  return tx('cartes', 'readwrite', (s) => s.delete(id)).then(() => tx('donnees', 'readwrite', (s) => s.delete(id)));
}

/* Suppressions à transmettre à la synchronisation : { carte_id: date de suppression } */
export function tombes() {
  try {
    return JSON.parse(localStorage.getItem(TOMBES) || '{}');
  } catch (e) {
    return {};
  }
}
function garderTombes(t) {
  try {
    localStorage.setItem(TOMBES, JSON.stringify(t));
  } catch (e) {}
}
export function oublierTombes(ids) {
  if (!ids.length) return;
  var t = tombes();
  ids.forEach((id) => delete t[id]);
  garderTombes(t);
}
/** Suppression par l'utilisateur : transmise aux autres appareils à la prochaine synchronisation. */
export function supprimer(id) {
  var t = tombes();
  t[id] = new Date().toISOString();
  garderTombes(t);
  return retirer(id);
}

/* ---------- Contenu d'une carte ---------- */

/** Jour d'un instant à Paris, AAAA-MM-JJ, comme la date d'intervention des fiches. */
export function jourParis(t) {
  return new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
}

export function nouvelle(vols, debriefId) {
  var m = new Date().toISOString();
  return {
    carte_id: uid(),
    cree: m,
    maj: m,
    titre: '',
    jour: jourParis(vols[0].debut),
    debrief_id: debriefId || null,
    vols: vols.map((v) => ({ debut: v.debut, fin: v.fin })),
    phases: [],
    donnees_id: null
  };
}

var seCroisent = (a, b) => a.debut < b.fin && b.debut < a.fin;

/** Carte déjà enregistrée qui contient un des vols donnés (mêmes instants), ou undefined. */
export function memeIntervention(cartes, vols) {
  return cartes.find((c) => c.vols.some((a) => vols.some((b) => seCroisent(a, b))));
}

/** Bornes de recherche modifiées par le pilote ; les vols laissés en réglage automatique ne sont pas notés. */
export function phasesModifiees(vols) {
  return vols
    .filter((v) => v.phase.debut !== v.auto.debut || v.phase.fin !== v.auto.fin)
    .map((v) => ({ debut: v.debut, fin: v.fin, de: v.phase.debut, a: v.phase.fin }));
}
export function appliquerPhases(vols, phases) {
  (phases || []).forEach(function (p) {
    var v = vols.find((x) => seCroisent(x, p));
    if (v) v.phase = { debut: Math.max(v.debut, p.de), fin: Math.min(v.fin, p.a) };
  });
}

/** Zone de vol entourée par le pilote, notée en moments par vol ; un vol ajouté plus tard n'en a pas. */
export function zoneDe(vols) {
  var l = vols.filter((v) => v.zone).map((v) => ({ debut: v.debut, fin: v.fin, moments: v.zone }));
  return l.length ? l : null;
}
export function appliquerZone(vols, zone) {
  (zone || []).forEach(function (z) {
    var v = vols.find((x) => seCroisent(x, z));
    if (v) v.zone = z.moments;
  });
}

/** Fiches proposées pour une carte : celles du même jour d'abord, puis les autres, de la plus récente à la plus
 * ancienne. Rend [{ fiche, memeJour, prise }] ; prise : déjà reliée à une autre carte. */
export function fichesPossibles(fiches, cartes, carte) {
  var jour = (f) => String((f.answers && f.answers.date) || f.cree || '').slice(0, 10);
  var prises = new Set(cartes.filter((c) => c.carte_id !== carte.carte_id && c.debrief_id).map((c) => c.debrief_id));
  return fiches
    .map((f) => ({ fiche: f, memeJour: jour(f) === carte.jour, prise: prises.has(f.debrief_id), jour: jour(f) }))
    .sort((a, b) => b.memeJour - a.memeJour || a.prise - b.prise || (a.jour < b.jour ? 1 : -1));
}

/* ---------- Trajectoires compactées ---------- */

/* Chaque mesure est arrondie à la précision utile, puis écrite comme écart avec la précédente : les colonnes ainsi
 * obtenues se compressent très bien (gzip du navigateur). */
var CHAMPS = [
  ['t', 't', 1],
  ['v', 'video', 1000],
  ['a', 'lat', 1e7],
  ['o', 'lon', 1e7],
  ['h', 'haut', 100],
  ['b', 'abs', 100],
  ['c', 'cap', 10],
  ['s', 'site', 10],
  ['f', 'focale', 100],
  ['z', 'numerique', 100]
];
function versColonnes(f) {
  var o = { n: f.nom, x: f.suffixe || '' };
  CHAMPS.forEach(function (c) {
    if (f.mesures.every((m) => !isFinite(m[c[1]]))) return;
    var avant = 0;
    o[c[0]] = f.mesures.map(function (m) {
      if (!isFinite(m[c[1]])) return null;
      var v = Math.round(m[c[1]] * c[2]);
      var d = v - avant;
      avant = v;
      return d;
    });
  });
  return o;
}
function depuisColonnes(o) {
  var mesures = o.t.map(() => ({}));
  CHAMPS.forEach(function (c) {
    var avant = 0;
    if (o[c[0]])
      o[c[0]].forEach(function (d, i) {
        if (d === null) return void (mesures[i][c[1]] = NaN);
        avant += d;
        mesures[i][c[1]] = avant / c[2];
      });
  });
  return { nom: o.n, suffixe: o.x, mesures: mesures };
}

async function passer(octets, flux) {
  return new Uint8Array(await new Response(new Blob([octets]).stream().pipeThrough(flux)).arrayBuffer());
}
/** Texte à enregistrer pour { srts, logs } ; « gz: » compressé, « js: » si le navigateur ne sait pas compresser. */
export async function compacter(fichiers) {
  var js = JSON.stringify({ v: 1, srts: fichiers.srts.map(versColonnes), logs: fichiers.logs.map(versColonnes) });
  if (typeof CompressionStream === 'undefined') return 'js:' + js;
  var o = await passer(new TextEncoder().encode(js), new CompressionStream('gzip'));
  var s = '';
  for (var i = 0; i < o.length; i += 32768) s += String.fromCharCode.apply(null, o.subarray(i, i + 32768));
  return 'gz:' + btoa(s);
}
export async function decompacter(texte) {
  var js = texte.slice(3);
  if (texte.slice(0, 3) === 'gz:') {
    if (typeof DecompressionStream === 'undefined')
      throw new Error('Ce navigateur est trop ancien pour ouvrir cette carte : mets-le à jour.');
    var s = atob(js);
    var o = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
    js = new TextDecoder().decode(await passer(o, new DecompressionStream('gzip')));
  }
  var d = JSON.parse(js);
  return { srts: d.srts.map(depuisColonnes), logs: d.logs.map(depuisColonnes) };
}
