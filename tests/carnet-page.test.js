// Page du carnet de photographes : carte Leaflet, tuiles servies localement (le réseau de test
// bloque OSM), attribution visible, aucune requête vers un autre hôte ; fonds en couleurs, sans filtre (marqueurs non
// filtrés), zoom carré ; état vide avec ses deux actions ; erreur de création dite une fois ; la carte du
// formulaire cadre tous les lieux ; « Retirer » et les liens de contact ont une cible de 24 px.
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
  const look = await p.evaluate(() => ({ tiles: getComputedStyle(document.querySelector('.leaflet-tile-pane')).filter, markers: getComputedStyle(document.querySelector('.leaflet-marker-pane')).filter, zoom: getComputedStyle(document.querySelector('#map .leaflet-bar')).borderRadius, flag: !!document.querySelector('.leaflet-control-attribution svg') }));
  check('fonds en couleurs (aucun filtre), marqueurs non filtrés, zoom carré, drapeau Leaflet gardé', look.tiles === 'none' && look.markers === 'none' && look.zoom === '0px' && look.flag, JSON.stringify(look));

  // Boîte du verrou : les marches du coin dans la couleur du bord, en clair et en sombre.
  const edge = async () => p.evaluate(() => { const f = document.getElementById('lockForm'), i = document.createElement('i'); i.style.color = 'var(--pix-edge-c)'; f.append(i); const r = { edge: getComputedStyle(i).color, border: getComputedStyle(f).borderTopColor }; i.remove(); return r; });
  for (const scheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme: scheme });
    const e = await edge();
    check(`verrou (${scheme}) : escalier du coin de la couleur du bord`, e.edge === e.border, JSON.stringify(e));
  }
  await p.emulateMedia({ colorScheme: 'light' });
  // Création : une phrase trop courte, l'erreur dite une fois (pas d'indication grise qui la répète).
  await p.waitForSelector('#lockView:not([hidden])');
  await p.fill('#pass1', 'court'); await p.fill('#pass2', 'court'); await p.click('#lockGo');
  const once = await p.evaluate(() => ({ msg: document.getElementById('lockMsg').textContent, hint: document.getElementById('strength').textContent }));
  check('création : l’erreur une seule fois', /au moins 12 caractères/.test(once.msg) && once.hint === '', JSON.stringify(once));
  await p.fill('#pass1', 'phrase de test assez longue'); await p.fill('#pass2', 'phrase de test assez longue'); await p.click('#lockGo');
  await p.waitForSelector('body:not(.locked)');
  const empty = await p.evaluate(() => ({ text: document.getElementById('empty').textContent, btns: [...document.querySelectorAll('#empty button')].map((b) => b.textContent) }));
  check('carnet vide : « Aucune fiche. Ajoutez un photographe, ou importez vos contacts (.vcf). », deux actions', empty.text === 'Aucune fiche. Ajoutez un photographe, ou importez vos contacts (.vcf).' && empty.btns.join('|') === 'Ajoutez un photographe|importez vos contacts (.vcf)', JSON.stringify(empty));
  await p.click('#empty button'); await p.waitForSelector('#personForm:not([hidden])');
  check('« Ajoutez un photographe » ouvre une fiche neuve', await p.evaluate(() => editing && !editing.id));
  await p.click('#pfCancel');

  // Une fiche à trois lieux éloignés : la carte du formulaire les cadre tous.
  const pid = await p.evaluate(async () => { const s = await Carnet.save({ lastName: 'Loin', email: 'loin@example.org', phone: '+33 6 12 34 56 78', places: [{ city: 'Brest', country: 'FR', lat: 48.39, lon: -4.49 }, { city: 'Riga', country: 'LV', lat: 56.95, lon: 24.1 }, { city: 'Nice', country: 'FR', lat: 43.7, lon: 7.27 }] }); people = Carnet.list(); render(); return s.id; });
  await p.click(`#people li[data-id="${pid}"] .edit`); await p.waitForSelector('#personForm:not([hidden])');
  const fit = await p.evaluate(() => { const b = map.getBounds(); return [[48.39, -4.49], [56.95, 24.1], [43.7, 7.27]].every(([a, o]) => b.contains([a, o])); });
  check('formulaire : la carte cadre tous les lieux de la fiche', fit);
  await p.click('#pfCancel');
  // Cibles : 24 px au moins, à l'œil inchangé.
  await p.evaluate(() => setOrigin({ lat: 48.85, lon: 2.35, label: 'Paris (France)' }));
  await p.click('#people li[data-id] [role="tab"][id$="-t-contacts"]');
  await p.waitForTimeout(300); // fin de l'animation de hauteur de la fiche
  const hit = await p.evaluate(() => ['#originClear', '#people .contact a.mail', '#people .contact a.tel'].map((sel) => {
    const el = document.querySelector(sel), r = el.getBoundingClientRect(), cx = r.left + r.width / 2;
    const top = document.elementFromPoint(cx, r.top + r.height / 2 - 12 + 0.5), bot = document.elementFromPoint(cx, r.top + r.height / 2 + 12 - 0.5);
    return { sel, h: Math.round(r.height), ok: el.contains(top) && el.contains(bot), top: top && top.className, bot: bot && bot.className };
  }));
  check('« Retirer », e-mail et téléphone : cible de 24 px', hit.every((x) => x.ok), JSON.stringify(hit));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
