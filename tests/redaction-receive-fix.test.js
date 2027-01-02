// Fichier de rédaction, côté iconographe : pertes et blocages relevés par la simulation (décembre 2026). Relier après
// Délier montre les conflits au lieu d'écraser ; la configuration d'usine nomme la liaison ; un code d'invitation collé
// au mauvais endroit, dans un message entier, entre guillemets ou un code d'admin ; chaque erreur de fichier a son
// message et sa première action (Réessayer, Autoriser de nouveau, Choisir de nouveau le fichier) ; le code et le fichier
// gardés quand la fenêtre se ferme. Le fichier passe par une doublure réglée par localStorage (dbl.*) ; les fichiers
// sont signés dans la page avec redaction-format.js. Agences et adresses fictives (example.org).
const { launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);

const DOUBLE = () => {
  globalThis.__calls = [];
  const st = (k, d) => { const v = localStorage.getItem('dbl.' + k); return v === null ? d : JSON.parse(v); };
  globalThis.__redactionFileDouble = {
    supported() { return st('api', true); },
    async pick() { __calls.push('pick'); return st('pick', { name: 'redaction.tabulapix' }); },
    async state() { __calls.push('state'); return st('state', 'granted'); },
    async read(o) { __calls.push('read:' + JSON.stringify(o || {})); const r = st('read', null); return r || { ok: true, text: st('text', null), name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { __calls.push('pickText'); return st('text', null); },
    async saveAs() { return true; }, async write() { return { ok: true }; },
    async readWritten() { return { ok: false, reason: 'none' }; },
    async forget(w) { __calls.push('forget:' + w); },
  };
};

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true })));
  const errs = [];
  // Captures (FIX_SHOTS=<dossier>) : les écrans des nouveaux messages.
  const SHOTS = process.env.FIX_SHOTS || '';
  const shot = (pg, name) => (SHOTS ? pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }).catch(() => {}) : null);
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
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const text = (p, sel) => p.evaluate((s) => (document.querySelector(s) || {}).textContent || '', sel);
  const settle = (p, ms = 400) => p.waitForTimeout(ms);

  // Clés et fichiers signés (dans une page de l'extension).
  const kp = await ctx.newPage(); await kp.goto(`chrome-extension://${id}/popup.html`); await kp.waitForSelector('#list li');
  const K = await kp.evaluate(async () => {
    const key = await redactionGenerateKey(), readKey = redactionNewReadKey();
    globalThis.__k = { key, readKey };
    const nr = { id: 'nr-ex', name: 'Service photo — Exemple' };
    return { code: redactionInviteEncode({ newsroom: nr, fp: await redactionFingerprint(key.pub), readKey }), pub: key.pub };
  });
  const AG = (k, name, extra = {}) => ({ id: 'custom-' + k.repeat(4), builtin: false, name, checked: true, hidden: false, url: `https://photos-${k}.example.org/s?q={q}`, ...extra });
  const CFG = (o) => ({ format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 2, contains: ['settings', 'agencies', 'folders', 'selections'],
    settings: { language: 'fr', options: {} }, folders: [], agencies: [], selections: [], removedBuiltins: [], ...o });
  const sign = (version, config) => kp.evaluate(async ([version, config]) => {
    const k = __k.key;
    return JSON.stringify(await redactionSign({ newsroom: { id: 'nr-ex', name: 'Service photo — Exemple' }, version, publishedAt: '2026-12-28T10:00:00Z',
      keys: [{ pub: k.pub, label: 'Camille' }], config }, k.priv, k.pub));
  }, [version, config]);
  const A = AG('a', 'Photothèque A', { folder: 'nr-sport' }), B = AG('b', 'Photothèque B');
  const V1 = CFG({ folders: [{ id: 'nr-sport', name: 'Sport' }], agencies: [A, B] });
  const V2 = CFG({ folders: [{ id: 'nr-sport', name: 'Sports' }], agencies: [{ ...A, name: 'Photothèque A (nouvelle adresse)', url: 'https://a2.example.org/?q={q}' }, B] });
  const f1 = await sign(1, V1), f2 = await sign(2, V2);
  // Relier : le code, puis le fichier (doublure) ; le dialogue s'ouvre.
  const link = async (p, file, code = K.code) => {
    await dbl(p, { text: file });
    await p.fill('#redactionCode', code);
    await p.click('#redactionPick');
    await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  };

  // --- 7. Délier puis relier : les modifications personnelles sont des conflits, jamais écrasées en silence ---
  let p = await open();
  await link(p, f1);
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });
  // Modifications personnelles : l'agence A renommée, le dossier renommé.
  await sw.evaluate(() => chrome.storage.local.get(['customAgencies', 'agencyFolders']).then((d) => chrome.storage.local.set({
    customAgencies: d.customAgencies.map((a) => (a.id === 'custom-aaaa' ? { ...a, name: 'A — mon nom' } : a)),
    agencyFolders: d.agencyFolders.map((f) => (f.id === 'nr-sport' ? { ...f, name: 'Sport (moi)' } : f)),
  })));
  await p.click('#redactionUnlink'); await settle(p);
  await link(p, f2);
  const conflicts = await p.$$eval('#redactionApplyConflictList label', (ls) => ls.map((l) => [l.textContent.trim(), l.querySelector('input').disabled]));
  check('7. relier après Délier : les modifications personnelles sont proposées en conflit', conflicts.length === 2 && conflicts.some(([t]) => t.startsWith('A — mon nom')) && conflicts.some(([t]) => t.startsWith('Sport (moi)')), JSON.stringify(conflicts));
  await shot(p, '07-relink-conflicts');
  check('7. le conflit de dossier a sa case active (la partie Dossiers a sa ligne)', conflicts.every(([, d]) => !d), JSON.stringify(conflicts));
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });
  const ags = await store('customAgencies'), fold = await store('agencyFolders');
  check('7. Appliquer sans cocher : « A — mon nom » et « Sport (moi) » restent', ags.find((a) => a.id === 'custom-aaaa').name === 'A — mon nom' && fold.find((f) => f.id === 'nr-sport').name === 'Sport (moi)', JSON.stringify([ags, fold]));
  await p.close();

  // --- 13. Mauvais fichier à l'étape 2 : « ce n'est pas le fichier de la rédaction », pas « en cours d'enregistrement » ---
  p = await open();
  await p.click('#redactionUnlink'); await settle(p);
  await p.fill('#redactionCode', K.code);
  const exportFile = JSON.stringify(CFG({}));
  for (const [label, file] of [['export de configuration', exportFile], ['vCard', 'BEGIN:VCARD\nVERSION:3.0\nFN:Ana\nEND:VCARD']]) {
    await dbl(p, { text: file });
    await p.click('#redactionPick'); await settle(p);
    const m = await text(p, '#redactionMsg');
    check(`13. ${label} choisi : « Ce n’est pas le fichier de la rédaction »`, m.startsWith("Ce n'est pas le fichier de la rédaction") && !(await store('redactionTrust')), m);
  }
  await dbl(p, { text: f1.slice(0, 120) });
  await p.click('#redactionPick'); await settle(p);
  await shot(p, '13-wrong-file');
  check('13. fichier de rédaction coupé : « peut-être en cours d’enregistrement » (celui-là seulement)', (await text(p, '#redactionMsg')).includes("en cours d'enregistrement"), await text(p, '#redactionMsg'));

  // --- 11. Code : message entier, guillemets et point, préfixe en minuscules ; code d'admin ---
  const message = `Service photo — Exemple partage sa configuration.\n1. Ouvrez TabulaPix › Options.\n2. Collez ce code :\n${K.code}\n3. Choisissez le fichier tabulapix-redaction.tabulapix.`;
  const glued = `Collez ce code :${K.code}Choisissez le fichier tabulapix-redaction.tabulapix.`; // message collé dans un champ d'une ligne
  const codeCases = [['message entier', message], ['message entier dans un champ d’une ligne (mots collés au code)', glued], ['entre guillemets, suivi d’un point', `« ${K.code} ».`], ['préfixe en minuscules', K.code.replace('TabulaPix-redaction', 'tabulapix-redaction')],
    ['coupé par un retour à la ligne au milieu d’un message', `Code : ${K.code.slice(0, 40)}\n${K.code.slice(40)}\nMerci`]];
  for (const [label, pasted] of codeCases) {
    await p.fill('#redactionCode', ''); await p.fill('#redactionCode', pasted); await settle(p, 150);
    check(`11. code reconnu : ${label}`, (await text(p, '#redactionCodeState')) === '✓ Service photo — Exemple', await text(p, '#redactionCodeState'));
  }
  await p.fill('#redactionCode', 'TabulaPix-admin:1:' + K.pub + ':Camille'); await settle(p, 150);
  check('11. code d’admin collé : « C’est un code d’admin », pas « incomplet »', (await text(p, '#redactionCodeState')).startsWith("C'est un code d'admin"), await text(p, '#redactionCodeState'));
  await shot(p, '11-admin-code');
  await link(p, f2, message);
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });
  check('11. relié avec le message entier collé', (await store('redactionTrust')).lastVersion === 2);

  // --- 3 (côté équipe). Dossier inaccessible ≠ fichier introuvable ; « Réessayer » d'abord ---
  await dbl(p, { read: { ok: false, reason: 'offline' } });
  await p.click('#redactionCheck'); await settle(p);
  check('3. dossier inaccessible : son message, « Réessayer »', (await text(p, '#redactionMsg')).startsWith('Dossier partagé inaccessible') && (await text(p, '#redactionCheck')) === 'Réessayer', await text(p, '#redactionMsg'));
  await dbl(p, { read: { ok: false, reason: 'missing' } });
  await p.click('#redactionCheck'); await settle(p);
  await shot(p, '03-receiver-missing');
  check('3. fichier introuvable : son message, « Réessayer » et « Choisir de nouveau le fichier… »', (await text(p, '#redactionMsg')).startsWith('Fichier de la rédaction introuvable')
    && (await text(p, '#redactionCheck')) === 'Réessayer' && await visible(p, '#redactionRepick'), await text(p, '#redactionMsg'));

  // --- 14. Le navigateur ne retrouve plus le fichier : le choisir de nouveau, sans délier ni recoller le code ---
  await dbl(p, { read: { ok: false, reason: 'none' } });
  await p.click('#redactionCheck'); await settle(p);
  const none = await text(p, '#redactionMsg');
  check('14. fichier perdu par le navigateur : « Choisissez-le de nouveau », jamais « Déliez »', none.includes('Choisissez-le de nouveau') && !/Déliez/.test(none) && await visible(p, '#redactionRepick'), none);
  await shot(p, '14-none');
  await undbl(p, ['read']);
  await dbl(p, { text: f2 });
  await p.click('#redactionRepick'); await settle(p, 600);
  check('14. choisi de nouveau : la liaison est gardée, le fichier relu (« À jour »), plus d’erreur', (await store('redactionTrust')).newsroomId === 'nr-ex' && (await text(p, '#redactionMsg')).includes('À jour')
    && !(await visible(p, '#redactionRepick')) && (await text(p, '#redactionCheck')) === 'Vérifier maintenant', await text(p, '#redactionMsg'));

  // --- 12. Lecture bloquée par Chrome : dit à l'ouverture, avec « Autoriser de nouveau » ---
  await dbl(p, { read: { ok: false, reason: 'denied' } });
  await p.click('#redactionCheck'); await settle(p);
  check('12. lecture refusée : dire quoi faire, « Autoriser de nouveau » et « Choisir de nouveau le fichier… »', (await text(p, '#redactionMsg')).startsWith('Chrome bloque')
    && (await text(p, '#redactionCheck')) === 'Autoriser de nouveau' && await visible(p, '#redactionRepick'), await text(p, '#redactionMsg'));
  await shot(p, '12-denied-options');
  await sw.evaluate(() => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, lastCheck: 0 } })));
  await dbl(p, { state: 'denied' });
  await p.close();
  p = await open(false);
  await p.waitForSelector('#redactionLine:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('12. à l’ouverture, lecture bloquée : la ligne le dit, avec « Autoriser de nouveau »', (await text(p, '#redactionLineText')).startsWith('Chrome bloque') && (await text(p, '#redactionLinePrompt')) === 'Autoriser de nouveau', await text(p, '#redactionLine'));
  await shot(p, '12-denied-main-line');
  await undbl(p, ['state', 'read']);
  await p.close();

  // --- 21. « Devenir admin… » sur un ordinateur relié : « Rejoindre les admins de « X » » d'emblée ---
  let r = await ctx.newPage();
  r.on('pageerror', (e) => errs.push(e.message));
  await r.goto(`chrome-extension://${id}/redaction.html`);
  await r.waitForFunction(() => document.body.dataset.ready === '1');
  check('21. relié, pas admin : « Rejoindre les admins de « Service photo — Exemple » », sans « Lancer le partage »', /^Rejoindre les admins de «\s?Service photo — Exemple\s?»$/.test(await text(r, '#createFormTitle')),
    await text(r, '#createFormTitle'));
  check('21. ni « Lancer le partage » ni Retour ; « Autre rédaction… » et « Récupérer mes droits d’admin… » en petit', !(await visible(r, '#choiceNew')) && !(await visible(r, '#createBack')) && await visible(r, '#gOther') && await visible(r, '#gRecover'));
  await shot(r, '21-join-linked');
  await r.click('#gOther');
  check('21. « Autre rédaction… » : l’accueil ordinaire', await visible(r, '#choiceNew') && await visible(r, '#choiceJoin'));
  await r.close();

  // --- 8. Configuration d'usine : la liaison est dans « Seront effacés » ---
  p = await open();
  await p.click('#factoryBtn'); await settle(p, 300);
  const fx = await text(p, '#factoryList');
  check('8. configuration d’usine : la liaison à la rédaction est citée', fx.includes('la liaison à la rédaction « Service photo — Exemple »') || /liaison à la rédaction/.test(fx), fx);
  await shot(p, '08-factory');
  await p.click('#factoryCancel');

  // --- 10. Code d'invitation collé dans « Coller un code de partage » ---
  await p.fill('#shareCodeInput', K.code); await settle(p);
  check('10. ordinateur déjà relié : le code est reconnu, et la raison dite', (await text(p, '#backupMsg')).replace(/[\u00a0\u202f]/g, ' ').includes('reçoit déjà « Service photo — Exemple »'), await text(p, '#backupMsg'));
  await p.click('#redactionUnlink'); await settle(p);
  await p.fill('#shareCodeInput', message); await settle(p, 500);
  check('10. pas relié : le code (même dans le message entier) passe dans l’encart de la rédaction, qui le reconnaît ; la ligne le dit',
    (await text(p, '#redactionCodeState')) === '✓ Service photo — Exemple' && (await text(p, '#backupMsg')).startsWith("C'est le code d'invitation de votre rédaction") && (await p.inputValue('#shareCodeInput')) === '', await text(p, '#backupMsg'));

  await shot(p, '10-share-paste');
  // --- 15. Fenêtre fermée en cours de route : le code collé et le fichier choisi restent ---
  await p.close();
  p = await open();
  check('15. fenêtre rouverte : le code collé est toujours là, reconnu', (await text(p, '#redactionCodeState')) === '✓ Service photo — Exemple' && (await p.inputValue('#redactionCode')).includes(K.code),
    JSON.stringify([await text(p, '#redactionCodeState'), (await p.inputValue('#redactionCode')).slice(0, 30), await sw.evaluate(() => chrome.storage.session.get('redactionStepsDraft').then((d) => d.redactionStepsDraft && Object.keys(d.redactionStepsDraft)))]));
  await shot(p, '15-reopened');
  await p.click('#redactionStepsCancel').catch(() => {});
  await p.fill('#redactionCode', ''); await settle(p, 200);
  await dbl(p, { text: f2 });
  await p.click('#redactionPick'); await settle(p);
  check('15. fichier choisi d’abord : « ✓ Fichier reçu »', (await text(p, '#redactionFileState')).startsWith('✓ Fichier reçu'), await text(p, '#redactionFileState'));
  await p.close();
  p = await open();
  check('15. fenêtre rouverte : le fichier reçu est toujours là', (await text(p, '#redactionFileState')).startsWith('✓ Fichier reçu'), await text(p, '#redactionFileState'));
  await p.fill('#redactionCode', K.code);
  await p.waitForSelector('#redactionApply:not([hidden])', { timeout: 15000 });
  check('15. le code collé ensuite relie avec le fichier gardé', Boolean(await store('redactionTrust')));
  await p.click('#redactionApplyOk'); await p.waitForSelector('#redactionApply', { state: 'hidden' });
  check('15. relié : les étapes gardées sont effacées', (await sw.evaluate(() => chrome.storage.session.get('redactionStepsDraft').then((d) => d.redactionStepsDraft))) === undefined);
  await p.close();

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
