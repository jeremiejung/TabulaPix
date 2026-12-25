// Aller-retour réel par les Options : export de la configuration avec le carnet, configuration d'usine,
// puis import du même fichier par « Importer… » : le carnet revient et s'ouvre avec sa phrase.
const { check, PNG, launch } = require('./helpers');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 900, height: 900 }, acceptDownloads: true });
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
  await p.click('#exportOk'); await p.waitForSelector('#exportDialog[open]', T);
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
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
  await p.click('#exportOk'); await p.waitForSelector('#exportDialog[open]', T);
  const [dlA] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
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
  check('(a) carnet seul, carnet ici : le mode se choisit, pas les parties', await p.evaluate(() => !document.querySelector('#importConfirm .import-mode').hidden && document.getElementById('importParts').hidden && document.querySelector('#importConfirm .import-parts > legend').hidden));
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
  // Un carnet existe ici : la case, non cochée ; sans elle, rien n'est écrit.
  await openSettings();
  await p.setInputFiles('#importFile', { name: 'tabulapix-carnet.json', mimeType: 'application/json', buffer: shareBuf });
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  check('(b) autre carnet ici : « Carnet de photographes » proposée, non cochée', await p.isVisible('#importCarnetPart') && !(await p.isChecked('#importCarnetPart')) && await p.isDisabled('#importOk') && /cochez « Carnet de photographes »/.test(await p.textContent('#importConfirmText')));
  await p.check('#importCarnetPart'); await p.waitForTimeout(150);
  const bx = await p.evaluate(() => ({ title: document.getElementById('importTitleText').textContent, ok: document.getElementById('importOk').textContent, cls: document.getElementById('importOk').className }));
  check('(b) carnet seul, Ajouter : « Ajouter au carnet », bouton principal', bx.ok === 'Ajouter au carnet' && bx.cls === 'primary', JSON.stringify(bx));
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  const rep = await p.evaluate(() => ({ title: document.getElementById('importTitleText').textContent, text: document.getElementById('importConfirmText').textContent, ok: document.getElementById('importOk').textContent, cls: document.getElementById('importOk').className, role: document.getElementById('importConfirm').getAttribute('role') }));
  check('(b) carnet seul, Remplacer : titre, texte et bouton rouge « Remplacer le carnet »', rep.title === 'Remplacer le carnet de photographes ?' && /sera remplacé par celui du fichier/.test(rep.text) && rep.ok === 'Remplacer le carnet' && rep.cls === 'danger' && rep.role === 'alertdialog', JSON.stringify(rep));
  await p.click('#importOk'); await p.click('#importCarnetGo'); await p.waitForTimeout(800);
  check('(b) Remplacer : carnet remplacé par celui du fichier', (await all()).carnet.data === shareFile.data && !('kind' in (await all()).carnet));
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

  // Mode « Remplacer » choisi pour un fichier : le fichier suivant repart en « Ajouter ».
  await importPath(path);
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(100);
  await p.click('#importCancel');
  await p.setInputFiles('#importFile', path);
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  check('nouveau fichier : le mode repart en « Ajouter »', await p.evaluate(() => document.querySelector('input[name="importMode"]:checked').value === 'add'));
  await p.click('#importCancel');

  // Options, « Choisir une autre phrase » : le carnet re-scellé avec la nouvelle phrase, rien d'autre ne change.
  const NEWP = 'nouvelle phrase du fichier';
  const exportOther = async (current) => {
    await openSettings();
    await p.click('#exportBtn'); await p.waitForTimeout(300);
    await p.click('#exportOk'); await p.waitForSelector('#exportDialog[open]', T);
    await p.check('#exMode-other');
    const cur = await p.isVisible('#exCurrent');
    if (current !== undefined) await p.fill('#exCurrent', current);
    await p.fill('#exPass', NEWP); await p.fill('#exPass2', NEWP);
    return cur;
  };
  const opens = (envl) => c.evaluate(async ([e, a, b]) => { const r = {}; try { r.next = (await openCarnet(e, a)).people.map((x) => x.lastName).join(); } catch (x) { r.next = x.message; } try { await openCarnet(e, b); r.old = 'ok'; } catch (x) { r.old = x.message; } return r; }, [envl, NEWP, 'ancienne phrase longue']);
  // Carnet ouvert (clé de session) : pas de phrase actuelle à taper.
  const storedBefore = JSON.stringify((await all()).carnet);
  const curShown = await exportOther();
  check('Options, autre phrase, carnet ouvert : la phrase actuelle n’est pas demandée', !curShown);
  const [dlO] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  const fileO = JSON.parse(fs.readFileSync(await dlO.path(), 'utf8'));
  const oo = await opens(fileO.carnet.envelope);
  check('Options, autre phrase : le carnet du fichier s’ouvre avec la nouvelle phrase, plus avec celle du carnet', oo.next === 'Ancien' && oo.old === 'bad-passphrase' && fileO.carnet.envelope.kdf.salt !== JSON.parse(storedBefore).kdf.salt, JSON.stringify(oo));
  check('Options, autre phrase : le carnet enregistré n’a pas changé, aucune phrase dans le fichier', JSON.stringify((await all()).carnet) === storedBefore && !JSON.stringify(fileO).includes(NEWP));
  check('Options, autre phrase : « Configuration exportée »', /Configuration exportée/.test(await p.textContent('#backupMsg')), await p.textContent('#backupMsg'));
  // Carnet verrouillé (plus de clé de session) : sa phrase actuelle est demandée, et vérifiée.
  await c.evaluate(() => Carnet.lock());
  check('Options, autre phrase, carnet verrouillé : la phrase actuelle est demandée', await exportOther(''));
  await p.click('#exGo');
  check('phrase actuelle vide : dit, rien n’est téléchargé', /Saisissez la phrase secrète actuelle du carnet/.test(await p.textContent('#exMsg')) && await p.evaluate(() => document.getElementById('exportDialog').open && document.activeElement.id === 'exCurrent'), await p.textContent('#exMsg'));
  await p.fill('#exCurrent', 'pas la bonne phrase du tout');
  await p.click('#exGo');
  await p.waitForFunction(() => /incorrecte/.test(document.getElementById('exMsg').textContent), null, T);
  check('phrase actuelle fausse : « Phrase secrète incorrecte. », la fenêtre reste ouverte', await p.evaluate(() => document.getElementById('exportDialog').open && document.activeElement.id === 'exCurrent'));
  await p.fill('#exCurrent', 'ancienne phrase longue');
  const [dlL] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  const pathL = await dlL.path();
  const fileL = JSON.parse(fs.readFileSync(pathL, 'utf8'));
  check('carnet verrouillé, bonne phrase actuelle : le fichier s’ouvre avec la nouvelle phrase', (await opens(fileL.carnet.envelope)).next === 'Ancien' && !JSON.stringify(fileL).includes('ancienne phrase longue'));
  check('fenêtre fermée : aucun champ rempli ne reste', await p.evaluate(() => !document.getElementById('exportDialog').open && !document.getElementById('exCurrent').value && !document.getElementById('exPass').value));
  // Aller-retour : ce fichier, importé par les Options sans carnet ici, s'ouvre avec la nouvelle phrase.
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  await importPath(pathL);
  await p.click('#importOk'); await p.waitForTimeout(800);
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', NEWP); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  check('aller-retour (autre phrase) : le carnet restauré s’ouvre avec la nouvelle phrase', await c.evaluate(() => Carnet.list()[0].lastName) === 'Ancien');

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
