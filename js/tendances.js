/* Tableau de bord (sans DOM, testé sous Node) : tendances et récurrences sur un ensemble de fiches.
 * - tendance : les derniers debriefs comparés aux précédents (jamais de pourcentage sur trois fiches) ;
 * - récurrences : ce qui revient d'un debrief à l'autre, par thème, avec les fiches concernées ;
 * - évolution : debriefs par mois, par trimestre ou par année selon l'étendue de la période.
 * Les signaux ci-dessous disent quelles réponses de questionnaire.json sont suivies ; un signal dont la clé n'existe
 * plus dans le questionnaire est ignoré. */
import {
  fieldVisible,
  effective,
  isEmpty,
  indexFields,
  optionsOf,
  gridState,
  gridFilled,
  nonEngage,
  itemsDecrits
} from './model.js';
import { ficheDate } from './history.js';
import { avecQuasiIncident } from './coherence.js';

/* ---------- Tendance ---------- */

// Il faut au moins 6 fiches pour comparer (3 contre 3) ; au plus les 10 dernières contre les 10 précédentes
export var TENDANCE_MIN = 6;
var TENDANCE_MAX = 10;

/** Fiches de la plus ancienne à la plus récente (date d'intervention, puis création). */
export function chrono(fiches) {
  return fiches.slice().sort(function (a, b) {
    var ka = ficheDate(a) + ' ' + (a.cree || ''),
      kb = ficheDate(b) + ' ' + (b.cree || '');
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

/**
 * Tendance d'un point sur une base chronologique : les k derniers debriefs contre les k précédents.
 * null tant qu'il n'y a pas assez de recul. Hausse ou baisse : au moins 2 debriefs et 20 points d'écart.
 */
export function tendance(base, has) {
  var n = base.length;
  if (n < TENDANCE_MIN) return null;
  var k = Math.min(Math.floor(n / 2), TENDANCE_MAX);
  var a = base.slice(n - k).filter(has).length;
  var b = base.slice(n - 2 * k, n - k).filter(has).length;
  var net = Math.abs(a - b) >= 2 && (Math.abs(a - b) * 100) / k >= 20;
  return { sens: !net ? 'stable' : a > b ? 'hausse' : 'baisse', recents: a, precedents: b, k: k };
}

var SENS = { hausse: 'En hausse', baisse: 'En baisse', stable: 'Stable' };

/** Sens d'une tendance en clair : « En hausse », « En baisse » ou « Stable ». */
export function tendanceSens(t) {
  return t ? SENS[t.sens] : '';
}

/** Les chiffres derrière la tendance : « 3 des 5 derniers, contre 1 des 5 précédents ». */
export function tendanceDetail(t) {
  if (!t) return '';
  var d = t.recents + ' des ' + t.k + ' derniers';
  var p = t.precedents + ' des ' + t.k + ' précédents';
  return t.sens === 'stable' ? d + ', ' + p : d + ', contre ' + p;
}

export function tendanceTexte(t) {
  return t ? tendanceSens(t) + ' : ' + tendanceDetail(t) : '';
}

/** Nombre de debriefs consécutifs, en partant du plus récent, qui présentent le point. */
function serie(base, has) {
  var n = 0;
  for (var i = base.length - 1; i >= 0 && has(base[i]); i--) n += 1;
  return n;
}

/* ---------- Signaux suivis ---------- */

export var THEMES = [
  { id: 'securite', l: 'Sécurité des vols' },
  { id: 'meteo', l: 'Météo' },
  { id: 'preparation', l: 'Préparation et mise en place' },
  { id: 'recherche', l: 'Recherche' },
  { id: 'materiel', l: 'Matériel' },
  { id: 'prospective', l: 'Prospective' }
];

/* Un signal : { id, theme, l (titre), type, key, ... }.
 * type 'options' : options d'un champ à choix ; 'grille' : lignes d'une grille à la valeur `valeur` ;
 * 'items' : sous-champ `sub` des fiches d'un bloc répété (F7).
 * point : true si c'est un point à surveiller, classé dans « Ce qui revient » (false : simple constat).
 * engage : true pour ne compter que les debriefs où le drone a été engagé.
 * sauf : options ignorées (« Rien », « Tout était prêt »...). seulement : seules options retenues (la météo citée
 * dans une autre question). base : clés dont une réponse suffit pour compter la
 * fiche dans la base (par défaut la clé du signal). si : condition sur une autre réponse. aussi : valeurs d'un bloc
 * répété ajoutées à celles du champ. libelles : libellé propre à une option. detail : précision par option, lue dans
 * un champ « par option » (F14 : aurait changé l'issue). */
export var SIGNAUX = [
  {
    id: 'quasi',
    theme: 'securite',
    l: 'Quasi-incidents, par catégorie',
    court: 'Quasi-incident',
    type: 'options',
    key: 'c1_categories',
    base: ['c1'],
    aussi: { key: 'f7', sub: 'categorie' },
    point: true
  },
  { id: 'quasi-moment', theme: 'securite', l: 'Moment des quasi-incidents', type: 'items', key: 'f7', sub: 'moment' },
  {
    id: 'quasi-gravite',
    theme: 'securite',
    l: 'Gravité potentielle des quasi-incidents',
    type: 'items',
    key: 'f7',
    sub: 'gravite'
  },
  { id: 'quasi-evite', theme: 'securite', l: "Ce qui a évité l'accident", type: 'items', key: 'f7', sub: 'evite' },
  {
    id: 'obstacles',
    theme: 'securite',
    l: "Obstacles repérés à l'installation",
    court: 'Obstacle repéré',
    type: 'options',
    key: 'f6_obstacles_reperes',
    base: ['f6', 'f6_obstacles_reperes'],
    detail: { key: 'f6_obstacles_trajectoire', eq: 'sur-trajectoire', l: 'sur la trajectoire' },
    point: true
  },
  {
    id: 'meteo-conditions',
    theme: 'meteo',
    l: 'Conditions météo pendant le vol',
    court: 'Conditions météo',
    type: 'options',
    key: 'c6',
    sauf: ['rien'],
    point: true
  },
  {
    id: 'meteo-effets',
    theme: 'meteo',
    l: 'Effet de la météo sur le vol',
    court: 'Effet de la météo',
    type: 'options',
    key: 'f15_effets',
    sauf: ['aucun'],
    point: true
  },
  {
    id: 'meteo-prevision',
    theme: 'meteo',
    l: 'Météo rencontrée et prévision',
    court: 'Prévision météo',
    type: 'options',
    key: 'f15_prevision',
    sauf: ['oui'],
    libelles: {
      'non-pire': 'Pire que la prévision',
      'non-meilleure': 'Meilleure que la prévision'
    },
    point: true
  },
  // La météo citée dans d'autres questions : rappelée ici, déjà classée dans son thème d'origine
  {
    id: 'meteo-quasi',
    theme: 'meteo',
    l: 'Quasi-incidents liés à la météo',
    type: 'options',
    key: 'c1_categories',
    base: ['c1'],
    aussi: { key: 'f7', sub: 'categorie' },
    seulement: ['meteo'],
    libelles: { meteo: 'Quasi-incident de catégorie Météo' }
  },
  {
    id: 'meteo-non-engage',
    theme: 'meteo',
    l: 'Drone non engagé à cause de la météo',
    type: 'options',
    key: 'ne1',
    seulement: ['meteo'],
    libelles: { meteo: 'Non engagé : météo' }
  },
  {
    id: 'meteo-prepa',
    theme: 'meteo',
    l: 'Météo non préparée avant le décollage',
    type: 'options',
    key: 'f3_manque',
    base: ['f3'],
    seulement: ['meteo'],
    libelles: { meteo: 'Météo absente de la préparation du pilote' }
  },
  {
    id: 'meteo-vue',
    theme: 'meteo',
    l: 'Vue masquée par le brouillard ou les nuages',
    type: 'options',
    key: 'f4_masque',
    base: ['f4'],
    seulement: ['brouillard-nuages'],
    libelles: { 'brouillard-nuages': 'Vue masquée par le brouillard ou les nuages' }
  },
  {
    id: 'materiel-depart',
    theme: 'preparation',
    l: 'Matériel pas prêt au départ',
    court: 'Matériel au départ',
    type: 'options',
    key: 'f1',
    sauf: ['tout-pret'],
    point: true
  },
  {
    id: 'infos',
    theme: 'preparation',
    l: 'Informations manquantes avant de partir',
    court: 'Information manquante',
    type: 'options',
    key: 'f2',
    sauf: ['rien'],
    point: true
  },
  {
    id: 'prepa',
    theme: 'preparation',
    l: 'Préparation du pilote incomplète',
    court: 'Préparation du pilote',
    type: 'options',
    key: 'f3',
    sauf: ['complete'],
    point: true
  },
  {
    id: 'prepa-manque',
    theme: 'preparation',
    l: 'Préparation du pilote : ce qui manquait',
    court: 'Préparation, ce qui manquait',
    type: 'options',
    key: 'f3_manque',
    base: ['f3'],
    point: true
  },
  {
    id: 'prepa-pourquoi',
    theme: 'preparation',
    l: 'Préparation du pilote : pourquoi',
    type: 'options',
    key: 'f3_pourquoi',
    base: ['f3']
  },
  {
    id: 'decollage',
    theme: 'preparation',
    l: 'Point de décollage non choisi sur le relief',
    court: 'Point de décollage',
    type: 'options',
    key: 'f5_choix',
    sauf: ['analyse-relief'],
    point: true
  },
  {
    id: 'meilleur-point',
    theme: 'preparation',
    l: 'Meilleur point de décollage, avec du recul',
    court: 'Point de décollage',
    type: 'options',
    key: 'f5_meilleur',
    sauf: ['non'],
    libelles: { oui: 'Un meilleur point initial existait' },
    point: true
  },
  {
    id: 'repositionnement',
    theme: 'preparation',
    l: 'Repositionnements : pourquoi',
    court: 'Repositionnement',
    type: 'options',
    key: 'f5_pourquoi',
    base: ['f5_repositionne'],
    point: true
  },
  {
    id: 'vue',
    theme: 'preparation',
    l: 'Vue sur la zone masquée par',
    court: 'Vue masquée par',
    type: 'options',
    key: 'f4_masque',
    base: ['f4'],
    point: true
  },
  {
    id: 'poste',
    theme: 'preparation',
    l: 'Poste de pilotage : conditions « Pas bien »',
    court: 'Poste de pilotage, pas bien',
    type: 'grille',
    key: 'f6',
    valeur: 'pas-bien',
    point: true
  },
  {
    id: 'apports',
    theme: 'recherche',
    l: 'Ce que le drone a apporté',
    type: 'options',
    key: 'c2',
    engage: true,
    sauf: ['non-engage']
  },
  {
    id: 'effets',
    theme: 'recherche',
    l: "Ce que le drone a changé dans l'intervention",
    type: 'options',
    key: 'f9_effets'
  },
  { id: 'gain', theme: 'recherche', l: 'Gain de temps total', type: 'options', key: 'f9_gain' },
  {
    id: 'leviers',
    theme: 'recherche',
    l: 'Ce qui aurait le plus accéléré la recherche',
    court: 'Levier pour accélérer',
    type: 'options',
    key: 'f13_levier',
    sauf: ['rien'],
    point: true
  },
  {
    id: 'second',
    theme: 'recherche',
    l: "Pilote seul alors qu'un second aurait été préférable",
    court: 'Pilote seul',
    type: 'options',
    key: 'f10',
    sauf: ['oui', 'non-pas-indispensable'],
    libelles: { 'non-preferable': 'Pas de second, alors que ça aurait été préférable' },
    point: true
  },
  {
    id: 'second-taches',
    theme: 'recherche',
    l: "Tâches qu'un second aurait dû couvrir",
    court: 'Tâche non couverte, faute de second',
    type: 'options',
    key: 'f10_taches',
    base: ['f10'],
    si: { key: 'f10', eq: 'non-preferable' },
    point: true
  },
  {
    id: 'non-engage',
    theme: 'recherche',
    l: 'Drone non engagé : pourquoi',
    court: 'Drone non engagé',
    type: 'options',
    key: 'ne1',
    point: true
  },
  {
    id: 'manques',
    theme: 'materiel',
    l: 'Ce qui a le plus manqué avec le matériel actuel',
    court: 'Manque matériel',
    type: 'options',
    key: 'c4',
    sauf: ['rien'],
    point: true
  },
  {
    id: 'materiel',
    theme: 'materiel',
    l: 'Matériel jugé « Pas bien »',
    court: 'Matériel, pas bien',
    type: 'grille',
    key: 'f8',
    valeur: 'pas-bien',
    point: true
  },
  {
    id: 'anomalies',
    theme: 'materiel',
    l: 'Dommages et anomalies au retour',
    court: 'Anomalie au retour',
    type: 'options',
    key: 'f11',
    sauf: ['rien'],
    point: true
  },
  {
    id: 'capacites',
    theme: 'prospective',
    l: 'Capacités absentes qui auraient servi',
    court: 'Capacité absente',
    type: 'options',
    key: 'f14',
    sauf: ['aucune'],
    detail: { key: 'f14_issue', eq: 'oui', l: "où elle aurait changé l'issue" },
    point: true
  }
];

// Nombre de points affichés dans « Ce qui revient », et seuil pour parler de récurrence
export var POINTS_MAX = 8;
export var RECURRENCE_MIN = 2;

function repondu(q, key, fiche) {
  return fieldVisible(q, key, fiche) && !isEmpty(fiche.answers[key]);
}

function testSi(q, c, fiche) {
  var v = effective(q, c.key, fiche);
  if ('eq' in c) return v === c.eq;
  if ('in' in c) return c.in.indexOf(v) >= 0;
  return !isEmpty(v);
}

function valeursItems(q, key, sub, fiche) {
  var out = [];
  if (isEmpty(effective(q, key, fiche))) return out;
  itemsDecrits(q, key, fiche).forEach(function (it) {
    var v = it[sub];
    (Array.isArray(v) ? v : isEmpty(v) ? [] : [v]).forEach(function (x) {
      if (out.indexOf(x) < 0) out.push(x);
    });
  });
  return out;
}

/** Valeurs d'un signal pour une fiche, ou null si la fiche n'entre pas dans la base du signal. */
function valeurs(q, s, field, fiche) {
  if (s.engage && nonEngage(q, fiche)) return null;
  if (s.type === 'grille') {
    if (!fieldVisible(q, s.key, fiche) || !gridFilled(q, field, fiche)) return null;
    var st = gridState(q, field, fiche);
    return Object.keys(st).filter(function (r) {
      return st[r].value === s.valeur;
    });
  }
  if (s.type === 'items') {
    if (isEmpty(effective(q, s.key, fiche)) || !itemsDecrits(q, s.key, fiche).length) return null;
    return valeursItems(q, s.key, s.sub, fiche);
  }
  var plus = s.aussi ? valeursItems(q, s.aussi.key, s.aussi.sub, fiche) : [];
  var dansBase = (s.base || [s.key]).some(function (k) {
    return repondu(q, k, fiche);
  });
  if (!dansBase && !plus.length) return null;
  if (s.si && !testSi(q, s.si, fiche)) return [];
  var v = effective(q, s.key, fiche);
  var out = isEmpty(v) ? [] : Array.isArray(v) ? v.slice() : [v];
  plus.forEach(function (x) {
    if (out.indexOf(x) < 0) out.push(x);
  });
  return out;
}

function optionsDuSignal(q, s, field) {
  if (s.type === 'grille') return field.rows;
  if (s.type === 'items')
    return optionsOf(
      q,
      field.fields.find(function (f) {
        return f.key === s.sub;
      })
    );
  return optionsOf(q, field);
}

/** Un signal calculé : base (fiches concernées) et une ligne par option rencontrée, la plus fréquente d'abord. */
function signal(q, s, fiches) {
  var e = indexFields(q)[s.key];
  if (!e) return null;
  var field = e.field;
  var base = [];
  var vals = new Map();
  fiches.forEach(function (f) {
    var v = valeurs(q, s, field, f);
    if (v === null) return;
    base.push(f);
    vals.set(f, v);
  });
  if (!base.length) return null;
  var sauf = s.sauf || [];
  var rows = optionsDuSignal(q, s, field)
    .filter(function (o) {
      return sauf.indexOf(o.v) < 0 && (!s.seulement || s.seulement.indexOf(o.v) >= 0);
    })
    .map(function (o) {
      var has = function (f) {
        return vals.get(f).indexOf(o.v) >= 0;
      };
      var avec = base.filter(has);
      if (!avec.length) return null;
      var row = {
        id: s.id + ':' + o.v,
        v: o.v,
        l: (s.libelles && s.libelles[o.v]) || o.l,
        n: avec.length,
        base: base.length,
        pct: Math.round((avec.length * 100) / base.length),
        tendance: tendance(base, has),
        serie: serie(base, has),
        derniere: ficheDate(avec[avec.length - 1]),
        // La plus récente d'abord, pour la liste des debriefs concernés
        fiches: avec.slice().reverse()
      };
      if (s.detail) {
        var nd = avec.filter(function (f) {
          return (effective(q, s.detail.key, f) || {})[o.v] === s.detail.eq;
        }).length;
        if (nd) row.detail = 'dont ' + nd + ' ' + s.detail.l;
      }
      return row;
    })
    .filter(Boolean)
    .sort(function (a, b) {
      return b.n - a.n;
    });
  return { id: s.id, l: s.l, court: s.court || s.l, point: !!s.point, base: base.length, rows: rows };
}

/**
 * Récurrences sur un ensemble de fiches : signaux par thème, et « points » : ce qui revient dans au moins deux
 * debriefs, du plus fréquent au moins fréquent (à égalité, le plus récent d'abord).
 */
export function recurrences(q, fiches) {
  var list = chrono(fiches);
  var themes = THEMES.map(function (t) {
    return {
      id: t.id,
      l: t.l,
      signaux: SIGNAUX.filter(function (s) {
        return s.theme === t.id;
      })
        .map(function (s) {
          return signal(q, s, list);
        })
        .filter(Boolean)
    };
  }).filter(function (t) {
    return t.signaux.length;
  });
  var points = [];
  themes.forEach(function (t) {
    t.signaux.forEach(function (s) {
      if (!s.point) return;
      s.rows.forEach(function (r) {
        if (r.n >= RECURRENCE_MIN) points.push(Object.assign({ signal: s.court, theme: t.l }, r));
      });
    });
  });
  points.sort(function (a, b) {
    return b.n - a.n || b.pct - a.pct || (a.derniere < b.derniere ? 1 : a.derniere > b.derniere ? -1 : 0);
  });
  return { themes: themes, points: points.slice(0, POINTS_MAX), nbPoints: points.length };
}

/* ---------- Évolution dans le temps ---------- */

var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
// Au-delà de 18 mois, un graphique par mois devient illisible sur un téléphone : par trimestre, puis par année
var MOIS_MAX = 18;
var TRIMESTRES_MAX = 16;

function cleMois(i) {
  var y = Math.floor(i / 12),
    m = (i % 12) + 1;
  return { id: y + '-' + (m < 10 ? '0' : '') + m, l: MOIS[m - 1] + ' ' + y, an: y, debut: m === 1 };
}
function cleTrimestre(i) {
  var y = Math.floor(i / 4),
    t = (i % 4) + 1;
  return { id: y + '-T' + t, l: 'T' + t + ' ' + y, an: y, debut: t === 1 };
}
function cleAnnee(i) {
  return { id: String(i), l: String(i), an: i, debut: true };
}

/**
 * Debriefs par période, de la plus ancienne à la plus récente, périodes vides comprises. Chaque période compte les
 * debriefs, ceux avec quasi-incident et ceux où le drone n'a pas été engagé.
 * Renvoie { grain: 'mois' | 'trimestre' | 'annee', periodes: [{ id, l, n, quasi, nonEngage, tick, fin }] } ;
 * tick : repère à écrire sous l'axe (vide le plus souvent), fin : repère de la dernière période.
 */
export function evolution(q, fiches) {
  var dates = fiches
    .map(function (f) {
      return { f: f, d: ficheDate(f) };
    })
    .filter(function (x) {
      return x.d;
    });
  if (!dates.length) return { grain: 'mois', periodes: [] };
  var im = function (d) {
    return +d.slice(0, 4) * 12 + (+d.slice(5, 7) - 1);
  };
  var min = Infinity,
    max = -Infinity;
  dates.forEach(function (x) {
    min = Math.min(min, im(x.d));
    max = Math.max(max, im(x.d));
  });
  var grain = 'mois';
  var index = im;
  var cle = cleMois;
  if (max - min + 1 > MOIS_MAX) {
    grain = 'trimestre';
    index = function (d) {
      return Math.floor(im(d) / 3);
    };
    cle = cleTrimestre;
    if (Math.floor(max / 3) - Math.floor(min / 3) + 1 > TRIMESTRES_MAX) {
      grain = 'annee';
      index = function (d) {
        return +d.slice(0, 4);
      };
      cle = cleAnnee;
    }
  }
  var by = {};
  var a = Infinity,
    b = -Infinity;
  dates.forEach(function (x) {
    var i = index(x.d);
    a = Math.min(a, i);
    b = Math.max(b, i);
    var c = (by[i] = by[i] || { n: 0, quasi: 0, nonEngage: 0 });
    c.n += 1;
    if (avecQuasiIncident(q, x.f)) c.quasi += 1;
    if (nonEngage(q, x.f)) c.nonEngage += 1;
  });
  var periodes = [];
  var dernierTick = -Infinity;
  for (var i = a; i <= b; i++) {
    var k = cle(i);
    var c = by[i] || { n: 0, quasi: 0, nonEngage: 0 };
    // Repère sous l'axe : la première période, puis chaque début d'année s'il reste de la place
    var tick = '';
    if (i === a) tick = grain === 'annee' ? String(k.an) : k.l;
    else if (k.debut && i - dernierTick >= (grain === 'annee' ? 1 : 4)) tick = String(k.an);
    if (tick) dernierTick = i;
    periodes.push({ id: k.id, l: k.l, n: c.n, quasi: c.quasi, nonEngage: c.nonEngage, tick: tick });
  }
  // Dernière période repérée elle aussi (alignée à droite), s'il y a la place ; un repère trop proche lui cède la sienne
  if (grain !== 'annee' && b - a >= 6) {
    for (var j = Math.max(1, periodes.length - 4); j < periodes.length; j++) periodes[j].tick = '';
    periodes[periodes.length - 1].tick = periodes[periodes.length - 1].l;
    periodes[periodes.length - 1].fin = true;
  }
  return { grain: grain, periodes: periodes };
}

/** Fiches des 12 derniers mois (date d'intervention), à partir d'une date du jour AAAA-MM-JJ. */
export function douzeDerniersMois(fiches, aujourdhui) {
  var y = +aujourdhui.slice(0, 4) - 1;
  var depuis = y + aujourdhui.slice(4);
  return fiches.filter(function (f) {
    var d = ficheDate(f);
    return d && d > depuis && d <= aujourdhui;
  });
}
