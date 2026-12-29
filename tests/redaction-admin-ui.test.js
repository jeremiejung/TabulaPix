// Page admin de la rédaction (redaction.html) : quatre rubriques sous le bandeau (une seule affichée, hash d'URL,
// flèches), points « à faire » (changements à publier, clé non sauvegardée), « Premiers pas » (cinq lignes cochées au
// fil des actions, disparues à la fin), Importer depuis mon carnet (Tout sélectionner) et Importer tout mon carnet,
// message à l'équipe avec le code d'invitation, aucun mot de cryptographie dans Publication ni dans Carnet ; verrou
// venu d'ailleurs sans effacer la clé de session ; modification du carnet de la rédaction jamais perdue en silence
// quand le carnet personnel est relu (écrit dans un autre onglet).
// Le fichier passe par la doublure de redaction-file.js (addInitScript), comme dans redaction-admin.test.js.
const { launch, check, waitStorage } = require('./helpers');
const fs = require('fs');
const [EXT] = process.argv.slice(2);

const DOUBLE = () => {
  const calls = [];
  globalThis.__calls = calls;
  globalThis.__inPlace = null;
  globalThis.__redactionFileDouble = {
    supported() { return true; },
    async pick() { return { name: 'redaction.tabulapix' }; },
    async state() { return 'granted'; },
    async read() { return { ok: false, reason: 'none' }; },
    async pickText() { calls.push(['pickText']); return globalThis.__pickText ?? null; },
    async saveAs(text, name) { calls.push(['saveAs', text, name]); return true; },
    async pickSave(name) { calls.push(['pickSave', name]); globalThis.__inPlace = ''; return 'picked'; },
    async pickWrite() { calls.push(['pickWrite']); return null; },
    async askWrite() { calls.push(['askWrite']); return { ok: true }; },
    async write(text, o) { calls.push(['write', text, o]); globalThis.__inPlace = text; return { ok: true }; },
    async readWritten(o) { calls.push(['readWritten', o]); return typeof globalThis.__inPlace === 'string' ? { ok: true, text: globalThis.__inPlace, name: 'tabulapix-redaction.tabulapix', modified: 1 } : { ok: false, reason: 'none' }; },
    async forget(w) { calls.push(['forget', w]); if (w === 'write') globalThis.__inPlace = null; },
  };
  // Presse-papiers : noté, sans dépendre des autorisations du navigateur sans écran.
  globalThis.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { globalThis.__copied.push(t); } }, configurable: true });
};

const PERSO = 'phrase du carnet personnel assez longue', BK = 'phrase de la sauvegarde de la clé';
const MINE = [
  { firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe.l@example.org', phone: '+33 6 39 98 00 21' },
  { firstName: 'Paul', lastName: 'Morvan', email: 'paul.m@example.org' },
  { firstName: 'Inès', lastName: 'Garnier', phone: '+33 6 39 98 00 22', places: [{ city: 'Nantes', country: 'FR', lat: 47.22, lon: -1.55 }] },
];
const CRYPTO = /empreinte|signature|clé de lecture/i;

(async () => {
  const shots = process.env.ADMIN_UI_SHOTS || '';
  const { ctx, sw, id } = await launch(EXT, { acceptDownloads: true, deviceScaleFactor: shots ? 2 : 1, viewport: { width: 1100, height: 900 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true, carnetLockMinutes: 240 })));
  const errs = [], logged = [];
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); }); };
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
  const cp = await ctx.newPage();
  watch(cp);
  await cp.goto(`chrome-extension://${id}/carnet.html`);
  await cp.waitForFunction(() => typeof Carnet !== 'undefined');
  await cp.evaluate(async ([pass, people]) => { await Carnet.create(pass); for (const x of people) await Carnet.save(x); }, [PERSO, MINE]);

  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const msgOf = (p, sel) => p.waitForFunction((s) => !['', 'Un instant…'].includes(document.querySelector(s).textContent), sel, { timeout: 30000 }).then(() => p.textContent(sel));
  // Rubriques : liens, rubrique courante, sections affichées.
  const rubState = (p) => p.evaluate(() => ({
    links: [...document.querySelectorAll('#rubs a')].filter((a) => a.checkVisibility()).map((a) => a.textContent.replace('à faire', '').trim()),
    current: [...document.querySelectorAll('#rubs a[aria-current="page"]')].map((a) => a.dataset.rub),
    shown: [...document.querySelectorAll('#adminView > [data-rub]')].filter((s) => s.checkVisibility()).map((s) => s.dataset.rub),
    hash: location.hash,
  }));
  const dots = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#rubs a')].map((a) => {
    const d = a.querySelector('.rub-dot');
    return [a.dataset.rub, Boolean(d && d.checkVisibility() && d.textContent.includes('à faire'))];
  })));
  const steps = (p) => p.evaluate(() => (document.getElementById('firstSteps').checkVisibility()
    ? [...document.querySelectorAll('#stepList li')].map((li) => [li.dataset.step, li.classList.contains('done'), (li.querySelector('.adm-step-go') || {}).textContent || ''])
    : null));
  const go = async (p, rub) => { await p.click(`#rubs a[data-rub="${rub}"]`); await p.waitForFunction((r) => !document.querySelector(`#adminView > [data-rub="${r}"]`).hidden, rub); };
  const sectionText = (p, sel) => p.evaluate((s) => document.querySelector(s).innerText, sel);
  const bookOf = (p) => p.evaluate(() => Carnet.adminGet().then((s) => (s ? s.book.people : null)));

  let p = await ctx.newPage();
  watch(p);
  await p.addInitScript(DOUBLE);
  await p.goto(`chrome-extension://${id}/redaction.html`);
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#createView:not([hidden])', { timeout: 15000 });
  check('premier départ : pas de rubriques avant la clé', !(await visible(p, '#rubs')));
  await shot(p, '1-premier-depart');
  await p.click('#choiceNew');
  await p.fill('#nrName', 'Service photo — Exemple');
  await p.fill('#nrLabel', 'Chef photo');
  await p.click('#createGo');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  await p.waitForFunction(() => document.getElementById('stepList').children.length === 5, null, { timeout: 30000 });

  // --- Rubriques ---
  let st = await rubState(p);
  check('rubriques : quatre liens sous le bandeau, Publication ouverte par défaut (aria-current, #publication), une seule section affichée',
    JSON.stringify(st.links) === JSON.stringify(['Publication', 'Carnet de la rédaction', 'Configuration', 'Clé et équipe']) && JSON.stringify(st.current) === '["publication"]'
    && JSON.stringify(st.shown) === '["publication"]' && st.hash === '#publication', JSON.stringify(st));
  check('rubriques : juste sous le bandeau', await p.evaluate(() => document.querySelector('header.mast').nextElementSibling.id === 'rubs'));
  check('rubrique ouverte soulignée d’un trait d’encre', await p.evaluate(() => {
    const cur = getComputedStyle(document.querySelector('#rubs a[aria-current]')), other = getComputedStyle(document.querySelector('#rubs a:not([aria-current])'));
    return parseFloat(cur.borderBottomWidth) >= 2 && cur.borderBottomColor === getComputedStyle(document.body).color && other.borderBottomColor !== cur.borderBottomColor;
  }));
  let d = await dots(p);
  check('points : Publication (rien de publié encore) et Clé et équipe (clé non sauvegardée), pas les autres', d.publication && d.cle && !d.carnet && !d.configuration, JSON.stringify(d));
  let s = await steps(p);
  check('premiers pas : cinq lignes, la clé cochée, les autres avec leur action', s && s.length === 5 && JSON.stringify(s.map((x) => x[0])) === '["key","config","publish","invite","backup"]'
    && s[0][1] && s.slice(1).every((x) => !x[1] && x[2]) && (await p.textContent('#stepsTitle')) === 'Premiers pas', JSON.stringify(s));
  check('premiers pas : l’action principale de la page reste Publier… (une seule pix-go)', await p.evaluate(() => [...document.querySelectorAll('.pix-go')].filter((b) => b.checkVisibility()).length === 1));
  const words0 = await sectionText(p, '#pubSec');
  check('Publication : aucun mot de cryptographie (empreinte, signature, clé de lecture)', !CRYPTO.test(words0), words0);
  await shot(p, '3-publication-premiers-pas');

  await go(p, 'carnet');
  st = await rubState(p);
  check('clic sur « Carnet de la rédaction » : la rubrique s’ouvre seule, #carnet', JSON.stringify(st.shown) === '["carnet"]' && JSON.stringify(st.current) === '["carnet"]' && st.hash === '#carnet', JSON.stringify(st));
  const words1 = await sectionText(p, '#bookSec');
  check('Carnet : aucun mot de cryptographie', !CRYPTO.test(words1), words1);
  // Flèches : droite → Configuration (étape « Choisir ce qui part » cochée), gauche, Fin, Début.
  await p.focus('#rubs a[data-rub="carnet"]');
  await p.keyboard.press('ArrowRight');
  st = await rubState(p);
  check('flèche droite : Configuration, le focus suit', JSON.stringify(st.shown) === '["configuration"]' && st.hash === '#configuration'
    && await p.evaluate(() => document.activeElement.dataset.rub === 'configuration'), JSON.stringify(st));
  await waitStorage(sw, 'redactionAdmin', (v) => v.firstSteps && v.firstSteps.config === true);
  check('premiers pas : « Choisir ce qui part » noté dès que Configuration est ouverte', true);
  await p.keyboard.press('ArrowLeft');
  check('flèche gauche : retour au Carnet', JSON.stringify((await rubState(p)).shown) === '["carnet"]');
  await p.keyboard.press('End');
  check('Fin : Clé et équipe', JSON.stringify((await rubState(p)).shown) === '["cle"]');
  await p.keyboard.press('ArrowRight');
  check('flèche droite sur la dernière : retour à Publication', JSON.stringify((await rubState(p)).shown) === '["publication"]');
  s = await steps(p);
  check('premiers pas : « Choisir ce qui part » coché', s && s[1][1] && !s[2][1], JSON.stringify(s));
  // Le hash garde la rubrique : rechargement sur #cle.
  await p.evaluate(() => { location.hash = '#cle'; });
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  st = await rubState(p);
  check('rechargement : la rubrique du hash revient (Clé et équipe)', JSON.stringify(st.shown) === '["cle"]' && JSON.stringify(st.current) === '["cle"]', JSON.stringify(st));
  const keyText = await sectionText(p, '#keySec');
  check('Clé et équipe : code d’invitation, admins, sauvegarde (état « Clé non sauvegardée »), reprise, empreinte, dans cet ordre', ['Code d\'invitation', 'Admins', 'Sauvegarde de la clé', 'Clé non sauvegardée', 'Reprendre', 'Empreinte']
    .map((w) => keyText.indexOf(w)).every((i, k, a) => i >= 0 && (k === 0 || i > a[k - 1])), keyText);
  await shot(p, '5-cle-et-equipe');
  await p.evaluate(() => { location.hash = '#nimporte'; });
  check('hash inconnu : Publication', JSON.stringify((await rubState(p)).shown) === '["publication"]');

  // --- Importer depuis mon carnet : Tout sélectionner, puis Importer tout mon carnet ---
  await go(p, 'carnet');
  await p.click('#mineBtn');
  await p.waitForSelector('#mineBox:not([hidden])');
  check('importer depuis mon carnet : liste à cases des 3 fiches personnelles, « Tout sélectionner »', (await p.$$('#mineList input')).length === 3
    && (await p.textContent('#mineBox label.adm-mine-all')).trim() === 'Tout sélectionner' && (await p.textContent('#mineBtn')) === 'Importer depuis mon carnet…');
  await p.check('#mineSelAll');
  check('Tout sélectionner : les 3 cochées', await p.$$eval('#mineList input', (bs) => bs.every((b) => b.checked)));
  await p.uncheck('#mineList input >> nth=1');
  check('une case décochée : « Tout sélectionner » à moitié', await p.evaluate(() => !document.getElementById('mineSelAll').checked && document.getElementById('mineSelAll').indeterminate));
  await p.check('#mineSelAll');
  await shot(p, '4-carnet-import-mon-carnet');
  await p.click('#mineCancel');
  await p.click('#mineAllBtn');
  check('Importer tout mon carnet : 3 fiches ajoutées', (await msgOf(p, '#collectMsg')) === '3 fiches ajoutées.', await p.textContent('#collectMsg'));
  let bk = await bookOf(p);
  check('Importer tout mon carnet : 3 fiches personnelles donnent 3 fiches avec rid (provenance « Mon carnet »)', bk.length === 3 && new Set(bk.map((x) => x.id)).size === 3
    && bk.every((x) => typeof x.id === 'string' && x.id.length >= 8 && x.rev === 1 && x.from === 'mine') && bk.some((x) => x.lastName === 'Garnier'), JSON.stringify(bk));
  await p.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await p.click('#mineBtn');
  await p.waitForSelector('#mineBox:not([hidden])');
  await p.check('#mineSelAll');
  await p.click('#mineGo');
  check('Tout sélectionner puis Importer la sélection : les 3 déjà là, rien d’ajouté', (await msgOf(p, '#collectMsg')) === 'Aucune fiche ajoutée (3 déjà présentes).' && (await bookOf(p)).length === 3, await p.textContent('#collectMsg'));
  check('Carnet avec des fiches : toujours aucun mot de cryptographie', !CRYPTO.test(await sectionText(p, '#bookSec')));

  // --- Publier depuis les premiers pas ; message à l'équipe avec le code d'invitation ---
  await go(p, 'publication');
  await p.click('#stepList li[data-step="publish"] .adm-step-go');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubSkipInPlace');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 30000 });
  await p.waitForSelector('#pubDone:not([hidden])');
  const invite = await p.evaluate(() => document.getElementById('inviteCode').textContent.trim());
  const done = await p.textContent('#pubDoneText');
  check('après la publication : « À transmettre à l’équipe » contient le code d’invitation', invite.startsWith('TabulaPix-redaction:1:') && done.includes(invite), done);
  await p.waitForFunction(() => document.getElementById('pubState').textContent.endsWith('rien à publier'));
  d = await dots(p);
  s = await steps(p);
  check('après la publication : plus de point sur Publication (rien à publier), « Publier le fichier » coché', !d.publication && d.cle && s && s[2][1] && !s[3][1], JSON.stringify({ d, s }));
  check('Publication après publication : aucun mot de cryptographie', !CRYPTO.test(await sectionText(p, '#pubSec')), await sectionText(p, '#pubSec'));
  await p.click('#pubDoneCopy');
  await waitStorage(sw, 'redactionAdmin', (v) => v.firstSteps && v.firstSteps.invite === true);
  s = await steps(p);
  check('message copié (il contient le code) : « Inviter l’équipe » coché', s && s[3][1] && (await p.evaluate(() => __copied[0])).includes(invite), JSON.stringify(s));
  // Configuration changée dans la fenêtre : le point revient.
  await sw.evaluate(() => chrome.storage.local.set({ customAgencies: [{ id: 'custom-dddd', name: 'Photothèque D', url: 'https://photos-d.example.org/s?q={q}' }] }));
  await p.waitForFunction(() => !document.querySelector('#rubs a[data-rub="publication"] .rub-dot').hidden, null, { timeout: 10000 });
  check('changement à publier : le point revient sur Publication', (await dots(p)).publication && /changements? à publier$/.test(await p.textContent('#pubState')), await p.textContent('#pubState'));

  // --- Sauvegarder la clé depuis les premiers pas : tout est fait, la liste disparaît ---
  await p.click('#stepList li[data-step="backup"] .adm-step-go');
  await p.waitForSelector('#backupBox:not([hidden])');
  check('« Sauvegarder… » : Clé et équipe, la sauvegarde ouverte', JSON.stringify((await rubState(p)).shown) === '["cle"]' && await p.evaluate(() => document.activeElement.id === 'bkPass1'));
  await p.fill('#bkPass1', BK); await p.fill('#bkPass2', BK);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#backupGo')]);
  check('sauvegarde téléchargée', JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).v === 2);
  await waitStorage(sw, 'redactionAdmin', (v) => v.backupAt > 0 && v.firstSteps && v.firstSteps.done === true);
  await p.waitForSelector('#keySaved:not([hidden])');
  d = await dots(p);
  check('clé sauvegardée : plus de point sur Clé et équipe, état « Sauvegarde faite le … »', !d.cle && /^✓ Sauvegarde faite le \d+ \S+\.$/.test(await p.textContent('#keySaved')) && !(await visible(p, '#keyUnsaved')), JSON.stringify(d));
  await go(p, 'publication');
  check('tout est fait : les premiers pas ont disparu', (await steps(p)) === null && await p.evaluate(() => document.getElementById('firstSteps').hidden));
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  check('rechargement : les premiers pas ne reviennent pas', (await steps(p)) === null);

  // --- Carnet personnel relu (écrit ailleurs) pendant une modification : jamais perdue en silence ---
  await go(p, 'carnet');
  const kept = await p.evaluate(async () => {
    carnetChanged({ data: 'écrit-ailleurs' }); // relecture du carnet personnel, comme après l'écriture d'un autre onglet
    book.people[0] = { ...book.people[0], notes: 'Gardée pendant la relecture', rev: book.people[0].rev + 1, modified: Date.now() };
    await persistBook();
    return (await Carnet.adminGet()).book.people[0].notes;
  });
  check('relecture du carnet personnel : la modification en attente est écrite ensuite, pas perdue', kept === 'Gardée pendant la relecture' && (await p.textContent('#bookStaleMsg')) === '', kept);
  // Délai « à la fermeture de l'onglet » (aucune clé de session gardée) : la relecture se fait avec la clé en mémoire,
  // sans verrou de passage ; la page reste ouverte et la modification en attente est écrite.
  const tabMode = await p.evaluate(async () => {
    // Comme ce délai : aucune clé de session (retirée sans que la page y voie un verrou venu d'ailleurs).
    rereading = true;
    await chrome.storage.session.remove('carnetSessionKey');
    await new Promise((r) => setTimeout(r, 100));
    rereading = false;
    Carnet.LOCK_MS = 0;
    try {
      carnetChanged({ data: 'écrit-ailleurs-tab' });
      const during = Carnet.isUnlocked();
      book.people[0] = { ...book.people[0], notes: 'Gardée sans clé de session', rev: book.people[0].rev + 1, modified: Date.now() };
      await persistBook();
      return { during, after: Carnet.isUnlocked(), mode: pageMode, notes: (await Carnet.adminGet()).book.people[0].notes };
    } finally { Carnet.setLockMinutes(240); } // délai d'avant, clé de session de nouveau gardée
  });
  check('relecture, délai « à la fermeture de l’onglet » : jamais verrouillée, la modification écrite', tabMode.during && tabMode.after && tabMode.mode === 'admin'
    && tabMode.notes === 'Gardée sans clé de session' && (await p.textContent('#bookStaleMsg')) === '', JSON.stringify(tabMode));
  const stale = await p.evaluate(async () => {
    book.known = '{"people":[]}'; // le carnet de la rédaction enregistré n'est plus celui que la page a lu
    carnetChanged({ data: 'écrit-ailleurs-2' });
    book.people[0] = { ...book.people[0], notes: 'Perdue', rev: book.people[0].rev + 1, modified: Date.now() };
    await persistBook();
    return { msg: document.getElementById('bookStaleMsg').textContent, notes: (await Carnet.adminGet()).book.people[0].notes };
  });
  check('carnet de la rédaction changé ailleurs : rechargé, et la page dit que la modification n’a pas été enregistrée', stale.msg.includes('modifié dans un autre onglet')
    && stale.msg.includes('pas été enregistrée') && stale.notes === 'Gardée sans clé de session', JSON.stringify(stale));

  // --- Verrou venu d'ailleurs : la clé de session reste ; « Verrouiller » l'efface ---
  const sessKey = () => sw.evaluate(() => chrome.storage.session.get('carnetSessionKey').then((x) => Boolean(x.carnetSessionKey)));
  await p.evaluate(() => onCarnetLocked(t('admin.lock.changed')));
  await p.waitForSelector('#lockView:not([hidden])');
  check('verrou venu d’ailleurs : la boîte, la clé de session gardée (lock(true))', await sessKey() && !(await p.evaluate(() => Carnet.isUnlocked())) && !(await visible(p, '#rubs')));
  const lockWords = await sectionText(p, '#lockView');
  check('boîte de déverrouillage : aucun mot de cryptographie ni « clé »', !CRYPTO.test(lockWords) && !/clé/i.test(lockWords), lockWords);
  await p.fill('#unlockPass', PERSO);
  await p.click('#unlockGo');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  await p.click('#lockNow');
  await p.waitForSelector('#lockView:not([hidden])');
  check('« Verrouiller » : la clé de session effacée', !(await sessKey()));
  await shot(p, '2-verrouille');
  check('textes du parcours principal sans « clé » : déverrouillage, carnet désactivé, repartir', await p.evaluate(() => ['admin.lock.help', 'admin.carnetOff.text', 'admin.carnetNew.text', 'admin.restart.ask']
    .every((k) => !/clé|empreinte|signature/i.test(I18N.fr[k]) && !/\bkey\b|fingerprint|signature/i.test(I18N.en[k]))));

  // Thème sombre (captures).
  if (shots) {
    await p.fill('#unlockPass', PERSO);
    await p.click('#unlockGo');
    await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
    await p.emulateMedia({ colorScheme: 'dark' });
    await go(p, 'carnet');
    await shot(p, '6-sombre');
  }

  console.log('erreurs', JSON.stringify(errs));
  if (logged.length) console.log('console', JSON.stringify(logged));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
