// Sauvegarde générale (Options → Sauvegarde et partage) avec le carnet ET ses réglages, de bout en bout, comme un
// utilisateur : carnet créé par la page, verrouillage 4 h et miles réglés dans les Options, « Exporter » (carnet coché),
// puis (A) configuration d'usine et « Importer… » : carnet restauré, ouvert avec sa phrase, 4 h et miles revenus ;
// (B) sans remise à zéro, réglages changés : le même fichier, dont le carnet est celui d'ici, reprend ses réglages
// (régression : ils étaient ignorés en silence, le carnet du fichier étant identique). Popup (fenêtre étroite, sans la
// classe panel ; l'import passe par l'onglet popup.html#import) puis colonne latérale (html.panel).
const { chromium } = require('playwright');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const T = { timeout: 15000 };

async function run(mode) {
  const panel = mode === 'panel';
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: panel ? 360 : 420, height: 800 }, acceptDownloads: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const POP = `chrome-extension://${id}/popup.html`, CAR = `chrome-extension://${id}/carnet.html`;
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const errs = [];
  ctx.on('page', (pg) => pg.on('pageerror', (e) => errs.push(e.message)));
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));
  const p = await ctx.newPage();
  const openSettings = async (url = POP) => {
    await p.goto(url); await p.waitForSelector('#list li', { ...T, state: 'attached' }); await p.waitForTimeout(300);
    if (!panel) await p.evaluate(() => document.documentElement.classList.remove('panel'));
    if (!(await p.isVisible('#settingsView'))) await p.click('#settings');
    await p.waitForTimeout(300);
  };
  const L = `[${mode}]`;
  await openSettings();
  await p.check('#carnetOn'); await p.waitForTimeout(300);
  // Carnet créé par la page, avec deux fiches.
  const c = await ctx.newPage();
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  await c.evaluate(async () => {
    await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] });
    await Carnet.save({ firstName: 'Bo', lastName: 'Arnaud', places: [{ city: 'Nantes', country: 'FR', lat: 47.22, lon: -1.55 }] });
  });
  await openSettings();
  await p.selectOption('#carnetLock', '240'); await p.selectOption('#carnetUnit', 'mi'); await p.waitForTimeout(300);
  await p.click('#exportBtn'); await p.waitForTimeout(400);
  check(`${L} Exporter : la ligne du carnet est proposée et cochée`, await p.isChecked('#exportCarnetRow input') && await p.isVisible('#exportCarnetRow'));
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exportOk')]);
  const file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const env = (await all()).carnet;
  const fc = file.carnet || {};
  check(`${L} fichier : carnet chiffré, carnetEnabled, carnetTiles (défaut), carnetLockMinutes 240, carnetUnit mi`,
    fc.envelope && fc.envelope.data === env.data && fc.enabled === true && !('tiles' in fc) && fc.lockMinutes === 240 && fc.unit === 'mi' && file.contains.includes('carnet') && file.formatVersion === 9, JSON.stringify({ ...fc, envelope: !!fc.envelope }));
  const buf = Buffer.from(JSON.stringify(file));
  const pick = async (url) => {
    await openSettings(url);
    await p.setInputFiles('#importFile', { name: 'tabulapix-config.json', mimeType: 'application/json', buffer: buf });
    await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(250);
  };

  // (B) Sans remise à zéro : réglages changés ici, le carnet d'ici est celui du fichier.
  await p.selectOption('#carnetLock', '15'); await p.selectOption('#carnetUnit', 'km'); await p.waitForTimeout(300);
  await pick(panel ? POP : POP + '#import');
  const addView = await p.evaluate(() => ({ same: document.getElementById('importCarnetSame').textContent, set: document.getElementById('importCarnetSettings').hidden }));
  check(`${L} même carnet, Ajouter : réglages d'ici gardés, et dit comment les reprendre`, /Remplacer/.test(addView.same) && addView.set, JSON.stringify(addView));
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  const bx = await p.evaluate(() => ({ same: document.getElementById('importCarnetSame').textContent, row: !document.getElementById('importCarnet').hidden, on: document.getElementById('importCarnetPart').checked, help: document.getElementById('importCarnetSettings').textContent, ok: !document.getElementById('importOk').disabled }));
  check(`${L} même carnet ici, réglages différents : dit, et « Carnet de photographes » cochée`, /déjà celui de cet ordinateur/.test(bx.same) && bx.row && bx.on && /4 h/.test(bx.help) && /Miles/.test(bx.help) && bx.ok, JSON.stringify(bx));
  // Ajouter : un carnet existe ici, ni lui ni ses réglages ne bougent.
  await p.click('#importCancel');
  // (le fichier apporte ici une agence, pour qu'il reste quelque chose à importer)
  const more = JSON.parse(JSON.stringify(file));
  more.agencies.push({ id: 'custom-maison', builtin: false, name: 'Maison', url: 'https://maison.example/s?q={q}', checked: true });
  await p.setInputFiles('#importFile', { name: 'plus.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(more)) });
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(250);
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  await p.uncheck('#importCarnetPart'); await p.click('#importOk'); await p.waitForTimeout(1200);
  let st = await all();
  check(`${L} case décochée : carnet et réglages inchangés (15 min, km)`, st.carnetLockMinutes === 15 && st.carnetUnit === 'km' && st.carnet.data === env.data, JSON.stringify([st.carnetLockMinutes, st.carnetUnit]));
  await pick(POP);
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  await p.click('#importOk'); await p.waitForTimeout(1200);
  st = await all();
  check(`${L} Remplacer, même carnet : réglages repris (4 h, miles), carnet inchangé`, st.carnetLockMinutes === 240 && st.carnetUnit === 'mi' && st.carnet.data === env.data, JSON.stringify([st.carnetLockMinutes, st.carnetUnit]));
  check(`${L} bilan : réglages du carnet repris`, /Réglages du carnet de photographes repris/.test(await p.textContent('#backupMsg')), await p.textContent('#backupMsg'));
  // Même fichier encore : réglages identiques, le carnet est nommé.
  await pick(POP);
  check(`${L} même carnet, mêmes réglages : dit qu'il est gardé`, await p.evaluate(() => !document.getElementById('importCarnet').hidden && /gardé tel quel/.test(document.getElementById('importCarnetSame').textContent) && document.getElementById('importCarnetSettings').hidden));
  await p.click('#importCancel');

  // (A) Configuration d'usine par les Options, puis « Importer… ».
  await openSettings();
  await p.click('#factoryBtn'); await p.waitForTimeout(200);
  await p.fill('#factoryWord', 'EFFACER');
  await Promise.all([p.waitForEvent('load', T), p.click('#factoryOk')]);
  await p.waitForTimeout(500);
  st = await all();
  check(`${L} configuration d'usine : plus de carnet ni de réglages`, !('carnet' in st) && !('carnetLockMinutes' in st) && !('carnetUnit' in st), Object.keys(st).join());
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  await pick(panel ? POP : POP + '#import');
  const box = await p.evaluate(() => ({ note: !document.getElementById('importCarnetNew').hidden, set: document.getElementById('importCarnetSettings').textContent, ok: !document.getElementById('importOk').disabled }));
  check(`${L} import : restauration annoncée avec ses réglages`, box.note && box.ok && /4 h/.test(box.set) && /Miles/.test(box.set), JSON.stringify(box));
  await p.click('#importOk'); await p.waitForTimeout(1200);
  st = await all();
  check(`${L} import : carnet, activation, 4 h et miles restaurés`, st.carnet && st.carnet.data === env.data && st.carnetEnabled === true && st.carnetLockMinutes === 240 && st.carnetUnit === 'mi', JSON.stringify([!!st.carnet, st.carnetEnabled, st.carnetLockMinutes, st.carnetUnit]));
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  const r = await c.evaluate(() => ({ names: Carnet.list().map((x) => x.lastName).sort().join(), ms: Carnet.LOCK_MS, lock: document.querySelector('input[name="lockDelay"]:checked')?.value, unit: document.querySelector('input[name="distUnit"]:checked')?.value }));
  check(`${L} carnet restauré : s'ouvre avec sa phrase, fiches, 4 h et miles`, r.names === 'Arnaud,Zylberstein' && r.ms === 4 * 3600 * 1000 && r.lock === '240' && r.unit === 'mi', JSON.stringify(r));
  check(`${L} aucune erreur de page`, errs.length === 0, errs.join(' | '));
  await ctx.close();
}

(async () => { await run('popup'); await run('panel'); })();
