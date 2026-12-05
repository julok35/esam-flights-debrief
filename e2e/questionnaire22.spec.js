// Questionnaire 2.2 dans Chromium : météo. C6 à chaud (conditions), F15 à froid (effet sur le vol, prévision),
// reprises dans la note et dans le thème Météo du tableau de bord.
import { test, expect } from '@playwright/test';
import { parse } from 'yaml';

var chip = (page, q, v) => page.locator('#q-' + q + ' [data-v="' + v + '"]');
var frontmatter = (md) => parse(/^---\n([\s\S]*?)\n---\n/.exec(md)[1]);

async function note(page) {
  await page.locator('a.tab.note').click();
  var ta = page.locator('#exportText');
  await expect(ta).not.toHaveValue('');
  return ta.inputValue();
}

/** Un debrief avec du vent à chaud et un vol écourté à froid, clos tel quel. */
async function debriefAvecVent(page, animal) {
  await page.goto('/');
  await page.click('#newBtn');
  await page.fill('[data-key="animaux"] input', animal);
  await chip(page, 'C1', 'non').click();
  await chip(page, 'C6', 'vent').click();
  await page.click('.tabs [data-phase="vol"]');
  await chip(page, 'F15', 'vol-ecourte').click();
  await chip(page, 'F15', 'non-pire').click();
}

test('C6 à chaud et F15 à froid : saisie, options exclusives, note', async ({ page }) => {
  await page.goto('/');
  await page.click('#newBtn');
  // C6 : dernière question du debrief à chaud, en touches seulement
  await expect(page.locator('#q-C6')).toContainText('Quelles conditions météo pendant le vol ?');
  await chip(page, 'C6', 'vent').click();
  await chip(page, 'C6', 'neige').click();
  await chip(page, 'C6', 'rien').click();
  await expect(page.locator('#q-C6 [aria-pressed="true"]')).toHaveCount(1);
  await chip(page, 'C6', 'vent').click();
  await chip(page, 'C6', 'froid').click();
  await expect(chip(page, 'C6', 'rien')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.tabs [data-phase="chaud"] .tab-p')).toHaveText('1/6');

  // F15 : phase Vol, après F10
  await page.click('.tabs [data-phase="vol"]');
  // L'écran change après l'événement hashchange : attendre la phase Vol au lieu de lire la page aussitôt
  await expect
    .poll(() => page.locator('section.q[data-q]:visible').evaluateAll((l) => l.map((x) => x.dataset.q)))
    .toEqual(['F7', 'F8', 'F9', 'F10', 'F15']);
  await chip(page, 'F15', 'vol-ecourte').click();
  await chip(page, 'F15', 'image-degradee').click();
  await expect(page.locator('.tabs [data-phase="vol"] .tab-p')).toHaveText('0/4');
  await chip(page, 'F15', 'pas-de-prevision').click();
  await expect(page.locator('.tabs [data-phase="vol"] .tab-p')).toHaveText('1/4');
  await page.fill('[data-key="f15_commentaire"] textarea', 'Rafales en crête');

  var md = await note(page);
  var fm = frontmatter(md);
  expect(fm.questionnaire_version).toBe('2.2');
  expect(fm.c6).toEqual(['vent', 'froid']);
  expect(fm.f15_effets).toEqual(['vol-ecourte', 'image-degradee']);
  expect(fm.f15_prevision).toBe('pas-de-prevision');
  expect(md).toContain('- Réponse : Vol écourté ou interrompu, Image dégradée (infrarouge, zoom)');
  expect(md).toContain('> Rafales en crête');

  // Drone non engagé : la météo du vol n'est plus demandée
  await page.click('.tabs [data-phase="chaud"]');
  await chip(page, 'C2', 'non-engage').click();
  await expect(page.locator('#q-C6')).toBeHidden();
  expect(frontmatter(await note(page)).c6).toEqual([]);
});

test('tableau de bord : la météo qui revient, dans « Ce qui revient » et dans le thème Météo', async ({ page }) => {
  await debriefAvecVent(page, 'Rex');
  await debriefAvecVent(page, 'Max');
  await page.click('#homeBtn');
  await expect(page.locator('#ficheList .card')).toHaveCount(2);
  await page.click('#statsBtn');
  var vent = page.locator('#points [data-point="meteo-conditions:vent"]');
  await expect(vent).toContainText('Conditions météo');
  await expect(vent).toContainText('Vent fort ou rafales');
  await expect(vent).toContainText('2 sur 2 (100 %)');
  await expect(page.locator('#points [data-point="meteo-effets:vol-ecourte"]')).toContainText('2 sur 2 (100 %)');
  await expect(page.locator('#points [data-point="meteo-prevision:non-pire"]')).toContainText('Pire que la prévision');
  await page.click('[data-rec-theme="meteo"] > summary');
  await expect(page.locator('[data-rec-theme="meteo"] [data-signal="meteo-conditions"]')).toContainText(
    'Conditions météo pendant le vol'
  );
  // Répartition complète des réponses, « Rien de notable » compris, dans le détail par phase
  await page.click('#statsBody [data-phase="chaud"] > summary');
  await expect(page.locator('#statsBody [data-q="C6"]')).toContainText('Vent fort ou rafales');
});
