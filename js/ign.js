/* Services de cartes de l'IGN (Géoplateforme, data.geopf.fr, sans clé) pour la carte de couverture : relief LiDAR HD et
 * fonds de carte. Seule l'emprise de la zone est transmise : ni les fichiers, ni la trajectoire, ni l'intervention. */

var WMS = 'https://data.geopf.fr/wms-r/wms';
var WMTS = 'https://data.geopf.fr/wmts';
var R = 6378137;
var RAD = Math.PI / 180;
var LIDAR = 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93';
var RGE = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES';

export var FONDS = [
  {
    v: 'ortho',
    l: 'Photo aérienne',
    couche: 'HR.ORTHOIMAGERY.ORTHOPHOTOS',
    format: 'image/jpeg',
    jeu: 'PM_6_19',
    max: 19
  },
  {
    v: 'plan',
    l: 'Plan IGN',
    couche: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2',
    format: 'image/png',
    jeu: 'PM_0_19',
    max: 19
  },
  {
    v: 'relief',
    l: 'Relief LiDAR',
    couche: 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW',
    format: 'image/png',
    jeu: 'PM_0_18',
    max: 18
  }
];

/** Plan local en mètres au sol autour d'une latitude : projection Mercator du service, corrigée de son échelle. */
export function plan(lat0, lon0) {
  var k = Math.cos(lat0 * RAD);
  var X0 = R * lon0 * RAD;
  var Y0 = R * Math.log(Math.tan(Math.PI / 4 + (lat0 * RAD) / 2));
  return {
    repere: function (lat, lon) {
      return {
        x: (R * lon * RAD - X0) * k,
        y: (R * Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) - Y0) * k
      };
    },
    inverse: function (x, y) {
      return {
        lat: (2 * Math.atan(Math.exp((y / k + Y0) / R)) - Math.PI / 2) / RAD,
        lon: (x / k + X0) / R / RAD
      };
    },
    // Position d'un point de la projection du service dans le plan local
    depuis: function (X, Y) {
      return { x: (X - X0) * k, y: (Y - Y0) * k };
    },
    // Emprise [xmin, ymin, xmax, ymax] du plan local, dans la projection du service
    emprise: function (b) {
      return [b[0] / k + X0, b[1] / k + Y0, b[2] / k + X0, b[3] / k + Y0];
    }
  };
}

export function adresse(couche, format, bbox, w, h) {
  return (
    WMS +
    '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857&LAYERS=' +
    couche +
    '&FORMAT=' +
    encodeURIComponent(format) +
    '&BBOX=' +
    bbox.map((v) => v.toFixed(2)).join(',') +
    '&WIDTH=' +
    w +
    '&HEIGHT=' +
    h
  );
}

async function appel(url, signal) {
  var r;
  try {
    r = await fetch(url, { signal: signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error("Les cartes de l'IGN ne répondent pas : vérifie la connexion, puis réessaie.", { cause: e });
  }
  if (!r.ok || /xml/.test(r.headers.get('content-type') || ''))
    throw new Error("Les cartes de l'IGN ne répondent pas pour le moment (" + r.status + ') : réessaie plus tard.');
  return r;
}

/* Une demande à l'IGN sur vingt environ reste sans réponse, alors que les autres arrivent en 1 à 2 secondes (mesuré le
 * 2026-12-28), et le navigateur l'attend des minutes avant « Failed to fetch ». D'où des demandes courtes, coupées si rien
 * n'arrive, et retentées. */
var MUET = 8000; // millisecondes sans début de réponse ; plus long à chaque essai
var DELAI = 45000; // millisecondes pour recevoir la suite
var attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Télécharge une adresse, avec reprise : lire(réponse) rend le contenu. signal : abandon demandé par la page. */
async function charger(url, lire, signal, essais) {
  for (var n = 1; ; n++) {
    var a = new AbortController();
    var couper = () => a.abort();
    var minuteur = setTimeout(couper, MUET * n);
    if (signal) signal.addEventListener('abort', couper);
    try {
      var r = await appel(url, a.signal);
      clearTimeout(minuteur);
      minuteur = setTimeout(couper, DELAI);
      return await lire(r);
    } catch (e) {
      if (signal && signal.aborted) throw e;
      if (n === essais && e.name === 'Error' && !e.cause) throw e; // refus du service, déjà expliqué
      if (n === essais)
        throw new Error(
          "Les données de l'IGN ne sont pas arrivées en entier : connexion trop lente ou coupée, ou service de l'IGN en panne. Réessaie dans un moment.",
          { cause: e }
        );
    } finally {
      clearTimeout(minuteur);
      if (signal) signal.removeEventListener('abort', couper);
    }
    await attendre(500 * n);
  }
}

var MORCEAU = 400; // cases de côté : 640 Ko
var ENSEMBLE = 4; // demandes simultanées

async function altitudes(couche, bbox, w, h, arret) {
  var b = await charger(adresse(couche, 'image/x-bil;bits=32', bbox, w, h), (r) => r.arrayBuffer(), arret, 4);
  if (b.byteLength !== w * h * 4) throw new Error("Relief illisible : réponse inattendue du service de l'IGN.");
  var z = new Float32Array(b);
  var vides = 0;
  for (var i = 0; i < z.length; i++)
    if (!(z[i] > -100 && z[i] < 4900)) {
      z[i] = NaN;
      vides += 1;
    }
  return { z: z, vides: vides };
}

/** Relief d'une emprise du plan local : LiDAR HD, complété par le RGE ALTI là où le LiDAR n'est pas encore publié.
 * suivre(part reçue, de 0 à 1) ; s'il rend false, le téléchargement s'arrête et relief() rend null. */
export async function relief(p, b, pasMin, casesMax, suivre) {
  var pas = Math.max(pasMin, Math.max(b[2] - b[0], b[3] - b[1]) / casesMax);
  var w = Math.ceil((b[2] - b[0]) / pas);
  var h = Math.ceil((b[3] - b[1]) / pas);
  var z = new Float32Array(w * h);
  var morceaux = [];
  for (var y = 0; y < h; y += MORCEAU)
    for (var x = 0; x < w; x += MORCEAU)
      morceaux.push({ x: x, y: y, w: Math.min(MORCEAU, w - x), h: Math.min(MORCEAU, h - y) });
  var total = morceaux.length;
  var arret = new AbortController();
  var recus = 0;
  var vides = 0;
  async function suite() {
    for (var m; !arret.signal.aborted && (m = morceaux.shift());) {
      var haut = b[3] - m.y * pas;
      var gauche = b[0] + m.x * pas;
      var bbox = p.emprise([gauche, haut - m.h * pas, gauche + m.w * pas, haut]);
      var a = await altitudes(LIDAR, bbox, m.w, m.h, arret.signal);
      vides += a.vides;
      if (a.vides) {
        var c = await altitudes(RGE, bbox, m.w, m.h, arret.signal);
        for (var i = 0; i < a.z.length; i++) if (a.z[i] !== a.z[i]) a.z[i] = c.z[i];
      }
      for (var j = 0; j < m.h; j++) z.set(a.z.subarray(j * m.w, (j + 1) * m.w), (m.y + j) * w + m.x);
      recus += 1;
      if (suivre && suivre(recus / total) === false) arret.abort();
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(ENSEMBLE, total) }, suite));
  } catch (e) {
    if (arret.signal.aborted) return null;
    arret.abort(); // un morceau manque : inutile de continuer les autres
    throw e;
  }
  if (arret.signal.aborted) return null;
  var zmin = Infinity;
  for (var k = 0; k < z.length; k++) if (z[k] < zmin) zmin = z[k];
  if (zmin === Infinity) throw new Error("Pas de relief IGN pour cette zone : la carte ne fonctionne qu'en France.");
  return { w: w, h: h, pas: pas, x0: b[0], y1: b[3], z: z, zmin: zmin, lidar: 1 - vides / z.length };
}

var MONDE = Math.PI * R; // demi-largeur de la projection
var TUILES_MAX = 90;

/** Fond de carte d'une emprise du plan local, assemblé avec les tuiles toutes prêtes de l'IGN (plus rapides que les
 * images à la demande). finesse : mètres par pixel souhaités. Rend { img, b } ; b, emprise exacte des tuiles, dépasse
 * un peu celle demandée. */
export async function image(fond, p, b, finesse, signal) {
  var f = FONDS.find((x) => x.v === fond);
  var e = p.emprise(b);
  var echelle = (e[2] - e[0]) / (b[2] - b[0]);
  var z = Math.min(f.max, Math.ceil(Math.log2((2 * MONDE) / 256 / (finesse * echelle)) - 0.2));
  var c;
  for (; ; z--) {
    var t = (2 * MONDE) / Math.pow(2, z);
    c = {
      o: Math.floor((e[0] + MONDE) / t),
      e: Math.floor((e[2] + MONDE) / t),
      n: Math.floor((MONDE - e[3]) / t),
      s: Math.floor((MONDE - e[1]) / t),
      t: t
    };
    c.w = c.e - c.o + 1;
    c.h = c.s - c.n + 1;
    if (z <= 7 || (c.w * c.h <= TUILES_MAX && Math.max(c.w, c.h) <= 16)) break;
  }
  var toile = document.createElement('canvas');
  toile.width = c.w * 256;
  toile.height = c.h * 256;
  var d = toile.getContext('2d', { alpha: false });
  d.fillStyle = '#59616B';
  d.fillRect(0, 0, toile.width, toile.height);
  var taches = [];
  var ratees = 0;
  for (var j = 0; j < c.h; j++) for (var i = 0; i < c.w; i++) taches.push(tuile(i, j));
  async function tuile(i, j) {
    try {
      var photo = await charger(
        WMTS +
          '?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal&LAYER=' +
          f.couche +
          '&FORMAT=' +
          f.format +
          '&TILEMATRIXSET=' +
          f.jeu +
          '&TILEMATRIX=' +
          z +
          '&TILEROW=' +
          (c.n + j) +
          '&TILECOL=' +
          (c.o + i),
        (r) => r.blob(),
        signal,
        2
      );
      d.drawImage(await createImageBitmap(photo), i * 256, j * 256);
    } catch (err) {
      if (signal && signal.aborted) throw err;
      ratees += 1; // tuile absente (bord de couverture) : la case reste grise
    }
  }
  await Promise.all(taches);
  if (ratees === taches.length)
    throw new Error("Les cartes de l'IGN ne répondent pas : vérifie la connexion, puis réessaie.");
  var no = p.depuis(c.o * c.t - MONDE, MONDE - c.n * c.t);
  var se = p.depuis((c.e + 1) * c.t - MONDE, MONDE - (c.s + 1) * c.t);
  return { img: toile, b: [no.x, se.y, se.x, no.y] };
}
