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

  // Index complet construit d'un bloc (ce que coûte une recherche lancée avant la préparation en arrière-plan).
  const cold = await ev(() => { const t = performance.now(); const idx = buildPlacesIndex(); return { ms: performance.now() - t, n: idx.length }; });
  console.log('construction de l’index d’un bloc', Math.round(cold.ms), 'ms,', cold.n, 'lieux');
  check('accents', (await ev(() => searchPlaces('saint etienne')[0].name)) === 'Saint-Étienne');
  // La page prépare l'index par morceaux, sur son temps libre, après l'écran de verrou.
  await p.evaluate(() => { placesIndex = null; warmPlacesIndex(); });
  const t0 = Date.now();
  await p.waitForFunction(() => placesIndex !== null, null, { timeout: 15000 });
  console.log('index préparé en arrière-plan en', Date.now() - t0, 'ms (temps écoulé, par morceaux)');
  const longest = await ev(() => new Promise((res) => { let max = 0; const o = new PerformanceObserver((l) => { for (const e of l.getEntries()) max = Math.max(max, e.duration); }); o.observe({ type: 'longtask' }); placesIndex = null; warmPlacesIndex(); const w = () => (placesIndex ? (o.disconnect(), res(max)) : setTimeout(w, 50)); w(); }));
  console.log('plus longue tâche pendant la préparation', Math.round(longest), 'ms');
  check('préparation par morceaux : aucune tâche de plus de 200 ms', longest < 200, longest);
  const warm = await ev(() => { const t = performance.now(); searchPlaces('paris'); searchPlaces('lon'); return (performance.now() - t) / 2; });
  console.log('recherche à chaud', warm.toFixed(1), 'ms');
  check('rapide à chaud', warm < 100, warm);

  // Le champ de l'interface demande 8 résultats : les noms exacts passent avant les noms qui commencent par la requête,
  // sinon les arrondissements de Paris (« Paris 15 Vaugirard »…) cachent les autres Paris.
  const par = await ev(() => searchPlaces('paris', 8));
  const parS = JSON.stringify(par.map((x) => x.name + ' ' + x.country));
  check('homonymes : Paris FR en tête', par[0].name === 'Paris' && par[0].country === 'FR', parS);
  check('homonymes : un Paris US parmi 8', par.some((x) => x.name === 'Paris' && x.country === 'US'), parS);
  check('homonymes : un Paris CA parmi 8', par.some((x) => x.name === 'Paris' && x.country === 'CA'), parS);
  const par20 = await ev(() => searchPlaces('paris', 20));
  check('homonymes : aucun quartier (PPLX) parmi les 20 premiers', !par20.some((x) => / Arrondissement$/.test(x.name)), JSON.stringify(par20.map((x) => x.name + ' ' + x.country)));
  // « pari » : le lieu nommé exactement « Pari » d'abord, puis Paris par le préfixe.
  const pre = await ev(() => searchPlaces('pari', 3).map((x) => x.name));
  check('préfixe : « pari » trouve encore Paris', pre.includes('Paris'), JSON.stringify(pre));
  const wideWarm = await ev(() => { const t = performance.now(); for (const q of ['s', 'paris', 'vienne', 'zzzz']) searchPlaces(q, 8); return (performance.now() - t) / 4; });
  console.log('recherche à chaud, parcours complet (noms exacts d’abord)', wideWarm.toFixed(1), 'ms');
  check('parcours complet rapide', wideWarm < 100, wideWarm);
  const p13 = await ev(() => searchPlaces('paris 13').map((x) => x.name));
  check('quartier : « paris 13 » trouve un arrondissement', p13.some((n) => /^Paris 13/.test(n)), JSON.stringify(p13));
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
  // GeoNames cities500 : Klooga (Estonie, 983 habitants) manquait avec cities1000.
  check('village de 500 à 1 000 habitants : Klooga EE', (await first('Klooga')) === 'Klooga EE', await first('Klooga'));
  const ee = await ev(() => PLACES.split('\n').filter((l) => l.split('|')[2] === 'EE').length);
  console.log('lieux EE : 114 avec cities1000, maintenant', ee);
  check('plus de lieux en Estonie qu’avec cities1000 (114)', ee > 114, ee);
  // asciiname GeoNames : « ł » ou « ø » ne se décomposent pas, la forme ASCII sert d'alternative.
  check('alt ASCII : lodz', (await first('lodz')) === 'Łódź PL', await first('lodz'));
  check('alt ASCII : tromso', (await first('tromso')) === 'Tromsø NO', await first('tromso'));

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
  // GeoNames cities500 : 7 068 829 octets mesurés le 16 décembre 2026 ; limite arrondie au quart de Mo supérieur.
  check('taille < 7,25 Mo', size < 7250000, size);
  console.log('erreurs', JSON.stringify(errs));
  check('aucune erreur de page', errs.length === 0);
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
