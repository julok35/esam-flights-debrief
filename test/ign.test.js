// Relief de l'IGN : assemblage des morceaux, reprise après une coupure, abandon. Le service est simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, relief } from '../js/ign.js';

var p = plan(45.3, 5.84);
/** Service simulé : altitude = 1000 + est/100 + nord/50 au centre de chaque case. panne(n, url) peut rendre une réponse. */
function service(panne) {
  var urls = [];
  globalThis.fetch = async function (url) {
    var u = new URL(url);
    urls.push(u);
    var r = panne && panne(urls.length, u);
    if (r) return r;
    var b = u.searchParams.get('BBOX').split(',').map(Number);
    var w = Number(u.searchParams.get('WIDTH'));
    var h = Number(u.searchParams.get('HEIGHT'));
    var no = p.depuis(b[0], b[3]);
    var se = p.depuis(b[2], b[1]);
    var z = new Float32Array(w * h);
    for (var j = 0; j < h; j++)
      for (var i = 0; i < w; i++)
        z[j * w + i] =
          1000 + (no.x + ((i + 0.5) * (se.x - no.x)) / w) / 100 + (no.y - ((j + 0.5) * (no.y - se.y)) / h) / 50;
    return new Response(z.buffer);
  };
  return urls;
}
var coupee = () => ({
  ok: true,
  headers: new Headers(),
  arrayBuffer: () => Promise.reject(new TypeError('Failed to fetch'))
});
function juste(g) {
  for (var [i, j] of [
    [0, 0],
    [399, 10],
    [400, 10],
    [g.w - 1, 399],
    [5, 400],
    [g.w - 1, g.h - 1]
  ]) {
    var x = g.x0 + (i + 0.5) * g.pas;
    var y = g.y1 - (j + 0.5) * g.pas;
    assert.ok(Math.abs(g.z[j * g.w + i] - (1000 + x / 100 + y / 50)) < 0.01, i + ',' + j);
  }
}

test('relief : demandé par morceaux de 640 Ko au plus, remis exactement à leur place', async () => {
  var urls = service();
  var parts = [];
  var g = await relief(p, [-500, -300, 450, 350], 1, 1600, (x) => void parts.push(x));
  assert.deepEqual([g.w, g.h, g.pas], [950, 650, 1]);
  assert.equal(urls.length, 6);
  urls.forEach((u) => assert.ok(u.searchParams.get('WIDTH') * u.searchParams.get('HEIGHT') * 4 <= 640000));
  juste(g);
  assert.equal(parts.length, 6);
  assert.equal(parts[5], 1);
});

test('relief : un téléchargement coupé en route est repris, sans perdre les autres morceaux', async () => {
  var urls = service((n) => (n === 2 || n === 3 ? coupee() : null));
  juste(await relief(p, [-500, -300, 450, 350], 1, 1600));
  assert.equal(urls.length, 8);
});

test('relief : réseau coupé pour de bon, message en français et non l’erreur du navigateur', async () => {
  service(coupee);
  await assert.rejects(relief(p, [0, 0, 100, 100], 1, 1600), /ne sont pas arrivées en entier/);
  service(() => new Response('', { status: 503 }));
  await assert.rejects(relief(p, [0, 0, 100, 100], 1, 1600), /pour le moment \(503\)/);
});

test('relief : le complément RGE ALTI n’est demandé que pour les morceaux où le LiDAR manque', async () => {
  var urls = service((n, u) =>
    n === 1 && /LIDAR/.test(u.searchParams.get('LAYERS'))
      ? new Response(new Float32Array(160000).fill(-99999).buffer)
      : null
  );
  var g = await relief(p, [-500, -300, 450, 350], 1, 1600);
  juste(g);
  assert.equal(urls.filter((u) => !/LIDAR/.test(u.searchParams.get('LAYERS'))).length, 1);
});

test('relief : abandonné quand une autre carte est ouverte entre-temps', async () => {
  var urls = service();
  assert.equal(await relief(p, [0, 0, 1600, 1600], 1, 1600, () => false), null);
  assert.ok(urls.length < 16);
});

test('relief : une demande sans réponse est coupée après 8 s et relancée', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  var muettes = 0;
  var urls = service();
  var normal = globalThis.fetch;
  globalThis.fetch = (url, o) =>
    muettes++
      ? normal(url)
      : new Promise((ok, ko) => o.signal.addEventListener('abort', () => ko(new DOMException('', 'AbortError'))));
  var fini = false;
  var r = relief(p, [0, 0, 100, 100], 1, 1600).then((g) => ((fini = true), g));
  var souffler = () => new Promise((ok) => setImmediate(ok));
  await souffler();
  t.mock.timers.tick(7900);
  await souffler();
  assert.equal(urls.length, 0);
  t.mock.timers.tick(200);
  await souffler();
  t.mock.timers.tick(500);
  var g = await r;
  assert.ok(fini && urls.length === 1);
  assert.equal(g.w, 100);
});
