// Lieux embarqués et distances : évalué dans la page carnet.html.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  const ev = (f, a) => p.evaluate(f, a);

  const cold = await ev(() => { const t = performance.now(); const r = searchPlaces('saint etienne'); return { ms: performance.now() - t, name: r[0] && r[0].name }; });
  check('accents', cold.name === 'Saint-Étienne', cold.name);
  console.log('recherche à froid (construit l’index)', Math.round(cold.ms), 'ms');
  const warm = await ev(() => { const t = performance.now(); searchPlaces('paris'); searchPlaces('lon'); return (performance.now() - t) / 2; });
  console.log('recherche à chaud', warm.toFixed(1), 'ms');
  check('rapide à chaud', warm < 100, warm);

  const par = await ev(() => searchPlaces('paris', 20));
  check('homonymes : Paris FR en tête', par[0].country === 'FR', JSON.stringify(par[0]));
  check('homonymes : un Paris US', par.some((x) => x.country === 'US'));
  check('forme d’un résultat', ['name', 'country', 'lat', 'lon', 'population'].every((k) => k in par[0]), JSON.stringify(par[0]));
  check('limite', (await ev(() => searchPlaces('s', 3))).length === 3);
  check('requête vide', (await ev(() => searchPlaces('  '))).length === 0);

  check('alt : londres', (await ev(() => searchPlaces('londres')[0].name)) === 'London');
  check('alt : cologne', (await ev(() => searchPlaces('Cologne')[0].name)) === 'Köln');
  const first = (q) => ev((x) => { const r = searchPlaces(x)[0]; return r ? r.name + ' ' + r.country : ''; }, q);
  check('alt : copenhague', (await first('copenhague')) === 'Copenhagen DK', await first('copenhague'));
  check('alt : lisbonne', (await first('lisbonne')) === 'Lisbon PT', await first('lisbonne'));
  check('alt : vienne -> Vienna AT', (await first('vienne')) === 'Vienna AT', await first('vienne'));
  check('alt : venise', (await first('venise')) === 'Venice IT', await first('venise'));
  check('alt : munchen', (await first('munchen')) === 'Munich DE', await first('munchen'));
  check('petite commune', (await ev(() => searchPlaces('Barcelonnette').length)) >= 1);

  const d = await ev(() => distanceKm({ lat: 48.8566, lon: 2.3522 }, { lat: 48.5734, lon: 7.7521 }));
  check('distance Paris-Strasbourg', d > 390 && d < 410, d);

  const sorted = await ev(() => sortByDistance([
    { id: 'x' }, { id: 'lyon', lat: 45.764, lon: 4.8357 }, { id: 'colmar', lat: 48.0794, lon: 7.3585 },
  ], { lat: 48.5734, lon: 7.7521 }).map((q) => q.id + ':' + (q.km == null ? '-' : Math.round(q.km))));
  check('tri par distance', sorted[0].startsWith('colmar') && sorted[1].startsWith('lyon') && sorted[2] === 'x:-', sorted);

  const zero = await ev(() => sortByDistance([{ id: 'x' }, { id: 'zero', lat: 0, lon: 0 }], { lat: 1, lon: 1 }).map((q) => q.id + ':' + (q.km == null ? '-' : 'km')));
  check('0,0 est un vrai lieu', zero[0] === 'zero:km' && zero[1] === 'x:-', zero);

  const hc = await ev(() => [
    hasCoords({ lat: 90, lon: -180 }), hasCoords({ lat: -90, lon: 180 }),
    hasCoords({ lat: 1e300, lon: 1e300 }), hasCoords({ lat: 9999, lon: 5 }), hasCoords({ lat: 5, lon: 181 }), hasCoords({ lat: -90.1, lon: 0 }),
  ].join());
  check('hasCoords : bornes comprises, hors limites refusé', hc === 'true,true,false,false,false,false', hc);

  check('pays fr', (await ev(() => countryName('DE', 'fr'))) === 'Allemagne');
  check('pays en', (await ev(() => countryName('DE', 'en'))) === 'Germany');
  check('pays inconnu', (await ev(() => countryName('ZZZZ', 'fr'))) === 'ZZZZ');

  const size = fs.statSync(path.join(EXT, 'data', 'places.js')).size;
  console.log('places.js', size, 'octets');
  check('taille < 4 Mo', size < 4000000, size);
  console.log('erreurs', JSON.stringify(errs));
  check('aucune erreur de page', errs.length === 0);
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
