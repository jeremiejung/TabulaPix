// Page du carnet de photographes : carte Leaflet, tuiles servies localement (le réseau de test
// bloque OSM), attribution visible, aucune requête vers un autre hôte.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const hosts = new Set();
  ctx.on('request', (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol)) hosts.add(u.host); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#map .leaflet-tile-loaded', { timeout: 10000 }).catch(() => {});
  check('une tuile est chargée', !!(await p.$('#map .leaflet-tile-loaded')));
  const attr = await p.evaluate(() => document.querySelector('#map .leaflet-control-attribution')?.textContent || '');
  check('attribution OpenStreetMap', /OpenStreetMap/.test(attr) && /contributeurs/.test(attr), attr);
  const view = await p.evaluate(() => ({ z: map.getZoom(), c: map.getCenter() }));
  check('centrée sur l’Europe, zoom 4', view.z === 4 && view.c.lat > 40 && view.c.lat < 60 && view.c.lng > 0 && view.c.lng < 25, JSON.stringify(view));
  check('seul tile.openstreetmap.org est contacté', [...hosts].every((h) => h === 'tile.openstreetmap.org') && hosts.size > 0, [...hosts].join());
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
