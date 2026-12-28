/* Carte de couverture : cumul réparti sur plusieurs fils d'exécution (Web Workers), pour rester rapide sur téléphone.
 * Le même fichier sert de page (parallele) et de fil (onmessage). */
import { cumuler, fusionner } from './couverture.js';

if (typeof WorkerGlobalScope !== 'undefined')
  self.onmessage = async function (e) {
    var d = e.data;
    var r = await cumuler(
      d.g,
      d.places,
      d.pixels,
      function (f) {
        self.postMessage({ part: f });
      },
      d.max
    );
    self.postMessage(
      { fini: r },
      r.couches.map((c) => c.temps.buffer).concat(r.grossissement.map((z) => z.max.buffer))
    );
  };

var actifs = [];
/** Arrête le calcul en cours, s'il y en a un. */
export function arreter() {
  actifs.forEach((w) => w.terminate());
  actifs = [];
}

/** Même résultat que cumuler(), réparti sur les cœurs disponibles. suivre(part faite, de 0 à 1). */
export function parallele(g, places, pixels, suivre, max) {
  arreter();
  var n = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1), Math.ceil(places.length / 50) || 1);
  var parts = new Array(n).fill(0);
  var taches = [];
  for (var i = 0; i < n; i++) taches.push(places.slice((places.length * i) / n, (places.length * (i + 1)) / n));
  return Promise.all(
    taches.map(function (lot, i) {
      return new Promise(function (ok, ko) {
        var w = new Worker(new URL('./calcul.js', import.meta.url), { type: 'module' });
        actifs.push(w);
        w.onerror = () => ko(new Error('Le calcul a échoué sur cet appareil : réessaie avec moins de vols.'));
        w.onmessage = function (e) {
          if (e.data.fini) {
            w.terminate();
            ok(e.data.fini);
            return;
          }
          parts[i] = e.data.part;
          suivre(parts.reduce((a, b) => a + b, 0) / n);
        };
        w.postMessage({ g: g, places: lot, pixels: pixels, max: max });
      });
    })
  ).then(fusionner);
}
