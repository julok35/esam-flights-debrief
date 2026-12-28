/* Carte de couverture : ce que la caméra du drone a regardé, projeté sur le relief. Calculs seulement, sans DOM ni
 * réseau (testés par test/couverture.test.js).
 *
 * Entrées : fichiers SRT de la carte SD (position, nacelle, focale, image par image) et logs de vol en CSV (Airdata ou Open DroneLog).
 * Le SRT du flux « Screen » (fichier _S) porte la focale de la caméra affichée sur la radiocommande : c'est lui qui dit
 * ce que le pilote regardait. Les fichiers _T, _W, _Z et _V disent seulement ce que chaque caméra enregistrait. */

export var CAMERAS = [
  { v: 'thermique', l: 'Thermique' },
  { v: 'zoom', l: 'Zoom' },
  { v: 'large', l: 'Grand angle' },
  { v: 'inconnue', l: 'Caméra inconnue' }
];

var RAD = Math.PI / 180;
var PAS_MS = 250; // une mesure sur quatre par seconde suffit : le drone et la nacelle bougent peu entre deux
var TROU_MS = 1500; // au-delà, l'enregistrement s'est interrompu : le temps manquant n'est pas compté
var DIAG = 43.267; // diagonale du format 24 x 36, base des focales équivalentes
export var PORTEE_MAX = 3000; // mètres
export var CIBLE = 0.5; // taille d'un animal, en mètres

/* ---------- Lecture des fichiers ---------- */

var fmtParis = null;
/** Heure locale de Paris (celle de la radiocommande, écrite dans les SRT) en temps universel, en millisecondes. */
export function parisVersUtc(a, m, j, h, mn, s, ms) {
  if (!fmtParis)
    fmtParis = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric'
    });
  var local = Date.UTC(a, m - 1, j, h, mn, s);
  function decalage(t) {
    var p = {};
    fmtParis.formatToParts(new Date(t)).forEach(function (x) {
      p[x.type] = Number(x.value);
    });
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
  }
  var t = local - decalage(local - 3600000);
  return t + (ms || 0);
}

function champ(bloc, nom) {
  var m = new RegExp(nom + '\\s*:\\s*(-?\\d+(?:\\.\\d+)?)').exec(bloc);
  return m ? Number(m[1]) : NaN;
}

/** Lit un SRT DJI. Rend { nom, suffixe, mesures } ou lève une erreur en français. */
export function lireSrt(texte, nom) {
  var blocs = String(texte).split(/\r?\n\r?\n/);
  var mesures = [];
  var vues = 0;
  var dernier = -Infinity;
  for (var i = 0; i < blocs.length; i++) {
    var b = blocs[i];
    var c = /(\d+):(\d\d):(\d\d)[,.](\d{3})\s*-->/.exec(b);
    if (!c) continue;
    vues += 1;
    var v = (Number(c[1]) * 3600 + Number(c[2]) * 60 + Number(c[3])) * 1000 + Number(c[4]);
    if (v - dernier < PAS_MS) continue;
    var d = /(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)(?:[.,](\d{1,3}))?/.exec(b);
    var e = {
      video: v / 1000,
      lat: champ(b, 'latitude'),
      lon: champ(b, 'longitude'),
      haut: champ(b, 'rel_alt'),
      abs: champ(b, 'abs_alt'),
      cap: champ(b, 'gb_yaw'),
      site: champ(b, 'gb_pitch'),
      focale: champ(b, 'focal_len'),
      numerique: champ(b, 'dzoom_ratio') || 1
    };
    if (!d || !isFinite(e.lat) || !isFinite(e.cap) || !isFinite(e.site) || !isFinite(e.haut)) continue;
    if (Math.abs(e.lat) < 0.01 && Math.abs(e.lon) < 0.01) continue; // pas encore de position GPS
    e.t = parisVersUtc(+d[1], +d[2], +d[3], +d[4], +d[5], +d[6], d[7] ? Number(d[7].padEnd(3, '0')) : 0);
    dernier = v;
    mesures.push(e);
  }
  if (!vues) throw new Error('ce fichier ne contient pas de sous-titres DJI');
  if (!mesures.length) throw new Error("pas de position ou d'orientation de nacelle dans ce fichier");
  var s = /_([A-Z])\.srt$/i.exec(nom || '');
  return { nom: nom, suffixe: s ? s[1].toUpperCase() : '', mesures: mesures };
}

/** Champs d'une ligne CSV, guillemets compris (messages de vol et métadonnées contiennent des virgules). */
function decouper(ligne, sep) {
  if (ligne.indexOf('"') < 0) return ligne.split(sep);
  var out = [''];
  var dedans = false;
  for (var i = 0; i < ligne.length; i++) {
    var c = ligne[i];
    if (c === '"') {
      if (dedans && ligne[i + 1] === '"') {
        out[out.length - 1] += '"';
        i += 1;
      } else dedans = !dedans;
    } else if (c === sep && !dedans) out.push('');
    else out[out.length - 1] += c;
  }
  return out;
}

/** Lit un log de vol en CSV : export d'Airdata, ou d'Open DroneLog. Unités lues dans l'en-tête (pieds ou mètres). */
export function lireLog(texte, nom) {
  var lignes = String(texte)
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/);
  var sep = lignes[0].split(';').length > lignes[0].split(',').length ? ';' : ',';
  var tetes = decouper(lignes[0], sep).map((x) => x.trim().toLowerCase());
  // Première colonne dont le nom, sans son unité, est dans la liste : « altitude(feet) », « height_m »
  function col() {
    var noms = [].slice.call(arguments);
    return tetes.findIndex((x) => noms.some((n) => x === n || x.indexOf(n + '(') === 0));
  }
  var odl = col('time_s') >= 0;
  var k = {
    date: col('datetime'),
    ms: odl ? col('time_s') : col('time'),
    lat: odl ? col('lat') : col('latitude'),
    lon: odl ? col('lng') : col('longitude'),
    haut: odl ? col('height_m', 'height_ft') : col('height_above_takeoff'),
    abs: odl ? col('altitude_m', 'altitude_ft') : col('altitude_above_sealevel'),
    cap: odl ? col('gimbal_yaw_deg') : col('gimbal_heading'),
    site: odl ? col('gimbal_pitch_deg') : col('gimbal_pitch'),
    meta: col('metadata')
  };
  if ((!odl && k.date < 0) || k.lat < 0 || k.haut < 0)
    throw new Error("ce CSV n'est pas un log de vol Airdata ou Open DroneLog");
  if (k.cap < 0 || k.site < 0) throw new Error("ce log ne contient pas l'orientation de la nacelle");
  function unite(i) {
    return i >= 0 && /feet|\(ft\)|_ft$/.test(tetes[i]) ? 0.3048 : 1;
  }
  var uh = unite(k.haut);
  var ua = unite(k.abs);
  var t0 = null;
  if (odl) {
    // Heure de départ en temps universel, dans les métadonnées de la première ligne
    try {
      var d0 = JSON.parse(decouper(lignes[1], sep)[k.meta]).start_time;
      t0 = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(d0) ? d0 : d0 + 'Z');
    } catch (e) {}
    if (!isFinite(t0) || t0 === null) throw new Error("ce log Open DroneLog n'indique pas l'heure du vol");
  }
  var mesures = [];
  var dernier = -Infinity;
  for (var i = 1; i < lignes.length; i++) {
    if (!lignes[i]) continue;
    var c = decouper(lignes[i], sep);
    var n = function (j) {
      if (j < 0 || c[j] === undefined || c[j].trim() === '') return NaN;
      return Number(sep === ';' ? c[j].replace(',', '.') : c[j]);
    };
    var ms = n(k.ms) * (odl ? 1000 : 1);
    var t = t0 + ms;
    if (!odl) {
      var d = /(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(c[k.date] || '');
      if (!d) continue;
      t = Date.UTC(+d[1], +d[2] - 1, +d[3], +d[4], +d[5], +d[6]);
      // La date est à la seconde près : le compteur en millisecondes prend le relais
      if (isFinite(ms)) {
        if (t0 === null) t0 = t - ms;
        t = t0 + ms;
      }
    }
    if (!isFinite(t) || t - dernier < PAS_MS) continue;
    var e = {
      t: t,
      lat: n(k.lat),
      lon: n(k.lon),
      haut: n(k.haut) * uh,
      abs: n(k.abs) * ua,
      cap: n(k.cap),
      site: n(k.site)
    };
    if (!isFinite(e.lat) || !isFinite(e.haut) || !isFinite(e.cap) || !isFinite(e.site)) continue;
    if (Math.abs(e.lat) < 0.01 && Math.abs(e.lon) < 0.01) continue;
    dernier = t;
    mesures.push(e);
  }
  if (!mesures.length) throw new Error('ce log ne contient aucune position');
  return { nom: nom, mesures: mesures };
}

/* ---------- Optique ---------- */

/** Vrai si les focales sont celles de l'objectif (4,5 mm) et non les équivalents 24 x 36 (24 mm). */
export function focalesReelles(srts) {
  return srts.some(function (s) {
    return s.mesures.some(function (m) {
      return m.focale > 0 && m.focale < 12;
    });
  });
}

/** Caméra et focale équivalente d'une mesure. La focale fait foi : sous x5, un fichier _Z peut contenir le grand angle. */
export function camera(m, suffixe, reelles) {
  var f = m.focale;
  var num = m.numerique || 1;
  if (!(f > 0)) return { cam: suffixe === 'T' ? 'thermique' : 'inconnue', f: 40 };
  var therm = reelles ? f > 8.5 && f < 9.6 : f >= 36 && f <= 60;
  if (suffixe === 'T' || (therm && suffixe !== 'Z' && suffixe !== 'W' && suffixe !== 'V'))
    return { cam: 'thermique', f: (reelles ? 40 : f) * num };
  var eq = (reelles ? f * (24 / 4.5) : f) * num;
  return { cam: eq < 60 ? 'large' : 'zoom', f: eq };
}

/** Demi-champs (tangentes) et angle d'un pixel, pour une focale équivalente. Vidéo 16/9 prise sur toute la largeur d'un
 * capteur 4/3 ; capteur thermique 640 x 512. Caméra inconnue : champ de la thermique, le plus prudent après le zoom. */
export function optique(cam, f) {
  var th = cam === 'thermique' || cam === 'inconnue';
  var l = th ? (DIAG * 5) / Math.sqrt(41) : DIAG * 0.8;
  var h = th ? (l * 4) / 5 : (l * 9) / 16;
  return { th: l / 2 / f, tv: h / 2 / f, pixel: l / f / (th ? 640 : 3840) };
}

/** Distance au-delà de laquelle un animal de 50 cm fait moins de `pixels` à l'image (0 : pas de limite de détail),
 * sans dépasser `max` mètres s'il est donné. */
export function portee(opt, pixels, max) {
  var loin = max > 0 ? Math.min(max, PORTEE_MAX) : PORTEE_MAX;
  return pixels > 0 ? Math.min(loin, CIBLE / (pixels * opt.pixel)) : loin;
}

/* ---------- Vols ---------- */

/** Répartit les fichiers par vol. Un SRT rejoint le log Airdata de la même heure ; sans log, un nouveau vol commence
 * après 5 minutes sans image ou quand l'altitude de référence du décollage change. */
export function constituerVols(srts, logs) {
  var vols = logs
    .slice()
    .sort((a, b) => a.mesures[0].t - b.mesures[0].t)
    .filter((l, i, tous) => !i || l.mesures[0].t !== tous[i - 1].mesures[0].t) // même vol déposé deux fois
    .map(function (l) {
      var m = l.mesures;
      return { log: l, srts: [], debut: m[0].t, fin: m[m.length - 1].t, deco: { lat: m[0].lat, lon: m[0].lon } };
    });
  var libres = [];
  srts
    .slice()
    .sort((a, b) => a.mesures[0].t - b.mesures[0].t)
    .forEach(function (s) {
      var a = s.mesures[0].t;
      var b = s.mesures[s.mesures.length - 1].t;
      var v = vols.find((x) => (a + b) / 2 > x.debut - 30000 && (a + b) / 2 < x.fin + 30000);
      if (v) {
        v.srts.push(s);
        return;
      }
      var ref = s.mesures[0].abs - s.mesures[0].haut;
      var d = libres[libres.length - 1];
      if (!d || a - d.fin > 300000 || Math.abs(ref - d.ref) > 2) {
        d = { log: null, srts: [], debut: a, fin: b, ref: ref, deco: null };
        libres.push(d);
      }
      d.srts.push(s);
      d.fin = Math.max(d.fin, b);
    });
  // Drone filmé posé, avant le décollage ou après l'atterrissage : ce point sert à caler l'altitude
  libres.forEach(function (v) {
    var m = trajet(v);
    var p = pose(m) || pose(m.slice().reverse());
    if (p) v.deco = { lat: p.lat, lon: p.lon, haut: p.haut };
  });
  return vols
    .concat(libres)
    .sort((a, b) => a.debut - b.debut)
    .map(function (v, i) {
      v.numero = i + 1;
      return v;
    });
}

/** Premier point de la liste si le drone y est posé : hauteur nulle et immobile 3 secondes. La hauteur seule ne suffit
 * pas : en montagne, elle repasse par zéro en plein vol dès que le drone descend sous le niveau du décollage. */
function pose(m) {
  if (Math.abs(m[0].haut) > 2) return null;
  for (var i = 0; i < m.length && Math.abs(m[i].t - m[0].t) < 3000; i++)
    if (distance(m[i], m[0]) > 0.6 || Math.abs(m[i].haut - m[0].haut) > 0.4) return null;
  return m[0];
}

/** Écart médian, en mètres, entre les positions des SRT et du log aux mêmes instants : grand si les horloges diffèrent. */
export function ecartHorloge(v) {
  if (!v.log || !v.srts.length) return 0;
  var l = v.log.mesures;
  var ds = [];
  v.srts.forEach(function (s) {
    for (var i = 0; i < s.mesures.length; i += 20) {
      var m = s.mesures[i];
      var p = plusProche(l, m.t);
      if (Math.abs(p.t - m.t) < 1500) ds.push(distance(m, p));
    }
  });
  ds.sort((a, b) => a - b);
  return ds.length ? ds[ds.length >> 1] : 0;
}
function plusProche(l, t) {
  return l[indiceProche(l, t)];
}
function indiceProche(l, t) {
  var a = 0;
  var b = l.length - 1;
  while (b - a > 1) {
    var m = (a + b) >> 1;
    if (l[m].t < t) a = m;
    else b = m;
  }
  return Math.abs(l[a].t - t) < Math.abs(l[b].t - t) ? a : b;
}
function distance(a, b) {
  var y = (a.lat - b.lat) * 111195;
  var x = (a.lon - b.lon) * 111195 * Math.cos(a.lat * RAD);
  return Math.hypot(x, y);
}

/** Positions d'un vol dans l'ordre du temps, sans doublon entre les fichiers des différentes caméras. */
export function trajet(v) {
  if (v.log) return v.log.mesures;
  var tout = [];
  v.srts.forEach((s) => tout.push.apply(tout, s.mesures));
  tout.sort((a, b) => a.t - b.t);
  var dernier = -Infinity;
  return tout.filter(function (m) {
    if (m.t - dernier < PAS_MS * 0.8) return false;
    dernier = m.t;
    return true;
  });
}

/** Phase de recherche d'un vol, sans l'aller ni le retour : { debut, fin } en millisecondes.
 * Aller : le drone monte ou s'éloigne d'un bon pas. Il finit dès que le drone ralentit en l'air, ou revient vers le
 * décollage. Une pause ou un demi-tour près du décollage ne compte pas : la recherche a lieu là où le drone passe
 * l'essentiel de son temps. Retour : la même chose, lue depuis l'atterrissage. Estimation, à ajuster par le pilote. */
export function recherche(v) {
  var m = trajet(v);
  var deco = v.deco || m[0];
  var a = finTransit(m, deco);
  var b = finTransit(m.slice().reverse(), Math.abs(m[m.length - 1].haut) < 15 ? m[m.length - 1] : deco);
  // Vol sans phase lente reconnue (aller et retour se rejoignent) : tout garder plutôt que tout écarter
  if (b.t - a.t < 0.2 * (v.fin - v.debut)) return { debut: v.debut, fin: v.fin };
  return { debut: a.t, fin: b.t };
}
var FENETRE = 10000; // millisecondes
var LENT = 3; // mètres par seconde
function finTransit(m, base) {
  var j = 0;
  var loin = 0;
  var ds = m.map((x) => distance(x, base));
  var pres = 0.5 * ds.slice().sort((a, b) => a - b)[ds.length >> 1]; // moitié de la distance médiane
  for (var i = 0; i < m.length; i++) {
    var d = ds[i];
    // En l'air : la hauteur peut être négative quand la recherche se fait plus bas que le décollage
    var enVol = Math.abs(m[i].haut) >= 20 || d >= 80;
    if (d < pres) continue;
    if (loin - d > 25 && enVol) return m[i];
    loin = Math.max(loin, d);
    j = Math.max(j, i);
    while (j < m.length - 1 && Math.abs(m[j].t - m[i].t) < FENETRE) j += 1;
    var dt = Math.abs(m[j].t - m[i].t) / 1000;
    if (!enVol || dt < FENETRE / 1000) continue;
    if (Math.hypot(distance(m[i], m[j]), m[j].haut - m[i].haut) / dt < LENT) return m[i];
  }
  return m[m.length - 1];
}

function ecartAngle(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/** Regroupe les mesures consécutives prises du même point dans la même direction : un vol stationnaire = un regard. */
function regrouper(liste) {
  var out = [];
  var g = null;
  liste.forEach(function (r) {
    if (
      g &&
      g.cam === r.cam &&
      g.fichier === r.fichier &&
      Math.abs(r.f / g.f - 1) < 0.03 &&
      r.t - g.t - g.dt * 1000 < TROU_MS &&
      ecartAngle(r.cap, g.cap) < 14 / g.f + 0.2 &&
      Math.abs(r.site - g.site) < 14 / g.f + 0.2 &&
      Math.abs(r.haut - g.haut) < 3 &&
      distance(r, g) < 3
    ) {
      g.dt += r.dt;
      return;
    }
    g = r;
    out.push(g);
  });
  return out;
}

/** Liste des regards d'une série de vols.
 * source 'ecran' : ce qui était affiché sur la radiocommande (SRT du flux Screen), complété par le log Airdata (caméra
 * inconnue) quand rien n'enregistrait. source 'enregistre' : ce que chaque caméra a filmé, affichée ou non. */
export function regards(vols, source) {
  var tous = [];
  vols.forEach(function (v) {
    tous.push.apply(tous, v.srts);
  });
  var reelles = focalesReelles(tous);
  var out = [];
  vols.forEach(function (v) {
    var ecran = source === 'ecran';
    var plages = [];
    v.srts
      .filter((s) => (s.suffixe === 'S') === ecran)
      .forEach(function (s) {
        var m = s.mesures;
        plages.push([m[0].t, m[m.length - 1].t]);
        out.push.apply(
          out,
          regrouper(
            m.map(function (e, i) {
              var c = camera(e, s.suffixe, reelles);
              var suite = i + 1 < m.length ? m[i + 1].video - e.video : PAS_MS / 1000;
              return {
                vol: v.numero,
                cam: c.cam,
                f: c.f,
                t: e.t,
                video: e.video,
                fichier: s.nom,
                lat: e.lat,
                lon: e.lon,
                haut: e.haut,
                abs: e.abs,
                cap: e.cap,
                site: e.site,
                dt: suite * 1000 > TROU_MS ? PAS_MS / 1000 : suite
              };
            })
          )
        );
      });
    if (ecran && v.log) {
      var l = v.log.mesures;
      var reste = [];
      l.forEach(function (e, i) {
        if (Math.abs(e.haut) < 1 || plages.some((p) => e.t >= p[0] - 500 && e.t <= p[1] + 500)) return;
        var suite = i + 1 < l.length ? (l[i + 1].t - e.t) / 1000 : 0;
        reste.push({
          vol: v.numero,
          cam: 'inconnue',
          f: 40,
          t: e.t,
          video: null,
          fichier: null,
          lat: e.lat,
          lon: e.lon,
          haut: e.haut,
          abs: e.abs,
          cap: e.cap,
          site: e.site,
          dt: suite * 1000 > TROU_MS ? 0 : suite
        });
      });
      out.push.apply(out, regrouper(reste));
    }
  });
  return out;
}

/* ---------- Projection sur le relief ---------- */

/* Grille : { w, h, pas, x0, y1, z } en mètres au sol dans un plan local, ligne 0 au nord ; z en Float32Array,
 * NaN sans altitude. repere(lat, lon) donne { x, y } dans ce plan (js/ign.js). */

export function altitude(g, x, y) {
  var i = Math.floor((x - g.x0) / g.pas);
  var j = Math.floor((g.y1 - y) / g.pas);
  return i < 0 || j < 0 || i >= g.w || j >= g.h ? NaN : g.z[j * g.w + i];
}

function visee(cap, site) {
  var a = cap * RAD;
  var s = site * RAD;
  return {
    a: a,
    s: s,
    // axe de visée, droite et haut de l'image (est, nord, haut)
    f: [Math.sin(a) * Math.cos(s), Math.cos(a) * Math.cos(s), Math.sin(s)],
    r: [Math.cos(a), -Math.sin(a), 0],
    u: [-Math.sin(a) * Math.sin(s), -Math.cos(a) * Math.sin(s), Math.cos(s)]
  };
}

/** Appelle voir(indice, distance) une fois par case du terrain réellement vue : dans le champ, à portée, et non
 * masquée par le relief. Le balayage avance du drone vers le lointain et garde la pente la plus haute rencontrée. */
export function balayer(g, c, cap, site, opt, lim, marque, no, voir) {
  var o = visee(cap, site);
  var coins = [];
  [-1, 1].forEach(function (sh) {
    [-1, 1].forEach(function (sv) {
      coins.push(
        [0, 1, 2].map(function (k) {
          return o.f[k] + sh * opt.th * o.r[k] + sv * opt.tv * o.u[k];
        })
      );
    });
  });
  // Le point à la verticale du drone est-il dans le champ ? Alors toutes les directions sont à balayer.
  var nadir = o.f[2] < 0 && Math.abs(o.u[2] / o.f[2]) <= opt.tv;
  var demi = nadir
    ? Math.PI
    : Math.max.apply(
        null,
        coins.map(function (d) {
          var av = d[0] * Math.sin(o.a) + d[1] * Math.cos(o.a);
          return Math.abs(Math.atan2(d[0] * o.r[0] + d[1] * o.r[1], av));
        })
      );
  var haut = [0, 1, 2].map((k) => o.f[k] + opt.tv * o.u[k]);
  var penteMax = Math.max.apply(
    null,
    coins.concat([haut]).map((d) => d[2] / Math.max(1e-6, Math.hypot(d[0], d[1])))
  );
  if (o.s + Math.atan(opt.tv) >= Math.PI / 2) penteMax = Infinity;
  var rayon = penteMax < -0.01 ? Math.min(lim, (c.z - g.zmin) / -penteMax + 2 * g.pas) : lim;
  if (!(rayon > 0)) return;
  var n = Math.max(1, Math.ceil((2 * demi * rayon) / (g.pas * 0.9)));
  var pas = g.pas * 0.9;
  for (var q = 0; q <= n; q++) {
    var a = o.a - demi + (2 * demi * q) / n;
    var sx = Math.sin(a);
    var sy = Math.cos(a);
    var pmax = -Infinity;
    for (var d = pas / 2; d <= rayon; d += pas) {
      var i = Math.floor((c.x + sx * d - g.x0) / g.pas);
      var j = Math.floor((g.y1 - c.y - sy * d) / g.pas);
      if (i < 0 || j < 0 || i >= g.w || j >= g.h) break;
      var k = j * g.w + i;
      var dz = g.z[k] - c.z;
      if (dz !== dz) continue;
      var pente = dz / d;
      // Tolérance d'une demi-case en hauteur : sinon l'escalier de la grille masque les pentes rasantes
      if (pente + g.pas / 2 / d < pmax) continue;
      if (pente > pmax) pmax = pente;
      if (marque[k] === no) continue;
      var dx = sx * d;
      var dy = sy * d;
      var av = dx * o.f[0] + dy * o.f[1] + dz * o.f[2];
      if (av > 0) {
        var dist = Math.sqrt(d * d + dz * dz);
        if (
          dist <= lim &&
          Math.abs(dx * o.r[0] + dy * o.r[1]) <= opt.th * av &&
          Math.abs(dx * o.u[0] + dy * o.u[1] + dz * o.u[2]) <= opt.tv * av
        ) {
          marque[k] = no;
          voir(k, dist);
        }
      }
      if (pmax > penteMax) break;
    }
  }
}

/** Altitude du drone, calée sur le relief au point de décollage : les altitudes absolues du drone peuvent être fausses
 * de plusieurs dizaines de mètres (baromètre, ou hauteur sur l'ellipsoïde). Vol sans point au sol : l'erreur mesurée
 * sur les autres vols de l'intervention est retirée. En dernier repli, l'altitude absolue telle quelle.
 * v.calage : 'sol', 'vols' ou 'aucun'. */
export function placer(g, repere, vols, liste) {
  var base = {};
  var erreurs = [];
  vols.forEach(function (v) {
    var p = v.deco && repere(v.deco.lat, v.deco.lon);
    var z = p ? altitude(g, p.x, p.y) - (v.deco.haut || 0) : NaN;
    base[v.numero] = z;
    var m = v.srts.length ? v.srts[0].mesures[0] : null;
    if (isFinite(z) && m && isFinite(m.abs)) erreurs.push(m.abs - m.haut - z);
  });
  erreurs.sort((a, b) => a - b);
  var erreur = erreurs.length ? erreurs[erreurs.length >> 1] : NaN;
  vols.forEach(function (v) {
    v.calage = isFinite(base[v.numero]) ? 'sol' : isFinite(erreur) ? 'vols' : 'aucun';
  });
  return liste.map(function (r) {
    var p = repere(r.lat, r.lon);
    var z = isFinite(base[r.vol]) ? base[r.vol] + r.haut : r.abs - (isFinite(erreur) ? erreur : 0);
    var sol = altitude(g, p.x, p.y);
    if (z < sol + 1.5) z = sol + 1.5;
    return { r: r, x: p.x, y: p.y, z: z, opt: optique(r.cam, r.f) };
  });
}

/** Cumule le temps passé sur chaque case, par vol et par caméra. Rend la main au navigateur régulièrement.
 * Résultat : { couches: [{ vol, cam, temps }] (temps en centièmes de seconde), grossissement: [{ vol, max }] }. */
export async function cumuler(g, places, pixels, suivre, max) {
  var n = g.w * g.h;
  var marque = new Uint32Array(n);
  var couches = {};
  var gros = {};
  var pause = Date.now();
  for (var i = 0; i < places.length; i++) {
    var p = places[i];
    var id = p.r.vol + ' ' + p.r.cam;
    var c = couches[id] || (couches[id] = { vol: p.r.vol, cam: p.r.cam, temps: new Uint16Array(n) });
    var z = null;
    if (p.r.cam === 'zoom') z = gros[p.r.vol] || (gros[p.r.vol] = { vol: p.r.vol, max: new Float32Array(n) });
    ajouter(g, p, portee(p.opt, pixels, max), marque, i + 1, c.temps, z && z.max);
    if (Date.now() - pause > 40) {
      if (suivre && suivre((i + 1) / places.length) === false) return null;
      await new Promise((ok) => setTimeout(ok, 0));
      pause = Date.now();
    }
  }
  return { couches: Object.values(couches), grossissement: Object.values(gros) };
}
function ajouter(g, p, lim, marque, no, temps, max) {
  var x = p.r.f / 24;
  var centiemes = Math.max(1, Math.round(p.r.dt * 100));
  balayer(g, p, p.r.cap, p.r.site, p.opt, lim, marque, no, function (k) {
    temps[k] = Math.min(65535, temps[k] + centiemes);
    if (max && x > max[k]) max[k] = x;
  });
}

/** Le point (x, y) était-il vu depuis ce regard ? Rend la distance, ou 0. */
export function voit(g, p, x, y, pixels, max) {
  var dx = x - p.x;
  var dy = y - p.y;
  var dz = altitude(g, x, y) - p.z;
  var dist = Math.hypot(dx, dy, dz);
  if (!(dist <= portee(p.opt, pixels, max))) return 0;
  var o = visee(p.r.cap, p.r.site);
  var av = dx * o.f[0] + dy * o.f[1] + dz * o.f[2];
  if (
    av <= 0 ||
    Math.abs(dx * o.r[0] + dy * o.r[1]) > p.opt.th * av ||
    Math.abs(dx * o.u[0] + dy * o.u[1] + dz * o.u[2]) > p.opt.tv * av
  )
    return 0;
  var d = Math.hypot(dx, dy);
  for (var s = g.pas; s < d - g.pas; s += g.pas * 0.9) {
    var h = altitude(g, p.x + (dx * s) / d, p.y + (dy * s) / d) - p.z;
    if (h > (dz * s) / d + g.pas / 2) return 0;
  }
  return dist;
}

/** Passages de la caméra sur un point : fichier et instant de la vidéo où le revoir, du plus long au plus court. */
export function passages(g, places, x, y, pixels, max) {
  var out = [];
  var e = null;
  places.forEach(function (p) {
    var d = voit(g, p, x, y, pixels, max);
    if (!d) return;
    if (e && e.fichier === p.r.fichier && e.vol === p.r.vol && e.cam === p.r.cam && p.r.t - e.fin < 2500) {
      e.duree += p.r.dt;
      e.fin = p.r.t + p.r.dt * 1000;
      e.distance = Math.min(e.distance, d);
      e.zoom = Math.max(e.zoom, p.r.f / 24);
      return;
    }
    e = {
      vol: p.r.vol,
      cam: p.r.cam,
      fichier: p.r.fichier,
      video: p.r.video,
      t: p.r.t,
      fin: p.r.t + p.r.dt * 1000,
      duree: p.r.dt,
      distance: d,
      zoom: p.r.f / 24
    };
    out.push(e);
  });
  return out.sort((a, b) => b.duree - a.duree);
}

/** Additionne des résultats partiels de cumuler(), calculés chacun sur une partie des regards. */
export function fusionner(parts) {
  var couches = {};
  var gros = {};
  parts.forEach(function (r) {
    r.couches.forEach(function (c) {
      var id = c.vol + ' ' + c.cam;
      if (!couches[id]) return void (couches[id] = c);
      var t = couches[id].temps;
      for (var i = 0; i < t.length; i++) if (c.temps[i]) t[i] = Math.min(65535, t[i] + c.temps[i]);
    });
    r.grossissement.forEach(function (z) {
      if (!gros[z.vol]) return void (gros[z.vol] = z);
      var m = gros[z.vol].max;
      for (var i = 0; i < m.length; i++) if (z.max[i] > m[i]) m[i] = z.max[i];
    });
  });
  return { couches: Object.values(couches), grossissement: Object.values(gros) };
}

/* ---------- Dégradé, de la zone la moins regardée à la plus regardée ---------- */

/** Bornes du dégradé pour une durée par case (secondes, 0 : pas vue) : { min, max }, ou null si rien n'a été vu.
 * Les 2 % de cases extrêmes, de chaque côté, sont ramenées aux bornes : sans cela, un seul point fixé longtemps
 * laisserait tout le reste en bleu. */
export function bornesDegrade(val) {
  var PAR = 256; // finesse : 256 classes par doublement de durée
  var classes = new Uint32Array(20 * PAR);
  var n = 0;
  for (var i = 0; i < val.length; i++)
    if (val[i] > 0) {
      classes[Math.min(classes.length - 1, Math.round(Math.log2(1 + val[i]) * PAR))] += 1;
      n += 1;
    }
  if (!n) return null;
  function rang(part) {
    var s = 0;
    for (var k = 0; k < classes.length; k++) {
      s += classes[k];
      if (s > part * n) return Math.pow(2, k / PAR) - 1;
    }
    return Math.pow(2, k / PAR) - 1;
  }
  return { min: rang(0.02), max: rang(0.98) };
}
/** Rend la fonction qui place une durée dans le dégradé, de 0 (la moins regardée) à 1 (la plus regardée). Échelle logarithmique : passer
 * de 5 à 10 s compte autant que de 1 à 2 min. */
export function degre(b) {
  var a = Math.log2(1 + b.min);
  var l = Math.log2(1 + b.max) - a;
  return (v) => (l > 0 ? Math.min(1, Math.max(0, (Math.log2(1 + v) - a) / l)) : 1);
}
/** Durée au milieu du dégradé. */
export function milieuDegrade(b) {
  return Math.sqrt((1 + b.min) * (1 + b.max)) - 1;
}

/* ---------- Zone scannée ---------- */

/* Passer à l'image ne suffit pas : une zone est scannée quand le vol a l'allure d'une recherche. Critères donnés par le
 * responsable ; la fenêtre d'une minute et la définition d'un arrêt sont des choix de calcul. */
export var SEUILS = {
  vitesse: 10, // m/s, au plus
  sol: 200, // mètres entre le drone et le sol survolé, au plus
  distance: 200, // mètres entre la caméra et le terrain vu, au plus
  arret: 1, // m/s : en dessous, le drone est à l'arrêt
  dureeArret: 3000, // millisecondes
  autour: 60000 // un arrêt et un changement de caméra sont cherchés jusqu'à une minute avant et après
};
export var CRITERES = ['vitesse', 'arrets', 'cameras', 'sol', 'distance'];
var ECART_MAX = 5000; // millisecondes entre deux positions : au-delà, la vitesse n'est pas connue

/** Vitesse du drone (m/s, sur 2 secondes, montée comprise) à chaque point d'un trajet, et arrêts [[début, fin], ...]. */
export function allure(m) {
  var v = new Float64Array(m.length);
  var arrets = [];
  var a = 0;
  var b = 0;
  var d = null;
  for (var i = 0; i < m.length; i++) {
    while (m[i].t - m[a].t > 1000) a += 1;
    while (b < m.length - 1 && m[b + 1].t - m[i].t <= 1000) b += 1;
    // Log peu dense : à défaut de point dans la seconde, le voisin
    var x = m[a === i && i && m[i].t - m[i - 1].t < ECART_MAX ? i - 1 : a];
    var y = m[b === i && i < m.length - 1 && m[i + 1].t - m[i].t < ECART_MAX ? i + 1 : b];
    v[i] = y.t > x.t ? (Math.hypot(distance(x, y), y.haut - x.haut) * 1000) / (y.t - x.t) : NaN;
    if (!(v[i] < SEUILS.arret)) d = null;
    else if (d && m[i].t - d[1] < ECART_MAX) d[1] = m[i].t;
    else arrets.push((d = [m[i].t, m[i].t]));
  }
  return { vitesses: v, arrets: arrets.filter((p) => p[1] - p[0] >= SEUILS.dureeArret) };
}

/** Note dans chaque regard placé les critères non remplis : r.manque, liste de clés de CRITERES. Un critère invérifiable
 * (caméra affichée inconnue, position absente) n'écarte rien. « distance » se juge case par case, au cumul. */
export function evaluer(g, vols, places) {
  var ecran = regards(vols, 'ecran').filter((r) => r.cam !== 'inconnue');
  var parVol = {};
  vols.forEach(function (v) {
    var m = trajet(v);
    var affichees = []; // caméra affichée : [début, fin, caméra], sans coupure
    ecran.forEach(function (r) {
      if (r.vol !== v.numero) return;
      var d = affichees[affichees.length - 1];
      var fin = r.t + r.dt * 1000;
      if (d && d[2] === r.cam && r.t - d[1] < TROU_MS) d[1] = fin;
      else affichees.push([r.t, fin, r.cam]);
    });
    parVol[v.numero] = { m: m, allure: allure(m), affichees: affichees };
  });
  places.forEach(function (p) {
    var v = parVol[p.r.vol];
    var fin = p.r.t + p.r.dt * 1000;
    var pres = (x) => x[0] <= fin + SEUILS.autour && x[1] >= p.r.t - SEUILS.autour;
    var manque = [];
    var i = indiceProche(v.m, (p.r.t + fin) / 2);
    if (Math.abs(v.m[i].t - (p.r.t + fin) / 2) < ECART_MAX && v.allure.vitesses[i] > SEUILS.vitesse)
      manque.push('vitesse');
    if (!v.allure.arrets.some(pres)) manque.push('arrets');
    if (new Set(v.affichees.filter(pres).map((x) => x[2])).size === 1) manque.push('cameras');
    if (p.z - altitude(g, p.x, p.y) > SEUILS.sol) manque.push('sol');
    p.r.manque = manque;
  });
}

/* ---------- Zone de vol entourée par le pilote ---------- */

/** Le point (x, y) est-il dans le tracé [[x, y], ...], refermé d'office ? */
export function dansTrace(trace, x, y) {
  var dedans = false;
  for (var i = 0, j = trace.length - 1; i < trace.length; j = i++) {
    var a = trace[i];
    var b = trace[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) dedans = !dedans;
  }
  return dedans;
}

/** Moments passés dans la zone : [[début, fin], ...] à partir de points { t, dedans } dans l'ordre du temps. Une sortie
 * de moins de 5 secondes ne coupe pas le moment. */
export function moments(points) {
  var out = [];
  points.forEach(function (p) {
    if (!p.dedans) return;
    var d = out[out.length - 1];
    if (d && p.t - d[1] < 5000) d[1] = p.t;
    else out.push([p.t, p.t]);
  });
  return out.map((m) => [m[0] - 500, m[1] + 500]);
}
