// Version 1.5 dans Chromium : ce qu'il reste à faire pour clore un debrief, ouverture d'une fiche sans choix du rôle,
// tableau de bord (tendances, évolution, récurrences).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import * as M from '../js/model.js';
import { toMarkdown } from '../js/markdown.js';

var q = JSON.parse(readFileSync(new URL('../questionnaire.json', import.meta.url), 'utf8'));
var chip = (page, qid, v) => page.locator('#q-' + qid + ' [data-v="' + v + '"]');
var file = (name, text) => ({ name: name, mimeType: 'text/markdown', buffer: Buffer.from(text, 'utf8') });

/** Le 15 du mois, n mois avant le mois en cours (AAAA-MM-JJ) : une date par mois, toujours passée. */
function ilYA(mois) {
  var d = new Date();
  d = new Date(d.getFullYear(), d.getMonth() - mois, 15);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-15';
}

/** Fiche datée, saisie avec le moteur ; fn(f) y ajoute des réponses. */
function fiche(date, animaux, fn) {
  var f = M.newFiche(q, 'pilote');
  M.setValue(q, f, 'date', date);
  M.setValue(q, f, 'patrouille', 'P-' + date);
  M.setValue(q, f, 'animaux', animaux);
  M.setValue(q, f, 'lieu', 'Belledonne');
  f.cree = date + 'T08:00:00.000Z';
  M.tap(q, f, 'c1', 'non');
  if (fn) fn(f);
  return f;
}

/** Importe des fiches par leurs notes Obsidian, puis revient à l'accueil (une note seule ouvre sa fiche). */
async function importer(page, fiches) {
  await page.goto('/');
  await page.click('#importBox summary');
  await page.setInputFiles(
    '#importFile',
    fiches.map((f, i) => file('fiche-' + i + '.md', toMarkdown(q, f)))
  );
  if (fiches.length > 1) await expect(page.locator('#importMsg')).toContainText('Import terminé');
  else {
    await expect(page.locator('.tabs')).toBeVisible();
    await page.goto('/');
  }
  await expect(page.locator('#ficheList .card')).toHaveCount(fiches.length);
}

test('debrief non terminé : ce qu’il reste à faire sur la carte et dans la note, lien vers la question, clôture confirmée', async ({
  page
}) => {
  var dialogs = 0;
  page.on('dialog', () => (dialogs += 1));
  await page.goto('/');
  await page.click('#newBtn');
  await page.fill('[data-key="animaux"] input', 'Pistache');
  await chip(page, 'C1', 'non').click();
  await chip(page, 'C3', 'collier-gps').click();
  await page.click('#finishHot');

  // Accueil : la carte dit ce qui manque, par phase, et le bouton invite à compléter
  var card = page.locator('#ficheList .card');
  await expect(card.locator('.card-r')).toContainText(
    'Reste 19 questions (À chaud 5, Prépa 3, Mise en place 3, Vol 4,'
  );
  await expect(card.locator('.card-r')).toContainText("Numéro Pat'rouille");
  await expect(card.locator('[data-act="ouvrir"]')).toHaveText('Compléter');

  // Ouverture directe sur la première phase à froid incomplète : pas d'écran de rôle, pas de pastille de rôle
  await card.locator('[data-act="ouvrir"]').click();
  await expect(page).toHaveURL(/\/p\/preparation$/);
  await expect(page.locator('.role-pick')).toHaveCount(0);
  await expect(page.locator('#roleBtn')).toHaveCount(0);
  await expect(page.locator('#roNote')).toBeHidden();
  // F7 n'est pas attendue sans quasi-incident : la phase Vol compte 4 questions
  await expect(page.locator('.tabs [data-phase="vol"] .tab-p')).toHaveText('0/4');
  // Remarques : sans choix du rôle, pas de rôle à choisir, la remarque est celle du pilote
  await page.getByRole('button', { name: 'Ajouter une remarque' }).click();
  await expect(page.locator('.rem-card .chip')).toHaveCount(0);
  await page.locator('.rem-card textarea').fill('Départ retardé par le brouillard');
  await expect(page.locator('#saved')).toContainText('Enregistré à');

  // Note : la liste de ce qui reste, question par question
  await page.locator('a.tab.note').click();
  var reste = page.locator('#resteBox');
  await expect(reste).toContainText('Reste à faire avant de clore');
  await expect(reste.locator('[data-reste-phase="chaud"] li')).toHaveCount(5);
  await expect(reste.locator('[data-reste-q="C2"]')).toContainText('Sans réponse');
  await expect(reste.locator('[data-reste-q="C3"]')).toContainText('À compléter : Écart horizontal ; Écart vertical');
  await expect(reste.locator('[data-reste-q="F7"]')).toHaveCount(0);
  await expect(reste.locator('[data-reste-q="entete"]')).toContainText("Numéro Pat'rouille");
  expect(await page.locator('#exportText').inputValue()).toContain(
    '**Pilote** :\n\n> Départ retardé par le brouillard'
  );

  // Une ligne mène à la question
  await reste.locator('[data-reste-q="C3"]').click();
  await expect(page).toHaveURL(/\/chaud$/);
  await expect(page.locator('#q-C3')).toBeInViewport();
  await page.locator('#q-C3 [data-key="c3_aucun"] .chip').click();
  await expect(page.locator('.tabs [data-phase="chaud"] .tab-p')).toHaveText('2/6');
  await page.locator('a.tab.note').click();
  await expect(reste.locator('[data-reste-q="C3"]')).toHaveCount(0);
  await reste.locator('[data-reste-q="entete"]').click();
  await expect(page.locator('#q-entete')).toBeInViewport();

  // Consultation : le résumé de ce qui reste, sans le détail ni le bouton pour clore, la note juste dessous
  await page.click('#homeBtn');
  await card.locator('[data-act="voir"]').click();
  await expect(page.locator('#resteBox')).toContainText('À chaud 4');
  await expect(page.locator('#resteBox [data-reste-q]')).toHaveCount(0);
  await expect(page.locator('#closeBtn')).toHaveCount(0);

  // Clore quand même : confirmation dans la page, sans dialogue natif
  await page.click('#noteBtn');
  await page.click('#closeBtn');
  await expect(page.locator('#exportText')).toHaveValue(/statut: froid-en-cours/);
  await page.getByRole('button', { name: 'Confirmer : clore avec 20 réponses manquantes' }).click();
  await expect(page.locator('#exportText')).toHaveValue(/statut: termine/);
  await expect(page.locator('#resteBox')).toContainText('Debrief clos, réponses manquantes');
  await expect(page.locator('#closeBtn')).toHaveCount(0);
  await page.click('#homeBtn');
  await expect(card.locator('.badge')).toHaveText('Terminé');
  await expect(card.locator('.card-r')).toHaveCount(0);
  await expect(card.locator('[data-act="ouvrir"]')).toHaveText('Modifier');
  expect(dialogs).toBe(0);
});

test('debrief complet : la carte annonce qu’il reste à clore, l’ouverture mène à la note, un toucher le clôt', async ({
  page
}) => {
  var f = fiche(ilYA(1), 'Nala', (x) => {
    M.tap(q, x, 'c2', 'non-engage');
    M.tap(q, x, 'ne1', 'meteo');
    M.tap(q, x, 'f14', 'aucune');
  });
  await importer(page, [f]);
  var card = page.locator('#ficheList .card');
  await expect(card.locator('.card-r')).toHaveText('Tout est renseigné : il reste à clore le debrief.');
  await card.locator('[data-act="ouvrir"]').click();
  await expect(page).toHaveURL(/\/export$/);
  await expect(page.locator('#resteBox')).toHaveAttribute('data-reste', '0');
  await expect(page.locator('#resteBox')).toContainText('Prêt à clore');
  await page.click('#closeBtn');
  await expect(page.locator('#exportText')).toHaveValue(/statut: termine/);
  await expect(page.locator('#resteBox')).toHaveCount(0);
});

test('tableau de bord : tendances, évolution, ce qui revient avec les debriefs concernés, période', async ({
  page
}) => {
  var batt = (x) => M.tap(q, x, 'f1', 'batteries-pas-chargees');
  var pret = (x) => M.tap(q, x, 'f1', 'tout-pret');
  var quasi = (x) => {
    M.tap(q, x, 'c1', 'oui');
    M.tap(q, x, 'c1_categories', 'perte-liaison');
  };
  // Du plus ancien au plus récent : batteries pas chargées sur les 4 derniers, quasi-incident sur les 3 derniers
  var mois = [13, 7, 6, 5, 4, 3, 2, 1];
  var fiches = mois.map((j, i) =>
    fiche(ilYA(j), 'Animal ' + (i + 1), (x) => {
      (i >= 4 ? batt : pret)(x);
      if (i >= 5) quasi(x);
      if (i === 0) M.tap(q, x, 'f11', 'humidite');
      M.finishAll(q, x);
    })
  );
  await importer(page, fiches);
  await expect(page.locator('#statsBtn')).toHaveText('Tableau de bord');
  await page.click('#statsBtn');
  await expect(page.locator('h2.page-t')).toHaveText('Tableau de bord');

  // Indicateurs : valeur, base, tendance (3 des 4 derniers contre 0 des 4 précédents)
  await expect(page.locator('[data-kpi="total"] .kpi-v')).toHaveText('8');
  var kq = page.locator('[data-kpi="quasi"]');
  await expect(kq.locator('.kpi-v')).toHaveText('38 %');
  await expect(kq.locator('[data-tendance]')).toHaveAttribute('data-tendance', 'hausse');
  await expect(kq.locator('.kpi-t')).toContainText('En hausse : 3 des 4 derniers, contre 0 des 4 précédents');
  await expect(page.locator('[data-kpi="prepa"] .kpi-v')).toHaveText('50 %');
  await expect(page.locator('[data-kpi="prepa"] [data-tendance]')).toHaveAttribute('data-tendance', 'hausse');
  await expect(page.locator('[data-kpi="engages"], [data-kpi="apport"], [data-kpi="termines"]')).toHaveCount(0);

  // Ce qui revient : du plus fréquent au moins fréquent, un point isolé n'y figure pas
  var points = page.locator('#points > li');
  await expect(points).toHaveCount(2);
  var p0 = points.nth(0);
  await expect(p0).toHaveAttribute('data-point', 'materiel-depart:batteries-pas-chargees');
  await expect(p0).toContainText('Matériel au départ');
  await expect(p0).toContainText('Batteries pas toutes chargées');
  await expect(p0).toContainText('4 sur 8 (50 %)');
  await expect(p0.locator('[data-tendance]')).toHaveAttribute('data-tendance', 'hausse');
  await expect(p0).toContainText('Les 4 derniers debriefs de suite');
  await expect(points.nth(1)).toHaveAttribute('data-point', 'quasi:perte-liaison');
  await expect(page.locator('#points [data-point="anomalies:humidite"]')).toHaveCount(0);
  // Les debriefs concernés, le plus récent d'abord, avec un lien vers la fiche
  await p0.locator('summary').click();
  var liens = p0.locator('.rec-f a');
  await expect(liens).toHaveCount(4);
  await expect(liens.first()).toContainText('Animal 8');

  // Évolution : une colonne par période, la part mise en avant, la valeur au toucher, les chiffres en liste
  var cols = page.locator('#statsMois .evo-col');
  await expect(cols).toHaveCount(13); // un mois par colonne, mois vides compris
  await expect(page.locator('#evoDetail')).toContainText(/^\d+ debriefs, de /);
  await page.click('[data-mesure="quasi"]');
  await expect(page.locator('#statsMois .evo-acc')).toHaveCount(3);
  await cols.last().click();
  await expect(page.locator('#evoDetail')).toContainText(/ : 1 debrief, dont 1 avec quasi-incident$/);
  await expect(cols.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(cols.last()).toHaveAttribute('aria-label', /dont 1 avec quasi-incident$/);
  await page.click('#statsMois .evo-table summary');
  await expect(page.locator('#statsMois .evo-table .bar').last()).toContainText('1, dont 1');

  // Récurrences par thème : le point isolé s'y trouve, avec sa base
  await page.click('[data-rec-theme="materiel"] > summary');
  var anomalie = page.locator('[data-rec-theme="materiel"] [data-point="anomalies:humidite"]');
  await expect(anomalie).toContainText('1 sur 1 (100 %)');
  await expect(page.locator('#statsBody [data-phase="preparation"]')).toHaveCount(1);

  // Période : les 12 derniers mois écartent le debrief le plus ancien
  await page.click('[data-periode="12m"]');
  await expect(page.locator('[data-kpi="total"] .kpi-v')).toHaveText('7');
  await expect(page.locator('#points > li').first()).toContainText('4 sur 7 (57 %)');
  await expect(page.locator('[data-rec-theme="materiel"] [data-point="anomalies:humidite"]')).toHaveCount(0);

  // Un lien de récurrence ouvre la fiche en consultation
  await page.locator('#points > li').first().locator('summary').click();
  await page.locator('#points > li').first().locator('.rec-f a').first().click();
  await expect(page).toHaveURL(/\/voir$/);
  await expect(page.locator('.fbar-t')).toContainText('Animal 8');
  await expect(page.locator('#viewNote')).toBeVisible();
});
