// Aller-retour réel par les Options : export de la configuration avec le carnet, configuration d'usine,
// puis import du même fichier par « Importer… » : le carnet revient et s'ouvre avec sa phrase.
const { chromium } = require('playwright');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const T = { timeout: 15000 };

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 900, height: 900 }, acceptDownloads: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const POP = `chrome-extension://${id}/popup.html`, CAR = `chrome-extension://${id}/carnet.html`;
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const watch = (pg) => pg.on('pageerror', (e) => errs.push(e.message));
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));

  const c = await ctx.newPage(); watch(c);
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.evaluate(async (pass) => { await Carnet.create(pass); await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] }); Carnet.lock(); }, PASS);
  const env = (await all()).carnet;

  const p = await ctx.newPage(); watch(p);
  const openSettings = async () => { await p.goto(POP); await p.waitForSelector('#list li', T); await p.click('#settings'); await p.waitForTimeout(300); };
  await openSettings();
  await p.click('#exportBtn'); await p.waitForTimeout(300);
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exportOk')]);
  const path = await dl.path();
  const file = JSON.parse(fs.readFileSync(path, 'utf8'));
  check('export par les Options : le carnet est dans le fichier', file.carnet && file.carnet.envelope.data === env.data);

  // Configuration d'usine par les Options (le mot demandé, puisqu'un carnet existe).
  await openSettings();
  await p.click('#factoryBtn'); await p.waitForTimeout(200);
  const word = p.locator('#factoryWord');
  if (await word.count()) await word.fill('EFFACER');
  await Promise.all([p.waitForEvent('load', T), p.click('#factoryOk')]);
  await p.waitForTimeout(500);
  check('configuration d’usine : plus de carnet', !('carnet' in await all()));

  // Import du même fichier, depuis un profil remis à zéro.
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  await openSettings();
  await p.setInputFiles('#importFile', path);
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  const box = await p.evaluate(() => ({ note: !document.getElementById('importCarnetNew').hidden, ok: !document.getElementById('importOk').disabled }));
  check('import : la restauration du carnet est annoncée', box.note && box.ok, JSON.stringify(box));
  await p.click('#importOk'); await p.waitForTimeout(1000);
  const st = await all();
  check('import par les Options : le carnet est restauré', st.carnet && st.carnet.data === env.data && st.carnetEnabled === true, JSON.stringify(Object.keys(st)));
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  check('carnet restauré : il s’ouvre avec sa phrase, la fiche est là', await c.evaluate(() => Carnet.list().map((x) => x.lastName).join()) === 'Zylberstein');

  // (a) Fichier de configuration où seul le carnet était coché : importé par la même voie.
  await c.evaluate(() => Carnet.lock());
  await openSettings();
  await p.click('#exportBtn'); await p.waitForTimeout(300);
  for (const v of ['settings', 'agencies', 'folders', 'selections']) { const b = p.locator(`#exportBox input[value="${v}"]`); if (await b.count()) await b.uncheck(); }
  const [dlA] = await Promise.all([p.waitForEvent('download', T), p.click('#exportOk')]);
  const pathA = await dlA.path();
  const fileA = JSON.parse(fs.readFileSync(pathA, 'utf8'));
  check('(a) export du carnet seul : contains = carnet', JSON.stringify(fileA.contains) === '["carnet"]' && fileA.carnet && !fileA.agencies.length, JSON.stringify(fileA.contains));
  const importPath = async (pth) => {
    await openSettings();
    await p.setInputFiles('#importFile', pth);
    await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  };
  // Même carnet ici : la boîte le dit au lieu de « Cochez au moins un élément ».
  await importPath(pathA);
  check('(a) même carnet ici : « déjà celui de cet ordinateur »', /déjà celui de cet ordinateur/.test(await p.textContent('#importConfirmText')) && await p.isDisabled('#importOk'), await p.textContent('#importConfirmText'));
  check('(a) carnet seul : ni mode ni parties à choisir', await p.evaluate(() => document.querySelector('#importConfirm .import-mode').hidden && document.getElementById('importParts').hidden && document.querySelector('#importConfirm .import-parts > legend').hidden));
  await p.click('#importCancel');
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  await importPath(pathA);
  await p.click('#importOk'); await p.waitForTimeout(800);
  check('(a) sans carnet ici : restauré', (await all()).carnet && (await all()).carnet.data === env.data);

  // (b) Fichier exporté depuis la page du carnet (kind tabulapix-carnet), avec sa propre phrase.
  const FILEPASS = 'phrase du fichier bien longue';
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  const shareFile = await c.evaluate((fp) => Carnet.exportSealed(fp), FILEPASS);
  await c.evaluate(() => Carnet.lock());
  const shareBuf = Buffer.from(JSON.stringify(shareFile));
  // Un carnet existe ici : la case « Remplacer », non cochée ; sans elle, rien n'est écrit.
  await openSettings();
  await p.setInputFiles('#importFile', { name: 'tabulapix-carnet.json', mimeType: 'application/json', buffer: shareBuf });
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  check('(b) autre carnet ici : « Carnet de photographes et ses réglages » proposée, non cochée', await p.isVisible('#importCarnetPart') && !(await p.isChecked('#importCarnetPart')) && await p.isHidden('#importCarnetReplaceRow') && await p.isDisabled('#importOk'));
  await p.check('#importCarnetPart'); await p.waitForTimeout(150);
  const bx = await p.evaluate(() => ({ row: !document.getElementById('importCarnetReplaceRow').hidden, checked: document.getElementById('importCarnetReplace').checked, text: document.getElementById('importConfirmText').textContent, dis: document.getElementById('importOk').disabled }));
  check('(b) carnet ici : « Remplacer le carnet de cet ordinateur » non cochée, et la boîte dit de la cocher', bx.row && !bx.checked && bx.dis && /cochez « Remplacer le carnet/.test(bx.text), JSON.stringify(bx));
  await p.check('#importCarnetReplace'); await p.waitForTimeout(150);
  const rep = await p.evaluate(() => ({ title: document.getElementById('importTitleText').textContent, text: document.getElementById('importConfirmText').textContent, ok: document.getElementById('importOk').textContent, cls: document.getElementById('importOk').className, role: document.getElementById('importConfirm').getAttribute('role') }));
  check('(b) carnet seul, « Remplacer » cochée : titre, texte et bouton rouge « Remplacer le carnet »', rep.title === 'Remplacer le carnet de photographes ?' && /sera remplacé par celui du fichier/.test(rep.text) && rep.ok === 'Remplacer le carnet' && rep.cls === 'danger' && rep.role === 'alertdialog', JSON.stringify(rep));
  await p.click('#importOk'); await p.waitForTimeout(800);
  check('(b) case cochée : carnet remplacé par celui du fichier', (await all()).carnet.data === shareFile.data && !('kind' in (await all()).carnet));
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', FILEPASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  check('(b) il s’ouvre avec la phrase du fichier', await c.evaluate(() => Carnet.list().map((x) => x.lastName).join()) === 'Zylberstein');
  await c.evaluate(() => Carnet.lock());
  // Sans carnet ici : restauré et activé, le serveur de cartes d'ici gardé.
  await sw.evaluate(() => chrome.storage.local.remove(['carnet', 'carnetEnabled']).then(() => chrome.storage.local.set({ carnetTiles: 'https://tiles.example.org/{z}/{x}/{y}.png' })));
  await openSettings();
  await p.setInputFiles('#importFile', { name: 'tabulapix-carnet.json', mimeType: 'application/json', buffer: shareBuf });
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  const rest = await p.evaluate(() => ({ title: document.getElementById('importTitleText').textContent, text: document.getElementById('importConfirmText').textContent, ok: document.getElementById('importOk').textContent, cls: document.getElementById('importOk').className, role: document.getElementById('importConfirm').getAttribute('role') }));
  check('(b) carnet seul, sans carnet ici : « Restaurer le carnet », bouton principal', rest.title === 'Restaurer le carnet de photographes ?' && /ne contient que le carnet/.test(rest.text) && rest.ok === 'Restaurer le carnet' && rest.cls === 'primary', JSON.stringify(rest));
  check('(b) sans carnet ici : restauration annoncée', await p.evaluate(() => !document.getElementById('importCarnetNew').hidden && !document.getElementById('importOk').disabled));
  await p.click('#importOk'); await p.waitForTimeout(800);
  const stB = await all();
  check('(b) sans carnet ici : restauré, activé, serveur de cartes gardé', stB.carnet && stB.carnet.data === shareFile.data && stB.carnetEnabled === true && stB.carnetTiles === 'https://tiles.example.org/{z}/{x}/{y}.png', JSON.stringify({ on: stB.carnetEnabled, t: stB.carnetTiles }));
  // Fichier de carnet abîmé : refusé avec un message.
  const broken = { ...shareFile, cipher: { ...shareFile.cipher, iv: 'AAAA' } };
  await openSettings();
  await p.setInputFiles('#importFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) });
  await p.waitForTimeout(400);
  check('(b) fichier de carnet abîmé : refusé, dit', /fichier de carnet est abîmé/.test(await p.textContent('#backupMsg')), await p.textContent('#backupMsg'));

  // Ancien fichier de configuration (enveloppe v1, PBKDF2) : toujours importé, et ouvert avec sa phrase.
  const v1env = await c.evaluate(() => sealCarnet({ people: [{ id: 'p-old', lastName: 'Ancien', firstName: '', created: 1, modified: 1 }] }, 'ancienne phrase longue', 1000));
  const v1file = { ...fileA, carnet: { envelope: v1env, enabled: true } };
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  await openSettings();
  await p.setInputFiles('#importFile', { name: 'v1.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v1file)) });
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  await p.click('#importOk'); await p.waitForTimeout(800);
  check('ancien fichier v1 : restauré tel quel', (await all()).carnet && (await all()).carnet.v === 1 && (await all()).carnet.data === v1env.data);
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', 'ancienne phrase longue'); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await c.waitForTimeout(1500);
  check('ancien fichier v1 : ouvert, puis re-scellé en v2', await c.evaluate(() => Carnet.list()[0].lastName) === 'Ancien' && (await all()).carnet.v === 2);

  // Fichier complet avec un autre carnet, « Remplacer le carnet » cochée en mode Ajouter : bouton rouge, et dit.
  await importPath(path);
  await p.check('#importCarnetPart'); await p.check('#importCarnetReplace'); await p.waitForTimeout(150);
  const full = await p.evaluate(() => ({ title: document.getElementById('importTitleText').textContent, text: document.getElementById('importConfirmText').textContent, ok: document.getElementById('importOk').textContent, cls: document.getElementById('importOk').className, role: document.getElementById('importConfirm').getAttribute('role') }));
  check('fichier complet, carnet remplacé (mode Ajouter) : bouton rouge et la ligne qui le dit', full.cls === 'danger' && /sera aussi remplacé par celui du fichier/.test(full.text), JSON.stringify(full));
  // Mode « Remplacer » choisi pour un fichier : le fichier suivant repart en « Ajouter ».
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(100);
  await p.click('#importCancel');
  await p.setInputFiles('#importFile', path);
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  check('nouveau fichier : le mode repart en « Ajouter »', await p.evaluate(() => document.querySelector('input[name="importMode"]:checked').value === 'add'));
  await p.click('#importCancel');

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
