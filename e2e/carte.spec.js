// Carte de couverture dans Chromium : dépôt des fichiers, calcul, filtres, détail d'un point. L'IGN est simulé (relief
// plat à 1000 m, photo grise) ; les demandes sont relevées pour vérifier ce qui sort de l'appareil.
import { test, expect } from '@playwright/test';
import { srt, airdata } from '../test/vol-fictif.js';
import { ign } from './ign-fictif.js';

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
var MISSION = {
  ...VOL,
  etapes: [
    { s: 5, x: 0, y: 0, haut: 0, cap: 0, site: 0, ecran: 'large' },
    { s: 10, x: 0, y: 0, haut: 60, cap: 0, site: 0, ecran: 'large' },
    { s: 30, x: 0, y: 300, haut: 80, cap: 0, site: -10, ecran: 'large' },
    { s: 200, x: 150, y: 350, haut: 80, cap: 90, site: -50, ecran: 'thermique' },
    { s: 30, x: 0, y: 20, haut: 50, cap: 180, site: 0, ecran: 'large' },
    { s: 15, x: 0, y: 0, haut: 0, cap: 180, site: 0, ecran: 'large' }
  ]
};
var fichier = (nom, texte) => ({ name: nom, mimeType: 'text/plain', buffer: Buffer.from(texte, 'utf8') });
var prete = (page) => expect(page.locator('#toile')).toHaveAttribute('data-net', /\d/, { timeout: 30000 });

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
  await expect(page.locator('#recu')).toContainText('2 vols le 05/12/2026');
  await expect(page.locator('#recu .avis')).toContainText('autre.csv');
  expect(urls).toHaveLength(0); // rien ne sort avant le calcul

  await page.click('#calculer');
  await prete(page);
  // Seules des emprises et des numéros de tuiles partent vers l'IGN
  var permis =
    'BBOX CRS FORMAT HEIGHT LAYER LAYERS REQUEST SERVICE STYLE STYLES TILECOL TILEMATRIX TILEMATRIXSET TILEROW VERSION WIDTH';
  for (var u of urls) {
    expect(u.origin).toBe('https://data.geopf.fr');
    for (var k of u.searchParams.keys()) expect(permis.split(' ')).toContain(k);
  }

  // Vols entiers : la recherche seule est le choix de départ
  await expect(page.locator('#f-phase [data-v="recherche"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#vols .vol')).toHaveCount(2);
  await page.click('#f-phase [data-v="tout"]');
  await expect(page.locator('#z-etat')).toBeHidden();

  // Le détail d'un point cite la vidéo et l'instant
  await page.focus('#toile');
  await page.keyboard.press('Enter');
  await expect(page.locator('#detail')).toContainText('Scanné ');
  await expect(page.locator('#detail')).toContainText('DJI_20261205100000_0001_S.MP4');

  // Couleurs et caméras
  await page.click('#f-teinte [data-v="camera"]');
  await expect(page.locator('#legende')).toContainText('Thermique');
  await page.locator('#cams [data-v="thermique"]').uncheck();
  await expect(page.locator('#legende')).not.toContainText('Thermique');
  await page.click('#f-teinte [data-v="zoom"]');
  await expect(page.locator('#legende')).toContainText('x15');
  await page.click('#f-teinte [data-v="degrade"]');
  await expect(page.locator('#legende .degrade')).toContainText('≥ ');
  await page.click('#f-fond [data-v="plan"]');
  await expect(page.locator('#toile')).toHaveAttribute('data-fond', 'plan');

  // Vue de dessus, puis retour à la 3D
  await page.click('#btn3d');
  await expect(page.locator('#btn3d')).toHaveText('3D');
  await page.click('#btn3d');
  await expect(page.locator('#btn3d')).toHaveText('2D');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(erreurs).toEqual([]);
});

test('zone scannée : critères cochés au départ, passage rapide écarté, choix gardé avec la carte', async ({ page }) => {
  await ign(page);
  await page.goto('/carte.html');
  // Recherche au point de départ, puis 600 m à 15 m/s caméra allumée, puis recherche sur place
  var vol = {
    ...VOL,
    etapes: [
      { s: 20, x: 0, y: 0, haut: 80, cap: 0, site: -80, ecran: 'large' },
      { s: 20, x: 0, y: 0, haut: 80, cap: 0, site: -80, ecran: 'thermique' },
      { s: 40, x: 600, y: 0, haut: 80, cap: 0, site: -80, ecran: 'large' },
      { s: 40, x: 600, y: 0, haut: 80, cap: 0, site: -80, ecran: 'thermique' }
    ]
  };
  await page.setInputFiles('#fichiers', [fichier('DJI_1_0001_S.SRT', srt(vol, 'S'))]);
  await page.click('#calculer');
  await prete(page);
  await page.click('#f-phase [data-v="tout"]');
  await expect(page.locator('#toile')).toHaveAttribute('data-calculs', '1');
  await expect(page.locator('#criteres input:checked')).toHaveCount(5);
  await expect(page.locator('#part-vitesse')).toHaveText('écarte 33 % du temps');
  await expect(page.locator('#part-arrets')).toHaveText('écarte 0 % du temps');
  await expect(page.locator('#compte')).toContainText('Compté : 67 %');
  await expect(page.locator('.frise')).toHaveCount(0);

  // Milieu du transit : passé à l'image, pas scanné ; compté dès que le critère de vitesse est décoché
  await page.click('#btn3d');
  await page.focus('#toile');
  await page.keyboard.press('Enter');
  await expect(page.locator('#detail')).toContainText("Pas scanné : passé à l'image");
  await page.locator('#criteres [data-v="vitesse"]').uncheck();
  await expect(page.locator('#compte')).toContainText('Compté : 100 %');
  await expect(page.locator('#detail strong').first()).toContainText(/^Scanné /);

  await page.reload();
  await prete(page);
  await expect(page.locator('#criteres input:checked')).toHaveCount(4);
  await expect(page.locator('#criteres [data-v="vitesse"]')).not.toBeChecked();
});

test('carte de couverture : bornes de la recherche déplacées, puis réglage automatique retrouvé', async ({ page }) => {
  await ign(page);
  await page.goto('/carte.html');
  await page.setInputFiles('#fichiers', [fichier('DJI_1_0001_S.SRT', srt(MISSION, 'S'))]);
  await page.click('#calculer');
  await prete(page);
  var texte = page.locator('.phase');
  await expect(texte).toContainText("à l'aller");
  var auto = await texte.innerText();
  await page.locator('.borne').first().fill('120');
  await expect(texte).toContainText("2 min à l'aller");
  await expect(page.locator('#z-etat')).toBeHidden();
  await page.click('.frise .lien');
  await expect(texte).toHaveText(auto);
});

test('carte de couverture : déplacer, tourner et zoomer changent la vue sans la perdre', async ({ page }) => {
  await ign(page);
  await page.goto('/carte.html');
  await page.setInputFiles('#fichiers', [fichier('DJI_1_0001_S.SRT', srt(MISSION, 'S'))]);
  await page.click('#calculer');
  await prete(page);
  var repere = page.locator('.repere').first();
  await expect(repere).toHaveText('Décollage');
  var place = () => repere.evaluate((e) => e.style.left + ' ' + e.style.top);
  var b = await page.locator('#toile').boundingBox();
  var c = [b.x + b.width / 2, b.y + b.height / 2];
  var avant = await place();
  async function change(geste) {
    await geste();
    await expect.poll(place).not.toBe(avant);
    avant = await place();
    expect(avant).not.toContain('NaN');
  }
  await change(async () => {
    await page.mouse.move(c[0], c[1]);
    await page.mouse.down();
    await page.mouse.move(c[0] + 60, c[1] + 30, { steps: 5 });
    await page.mouse.up();
  });
  await change(async () => {
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(c[0] - 40, c[1] - 20, { steps: 5 });
    await page.mouse.up({ button: 'right' });
  });
  // Deux doigts : écarter et tourner
  await change(() =>
    page.locator('#toile').evaluate(function (t) {
      var r = t.getBoundingClientRect();
      var ev = (n, id, x, y) =>
        t.dispatchEvent(
          new PointerEvent(n, {
            pointerId: id,
            pointerType: 'touch',
            clientX: r.left + x,
            clientY: r.top + y,
            buttons: 1,
            bubbles: true
          })
        );
      t.setPointerCapture = function () {};
      ev('pointerdown', 11, 100, 200);
      ev('pointerdown', 12, 200, 200);
      ev('pointermove', 11, 80, 180);
      ev('pointermove', 12, 240, 230);
      ev('pointerup', 11, 80, 180);
      ev('pointerup', 12, 240, 230);
    })
  );
  await change(() => page.click('#btnPlus'));
});

test('carte de couverture : IGN injoignable, message clair, puis « Réessayer » ouvre la carte', async ({ page }) => {
  await page.route('https://data.geopf.fr/**', (r) => r.abort());
  await page.goto('/carte.html');
  await page.setInputFiles('#fichiers', [fichier('DJI_1_0001_S.SRT', srt(VOL, 'S'))]);
  await page.click('#calculer');
  await expect(page.locator('#z-etat')).toContainText('ne sont pas arrivées en entier', { timeout: 15000 });
  await page.unroute('https://data.geopf.fr/**');
  await ign(page);
  await page.click('#reessayer');
  await prete(page);
  await expect(page.locator('#z-etat')).toBeHidden();
});

test('carte de couverture : page servie hors ligne par le cache de l’appli', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.goto('/carte.html');
  await expect(page.locator('h1')).toHaveText('Carte de couverture');
  await expect(page.locator('#ver')).toHaveText(/^v\d+\.\d+\.\d+$/);
  await expect(page.locator('#z-depot')).toContainText('Choisir les fichiers');
});

test('carte de couverture : image enregistrée au nom de la date du vol', async ({ page }) => {
  await ign(page);
  await page.goto('/carte.html');
  await page.setInputFiles('#fichiers', [fichier('DJI_1_0001_S.SRT', srt(VOL, 'S'))]);
  await page.click('#calculer');
  await prete(page);
  var [d] = await Promise.all([page.waitForEvent('download'), page.click('#image')]);
  expect(d.suggestedFilename()).toBe('Couverture_Drone_2026-12-05.png');
});
