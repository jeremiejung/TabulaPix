// Fichier de rédaction : le rangement des agences dans les dossiers d'ici n'est jamais vidé par une mise à jour.
// Cas d'origine : la rédaction partage ses agences sans la partie Dossiers (admin qui n'a aucun dossier, ou partie
// décochée) ; ses agences n'ont donc pas de dossier dans le fichier. Appliquer ne doit pas sortir les agences d'ici de
// leurs dossiers. Puis : la rédaction se met à partager ses dossiers (son rangement s'applique, et le dialogue dit combien
// d'agences changent de dossier) ; puis elle retire un dossier qu'elle avait partagé (ses agences en sortent, c'est dit).
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);

const DOUBLE = ({ text = null } = {}) => {
  globalThis.__fileText = text;
  globalThis.__redactionFileDouble = {
    supported() { return true; }, async pick() { return { name: 'redaction.tabulapix' }; }, async state() { return 'granted'; },
    async read() { return { ok: true, text: globalThis.__fileText, name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { return globalThis.__fileText; }, async saveAs() { return true; }, async write() { return { ok: true }; },
    async readWritten() { return { ok: false, reason: 'none' }; }, async forget() {},
  };
};

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true })));
  const errs = [];
  const open = async (text) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(DOUBLE, { text });
    await p.setViewportSize({ width: 320, height: 700 });
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.waitForSelector('#list li');
    return p;
  };
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const rows = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#redactionApplyParts input')].map((b) => [b.value, b.closest('label').querySelector('.detail').textContent])));

  // Poste de l'iconographe : la fenêtre ouverte une fois, les dossiers livrés en place.
  let p = await open(null);
  const before = await store('agencyFolderOf');
  const folders = await store('agencyFolders');
  check('départ : dossiers livrés et agences rangées', folders.length > 2 && Object.keys(before).length > 5, JSON.stringify({ n: folders.length }));

  // Clé et fichiers signés.
  await p.evaluate(async () => { globalThis.__key = await redactionGenerateKey(); globalThis.__readKey = redactionNewReadKey(); });
  const CODE = await p.evaluate(async () => redactionInviteEncode({ newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, fp: await redactionFingerprint(__key.pub), readKey: __readKey }));
  const sign = (version, config) => p.evaluate(async ([version, config]) => {
    const { pub, priv } = __key;
    const payload = { newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, version, publishedAt: '2026-12-28T10:00:00Z', keys: [{ pub, label: 'Camille Martin' }], config };
    return JSON.stringify(await redactionSign(payload, priv, pub));
  }, [version, config]);
  // Configuration d'un admin : les agences fournies, dans l'ordre livré ; avec ou sans dossiers.
  const agencies = await p.evaluate(() => AGENCIES.map((a) => ({ id: a.id, builtin: true, name: a.name, checked: a.defaultChecked !== false, hidden: false, ...(a.folder ? { folder: a.folder } : {}) })));
  const shipped = await p.evaluate(() => FOLDERS.map((f) => ({ id: f.id, name: f.name.fr, color: f.color })));
  const noFolders = { format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['agencies'], folders: [],
    agencies: agencies.map(({ folder, ...a }) => a), removedBuiltins: [] };
  // v2 : la rédaction partage ses dossiers ; une agence change de dossier chez elle.
  const moved = agencies.find((a) => a.folder && a.folder !== shipped[0].id);
  const withFolders = { format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['agencies', 'folders'], folders: shipped,
    agencies: agencies.map((a) => (a.id === moved.id ? { ...a, folder: shipped[0].id } : a)), removedBuiltins: [] };
  // v3 : elle retire un dossier qu'elle avait partagé (pas le premier) : ses agences sortent de tout dossier.
  const gone = shipped.find((f) => f.id !== shipped[0].id && agencies.some((a) => a.folder === f.id && a.id !== moved.id));
  const dropped = { ...withFolders, folders: shipped.filter((f) => f.id !== gone.id),
    agencies: withFolders.agencies.map((a) => (a.folder === gone.id ? (({ folder, ...x }) => x)(a) : a)) };
  const f1 = await sign(1, noFolders), f2 = await sign(2, withFolders), f3 = await sign(3, dropped);
  await p.close();

  // --- v1 sans dossiers : le rangement d'ici reste ---
  p = await open(f1);
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.fill('#redactionCode', CODE);
  await p.click('#redactionPick');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const r1 = await rows(p);
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 1);
  const after1 = await store('agencyFolderOf');
  check('v1 sans la partie Dossiers : le rangement d’ici est intact', JSON.stringify(after1) === JSON.stringify(before), JSON.stringify({ before, after1 }));
  check('v1 : le dialogue ne parle pas de dossiers', !('folders' in r1) && !Object.values(r1).some((x) => /dossier/.test(x)), JSON.stringify(r1));
  await p.close();

  // --- v2 avec dossiers : le rangement de la rédaction s'applique, le dialogue le dit ---
  await sw.evaluate(() => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, lastCheck: 0 } })));
  p = await open(f2);
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.click('#redactionCheck');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const r2 = await rows(p);
  check('v2 : la ligne Dossiers dit « 1 agence change de dossier », pas « 8 nouveaux »',
    r2.folders === '1 agence change de dossier', JSON.stringify(r2));
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 2);
  const after2 = await store('agencyFolderOf');
  const kept2 = Object.keys(before).filter((k) => k !== moved.id).every((k) => after2[k] === before[k]);
  check('v2 : seule l’agence déplacée par la rédaction change de dossier', after2[moved.id] === shipped[0].id && kept2, JSON.stringify({ moved: moved.id, after2 }));
  await p.close();

  // --- v3 : un dossier partagé retiré ; ses agences en sortent, c'est dit ---
  await sw.evaluate(() => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, lastCheck: 0 } })));
  p = await open(f3);
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.click('#redactionCheck');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const r3 = await rows(p);
  const out = agencies.filter((a) => a.folder === gone.id && a.id !== moved.id).length;
  check('v3 : la ligne Dossiers dit le retrait et les agences qui sortent de leur dossier',
    r3.folders === `1 retiré · ${out} agence${out > 1 ? 's sortent de leur' : ' sort de son'} dossier`, JSON.stringify(r3));
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 3);
  const after3 = await store('agencyFolderOf');
  const others = Object.keys(after2).filter((k) => after2[k] !== gone.id).every((k) => after3[k] === after2[k]);
  check('v3 : seules les agences du dossier retiré en sortent', !Object.values(after3).includes(gone.id) && others, JSON.stringify(after3));
  await p.close();

  check('aucune erreur de page', !errs.length, errs.join(' | '));
  await ctx.close();
})();
