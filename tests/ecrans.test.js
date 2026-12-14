// Tests des écrans de Mon matin dans un vrai navigateur (Chrome sans fenêtre).
// Toutes les sources (météo, prix des carburants, couleur Tempo) sont simulées : rien ne part sur Internet.
// Lancer : NODE_PATH=/opt/npm-tools/node_modules node tests/ecrans.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');

const DOSSIER = path.join(__dirname, '..');
const CAPTURES = process.env.CAPTURES || '';

/* ---------- fausses données ---------- */
const jour = (decal) => { const d = new Date(); d.setDate(d.getDate() + decal); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function meteo() {
  const time = [], t = [], pp = [], wc = [], day = [];
  for (let j = 0; j < 4; j++) for (let h = 0; h < 24; h++) { time.push(jour(j) + 'T' + String(h).padStart(2, '0') + ':00'); t.push(5 + (h % 6)); pp.push(10); wc.push(3); day.push(h > 8 && h < 17 ? 1 : 0); }
  return { current: { temperature_2m: 8, apparent_temperature: 6, weather_code: 3, wind_speed_10m: 12, is_day: 0 },
    hourly: { time, temperature_2m: t, precipitation_probability: pp, weather_code: wc, is_day: day },
    daily: { time: [0, 1, 2, 3].map(jour), weather_code: [61, 61, 45, 3], temperature_2m_max: [8, 10, 7, 8], temperature_2m_min: [6, 6, 5, 3], precipitation_probability_max: [40, 50, 10, 0], wind_gusts_10m_max: [30, 30, 20, 20], sunrise: [0, 1, 2, 3].map(j => jour(j) + 'T08:22'), sunset: [0, 1, 2, 3].map(j => jour(j) + 'T16:37') } };
}
const maj = new Date(Date.now() - 30 * 60000).toISOString();
const station = (id, adresse, ville, prix, lat, lon) => ({ id, adresse, ville, cp: '57000', geom: { lat, lon }, gazole_prix: prix, gazole_maj: maj });
const STATIONS = [station(1, 'RUE DE METZ', 'METZ', 1.659, 49.12, 6.17), station(2, 'AVENUE DE STRASBOURG', 'METZ', 1.689, 49.11, 6.19), station(3, 'ROUTE DE THIONVILLE', 'WOIPPY', 1.729, 49.15, 6.15)];
const RUPTURE = { id: 9, adresse: 'RUE DU PONT', ville: 'METZ', cp: '57000', geom: { lat: 49.13, lon: 6.18 }, gazole_rupture_type: 'temporaire', gazole_rupture_debut: new Date(Date.now() - 3 * 3600000).toISOString() };

let tempo = { today: 1, tomorrow: 2, panne: false };
const appels = [];

const serveur = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/Mon-Matin\/?/, '/');
  const f = path.join(DOSSIER, p === '/' ? 'index.html' : p);
  if (!f.startsWith(DOSSIER) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const type = f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.json') ? 'application/json' : f.endsWith('.js') ? 'text/javascript' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(f).pipe(res);
});

let n = 0;
async function etape(nom, fn) { await fn(); n++; console.log('✓ ' + nom); }
async function capture(page, nom) { if (CAPTURES) await page.waitForTimeout(1500); if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, nom + '.png'), fullPage: true }); }
const json = (route, corps, statut = 200) => route.fulfill({ status: statut, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(corps) });

(async () => {
  await new Promise(r => serveur.listen(0, r));
  const base = 'http://localhost:' + serveur.address().port + '/Mon-Matin/';
  const navigateur = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris',
    geolocation: { latitude: 49.12, longitude: 6.17 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) erreurs.push(m.text()); });

  await ctx.route(u => !u.href.startsWith(base), async route => {
    const u = route.request().url();
    appels.push(u);
    if (u.includes('api.open-meteo.com')) return json(route, meteo());
    if (u.includes('api-couleur-tempo.fr')) {
      if (tempo.panne) return route.abort();
      if (u.endsWith('/today')) return json(route, { dateJour: jour(0), codeJour: tempo.today, periode: '2026-2027' });
      if (u.endsWith('/tomorrow')) return json(route, tempo.tomorrow ? { dateJour: jour(1), codeJour: tempo.tomorrow, periode: '2026-2027' } : { dateJour: jour(1), codeJour: 0 });
      if (u.endsWith('/stats')) return json(route, { joursBleusRestants: 214, joursBlancsRestants: 28, joursRougesRestants: 18 });
    }
    if (u.includes('data.economie.gouv.fr')) {
      const where = new URL(u).searchParams.get('where') || '';
      if (/rupture_type/.test(where)) return json(route, { results: [RUPTURE] });
      if (/^id=/.test(where)) return json(route, { results: STATIONS.filter(s => where.includes('id=' + s.id)) });
      return json(route, { results: STATIONS });
    }
    if (/fonts\.(googleapis|gstatic)/.test(u)) return route.fulfill({ status: 200, body: '' });
    return route.abort();
  });

  await page.goto(base);
  await page.waitForFunction(() => /BLEU|BLANC|ROUGE/.test(document.querySelector('#tempo')?.textContent || '') && document.querySelector('.pump .sname'));

  await etape('accueil : aucune erreur, météo du haut affichée, cartes heures / 4 jours masquées', async () => {
    assert.match(await page.textContent('#tnum'), /8°/);
    assert.ok(!/Pas de piège météo/.test(await page.textContent('#alerts')), 'le bandeau vert « Pas de piège météo » est enlevé');
    assert.ok(!(await page.isVisible('#hours')), 'la carte « Les prochaines heures » doit rester masquée');
    assert.ok(!(await page.isVisible('#days')), 'la carte « Les 4 prochains jours » doit rester masquée');
    await capture(page, '1-accueil');
  });

  await etape('Tempo : aujourd\'hui BLEU, demain BLANC, jours restants', async () => {
    const t = await page.textContent('#tempo');
    assert.match(t, /Aujourd'hui\s*BLEU/);
    assert.match(t, /Demain\s*BLANC/);
    assert.match(t, /214 bleus.*28 blancs.*18 rouges/s);
    assert.ok(!/ROUGE :/.test(t), 'pas d\'alerte rouge un jour blanc');
    if (CAPTURES) { await page.waitForTimeout(1500); await page.addStyleTag({ content: 'nav{visibility:hidden}' }); await page.locator('#tempo').locator('xpath=..').screenshot({ path: path.join(CAPTURES, 'encart-tempo.png') }); await page.addStyleTag({ content: 'nav{visibility:visible}' }); }
  });

  await etape('mes raccourcis : 3 boutons qui lancent l\'appli Raccourcis, noms modifiables', async () => {
    const liens = await page.$$eval('#raccs a', a => a.map(x => x.getAttribute('href')));
    assert.deepStrictEqual(liens, ['Données cellulaires ZEZ', 'Parking', 'QR CODE Wifi'].map(n => 'shortcuts://run-shortcut?name=' + encodeURIComponent(n)));
    await page.click('nav [data-go="reglages"]');
    await page.fill('#r1', 'Mon parking');
    await page.press('#r1', 'Tab');
    await page.click('nav [data-go="accueil"]');
    assert.match(await page.getAttribute('#raccs a:nth-child(2)', 'href'), /name=Mon%20parking$/);
    await page.click('nav [data-go="reglages"]');
    await page.fill('#r1', '');
    await page.press('#r1', 'Tab');
    await page.click('nav [data-go="accueil"]');
    assert.match(await page.getAttribute('#raccs a:nth-child(2)', 'href'), /name=Parking$/);
  });

  await etape('carburant (accueil) : la moins chère en premier, la station en rupture n\'est pas proposée', async () => {
    assert.match(await page.textContent('.pump .sname'), /Rue de Metz/);
    assert.strictEqual(await page.getAttribute('.pump .num', 'data-v'), '1.659');
    assert.ok(!/Rue du Pont/.test(await page.textContent('.pump')));
    assert.match(await page.getAttribute('.pump .wz', 'href'), /waze\.com/);
    if (CAPTURES) { await page.waitForTimeout(1500); await page.addStyleTag({ content: 'nav{visibility:hidden}' }); await page.locator('#pump').screenshot({ path: path.join(CAPTURES, 'encart-carburant.png') }); await page.addStyleTag({ content: 'nav{visibility:visible}' }); }
  });

  await etape('onglet Carburant : liste triée, rupture signalée à part, lien Waze', async () => {
    await page.click('nav [data-go="carburant"]');
    await page.waitForSelector('#v-carburant:not([hidden]) #list .st');
    const t = await page.textContent('#list');
    assert.ok(t.indexOf('Rue de Metz') < t.indexOf('Avenue de Strasbourg') && t.indexOf('Avenue de Strasbourg') < t.indexOf('Route de Thionville'));
    assert.match(t, /3 stations avec du Gazole/);
    const waze = await page.getAttribute('#list .st a', 'href');
    assert.match(waze, /waze\.com/);
    await capture(page, '2-carburant');
  });

  await etape('onglet Réglages : s\'ouvre et propose le carburant', async () => {
    await page.click('nav [data-go="reglages"]');
    await page.waitForSelector('#v-reglages:not([hidden])');
    assert.ok(await page.$$eval('#sFuel option', o => o.length) >= 6);
    await capture(page, '3-reglages');
    await page.click('nav [data-go="accueil"]');
  });

  await etape('Tempo : demain ROUGE → alerte la veille', async () => {
    tempo = { today: 1, tomorrow: 3, panne: false };
    await page.click('#refresh');
    await page.waitForFunction(() => /Demain\s*ROUGE/.test(document.querySelector('#tempo').textContent));
    assert.match(await page.textContent('#tempo'), /Demain jour ROUGE/);
    await capture(page, '4-tempo-rouge');
  });

  await etape('Tempo : couleur de demain pas encore annoncée', async () => {
    tempo = { today: 2, tomorrow: 0, panne: false };
    await page.click('#refresh');
    await page.waitForFunction(() => /Pas encore connue/.test(document.querySelector('#tempo').textContent));
    assert.match(await page.textContent('#tempo'), /annoncée par EDF vers 11 h/);
  });

  await etape('Tempo en panne : la dernière couleur connue reste affichée, sans plantage', async () => {
    tempo.panne = true;
    await page.click('#refresh');
    await page.waitForTimeout(800);
    assert.match(await page.textContent('#tempo'), /Aujourd'hui\s*BLANC/);
  });

  await etape('rechargement sans Internet : tout s\'affiche tout de suite depuis l\'iPhone', async () => {
    await ctx.unroute(() => true);
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await page.reload();
    await page.waitForSelector('#tempo .tday');
    assert.match(await page.textContent('#tempo'), /BLANC/);
    assert.strictEqual(await page.getAttribute('.pump .num', 'data-v'), '1.659');
  });

  await etape('aucune erreur JavaScript pendant les tests', async () => {
    assert.deepStrictEqual(erreurs, []);
  });

  await navigateur.close();
  serveur.close();
  console.log(`\n${n} vérifications réussies.`);
})().catch(e => { console.error('✗ ÉCHEC :', e.message); process.exit(1); });
