/* Vol fictif pour les tests de la carte de couverture : SRT (format M30T) et log CSV Airdata d'un vol inventé.
 * Étapes : { s: durée, x, y: mètres depuis le décollage, haut, cap, site, ecran: 'large' | 'zoom' | 'thermique', x5 } */
var FOCALES = { large: 24, zoom: 120, thermique: 40 };

function mesures(vol) {
  var out = [];
  var t = 0;
  vol.etapes.forEach(function (e, i) {
    var a = vol.etapes[i - 1] || { x: 0, y: 0, haut: 0, cap: e.cap, site: e.site };
    for (var k = 0; k < e.s * 10; k++) {
      var r = (k + 1) / (e.s * 10);
      var m = (n) => a[n] + (e[n] - a[n]) * r;
      out.push({
        t: t,
        lat: vol.lat + m('y') / 111195,
        lon: vol.lon + m('x') / (111195 * Math.cos((vol.lat * Math.PI) / 180)),
        haut: m('haut'),
        cap: m('cap'),
        site: m('site'),
        ecran: e.ecran,
        f: e.f || FOCALES[e.ecran],
        rec: e.rec !== false
      });
      t += 100;
    }
  });
  return out;
}
var p2 = (n, l) => String(Math.floor(n)).padStart(l || 2, '0');

/** Heure de Paris au format des SRT (décalage donné en heures : 1 en hiver, 2 en été). */
function local(ms, decalage) {
  return new Date(ms + decalage * 3600000).toISOString().replace('T', ' ').replace('Z', '');
}

/** Texte SRT d'un flux : 'S' suit l'écran, 'T', 'W' et 'Z' gardent leur caméra. */
export function srt(vol, flux) {
  var m = mesures(vol).filter((x) => x.rec);
  return m
    .map(function (x, i) {
      var v = x.t - m[0].t;
      var h = (ms) =>
        p2(ms / 3600000) + ':' + p2((ms / 60000) % 60) + ':' + p2((ms / 1000) % 60) + ',' + p2(ms % 1000, 3);
      var f = flux === 'S' ? x.f : { T: 40, W: 24, Z: x.ecran === 'zoom' ? x.f : 120 }[flux];
      return (
        i +
        1 +
        '\n' +
        h(v) +
        ' --> ' +
        h(v + 100) +
        '\n' +
        '<font size="28">FrameCnt: ' +
        (i + 1) +
        ', DiffTime: 100ms\n' +
        local(vol.debut + x.t, vol.decalage || 1) +
        '\n' +
        '[focal_len: ' +
        f.toFixed(2) +
        '] [dzoom_ratio: 1.00], [latitude: ' +
        x.lat.toFixed(6) +
        '] [longitude: ' +
        x.lon.toFixed(6) +
        '] [rel_alt: ' +
        x.haut.toFixed(3) +
        ' abs_alt: ' +
        (vol.abs + x.haut).toFixed(3) +
        '] [gb_yaw: ' +
        x.cap.toFixed(1) +
        ' gb_pitch: ' +
        x.site.toFixed(1) +
        ' gb_roll: 0.0] </font>\n'
      );
    })
    .join('\n');
}

/** CSV Airdata en pieds, comme l'export par défaut. */
export function airdata(vol) {
  var pied = (n) => (n / 0.3048).toFixed(4);
  return (
    'datetime(utc),time(millisecond),latitude,longitude,height_above_takeoff(feet),altitude_above_seaLevel(feet), compass_heading(degrees),isVideo,gimbal_heading(degrees),gimbal_pitch(degrees),altitude(feet)\n' +
    mesures(vol)
      .map((x) =>
        [
          new Date(vol.debut + x.t).toISOString().slice(0, 19).replace('T', ' '),
          x.t,
          x.lat,
          x.lon,
          pied(x.haut),
          pied(vol.abs + x.haut),
          0,
          x.rec ? 1 : 0,
          (x.cap + 360) % 360,
          x.site,
          pied(vol.abs + x.haut)
        ].join(',')
      )
      .join('\n')
  );
}
