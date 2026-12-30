// Fichier de rédaction, côté iconographe, suite : dialogue d'application ouvert dans une fenêtre pendant qu'une autre
// applique une version égale ou plus récente (ou révoque la clé qui signe) → refusé, rien ne recule ; fichier plus
// ancien qu'une version déjà vue → ni bandeau ni dialogue ; partie Carnet appliquée, carnet verrouillé ou désactivé
// (message, proposition de l'activer) ; configuration d'usine d'un poste d'admin (clé de signature annoncée).
// Le fichier passe par la doublure de redaction-file.js, comme dans redaction-apply.test.js.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);

const DOUBLE = ({ text = null } = {}) => {
  globalThis.__fileText = text;
  globalThis.__redactionFileDouble = {
    supported() { return true; },
    async pick() { return { name: 'redaction.tabulapix' }; },
    async state() { return 'granted'; },
    async read() { return { ok: true, text: globalThis.__fileText, name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { return globalThis.__fileText; },
    async saveAs() { return true; },
    async write() { return { ok: true }; },
    async readWritten() { return { ok: false, reason: 'none' }; },
    async forget() {},
  };
};
const AG = (k, name) => ({ id: 'custom-' + k, builtin: false, name, checked: true, hidden: false, url: `https://photos-${k}.example.org/s?q={q}` });
const CONFIG = (agencies) => ({ format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['agencies'], agencies, removedBuiltins: [] });
const CARNET = { v: 2, kdf: { name: 'Argon2id', m: 65536, t: 3, p: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' }, cipher: { name: 'AES-GCM', iv: 'AAAAAAAAAAAAAAAA' }, data: 'AAAAAAAAAAAAAAAAAAAAAA==' };

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true })));
  const errs = [];
  const open = async (opts = {}) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(DOUBLE, opts);
    await p.setViewportSize({ width: 320, height: 700 });
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.waitForSelector('#list li');
    await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
    return p;
  };
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const patchTrust = (o) => sw.evaluate((o) => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, ...o } })), o);
  const msg = (p) => p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '').then(() => p.textContent('#redactionMsg'));
  const openDialog = async (p) => {
    await p.evaluate(() => { document.getElementById('redactionMsg').textContent = ''; });
    await p.click('#redactionCheck');
    await p.waitForSelector('#redactionApply:not([hidden])');
  };

  const forge = await ctx.newPage();
  await forge.goto(`chrome-extension://${id}/popup.html`); await forge.waitForSelector('#list li');
  await forge.evaluate(async () => { globalThis.__key = await redactionGenerateKey(); });
  const CODE = await forge.evaluate(async () => redactionInviteEncode({ newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, fp: await redactionFingerprint(__key.pub), readKey: redactionNewReadKey() }));
  const pub = await forge.evaluate(() => __key.pub);
  const sign = (version, config, extra = {}) => forge.evaluate(async ([version, config, extra]) => {
    const payload = { newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, version, publishedAt: '2026-12-28T10:00:00Z', keys: [{ pub: __key.pub, label: 'Camille Martin' }], config, ...extra };
    return JSON.stringify(await redactionSign(payload, __key.priv, __key.pub));
  }, [version, config, extra]);
  const A = AG('aaaa', 'A'), B = AG('bbbb', 'B'), C = AG('cccc', 'C'), D = AG('dddd', 'D'), E = AG('eeee', 'E');
  const f = {};
  f[1] = await sign(1, CONFIG([A]));
  f[2] = await sign(2, CONFIG([A, B]));
  f[3] = await sign(3, CONFIG([A, B, C]));
  f[4] = await sign(4, CONFIG([A, B, C, D]));
  f[5] = await sign(5, CONFIG([A, B, C, D, E]));
  f[6] = await sign(6, CONFIG([A, B, C, D, E]), { carnet: CARNET });
  f[7] = await sign(7, CONFIG([A, B, C, D, E]), { carnet: CARNET });

  // Liaison et version 1 appliquée.
  let p = await open({ text: f[1] });
  await p.fill('#redactionCode', CODE);
  await p.click('#redactionPick');
  await p.waitForSelector('#redactionApply:not([hidden])');
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 1);
  await p.close();

  // --- Deux fenêtres : v2 ouverte dans la première, v3 appliquée dans la seconde, Appliquer dans la première ---
  const w1 = await open({ text: f[2] });
  await openDialog(w1);
  const w2 = await open({ text: f[3] });
  await openDialog(w2);
  await w2.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 3);
  const before = await store('customAgencies');
  await w1.click('#redactionApplyOk');
  const m1 = await msg(w1);
  let trust = await store('redactionTrust');
  check('deux fenêtres, version plus ancienne que celle appliquée ailleurs : « À jour », dialogue fermé, lastVersion reste 3, rien d’écrit',
    m1.replace(/\u00a0/g, ' ') === "✓ À jour : version 3." && await w1.evaluate(() => document.getElementById('redactionApply').hidden)
    && trust.lastVersion === 3 && JSON.stringify(await store('customAgencies')) === JSON.stringify(before), JSON.stringify({ m1, last: trust.lastVersion }));
  await w1.close(); await w2.close();

  // Même version appliquée ailleurs entre-temps : refusée de même.
  const w3 = await open({ text: f[4] });
  await openDialog(w3);
  const w4 = await open({ text: f[4] });
  await openDialog(w4);
  await w4.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 4);
  const base4 = JSON.stringify(await store('redactionBase'));
  await w3.click('#redactionApplyOk');
  const m3 = await msg(w3);
  check('deux fenêtres, même version déjà appliquée ailleurs : « À jour », jamais « plus ancien », base inchangée', m3.replace(/\u00a0/g, ' ') === "✓ À jour : version 4." && (await store('redactionTrust')).lastVersion === 4 && JSON.stringify(await store('redactionBase')) === base4, m3);
  await w3.close(); await w4.close();

  // Clé qui signe révoquée ailleurs pendant que le dialogue est ouvert : refusée.
  const w5 = await open({ text: f[5] });
  await openDialog(w5);
  await patchTrust({ revoked: [pub] });
  await w5.click('#redactionApplyOk');
  const m5 = await msg(w5);
  check('clé qui signe révoquée entre-temps : refusée (clé inconnue), rien d’appliqué', m5.replace(/\u00a0/g, ' ') === "Ce fichier n'est pas signé par un admin connu de votre rédaction. Rien n'a été appliqué : demandez à l'admin de votre rédaction."  && (await store('redactionTrust')).lastVersion === 4, m5);
  await patchTrust({ revoked: [] });
  await w5.close();

  // --- Fichier plus ancien qu'une version déjà vue : pas de bandeau ni de dialogue ---
  p = await open({ text: f[6] });
  await openDialog(p);
  await p.click('#redactionApplyLater');
  await p.close();
  check('version 6 vue, pas appliquée', (await store('redactionTrust')).lastSeenVersion === 6 && (await store('redactionTrust')).lastVersion === 4);
  p = await open({ text: f[5] });
  await p.evaluate(() => { document.getElementById('redactionMsg').textContent = ''; });
  await p.click('#redactionCheck');
  const m6 = await msg(p);
  trust = await store('redactionTrust');
  check('fichier remis à une version plus ancienne que la vue : refusé, ni dialogue ni recul de la version vue',
    m6 === "Ce fichier est plus ancien que la dernière version vue. Rien n'a été appliqué." && await p.evaluate(() => document.getElementById('redactionApply').hidden)
    && trust.lastSeenVersion === 6 && trust.lastVersion === 4, JSON.stringify({ m6, seen: trust.lastSeenVersion }));
  await p.close();

  // --- Partie Carnet appliquée, carnet désactivé : proposition de l'activer ---
  p = await open({ text: f[6] });
  await openDialog(p);
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 6);
  const mOff = await msg(p);
  check('carnet désactivé : « Version 6 appliquée » et proposition d’activer le carnet', mOff === '✓ Version 6 appliquée.' && await p.isVisible('#redactionCarnetOffer')
    && (await p.textContent('#redactionCarnetOffer')).includes('Les fiches de la rédaction attendent votre carnet.') && (await p.textContent('#redactionCarnetOn')).trim() === 'Activer le carnet', mOff);
  await p.click('#redactionCarnetOn');
  await waitStorage(sw, 'carnetEnabled', (v) => v === true);
  check('« Activer le carnet » : la case du carnet est cochée, la proposition part', await p.isChecked('#carnetOn') && !(await p.isVisible('#redactionCarnetOffer')));
  await p.close();

  // --- Partie Carnet appliquée, carnet activé (verrouillé) : elle attend le déverrouillage ---
  p = await open({ text: f[7] });
  await openDialog(p);
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 7);
  const mOn = await msg(p);
  check('carnet activé : la partie Carnet attend le déverrouillage (dit), pas de proposition',
    mOn === '✓ Version 7 appliquée. Les fiches arrivent à la prochaine ouverture du carnet.'
    && !(await p.isVisible('#redactionCarnetOffer')) && (await store('redactionPendingCarnet')).version === 7, mOn);
  await p.close();

  // --- Configuration d'usine : clé de signature et carnet de la rédaction annoncés sur un poste d'admin ---
  p = await open({});
  await p.click('#factoryBtn'); await p.waitForSelector('#factoryConfirm:not([hidden])');
  const noAdmin = await p.textContent('#factoryConfirm');
  await p.click('#factoryCancel');
  await sw.evaluate(() => chrome.storage.local.set({ redactionAdmin: { newsroom: { id: 'nr-exemple', name: 'Exemple' }, keys: [], myPub: 'x', privSealed: {}, lastPublished: 0 } }));
  await p.click('#factoryBtn'); await p.waitForSelector('#factoryConfirm:not([hidden])');
  const withAdmin = await p.textContent('#factoryConfirm');
  check('configuration d’usine : ordinateur d’admin → « Vos droits d’admin seront aussi effacés : sans sauvegarde… » et « Sauvegarder mes droits d’admin d’abord »',
    withAdmin.includes('Vos droits d\'admin seront aussi effacés : sans sauvegarde, vous ne pourrez plus partager la configuration.') && withAdmin.includes("Sauvegarder mes droits d'admin d'abord") && !noAdmin.includes('droits d\'admin'), withAdmin);
  await p.click('#factoryCancel');
  await p.close();

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
