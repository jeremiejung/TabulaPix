// Fichier de rédaction, côté iconographe : case des Options (décochée par défaut), puis le code d'invitation d'abord
// (étape 1, « ✓ nom ») et le fichier ensuite (étape 2, Choisir le fichier… ou Importer le fichier…), sans confirmation
// à l'œil : la confiance de départ est l'empreinte du code (pinFp), puis les clés du fichier une fois vérifié. Code
// abîmé, code d'une autre rédaction ou d'une autre clé que le fichier, fichier d'abord puis code, clé de lecture en
// session seulement, Délier et décocher. Le fichier passe par la doublure de redaction-file.js (installée par
// addInitScript) ; les fichiers sont signés dans la page avec redaction-format.js. redactionOpenApply (dialogue
// d'application) est remplacé par un espion. Captures (LINK_SHOTS=<dossier>) : l'encart aux étapes 1 et 2.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const SHOTS = process.env.LINK_SHOTS || '';

// Doublure : chaque appel est noté ; le texte rendu par read() et pickText() est window.__fileText.
const DOUBLE = () => {
  const calls = [];
  globalThis.__calls = calls;
  globalThis.__fileText = null;
  globalThis.__redactionFileDouble = {
    api: true,
    supported() { calls.push(['supported']); return this.api; },
    async pick() { calls.push(['pick']); return { name: 'redaction.tabulapix' }; },
    async state() { calls.push(['state']); return 'granted'; },
    async read(o) { calls.push(['read', o]); return { ok: true, text: globalThis.__fileText, name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { calls.push(['pickText']); return globalThis.__fileText; },
    async saveAs() { calls.push(['saveAs']); return true; },
    async write() { calls.push(['write']); return { ok: true }; },
    async readWritten() { calls.push(['readWritten']); return { ok: false, reason: 'none' }; },
    async forget(w) { calls.push(['forget', w]); },
  };
  // Espion du dialogue d'application, posé une fois les scripts du popup chargés.
  addEventListener('DOMContentLoaded', () => {
    globalThis.__applied = [];
    globalThis.redactionOpenApply = (payload, opts) => { globalThis.__applied.push({ version: payload.version, first: opts && opts.first }); };
  });
};

(async () => {
  const { ctx, sw, id } = await launch(EXT, SHOTS ? { deviceScaleFactor: 2 } : {});
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const errs = [], logged = [];
  const open = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); });
    await p.addInitScript(DOUBLE);
    await p.setViewportSize({ width: 284, height: 700 });
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.waitForSelector('#list li');
    await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
    return p;
  };
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const session = () => sw.evaluate(() => chrome.storage.session.get('redactionReadKey').then((d) => d.redactionReadKey));
  // Fichier signé : rend { text, pub, fp, code } ; code : le code d'invitation de cette clé et de cette rédaction.
  // tamper : un octet de payload changé après signature.
  const forge = (p, { version = 3, tamper = false, newsroom = 'nr-exemple' } = {}) => p.evaluate(async ([version, tamper, newsroom]) => {
    const { pub, priv } = await redactionGenerateKey();
    const nr = { id: newsroom, name: 'Service photo — Exemple' };
    const payload = { newsroom: nr, version, publishedAt: '2026-12-28T10:00:00Z',
      keys: [{ pub, label: 'Camille Martin' }], config: { format: 'tabulapix-config', formatVersion: 1, contains: [] } };
    const file = await redactionSign(payload, priv, pub);
    if (tamper) file.payload = file.payload.replace('Exemple', 'Exemplf');
    const fp = await redactionFingerprint(pub);
    return { text: JSON.stringify(file), pub, fp, code: redactionInviteEncode({ newsroom: nr, fp, readKey: redactionNewReadKey() }) };
  }, [version, tamper, newsroom]);
  const paste = (p, code) => p.fill('#redactionCode', code);
  // Capture de l'encart : de la case à la fin de l'encart, avec une marge.
  const shot = async (p, name) => {
    const a = await p.locator('label:has(#redactionOn)').boundingBox(), b = await p.locator('#redactionBox').boundingBox();
    const top = Math.max(0, a.y - 12), bottom = b.y + b.height + 12;
    await p.screenshot({ path: `${SHOTS}/${name}`, fullPage: true, clip: { x: 0, y: top + (await p.evaluate(() => scrollY)), width: 284, height: bottom - top } });
  };

  // --- Désactivée par défaut ---
  let p = await open();
  await p.waitForTimeout(2000);
  const off = await p.evaluate(() => ({
    shown: [...document.querySelectorAll('[data-redaction]')].filter((e) => e.checkVisibility()).map((e) => e.id || e.tagName),
    calls: __calls.length, checked: document.getElementById('redactionOn').checked,
    label: document.querySelector('label:has(#redactionOn)').textContent.trim(),
  }));
  check('désactivée par défaut : case décochée, aucun encart, aucun appel au fichier en 2 s',
    !off.checked && !off.shown.length && off.calls === 0 && off.label.startsWith('Configuration de la rédaction') && (await store('redactionEnabled')) === undefined, JSON.stringify(off));
  check('case dans « Sauvegarde et partage », avant « Sites d’agences »', await p.evaluate(() => {
    const box = document.getElementById('redactionOn'), h = [...document.querySelectorAll('#settingsView h2')];
    const backup = h.find((x) => x.id === 'backupTitle'), next = h[h.indexOf(backup) + 1];
    return Boolean(backup.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) && Boolean(box.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING);
  }));

  // --- Cocher : l'encart et Relier… ---
  await p.check('#redactionOn');
  await waitStorage(sw, 'redactionEnabled', (v) => v === true);
  const steps = await p.evaluate(() => ({ code: document.querySelector('label[for="redactionCode"]').textContent.trim(), file: document.getElementById('redactionFileTitle').textContent.trim(),
    pick: document.getElementById('redactionPick').textContent.trim(), first: document.querySelector('#redactionSteps > li:first-child').contains(document.getElementById('redactionCode')) }));
  check('cocher : encart à l’étape 1 « Code d’invitation », puis « Fichier de la rédaction » et « Choisir le fichier… »', await visible(p, '#redactionSteps')
    && steps.code === "Code d'invitation" && steps.file === 'Fichier de la rédaction' && steps.pick === 'Choisir le fichier…' && steps.first
    && !(await visible(p, '#redactionLink')) && !(await visible(p, '#redactionCheck')) && !(await visible(p, '#redactionUnlink')), JSON.stringify(steps));
  check('cocher : aucun mot de cryptographie dans l’encart', !/empreinte|clé|signature/i.test(await p.evaluate(() => document.getElementById('redactionBox').innerText)), await p.evaluate(() => document.getElementById('redactionBox').innerText));
  if (SHOTS) await shot(p, '7-relier-code.png');

  // --- Code abîmé : message de format, rien d'écrit ---
  let f = await forge(p, { version: 4 });
  await paste(p, f.code.slice(0, -6));
  check('code abîmé : message de format', (await p.textContent('#redactionCodeState')) === "Code incomplet. Recopiez-le en entier depuis le message."
    && (await store('redactionTrust')) === undefined && (await session()) === undefined, await p.textContent('#redactionCodeState'));

  // --- Code d'une autre rédaction que le fichier ; code d'une autre clé : refus, rien n'est enregistré ---
  const other = await forge(p, { newsroom: 'nr-autre' });
  await paste(p, other.code);
  await p.waitForFunction(() => document.getElementById('redactionCodeState').textContent === '✓ Service photo — Exemple');
  await p.evaluate((t) => { __fileText = t; __calls.length = 0; }, f.text);
  await p.click('#redactionPick');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('code d’une autre rédaction : le message dit lequel (fichier de « … », code de « … ») et quoi faire, rien n’est enregistré', /^Ce fichier et ce code viennent de deux rédactions différentes|^Ce fichier vient d'une autre rédaction que votre code/.test(await p.textContent('#redactionMsg'))
    && (await store('redactionTrust')) === undefined && (await session()) === undefined && (await p.evaluate(() => __applied.length)) === 0, await p.textContent('#redactionMsg'));
  const otherKey = await forge(p); // même rédaction (nr-exemple), autre clé
  await paste(p, otherKey.code);
  await p.evaluate(() => { document.getElementById('redactionMsg').textContent = ''; });
  await p.click('#redactionPick');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('code d’une autre clé de la même rédaction : « ce code ne correspond plus », demander le code actuel, rien n’est enregistré', (await p.textContent('#redactionMsg')).startsWith("Ce code ne correspond plus au fichier de") && (await p.textContent('#redactionMsg')).includes("Demandez le code actuel")
    && (await store('redactionTrust')) === undefined && (await session()) === undefined, await p.textContent('#redactionMsg'));

  // Annuler : le fichier refusé et le code sont oubliés.
  check('refus : Annuler proposé', await visible(p, '#redactionStepsCancel'));
  await p.click('#redactionStepsCancel');
  await p.waitForFunction(() => document.getElementById('redactionCode').value === '' && document.getElementById('redactionStepsCancel').hidden);

  // --- Relier : le bon code, puis le fichier ---
  await paste(p, f.code);
  await p.waitForFunction(() => document.getElementById('redactionCodeState').textContent === '✓ Service photo — Exemple');
  check('code reconnu : « ✓ Service photo — Exemple »', (await p.getAttribute('#redactionCodeState', 'class')).includes('ok'));
  if (SHOTS) await shot(p, '8-relier-fichier.png');
  await p.evaluate(() => { __calls.length = 0; document.getElementById('redactionMsg').textContent = ''; });
  await p.click('#redactionPick');
  let trust = await waitStorage(sw, 'redactionTrust', (v) => v !== undefined);
  check('relier : sélecteur ouvert (pick), puis redactionTrust (newsroomId, name, keys = la clé du code, revoked, mode linked), rien d’appliqué',
    trust.newsroomId === 'nr-exemple' && trust.name === 'Service photo — Exemple' && JSON.stringify(trust.keys) === JSON.stringify([f.pub]) && Array.isArray(trust.revoked)
    && trust.mode === 'linked' && trust.lastVersion === 0 && trust.lastSeenVersion === 4 && trust.lastCheck > 0 && !('pinFp' in trust) && (await store('redactionBase')) === undefined
    && (await p.evaluate(() => __calls.map((c) => c[0]).includes('pick'))), JSON.stringify(trust));
  const sess = await session();
  const keyId = await p.evaluate((c) => redactionReadKeyId(redactionInviteDecode(c).invite.readKey), f.code);
  const keyRaw = await p.evaluate((c) => toB64url(redactionInviteDecode(c).invite.readKey), f.code);
  check('relier : clé de lecture du code en session { newsroomId, keyId, keyRaw }', sess && sess.newsroomId === 'nr-exemple' && sess.keyId === keyId && sess.keyRaw === keyRaw, JSON.stringify(sess));
  check('relier : la clé de lecture n’est nulle part dans chrome.storage.local', !JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))).includes(keyRaw));
  check('relier : redactionOpenApply appelé (première fois)', JSON.stringify(await p.evaluate(() => __applied)) === JSON.stringify([{ version: 4, first: true }]), JSON.stringify(await p.evaluate(() => __applied)));
  await p.waitForSelector('#redactionCheck:not([hidden])');
  const linked = await p.evaluate(() => ({ state: document.getElementById('redactionState').innerText, link: document.getElementById('redactionLink').checkVisibility(),
    check: document.getElementById('redactionCheck').textContent.trim(), unlink: document.getElementById('redactionUnlink').textContent.trim() }));
  check('relié : « ✓ Relié à « … » », puis la version sur sa ligne, « Vérifier maintenant », « Délier », plus de « Relier… »',
    linked.state.replace(/\u00a0/g, ' ') === `Relié à « Service photo — Exemple »\nversion 4 à appliquer · vérifiée à l'instant · Appliquer…` && !linked.link && linked.check === 'Vérifier maintenant' && linked.unlink === 'Délier', JSON.stringify(linked));

  // Vérifier maintenant : rien encore appliqué → le dialogue revient ; version appliquée → à jour ; fichier introuvable.
  await p.evaluate(() => { __calls.length = 0; });
  await p.click('#redactionCheck');
  await p.waitForFunction(() => __applied.length === 2);
  check('vérifier maintenant : lit le fichier (avec autorisation) ; version pas encore appliquée → dialogue d’application',
    (await p.evaluate(() => JSON.stringify(__calls.find((c) => c[0] === 'read')))) === '["read",{"ask":true}]'
    && JSON.stringify(await p.evaluate(() => __applied[1])) === JSON.stringify({ version: 4, first: true }), JSON.stringify(await p.evaluate(() => [__calls, __applied])));
  await sw.evaluate(() => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, lastVersion: 4, appliedAt: Date.now() } })));
  await p.click('#redactionCheck');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('vérifier maintenant : version déjà appliquée → à jour, pas de dialogue', (await p.textContent('#redactionMsg')) === '✓ À jour : version 4.'
    && (await p.evaluate(() => __applied.length)) === 2, await p.textContent('#redactionMsg'));
  await p.evaluate(() => { __redactionFileDouble.read = async () => ({ ok: false, reason: 'missing' }); document.getElementById('redactionMsg').textContent = ''; });
  await p.click('#redactionCheck');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('vérifier maintenant, fichier introuvable : son message, « Réessayer » d’abord', (await p.textContent('#redactionMsg')).startsWith('Fichier de la rédaction introuvable. Hors du bureau')
    && (await p.textContent('#redactionCheck')) === 'Réessayer', await p.textContent('#redactionMsg'));

  // Exception pendant le traitement (ici le dialogue d'application) : message générique et console, pas refused.format.
  await p.evaluate(() => {
    __redactionFileDouble.read = async () => ({ ok: true, text: __fileText, name: 'r', modified: 1 });
    globalThis.redactionOpenApply = () => { throw new Error('panne du dialogue'); };
    document.getElementById('redactionMsg').textContent = '';
  });
  const v5 = await forge(p, { version: 5 });
  await sw.evaluate((pub) => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, keys: [pub] } })), v5.pub);
  await p.evaluate((t) => { __fileText = t; }, v5.text);
  await p.click('#redactionCheck');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  const thrown = await p.evaluate(() => ({ msg: document.getElementById('redactionMsg').textContent, generic: t('opt.redaction.error'), format: t('opt.redaction.refused.format') }));
  check('exception du dialogue : message générique (pas refused.format), erreur notée dans la console',
    thrown.msg === thrown.generic && thrown.msg !== thrown.format && thrown.generic === "Une erreur s'est produite ; rien n'a été appliqué."
    && logged.some((l) => l.includes('panne du dialogue')), JSON.stringify({ thrown, logged }));
  await p.evaluate(() => { globalThis.redactionOpenApply = (payload, opts) => { __applied.push({ version: payload.version, first: opts && opts.first }); }; });

  // --- Décocher : encart masqué, confiance gardée ---
  await p.uncheck('#redactionOn');
  await waitStorage(sw, 'redactionEnabled', (v) => v === false);
  await p.waitForTimeout(200);
  check('décocher : encart masqué, redactionTrust gardé', !(await visible(p, '#redactionBox')) && (await store('redactionTrust')) !== undefined
    && !(await p.evaluate(() => [...document.querySelectorAll('[data-redaction]')].some((e) => e.checkVisibility()))));
  await p.check('#redactionOn');
  await p.waitForSelector('#redactionCheck:not([hidden])');
  check('recocher : de nouveau relié (version 5 vue)', (await p.textContent('#redactionState')).startsWith('Relié à « Service photo — Exemple »version 5 à appliquer'));

  // --- Délier : confiance et descripteur oubliés, agences et réglages intacts ---
  await sw.evaluate(() => chrome.storage.local.set({ customAgencies: [{ id: 'custom-abcd', name: 'Photothèque', url: 'https://photos.example.org/s?q={q}' }], undoDelay: 10 }));
  const before = await sw.evaluate(() => chrome.storage.local.get(null));
  await p.evaluate(() => { __calls.length = 0; });
  await p.click('#redactionUnlink');
  await waitStorage(sw, 'redactionTrust', (v) => v === undefined);
  const after = await sw.evaluate(() => chrome.storage.local.get(null));
  delete before.redactionTrust;
  check('délier : redactionTrust supprimé, forget("read"), agences et réglages inchangés',
    JSON.stringify(after) === JSON.stringify(before) && (await p.evaluate(() => __calls.some((c) => c[0] === 'forget' && c[1] === 'read'))), JSON.stringify({ before, after }));
  check('délier : la clé de lecture en session part aussi', (await session()) === undefined);
  await p.waitForSelector('#redactionSteps:not([hidden])');
  check('délier : les étapes reviennent (code vide), plus de ligne d’état', !(await visible(p, '#redactionState')) && !(await visible(p, '#redactionUnlink')) && (await p.inputValue('#redactionCode')) === '');

  // --- Refus : un octet modifié (code présent) ---
  const tampered = await forge(p, { tamper: true });
  await paste(p, tampered.code);
  await p.evaluate((t) => { __fileText = t; __redactionFileDouble.read = async () => ({ ok: true, text: __fileText, name: 'r', modified: 1 }); }, tampered.text);
  await p.click('#redactionPick');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  const refused = await p.evaluate(() => ({ msg: document.getElementById('redactionMsg').textContent, expected: t('opt.redaction.refused.signature') }));
  check('refus : fichier modifié d’un octet → texte opt.redaction.refused.signature', refused.msg === refused.expected && refused.expected !== 'opt.redaction.refused.signature', JSON.stringify(refused));
  check('refus : redactionTrust absent, rien en session', (await store('redactionTrust')) === undefined && (await session()) === undefined);

  // --- Fichier d'abord, puis le code : le fichier attend, le code relie dans la foulée ---
  f = await forge(p, { version: 8 });
  await p.fill('#redactionCode', '');
  await p.dispatchEvent('#redactionCode', 'input');
  await p.evaluate((t) => { __fileText = t; document.getElementById('redactionMsg').textContent = ''; }, f.text);
  await p.click('#redactionPick');
  await p.waitForFunction(() => document.getElementById('redactionFileState').textContent !== '');
  check('fichier d’abord : « Fichier reçu. Collez maintenant le code d’invitation. », rien d’écrit, Annuler proposé',
    (await p.textContent('#redactionFileState')) === "✓ Fichier reçu. Collez maintenant le code d'invitation." && (await store('redactionTrust')) === undefined
    && await visible(p, '#redactionStepsCancel') && (await p.evaluate(() => document.activeElement.id)) === 'redactionCode', await p.textContent('#redactionFileState'));
  await paste(p, f.code);
  trust = await waitStorage(sw, 'redactionTrust', (v) => v !== undefined);
  check('fichier d’abord, puis le code : relié (clé du code), clé en session', JSON.stringify(trust.keys) === JSON.stringify([f.pub]) && trust.lastSeenVersion === 8 && (await session())?.newsroomId === 'nr-exemple', JSON.stringify(trust));
  await p.click('#redactionUnlink');
  await waitStorage(sw, 'redactionTrust', (v) => v === undefined);

  // --- Fichier d'abord puis Annuler : rien n'est retenu ---
  await p.evaluate(() => { __calls.length = 0; });
  await p.click('#redactionPick');
  await p.waitForFunction(() => document.getElementById('redactionFileState').textContent !== '');
  await p.click('#redactionStepsCancel');
  await p.waitForFunction(() => document.getElementById('redactionFileState').textContent === '');
  await paste(p, f.code);
  await p.waitForTimeout(300);
  check('fichier d’abord puis Annuler : descripteur oublié, le code seul ne relie rien', (await store('redactionTrust')) === undefined
    && (await p.evaluate(() => __calls.some((c) => c[0] === 'forget' && c[1] === 'read'))) && !(await visible(p, '#redactionStepsCancel')));
  await p.close();

  // --- Sans API : Importer la configuration de la rédaction…, mode manual ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));
  p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(DOUBLE);
  await p.addInitScript(() => { globalThis.__redactionFileDouble.api = false; });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.waitForSelector('#redactionSteps:not([hidden])');
  check('sans API : étape 2 « Importer le fichier… »', (await p.textContent('#redactionPick')).trim() === 'Importer le fichier…', await p.textContent('#redactionPick'));
  f = await forge(p, { version: 7 });
  await paste(p, f.code);
  await p.evaluate((t) => { __fileText = t; __calls.length = 0; }, f.text);
  await p.click('#redactionPick');
  trust = await waitStorage(sw, 'redactionTrust', (v) => v !== undefined);
  check('sans API : code puis Importer le fichier… (pickText, pas de sélecteur), mode manual', trust.mode === 'manual' && trust.newsroomId === 'nr-exemple' && trust.lastSeenVersion === 7
    && JSON.stringify(trust.keys) === JSON.stringify([f.pub]) && (await p.evaluate(() => __calls.some((c) => c[0] === 'pickText') && !__calls.some((c) => c[0] === 'pick'))), JSON.stringify(trust));
  await p.waitForSelector('#redactionUnlink:not([hidden])');
  check('sans API, relié : « Importer… » reste, avec le rappel d’importer à nouveau', await visible(p, '#redactionLink') && await visible(p, '#redactionManualNote') && !(await visible(p, '#redactionCheck')));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
