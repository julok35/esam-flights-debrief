/* Page « Carte de couverture » (carte.html) : dépôt des fichiers d'une intervention, calcul, carte, détail d'un point.
 * Les fichiers sont lus dans le navigateur et n'en sortent pas ; seules les emprises des cartes vont à l'IGN (ign.js). */
import { $, h, choice, toast } from './util.js';
import * as C from './couverture.js';
import * as ign from './ign.js';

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
var COULEURS = { thermique: [230, 51, 42], zoom: [255, 212, 0], large: [42, 120, 214], inconnue: [235, 235, 235] };
var OPACITE = 165;

var fichiers = { srts: [], logs: [], refus: [] };
var vols = [];
var reglage = { source: 'ecran', pixels: 1, fond: 'ortho', teinte: 'temps' };
var res = null; // résultat du dernier calcul
var vue = null; // carte affichée
var essai = 0; // calcul en cours : un nouveau calcul annule le précédent

var app = $('app');
var zones = {};
['depot', 'liste', 'reglages', 'etat', 'carte'].forEach(function (k) {
  zones[k] = h('section', { id: k, hidden: k !== 'depot' });
  app.appendChild(zones[k]);
});

/* ---------- Dépôt des fichiers ---------- */

function depot() {
  var choisir = h('input', { type: 'file', id: 'fichiers', multiple: true, accept: '.srt,.csv', class: 'offscreen' });
  var dossier = h('input', { type: 'file', id: 'dossier', webkitdirectory: true, class: 'offscreen' });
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
    h('h2', null, "Fichiers de l'intervention"),
    h(
      'p',
      null,
      'Dépose ici le dossier des rushs et les logs CSV d’Airdata ou d’Open DroneLog, tous vols confondus. Seuls les SRT et les CSV sont lus, les vidéos sont ignorées.'
    ),
    h(
      'div',
      { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: () => dossier.click() }, 'Choisir un dossier'),
      h('button', { type: 'button', class: 'btn sec', onclick: () => choisir.click() }, 'Choisir des fichiers')
    ),
    choisir,
    dossier,
    h('p', { class: 'hint' }, "Les fichiers restent sur cet appareil. Seule la zone de la carte est demandée à l'IGN.")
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
      fichiers.refus.push(f.name + ' : ' + e.message + '.');
    }
  }
  vols = C.constituerVols(fichiers.srts, fichiers.logs);
  if (!fichiers.srts.some((s) => s.suffixe === 'S') && fichiers.srts.length) reglage.source = 'enregistre';
  else reglage.source = 'ecran';
  res = null;
  essai += 1;
  zones.etat.hidden = zones.carte.hidden = true;
  lister();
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

function lister() {
  zones.liste.textContent = '';
  zones.liste.hidden = false;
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
  zones.liste.appendChild(
    h(
      'div',
      { class: 'block' },
      h(
        'h2',
        { class: 'sec-t' },
        vols.length ? pl(vols.length, 'vol') + ', le ' + jour(vols[0].debut) : 'Aucun vol lisible'
      ),
      h(
        'ul',
        { class: 'vols', id: 'vols' },
        vols.map(function (v) {
          var s = v.srts.filter((x) => x.suffixe === 'S').length;
          return h(
            'li',
            null,
            h('strong', null, 'Vol ' + v.numero),
            ', ' + heure(v.debut) + ' à ' + heure(v.fin) + ' ',
            h(
              'small',
              null,
              (v.log ? 'log de vol, ' : 'sans log de vol, ') +
                pl(v.srts.length, 'SRT').replace('SRTs', 'SRT') +
                (v.srts.length && !s ? ", sans flux Screen : l'écran affiché n'est pas connu" : '')
            )
          );
        })
      ),
      avis.map((a) => h('p', { class: 'avis' }, a))
    )
  );
  if (vols.length) reglages();
}

/* ---------- Réglages et calcul ---------- */

function reglages() {
  zones.reglages.hidden = false;
  zones.reglages.textContent = '';
  var srts = fichiers.srts;
  var ecran = srts.some((s) => s.suffixe === 'S') || fichiers.logs.length > 0;
  var enreg = srts.some((s) => s.suffixe !== 'S');
  zones.reglages.appendChild(
    h(
      'div',
      { class: 'block' },
      h(
        'div',
        { class: 'reglages' },
        ecran && enreg
          ? choice(
              'source',
              'Ce que montre la carte',
              [
                { v: 'ecran', l: "Affiché à l'écran" },
                { v: 'enregistre', l: 'Enregistré par les caméras' }
              ],
              () => reglage.source,
              (v) => (reglage.source = v)
            )
          : null,
        choice(
          'pixels',
          'Ne compter que si un animal de 50 cm fait',
          [
            { v: 1, l: 'au moins 1 pixel' },
            { v: 4, l: 'au moins 4 pixels' },
            { v: 0, l: 'peu importe (3 km)' }
          ],
          () => reglage.pixels,
          (v) => (reglage.pixels = v)
        )
      ),
      h(
        'p',
        null,
        h('button', { type: 'button', class: 'btn big', id: 'calculer', onclick: calculer }, 'Calculer la carte')
      )
    )
  );
}

function avancer(texte, part) {
  zones.etat.hidden = false;
  zones.etat.textContent = '';
  zones.etat.appendChild(
    h(
      'div',
      { class: 'block', role: 'status' },
      h('p', { class: 'msg' }, texte),
      part === undefined ? null : h('progress', { class: 'jauge', max: '1', value: String(part) })
    )
  );
}

function cadre(points, marge) {
  var b = [Infinity, Infinity, -Infinity, -Infinity];
  points.forEach(function (p) {
    b = [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)];
  });
  return [b[0] - marge, b[1] - marge, b[2] + marge, b[3] + marge];
}

async function calculer() {
  var no = (essai += 1);
  var pixels = reglage.pixels;
  var source = reglage.source;
  zones.carte.hidden = true;
  try {
    avancer('Lecture des orientations de caméra...');
    var liste = C.regards(vols, source).filter((r) => r.dt > 0);
    if (!liste.length)
      throw new Error("Aucun regard à montrer avec ce réglage : essaie l'autre choix de « Ce que montre la carte ».");
    var p = ign.plan(liste[0].lat, liste[0].lon);
    var pts = liste
      .map((r) => p.repere(r.lat, r.lon))
      .concat(vols.filter((v) => v.deco).map((v) => p.repere(v.deco.lat, v.deco.lon)));
    var loin = liste.reduce((m, r) => Math.max(m, C.portee(C.optique(r.cam, r.f), pixels)), 100);

    // Premier passage grossier sur toute la zone possible : il donne l'emprise réellement vue, relue ensuite en détail
    avancer("Relief de la zone (LiDAR de l'IGN)...");
    var g1 = await ign.relief(p, cadre(pts, loin), 8, 500);
    var pl1 = C.placer(g1, p.repere, vols, liste);
    var saut = Math.max(1, Math.floor(liste.length / 400));
    var c1 = await C.cumuler(
      g1,
      pl1.filter((x, i) => i % saut === 0),
      pixels,
      (f) => (avancer('Repérage de la zone vue...', f), no === essai)
    );
    if (!c1 || no !== essai) return;
    var vus = [];
    c1.couches.forEach(function (c) {
      for (var i = 0; i < c.temps.length; i++)
        if (c.temps[i] > 0) vus.push({ x: g1.x0 + (i % g1.w) * g1.pas, y: g1.y1 - Math.floor(i / g1.w) * g1.pas });
    });
    avancer("Relief détaillé (LiDAR de l'IGN)...");
    var g = await ign.relief(p, cadre(vus.concat(pts), 6 * g1.pas), 2, 1400);
    var places = C.placer(g, p.repere, vols, liste);
    var cumul = await C.cumuler(
      g,
      places,
      pixels,
      (f) => (avancer('Projection de la caméra sur le relief...', f), no === essai)
    );
    if (!cumul || no !== essai) return;
    res = { p: p, g: g, places: places, cumul: cumul, pixels: pixels, source: source, vols: vols };
    res.camsPresentes = C.CAMERAS.filter((c) => cumul.couches.some((x) => x.cam === c.v));
    res.cams = new Set(res.camsPresentes.map((c) => c.v));
    res.num = new Set(vols.map((v) => v.numero));
    zones.etat.hidden = true;
    montrer();
  } catch (e) {
    if (no !== essai) return;
    avancer(e.message);
    zones.etat.querySelector('.msg').classList.add('err');
  }
}

/* ---------- Carte ---------- */

function bascule(nom, titre, options, ens) {
  return h(
    'div',
    { class: 'f' },
    h('p', { class: 'f-l' }, titre),
    h(
      'div',
      { class: 'chips small', role: 'group', 'aria-label': titre, id: 'f-' + nom },
      options.map(function (o) {
        var b = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', 'data-v': String(o.v) }, o.l);
        b.addEventListener('click', function () {
          if (ens.has(o.v)) ens.delete(o.v);
          else ens.add(o.v);
          b.setAttribute('aria-pressed', ens.has(o.v) ? 'true' : 'false');
          composer();
        });
        return b;
      })
    )
  );
}

function montrer() {
  zones.carte.hidden = false;
  zones.carte.textContent = '';
  var toile = h('canvas', { id: 'toile', tabindex: '0', role: 'img', 'aria-label': 'Carte des zones regardées' });
  var avis = [];
  if (vols.some((v) => !v.cale))
    avis.push(
      "Décollage inconnu pour certains vols : l'altitude vient du drone seul et peut décaler les zones de plusieurs dizaines de mètres. Ajoute le log du vol pour la caler."
    );
  if (res.source === 'enregistre')
    avis.push("Cette carte montre ce que les caméras ont filmé, pas forcément ce que tu regardais à l'écran.");
  if (res.cams.has('inconnue'))
    avis.push(
      '« Caméra inconnue » : pas de SRT du flux Screen (fichier _S) pour ces moments. La zone est estimée avec le champ de la thermique.'
    );
  zones.carte.appendChild(
    h(
      'div',
      { class: 'q' },
      avis.map((a) => h('p', { class: 'avis' }, a)),
      h(
        'div',
        { class: 'reglages' },
        bascule('cams', 'Caméras', res.camsPresentes, res.cams),
        res.vols.length > 1
          ? bascule(
              'vols',
              'Vols',
              res.vols.map((v) => ({ v: v.numero, l: 'Vol ' + v.numero })),
              res.num
            )
          : null,
        choice(
          'teinte',
          'Couleur',
          [
            { v: 'temps', l: 'Temps passé' },
            { v: 'zoom', l: 'Zoom maximal' },
            { v: 'camera', l: 'Caméra principale' }
          ],
          () => reglage.teinte,
          (v) => ((reglage.teinte = v), composer())
        ),
        choice(
          'fond',
          'Fond',
          ign.FONDS.map((f) => ({ v: f.v, l: f.l })),
          () => reglage.fond,
          (v) => ((reglage.fond = v), charger())
        )
      ),
      h(
        'div',
        { class: 'vue' },
        toile,
        h(
          'div',
          { class: 'zooms' },
          h('button', { type: 'button', class: 'btn', 'aria-label': 'Agrandir', onclick: () => zoomer(1.6) }, '+'),
          h('button', { type: 'button', class: 'btn', 'aria-label': 'Réduire', onclick: () => zoomer(1 / 1.6) }, '-')
        ),
        h('span', { class: 'source' }, '© IGN - ' + Math.round(res.g.lidar * 100) + ' % de relief LiDAR HD')
      ),
      h('ul', { class: 'legende', id: 'legende' }),
      h(
        'p',
        { class: 'hint' },
        "Une zone colorée est passée à l'image, elle n'est pas écartée pour autant : en forêt, la caméra a pu ne voir que la cime des arbres. Sans couleur : pas regardé, hors de portée ou caché par le relief. Touche un point pour savoir quand il a été vu."
      ),
      h('div', { id: 'detail', 'aria-live': 'polite' }),
      h('div', { class: 'tw' }, h('table', { class: 'bilan', id: 'bilan' })),
      h(
        'div',
        { class: 'row' },
        h('button', { type: 'button', class: 'btn sec', id: 'image', onclick: enregistrer }, "Enregistrer l'image")
      )
    )
  );
  // Cadrage de départ : tout ce qui a été vu
  var b = [res.g.x0, res.g.y1 - res.g.h * res.g.pas, res.g.x0 + res.g.w * res.g.pas, res.g.y1];
  vue = { toile: toile, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, ech: 1, fond: null, calque: null, point: null };
  dimensionner();
  vue.ech = Math.max((b[2] - b[0]) / toile.width, (b[3] - b[1]) / toile.height);
  gestes(toile);
  composer();
  charger();
}

function dimensionner() {
  var r = vue.toile.getBoundingClientRect();
  var d = Math.min(2, window.devicePixelRatio || 1);
  vue.toile.width = Math.max(1, Math.round(r.width * d));
  vue.toile.height = Math.max(1, Math.round(r.height * d));
  vue.d = d;
}
window.addEventListener('resize', function () {
  if (!vue || zones.carte.hidden) return;
  dimensionner();
  charger();
});

function classe(liste, v) {
  for (var i = 0; i < liste.length; i++) if (v < liste[i].max) return liste[i].c;
  return liste[liste.length - 1].c;
}

/** Refait le calque coloré pour les caméras et les vols cochés. */
function composer() {
  var g = res.g;
  var n = g.w * g.h;
  var actives = res.cumul.couches.filter((c) => res.cams.has(c.cam) && res.num.has(c.vol));
  var total = new Float32Array(n);
  var parCam = {};
  actives.forEach(function (c) {
    var t = parCam[c.cam] || (parCam[c.cam] = new Float32Array(n));
    for (var i = 0; i < n; i++) {
      t[i] += c.temps[i];
      total[i] += c.temps[i];
    }
  });
  var cams = Object.keys(parCam);
  var gros = new Float32Array(n);
  if (res.cams.has('zoom'))
    res.cumul.grossissement.forEach(function (z) {
      if (res.num.has(z.vol)) for (var i = 0; i < n; i++) if (z.max[i] > gros[i]) gros[i] = z.max[i];
    });
  var img = new ImageData(g.w, g.h);
  for (var i = 0; i < n; i++) {
    var c = null;
    if (reglage.teinte === 'zoom') c = gros[i] > 0 ? classe(ZOOMS, gros[i]) : null;
    else if (total[i] > 0) {
      if (reglage.teinte === 'temps') c = classe(DUREES, total[i]);
      else {
        var m = cams[0];
        for (var k = 1; k < cams.length; k++) if (parCam[cams[k]][i] > parCam[m][i]) m = cams[k];
        c = COULEURS[m];
      }
    }
    if (c) {
      img.data[4 * i] = c[0];
      img.data[4 * i + 1] = c[1];
      img.data[4 * i + 2] = c[2];
      img.data[4 * i + 3] = OPACITE;
    }
  }
  vue.calque = vue.calque || document.createElement('canvas');
  vue.calque.width = g.w;
  vue.calque.height = g.h;
  vue.calque.getContext('2d').putImageData(img, 0, 0);
  legende();
  bilan(parCam, total);
  dessiner();
}

function legende() {
  $('legende').textContent = '';
  classesAffichees().forEach(function (x) {
    var i = h('i');
    i.style.background = 'rgb(' + x.c.join(',') + ')';
    $('legende').appendChild(h('li', null, i, x.l));
  });
}

function duree(s) {
  s = Math.round(s);
  return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + String(s % 60).padStart(2, '0') + ' s' : '');
}
function surface(t) {
  var n = 0;
  for (var i = 0; i < t.length; i++) if (t[i] > 0) n += 1;
  return ((n * res.g.pas * res.g.pas) / 10000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' ha';
}
function bilan(parCam, total) {
  var t = $('bilan');
  t.textContent = '';
  var ligne = (a, b, c) => h('tr', null, h('th', { scope: 'row' }, a), h('td', null, b), h('td', null, c));
  var temps = (cam) =>
    res.places.reduce(
      (s, p) => s + ((cam ? p.r.cam === cam : res.cams.has(p.r.cam)) && res.num.has(p.r.vol) ? p.r.dt : 0),
      0
    );
  t.appendChild(
    h(
      'tr',
      null,
      h('th', { scope: 'col' }, 'Caméra'),
      h('th', { scope: 'col' }, 'Durée'),
      h('th', { scope: 'col' }, 'Surface vue (à plat)')
    )
  );
  res.camsPresentes.forEach(function (c) {
    if (parCam[c.v]) t.appendChild(ligne(c.l, duree(temps(c.v)), surface(parCam[c.v])));
  });
  if (Object.keys(parCam).length > 1)
    t.appendChild(ligne('Ensemble', res.source === 'ecran' ? duree(temps()) : '-', surface(total)));
}

function versEcran(x, y) {
  return [vue.toile.width / 2 + (x - vue.x) / vue.ech, vue.toile.height / 2 - (y - vue.y) / vue.ech];
}
function versSol(px, py) {
  return { x: vue.x + (px - vue.toile.width / 2) * vue.ech, y: vue.y - (py - vue.toile.height / 2) * vue.ech };
}

function dessiner() {
  var c = vue.toile.getContext('2d');
  var g = res.g;
  c.clearRect(0, 0, vue.toile.width, vue.toile.height);
  function poser(img, b) {
    var a = versEcran(b[0], b[3]);
    var z = versEcran(b[2], b[1]);
    c.drawImage(img, a[0], a[1], z[0] - a[0], z[1] - a[1]);
  }
  if (vue.fond) poser(vue.fond.img, vue.fond.b);
  c.imageSmoothingEnabled = false;
  poser(vue.calque, [g.x0, g.y1 - g.h * g.pas, g.x0 + g.w * g.pas, g.y1]);
  c.imageSmoothingEnabled = true;
  // Trajectoire du drone, liseré noir sous un trait blanc pour rester lisible sur tous les fonds
  [
    ['#111111', 4],
    ['#FFFFFF', 2]
  ].forEach(function (s) {
    c.strokeStyle = s[0];
    c.lineWidth = s[1] * vue.d;
    c.lineJoin = 'round';
    c.beginPath();
    var avant = null;
    trace().forEach(function (p) {
      var e = versEcran(p.x, p.y);
      if (avant && avant.vol === p.vol && p.t - avant.t < 120000) c.lineTo(e[0], e[1]);
      else c.moveTo(e[0], e[1]);
      avant = p;
    });
    c.stroke();
  });
  if (vue.point) {
    var e = versEcran(vue.point.x, vue.point.y);
    c.lineWidth = 3 * vue.d;
    c.strokeStyle = '#111111';
    c.beginPath();
    c.arc(e[0], e[1], 9 * vue.d, 0, 7);
    c.stroke();
    c.lineWidth = 1.5 * vue.d;
    c.strokeStyle = '#FFFFFF';
    c.stroke();
  }
}
function trace() {
  if (!res.trace)
    res.trace = res.places.map((p) => ({ x: p.x, y: p.y, t: p.r.t, vol: p.r.vol })).sort((a, b) => a.t - b.t);
  return res.trace.filter((p) => res.num.has(p.vol));
}

/** Fond de carte de la vue affichée, demandé une fois le geste terminé. */
var attente = 0;
var demande = null;
function charger() {
  dessiner();
  clearTimeout(attente);
  attente = setTimeout(function () {
    if (demande) demande.abort();
    var a = (demande = new AbortController());
    var t = vue.toile;
    var b = [
      vue.x - (t.width / 2) * vue.ech,
      vue.y - (t.height / 2) * vue.ech,
      vue.x + (t.width / 2) * vue.ech,
      vue.y + (t.height / 2) * vue.ech
    ];
    ign.image(reglage.fond, res.p, b, t.width, t.height, a.signal).then(
      function (img) {
        if (a.signal.aborted) return;
        vue.fond = { img: img, b: b };
        t.dataset.fond = reglage.fond;
        dessiner();
      },
      function (e) {
        if (e.name !== 'AbortError') toast(e.message);
      }
    );
  }, 250);
}

function zoomer(f, px, py) {
  var t = vue.toile;
  if (px === undefined) {
    px = t.width / 2;
    py = t.height / 2;
  }
  var s = versSol(px, py);
  vue.ech = Math.min(20, Math.max(0.1, vue.ech / f));
  var n = versSol(px, py);
  vue.x += s.x - n.x;
  vue.y += s.y - n.y;
  charger();
}

function gestes(t) {
  var doigts = new Map();
  var bouge = false;
  function pos(e) {
    var r = t.getBoundingClientRect();
    return [(e.clientX - r.left) * vue.d, (e.clientY - r.top) * vue.d];
  }
  t.addEventListener('pointerdown', function (e) {
    t.setPointerCapture(e.pointerId);
    doigts.set(e.pointerId, pos(e));
    if (doigts.size === 1) bouge = false;
  });
  t.addEventListener('pointermove', function (e) {
    var a = doigts.get(e.pointerId);
    if (!a) return;
    var b = pos(e);
    if (doigts.size === 1) {
      if (!bouge && Math.hypot(b[0] - a[0], b[1] - a[1]) < 6 * vue.d) return;
      vue.x -= (b[0] - a[0]) * vue.ech;
      vue.y += (b[1] - a[1]) * vue.ech;
    } else {
      var autre = [...doigts].find((x) => x[0] !== e.pointerId)[1];
      var avant = Math.hypot(a[0] - autre[0], a[1] - autre[1]);
      if (avant > 0) zoomer(Math.hypot(b[0] - autre[0], b[1] - autre[1]) / avant, autre[0], autre[1]);
    }
    bouge = true;
    doigts.set(e.pointerId, b);
    charger();
  });
  t.addEventListener('pointerup', function (e) {
    var p = doigts.get(e.pointerId);
    doigts.delete(e.pointerId);
    if (p && !bouge && !doigts.size) detail(versSol(p[0], p[1]));
  });
  t.addEventListener('pointercancel', (e) => doigts.delete(e.pointerId));
  t.addEventListener(
    'wheel',
    function (e) {
      e.preventDefault();
      var p = pos(e);
      zoomer(Math.exp(-e.deltaY / 400), p[0], p[1]);
    },
    { passive: false }
  );
  t.addEventListener('keydown', function (e) {
    var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (d) {
      vue.x += d[0] * 80 * vue.ech;
      vue.y += d[1] * 80 * vue.ech;
      charger();
    } else if (e.key === '+') zoomer(1.6);
    else if (e.key === '-') zoomer(1 / 1.6);
    else if (e.key === 'Enter') detail({ x: vue.x, y: vue.y });
    else return;
    e.preventDefault();
  });
}

/** Quand ce point a-t-il été vu, et où le revoir dans les rushs. */
function detail(s) {
  vue.point = s;
  dessiner();
  var ll = res.p.inverse(s.x, s.y);
  var l = C.passages(
    res.g,
    res.places.filter((p) => res.cams.has(p.r.cam) && res.num.has(p.r.vol)),
    s.x,
    s.y,
    res.pixels
  );
  var d = $('detail');
  d.textContent = '';
  d.appendChild(h('h3', { class: 'sec-t' }, ll.lat.toFixed(5) + ', ' + ll.lon.toFixed(5)));
  if (!l.length) {
    d.appendChild(h('p', null, 'Pas vu avec les caméras et les vols cochés.'));
    return;
  }
  var total = l.reduce((a, x) => a + x.duree, 0);
  d.appendChild(
    h(
      'p',
      null,
      'Vu ' +
        duree(Math.max(1, total)) +
        ' en ' +
        pl(l.length, 'passage') +
        (l.length > 8 ? ', les 8 plus longs :' : ' :')
    )
  );
  d.appendChild(
    h(
      'ul',
      { class: 'passages' },
      l.slice(0, 8).map(function (x) {
        var nom = C.CAMERAS.find((c) => c.v === x.cam).l;
        var v = Math.floor(x.video || 0);
        return h(
          'li',
          null,
          h('strong', null, nom + (x.cam === 'zoom' ? ' x' + Math.round(x.zoom) : '')),
          ', vol ' +
            x.vol +
            ' à ' +
            heure(x.t) +
            ', ' +
            duree(Math.max(1, x.duree)) +
            ', à ' +
            Math.round(x.distance) +
            ' m. ',
          x.fichier
            ? 'À revoir : ' +
                x.fichier.replace(/\.srt$/i, '.MP4') +
                ' à ' +
                Math.floor(v / 60) +
                ':' +
                String(v % 60).padStart(2, '0')
            : 'Rush inconnu, faute de SRT.'
        );
      })
    )
  );
}

function classesAffichees() {
  if (reglage.teinte === 'temps') return DUREES;
  if (reglage.teinte === 'zoom') return ZOOMS;
  return res.camsPresentes.filter((c) => res.cams.has(c.v)).map((c) => ({ l: c.l, c: COULEURS[c.v] }));
}

/** Image de la vue affichée, avec sa légende et la source des cartes : elle doit se lire hors de l'appli. */
function enregistrer() {
  var t = vue.toile;
  var u = Math.max(12, t.width / 75); // taille du texte
  var img = document.createElement('canvas');
  img.width = t.width;
  img.height = t.height + Math.round(u * 5);
  var c = img.getContext('2d');
  c.fillStyle = '#FFFFFF';
  c.fillRect(0, 0, img.width, img.height);
  c.drawImage(t, 0, 0);
  c.fillStyle = '#111111';
  c.font = '700 ' + u + 'px Montserrat, sans-serif';
  c.fillText(
    'Zones regardées par le drone, ' +
      jour(vols[0].debut) +
      ', ' +
      pl(res.num.size, 'vol') +
      ' (' +
      [...res.cams].map((v) => C.CAMERAS.find((x) => x.v === v).l.toLowerCase()).join(', ') +
      ')',
    u,
    t.height + u * 1.7
  );
  c.font = '500 ' + u + 'px Montserrat, sans-serif';
  var x = u;
  classesAffichees().forEach(function (k) {
    c.fillStyle = 'rgb(' + k.c.join(',') + ')';
    c.fillRect(x, t.height + u * 2.7, u * 1.6, u);
    c.strokeStyle = '#444C58';
    c.strokeRect(x, t.height + u * 2.7, u * 1.6, u);
    c.fillStyle = '#111111';
    c.fillText(k.l, x + u * 2, t.height + u * 3.6);
    x += u * 3.2 + c.measureText(k.l).width;
  });
  c.fillText('© IGN', img.width - u - c.measureText('© IGN').width, t.height + u * 3.6);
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

depot();
