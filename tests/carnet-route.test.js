// Bouton « Itinéraire » d'une fiche : présent seulement avec un lieu de départ et des coordonnées,
// adresse OpenStreetMap exacte, nom accessible, ouverture dans un onglet, rien qui reste au verrouillage.
// openstreetmap.org est intercepté (les requêtes de l'onglet ouvert sont servies par le test ; après le clic, Chrome peut
// tout de même ouvrir une connexion à l'avance vers le site, refusée par le réseau de test).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const T = { timeout: 15000 };
const OSM = 'https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=';

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetUnit: 'km' })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const osmHits = [];
  await ctx.route('https://www.openstreetmap.org/**', (route) => { osmHits.push({ url: route.request().url(), referer: route.request().headers().referer || '' }); route.fulfill({ contentType: 'text/html', body: '<title>osm</title>' }); });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`);

  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.fill('#pass2', PASS);
  await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });

  async function add(first, last, city) {
    await p.click('#addBtn');
    await p.waitForSelector('#personForm:not([hidden])', T);
    await p.fill('#pfFirst', first); await p.fill('#pfLast', last);
    if (city) {
      await p.fill('#pfCity', city);
      const opt = p.locator('#pfCityList [role=option]', { hasText: 'France' }).first();
      await opt.waitFor(T); await opt.click();
    }
    await p.click('#pfSave');
    await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  }
  await add('Martin', 'Durand', 'Colmar');
  await add('Sam', 'Sanspoint', '');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 2, null, T);
  const [martin, sam] = await p.evaluate(() => ['Durand', 'Sanspoint'].map((n) => Carnet.list().find((x) => x.lastName === n).id));
  const routeOf = (pid) => p.$(`#people li[data-id="${pid}"] a.route`);

  check('sans lieu de départ : pas de bouton Itinéraire', (await p.$$('#people a.route')).length === 0);

  // Départ : Strasbourg (48,584 ; 7,746). Fiche : Colmar (48,081 ; 7,356).
  await p.fill('#where', 'Strasbourg');
  const opt = p.locator('#placeList [role=option]', { hasText: 'France' }).first();
  await opt.waitFor(T); await opt.click();
  await p.waitForFunction(() => /km/.test(document.querySelector('#people').textContent), null, T);

  const a = await routeOf(martin);
  check('avec un lieu de départ : bouton Itinéraire', !!a);
  const info = a && await a.evaluate((x) => ({ href: x.href, text: x.textContent, aria: x.getAttribute('aria-label'), title: x.title, target: x.target, rel: x.rel }));
  const want = OSM + '48.584%2C7.746%3B48.081%2C7.356';
  check('adresse exacte', info && info.href === want, info && info.href);
  check('libellé « Itinéraire »', info && info.text === 'Itinéraire', info && info.text);
  check('nom accessible', info && info.aria === 'Itinéraire vers Martin Durand depuis Strasbourg (France)', info && info.aria);
  check('infobulle', info && info.title === 'Ouvre l\'itinéraire en voiture sur openstreetmap.org', info && info.title);
  check('nouvel onglet, sans referer ni opener', info && info.target === '_blank' && info.rel === 'noopener noreferrer', info && info.target + ' ' + info.rel);
  check('fiche sans coordonnées : pas de bouton', !(await routeOf(sam)));

  const [tab] = await Promise.all([ctx.waitForEvent('page'), a.click()]);
  await tab.waitForLoadState('domcontentloaded').catch(() => {});
  check('le clic ouvre l’onglet OpenStreetMap', tab.url() === want, tab.url());
  check('seuls les deux points partent, sans referer', osmHits.length === 1 && osmHits[0].url === want && !osmHits[0].referer, JSON.stringify(osmHits));
  await tab.close();

  const hrefNow = async () => (await routeOf(martin)).evaluate((x) => x.href);
  // Départ nommé : 5 décimales au plus, sans « -0 ».
  await p.evaluate(() => setOrigin({ lat: -0.000001, lon: -33.868849, label: 'Repère' }));
  check('5 décimales au plus, négatif sans -0', (await hrefNow()) === OSM + '0%2C-33.86885%3B48.081%2C7.356', await hrefNow());
  // Départ choisi sur la carte (« Chercher ici ») : 4 décimales (~11 m) ; le point de la fiche garde les siennes.
  await p.evaluate(() => setOrigin({ lat: 48.123456789, lon: -0.00004, label: null }));
  const b = await (await routeOf(martin)).evaluate((x) => ({ href: x.href, aria: x.getAttribute('aria-label') }));
  check('point de la carte : 4 décimales, sans -0', b.href === OSM + '48.1235%2C0%3B48.081%2C7.356', b.href);
  check('nom accessible depuis un point de la carte', b.aria === 'Itinéraire vers Martin Durand depuis le point choisi sur la carte', b.aria);
  await p.evaluate(() => setOrigin({ lat: -12.3456789, lon: -77.0123456, label: null }));
  check('point de la carte négatif : 4 décimales', (await hrefNow()) === OSM + '-12.3457%2C-77.0123%3B48.081%2C7.356', await hrefNow());
  // « Retirer » le lieu de départ retire les boutons.
  await p.click('#originClear');
  await p.waitForFunction(() => !document.querySelector('#people a.route'), null, T);
  check('« Retirer » : plus de bouton Itinéraire', (await p.$$('#people a.route')).length === 0 && (await p.$$('#people li[data-id]')).length === 2);

  // Anglais
  await p.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await p.evaluate(() => setOrigin({ lat: 48.584, lon: 7.746, label: 'Strasbourg' }));
  const en = await (await routeOf(martin)).evaluate((x) => ({ text: x.textContent, aria: x.getAttribute('aria-label'), title: x.title }));
  check('EN : Directions', en.text === 'Directions' && en.aria === 'Directions to Martin Durand from Strasbourg' && en.title === 'Opens car directions on openstreetmap.org', JSON.stringify(en));

  // Verrouillage : aucune adresse d'itinéraire ne reste.
  await p.click('#lockNow');
  await p.waitForSelector('#lockView:not([hidden])', T);
  const html = await p.evaluate(() => document.documentElement.outerHTML);
  check('verrouillé : aucun bouton ni adresse d’itinéraire', (await p.$$('a.route')).length === 0 && !html.includes('directions?') && !html.includes('48.081'));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
