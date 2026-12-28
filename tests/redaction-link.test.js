// Fichier de rédaction, côté iconographe : case des Options (décochée par défaut), Relier… ou Importer…, empreinte à
// confirmer, confiance retenue (redactionTrust), refus d'un fichier modifié, Délier et décocher. Le fichier passe par
// la doublure de redaction-file.js (installée par addInitScript) ; les fichiers sont signés dans la page avec
// redaction-format.js. redactionOpenApply (dialogue d'application, tâche suivante) est remplacé par un espion.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);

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
  const { ctx, sw, id } = await launch(EXT);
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
  // Fichier signé : rend { text, pub, fp }. tamper : un octet de payload changé après signature.
  const forge = (p, { version = 3, tamper = false } = {}) => p.evaluate(async ([version, tamper]) => {
    const { pub, priv } = await redactionGenerateKey();
    const payload = { newsroom: { id: 'nr-exemple', name: 'Service photo — Exemple' }, version, publishedAt: '2026-12-28T10:00:00Z',
      keys: [{ pub, label: 'Chef photo' }], config: { format: 'tabulapix-config', formatVersion: 1, contains: [] } };
    const file = await redactionSign(payload, priv, pub);
    if (tamper) file.payload = file.payload.replace('Exemple', 'Exemplf');
    return { text: JSON.stringify(file), pub, fp: await redactionFingerprint(pub) };
  }, [version, tamper]);

  // --- Désactivée par défaut ---
  let p = await open();
  await p.waitForTimeout(2000);
  const off = await p.evaluate(() => ({
    shown: [...document.querySelectorAll('[data-redaction]')].filter((e) => e.checkVisibility()).map((e) => e.id || e.tagName),
    calls: __calls.length, checked: document.getElementById('redactionOn').checked,
    label: document.querySelector('label:has(#redactionOn)').textContent.trim(),
  }));
  check('désactivée par défaut : case décochée, aucun encart, aucun appel au fichier en 2 s',
    !off.checked && !off.shown.length && off.calls === 0 && off.label.startsWith('Configuration de la rédaction') && (await store('redactionEnabled')) === undefined, JSON.stringify(off));
  check('case dans « Sauvegarde et partage », avant « Sites d’agences »', await p.evaluate(() => {
    const box = document.getElementById('redactionOn'), h = [...document.querySelectorAll('#settingsView h2')];
    const backup = h.find((x) => x.id === 'backupTitle'), next = h[h.indexOf(backup) + 1];
    return Boolean(backup.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) && Boolean(box.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING);
  }));

  // --- Cocher : l'encart et Relier… ---
  await p.check('#redactionOn');
  await waitStorage(sw, 'redactionEnabled', (v) => v === true);
  check('cocher : encart affiché avec « Relier… »', await visible(p, '#redactionBox') && (await p.textContent('#redactionLink')).trim() === 'Relier…' && !(await visible(p, '#redactionCheck')) && !(await visible(p, '#redactionUnlink')));

  // --- Annuler ---
  let f = await forge(p);
  await p.evaluate((t) => { __fileText = t; }, f.text);
  await p.click('#redactionLink');
  await p.waitForSelector('#redactionConfirm:not([hidden])');
  await p.click('#redactionConfirmCancel');
  await p.waitForTimeout(300);
  check('annuler : rien d’écrit, pas de dialogue d’application', (await store('redactionTrust')) === undefined && (await p.evaluate(() => __applied.length)) === 0
    && !(await visible(p, '#redactionConfirm')) && await visible(p, '#redactionLink'));

  // --- Relier ---
  f = await forge(p, { version: 4 });
  await p.evaluate((t) => { __fileText = t; __calls.length = 0; }, f.text);
  await p.click('#redactionLink');
  await p.waitForSelector('#redactionConfirm:not([hidden])');
  const conf = await p.evaluate(() => ({ fp: document.getElementById('redactionFp').textContent, text: document.getElementById('redactionConfirmText').textContent,
    ok: document.getElementById('redactionConfirmOk').textContent.trim(), cancel: document.getElementById('redactionConfirmCancel').textContent.trim(), calls: __calls.map((c) => c[0]) }));
  check('relier : empreinte affichée = redactionFingerprint(pub), nom de la rédaction, « C’est la bonne » / « Annuler »',
    conf.fp === f.fp && conf.text === `Rédaction : Service photo — Exemple. Empreinte de la clé : ${f.fp}. Vérifiez qu'elle correspond à celle donnée par votre admin.`
    && conf.ok === "C'est la bonne" && conf.cancel === 'Annuler' && conf.calls.includes('pick'), JSON.stringify(conf));
  check('relier : rien d’écrit avant la confirmation', (await store('redactionTrust')) === undefined);
  await p.click('#redactionConfirmOk');
  let trust = await waitStorage(sw, 'redactionTrust', (v) => v !== undefined);
  check('« C’est la bonne » : redactionTrust (newsroomId, name, keys, revoked, mode linked), rien d’appliqué',
    trust.newsroomId === 'nr-exemple' && trust.name === 'Service photo — Exemple' && JSON.stringify(trust.keys) === JSON.stringify([f.pub]) && Array.isArray(trust.revoked)
    && trust.mode === 'linked' && trust.lastVersion === 0 && trust.lastSeenVersion === 4 && trust.lastCheck > 0 && (await store('redactionBase')) === undefined, JSON.stringify(trust));
  check('« C’est la bonne » : redactionOpenApply appelé (première fois)', JSON.stringify(await p.evaluate(() => __applied)) === JSON.stringify([{ version: 4, first: true }]), JSON.stringify(await p.evaluate(() => __applied)));
  await p.waitForSelector('#redactionCheck:not([hidden])');
  const linked = await p.evaluate(() => ({ state: document.getElementById('redactionState').textContent, link: document.getElementById('redactionLink').checkVisibility(),
    check: document.getElementById('redactionCheck').textContent.trim(), unlink: document.getElementById('redactionUnlink').textContent.trim() }));
  check('relié : ligne d’état, « Vérifier maintenant », « Délier », plus de « Relier… »',
    linked.state === 'Service photo — Exemple · version 4 du 28/12 · vérifiée à l\'instant' && !linked.link && linked.check === 'Vérifier maintenant' && linked.unlink === 'Délier', JSON.stringify(linked));

  // Vérifier maintenant : rien encore appliqué → le dialogue revient ; version appliquée → à jour ; fichier introuvable.
  await p.evaluate(() => { __calls.length = 0; });
  await p.click('#redactionCheck');
  await p.waitForFunction(() => __applied.length === 2);
  check('vérifier maintenant : lit le fichier (avec autorisation) ; version pas encore appliquée → dialogue d’application',
    (await p.evaluate(() => JSON.stringify(__calls.find((c) => c[0] === 'read')))) === '["read",{"ask":true}]'
    && JSON.stringify(await p.evaluate(() => __applied[1])) === JSON.stringify({ version: 4, first: true }), JSON.stringify(await p.evaluate(() => [__calls, __applied])));
  await sw.evaluate(() => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionTrust: { ...d.redactionTrust, lastVersion: 4, appliedAt: Date.now() } })));
  await p.click('#redactionCheck');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('vérifier maintenant : version déjà appliquée → à jour, pas de dialogue', (await p.textContent('#redactionMsg')) === '✓ À jour : version 4.'
    && (await p.evaluate(() => __applied.length)) === 2, await p.textContent('#redactionMsg'));
  await p.evaluate(() => { __redactionFileDouble.read = async () => ({ ok: false, reason: 'missing' }); document.getElementById('redactionMsg').textContent = ''; });
  await p.click('#redactionCheck');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  check('vérifier maintenant, lecteur absent : message calme', (await p.textContent('#redactionMsg')) === 'Lecteur de la rédaction introuvable (pas sur le réseau du bureau ?). Votre configuration actuelle reste en place.', await p.textContent('#redactionMsg'));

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
  check('exception du dialogue : message générique (pas refused.format), erreur notée dans la console',
    thrown.msg === thrown.generic && thrown.msg !== thrown.format && thrown.generic === "Une erreur s'est produite ; rien n'a été appliqué."
    && logged.some((l) => l.includes('panne du dialogue')), JSON.stringify({ thrown, logged }));
  await p.evaluate(() => { globalThis.redactionOpenApply = (payload, opts) => { __applied.push({ version: payload.version, first: opts && opts.first }); }; });

  // --- Décocher : encart masqué, confiance gardée ---
  await p.uncheck('#redactionOn');
  await waitStorage(sw, 'redactionEnabled', (v) => v === false);
  await p.waitForTimeout(200);
  check('décocher : encart masqué, redactionTrust gardé', !(await visible(p, '#redactionBox')) && (await store('redactionTrust')) !== undefined
    && !(await p.evaluate(() => [...document.querySelectorAll('[data-redaction]')].some((e) => e.checkVisibility()))));
  await p.check('#redactionOn');
  await p.waitForSelector('#redactionCheck:not([hidden])');
  check('recocher : de nouveau relié (version 5 vue)', (await p.textContent('#redactionState')).startsWith('Service photo — Exemple · version 5'));

  // --- Délier : confiance et descripteur oubliés, agences et réglages intacts ---
  await sw.evaluate(() => chrome.storage.local.set({ customAgencies: [{ id: 'custom-abcd', name: 'Photothèque', url: 'https://photos.example.org/s?q={q}' }], undoDelay: 10 }));
  const before = await sw.evaluate(() => chrome.storage.local.get(null));
  await p.evaluate(() => { __calls.length = 0; });
  await p.click('#redactionUnlink');
  await waitStorage(sw, 'redactionTrust', (v) => v === undefined);
  const after = await sw.evaluate(() => chrome.storage.local.get(null));
  delete before.redactionTrust;
  check('délier : redactionTrust supprimé, forget("read"), agences et réglages inchangés',
    JSON.stringify(after) === JSON.stringify(before) && (await p.evaluate(() => __calls.some((c) => c[0] === 'forget' && c[1] === 'read'))), JSON.stringify({ before, after }));
  await p.waitForSelector('#redactionLink:not([hidden])');
  check('délier : « Relier… » revient, plus de ligne d’état', !(await visible(p, '#redactionState')) && !(await visible(p, '#redactionUnlink')));

  // --- Refus : un octet modifié ---
  f = await forge(p, { tamper: true });
  await p.evaluate((t) => { __fileText = t; __redactionFileDouble.read = async () => ({ ok: true, text: __fileText, name: 'r', modified: 1 }); }, f.text);
  await p.click('#redactionLink');
  await p.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
  const refused = await p.evaluate(() => ({ msg: document.getElementById('redactionMsg').textContent, expected: t('opt.redaction.refused.signature'), confirm: !document.getElementById('redactionConfirm').hidden }));
  check('refus : fichier modifié d’un octet → texte opt.redaction.refused.signature, pas de confirmation', refused.msg === refused.expected && !refused.confirm && refused.expected !== 'opt.redaction.refused.signature', JSON.stringify(refused));
  check('refus : redactionTrust absent', (await store('redactionTrust')) === undefined);
  await p.close();

  // --- Sans API : Importer la configuration de la rédaction…, mode manual ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));
  p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(DOUBLE);
  await p.addInitScript(() => { globalThis.__redactionFileDouble.api = false; });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.waitForSelector('#redactionLink:not([hidden])');
  check('sans API : le bouton s’appelle « Importer la configuration de la rédaction… »', (await p.textContent('#redactionLink')).trim() === 'Importer la configuration de la rédaction…', await p.textContent('#redactionLink'));
  f = await forge(p, { version: 7 });
  await p.evaluate((t) => { __fileText = t; __calls.length = 0; }, f.text);
  await p.click('#redactionLink');
  await p.waitForSelector('#redactionConfirm:not([hidden])');
  check('sans API : pickText, même confirmation', (await p.textContent('#redactionFp')) === f.fp && (await p.evaluate(() => __calls.some((c) => c[0] === 'pickText') && !__calls.some((c) => c[0] === 'pick'))));
  await p.click('#redactionConfirmOk');
  trust = await waitStorage(sw, 'redactionTrust', (v) => v !== undefined);
  check('sans API : mode manual', trust.mode === 'manual' && trust.newsroomId === 'nr-exemple' && trust.lastSeenVersion === 7, JSON.stringify(trust));
  await p.waitForSelector('#redactionUnlink:not([hidden])');
  check('sans API, relié : « Importer… » reste, avec le rappel d’importer à nouveau', await visible(p, '#redactionLink') && await visible(p, '#redactionManualNote') && !(await visible(p, '#redactionCheck')));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
