/* Services de cartes de l'IGN (Géoplateforme, data.geopf.fr, sans clé) pour la carte de couverture : relief LiDAR HD et
 * fonds de carte. Seule l'emprise de la zone est transmise : ni les fichiers, ni la trajectoire, ni l'intervention. */

var WMS = 'https://data.geopf.fr/wms-r/wms';
var R = 6378137;
var RAD = Math.PI / 180;
var LIDAR = 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93';
var RGE = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES';

export var FONDS = [
  { v: 'ortho', l: 'Photo aérienne', couche: 'HR.ORTHOIMAGERY.ORTHOPHOTOS', format: 'image/jpeg' },
  { v: 'plan', l: 'Plan IGN', couche: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', format: 'image/png' },
  {
    v: 'relief',
    l: 'Relief LiDAR',
    couche: 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW',
    format: 'image/png'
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

async function altitudes(couche, bbox, w, h) {
  var b = await (await appel(adresse(couche, 'image/x-bil;bits=32', bbox, w, h))).arrayBuffer();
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

/** Relief d'une emprise du plan local : LiDAR HD, complété par le RGE ALTI là où le LiDAR n'est pas encore publié. */
export async function relief(p, b, pasMin, casesMax) {
  var pas = Math.max(pasMin, Math.max(b[2] - b[0], b[3] - b[1]) / casesMax);
  var w = Math.ceil((b[2] - b[0]) / pas);
  var h = Math.ceil((b[3] - b[1]) / pas);
  var e = [b[0], b[3] - h * pas, b[0] + w * pas, b[3]];
  var bbox = p.emprise(e);
  var a = await altitudes(LIDAR, bbox, w, h);
  if (a.vides) {
    var c = await altitudes(RGE, bbox, w, h);
    for (var i = 0; i < a.z.length; i++) if (a.z[i] !== a.z[i]) a.z[i] = c.z[i];
  }
  var zmin = Infinity;
  for (var j = 0; j < a.z.length; j++) if (a.z[j] < zmin) zmin = a.z[j];
  if (zmin === Infinity) throw new Error("Pas de relief IGN pour cette zone : la carte ne fonctionne qu'en France.");
  return { w: w, h: h, pas: pas, x0: e[0], y1: e[3], z: a.z, zmin: zmin, lidar: 1 - a.vides / a.z.length };
}

/** Image d'un fond de carte pour une emprise du plan local. */
export async function image(fond, p, b, w, h, signal) {
  var f = FONDS.find((x) => x.v === fond);
  var r = await appel(adresse(f.couche, f.format, p.emprise(b), w, h), signal);
  return createImageBitmap(await r.blob());
}
