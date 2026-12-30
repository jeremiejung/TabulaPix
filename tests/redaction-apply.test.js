// Fichier de rédaction, côté iconographe : lecture automatique (une par 24 h, seulement avec l'autorisation déjà
// donnée), ligne d'état, bandeau de nouvelle version et dialogue d'application (comptes par partie, Réglages décochés,
// conflits, partie décochée proposée de nouveau, carnet en attente). Aussi : import de configuration qui reconnaît un
// fichier de rédaction (l'encart s'ouvre à l'étape du code), liaison sans carnet activé (clé en session, proposition
// d'activer le carnet), configuration d'usine qui oublie les descripteurs et la clé en session, écriture tout ou rien.
// Le fichier passe par la doublure de redaction-file.js (installée par addInitScript, avec le texte et l'état voulus).
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);

// Doublure : appels notés dans __calls ; read() rend __fileText ; state() rend __state. Les oublis (forget) sont aussi
// notés dans localStorage, qui survit au rechargement de la configuration d'usine.
const DOUBLE = ({ text = null, state = 'granted', read = null } = {}) => {
  const calls = [];
  globalThis.__calls = calls;
  globalThis.__fileText = text;
  globalThis.__state = state;
  globalThis.__redactionFileDouble = {
    supported() { return true; },
    async pick() { calls.push(['pick']); return { name: 'redaction.tabulapix' }; },
    async state() { calls.push(['state']); return globalThis.__state; },
    async read(o) { calls.push(['read', o]); return read || { ok: true, text: globalThis.__fileText, name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { calls.push(['pickText']); return globalThis.__fileText; },
    async saveAs() { return true; },
    async write() { return { ok: true }; },
    async readWritten() { return { ok: false, reason: 'none' }; },
    async forget(w) { calls.push(['forget', w]); localStorage.setItem('forgot', (localStorage.getItem('forgot') || '') + w + ';'); },
  };
};

// Agences et dossiers fictifs du fichier de configuration de la rédaction.
const AG = (k, name, extra = {}) => ({ id: 'custom-' + k, builtin: false, name, checked: true, hidden: false, url: `https://photos-${k}.example.org/s?q={q}`, ...extra });
const CONFIG = ({ agencies, folders = [], selections = [], settings = { language: 'fr', options: {} } }) => ({
  format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['settings', 'agencies', 'folders', 'selections'],
  settings, folders, agencies, selections, removedBuiltins: [] });
const A = AG('aaaa', 'Photothèque A'), B = AG('bbbb', 'Photothèque B'), C = AG('cccc', 'Photothèque C'), D = AG('dddd', 'Photothèque D');
const E = AG('eeee', 'Photothèque E'), F = AG('ffff', 'Photothèque F'), G = AG('gggg', 'Photothèque G', { folder: 'nr-dossier' }); // G : dans le dossier de la rédaction
const FOLDER = { id: 'nr-dossier', name: 'Dossier de la rédaction' };
const V1 = CONFIG({ agencies: [A, B, C, D] });
const V2 = CONFIG({ agencies: [{ ...A, name: 'Photothèque A2' }, { ...B, name: 'Photothèque B2' }, C, E, F, G], folders: [FOLDER], settings: { language: 'en', options: {} } });
const V3 = V2; // rien de changé dans les dossiers
const V4 = CONFIG({ agencies: [{ ...A, name: 'Photothèque A2' }, { ...B, name: 'Photothèque B2' }, { ...C, name: 'C rédaction' }, E, F, G], folders: [FOLDER], settings: { language: 'en', options: {} } });
const CARNET = { v: 2, kdf: { name: 'Argon2id', m: 65536, t: 3, p: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' }, cipher: { name: 'AES-GCM', iv: 'AAAAAAAAAAAAAAAA' }, data: 'AAAAAAAAAAAAAAAAAAAAAA==' };

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const errs = [], logged = [];
  const open = async (opts = {}, { settings = false } = {}) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); });
    await p.addInitScript(DOUBLE, opts);
    await p.setViewportSize({ width: 320, height: 700 });
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.waitForSelector('#list li');
    if (settings) { await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])'); }
    return p;
  };
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));
  const patchTrust = (o) => sw.evaluate((o) => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, ...o } })), o);
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const reads = (p) => p.evaluate(() => __calls.filter((c) => c[0] === 'read').length);
  const checked = (p) => p.waitForFunction(() => typeof redactionChecked !== 'undefined' && redactionChecked !== null, null, { timeout: 5000 }).then(() => p.evaluate(() => redactionChecked));
  // part : une partie (value), ou « set:<réglage> » pour une ligne de réglage (data-setting).
  const partDetail = (p, part) => p.evaluate((part) => { const b = document.querySelector(part.startsWith('set:') ? `#redactionApplyParts input[data-setting="${part.slice(4)}"]` : `#redactionApplyParts input[value="${part}"]`); return b ? { on: b.checked, label: b.closest('label').querySelector('strong').textContent, text: b.closest('label').querySelector('.detail').textContent } : null; }, part);

  // Clé de la rédaction et fichiers signés (dans une page de l'extension, avec redaction-format.js).
  const forgePage = await ctx.newPage();
  await forgePage.goto(`chrome-extension://${id}/popup.html`); await forgePage.waitForSelector('#list li');
  await forgePage.evaluate(async () => { globalThis.__key = await redactionGenerateKey(); globalThis.__readKey = redactionNewReadKey(); });
  // Code d'invitation de cette rédaction (empreinte de la clé qui signe, clé de lecture du carnet).
  const CODE = await forgePage.evaluate(async () => redactionInviteEncode({ newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, fp: await redactionFingerprint(__key.pub), readKey: __readKey }));
  const session = () => sw.evaluate(() => chrome.storage.session.get('redactionReadKey').then((d) => d.redactionReadKey));
  const sign = (version, config, extra = {}) => forgePage.evaluate(async ([version, config, extra]) => {
    const { pub, priv } = __key;
    const payload = { newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, version, publishedAt: '2026-12-28T10:00:00Z', keys: [{ pub, label: 'Camille Martin' }], config, ...extra };
    return JSON.stringify(await redactionSign(payload, priv, pub));
  }, [version, config, extra]);
  // v6 : dossier renommé et recoloré, F renommée (l'état d'affichage d'ici doit rester).
  const V6 = CONFIG({ agencies: V4.agencies.map((a) => (a.id === 'custom-ffff' ? { ...a, name: 'Photothèque F2' } : a)), folders: [{ ...FOLDER, name: 'Dossier renommé', color: 'red' }], settings: V4.settings });
  const f1 = await sign(1, V1), f2 = await sign(2, V2), f3 = await sign(3, V3), f4 = await sign(4, V4), f5 = await sign(5, V4, { carnet: CARNET }), f6 = await sign(6, V6);

  // --- Première liaison : le même dialogue, tout compté comme nouveau, Réglages décochés ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));
  let p = await open({ text: f1 }, { settings: true });
  await p.fill('#redactionCode', CODE);
  await p.click('#redactionPick');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const first = { ag: await partDetail(p, 'agencies'), set: await partDetail(p, 'set:language'), carnet: await partDetail(p, 'carnet') };
  check('première liaison : dialogue, agences « + 4 » (pas les agences fournies) cochées, pas de ligne de langue (la même ici), pas de ligne Carnet',
    first.ag.on && first.ag.text === '+ 4' && first.set === null && first.carnet === null, JSON.stringify(first));
  check('dialogue : lignes de cases d’au moins 24 px', await p.evaluate(() => [...document.querySelectorAll('#redactionApplyParts .import-part')].every((r) => r.getBoundingClientRect().height >= 24)));
  check('dialogue : titre « Nouveautés de votre rédaction »', (await p.textContent('#redactionApplyTitle')) === 'Nouveautés de votre rédaction');
  await p.click('#redactionApplyOk');
  let trust = await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 1);
  let base = await store('redactionBase');
  check('appliquer : agences ajoutées, lastVersion et appliedAt, base des parties cochées seulement',
    (await store('customAgencies')).map((a) => a.id).join() === 'custom-aaaa,custom-bbbb,custom-cccc,custom-dddd' && trust.appliedAt > 0
    && base.agencies.length === 4 && Array.isArray(base.folders) && !('settings' in base), JSON.stringify({ trust, base }));
  await p.waitForFunction(() => document.getElementById('redactionApply').hidden);
  check('appliquer : dialogue refermé, message', (await p.textContent('#redactionMsg')).includes('Version 1 appliquée'), await p.textContent('#redactionMsg'));
  await p.close();

  // --- Lecture à chaque ouverture ; vérification seulement si le fichier a changé (date de modification) ---
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: f1 });
  let st = await checked(p);
  const r1 = await reads(p);
  const lastCheck1 = (await store('redactionTrust')).lastCheck, mod1 = (await store('redactionTrust')).fileModified;
  await p.close();
  p = await open({ text: f1 });
  const st2 = await checked(p); // lu, même date de modification : rien à vérifier
  const r2 = await reads(p);
  await p.close();
  check('lecture à chaque ouverture : 1 lecture chacune (sans demander) ; fichier inchangé → rien vérifié, lastCheck écrit', r1 === 1 && r2 === 1 && st.status === 'same' && st2.status === 'none' && lastCheck1 > 0 && mod1 === 1, JSON.stringify({ r1, r2, st, st2, lastCheck1, mod1 }));
  p = await open({ text: f1, read: { ok: true, text: f1, name: 'redaction.tabulapix', modified: 2 } });
  const st3 = await checked(p);
  await p.close();
  check('lecture à chaque ouverture : date de modification changée → vérifié aussitôt (pas d’attente de 24 h)', st3.status === 'same' && (await store('redactionTrust')).fileModified === 2, JSON.stringify(st3));
  await patchTrust({ fileModified: 1 });
  await patchTrust({ lastCheck: Date.now() - 25 * 3600 * 1000 });
  p = await open({ text: f1 }, {});
  await checked(p);
  const r3 = await reads(p);
  await p.click('#settings'); await p.waitForSelector('#redactionCheck:not([hidden])');
  await p.click('#redactionCheck');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  const r4 = await reads(p);
  check('une lecture par jour : lastCheck reculé de 25 h → nouvelle lecture ; « Vérifier maintenant » lit toujours',
    r3 === 1 && r4 === 2 && (await p.textContent('#redactionMsg')) === '✓ À jour : version 1.', JSON.stringify({ r3, r4, msg: await p.textContent('#redactionMsg') }));
  await p.close();

  // --- Pas de lecture sans accord ---
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: f1, state: 'prompt' });
  st = await checked(p);
  check('pas de lecture sans accord : 0 lecture, « Autoriser la lecture du fichier de la rédaction » visible',
    (await reads(p)) === 0 && st.status === 'prompt' && await visible(p, '#redactionLinePrompt') && (await p.textContent('#redactionLinePrompt')).trim() === 'Autoriser la lecture du fichier de la rédaction',
    JSON.stringify({ st, reads: await reads(p) }));
  await p.evaluate(() => { __state = 'granted'; });
  await p.click('#redactionLinePrompt');
  await p.waitForFunction(() => __calls.some((c) => c[0] === 'read'));
  check('le lien lit le fichier en demandant l’autorisation', (await p.evaluate(() => JSON.stringify(__calls.find((c) => c[0] === 'read')))) === '["read",{"ask":true}]');
  await p.waitForFunction(() => document.getElementById('redactionLine').hidden);
  await p.close();

  // --- Lecture partielle (fichier en cours d'écriture) ---
  await patchTrust({ lastCheck: 0 });
  let before = await all();
  p = await open({ text: f2.slice(0, Math.floor(f2.length / 2)) });
  st = await checked(p);
  check('lecture partielle : refused (format), aucune écriture, ni bandeau ni ligne d’erreur',
    st.status === 'refused' && st.reason === 'format' && JSON.stringify(await all()) === JSON.stringify(before)
    && !(await visible(p, '#redactionBanner')) && !(await visible(p, '#redactionLine')), JSON.stringify(st));
  await p.close();

  // --- Bandeau et comptes ; agence personnelle du même site qu'une agence ajoutée (renamed) ---
  await sw.evaluate(() => chrome.storage.local.get(['customAgencies', 'checkedAgencies']).then((d) => chrome.storage.local.set({
    customAgencies: [...d.customAgencies, { id: 'custom-perso1', name: 'Ma photothèque E', url: 'https://photos-eeee.example.org/s?q={q}' }],
    checkedAgencies: d.checkedAgencies.filter((x) => x !== 'custom-perso1'),
    selections: [{ id: 'sel-perso', name: 'Ma sélection', agencies: ['custom-perso1', 'custom-aaaa'] }] })));
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: f2 });
  st = await checked(p);
  await p.waitForSelector('#redactionBanner:not([hidden])');
  check('bandeau : « Configuration de la rédaction : version 2 du 28 décembre », « Voir les changements » et « Plus tard »',
    st.status === 'new' && (await p.textContent('#redactionBannerText')) === `Nouvelle configuration de la rédaction : version 2 du 28 déc.${(new Date().getFullYear() === 2026 ? '' : ' 2026')}`
    && (await p.textContent('#redactionBannerSee')).trim() === 'Voir les changements' && (await p.textContent('#redactionBannerLater')).trim() === 'Plus tard', await p.textContent('#redactionBanner'));
  check('bandeau : lastSeenVersion écrit, rien d’appliqué', (await store('redactionTrust')).lastSeenVersion === 2 && (await store('redactionTrust')).lastVersion === 1);
  await p.click('#redactionBannerLater');
  check('« Plus tard » masque le bandeau', !(await visible(p, '#redactionBanner')));
  await p.close();
  p = await open({ text: f2 });
  await checked(p);
  await p.waitForSelector('#redactionBanner:not([hidden])');
  check('bandeau : revient à l’ouverture suivante (fichier lu, pas revérifié)', (await reads(p)) === 1 && (await checked(p)).status === 'none');
  await p.click('#redactionBannerSee');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const counts = { ag: await partDetail(p, 'agencies'), fo: await partDetail(p, 'folders'), set: await partDetail(p, 'set:language'), sel: await partDetail(p, 'selections') };
  check('Voir : une seule forme de compte, « + 3 · − 1 · 2 modifiées » et « + 1 »', counts.ag.text === '+ 3 · − 1 · 2 modifiées' && counts.fo.text === '+ 1' && counts.fo.on && counts.ag.on, JSON.stringify(counts));
  check('Voir : une ligne par réglage, avec les valeurs (« Langue : français → English »), la langue décochée', !counts.set.on && /^Langue\s:$/.test(counts.set.label) && counts.set.text === 'français → English', JSON.stringify(counts.set));
  check('Voir : le bandeau s’efface', !(await visible(p, '#redactionBanner')));

  // --- Réglages décochés ; Dossiers décoché (revient à la version suivante) ---
  await p.uncheck('#redactionApplyParts input[value="folders"]');
  await p.click('#redactionApplyOk');
  trust = await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 2);
  const s2 = await all();
  check('réglages décochés : la langue ne change pas', s2.lang === 'fr', s2.lang);
  check('agences appliquées : D retirée, E F G ajoutées, A et B renommées', s2.customAgencies.map((a) => a.id).join() === 'custom-aaaa,custom-bbbb,custom-cccc,custom-eeee,custom-ffff,custom-gggg'
    && s2.customAgencies[0].name === 'Photothèque A2', JSON.stringify(s2.customAgencies.map((a) => [a.id, a.name])));
  check('même site : pas de doublon ; la sélection et la case décochée suivent le nouvel id',
    !s2.customAgencies.some((a) => a.id === 'custom-perso1') && !s2.checkedAgencies.includes('custom-eeee') && s2.checkedAgencies.includes('custom-ffff')
    && s2.selections.length === 1 && s2.selections[0].id === 'sel-perso' && s2.selections[0].agencies.join() === 'custom-eeee,custom-aaaa', JSON.stringify({ checked: s2.checkedAgencies, sel: s2.selections }));
  check('dossiers décochés : G arrive hors dossier (son dossier n’existe pas ici)', !(s2.agencyFolderOf || {})['custom-gggg'], JSON.stringify(s2.agencyFolderOf));
  check('dossiers décochés : pas de dossier, base des dossiers inchangée', !(s2.agencyFolders || []).some((f) => f.id === 'nr-dossier') && JSON.stringify(s2.redactionBase.folders) === '[]' && !('settings' in s2.redactionBase), JSON.stringify(s2.redactionBase));
  await p.close();

  // G supprimée ici après la v2 : la v3 (rien de changé pour G) ne fait aucun conflit.
  const snapV2 = await all();
  await sw.evaluate(() => chrome.storage.local.get(['customAgencies', 'agencyOrder', 'checkedAgencies']).then((d) => chrome.storage.local.set({
    customAgencies: d.customAgencies.filter((a) => a.id !== 'custom-gggg') })));
  p = await open({});
  const delConflicts = await p.evaluate((text) => redactionCompute(JSON.parse(JSON.parse(text).payload), { parts: ['agencies', 'folders', 'selections'] }).then((r) => r.conflicts), f3);
  check('G supprimée ici, dossier absent : aucun conflit à la v3', delConflicts.length === 0, JSON.stringify(delConflicts));
  await p.close();
  await sw.evaluate((s) => chrome.storage.local.clear().then(() => chrome.storage.local.set(s)), snapV2);
  // G renommée ici : sa version reste, sans conflit, et elle est rangée quand Dossiers est appliqué.
  await sw.evaluate(() => chrome.storage.local.get('customAgencies').then((d) => chrome.storage.local.set({
    customAgencies: d.customAgencies.map((a) => (a.id === 'custom-gggg' ? { ...a, name: 'G perso' } : a)) })));

  // v3 : dossiers identiques à la v2 → le nouveau dossier est proposé de nouveau ; Réglages cochés → la langue change.
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: f3 });
  await p.waitForSelector('#redactionBanner:not([hidden])');
  await p.click('#redactionBannerSee');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const c3 = { fo: await partDetail(p, 'folders'), ag: await partDetail(p, 'agencies') };
  check('partie décochée revient : la v3 propose encore le nouveau dossier ', c3.fo.text === '+ 1 · 1 agence change de dossier', JSON.stringify(c3));
  check('partie sans changement : pas de case, et pas de ligne « Sans changement » (rien à dire)', c3.ag === null && !(await p.$('#redactionApplySame'))
    && !(await p.textContent('#redactionApply')).includes('Sans changement'), await p.textContent('#redactionApply'));
  check('agence dans un dossier absent ici, renommée ici : aucun conflit à la v3', await p.evaluate(() => document.getElementById('redactionApplyConflicts').hidden && !document.querySelectorAll('#redactionApplyConflictList input').length));
  await p.check('#redactionApplyParts input[data-setting="language"]');
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 3);
  const s3 = await all();
  check('Dossiers cochés à la v3 : G rangée dans le dossier de la rédaction, son nom d’ici gardé', s3.agencyFolderOf['custom-gggg'] === 'nr-dossier' && s3.customAgencies.find((a) => a.id === 'custom-gggg').name === 'G perso', JSON.stringify(s3.agencyFolderOf));
  check('Réglages cochés : la langue change ; dossier ajouté', s3.lang === 'en' && s3.agencyFolders.some((f) => f.id === 'nr-dossier') && s3.redactionBase.settings.language === 'en', JSON.stringify({ lang: s3.lang, folders: s3.agencyFolders }));
  await p.close();
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr' }));

  // --- Conflit : C modifiée ici et par la rédaction ---
  await sw.evaluate(() => chrome.storage.local.get('customAgencies').then((d) => chrome.storage.local.set({ customAgencies: d.customAgencies.map((a) => (a.id === 'custom-cccc' ? { ...a, name: 'C perso' } : a)) })));
  const snap = await all();
  const openConflict = async () => {
    const q = await open({ text: f4 }, { settings: true });
    await q.click('#redactionCheck');
    await q.waitForSelector('#redactionApply:not([hidden])');
    return q;
  };
  p = await openConflict();
  const conflicts = await p.evaluate(() => [...document.querySelectorAll('#redactionApplyConflictList input')].map((b) => ({ on: b.checked, text: b.closest('label').textContent.trim() })));
  check('conflit : l’agence modifiée ici apparaît, décochée, « (Agences) : changé aussi par la rédaction »', conflicts.length === 1 && !conflicts[0].on && conflicts[0].text.includes('C perso')
    && conflicts[0].text.includes('(Agences)\u00a0: changé aussi par la rédaction') && await visible(p, '#redactionApplyConflicts'), JSON.stringify(conflicts));
  check('conflits : ce qui arrive aux éléments non cochés est dit (« sinon la vôtre reste »)', (await p.textContent('#redactionApplyConflicts .help'))
    === 'Vous et la rédaction avez modifié les mêmes éléments. Cochez ceux où vous prenez la version de la rédaction\u00a0; sinon la vôtre reste.');
  // Écriture refusée (stockage plein) : rien n'est appliqué, message, erreur dans la console.
  const beforeApply = await all();
  await p.evaluate(() => { globalThis.__set = chrome.storage.local.set; chrome.storage.local.set = async () => { throw new Error('stockage plein'); }; });
  await p.click('#redactionApplyOk');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('écriture refusée : rien n’est appliqué (tout ou rien), message et console',
    JSON.stringify(await all()) === JSON.stringify(beforeApply) && (await p.textContent('#redactionMsg')) === "Une erreur s'est produite ; rien n'a été appliqué." && logged.some((l) => l.includes('stockage plein')), await p.textContent('#redactionMsg'));
  await p.evaluate(() => { chrome.storage.local.set = __set; });
  await p.close();
  p = await openConflict();
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 4);
  check('conflit décoché : la version locale reste', (await store('customAgencies')).find((a) => a.id === 'custom-cccc').name === 'C perso');
  await p.close();
  await sw.evaluate((s) => chrome.storage.local.clear().then(() => chrome.storage.local.set(s)), snap);
  p = await openConflict();
  await p.check('#redactionApplyConflictList input');
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 4);
  check('conflit coché : la version de la rédaction est reprise', (await store('customAgencies')).find((a) => a.id === 'custom-cccc').name === 'C rédaction');
  await p.close();

  // --- Version plus ancienne ---
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: f1 });
  st = await checked(p);
  check('version plus ancienne : refused (older), rien d’appliqué, pas de bandeau, raison dans la ligne d’état',
    st.status === 'refused' && st.reason === 'older' && (await store('redactionTrust')).lastVersion === 4 && !(await visible(p, '#redactionBanner'))
    && (await p.textContent('#redactionLineText')) === 'Ce fichier est plus ancien que la version déjà appliquée. Rien n\'a été appliqué.', JSON.stringify(st));
  await p.close();

  // --- Introuvable ---
  await patchTrust({ lastCheck: 0 });
  p = await open({ read: { ok: false, reason: 'missing' } });
  st = await checked(p);
  await p.waitForSelector('#redactionLine:not([hidden])');
  check('introuvable : texte missing dans la ligne d’état, sans bandeau', st.status === 'missing' && !(await visible(p, '#redactionBanner'))
    && (await p.textContent('#redactionLineText')).startsWith('Fichier de la rédaction introuvable. Hors du bureau'), JSON.stringify(st));
  await p.close();

  // --- Carnet en attente ---
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: f5 });
  await p.waitForSelector('#redactionBanner:not([hidden])');
  await p.click('#redactionBannerSee');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const ca = await partDetail(p, 'carnet');
  check('carnet : ligne Carnet cochée, « dans votre carnet de photographes » (sans répéter « fiches de la rédaction »)', ca && ca.on && ca.text === 'dans votre carnet de photographes', JSON.stringify(ca));
  await p.click('#redactionApplyOk');
  const pending = await waitStorage(sw, 'redactionPendingCarnet', (v) => v !== undefined);
  check('carnet coché : redactionPendingCarnet avec l’enveloppe du fichier', pending.newsroomId === 'nr-exemple' && pending.version === 5 && pending.envelope.data === CARNET.data && pending.envelope.kdf.salt === CARNET.kdf.salt && pending.envelope.cipher.iv === CARNET.cipher.iv, JSON.stringify(pending));
  await p.close();

  // --- État d'affichage d'ici gardé : dossier replié, agence masquée, malgré les changements de la rédaction ---
  await sw.evaluate(() => chrome.storage.local.get(['agencyFolders', 'hiddenAgencies']).then((d) => chrome.storage.local.set({
    agencyFolders: d.agencyFolders.map((f) => (f.id === 'nr-dossier' ? { ...f, collapsed: true } : f)),
    hiddenAgencies: [...(d.hiddenAgencies || []), 'custom-ffff'] })));
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: f6 });
  await p.waitForSelector('#redactionBanner:not([hidden])');
  await p.click('#redactionBannerSee');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const c6 = await p.evaluate(() => document.querySelectorAll('#redactionApplyConflictList input').length);
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 6);
  const s6 = await all();
  const f6local = s6.agencyFolders.find((f) => f.id === 'nr-dossier');
  check('dossier renommé et recoloré par la rédaction : nom et couleur suivent, replié reste', c6 === 0 && f6local.name === 'Dossier renommé' && f6local.color === 'red' && f6local.collapsed === true, JSON.stringify({ c6, f6local }));
  check('agence renommée par la rédaction : nom suit, masquée reste', s6.customAgencies.find((a) => a.id === 'custom-ffff').name === 'Photothèque F2' && s6.hiddenAgencies.includes('custom-ffff'), JSON.stringify(s6.hiddenAgencies));
  await p.close();

  // --- Poste relié, case décochée : l'import ordinaire d'une version plus récente recoche la case et ouvre le dialogue ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: false }));
  p = await open({}, { settings: true });
  const f7 = await sign(7, V6);
  await p.setInputFiles('#importFile', { name: 'redaction.tabulapix', mimeType: 'application/json', buffer: Buffer.from(f7) });
  await p.waitForSelector('#redactionApply:not([hidden])');
  await p.waitForTimeout(300); // le dialogue doit rester ouvert
  check('poste relié, case décochée : import ordinaire → case recochée, dialogue ouvert et qui reste',
    (await store('redactionEnabled')) === true && await p.isChecked('#redactionOn') && await visible(p, '#redactionApply'));
  await p.click('#redactionApplyOk');
  const t7 = await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 7);
  check('poste relié, case décochée : version 7 appliquée', t7.lastVersion === 7 && t7.appliedAt > 0 && (await store('redactionBase')).folders[0].name === 'Dossier renommé');
  await p.close();

  // --- Fichier d'une version plus récente de TabulaPix (minReaderVersion trop haut) : dit dans la ligne d'état ---
  const fNewer = JSON.stringify({ ...JSON.parse(f7), formatVersion: 2, minReaderVersion: 2 });
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));
  await patchTrust({ lastCheck: 0 });
  p = await open({ text: fNewer });
  const stNewer = await checked(p);
  await p.waitForSelector('#redactionLine:not([hidden])');
  check('version plus récente de TabulaPix : la ligne d’état dit « Mettez TabulaPix à jour », rien n’est appliqué',
    stNewer.status === 'refused' && stNewer.reason === 'newer'
    && (await p.textContent('#redactionLineText')) === "Ce fichier vient d'une version plus récente de TabulaPix. Mettez TabulaPix à jour."
    && (await store('redactionTrust')).lastVersion === 7, JSON.stringify(stNewer));
  await p.close();

  // --- Import de configuration ordinaire d'un fichier de rédaction : l'encart s'ouvre à l'étape du code ---
  await sw.evaluate(() => chrome.storage.local.remove(['redactionTrust', 'redactionEnabled']));
  p = await open({}, { settings: true });
  await p.setInputFiles('#importFile', { name: 'redaction.tabulapix', mimeType: 'application/json', buffer: Buffer.from(f1) });
  await p.waitForFunction(() => document.getElementById('redactionFileState').textContent !== '');
  check('import ordinaire d’un fichier de rédaction : encart à l’étape du code (champ actif), fichier reçu, case pas encore enregistrée, pas de boîte d’import',
    (await store('redactionEnabled')) === undefined && await p.isChecked('#redactionOn') && await p.evaluate(() => document.getElementById('importConfirm').hidden)
    && (await p.evaluate(() => document.activeElement.id)) === 'redactionCode' && await visible(p, '#redactionSteps')
    && (await p.textContent('#backupMsg')) === '' && (await store('redactionTrust')) === undefined, await p.textContent('#backupMsg'));
  await p.click('#redactionStepsCancel');
  await p.waitForFunction(() => document.getElementById('redactionBox').hidden);
  check('import ordinaire, Annuler : la case reste décochée, rien d’enregistré', (await store('redactionEnabled')) === undefined && !(await p.isChecked('#redactionOn'))
    && (await store('redactionTrust')) === undefined);
  // Fichier refusé (modifié après sa signature) : l'encart se referme, la raison sous l'import, case décochée.
  const tampered = JSON.parse(f1); tampered.payload = tampered.payload.replace('Service photo', 'Service fotos');
  await p.setInputFiles('#importFile', { name: 'redaction.tabulapix', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(tampered)) });
  await p.waitForFunction(() => document.getElementById('backupMsg').textContent !== '');
  check('import ordinaire refusé : raison sous l’import, case décochée, rien d’enregistré', (await p.textContent('#backupMsg')) === "Ce fichier a été modifié après sa signature. Rien n'a été appliqué."
    && (await store('redactionEnabled')) === undefined && await p.evaluate(() => document.getElementById('redactionBox').hidden), await p.textContent('#backupMsg'));
  await p.setInputFiles('#importFile', { name: 'redaction.tabulapix', mimeType: 'application/json', buffer: Buffer.from(f1) });
  await p.waitForFunction(() => document.getElementById('redactionFileState').textContent !== '');
  // Erreur dans le dialogue d'application une fois relié : console et message, pas d'erreur non gérée.
  await p.evaluate(() => { globalThis.buildConfigExport = async () => { throw new Error('panne du calcul'); }; });
  await p.fill('#redactionCode', CODE);
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('import ordinaire, code collé, puis erreur du dialogue : message générique et console',
    (await p.textContent('#redactionMsg')) === "Une erreur s'est produite ; rien n'a été appliqué." && logged.some((l) => l.includes('panne du calcul')), await p.textContent('#redactionMsg'));
  check('import ordinaire, code collé : relié, la case est cochée à ce moment', (await store('redactionEnabled')) === true && await p.isChecked('#redactionOn') && (await store('redactionTrust'))?.newsroomId === 'nr-exemple');
  await p.close();

  // --- Sans carnet activé : la configuration s'applique, la clé est en session, activer le carnet est proposé ---
  await sw.evaluate(() => chrome.storage.local.remove(['redactionTrust', 'redactionBase']).then(() => chrome.storage.session.remove('redactionReadKey')));
  const book = await forgePage.evaluate(() => redactionSealBook({ people: [{ id: 'R1', rev: 1, firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org' }] }, __readKey));
  const f8 = await sign(8, V6, { carnet: book });
  p = await open({ text: f8 }, { settings: true });
  await p.fill('#redactionCode', CODE);
  await p.click('#redactionPick');
  await p.waitForSelector('#redactionApply:not([hidden])');
  const sk = await session();
  check('sans carnet : relié, clé de lecture en session (keyId de l’enveloppe), pas d’autre invitation pendant le dialogue', sk && sk.newsroomId === 'nr-exemple' && sk.keyId === book.keyId
    && !(await visible(p, '#redactionCarnetOffer')), JSON.stringify(sk));
  await p.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 8);
  check('sans carnet : la configuration s’applique, la partie Carnet attend avec la clé en session, « Activer le carnet » proposé ensuite',
    (await store('redactionPendingCarnet'))?.version === 8 && (await session())?.keyId === book.keyId && await visible(p, '#redactionCarnetOffer')
    && (await p.textContent('#redactionCarnetOn')).trim() === 'Activer le carnet' && (await p.textContent('#redactionMsg')) === '✓ Version 8 appliquée.', await p.textContent('#redactionMsg'));
  await p.close();
  // Carnet activé : la clé en session reste (elle attend le premier déverrouillage) ; désactivé, ou effacé : elle part.
  const sk0 = await session();
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: true }));
  await new Promise((r) => setTimeout(r, 300));
  check('carnet activé : la clé de lecture en session reste', (await session())?.keyId === sk0.keyId);
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: false }));
  await waitStorage(sw, 'redactionReadKey', (v) => v === undefined, { area: 'session' }).catch(() => {});
  check('carnet désactivé : la clé de lecture en session part', (await session()) === undefined);
  await sw.evaluate(async (v) => { await chrome.storage.session.set({ redactionReadKey: v }); await chrome.storage.local.set({ carnetEnabled: true, carnet: { v: 2 } }); await chrome.storage.local.remove('carnet'); }, sk0);
  await waitStorage(sw, 'redactionReadKey', (v) => v === undefined, { area: 'session' }).catch(() => {});
  check('carnet effacé : la clé de lecture en session part', (await session()) === undefined);
  await sw.evaluate(() => chrome.storage.local.remove('carnetEnabled'));
  await new Promise((r) => setTimeout(r, 300));
  // --- Délier : la confiance, la clé en session, la partie Carnet en attente et les bases de la fusion partent ---
  await sw.evaluate((v) => chrome.storage.session.set({ redactionReadKey: v }), sk0);
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true, redactionPendingCarnet: { newsroomId: 'nr-exemple', version: 8, envelope: { v: 3 } } }));
  check('avant Délier : confiance, base et attente présentes', Boolean(await store('redactionTrust')) && Boolean(await store('redactionBase')) && Boolean(await store('redactionPendingCarnet')));
  p = await open({}, { settings: true });
  await p.waitForSelector('#redactionUnlink:not([hidden])');
  await p.click('#redactionUnlink');
  await waitStorage(sw, 'redactionTrust', (v) => v === undefined);
  check('Délier : plus de confiance, ni base de fusion, ni partie Carnet en attente, ni clé de lecture en session ; « ✓ Délié… »',
    (await store('redactionBase')) === undefined && (await store('redactionPendingCarnet')) === undefined && (await session()) === undefined
    && (await p.textContent('#redactionMsg')).startsWith('✓ Délié'), await p.textContent('#redactionMsg'));
  await p.close();
  await sw.evaluate((v) => chrome.storage.session.set({ redactionReadKey: v }), sk0); // pour la configuration d'usine

  // --- Configuration d'usine : clés de la rédaction et descripteurs oubliés ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true, redactionBase: {}, redactionPendingCarnet: { newsroomId: 'nr-exemple' } }));
  p = await open({}, { settings: true });
  await p.evaluate(() => localStorage.removeItem('forgot'));
  check('avant la configuration d’usine : une clé de lecture en session', (await session()) !== undefined);
  await p.click('#factoryBtn'); await p.waitForSelector('#factoryConfirm:not([hidden])');
  await Promise.all([p.waitForEvent('load').catch(() => {}), p.click('#factoryOk')]);
  await p.waitForTimeout(500);
  const forgot = await p.evaluate(() => localStorage.getItem('forgot') || '');
  const left = Object.keys(await all()).filter((k) => k.startsWith('redaction'));
  check('configuration d’usine : forget("read") et forget("write"), plus aucune clé de la rédaction ni clé de lecture en session', forgot.includes('read;') && forgot.includes('write;') && !left.length
    && (await session()) === undefined, JSON.stringify({ forgot, left }));
  await p.close();

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
