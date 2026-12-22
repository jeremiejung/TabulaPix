// Distances à vol d'oiseau : un oiseau devant chaque distance chiffrée ; survol ou focus d'une fiche (ou de son
// marqueur) → un seul trait en tirets du départ à son lieu le plus proche ; aucun sans départ.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const T = { timeout: 15000 };
const SHOT = process.env.CARNET_SHOT;

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOT ? 2 : 1, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetUnit: 'km' })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey'));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  const ids = await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    const a = await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }, { city: 'Grenoble', country: 'FR', lat: 45.19, lon: 5.72 }] });
    const c = await Carnet.save({ lastName: 'Keita', places: [{ city: '', country: 'ML', lat: 12.65, lon: -8, whole: true }] });
    const n = await Carnet.save({ lastName: 'Sanspoint', places: [] });
    people = Carnet.list(); openBook(); render();
    return { a: a.id, c: c.id, n: n.id };
  });
  await p.waitForSelector('body:not(.locked)', T);
  const card = (pid) => `#people li[data-id="${pid}"]`;
  // Les traits présents sur la carte : leurs deux extrémités.
  const lines = () => p.evaluate(() => { const out = []; map.eachLayer((l) => { if (l instanceof L.Polyline) out.push(l.getLatLngs().map((q) => [q.lat, q.lng])); }); return out; });
  const away = () => p.mouse.move(1270, 790);
  const is = (l, to) => JSON.stringify(l) === JSON.stringify([[[45.19, 5.0], to]]);

  check('sans départ : pas d’oiseau', (await p.$$('#people .bird')).length === 0);
  await p.hover(`${card(ids.a)} .card-main`);
  check('sans départ : aucun trait au survol', (await lines()).length === 0);
  await away();

  await p.evaluate(() => setOrigin({ lat: 45.19, lon: 5.0, label: 'Repère' }));
  const r = await p.evaluate((x) => {
    const li = document.querySelector(`#people li[data-id="${x}"]`), d = document.getElementById(li.querySelector('.who').getAttribute('aria-describedby'));
    return { title: li.querySelector('.bird').title, svg: !!li.querySelector('.bird svg[aria-hidden="true"]'), text: d.textContent, first: d.firstElementChild.className };
  }, ids.a);
  check('avec un départ : oiseau devant la distance, infobulle', r.first === 'bird' && r.svg && r.title === 'Distance à vol d\'oiseau (en ligne droite)', JSON.stringify(r));
  check('texte accessible de la distance : « à vol d’oiseau »', /km à vol d'oiseau$/.test(r.text), r.text);
  check('pays entier : oiseau aussi ; sans point : pas d’oiseau', (await p.$$(`${card(ids.c)} .bird`)).length === 1 && (await p.$$(`${card(ids.n)} .bird`)).length === 0);

  await p.hover(`${card(ids.a)} .card-main`);
  let l = await lines();
  check('survol d’une fiche : un seul trait, du départ au lieu le plus proche', is(l, [45.19, 5.72]), JSON.stringify(l));
  const look = await p.evaluate(() => { const el = document.querySelector('#map path.crow-line'), s = getComputedStyle(el); const d = document.createElement('i'); d.style.color = 'var(--pix)'; document.body.append(d); const red = getComputedStyle(d).color; d.remove(); return { red, stroke: s.stroke, dash: el.getAttribute('stroke-dasharray'), w: el.getAttribute('stroke-width'), inert: !el.classList.contains('leaflet-interactive') }; });
  check('trait : tirets, rouge des pixels, 2 px, inerte', look.stroke === look.red && look.dash === '6 6' && look.w === '2' && look.inert, JSON.stringify(look));
  if (SHOT) { // capture : cadrage sur le trait, sans les fausses tuiles
    await p.evaluate(() => { map.setView([45.19, 5.36], 10, { animate: false }); document.querySelector('#map .leaflet-tile-pane').hidden = true; });
    await p.screenshot({ path: SHOT });
    await p.evaluate(() => { document.querySelector('#map .leaflet-tile-pane').hidden = false; });
  }
  await p.hover(`${card(ids.c)} .card-main`);
  l = await lines();
  check('autre fiche (pays entier) : un seul trait, vers la capitale', is(l, [12.65, -8]), JSON.stringify(l));
  await away();
  check('fin du survol : plus de trait', (await lines()).length === 0);
  await p.focus(`${card(ids.a)} .who`);
  check('focus dans une fiche : le trait', (await lines()).length === 1);
  await p.focus('#where');
  check('focus sorti : plus de trait', (await lines()).length === 0);
  await p.evaluate(() => map.setView([45.3, 5.3], 8, { animate: false }));
  await p.hover(`#map .pin[data-id="${ids.a}"] >> nth=0`);
  l = await lines();
  check('survol d’un marqueur : le trait vers le lieu le plus proche', is(l, [45.19, 5.72]), JSON.stringify(l));
  await away();
  for (const [nom, act] of [['départ effacé', () => setOrigin(null)], ['fiche ouverte', () => openForm(null)], ['verrou', () => { Carnet.lock(); onLocked(); }]]) {
    await p.evaluate(() => { if (editing) closeForm(false); setOrigin({ lat: 45.19, lon: 5.0, label: 'Repère' }); });
    await p.evaluate((x) => highlight(x, true), ids.a);
    const before = (await lines()).length;
    await p.evaluate(act);
    check(`${nom} : plus de trait`, before === 1 && (await lines()).length === 0, before);
  }
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})();
