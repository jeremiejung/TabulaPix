// Largeur de la liste du carnet : poignée entre la liste et la carte (séparateur vertical au clavier, glisser à la
// souris, double-clic : largeur d'origine), bornes 300 px et 60 % de la fenêtre, retenue (carnetListWidth), la carte
// suit (invalidateSize), cachée sous 860 px ; liste plus large : libellés des onglets.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const T = { timeout: 15000 };
const SHOTS = process.env.CARNET_SHOTS;

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetLockMinutes: 240 })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', email: 'ana@example.org', phone: '+33 6 12 34 56 78', notes: 'Portraits', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] });
    await Carnet.save({ lastName: 'Keita', places: [{ city: 'Nantes', country: 'FR', lat: 47.22, lon: -1.55 }] });
    people = Carnet.list(); openBook(); setOrigin({ lat: 45.19, lon: 5.72, label: 'Grenoble' });
  });
  await p.waitForSelector('body:not(.locked)', T);
  const width = () => p.evaluate(() => Math.round(document.getElementById('listCol').getBoundingClientRect().width));
  const aria = () => p.evaluate(() => { const h = document.getElementById('colResize'); return { role: h.getAttribute('role'), o: h.getAttribute('aria-orientation'), now: +h.getAttribute('aria-valuenow'), min: +h.getAttribute('aria-valuemin'), max: +h.getAttribute('aria-valuemax'), label: h.getAttribute('aria-label'), tab: h.tabIndex }; });
  const labels = () => p.evaluate(() => getComputedStyle(document.querySelector('#people .tab-label')).position !== 'absolute');
  const w0 = await width();
  const a0 = await aria();
  check('poignée : séparateur vertical nommé, focalisable, valeurs', a0.role === 'separator' && a0.o === 'vertical' && a0.tab === 0 && a0.label === 'Largeur de la liste' && a0.now === w0 && a0.min === 300 && a0.max === 768, JSON.stringify(a0) + ' ' + w0);
  check('largeur d’origine : liste étroite, onglets en icônes', !(await labels()), w0);
  await p.evaluate(() => { window.sizes = 0; const o = map.invalidateSize.bind(map); map.invalidateSize = (...x) => { window.sizes++; return o(...x); }; });
  await p.focus('#colResize');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  const w1 = await width();
  check('Flèche droite : +20 px, aria-valuenow suit, la carte est recalculée', w1 === w0 + 20 && (await aria()).now === w1 && await p.evaluate(() => window.sizes > 0), `${w0} → ${w1}`);
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
  check('Flèche gauche (×2) : −40 px', (await width()) === w0 - 20, await width());
  await p.keyboard.press('Home');
  check('Début : 300 px', (await width()) === 300, await width());
  await p.keyboard.press('End');
  check('Fin : 60 % de la fenêtre (768 px)', (await width()) === 768, await width());
  // Souris : glisser la poignée vers la gauche.
  const box = await p.locator('#colResize').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + 200);
  await p.mouse.down(); await p.mouse.move(box.x + box.width / 2 - 248, box.y + 200, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(300);
  const w2 = await width();
  check('souris : la poignée se glisse (≈ 520 px)', Math.abs(w2 - 520) <= 2, w2);
  check('liste élargie : libellés des onglets en texte', await labels());
  const mapW = await p.evaluate(() => [map.getSize().x, document.getElementById('map').clientWidth]);
  check('la carte occupe le reste (taille Leaflet à jour)', Math.abs(mapW[0] - mapW[1]) <= 1, JSON.stringify(mapW));
  if (SHOTS) {
    await p.hover('#people li.card >> nth=0');
    await p.evaluate(() => document.querySelector('#map .leaflet-tile-pane').hidden = true);
    await p.screenshot({ path: SHOTS + '/v11-wide-column.png' });
    await p.evaluate(() => document.querySelector('#map .leaflet-tile-pane').hidden = false);
  }
  await p.waitForTimeout(300);
  check('largeur retenue dans chrome.storage.local (carnetListWidth)', (await sw.evaluate(() => chrome.storage.local.get('carnetListWidth'))).carnetListWidth === w2);
  // Rechargement : même largeur (clé de session : le carnet se rouvre).
  await p.reload(); await p.waitForSelector('body:not(.locked)', T); await p.waitForTimeout(300);
  check('après rechargement : même largeur', (await width()) === w2, await width());
  await p.focus('#colResize'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(200);
  await p.reload(); await p.waitForSelector('body:not(.locked)', T); await p.waitForTimeout(300);
  check('flèche puis rechargement : la nouvelle largeur reste', (await width()) === w2 - 20, await width());
  await p.dblclick('#colResize'); await p.waitForTimeout(300);
  check('double-clic : largeur d’origine, réglage effacé', (await width()) === w0 && !('carnetListWidth' in await sw.evaluate(() => chrome.storage.local.get('carnetListWidth'))), await width());
  // Fenêtre plus étroite : 60 % au plus ; sous 860 px, la poignée disparaît (liste et carte empilées).
  await p.focus('#colResize'); await p.keyboard.press('End');
  await p.setViewportSize({ width: 1000, height: 800 }); await p.waitForTimeout(300);
  check('fenêtre rétrécie : la liste reste sous 60 %', (await width()) === 600, await width());
  await p.setViewportSize({ width: 800, height: 800 }); await p.waitForTimeout(300);
  check('sous 860 px : poignée cachée, liste pleine largeur', await p.isHidden('#colResize') && (await width()) > 700, await width());
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})();
