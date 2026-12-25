// Carte de couverture dans Chromium : dépôt des fichiers, calcul, filtres, détail d'un point. L'IGN est simulé (relief
// plat à 1000 m, fond gris) ; les demandes sont relevées pour vérifier ce qui sort de l'appareil.
import { test, expect } from '@playwright/test';
import { srt, airdata } from '../test/vol-fictif.js';

var VOL = {
  lat: 45.3,
  lon: 5.84,
  abs: 1050,
  debut: Date.UTC(2026, 11, 5, 9, 0, 0),
  etapes: [
    { s: 5, x: 0, y: 0, haut: 100, cap: 0, site: -90, ecran: 'large' },
    { s: 20, x: 0, y: 0, haut: 100, cap: 0, site: -90, ecran: 'thermique' },
    { s: 10, x: 0, y: 0, haut: 100, cap: 0, site: -60, ecran: 'zoom' }
  ]
};
var VOL2 = {
  ...VOL,
  debut: VOL.debut + 1800000,
  etapes: [{ s: 8, x: 60, y: 0, haut: 80, cap: 90, site: -70, ecran: 'zoom' }]
};
var fichier = (nom, texte) => ({ name: nom, mimeType: 'text/plain', buffer: Buffer.from(texte, 'utf8') });
var GRIS = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC',
  'base64'
);

async function ign(page) {
  var urls = [];
  await page.route('https://data.geopf.fr/**', function (route) {
    var u = new URL(route.request().url());
    urls.push(u);
    var cors = { 'access-control-allow-origin': '*' };
    if (!u.searchParams.get('FORMAT').includes('x-bil'))
      return route.fulfill({ headers: cors, contentType: 'image/png', body: GRIS });
    var n = Number(u.searchParams.get('WIDTH')) * Number(u.searchParams.get('HEIGHT'));
    route.fulfill({
      headers: cors,
      contentType: 'image/x-bil;bits=32',
      body: Buffer.from(new Float32Array(n).fill(1000).buffer)
    });
  });
  return urls;
}

test('carte de couverture : deux vols, caméra affichée, filtres, point vu et rush à revoir', async ({ page }) => {
  var erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  var urls = await ign(page);
  await page.goto('/');
  await page.click('#carteBtn');
  await page.setInputFiles('#fichiers', [
    fichier('DJI_20261205100000_0001_S.SRT', srt(VOL, 'S')),
    fichier('DJI_20261205100000_0001_T.SRT', srt(VOL, 'T')),
    fichier('DJI_20261205103000_0002_S.SRT', srt(VOL2, 'S')),
    fichier('Dec-5th-2026-10-00AM-Flight-Airdata.csv', airdata(VOL)),
    fichier('Dec-5th-2026-10-30AM-Flight-Airdata.csv', airdata(VOL2)),
    fichier('autre.csv', 'a,b\n1,2')
  ]);
  await expect(page.locator('#vols li')).toHaveCount(2);
  await expect(page.locator('#liste')).toContainText('2 vols, le 05/12/2026');
  await expect(page.locator('#liste .avis')).toContainText('autre.csv');
  expect(urls).toHaveLength(0); // rien ne sort avant le calcul

  await page.click('#calculer');
  await expect(page.locator('#toile')).toBeVisible();
  await expect(page.locator('#bilan')).toContainText('Thermique');
  await expect(page.locator('#toile')).toHaveAttribute('data-fond', 'ortho');
  for (var u of urls) {
    expect(u.origin).toBe('https://data.geopf.fr');
    expect([...u.searchParams.keys()].sort()).toEqual(
      ['BBOX', 'CRS', 'FORMAT', 'HEIGHT', 'LAYERS', 'REQUEST', 'SERVICE', 'STYLES', 'VERSION', 'WIDTH'].sort()
    );
  }

  // Le détail du centre de la carte cite le rush et l'instant
  await page.focus('#toile');
  await page.keyboard.press('Enter');
  await expect(page.locator('#detail')).toContainText('Vu ');
  await expect(page.locator('#detail')).toContainText('DJI_20261205100000_0001_S.MP4');

  // Filtres : sans la thermique, sa ligne disparaît du bilan
  await page.click('#f-cams [data-v="thermique"]');
  await expect(page.locator('#bilan')).not.toContainText('Thermique');
  await page.click('#f-teinte [data-teinte="zoom"]');
  await expect(page.locator('#legende')).toContainText('x15');
  await page.click('#f-fond [data-fond="plan"]');
  await expect(page.locator('#toile')).toHaveAttribute('data-fond', 'plan');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(erreurs).toEqual([]);
});

test('carte de couverture : IGN injoignable, message clair et nouvel essai possible', async ({ page }) => {
  await page.route('https://data.geopf.fr/**', (r) => r.abort());
  await page.goto('/carte.html');
  await page.setInputFiles('#fichiers', [fichier('DJI_1_0001_S.SRT', srt(VOL, 'S'))]);
  await page.click('#calculer');
  await expect(page.locator('#etat')).toContainText('ne répondent pas');
  await expect(page.locator('#calculer')).toBeEnabled();
});

test('carte de couverture : page servie hors ligne par le cache de l’appli', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.goto('/carte.html');
  await expect(page.locator('h1')).toHaveText('Carte de couverture');
  await expect(page.locator('#depot')).toContainText('Choisir un dossier');
});

test('carte de couverture : image enregistrée au nom de la date du vol', async ({ page }) => {
  await ign(page);
  await page.goto('/carte.html');
  await page.setInputFiles('#fichiers', [fichier('DJI_1_0001_S.SRT', srt(VOL, 'S'))]);
  await page.click('#calculer');
  await expect(page.locator('#toile')).toHaveAttribute('data-fond', 'ortho');
  var [d] = await Promise.all([page.waitForEvent('download'), page.click('#image')]);
  expect(d.suggestedFilename()).toBe('Couverture_Drone_2026-12-05.png');
});
