/* Supabase simulé, en mémoire, partagé par plusieurs appareils : mêmes API REST, mêmes règles que les scripts SQL. */
import { expect } from '@playwright/test';

export var URL_SB = 'https://esam-test.supabase.co';

export function fakeSupabase() {
  var db = { rows: {}, cartes: {}, calls: [], sansCartes: false };
  // Comme la vraie base : « +00:00 » et non « Z »
  var instant = (m) => m.replace('Z', '+00:00');
  async function handler(route) {
    var req = route.request();
    var u = new URL(req.url());
    var json = (status, body) =>
      route.fulfill({
        status: status,
        contentType: 'application/json',
        body: body === undefined ? '' : JSON.stringify(body)
      });
    db.calls.push(req.method() + ' ' + u.pathname);
    if (req.headers()['apikey'] !== 'cle-publique') return json(401, { message: 'Invalid API key' });
    if (u.pathname === '/auth/v1/otp') {
      if (db.limite)
        return json(429, { code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' });
      return json(200, {});
    }
    if (u.pathname === '/auth/v1/verify') {
      var b = req.postDataJSON();
      if (b.token !== '123456') return json(403, { msg: 'Token has expired or is invalid' });
      return json(200, { access_token: 'jeton', refresh_token: 'renouv', expires_in: 3600, user: { email: b.email } });
    }
    if (u.pathname === '/auth/v1/user') return json(200, { email: 'pilote@esam.test' });
    if (u.pathname === '/auth/v1/logout') return json(204);
    if (req.headers()['authorization'] !== 'Bearer jeton') return json(401, { message: 'JWT expired' });
    if (u.pathname === '/rest/v1/rpc/est_membre') return json(200, true);
    if (u.pathname === '/rest/v1/fiches' && req.method() === 'GET') {
      var rows = Object.values(db.rows);
      if (u.searchParams.get('select') === 'data') {
        var ids = /^in\.\((.*)\)$/
          .exec(u.searchParams.get('debrief_id'))[1]
          .split(',')
          .map((s) => s.replace(/"/g, ''));
        return json(
          200,
          rows.filter((r) => ids.includes(r.debrief_id) && !r.supprime).map((r) => ({ data: r.data }))
        );
      }
      return json(
        200,
        rows.map((r) => ({ debrief_id: r.debrief_id, maj: instant(r.maj), supprime: r.supprime }))
      );
    }
    if (u.pathname === '/rest/v1/fiches' && req.method() === 'POST') {
      for (var r of req.postDataJSON()) {
        var old = db.rows[r.debrief_id];
        if (!old || r.maj >= old.maj) db.rows[r.debrief_id] = r; // déclencheur : la plus récente l'emporte
      }
      return json(201);
    }
    if (u.pathname === '/rest/v1/cartes') {
      if (db.sansCartes)
        return json(404, { code: 'PGRST205', message: "Could not find the table 'public.cartes' in the schema cache" });
      if (req.method() === 'POST') {
        for (var c of req.postDataJSON()) {
          var avant = db.cartes[c.carte_id];
          // Seules les colonnes envoyées sont écrites
          if (!avant || c.maj >= avant.maj) db.cartes[c.carte_id] = Object.assign({ donnees: null }, avant, c);
        }
        return json(201);
      }
      var l = Object.values(db.cartes);
      var sel = u.searchParams.get('select').split(',');
      var f = u.searchParams.get('carte_id') || '';
      if (f.startsWith('eq.')) l = l.filter((r) => r.carte_id === f.slice(3));
      if (f.startsWith('in.')) l = l.filter((r) => f.includes('"' + r.carte_id + '"') && !r.supprime);
      return json(
        200,
        l.map((r) => Object.fromEntries(sel.map((k) => [k, k === 'maj' ? instant(r.maj) : r[k]])))
      );
    }
    return json(404, { message: 'inconnu' });
  }
  return { db: db, handler: handler };
}

export async function device(browser, sb) {
  var ctx = await browser.newContext({
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    viewport: { width: 412, height: 915 }
  });
  await ctx.route(URL_SB + '/**', sb.handler);
  var page = await ctx.newPage();
  return { ctx, page };
}

export async function connect(page, sb) {
  await page.goto('/');
  await expect(page.locator('#syncState')).toContainText('Sur cet appareil seulement');
  await page.click('#accountBtn');
  // Projet par défaut (js/config.js) remplacé par le Supabase simulé
  if (!(await page.locator('#cloudUrl').isVisible())) await page.click('#cloudConfig summary');
  await page.fill('#cloudUrl', 'https://pas-supabase.example.com');
  await page.fill('#cloudKey', 'cle-publique');
  await page.click('#cloudSave');
  await expect(page.locator('#cloudMsg')).toContainText('https://xxxx.supabase.co');
  await page.fill('#cloudUrl', URL_SB + '/');
  await page.click('#cloudSave');
  await page.fill('#cloudEmail', 'Pilote@ESAM.test');
  sb.db.limite = true;
  await page.click('#sendCode');
  await expect(page.locator('#cloudMsg')).toContainText('2 e-mails par heure');
  sb.db.limite = false;
  await page.click('#sendCode');
  await expect(page.locator('#cloudMsg')).toContainText('Lien envoyé à pilote@esam.test');
  await page.fill('#cloudCode', '000000');
  await page.click('#verifyCode');
  await expect(page.locator('#cloudMsg')).toContainText('Code incorrect ou expiré');
  await page.fill('#cloudCode', '123 456');
  await page.click('#verifyCode');
  await expect(page.locator('#cloudWho')).toHaveText('Connecté : pilote@esam.test');
  await expect(page.locator('#cloudMember')).toContainText('Membre ESAM');
  await expect(page.locator('#syncState')).toContainText('Synchronisé le');
}
