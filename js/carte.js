/* Page « Carte de couverture » (carte.html) : dépôt des fichiers d'une intervention, calcul, carte en 3D ou de dessus,
 * phases de vol, détail d'un point, cartes enregistrées et reliées aux debriefs. Calculs : couverture.js, calcul.js.
 * Dessin : scene.js. Enregistrement : cartes.js. Ce qui sort de l'appareil : les emprises des cartes vers l'IGN
 * (ign.js) et, si l'utilisateur est connecté, les cartes vers Supabase (cloud.js).
 * Adresses : #c=<carte> ouvre une carte enregistrée ; #debrief=<fiche> ouvre la carte de ce debrief, ou en prépare une. */
import {
  $,
  h,
  ic,
  toast,
  frDate,
  THEMES,
  lireTheme,
  appliquerTheme,
  garderTheme,
  suivreBandeau,
  lienEvitement
} from './util.js';
import { APP_VERSION } from './version.js';
import * as C from './couverture.js';
import * as ign from './ign.js';
import { parallele, arreter } from './calcul.js';
import { creerScene, coder } from './scene.js';
import * as K from './cartes.js';
import * as cloud from './cloud.js';
import * as store from './store.js';
import { ficheTitre, uid } from './model.js';
import { confirmButton } from './form.js';

// Durées cumulées par case : classes fixes, donc comparables d'une intervention à l'autre. Une seule teinte, du clair au foncé.
var DUREES = [
  { max: 2, l: 'moins de 2 s', c: [252, 214, 238] },
  { max: 5, l: '2 à 5 s', c: [244, 150, 208] },
  { max: 15, l: '5 à 15 s', c: [226, 78, 168] },
  { max: 60, l: '15 s à 1 min', c: [168, 22, 118] },
  { max: Infinity, l: 'plus de 1 min', c: [88, 0, 62] }
];
var ZOOMS = [
  { max: 7, l: 'moins de x7', c: [255, 233, 150] },
  { max: 15, l: 'x7 à x15', c: [250, 188, 60] },
  { max: 40, l: 'x15 à x40', c: [205, 122, 12] },
  { max: Infinity, l: 'plus de x40', c: [116, 58, 0] }
];
// Dégradé de la zone la moins regardée (bleu) à la plus regardée (rouge), étiré sur les durées de la carte affichée
var DEGRADE = [
  [30, 80, 220],
  [70, 185, 225],
  [255, 230, 90],
  [248, 140, 30],
  [215, 20, 25]
];
var COULEURS = { thermique: [230, 51, 42], zoom: [255, 212, 0], large: [42, 120, 214], inconnue: [235, 235, 235] };
var rgb = (c) => 'rgb(' + c.join(',') + ')';

var fichiers = { srts: [], logs: [], refus: [] };
var vols = [];
var reglage = {
  source: 'ecran',
  pixels: 1,
  fond: 'ortho',
  teinte: 'temps',
  phase: 'recherche',
  relief: true,
  intensite: 50
};
var cams = new Set(C.CAMERAS.map((c) => c.v)); // caméras cochées
var num = new Set(); // vols cochés
var criteres = new Set(C.CRITERES); // ce qu'il faut pour qu'une zone compte comme scannée
var res = null; // résultat du dernier calcul
var scene = null;
var point = null; // point touché
var essai = 0; // un nouveau calcul annule le précédent
var carte = null; // carte enregistrée affichée (cartes.js)
var pourFiche = null; // debrief auquel relier la prochaine carte (adresse #debrief=)
var questionnaire = null; // pour écrire le titre des fiches

var app = $('app');
var zones = {};
// Accueil de la page : dépôt et liste. Carte ouverte : l'atelier, carte d'un côté, lecture et réglages de l'autre.
var atelier = h('div', { id: 'atelier' });
var cote = h('div', { id: 'cote' });
['depot', 'liste', 'titre', 'etat', 'carte', 'lecture', 'vols', 'plus', 'lien'].forEach(function (k) {
  zones[k] = h('section', { id: 'z-' + k, class: 'zone', hidden: k !== 'depot' });
  if (k === 'depot' || k === 'liste') app.appendChild(zones[k]);
  else if (k === 'titre' || k === 'etat' || k === 'carte') atelier.appendChild(zones[k]);
  else cote.appendChild(zones[k]);
});
atelier.appendChild(cote);
app.appendChild(atelier);

/* ---------- Thème ---------- */

function applyTheme(t) {
  appliquerTheme(t);
  var b = $('themeBtn');
  b.setAttribute('data-theme-choix', t);
  b.setAttribute('aria-label', 'Thème ' + t + ', toucher pour changer');
  b.title = 'Thème : ' + t;
}
function initTheme() {
  var t = lireTheme();
  applyTheme(t);
  $('themeBtn').addEventListener('click', function () {
    t = THEMES[(THEMES.indexOf(t) + 1) % THEMES.length];
    garderTheme(t);
    applyTheme(t);
    toast('Thème ' + t);
  });
}

/* ---------- Petits composants ---------- */

/** Un seul choix possible : boutons accolés. Chaque option peut avoir une explication, affichée quand elle est choisie. */
function segments(nom, titre, options, get, set) {
  var aide = h('p', { class: 'choix-aide' });
  var boite = h('div', {
    class: 'choix' + (options.length > 3 ? ' n4' : ''),
    role: 'radiogroup',
    'aria-label': titre,
    id: 'f-' + nom
  });
  function dessiner() {
    boite.textContent = '';
    options.forEach(function (o) {
      var a = {
        type: 'button',
        role: 'radio',
        'aria-checked': get() === o.v ? 'true' : 'false',
        'data-v': String(o.v)
      };
      a.onclick = function () {
        if (get() === o.v) return;
        set(o.v);
        dessiner();
      };
      boite.appendChild(h('button', a, o.l));
      if (get() === o.v) aide.textContent = o.aide || '';
    });
    aide.hidden = !aide.textContent;
  }
  dessiner();
  return h('div', { class: 'f' }, titre ? h('p', { class: 'f-l' }, titre) : null, boite, aide);
}

/** Plusieurs choix possibles : une case à cocher par ligne. */
function coche(nom, valeur, ens, contenu, change) {
  var i = h('input', { type: 'checkbox', 'data-v': String(valeur), 'data-nom': nom });
  i.checked = ens.has(valeur);
  i.addEventListener('change', function () {
    if (i.checked) ens.add(valeur);
    else ens.delete(valeur);
    change();
  });
  return h('label', { class: 'coche' }, i, contenu);
}

function heure(t) {
  return new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
}
function jour(t) {
  return new Date(t).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
}
function pl(n, mot) {
  return n + ' ' + mot + (n > 1 ? 's' : '');
}
function duree(s) {
  s = Math.round(s);
  return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + String(s % 60).padStart(2, '0') + ' s' : '');
}
var pourcent = (x) => (x > 0 && x < 0.01 ? 'moins de 1' : Math.round(100 * x)) + ' %';
var minutes = (s) => (s < 60 ? Math.round(s) + ' s' : Math.round(s / 60) + ' min');

/* ---------- Dépôt des fichiers ---------- */

function depot() {
  var choisir = h('input', { type: 'file', id: 'fichiers', multiple: true, class: 'offscreen', tabindex: '-1' });
  var dossier = h('input', {
    type: 'file',
    id: 'dossier',
    webkitdirectory: true,
    class: 'offscreen',
    tabindex: '-1'
  });
  [choisir, dossier].forEach(function (i) {
    i.addEventListener('change', function () {
      recevoir([].slice.call(i.files)).then(function () {
        i.value = '';
      });
    });
  });
  var boite = h(
    'div',
    { class: 'depot' },
    h('h2', { class: 'page-t' }, 'Nouvelle carte'),
    h('p', { id: 'pourFiche', class: 'recu', hidden: true }),
    h(
      'p',
      null,
      'Choisis les fichiers SRT enregistrés par le drone, à côté des vidéos. Tous les vols de l’intervention ensemble.'
    ),
    h(
      'div',
      { class: 'grp long' },
      h(
        'button',
        { type: 'button', class: 'btn', id: 'btnFichiers', onclick: () => choisir.click() },
        'Choisir les fichiers'
      ),
      h(
        'button',
        { type: 'button', class: 'btn sec', id: 'btnDossier', onclick: () => dossier.click() },
        'Choisir un dossier'
      )
    ),
    choisir,
    dossier,
    h('div', { id: 'recu', role: 'status' }),
    h('p', { class: 'hint' }, 'En complément : les logs de vol en CSV (Airdata ou Open DroneLog).'),
    h(
      'p',
      { class: 'hint' },
      "Les vidéos ne sont pas lues. Trajectoire et orientation des caméras restent sur cet appareil, et vont dans la base partagée si tu es connecté. La zone de la carte est demandée à l'IGN."
    )
  );
  boite.addEventListener('dragover', function (e) {
    e.preventDefault();
    boite.classList.add('survol');
  });
  boite.addEventListener('dragleave', () => boite.classList.remove('survol'));
  boite.addEventListener('drop', function (e) {
    e.preventDefault();
    boite.classList.remove('survol');
    var entrees = [].slice
      .call(e.dataTransfer.items || [])
      .map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry())
      .filter(Boolean);
    if (!entrees.length) return recevoir([].slice.call(e.dataTransfer.files));
    Promise.all(entrees.map(parcourir)).then((l) => recevoir(l.flat()));
  });
  zones.depot.appendChild(boite);
}
async function parcourir(entree) {
  if (entree.isFile) {
    if (!/\.(srt|csv|txt)$/i.test(entree.name)) return [];
    return [await new Promise((ok, ko) => entree.file(ok, ko))];
  }
  var lecteur = entree.createReader();
  var out = [];
  for (;;) {
    var lot = await new Promise((ok, ko) => lecteur.readEntries(ok, ko));
    if (!lot.length) return out;
    for (var e of lot) out.push.apply(out, await parcourir(e));
  }
}

async function recevoir(liste) {
  var utiles = liste.filter((f) => /\.(srt|csv|txt)$/i.test(f.name));
  if (!utiles.length) return toast('Aucun fichier SRT ou CSV ici.');
  $('recu').textContent = 'Lecture de ' + pl(utiles.length, 'fichier') + '...';
  fichiers.refus = [];
  for (var f of utiles) {
    try {
      if (/\.txt$/i.test(f.name))
        throw new Error(
          "log DJI d'origine, chiffré : exporte le vol en CSV depuis Open DroneLog ou Airdata, et dépose ce CSV"
        );
      var srt = /\.srt$/i.test(f.name);
      var lot = srt ? fichiers.srts : fichiers.logs;
      var lu = srt ? C.lireSrt(await f.text(), f.name) : C.lireLog(await f.text(), f.name);
      // Même fichier déposé deux fois : même nom et même instant de départ
      if (!lot.some((x) => x.nom === lu.nom && x.mesures[0].t === lu.mesures[0].t)) lot.push(lu);
    } catch (e) {
      fichiers.refus.push(f.name + ' : ' + e.message + '. Fichier ignoré.');
    }
  }
  carte = null;
  res = null;
  essai += 1;
  arreter();
  preparerVols();
  masquer(['titre', 'etat', 'carte', 'lecture', 'lien', 'vols', 'plus']);
  recapituler();
}

/** Constitue les vols à partir des fichiers lus, avec leur phase de recherche automatique. */
function preparerVols() {
  vols = C.constituerVols(fichiers.srts, fichiers.logs);
  vols.forEach(function (v) {
    var p = C.recherche(v);
    v.auto = p;
    v.phase = { debut: p.debut, fin: p.fin };
    v.trajet = C.trajet(v);
  });
  reglage.phase = 'recherche';
  criteres = new Set(C.CRITERES);
  num = new Set(vols.map((v) => v.numero));
  var s = fichiers.srts.some((x) => x.suffixe === 'S');
  reglage.source = s || !fichiers.srts.length ? 'ecran' : 'enregistre';
}
/** Choix du pilote gardés avec la carte : bornes, zone de vol, partie des vols à compter, critères. */
function reprendre(c) {
  K.appliquerPhases(vols, c.phases);
  K.appliquerZone(vols, c.zone);
  if (c.criteres) criteres = new Set(c.criteres);
  reglage.phase = c.compter === 'tout' || (c.compter === 'zone' && c.zone) ? c.compter : 'recherche';
}
function masquer(liste) {
  liste.forEach((k) => (zones[k].hidden = true));
}

function recapituler() {
  var r = $('recu');
  r.textContent = '';
  // Un seul bouton principal : « Voir la carte » dès que des vols sont lus
  $('btnFichiers').classList.toggle('sec', vols.length > 0);
  var avis = fichiers.refus.slice();
  vols.forEach(function (v) {
    var e = C.ecartHorloge(v);
    if (e > 60)
      avis.push(
        'Vol ' +
          v.numero +
          ' : les SRT et le log de vol sont décalés de ' +
          Math.round(e) +
          " m en moyenne. L'heure de la radiocommande est peut-être fausse."
      );
  });
  if (vols.length) {
    r.appendChild(
      h(
        'p',
        { class: 'recu' },
        h('strong', null, pl(vols.length, 'vol') + ' le ' + jour(vols[0].debut)),
        ' : ' + vols.map((v) => heure(v.debut) + ' à ' + heure(v.fin)).join(', ')
      )
    );
    r.appendChild(
      h('button', { type: 'button', class: 'btn big wide', id: 'calculer', onclick: voirNouvelle }, 'Voir la carte')
    );
  } else r.appendChild(h('p', { class: 'recu' }, 'Aucun vol lisible dans ces fichiers.'));
  avis.forEach((a) => r.appendChild(h('p', { class: 'avis' }, a)));
}

/* ---------- Cartes enregistrées ---------- */

/** « Voir la carte » sur des fichiers fraîchement choisis. Si l'intervention est déjà enregistrée, ses fichiers sont
 * complétés au lieu de créer une deuxième carte. */
async function voirNouvelle() {
  zones.depot.hidden = zones.liste.hidden = true;
  try {
    var toutes = await K.lister();
    carte = K.memeIntervention(toutes, vols) || null;
    var ajout = true;
    if (carte) {
      ajout = await completer(carte);
      preparerVols();
      reprendre(carte);
    } else carte = K.nouvelle(vols, null);
    if (pourFiche && !carte.debrief_id) carte.debrief_id = pourFiche;
    if (ajout) {
      carte.vols = vols.map((v) => ({ debut: v.debut, fin: v.fin }));
      carte.jour = K.jourParis(vols[0].debut);
      carte.donnees_id = uid();
      await K.ecrireDonnees({
        carte_id: carte.carte_id,
        id: carte.donnees_id,
        texte: await K.compacter(fichiers),
        envoye: false
      });
    }
    await enregistrerCarte();
    history.replaceState(null, '', '#c=' + encodeURIComponent(carte.carte_id));
  } catch (e) {
    // La carte reste consultable même si l'appareil refuse de l'enregistrer (navigation privée, mémoire pleine)
    carte = null;
    toast("Carte non enregistrée : l'appareil n'a pas accepté l'écriture.");
  }
  calculer();
}
/** Ajoute aux fichiers choisis ceux déjà enregistrés avec la carte. Rend false s'il n'y a rien de neuf. */
async function completer(c) {
  var texte;
  try {
    texte = await cloud.donneesCarte(c);
  } catch (e) {
    return true; // trajectoires introuvables : celles qui viennent d'être choisies les remplacent
  }
  var avant = await K.decompacter(texte);
  var neuf = false;
  ['srts', 'logs'].forEach(function (k) {
    var ajoutes = fichiers[k].filter(
      (f) => !avant[k].some((a) => a.nom === f.nom && a.mesures[0].t === f.mesures[0].t)
    );
    if (ajoutes.length) neuf = true;
    fichiers[k] = avant[k].concat(ajoutes);
  });
  return neuf;
}

function enregistrerCarte() {
  carte.maj = new Date().toISOString();
  return K.ecrire(carte).then(function () {
    synchroniser(1500);
  });
}

var synchro = { minuteur: 0, texte: '', erreur: false };
function synchroniser(delai) {
  clearTimeout(synchro.minuteur);
  if (!cloud.configured() || !cloud.signedIn()) {
    synchro.texte = '';
    return etatSynchro();
  }
  synchro.minuteur = setTimeout(function () {
    if (navigator.onLine === false) return etatSynchro('Hors ligne : la carte partira au retour du réseau.');
    etatSynchro('Synchronisation...');
    cloud.sync().then(
      function (r) {
        var c = r.cartes || {};
        etatSynchro(c.erreur || 'Synchronisée à ' + heure(Date.now()) + ' avec les membres.', !!c.erreur);
        if (!zones.liste.hidden && c.ids && c.ids.length) dessinerListe();
        // Carte affichée modifiée ailleurs (titre, debrief relié) : le bandeau suit
        if (carte && c.ids && c.ids.indexOf(carte.carte_id) >= 0)
          K.lire(carte.carte_id).then(function (n) {
            if (!n) return;
            carte = n;
            bandeau();
            lier();
          });
      },
      (e) => etatSynchro(e.message, true)
    );
  }, delai);
}
function etatSynchro(texte, erreur) {
  if (texte !== undefined) {
    synchro.texte = texte;
    synchro.erreur = !!erreur;
  }
  document.querySelectorAll('.etat-synchro').forEach(function (p) {
    p.textContent = '';
    p.classList.toggle('err', synchro.erreur);
    if (cloud.configured() && cloud.signedIn()) p.textContent = synchro.texte || 'Enregistrée sur cet appareil.';
    else {
      p.appendChild(document.createTextNode('Sur cet appareil seulement. '));
      p.appendChild(h('a', { href: './#/compte' }, 'Se connecter'));
    }
  });
}
window.addEventListener('online', () => synchroniser(500));

function titreCarte(c) {
  return c.titre || 'Carte du ' + frDate(c.jour);
}
function titreFiche(f) {
  return questionnaire ? ficheTitre(questionnaire, f) : 'Debrief du ' + frDate(f.answers.date);
}

function dessinerListe() {
  return Promise.all([K.lister(), store.all()]).then(
    function (x) {
      var z = zones.liste;
      z.textContent = '';
      z.hidden = !x[0].length;
      if (!x[0].length) return;
      z.appendChild(h('h2', { class: 'sec-t' }, 'Mes cartes'));
      z.appendChild(
        h(
          'ul',
          { class: 'list', id: 'cartes' },
          x[0].map(function (c) {
            var f = x[1].find((y) => y.debrief_id === c.debrief_id);
            return h(
              'li',
              { class: 'card', 'data-id': c.carte_id },
              h('strong', { class: 'card-t' }, titreCarte(c)),
              h(
                'p',
                { class: 'card-m' },
                (c.titre ? [frDate(c.jour)] : [])
                  .concat([pl(c.vols.length, 'vol'), c.vols.map((v) => heure(v.debut)).join(', ')])
                  .join(' · ')
              ),
              h('p', { class: 'card-m' }, f ? 'Debrief : ' + titreFiche(f) : 'Pas reliée à un debrief'),
              h(
                'div',
                { class: 'card-a' },
                h(
                  'div',
                  { class: 'grp' },
                  h(
                    'a',
                    { class: 'btn sec', href: '#c=' + encodeURIComponent(c.carte_id), 'data-act': 'ouvrir' },
                    'Ouvrir'
                  )
                ),
                confirmButton(
                  'Supprimer',
                  'Supprimer définitivement',
                  function () {
                    K.supprimer(c.carte_id).then(function () {
                      toast('Carte supprimée');
                      synchroniser(0);
                      dessinerListe();
                    });
                  },
                  null,
                  {
                    icone: 'corbeille',
                    detail: () =>
                      cloud.configured() && cloud.signedIn()
                        ? 'Cette carte sera supprimée sur tous les appareils.'
                        : 'Cette carte sera supprimée de cet appareil.'
                  }
                )
              )
            );
          })
        )
      );
      z.appendChild(h('p', { class: 'hint etat-synchro' }));
      etatSynchro();
    },
    () => (zones.liste.hidden = true)
  );
}

/** Écran d'accueil de la page : nouvelle carte, puis cartes enregistrées. */
function accueil(ficheId) {
  essai += 1;
  arreter();
  carte = null;
  res = null;
  if (scene) scene.detruire();
  scene = null;
  zones.carte.textContent = '';
  fichiers = { srts: [], logs: [], refus: [] };
  vols = [];
  $('recu').textContent = '';
  $('btnFichiers').classList.remove('sec');
  masquer(['titre', 'etat', 'carte', 'lecture', 'lien', 'vols', 'plus']);
  zones.depot.hidden = false;
  pourFiche = ficheId || null;
  $('pourFiche').hidden = true;
  if (pourFiche)
    store.get(pourFiche).then(function (f) {
      if (!f) return void (pourFiche = null);
      $('pourFiche').textContent = 'Pour le debrief : ' + titreFiche(f);
      $('pourFiche').hidden = false;
    });
  window.scrollTo(0, 0);
  return dessinerListe();
}

/** Ouvre une carte enregistrée. */
async function ouvrirCarte(id) {
  essai += 1;
  var no = essai;
  var c = await K.lire(id);
  if (!c && cloud.signedIn()) {
    // Lien reçu avant la première synchronisation de cet appareil
    avancer('Recherche de la carte...');
    await cloud.sync().catch(() => null);
    c = await K.lire(id);
  }
  if (no !== essai) return;
  if (!c) {
    history.replaceState(null, '', location.pathname);
    await accueil();
    return toast("Cette carte n'est pas sur cet appareil.");
  }
  carte = c;
  zones.depot.hidden = zones.liste.hidden = true;
  masquer(['carte', 'lecture', 'lien', 'vols', 'plus']);
  bandeau();
  try {
    avancer('Ouverture de la carte...');
    fichiers = Object.assign({ refus: [] }, await K.decompacter(await cloud.donneesCarte(c)));
  } catch (e) {
    if (no === essai) avancer(e.message, 0, true, () => ouvrirCarte(id));
    return;
  }
  if (no !== essai) return;
  preparerVols();
  reprendre(c);
  calculer();
}

function lireAdresse() {
  var m = /^#(c|debrief)=(.+)$/.exec(location.hash);
  if (!m) return accueil();
  var id = decodeURIComponent(m[2]);
  if (m[1] === 'c') return carte && carte.carte_id === id ? null : ouvrirCarte(id);
  return K.lister()
    .catch(() => [])
    .then(function (l) {
      var c = l.find((x) => x.debrief_id === id);
      if (!c) return accueil(id);
      history.replaceState(null, '', '#c=' + encodeURIComponent(c.carte_id));
      return ouvrirCarte(c.carte_id);
    });
}
window.addEventListener('hashchange', lireAdresse);

/** Au-dessus de la carte : retour à la liste et nom de la carte. */
function bandeau() {
  var z = zones.titre;
  z.textContent = '';
  z.hidden = false;
  z.appendChild(
    h(
      'div',
      { class: 'bandeau' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn ter retour',
          id: 'toutes',
          onclick: () => (history.pushState(null, '', location.pathname), accueil())
        },
        ic('back'),
        'Mes cartes'
      ),
      h('h2', { class: 'page-t', id: 'nomCarte' }, carte ? titreCarte(carte) : 'Carte non enregistrée')
    )
  );
}

/** Choix du debrief à relier : boutons radio quand il y en a peu, liste déroulante au-delà. */
var RADIOS_MAX = 5;
function choixDebrief(possibles, courant) {
  var attrs = { id: 'choixDebrief', 'aria-label': 'Debrief à relier' };
  if (possibles.length > RADIOS_MAX) {
    var liste = h(
      'select',
      attrs,
      possibles.map((p) =>
        h(
          'option',
          { value: p.fiche.debrief_id },
          (p.memeJour ? 'Même jour : ' : '') + titreFiche(p.fiche) + (p.prise ? ' (a déjà une carte)' : '')
        )
      )
    );
    liste.value = courant;
    return { el: liste, valeur: () => liste.value };
  }
  var groupe = h(
    'div',
    Object.assign({ class: 'coches debriefs', role: 'radiogroup' }, attrs),
    possibles.map(function (p) {
      var i = h('input', { type: 'radio', name: 'choixDebrief', value: p.fiche.debrief_id });
      i.checked = p.fiche.debrief_id === courant;
      return h(
        'label',
        { class: 'coche' },
        i,
        h(
          'span',
          null,
          h('strong', null, titreFiche(p.fiche)),
          p.memeJour ? h('small', null, 'Même jour') : null,
          p.prise ? h('small', null, 'a déjà une carte') : null
        )
      );
    })
  );
  return { el: groupe, valeur: () => groupe.querySelector('input:checked').value };
}

/** Sous la carte : le debrief relié, ou le choix du debrief, et le nom de la carte. */
function lier(choisir) {
  var z = zones.lien;
  z.hidden = !carte;
  if (!carte) return;
  Promise.all([store.all(), K.lister()]).then(function (x) {
    z.textContent = '';
    var f = x[0].find((y) => y.debrief_id === carte.debrief_id);
    var q = h('div', { class: 'q' });
    var boite = h('div', { class: 'f' });
    var nommer = h('div', { class: 'f' });
    q.appendChild(boite);
    q.appendChild(nommer);
    z.appendChild(q);
    boite.appendChild(h('p', { class: 'f-l' }, 'Debrief de cette intervention'));
    function relier(id) {
      carte.debrief_id = id;
      enregistrerCarte().then(function () {
        toast(id ? 'Carte reliée au debrief' : 'Carte détachée du debrief');
        lier();
      });
    }
    if (f && !choisir) {
      boite.appendChild(h('p', { id: 'debriefRelie', class: 'reliee' }, h('strong', null, titreFiche(f))));
      boite.appendChild(
        h(
          'div',
          { class: 'grp' },
          h(
            'a',
            { class: 'btn sec', id: 'versDebrief', href: './#/f/' + encodeURIComponent(f.debrief_id) + '/voir' },
            'Ouvrir le debrief'
          ),
          h('button', { type: 'button', class: 'btn sec', id: 'changer', onclick: () => lier(true) }, 'Changer')
        )
      );
    } else if (!x[0].length)
      boite.appendChild(
        h('p', { class: 'hint' }, 'Aucun debrief sur cet appareil. Crée-le dans l’appli, puis reviens le relier ici.')
      );
    else {
      var possibles = K.fichesPossibles(x[0], x[1], carte);
      var choix = choixDebrief(possibles, f ? carte.debrief_id : possibles[0].fiche.debrief_id);
      boite.appendChild(
        h(
          'p',
          { class: 'hint' },
          possibles[0].memeJour
            ? 'Un debrief du même jour existe.'
            : 'Aucun debrief du même jour : vérifie la date, ou crée la fiche.'
        )
      );
      boite.appendChild(choix.el);
      boite.appendChild(
        h(
          'div',
          { class: 'grp' },
          h(
            'button',
            { type: 'button', class: 'btn', id: 'relier', onclick: () => relier(choix.valeur()) },
            'Relier le debrief'
          ),
          f
            ? h('button', { type: 'button', class: 'btn sec', id: 'detacher', onclick: () => relier(null) }, 'Détacher')
            : null
        )
      );
    }
    var nom = h('input', {
      type: 'text',
      id: 'titreCarte',
      value: carte.titre,
      placeholder: 'Carte du ' + frDate(carte.jour),
      autocomplete: 'off',
      maxlength: '80'
    });
    nom.addEventListener('change', function () {
      carte.titre = nom.value.trim().replace(/[\u2013\u2014]/g, '-');
      nom.value = carte.titre;
      $('nomCarte').textContent = titreCarte(carte);
      enregistrerCarte();
    });
    nommer.appendChild(h('label', { class: 'f-l', for: 'titreCarte' }, 'Nom de la carte'));
    nommer.appendChild(nom);
    nommer.appendChild(h('p', { class: 'hint etat-synchro' }));
    etatSynchro();
  });
}

/** Bornes déplacées, zone entourée, partie des vols à compter et critères : gardés avec la carte. */
function garderChoix() {
  if (!carte) return;
  var n = {
    phases: K.phasesModifiees(vols),
    zone: K.zoneDe(vols),
    compter: reglage.phase,
    criteres: C.CRITERES.filter((k) => criteres.has(k))
  };
  var a = {
    phases: carte.phases || [],
    zone: carte.zone || null,
    compter: carte.compter || 'recherche',
    criteres: carte.criteres || C.CRITERES
  };
  if (JSON.stringify(n) === JSON.stringify(a)) return;
  Object.assign(carte, n);
  enregistrerCarte();
}

/* ---------- Calcul ---------- */

/** Étape en cours, avec sa part faite si elle est connue. erreur : étape manquée ; reprendre : relance proposée. */
function avancer(texte, part, erreur, relancer) {
  zones.etat.hidden = false;
  var m = zones.etat.querySelector('.msg');
  if (!m) {
    zones.etat.appendChild(
      h(
        'div',
        { class: 'etat', role: 'status' },
        h('p', { class: 'msg' }),
        h('progress', { class: 'jauge', max: '1' }),
        h('div', { class: 'grp' })
      )
    );
    m = zones.etat.querySelector('.msg');
  }
  m.textContent = texte;
  m.classList.toggle('err', !!erreur);
  var j = zones.etat.querySelector('progress');
  j.hidden = !!erreur;
  var bas = zones.etat.querySelector('.grp');
  bas.textContent = '';
  bas.hidden = !relancer;
  if (relancer)
    bas.appendChild(h('button', { type: 'button', class: 'btn', id: 'reessayer', onclick: relancer }, 'Réessayer'));
  if (part === undefined) j.removeAttribute('value');
  else j.value = part;
}

function cadre(points, marge) {
  var b = [Infinity, Infinity, -Infinity, -Infinity];
  points.forEach(function (p) {
    b = [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)];
  });
  return [b[0] - marge, b[1] - marge, b[2] + marge, b[3] + marge];
}

/** Moments d'un vol à compter : [[début, fin], ...]. */
function momentsDe(v) {
  if (reglage.phase === 'tout') return [[v.debut, v.fin]];
  if (reglage.phase === 'zone' && v.zone) return v.zone;
  return [[v.phase.debut, v.phase.fin]];
}
var pendant = (moments, t) => moments.some((m) => t >= m[0] && t <= m[1]);
function retenus(liste) {
  var p = {};
  vols.forEach((v) => (p[v.numero] = momentsDe(v)));
  return liste.filter((r) => pendant(p[r.vol], r.t));
}

/** Calcul complet : relief de toute la zone que les vols ont pu voir, puis cumul de la phase choisie. */
async function calculer() {
  var no = (essai += 1);
  var pixels = reglage.pixels;
  try {
    avancer('Lecture des orientations de caméra...');
    var liste = C.regards(vols, reglage.source).filter((r) => r.dt > 0);
    if (!liste.length) throw new Error('Aucune image à montrer avec ce réglage.');
    var p = ign.plan(liste[0].lat, liste[0].lon);
    var decos = vols.filter((v) => v.deco).map((v) => p.repere(v.deco.lat, v.deco.lon));
    var pts = liste.map((r) => p.repere(r.lat, r.lon)).concat(decos);
    var loin = liste.reduce((m, r) => Math.max(m, C.portee(C.optique(r.cam, r.f), pixels)), 100);

    // Premier passage grossier sur toute la zone possible : il donne l'emprise réellement vue, relue ensuite en détail
    var telecharger = (texte) => (part) => no === essai && (avancer(texte, part), true);
    var t1 = "Téléchargement du relief de la zone (LiDAR de l'IGN)...";
    avancer(t1);
    var g1 = await ign.relief(p, cadre(pts, loin), 8, 500, telecharger(t1));
    if (!g1 || no !== essai) return;
    var saut = Math.max(1, Math.floor(liste.length / 400));
    var pl1 = C.placer(g1, p.repere, vols, liste).filter((x, i) => i % saut === 0);
    var c1 = await C.cumuler(g1, pl1, pixels, () => no === essai);
    if (!c1 || no !== essai) return;
    var vus = [];
    c1.couches.forEach(function (c) {
      for (var i = 0; i < c.temps.length; i++)
        if (c.temps[i]) vus.push({ x: g1.x0 + (i % g1.w) * g1.pas, y: g1.y1 - Math.floor(i / g1.w) * g1.pas });
    });
    var t2 = "Téléchargement du relief détaillé (LiDAR de l'IGN)...";
    avancer(t2, 0);
    var g = await ign.relief(p, cadre(vus.concat(pts), 6 * g1.pas), 1, 1600, telecharger(t2));
    if (!g || no !== essai) return;
    var r = { p: p, g: g, places: C.placer(g, p.repere, vols, liste), pixels: pixels, source: reglage.source };
    C.evaluer(g, vols, r.places);
    r.camsPresentes = C.CAMERAS.filter((c) => liste.some((x) => x.cam === c.v));
    if (!(await cumul(r, no))) return;
    montrer(r);
  } catch (e) {
    if (no === essai) avancer(e.message, 0, true, calculer);
  }
}

/** Cumul des regards de la phase choisie qui remplissent les critères, sur un relief déjà chargé. */
async function cumul(r, no) {
  var phase = retenusPlaces(r.places);
  var actifs = phase.filter((p) => scanne(p.r));
  var max = criteres.has('distance') ? C.SEUILS.distance : 0;
  var c = await parallele(
    r.g,
    actifs,
    r.pixels,
    function (f) {
      if (no === essai) avancer('Projection de la caméra sur le relief...', f);
    },
    max
  );
  if (no !== essai) return false;
  Object.assign(r, { cumul: c, phase: phase, actifs: actifs, max: max });
  zones.etat.hidden = true;
  return true;
}
/** Ce regard remplit-il les critères cochés ? La distance se juge ensuite, case par case. */
function scanne(r) {
  return !r.manque.some((k) => criteres.has(k));
}
function retenusPlaces(places) {
  var ok = new Set(retenus(places.map((p) => p.r)));
  return places.filter((p) => ok.has(p.r));
}

/** Après un changement de phase : même relief, nouveau cumul. */
var retard = 0;
function recumuler(recadrer) {
  garderChoix();
  clearTimeout(retard);
  retard = setTimeout(async function () {
    if (!res) return;
    var no = (essai += 1);
    try {
      if (!(await cumul(res, no))) return;
      tracer();
      composer();
      // Jamais pendant un tracé : la vue bougerait sous le doigt
      if (recadrer === true && !document.querySelector('.calque')) scene.cadrer(emprise());
      $('toile').dataset.calculs = String(Number($('toile').dataset.calculs || 0) + 1);
      if (point) detail(point.x, point.y);
    } catch (e) {
      if (no === essai) avancer(e.message, 0, true);
    }
  }, 350);
}

/* ---------- Carte ---------- */

function montrer(r) {
  var avant = scene && scene.etat();
  if (scene) scene.detruire();
  res = r;
  point = null;
  zones.depot.hidden = zones.liste.hidden = true;
  bandeau();
  lier();
  zones.carte.textContent = '';
  zones.lecture.textContent = '';
  zones.carte.hidden = zones.lecture.hidden = zones.vols.hidden = zones.plus.hidden = false;
  var toile = h('canvas', {
    id: 'toile',
    tabindex: '0',
    'aria-label':
      'Carte des zones regardées. Flèches pour se déplacer, plus et moins pour zoomer, Entrée pour interroger le centre.'
  });
  var bouton = (id, titre, texte, f) =>
    h('button', { type: 'button', id: id, class: 'rond', 'aria-label': titre, title: titre, onclick: f }, texte);
  var doigt = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  var b3 = bouton('btn3d', 'Changer de vue', '', function () {
    reglage.relief = !reglage.relief;
    scene.relief(reglage.relief);
    nommer();
  });
  function nommer() {
    b3.textContent = reglage.relief ? '2D' : '3D';
    b3.setAttribute('aria-label', reglage.relief ? 'Voir de dessus' : 'Voir en 3D');
    b3.title = b3.getAttribute('aria-label');
    $('gestes').textContent =
      (doigt ? 'Deux doigts : zoomer' : 'Molette : zoomer') +
      (reglage.relief ? (doigt ? ', tourner, incliner.' : '. Clic droit : tourner, incliner.') : '.');
  }
  var intensite = h('input', {
    type: 'range',
    class: 'curseur',
    id: 'intensite',
    min: '0',
    max: '90',
    step: '5',
    value: String(reglage.intensite)
  });
  var remplir = () => intensite.style.setProperty('--part', (Number(intensite.value) / 90) * 100 + '%');
  remplir();
  intensite.addEventListener('input', function () {
    remplir();
    reglage.intensite = Number(intensite.value);
    scene.intensite(reglage.intensite / 100);
  });
  zones.carte.appendChild(
    h(
      'div',
      { class: 'vue' },
      toile,
      h('div', { id: 'reperes' }),
      h(
        'div',
        { class: 'outils' },
        b3,
        bouton('btnPlus', 'Agrandir', ic('plus'), () => scene.zoomer(1.6)),
        bouton('btnMoins', 'Réduire', ic('minus'), () => scene.zoomer(1 / 1.6)),
        bouton('btnNord', 'Nord en haut', 'N', () => scene.nord())
      ),
      h('button', { type: 'button', class: 'btn sec sur-carte', id: 'btnZone', onclick: entourer }, 'Entourer la zone'),
      h(
        'div',
        { class: 'bas' },
        h('ul', { class: 'legende', id: 'legende', role: 'list' }),
        h('span', { class: 'source' }, '© IGN')
      )
    )
  );
  // Sous la légende, en clair : ce que la couleur ne dit pas
  zones.lecture.appendChild(
    h(
      'div',
      { class: 'lecture' },
      h(
        'p',
        { class: 'limite' },
        'Une zone colorée a été vue par la caméra, pas écartée : en forêt, elle a pu ne voir que la cime des arbres.'
      ),
      h('p', null, 'Touche un point de la carte pour savoir quand tu l’as regardé.'),
      h('p', { class: 'hint', id: 'gestes' })
    )
  );
  zones.lecture.appendChild(h('div', { id: 'detail', 'aria-live': 'polite' }));
  zones.lecture.appendChild(blocCriteres());
  zones.lecture.appendChild(
    h(
      'div',
      { class: 'q' },
      segments(
        'teinte',
        'Que montrent les couleurs ?',
        [
          { v: 'temps', l: 'Durée', aide: 'Combien de temps chaque zone a été regardée.' },
          {
            v: 'degrade',
            l: 'Dégradé',
            aide: "Du bleu, les zones les moins regardées, au rouge, les plus regardées. Les durées de toutes les caméras cochées s'additionnent. L'échelle s'adapte à cette carte : pour comparer deux interventions, prends «\u00a0Durée\u00a0»."
          },
          { v: 'camera', l: 'Caméra', aide: 'La caméra qui a regardé chaque zone le plus longtemps.' },
          {
            v: 'zoom',
            l: 'Zoom',
            aide: 'Le plus fort grossissement utilisé sur chaque zone. Zones vues au zoom seulement.'
          }
        ],
        () => reglage.teinte,
        (v) => ((reglage.teinte = v), composer())
      ),
      h(
        'div',
        { class: 'f' },
        h('p', { class: 'f-l' }, 'Caméras à afficher'),
        h('div', { id: 'cams', class: 'coches' })
      ),
      h('div', { class: 'f' }, h('label', { class: 'f-l', for: 'intensite' }, 'Intensité des couleurs'), intensite)
    )
  );
  try {
    scene = creerScene(toile, res.g, { vue: nette, dessin: placerReperes, clic: detail });
  } catch (e) {
    scene = null;
  }
  if (!scene) {
    zones.carte.textContent = '';
    masquer(['lecture', 'vols', 'plus']);
    zones.carte.appendChild(
      h(
        'p',
        { class: 'avis' },
        'Ce navigateur ne sait pas afficher la carte (WebGL 2 absent). Essaie avec Chrome à jour.'
      )
    );
    return;
  }
  nommer();
  scene.dimensionner();
  scene.etat({ plat: !reglage.relief });
  scene.intensite(reglage.intensite / 100);
  tracer();
  composer();
  if (avant) scene.etat(avant);
  else scene.cadrer(emprise());
  fondEntier();
  dessinerVols();
  options();
  $('toile').scrollIntoView({ block: 'center' });
}
window.addEventListener('resize', function () {
  if (scene && !zones.carte.hidden) {
    scene.dimensionner();
    nette();
  }
});

/** Ce qu'il faut pour qu'une zone compte comme scannée : une case par critère, avec la part du temps qu'il écarte. */
var TEXTES = {
  vitesse: ['Drone lent', 'moins de ' + C.SEUILS.vitesse + ' m/s'],
  arrets: ['Arrêts réguliers', "un arrêt d'au moins 3 s dans la minute d'avant ou d'après"],
  cameras: ['Caméras alternées', "au moins deux parmi grand angle, thermique et zoom, à moins d'une minute"],
  sol: ['Drone près du sol', 'moins de ' + C.SEUILS.sol + ' m au-dessus du terrain survolé'],
  distance: ['Terrain proche', 'moins de ' + C.SEUILS.distance + ' m entre la caméra et la zone vue']
};
function blocCriteres() {
  return h(
    'div',
    { class: 'q' },
    h(
      'div',
      { class: 'f' },
      h('p', { class: 'f-l' }, 'Quand une zone compte-t-elle comme scannée ?'),
      h(
        'div',
        { id: 'criteres', class: 'coches criteres' },
        C.CRITERES.map((k) =>
          coche(
            'critere',
            k,
            criteres,
            h(
              'span',
              null,
              h('strong', null, TEXTES[k][0]),
              h('small', { class: 'part', id: 'part-' + k }),
              h('small', null, TEXTES[k][1])
            ),
            function () {
              dessinerVols();
              recumuler();
            }
          )
        )
      ),
      h('p', { class: 'choix-aide', id: 'compte', role: 'status' })
    )
  );
}
/** Sans SRT du flux Screen, l'alternance des caméras ne peut pas être vérifiée. */
var ecranConnu = () => fichiers.srts.some((s) => s.suffixe === 'S');
/** Part du temps de vol comptée, et part écartée par chaque critère pris seul. */
function parts() {
  var l = res.phase.filter((p) => num.has(p.r.vol));
  var somme = (f) => l.reduce((s, p) => s + (f(p.r) ? p.r.dt : 0), 0);
  var tout = somme(() => true);
  C.CRITERES.forEach(function (k) {
    var e = $('part-' + k);
    if (k === 'distance' || !tout) return void (e.textContent = '');
    e.textContent =
      k === 'cameras' && !ecranConnu()
        ? 'non vérifié, faute de SRT du flux Screen (fichier _S)'
        : 'écarte ' + pourcent(somme((r) => r.manque.indexOf(k) >= 0) / tout);
    e.classList.toggle('long', k === 'cameras' && !ecranConnu());
  });
  var garde = tout ? somme(scanne) / tout : 0;
  $('compte').textContent = !tout
    ? ''
    : !garde
      ? 'Aucun moment ne remplit tous ces critères : la carte est vide. Décoche celui qui écarte le plus.'
      : 'Compté : ' +
        pourcent(garde) +
        " du temps de vol retenu. Tout décocher montre tout ce qui est passé à l'image.";
}

/** Cadrage de départ : là où l'essentiel du temps a été passé. Un coup d'oeil au loin ne doit pas tout rapetisser. */
function emprise() {
  var g = res.g;
  var col = new Float64Array(g.w);
  var lig = new Float64Array(g.h);
  res.cumul.couches.forEach(function (c) {
    for (var j = 0; j < g.h; j += 2)
      for (var i = 0; i < g.w; i += 2) {
        var t = c.temps[j * g.w + i];
        col[i] += t;
        lig[j] += t;
      }
  });
  function bornes(l) {
    var tot = l.reduce((a, b) => a + b, 0);
    if (!tot) return [0, l.length];
    var s = 0;
    var a = -1;
    for (var i = 0; i < l.length; i++) {
      s += l[i];
      if (a < 0 && s > 0.04 * tot) a = i;
      if (s > 0.96 * tot) return [a, i];
    }
    return [a, l.length];
  }
  var x = bornes(col);
  var y = bornes(lig);
  return [g.x0 + x[0] * g.pas, g.y1 - y[1] * g.pas, g.x0 + x[1] * g.pas, g.y1 - y[0] * g.pas];
}

/** Photo de toute la zone, en fond ; la partie regardée de près est ensuite rechargée en pleine résolution. */
function fondEntier() {
  var g = res.g;
  var r = res;
  var f = reglage.fond;
  scene.detail(null, null);
  derniere = null;
  var l = g.w * g.pas;
  var hh = g.h * g.pas;
  ign.image(f, res.p, [g.x0, g.y1 - hh, g.x0 + l, g.y1], Math.max(l, hh) / 1500).then(
    function (r2) {
      if (r !== res || f !== reglage.fond) return;
      scene.fond(r2.img, r2.b);
      $('toile').dataset.fond = f;
      nette();
    },
    (err) => toast(err.message)
  );
}
var demande = null;
var derniere = null;
function nette() {
  if (!scene || !res || !$('toile').dataset.fond) return;
  var b = scene.zoneNette();
  var l = b[2] - b[0];
  var hh = b[3] - b[1];
  if (!(l > 5 && hh > 5)) return;
  // Vue presque inchangée : la photo déjà chargée suffit
  if (derniere && derniere.every((v, i) => Math.abs(v - b[i]) < 0.04 * Math.max(l, hh))) return;
  if (demande) demande.abort();
  var a = (demande = new AbortController());
  var t = $('toile');
  // Un point de photo par pixel d'écran, dans la limite de ce que l'IGN publie (20 cm)
  var s = scene;
  ign.image(reglage.fond, res.p, b, Math.max(l / t.width, hh / t.height), a.signal).then(
    function (r) {
      if (a.signal.aborted || s !== scene) return;
      derniere = b;
      s.detail(r.img, r.b);
      t.dataset.net = String(Number(t.dataset.net || 0) + 1);
    },
    function (err) {
      if (err.name !== 'AbortError') toast(err.message);
    }
  );
}

/** Refait la couche colorée pour les caméras et les vols cochés. */
function composer() {
  var g = res.g;
  var n = g.w * g.h;
  var actives = res.cumul.couches.filter((c) => cams.has(c.cam) && num.has(c.vol));
  var px = new Uint8Array(n * 4);
  var classes = classesAffichees();
  var parCamera = reglage.teinte === 'camera';
  var degrade = reglage.teinte === 'degrade';
  var i;
  if (parCamera) {
    var ordre = C.CAMERAS.map((c) => c.v);
    var tot = ordre.map((v) => {
      var l = actives.filter((c) => c.cam === v);
      if (!l.length) return null;
      var t = new Float32Array(n);
      l.forEach((c) => {
        for (var q = 0; q < n; q++) t[q] += c.temps[q];
      });
      return t;
    });
    for (i = 0; i < n; i++) {
      var m = 0;
      var qui = -1;
      for (var k = 0; k < 4; k++)
        if (tot[k] && tot[k][i] > m) {
          m = tot[k][i];
          qui = k;
        }
      if (qui >= 0) px[4 * i + qui] = 255;
    }
    scene.zones(
      px,
      ordre.map((v) => COULEURS[v]),
      null,
      'camera'
    );
  } else {
    var val = new Float32Array(n);
    if (reglage.teinte === 'temps' || degrade)
      actives.forEach(function (c) {
        for (var q = 0; q < n; q++) val[q] += c.temps[q] / 100;
      });
    else if (cams.has('zoom'))
      res.cumul.grossissement.forEach(function (z) {
        if (num.has(z.vol)) for (var q = 0; q < n; q++) if (z.max[q] > val[q]) val[q] = z.max[q];
      });
    if (degrade) res.bornes = C.bornesDegrade(val);
    var octet = degrade ? res.bornes && C.degre(res.bornes) : coder;
    for (i = 0; i < n; i++)
      if (val[i] > 0) {
        px[4 * i] = Math.round(255 * octet(val[i]));
        px[4 * i + 1] = 255;
      }
    scene.zones(
      px,
      degrade ? DEGRADE : classes.map((c) => c.c),
      classes.slice(0, -1).map((c) => coder(c.max)),
      degrade ? 'degrade' : 'classes'
    );
  }
  var l = $('legende');
  l.textContent = '';
  if (degrade && res.bornes) {
    var barre = h('i');
    barre.style.background = 'linear-gradient(to right, ' + DEGRADE.map(rgb).join(', ') + ')';
    l.appendChild(
      h(
        'li',
        { class: 'degrade' },
        barre,
        h(
          'span',
          null,
          reperesDegrade().map((t) => h('span', null, t))
        )
      )
    );
  }
  classes.forEach(function (x) {
    var c = h('i');
    c.style.background = rgb(x.c);
    l.appendChild(h('li', null, c, x.l));
  });
  cocherCameras();
  chiffres();
  parts();
}
/** Durées écrites sous le dégradé : aux deux bouts et au milieu. */
function reperesDegrade() {
  var b = res.bornes;
  var t = (s) => (s < 1 ? '< 1 s' : duree(s));
  if (t(b.min) === t(b.max)) return [t(b.min)];
  return [b.min < 1 ? t(b.min) : '≤ ' + t(b.min), t(C.milieuDegrade(b)), '≥ ' + t(b.max)];
}
function classesAffichees() {
  if (reglage.teinte === 'degrade') return [];
  if (reglage.teinte === 'temps') return DUREES;
  if (reglage.teinte === 'zoom') return ZOOMS;
  return res.camsPresentes.filter((c) => cams.has(c.v)).map((c) => ({ l: c.l, c: COULEURS[c.v] }));
}

function temps(cam) {
  return res.actifs.reduce((s, p) => s + (p.r.cam === cam && num.has(p.r.vol) ? p.r.dt : 0), 0);
}
function cocherCameras() {
  var z = $('cams');
  z.textContent = '';
  res.camsPresentes.forEach(function (c) {
    var i = h('i', { class: 'pastille' });
    i.style.background = rgb(COULEURS[c.v]);
    z.appendChild(
      coche(
        'cam',
        c.v,
        cams,
        h('span', null, i, h('strong', null, c.l), h('small', null, minutes(temps(c.v)))),
        composer
      )
    );
  });
}

/** Trajectoires, toujours entières : trait plein pendant la phase ou dans la zone retenue, léger ailleurs. */
function tracer() {
  var pts = [];
  res.points = [];
  vols.forEach(function (v) {
    if (!num.has(v.numero)) return;
    var ph = momentsDe(v);
    // Même calage d'altitude que les regards
    var liste = v.trajet
      .filter((m, i) => i % 3 === 0)
      .map((m) => ({ vol: v.numero, cam: 'large', f: 24, lat: m.lat, lon: m.lon, haut: m.haut, abs: m.abs, t: m.t }));
    var avant = -Infinity;
    C.placer(res.g, res.p.repere, vols, liste).forEach(function (p) {
      pts.push({ x: p.x, y: p.y, z: p.z, coupe: p.r.t - avant > 60000, phase: pendant(ph, p.r.t) });
      res.points.push({ x: p.x, y: p.y, z: p.z, t: p.r.t, vol: v.numero });
      avant = p.r.t;
    });
  });
  scene.trajectoire(pts);
}

/** Repères posés sur la carte : décollages connus et point touché. */
function placerReperes() {
  var z = $('reperes');
  if (!z || !scene) return;
  var l = vols
    .filter((v) => num.has(v.numero) && v.deco)
    .map((v) => Object.assign(res.p.repere(v.deco.lat, v.deco.lon), { t: 'Décollage' }))
    // Un seul repère quand les vols partent du même endroit
    .filter((a, i, tous) => !tous.slice(0, i).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 30));
  if (point) l.push({ x: point.x, y: point.y, t: '' });
  while (z.children.length > l.length) z.removeChild(z.lastChild);
  while (z.children.length < l.length) z.appendChild(h('span'));
  var t = $('toile');
  l.forEach(function (r, i) {
    var e = z.children[i];
    var p = scene.projeter(r.x, r.y, scene.altitude(r.x, r.y));
    e.className = r.t ? 'repere' : 'repere cible';
    e.textContent = r.t;
    e.hidden = !p;
    if (p) {
      e.style.left = (100 * p[0]) / t.width + '%';
      e.style.top = (100 * p[1]) / t.height + '%';
    }
  });
}

/** Quand ce point a-t-il été vu, et où le revoir dans les rushs. */
function detail(x, y) {
  point = { x: x, y: y };
  scene.dessiner();
  var ll = res.p.inverse(x, y);
  var cherche = (places, max) =>
    C.passages(
      res.g,
      places.filter((p) => cams.has(p.r.cam) && num.has(p.r.vol)),
      x,
      y,
      res.pixels,
      max
    );
  var l = cherche(res.actifs, res.max);
  // Rien de scanné ici : le dire, sans cacher que la caméra y est passée
  var scannee = l.length > 0;
  if (!scannee) l = cherche(res.phase, 0);
  var d = $('detail');
  d.textContent = '';
  var total = l.reduce((a, q) => a + q.duree, 0);
  d.appendChild(
    h(
      'div',
      { class: 'fiche-point' },
      h(
        'div',
        { class: 'tete' },
        h(
          'strong',
          null,
          !l.length
            ? 'Pas regardé'
            : (scannee ? (criteres.size ? 'Scanné ' : 'Regardé ') : "Pas scanné : passé à l'image ") +
                duree(Math.max(1, total)) +
                ', en ' +
                l.length +
                ' fois'
        ),
        h('button', { type: 'button', class: 'btn ter icone', 'aria-label': 'Fermer', onclick: fermer }, ic('fermer'))
      ),
      h(
        'p',
        { class: 'hint' },
        'Point ' +
          ll.lat.toFixed(5) +
          ', ' +
          ll.lon.toFixed(5) +
          ', altitude ' +
          Math.round(scene.altitude(x, y)) +
          ' m'
      ),
      l.length
        ? h(
            'ul',
            { class: 'passages' },
            l.slice(0, 5).map(function (q) {
              var i = h('i', { class: 'pastille' });
              i.style.background = rgb(COULEURS[q.cam]);
              var v = Math.floor(q.video || 0);
              return h(
                'li',
                null,
                i,
                h(
                  'strong',
                  null,
                  C.CAMERAS.find((c) => c.v === q.cam).l + (q.cam === 'zoom' ? ' x' + Math.round(q.zoom) : '')
                ),
                ' ' +
                  duree(Math.max(1, q.duree)) +
                  ', à ' +
                  heure(q.t) +
                  ' (vol ' +
                  q.vol +
                  '), à ' +
                  Math.round(q.distance) +
                  ' m',
                h('br'),
                q.fichier
                  ? 'Vidéo ' +
                      q.fichier.replace(/\.srt$/i, '.MP4') +
                      ', à ' +
                      Math.floor(v / 60) +
                      ':' +
                      String(v % 60).padStart(2, '0')
                  : 'Vidéo inconnue, faute de SRT'
              );
            }),
            l.length > 5 ? h('li', null, 'et ' + (l.length - 5) + ' autres passages plus courts') : null
          )
        : h('p', null, 'Hors du champ, trop loin ou caché par le relief, avec les caméras et les vols cochés.')
    )
  );
  // Réglages défilés : ramener la réponse sous la carte, sinon le toucher semble sans effet
  var bord = d.getBoundingClientRect();
  var haut = parseFloat(getComputedStyle(d).scrollMarginTop) || 0;
  if (bord.top < haut || bord.bottom > innerHeight) d.scrollIntoView({ block: 'start' });
}
function fermer() {
  point = null;
  $('detail').textContent = '';
  scene.dessiner();
}

/* ---------- Vols et phases ---------- */

var NS = 'http://www.w3.org/2000/svg';
function svg(nom, attrs) {
  var e = document.createElementNS(NS, nom);
  Object.keys(attrs).forEach((k) => e.setAttribute(k, attrs[k]));
  return e;
}

/** Frise d'un vol : hauteur du drone, caméra affichée, et deux curseurs pour borner la recherche. */
function frise(v) {
  var T = (v.fin - v.debut) / 1000;
  var L = 600;
  var X = (t) => ((t - v.debut) / 1000 / T) * L;
  var hmax = v.trajet.reduce((m, p) => Math.max(m, p.haut), 30);
  var s = svg('svg', { viewBox: '0 0 ' + L + ' 74', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  var pas = Math.max(1, Math.floor(v.trajet.length / 300));
  var d = 'M' + X(v.trajet[0].t).toFixed(1) + ' 60';
  var der = 0;
  v.trajet.forEach(function (p, i) {
    if (i % pas) return;
    der = X(p.t);
    d += 'L' + der.toFixed(1) + ' ' + (60 - (Math.max(0, p.haut) / hmax) * 54).toFixed(1);
  });
  s.appendChild(svg('path', { d: d + 'L' + der.toFixed(1) + ' 60Z', class: 'profil' }));
  var avant = null;
  res.places.forEach(function (p) {
    var r = p.r;
    if (r.vol !== v.numero) return;
    var compte = scanne(r);
    var a = X(r.t);
    var b = X(r.t + r.dt * 1000);
    if (avant && avant.cam === r.cam && avant.compte === compte && a - avant.b < 1.5) {
      avant.b = b;
      avant.e.setAttribute('width', Math.max(0.8, b - avant.a).toFixed(1));
      return;
    }
    avant = {
      cam: r.cam,
      compte: compte,
      a: a,
      b: b,
      e: svg('rect', {
        x: a.toFixed(1),
        y: 63,
        height: 11,
        width: Math.max(0.8, b - a).toFixed(1),
        fill: rgb(COULEURS[r.cam]),
        class: compte ? '' : 'hors'
      })
    };
    s.appendChild(avant.e);
  });
  if (reglage.phase === 'zone' && v.zone) {
    var fin = v.debut;
    v.zone.concat([[v.fin, v.fin]]).forEach(function (m) {
      var large = X(Math.min(m[0], v.fin)) - X(fin);
      if (large > 0) s.appendChild(svg('rect', { x: X(fin), y: 0, height: 74, width: large, class: 'ecarte' }));
      fin = Math.max(fin, m[1]);
    });
    var garde = dansZone(v);
    return h(
      'div',
      { class: 'frise' },
      h('div', { class: 'frise-g' }, s),
      h(
        'p',
        { class: 'hint phase' },
        garde > 0
          ? minutes(garde) + ' dans la zone, sur ' + minutes(T) + ' de vol.'
          : 'Ce vol ne passe pas dans la zone.'
      )
    );
  }
  var g = svg('rect', { x: 0, y: 0, height: 74, width: 0, class: 'ecarte' });
  var dr = svg('rect', { x: 0, y: 0, height: 74, width: 0, class: 'ecarte' });
  s.appendChild(g);
  s.appendChild(dr);
  var curseur = (nom, val) =>
    h('input', {
      type: 'range',
      min: '0',
      max: String(Math.ceil(T)),
      step: '1',
      value: String(Math.round((val - v.debut) / 1000)),
      'aria-label': nom + ', vol ' + v.numero,
      class: 'borne'
    });
  var c1 = curseur('Début de la recherche', v.phase.debut);
  var c2 = curseur('Fin de la recherche', v.phase.fin);
  var texte = h('p', { class: 'hint phase' });
  var auto = h('button', { type: 'button', class: 'lien' }, 'Revenir au réglage automatique');
  function maj() {
    g.setAttribute('width', X(v.phase.debut));
    dr.setAttribute('x', X(v.phase.fin));
    dr.setAttribute('width', Math.max(0, L - X(v.phase.fin)));
    texte.textContent =
      'Recherche de ' +
      heure(v.phase.debut) +
      ' à ' +
      heure(v.phase.fin) +
      ' (' +
      minutes((v.phase.fin - v.phase.debut) / 1000) +
      '). Mis de côté : ' +
      minutes((v.phase.debut - v.debut) / 1000) +
      " à l'aller, " +
      minutes((v.fin - v.phase.fin) / 1000) +
      ' au retour.';
    auto.hidden = v.phase.debut === v.auto.debut && v.phase.fin === v.auto.fin;
  }
  c1.addEventListener('input', function () {
    if (Number(c1.value) > Number(c2.value) - 10) c1.value = String(Number(c2.value) - 10);
    v.phase = { debut: v.debut + Number(c1.value) * 1000, fin: v.phase.fin };
    maj();
  });
  c2.addEventListener('input', function () {
    if (Number(c2.value) < Number(c1.value) + 10) c2.value = String(Number(c1.value) + 10);
    v.phase = { debut: v.phase.debut, fin: Math.min(v.fin, v.debut + Number(c2.value) * 1000) };
    maj();
  });
  c1.addEventListener('change', recumuler);
  c2.addEventListener('change', recumuler);
  auto.addEventListener('click', function () {
    v.phase = { debut: v.auto.debut, fin: v.auto.fin };
    c1.value = String(Math.round((v.phase.debut - v.debut) / 1000));
    c2.value = String(Math.round((v.phase.fin - v.debut) / 1000));
    maj();
    recumuler();
  });
  maj();
  return h('div', { class: 'frise' }, h('div', { class: 'frise-g' }, s, c1, c2), texte, auto);
}

/* ---------- Zone de vol ---------- */

/** Le pilote entoure au doigt, sur la vue telle qu'elle est affichée (3D ou de dessus), la partie des trajectoires à
 * garder. Sont retenus les moments où le drone apparaît dans le tracé. */
function entourer() {
  var vue = document.querySelector('.vue');
  if (vue.querySelector('.calque')) return;
  var t = $('toile');
  var ligne = svg('polyline', { points: '' });
  var dessin = svg('svg', { 'aria-hidden': 'true' });
  dessin.appendChild(ligne);
  var calque = h(
    'div',
    { class: 'calque' },
    dessin,
    h(
      'div',
      { class: 'consigne' },
      h('strong', null, 'Entoure avec le doigt la partie du vol à garder'),
      h('button', { type: 'button', class: 'btn sec', id: 'annulerZone', onclick: annuler }, 'Annuler')
    )
  );
  var pts = null;
  vue.classList.add('trace');
  vue.appendChild(calque);
  // Vue déjà resserrée sur une zone : reculer pour montrer tout le trajet
  var vueAvant = null;
  if (reglage.phase === 'zone') {
    vueAvant = scene.etat();
    var b = cadre(res.points, 0);
    scene.cadrer(cadre(res.points, 0.1 * Math.max(b[2] - b[0], b[3] - b[1])));
  }
  vue.scrollIntoView({ block: 'center' });
  function finir() {
    vue.classList.remove('trace');
    calque.remove();
    dessinerVols();
  }
  function annuler() {
    finir();
    if (vueAvant) scene.etat(vueAvant);
  }
  function ajouter(e) {
    var r = t.getBoundingClientRect();
    pts.push([e.clientX - r.left, e.clientY - r.top]);
    ligne.setAttribute('points', pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
  }
  dessin.addEventListener('pointerdown', function (e) {
    if (pts) return; // deuxième doigt
    dessin.setPointerCapture(e.pointerId);
    pts = [];
    ajouter(e);
  });
  dessin.addEventListener('pointermove', (e) => pts && ajouter(e));
  dessin.addEventListener('pointercancel', function () {
    pts = null;
    ligne.setAttribute('points', '');
  });
  dessin.addEventListener('pointerup', function () {
    var r = t.getBoundingClientRect();
    var e = t.width / r.width;
    var trace = (pts || []).map((p) => [p[0] * e, p[1] * e]);
    pts = null;
    ligne.setAttribute('points', '');
    var parVol = {};
    vols.forEach((v) => (parVol[v.numero] = []));
    res.points.forEach(function (p) {
      var q = scene.projeter(p.x, p.y, p.z);
      parVol[p.vol].push({ t: p.t, dedans: !!q && C.dansTrace(trace, q[0], q[1]) });
    });
    var trouves = vols.map((v) => C.moments(parVol[v.numero]));
    if (!trouves.some((m) => m.length)) {
      toast('Le drone ne passe pas dans ce tracé : recommence en entourant la ligne blanche.');
      return;
    }
    // Un vol décoché n'est pas dessiné : sa zone n'a pas été choisie, elle reste comme avant
    vols.forEach(function (v, i) {
      if (num.has(v.numero)) v.zone = trouves[i];
    });
    reglage.phase = 'zone';
    finir();
    recumuler(true);
    var coches = vols.filter((v) => num.has(v.numero));
    toast(
      minutes(coches.reduce((a, v) => a + dansZone(v), 0)) +
        ' de vol gardées sur ' +
        minutes(coches.reduce((a, v) => a + (v.fin - v.debut) / 1000, 0)) +
        '. Seul ce qui a été vu depuis la zone est coloré.'
    );
  });
}
/** Durée passée dans la zone choisie, en secondes. */
function dansZone(v) {
  return v.zone.reduce((a, m) => a + Math.min(m[1], v.fin) - Math.max(m[0], v.debut), 0) / 1000;
}

function dessinerVols() {
  var z = zones.vols;
  z.textContent = '';
  var liste = h('div', { class: 'liste-vols', id: 'vols' });
  function remplir() {
    liste.textContent = '';
    vols.forEach(function (v) {
      liste.appendChild(
        h(
          'div',
          { class: 'vol' },
          coche(
            'vol',
            v.numero,
            num,
            h(
              'span',
              null,
              h('strong', null, 'Vol ' + v.numero),
              h('small', null, heure(v.debut) + ' à ' + heure(v.fin))
            ),
            function () {
              tracer();
              composer();
            }
          ),
          reglage.phase === 'tout' ? null : frise(v)
        )
      );
    });
  }
  z.appendChild(
    h(
      'div',
      { class: 'q' },
      segments(
        'phase',
        'Quelle partie des vols compter ?',
        [
          {
            v: 'recherche',
            l: 'Recherche',
            aide: 'Décollage, aller, retour et atterrissage sont mis de côté. Déplace les curseurs jaunes si le découpage est faux.'
          },
          {
            v: 'zone',
            l: 'Zone choisie',
            aide: 'Seul ce que le drone a vu depuis la zone que tu as entourée est coloré. Le reste du trajet reste affiché, en trait léger.'
          },
          { v: 'tout', l: 'Vol entier', aide: "Du début à la fin de l'enregistrement." }
        ],
        () => reglage.phase,
        function (v) {
          // Pas encore de zone : la choisir d'abord
          if (v === 'zone' && !vols.some((x) => x.zone)) return entourer();
          reglage.phase = v;
          dessinerVols();
          recumuler(true);
        }
      ),
      reglage.phase === 'zone'
        ? h(
            'button',
            { type: 'button', class: 'btn sec wide', id: 'refaireZone', onclick: entourer },
            'Entourer une autre zone'
          )
        : null,
      liste,
      reglage.phase === 'tout'
        ? null
        : h('p', { class: 'hint' }, 'Courbe : hauteur du drone. Bande : caméra utilisée, pâle hors critères.')
    )
  );
  remplir();
}

/* ---------- Autres réglages ---------- */

function options() {
  var z = zones.plus;
  z.textContent = '';
  var ecran = fichiers.srts.some((s) => s.suffixe === 'S') || fichiers.logs.length > 0;
  var enreg = fichiers.srts.some((s) => s.suffixe !== 'S');
  var avis = [];
  if (vols.some((v) => v.calage === 'aucun'))
    avis.push(
      "L'enregistrement a commencé et fini en vol : la hauteur du drone est moins sûre et les zones peuvent être décalées de quelques dizaines de mètres. Le log de vol en CSV corrige ça."
    );
  if (res.camsPresentes.some((c) => c.v === 'inconnue'))
    avis.push(
      '« Caméra inconnue » : pas de SRT du flux Screen (fichier _S) pour ces moments. La zone est estimée avec le champ de la thermique.'
    );
  z.appendChild(
    h(
      'div',
      { class: 'q' },
      avis.map((a) => h('p', { class: 'avis' }, a)),
      segments(
        'fond',
        'Fond de carte',
        ign.FONDS.map((f) => ({ v: f.v, l: f.l })),
        () => reglage.fond,
        (v) => ((reglage.fond = v), fondEntier())
      ),
      h(
        'details',
        { class: 'fold', id: 'avance' },
        h('summary', null, 'Réglages avancés'),
        h(
          'div',
          { class: 'fold-b' },
          segments(
            'pixels',
            "Jusqu'à quelle distance une zone compte comme regardée ?",
            [
              {
                v: 1,
                l: 'Normale',
                aide: "Tant qu'un chien (50 cm) fait au moins 1 pixel à l'image : 370 m en thermique, 1 300 m au grand angle, 3 km au zoom."
              },
              {
                v: 4,
                l: 'Proche',
                aide: "Seulement si un chien (50 cm) est bien visible, au moins 4 pixels à l'image : 90 m en thermique, 330 m au grand angle, 1 700 m au zoom x5."
              },
              {
                v: 0,
                l: 'Sans limite',
                aide: "Tout ce qui est à l'image, jusqu'à 3 km, même trop loin pour y repérer un animal."
              }
            ],
            () => reglage.pixels,
            (v) => ((reglage.pixels = v), calculer())
          ),
          h('p', { class: 'hint' }, 'Le critère « Terrain proche » limite en plus la distance à 200 m.'),
          ecran && enreg
            ? segments(
                'source',
                'Quelles images compter ?',
                [
                  { v: 'ecran', l: 'Ce que je regardais', aide: "La caméra affichée sur l'écran de la radiocommande." },
                  {
                    v: 'enregistre',
                    l: 'Tout ce qui a été filmé',
                    aide: 'Toutes les caméras enregistraient en même temps : celles que tu ne regardais pas comptent aussi.'
                  }
                ],
                () => reglage.source,
                (v) => ((reglage.source = v), calculer())
              )
            : null
        )
      ),
      h(
        'details',
        { class: 'fold' },
        h('summary', null, 'Durées et surfaces'),
        h('div', { class: 'fold-b tw' }, h('table', { class: 'bilan', id: 'bilan' }))
      ),
      h('button', { type: 'button', class: 'btn sec wide', id: 'image', onclick: enregistrer }, "Enregistrer l'image")
    )
  );
  chiffres();
}
function chiffres() {
  var t = $('bilan');
  if (!t) return;
  t.textContent = '';
  var g = res.g;
  t.appendChild(
    h(
      'tr',
      null,
      ['Caméra', 'Durée', criteres.size ? 'Surface scannée (à plat)' : 'Surface vue (à plat)'].map((x) =>
        h('th', { scope: 'col' }, x)
      )
    )
  );
  function ligne(nom, s, garde) {
    var vu = new Uint8Array(g.w * g.h);
    res.cumul.couches.forEach(function (c) {
      if (num.has(c.vol) && garde(c.cam)) for (var i = 0; i < vu.length; i++) if (c.temps[i]) vu[i] = 1;
    });
    var ha = (vu.reduce((a, b) => a + b, 0) * g.pas * g.pas) / 10000;
    t.appendChild(
      h(
        'tr',
        null,
        h('th', { scope: 'row' }, nom),
        h('td', null, s),
        h('td', null, ha.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' ha')
      )
    );
  }
  var on = res.camsPresentes.filter((c) => cams.has(c.v));
  on.forEach((c) => ligne(c.l, duree(temps(c.v)), (x) => x === c.v));
  if (on.length > 1)
    ligne('Ensemble', res.source === 'ecran' ? duree(on.reduce((a, c) => a + temps(c.v), 0)) : '-', (x) => cams.has(x));
}

/** Critères cochés et vérifiés, en une ligne courte. */
function legendeCriteres() {
  var S = C.SEUILS;
  var courts = {
    vitesse: 'vitesse < ' + S.vitesse + ' m/s',
    arrets: 'arrêts',
    cameras: 'caméras alternées',
    sol: 'sol < ' + S.sol + ' m',
    distance: 'distance < ' + S.distance + ' m'
  };
  return (
    'Critères : ' +
    C.CRITERES.filter((k) => criteres.has(k) && (k !== 'cameras' || ecranConnu()))
      .map((k) => courts[k])
      .join(', ')
  );
}

/** Image de la vue affichée, avec sa légende et la source des cartes : elle doit se lire hors de l'appli. */
function enregistrer() {
  var t = $('toile');
  scene.dessiner(); // la toile 3D n'est lisible que juste après un dessin
  var u = Math.max(12, t.width / 60); // taille du texte
  var img = document.createElement('canvas');
  img.width = t.width;
  var lignes = [[]];
  var c = img.getContext('2d');
  c.font = '500 ' + u + 'px Montserrat, sans-serif';
  var x = u;
  classesAffichees().forEach(function (k) {
    var l = u * 3.2 + c.measureText(k.l).width;
    if (x + l > img.width - u) {
      lignes.push([]);
      x = u;
    }
    lignes[lignes.length - 1].push({ x: x, k: k });
    x += l;
  });
  var degrade = reglage.teinte === 'degrade' && res.bornes;
  img.height = t.height + Math.round(u * ((criteres.size ? 6.1 : 4.6) + (degrade ? 2.8 : 1.8 * lignes.length)));
  c.fillStyle = '#FFFFFF';
  c.fillRect(0, 0, img.width, img.height);
  c.drawImage(t, 0, 0);
  c.fillStyle = '#111111';
  c.font = '700 ' + u + 'px Montserrat, sans-serif';
  c.fillText(
    (criteres.size ? 'Zones scannées' : 'Zones regardées') +
      ' par le drone, ' +
      jour(vols[0].debut) +
      ', ' +
      pl(num.size, 'vol') +
      { recherche: ', recherche seule', zone: ', zone de vol choisie', tout: '' }[reglage.phase],
    u,
    t.height + u * 1.7
  );
  c.font = '500 ' + u + 'px Montserrat, sans-serif';
  c.fillText(
    res.camsPresentes
      .filter((k) => cams.has(k.v))
      .map((k) => k.l)
      .join(', ') + '. © IGN',
    u,
    t.height + u * 3.2
  );
  if (criteres.size) c.fillText(legendeCriteres(), u, t.height + u * 4.7);
  lignes.forEach(function (l, i) {
    var y = t.height + u * ((criteres.size ? 5.7 : 4.2) + 1.8 * i);
    l.forEach(function (e) {
      c.fillStyle = rgb(e.k.c);
      c.fillRect(e.x, y, u * 1.6, u);
      c.strokeStyle = '#444C58';
      c.strokeRect(e.x, y, u * 1.6, u);
      c.fillStyle = '#111111';
      c.fillText(e.k.l, e.x + u * 2, y + u * 0.9);
    });
  });
  if (degrade) {
    var yd = t.height + u * (criteres.size ? 5.7 : 4.2);
    var ld = Math.min(img.width - 2 * u, u * 36);
    var fondu = c.createLinearGradient(u, 0, u + ld, 0);
    DEGRADE.forEach((k, i) => fondu.addColorStop(i / (DEGRADE.length - 1), rgb(k)));
    c.fillStyle = fondu;
    c.fillRect(u, yd, ld, u);
    c.strokeStyle = '#444C58';
    c.strokeRect(u, yd, ld, u);
    c.fillStyle = '#111111';
    reperesDegrade().forEach(function (r, i, tous) {
      var part = tous.length > 1 ? i / (tous.length - 1) : 0;
      c.fillText(r, u + part * (ld - c.measureText(r).width), yd + u * 2.2);
    });
  }
  img.toBlob(function (b) {
    var url = URL.createObjectURL(b);
    var a = h('a', {
      href: url,
      download: 'Couverture_Drone_' + new Date(vols[0].debut).toISOString().slice(0, 10) + '.png'
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, 'image/png');
}

initTheme();
suivreBandeau();
lienEvitement();
$('ver').textContent = 'v' + APP_VERSION;
depot();
fetch('questionnaire.json')
  .then((r) => r.json())
  .catch(() => null)
  .then(function (q) {
    questionnaire = q;
    return lireAdresse();
  })
  .then(() => synchroniser(300));
