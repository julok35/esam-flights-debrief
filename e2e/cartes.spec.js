// Cartes de couverture enregistrées : reprise sans redonner les fichiers, lien avec le debrief dans les deux sens,
// synchronisation entre deux appareils, table absente de la base.
import { test, expect } from '@playwright/test';
import { srt } from '../test/vol-fictif.js';
import { ign } from './ign-fictif.js';
import { fakeSupabase, device, connect } from './supabase-fictif.js';

var VOL = {
  lat: 45.3,
  lon: 5.84,
  abs: 1050,
  debut: Date.UTC(2026, 11, 5, 9, 0, 0),
  etapes: [
    { s: 10, x: 0, y: 0, haut: 100, cap: 0, site: -90, ecran: 'large' },
    { s: 200, x: 20, y: 0, haut: 100, cap: 0, site: -90, ecran: 'thermique' }
  ]
};
var VOL2 = { ...VOL, debut: VOL.debut + 1800000 };
var fichier = (nom, texte) => ({ name: nom, mimeType: 'text/plain', buffer: Buffer.from(texte, 'utf8') });
var S1 = fichier('DJI_20261205100000_0001_S.SRT', srt(VOL, 'S'));
var S2 = fichier('DJI_20261205103000_0002_S.SRT', srt(VOL2, 'S'));
var prete = (page) => expect(page.locator('#toile')).toHaveAttribute('data-net', /\d/, { timeout: 30000 });

async function creerDebrief(page, animal, date) {
  await page.goto('/#/');
  await page.click('#newBtn');
  await page.fill('[data-key="date"] input', date);
  await page.fill('[data-key="animaux"] input', animal);
  await page.locator('#q-C1 [data-v="non"]').click();
  await page.click('#finishHot');
  await expect(page.locator('#ficheList .card-t').filter({ hasText: animal })).toHaveCount(1);
}
async function creerCarte(page, fichiers) {
  await page.goto('/carte.html');
  await page.setInputFiles('#fichiers', fichiers);
  await page.click('#calculer');
  await prete(page);
}

test('carte enregistrée : rouverte sans les fichiers, bornes et nom gardés, vol ajouté sans doublon, suppression', async ({
  page
}) => {
  await ign(page);
  await creerCarte(page, [S1]);
  await page.locator('.borne').first().fill('60');
  await expect(page.locator('.phase')).toContainText("1 min à l'aller");
  await page.fill('#titreCarte', 'Barre du Pic');
  await page.locator('#titreCarte').blur();
  await expect(page.locator('#nomCarte')).toHaveText('Barre du Pic');
  await expect(page.locator('#z-lien .etat-synchro')).toContainText('Sur cet appareil seulement');

  // Page rechargée : la carte revient seule, avec ses bornes
  await page.reload();
  await prete(page);
  await expect(page.locator('.phase')).toContainText("1 min à l'aller");
  await page.click('#toutes');
  await expect(page.locator('#cartes .card')).toHaveCount(1);
  await expect(page.locator('#cartes')).toContainText('1 vol');

  // Deuxième vol de la même intervention, donné avec le premier : la même carte est complétée
  await page.setInputFiles('#fichiers', [S1, S2]);
  await page.click('#calculer');
  await prete(page);
  await expect(page.locator('#vols .vol')).toHaveCount(2);
  await expect(page.locator('#nomCarte')).toHaveText('Barre du Pic');
  await expect(page.locator('.phase').first()).toContainText("1 min à l'aller");
  await page.click('#toutes');
  await expect(page.locator('#cartes .card')).toHaveCount(1);
  await expect(page.locator('#cartes')).toContainText('2 vols');

  await page.locator('#cartes').getByRole('button', { name: 'Supprimer' }).click();
  await page.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect(page.locator('#z-liste')).toBeHidden();
});

test('carte et debrief : reliés depuis la carte, depuis la fiche, puis changés', async ({ page }) => {
  await ign(page);
  await creerDebrief(page, 'Rex', '2026-12-05');
  await creerDebrief(page, 'Max', '2026-11-01');

  // Depuis la carte : le debrief du même jour est proposé en premier
  await creerCarte(page, [S1]);
  await expect(page.locator('#z-lien')).toContainText('Un debrief du même jour existe');
  await expect(page.locator('#choixDebrief option').first()).toContainText('Même jour');
  await page.click('#relier');
  await expect(page.locator('#debriefRelie')).toContainText('Rex');
  await page.click('#versDebrief');
  await expect(page.locator('#viewNote')).toBeVisible();

  // Depuis la fiche, retour à la carte ; l'accueil montre aussi le bouton
  await page.click('#voirCarte');
  await prete(page);
  await page.goto('/#/');
  await expect(page.locator('#ficheList [data-act="carte"]')).toHaveCount(1);

  // Détachée : la fiche du même jour propose de la relier d'un geste
  await page.locator('#ficheList [data-act="carte"]').click();
  await prete(page);
  await page.click('#changer');
  await page.click('#detacher');
  await expect(page.locator('#choixDebrief')).toBeVisible();
  await page.goto('/#/');
  await page.locator('.card').filter({ hasText: 'Rex' }).locator('[data-act="voir"]').click();
  await page.click('#relierCarte');
  await expect(page.locator('#voirCarte')).toHaveText('Voir la carte (1 vol)');

  // Fiche sans carte : la nouvelle carte est reliée d'office
  await page.click('#homeBtn');
  await page.locator('.card').filter({ hasText: 'Max' }).locator('[data-act="voir"]').click();
  await page.click('#ajouterCarte');
  await expect(page.locator('#pourFiche')).toContainText('Max');
  await page.setInputFiles('#fichiers', [S2]);
  await page.click('#calculer');
  await prete(page);
  await expect(page.locator('#debriefRelie')).toContainText('Max');
});

test('cartes synchronisées : trajectoires téléchargées à l’ouverture, lien et suppression transmis, rien de renvoyé pour rien', async ({
  browser
}) => {
  var sb = fakeSupabase();
  var a = await device(browser, sb);
  var b = await device(browser, sb);
  await ign(a.page);
  await ign(b.page);
  await connect(a.page, sb);
  await connect(b.page, sb);
  await creerDebrief(a.page, 'Rex', '2026-12-05');
  await creerCarte(a.page, [S1]);
  await a.page.click('#relier');
  await expect(a.page.locator('#z-lien .etat-synchro')).toContainText('Synchronisée à');
  var id = Object.keys(sb.db.cartes)[0];
  await expect.poll(() => sb.db.cartes[id].debrief_id).toBeTruthy();
  expect(sb.db.cartes[id].donnees).toMatch(/^gz:/);
  // Ni vidéo ni texte de SRT dans la ligne envoyée
  expect(JSON.stringify(sb.db.cartes[id].data)).not.toContain('gb_yaw');

  // Appareil B : la carte est là, reliée ; les trajectoires n'arrivent qu'à l'ouverture
  await b.page.click('#syncNow');
  await expect(b.page.locator('#cloudMsg')).toContainText('cartes : 1 reçue');
  await b.page.click('#homeBtn');
  await b.page.locator('#ficheList [data-act="carte"]').click();
  await prete(b.page);
  await expect(b.page.locator('#debriefRelie')).toContainText('Rex');

  // Deuxième passage sans changement : aucun envoi, ni fiche ni carte
  await b.page.goto('/#/compte');
  await b.page.click('#syncNow');
  await expect(b.page.locator('#cloudMsg')).toContainText('0 envoyée, 0 reçue');
  sb.db.calls.length = 0;
  await b.page.click('#syncNow');
  await expect.poll(() => sb.db.calls.filter((c) => c === 'GET /rest/v1/cartes').length).toBe(1);
  expect(
    sb.db.calls.filter((c) => c.startsWith('POST /rest/v1/fiches') || c.startsWith('POST /rest/v1/cartes'))
  ).toEqual([]);

  // Supprimée sur A : vidée en ligne, retirée de B
  await a.page.click('#toutes');
  await a.page.locator('#cartes').getByRole('button', { name: 'Supprimer' }).click();
  await a.page.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect.poll(() => sb.db.cartes[id].supprime).toBe(true);
  expect(sb.db.cartes[id].donnees).toBeNull();
  await b.page.click('#syncNow');
  await expect(b.page.locator('#cloudMsg')).toContainText('cartes : 1 supprimée');
  await a.ctx.close();
  await b.ctx.close();
});

test('table des cartes absente : les fiches se synchronisent quand même, message clair', async ({ browser }) => {
  var sb = fakeSupabase();
  sb.db.sansCartes = true;
  var a = await device(browser, sb);
  await ign(a.page);
  await connect(a.page, sb);
  await creerDebrief(a.page, 'Rex', '2026-12-05');
  await expect.poll(() => Object.keys(sb.db.rows).length).toBe(1);
  await expect(a.page.locator('#syncState')).toContainText('script SQL des cartes');
  await creerCarte(a.page, [S1]);
  await expect(a.page.locator('#z-lien .etat-synchro')).toContainText('script SQL des cartes');
  // Script exécuté ensuite : la carte part au passage suivant
  sb.db.sansCartes = false;
  await a.page.goto('/#/compte');
  await a.page.click('#syncNow');
  await expect.poll(() => Object.keys(sb.db.cartes).length).toBe(1);
  await a.ctx.close();
});
