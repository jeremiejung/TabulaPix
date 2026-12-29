// Carnet de la rédaction perdu par un import de configuration qui remplace le carnet : la partie Carnet de la version
// déjà appliquée est proposée de nouveau à la vérification suivante (le Carnet seul), une version plus ancienne reste
// refusée, et la reprise efface la marque. Le fichier passe par la doublure de redaction-file.js.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

const DOUBLE = () => {
  globalThis.__redactionFileDouble = {
    supported() { return true; },
    async pick() { return { name: 'redaction.tabulapix' }; },
    async state() { return 'granted'; },
    async read() { return { ok: true, text: localStorage.getItem('fileText'), name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { return localStorage.getItem('fileText'); },
    async saveAs() { return true; }, async write() { return { ok: true }; },
    async readWritten() { return { ok: false, reason: 'none' }; }, async forget() {},
  };
};
const ENV = (fill) => ({ v: 2, kdf: { name: 'Argon2id', m: 65536, t: 3, p: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' }, cipher: { name: 'AES-GCM', iv: 'AAAAAAAAAAAAAAAA' }, data: fill.repeat(24) });
const CONFIG = { format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['settings'], settings: { language: 'fr', options: {} }, folders: [], agencies: [], removedBuiltins: [] };

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const errs = [];
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));
  const forge = await ctx.newPage();
  await forge.goto(`chrome-extension://${id}/popup.html`); await forge.waitForSelector('#list li');
  const pub = await forge.evaluate(async () => { globalThis.__key = await redactionGenerateKey(); return __key.pub; });
  const sign = (version, extra = {}) => forge.evaluate(async ([version, extra]) => {
    const payload = { newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, version, publishedAt: '2026-12-28T10:00:00Z', keys: [{ pub: __key.pub, label: 'Camille Martin' }], config: { format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['settings'], settings: { language: 'fr', options: {} }, folders: [], agencies: [], removedBuiltins: [] }, ...extra };
    return JSON.stringify(await redactionSign(payload, __key.priv, __key.pub));
  }, [version, extra]);
  const NR = ENV('B'); // carnet de la rédaction (enveloppe fictive : le dialogue ne la déchiffre pas)
  const f4 = await sign(4, { carnet: NR }), f5 = await sign(5, { carnet: NR });

  // Poste relié, version 5 appliquée ; le carnet d'ici contient celui de la rédaction (marque redaction).
  await sw.evaluate(([pub]) => chrome.storage.local.set({
    redactionEnabled: true, carnetEnabled: true,
    redactionTrust: { newsroomId: 'nr-exemple', name: 'Service photo — Exemple', keys: [pub], revoked: [], lastVersion: 5, lastSeenVersion: 5, appliedAt: 1, lastCheck: Date.now(), publishedAt: '2026-12-28T10:00:00Z', mode: 'linked' },
    redactionBase: { settings: { language: 'fr', options: {} } },
  }), [pub]);
  await sw.evaluate((env) => chrome.storage.local.set({ carnet: { ...env, redaction: true } }), ENV('A'));

  const open = async (fileText) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(DOUBLE);
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.evaluate((t) => localStorage.setItem('fileText', t), fileText);
    await p.waitForSelector('#list li');
    await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
    return p;
  };
  const verify = async (p) => {
    await p.evaluate(() => { document.getElementById('redactionMsg').textContent = ''; });
    await p.click('#redactionCheck');
    await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '' || !document.getElementById('redactionApply').hidden, null, T);
  };

  // Avant : la version 5 est « à jour ».
  let p = await open(f5);
  await verify(p);
  check('avant l’import : version 5 à jour', (await p.textContent('#redactionMsg')) === '✓ À jour : version 5.', await p.textContent('#redactionMsg'));

  // Import de configuration qui remplace le carnet.
  const file = { ...CONFIG, formatVersion: 9, contains: ['settings', 'carnet'], carnet: { envelope: ENV('C'), enabled: true } };
  await p.setInputFiles('#importFile', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  await p.check('#importCarnetPart');
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  await p.click('#importOk'); await p.waitForSelector('#importCarnetStep:not([hidden])', T);
  await p.click('#importCarnetGo');
  await waitStorage(sw, 'carnet', (v) => v && v.data === ENV('C').data); // le carnet du fichier est en place
  await waitStorage(sw, 'redactionTrust', (v) => v && v.carnetLost === true).catch(() => {});
  let st = await all();
  check('import : carnet remplacé, partie Carnet marquée perdue', st.carnet.data === ENV('C').data && st.redactionTrust.carnetLost === true && st.redactionTrust.lastVersion === 5, JSON.stringify(st.redactionTrust));
  await p.close();

  // Version plus ancienne : toujours refusée, la marque reste.
  p = await open(f4);
  await verify(p);
  st = await all();
  check('version plus ancienne : refusée, pas de dialogue', !(await p.isVisible('#redactionApply')) && st.redactionTrust.carnetLost === true && !st.redactionPendingCarnet, await p.textContent('#redactionMsg'));
  await p.close();

  // Même version : le dialogue propose le Carnet seul ; appliquer le met en attente et efface la marque.
  p = await open(f5);
  await verify(p);
  const parts = await p.evaluate(() => [...document.querySelectorAll('#redactionApplyParts input')].map((b) => b.value + ':' + b.checked).join());
  check('vérification suivante : la partie Carnet seule est proposée de nouveau', (await p.isVisible('#redactionApply')) && parts === 'carnet:true', parts);
  await p.click('#redactionApplyOk');
  await p.waitForFunction(() => document.getElementById('redactionApply').hidden, null, T);
  st = await all();
  check('appliquer : carnet en attente (code d’invitation redemandé au carnet), marque effacée', st.redactionPendingCarnet && st.redactionPendingCarnet.version === 5 && st.redactionPendingCarnet.envelope.data === NR.data && !('carnetLost' in st.redactionTrust) && st.redactionTrust.lastVersion === 5, JSON.stringify(st.redactionTrust));
  await verify(p);
  check('ensuite : de nouveau à jour', (await p.textContent('#redactionMsg')) === '✓ À jour : version 5.' && !(await p.isVisible('#redactionApply')), await p.textContent('#redactionMsg'));

  // Un import qui remplace un carnet sans la rédaction ne marque rien.
  await sw.evaluate(() => chrome.storage.local.remove('redactionPendingCarnet'));
  const file2 = { ...file, carnet: { envelope: ENV('D'), enabled: true } };
  await p.setInputFiles('#importFile', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file2)) });
  await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  await p.check('#importCarnetPart');
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  await p.click('#importOk'); await p.waitForSelector('#importCarnetStep:not([hidden])', T);
  await p.click('#importCarnetGo');
  await waitStorage(sw, 'carnet', (v) => v && v.data === ENV('D').data);
  await waitStorage(sw, 'redactionTrust', (v) => v && !('carnetLost' in v)).catch(() => {});
  st = await all();
  check('carnet sans la rédaction remplacé : aucune marque', st.carnet.data === ENV('D').data && !('carnetLost' in st.redactionTrust), JSON.stringify(st.redactionTrust));

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack || e); process.exit(1); });
