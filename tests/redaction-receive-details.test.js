// Fichier de rédaction, côté iconographe : hésitations et détails relevés par la simulation (décembre 2026). Lecture à
// chaque ouverture (date de modification), un fichier inaccessible dit une fois par jour ; « version N à appliquer »
// avec « Appliquer… » ; deux fenêtres : « À jour » ; code et fichier qui ne vont pas ensemble : lequel, et quoi faire ;
// une ligne par réglage, avec les valeurs ; un message à la fois à l'étape du fichier ; une version d'ici gardée contre
// celle de la rédaction le dit ensuite (« Différent de la version de la rédaction · Comparer… »), dans les Options et
// dans l'éditeur de l'agence ; configuration d'usine et Délier précis. Le fichier passe par une doublure réglée par
// localStorage (dbl.*) ; les fichiers sont signés dans la page avec redaction-format.js. Données fictives (example.org).
const { launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);

const DOUBLE = () => {
  globalThis.__calls = [];
  const st = (k, d) => { const v = localStorage.getItem('dbl.' + k); return v === null ? d : JSON.parse(v); };
  globalThis.__redactionFileDouble = {
    supported() { return st('api', true); },
    async pick() { __calls.push('pick'); return st('pick', { name: 'redaction.tabulapix' }); },
    async state() { __calls.push('state'); return st('state', 'granted'); },
    async read(o) { __calls.push('read:' + JSON.stringify(o || {})); const r = st('read', null); return r || { ok: true, text: st('text', null), name: 'redaction.tabulapix', modified: st('modified', 1) }; },
    async pickText() { __calls.push('pickText'); return st('text', null); },
    async saveAs() { return true; }, async write() { return { ok: true }; },
    async readWritten() { return { ok: false, reason: 'none' }; },
    async forget(w) { __calls.push('forget:' + w); },
  };
};

(async () => {
  const { ctx, sw, id } = await launch(EXT, { deviceScaleFactor: 1 });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true })));
  const errs = [];
  const SHOTS = process.env.FIX_SHOTS || '';
  const shot = (pg, name, sel) => (!SHOTS ? null : sel ? pg.locator(sel).screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}) : pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }).catch(() => {}));
  const open = async (settings = true) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(DOUBLE);
    await p.setViewportSize({ width: 360, height: 900 });
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.waitForSelector('#list li');
    if (settings) { await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])'); }
    return p;
  };
  const dbl = (p, o) => p.evaluate((o) => { for (const [k, v] of Object.entries(o)) localStorage.setItem('dbl.' + k, JSON.stringify(v)); }, o);
  const undbl = (p, ks) => p.evaluate((ks) => { for (const k of ks) localStorage.removeItem('dbl.' + k); }, ks);
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const patchTrust = (o) => sw.evaluate((o) => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, ...o } })), o);
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const text = (p, sel) => p.evaluate((s) => ((document.querySelector(s) || {}).textContent || '').replace(/[\u00a0\u202f]/g, ' '), sel);
  const settle = (p, ms = 400) => p.waitForTimeout(ms);
  const atOpen = (p) => p.waitForFunction(() => typeof redactionChecked !== 'undefined' && redactionChecked !== null, null, { timeout: 5000 }).then(() => p.evaluate(() => redactionChecked));

  // Clés et fichiers signés (dans une page de l'extension).
  const kp = await ctx.newPage(); await kp.goto(`chrome-extension://${id}/popup.html`); await kp.waitForSelector('#list li');
  const K = await kp.evaluate(async () => {
    const key = await redactionGenerateKey(), readKey = redactionNewReadKey(), other = await redactionGenerateKey();
    globalThis.__k = { key, readKey, other };
    const nr = { id: 'nr-ex', name: 'Service photo — Exemple' };
    return {
      code: redactionInviteEncode({ newsroom: nr, fp: await redactionFingerprint(key.pub), readKey }),
      otherCode: redactionInviteEncode({ newsroom: { id: 'nr-autre', name: 'Autre journal' }, fp: await redactionFingerprint(other.pub), readKey }),
    };
  });
  const AG = (k, name, extra = {}) => ({ id: 'custom-' + k.repeat(4), builtin: false, name, checked: true, hidden: false, url: `https://photos-${k}.example.org/s?q={q}`, ...extra });
  const CFG = (o) => ({ format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['settings', 'agencies', 'folders', 'selections'],
    settings: { language: 'fr', options: {} }, folders: [], agencies: [], selections: [], removedBuiltins: [], ...o });
  const sign = (version, config, nr = { id: 'nr-ex', name: 'Service photo — Exemple' }, which = 'key') => kp.evaluate(async ([version, config, nr, which]) => {
    const k = __k[which];
    return JSON.stringify(await redactionSign({ newsroom: nr, version, publishedAt: '2026-12-28T10:00:00Z', keys: [{ pub: k.pub, label: 'Camille' }], config }, k.priv, k.pub));
  }, [version, config, nr, which]);
  const A = AG('a', 'Photothèque A'), B = AG('b', 'Photothèque B');
  const V1 = CFG({ agencies: [A, B] });
  const V2 = CFG({ agencies: [{ ...A, name: 'Photothèque A (nouvelle adresse)', url: 'https://a2.example.org/?q={q}' }, B], settings: { language: 'en', options: {}, undoSeconds: 15 } });
  const V3 = CFG({ agencies: [{ ...A, name: 'Photothèque A3', url: 'https://a3.example.org/?q={q}' }, B], settings: V2.settings });
  const f1 = await sign(1, V1), f2 = await sign(2, V2), f3 = await sign(3, V3);

  // --- Étape du fichier : un message à la fois ---
  let p = await open();
  await dbl(p, { text: f1 });
  await p.click('#redactionPick'); await settle(p);
  check('étape du fichier sans code : un seul message, « ✓ Fichier reçu. Collez maintenant le code », rien sous le code', (await text(p, '#redactionFileState')).startsWith('✓ Fichier reçu')
    && (await text(p, '#redactionCodeState')) === '' && (await text(p, '#redactionMsg')) === '', JSON.stringify([await text(p, '#redactionCodeState'), await text(p, '#redactionFileState')]));
  await shot(p, '10-file-step-one-message', '#redactionBox');
  // --- Code et fichier qui ne vont pas ensemble : lequel, et quoi faire ---
  await p.fill('#redactionCode', K.otherCode); await settle(p, 600);
  const mm = await text(p, '#redactionMsg');
  check('code d’une autre rédaction que le fichier : les deux noms, et quoi faire', mm.startsWith("Ce fichier vient d'une autre rédaction que votre code : fichier de « Service photo — Exemple », code de « Autre journal »")
    && mm.includes('Choisissez le fichier de « Autre journal », ou collez le code de « Service photo — Exemple »') && !(await store('redactionTrust')), mm);
  await shot(p, '11-mismatch-names', '#redactionBox');
  // Le bon code : relié, dialogue. Pas d'invitation du carnet pendant le dialogue.
  await p.fill('#redactionCode', K.code);
  await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  check('dialogue ouvert : pas d’autre invitation (carnet) en même temps', !(await visible(p, '#redactionCarnetOffer')));
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });

  // Modification personnelle : l'agence A renommée. La v2 la change aussi : conflit laissé décoché.
  await sw.evaluate(() => chrome.storage.local.get('customAgencies').then((d) => chrome.storage.local.set({
    customAgencies: d.customAgencies.map((a) => (a.id === 'custom-aaaa' ? { ...a, name: 'A — mon nom' } : a)) })));
  await dbl(p, { text: f2 });
  await p.click('#redactionCheck');
  await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  // --- Conflit d'une partie décochée : grisé, mais avec son texte et la raison ---
  await p.uncheck('#redactionApplyParts input[value="agencies"]');
  const off = await text(p, '#redactionApplyConflictList');
  check('conflit grisé (partie décochée) : son texte, et « cochez « Agences » pour choisir »', off.includes('A — mon nom') && off.includes('changé aussi par la rédaction') && off.includes('cochez « Agences » pour choisir')
    && await p.evaluate(() => document.querySelector('#redactionApplyConflictList input').disabled), off);
  await shot(p, '19-conflict-off', '#redactionApply');
  await p.check('#redactionApplyParts input[value="agencies"]');
  check('partie recochée : le conflit redevient actif, sans la raison', !(await text(p, '#redactionApplyConflictList')).includes('cochez'));
  // --- Réglages : une ligne par réglage, avec les valeurs ; décochés ---
  const setRows = await p.$$eval('#redactionApplyParts input[data-setting]', (bs) => bs.map((b) => [b.dataset.setting, b.checked, b.closest('label').textContent.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim()]));
  check('réglages : une ligne par réglage, toujours avec les valeurs (« Langue : français → English »), décochées', JSON.stringify(setRows) === JSON.stringify([['language', false, 'Langue : français → English'], ['undoSeconds', false, 'Délai pour annuler : 10 s → 15 s']]), JSON.stringify(setRows));
  check('réglages : aucune ligne « Réglages » sans valeur', !(await p.$('#redactionApplyParts input[value="settings"]')));
  await shot(p, '12-settings-lines', '#redactionApply');
  // Seul le délai coché : la langue ne change pas.
  await p.check('#redactionApplyParts input[data-setting="undoSeconds"]');
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });
  check('réglage coché seul : le délai suit, la langue reste', (await store('undoSeconds')) === 15 && (await store('lang')) === 'fr', JSON.stringify([await store('undoSeconds'), await store('lang')]));
  check('conflit gardé : noté (redactionKept)', JSON.stringify(await store('redactionKept')) === JSON.stringify({ agencies: ['custom-aaaa'] }), JSON.stringify(await store('redactionKept')));
  await settle(p);
  // --- La version gardée le dit : « Différent de la version de la rédaction · Comparer… » ---
  const keptLine = await text(p, '#redactionKept');
  check('Options : « « A — mon nom » · Différent de la version de la rédaction · Comparer… »', keptLine === '« A — mon nom » · Différent de la version de la rédaction · Comparer…', keptLine);
  await shot(p, '13-kept-line', '#redactionBox');
  await p.click('#redactionKept button');
  await p.waitForSelector('#redactionCompare:not([hidden])');
  const cmp = await text(p, '#redactionCompare');
  check('Comparer… : les champs qui diffèrent, le vôtre → celui de la rédaction', cmp.includes('Nom : A — mon nom → Photothèque A (nouvelle adresse)') && cmp.includes('Adresse de recherche : https://photos-a.example.org/s?q={q} → https://a2.example.org/?q={q}'), cmp);
  await shot(p, '14-kept-compare', '#redactionCompare');
  // Garder la mienne : la ligne part, rien ne change.
  await p.click('#redactionCompareKeep'); await settle(p);
  check('« Garder la mienne » : la ligne part, l’agence reste la mienne', !(await visible(p, '#redactionKept')) && (await store('customAgencies')).find((a) => a.id === 'custom-aaaa').name === 'A — mon nom'
    && (await text(p, '#redactionMsg')) === '✓ Votre version reste.', await text(p, '#redactionMsg'));
  // Une nouvelle version qui change encore l'agence, conflit laissé décoché : la ligne revient ; Prendre l'applique.
  await patchTrust({ lastCheck: 0 });
  await dbl(p, { text: f3 });
  await p.click('#redactionCheck');
  await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });
  await settle(p);
  check('nouvelle version, conflit laissé : la ligne revient', await visible(p, '#redactionKept'));
  // L'éditeur de l'agence le dit aussi.
  await p.click('#back'); await settle(p, 300);
  await p.evaluate(async () => showEditor((await loadAgencies(await loadOptions())).all.find((a) => a.id === 'custom-aaaa')));
  await p.waitForSelector('#edKept:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('éditeur de l’agence : « Différent de la version de la rédaction · Comparer… »', (await text(p, '#edKept')).replace(/\s+/g, ' ').trim() === 'Différent de la version de la rédaction · Comparer…', await text(p, '#edKept'));
  await shot(p, '15-kept-editor', '#editorView');
  await p.click('#edKeptGo');
  await p.waitForSelector('#redactionCompare:not([hidden])', { timeout: 5000 });
  await p.click('#redactionCompareTake'); await settle(p, 600);
  const a = (await store('customAgencies')).find((x) => x.id === 'custom-aaaa');
  check('« Prendre la version de la rédaction » : l’agence devient celle de la rédaction, la ligne part, rien d’autre ne change',
    a.name === 'Photothèque A3' && a.url === 'https://a3.example.org/?q={q}' && !(await visible(p, '#redactionKept')) && !(await store('redactionKept')).agencies
    && (await store('customAgencies')).length === 2 && (await store('lang')) === 'fr', JSON.stringify([a, await store('redactionKept')]));
  check('Prendre : « ✓ Version de la rédaction prise. »', (await text(p, '#redactionMsg')) === '✓ Version de la rédaction prise.', await text(p, '#redactionMsg'));

  // --- Deux fenêtres : une version déjà appliquée ailleurs se dit « À jour » ---
  await sw.evaluate(() => chrome.storage.local.get('customAgencies').then((d) => chrome.storage.local.set({
    customAgencies: d.customAgencies.map((x) => (x.id === 'custom-bbbb' ? { ...x, name: 'B perso' } : x)) })));
  const f4 = await sign(4, CFG({ agencies: [{ ...V3.agencies[0] }, { ...B, name: 'Photothèque B2' }] }));
  await dbl(p, { text: f4 });
  const w2 = await open();
  await p.click('#redactionCheck'); await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  await w2.click('#redactionCheck'); await w2.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  await w2.click('#redactionApplyOk'); await w2.waitForSelector('#redactionApply', { state: 'hidden' });
  await p.click('#redactionApplyOk'); await settle(p);
  check('deux fenêtres : la seconde dit « ✓ À jour : version 4. », jamais « plus ancien »', (await text(p, '#redactionMsg')) === '✓ À jour : version 4.' && !(await visible(p, '#redactionApply')), await text(p, '#redactionMsg'));
  await shot(p, '16-two-windows', '#redactionBox');
  await w2.close();

  // --- « version N à appliquer » : « Appliquer… » ouvre le dialogue ---
  const f5 = await sign(5, CFG({ agencies: [{ ...V3.agencies[0] }, { ...B, name: 'Photothèque B3' }] }));
  await dbl(p, { text: f5 });
  await p.click('#redactionCheck'); await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  await p.click('#redactionApplyLater'); await settle(p);
  check('« Plus tard » : « version 5 à appliquer · … · Appliquer… »', /version 5 à appliquer · .* · Appliquer…$/.test(await text(p, '#redactionState .redaction-meta')), await text(p, '#redactionState'));
  await shot(p, '17-apply-pending', '#redactionBox');
  await p.click('#redactionApplyPending');
  await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 5000 });
  check('« Appliquer… » : le dialogue habituel', (await text(p, '#redactionApplyTitle')) === 'Nouveautés de votre rédaction');
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });
  await p.close();

  // --- Lecture à chaque ouverture ; un fichier inaccessible dit une fois par jour ---
  await patchTrust({ lastCheck: Date.now(), problemAt: undefined });
  const f6 = await sign(6, CFG({ agencies: [{ ...V3.agencies[0] }, { ...B, name: 'Photothèque B4' }] }));
  p = await open(false);
  await dbl(p, { text: f6, modified: 6 });
  await p.close();
  p = await open(false);
  const ev6 = await atOpen(p);
  check('nouvelle version du jour : lue dès l’ouverture suivante (sa date de modification a changé), bandeau', ev6.status === 'new' && await visible(p, '#redactionBanner'), JSON.stringify(ev6));
  await p.close();
  p = await open(false);
  await dbl(p, { read: { ok: false, reason: 'offline' } });
  await p.close();
  p = await open(false);
  await atOpen(p); await settle(p, 300);
  check('hors du bureau : « Dossier partagé inaccessible » dit à la première ouverture', (await text(p, '#redactionLineText')).startsWith('Dossier partagé inaccessible'), await text(p, '#redactionLine'));
  await shot(p, '18-offline-once', '#redactionLine');
  await p.close();
  p = await open(false);
  await atOpen(p); await settle(p, 300);
  check('hors du bureau : pas répété aux ouvertures suivantes du même jour', !(await visible(p, '#redactionLine')), await text(p, '#redactionLine'));
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.click('#redactionCheck'); await settle(p);
  check('une action à la main dit toujours le problème', (await text(p, '#redactionMsg')).startsWith('Dossier partagé inaccessible'), await text(p, '#redactionMsg'));
  await p.close();
  await patchTrust({ problemAt: Date.now() - 25 * 3600 * 1000 });
  p = await open(false);
  await atOpen(p); await settle(p, 300);
  check('le lendemain : de nouveau dit, une fois', (await text(p, '#redactionLineText')).startsWith('Dossier partagé inaccessible'));
  await undbl(p, ['read']);
  await p.close();

  // --- Configuration d'usine : les agences venues de la rédaction comptées à part ---
  p = await open();
  await p.click('#factoryBtn'); await settle(p, 300);
  const fx = await text(p, '#factoryList');
  check('configuration d’usine : « agences ajoutées : 2, dont 2 venues de la rédaction »', fx.includes('agences ajoutées : 2, dont 2 venues de la rédaction'), fx);
  await p.click('#factoryCancel');
  await p.close();

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
