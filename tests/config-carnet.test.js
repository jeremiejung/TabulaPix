// Export de configuration complet : le carnet de photographes y va, chiffré (l'enveloppe enregistrée, jamais
// les fiches en clair ni la phrase secrète), avec son activation et son serveur de cartes ; partie cochée d'office
// s'il existe, absente sinon. Les codes de partage ne le portent jamais. Import : restauré s'il n'y a pas de carnet
// ici (la phrase de l'export l'ouvre) ; sinon gardé, sauf si « Remplacer le carnet de cet ordinateur » est coché ;
// une enveloppe abîmée est écartée avec un message, le reste s'importe ; un onglet du carnet ouvert se verrouille.
const { check, PNG, launch } = require('./helpers');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue', PASS2 = 'une autre phrase bien longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 900, height: 900 }, acceptDownloads: true });
  const POP = `chrome-extension://${id}/popup.html`, CAR = `chrome-extension://${id}/carnet.html`;
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetTiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' })));
  const errs = [];
  const watch = (pg) => pg.on('pageerror', (e) => errs.push(e.message));
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));

  // Un carnet avec une fiche (créé dans la page du carnet, seule à pouvoir chiffrer).
  const c = await ctx.newPage(); watch(c);
  const makeCarnet = async (pass, name, phone) => {
    await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
    await c.evaluate(async ({ pass, name, phone }) => { await Carnet.create(pass); await Carnet.save({ firstName: 'Ana', lastName: name, phone, email: 'ana@example.org', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] }); Carnet.lock(); }, { pass, name, phone });
  };
  await makeCarnet(PASS, 'Zylberstein', '+33 6 12 34 56 78');
  const env1 = (await all()).carnet;

  // --- export : la partie « Carnet de photographes (chiffré) », cochée d'office ---
  const p = await ctx.newPage(); watch(p);
  await p.goto(POP); await p.waitForSelector('#list li');
  await p.click('#settings'); await p.waitForTimeout(300);
  await p.click('#exportBtn'); await p.waitForTimeout(300);
  const row = await p.evaluate(() => { const r = document.getElementById('exportCarnetRow'), b = r.querySelector('input'); return { shown: !r.hidden && !!r.offsetParent, checked: b.checked, text: r.textContent }; });
  check('export : partie « Carnet de photographes (chiffré) » cochée d’office', row.shown && row.checked && /Carnet de photographes \(chiffré\)/.test(row.text), JSON.stringify(row));
  check('export : pas de phrase « À décocher… » sous la case', await p.evaluate(() => !document.getElementById('exportCarnetHelp') && !/À décocher/.test(document.getElementById('exportBox').textContent)));
  check('export : petit carnet, pas d’avertissement de taille', await p.evaluate(() => document.getElementById('exportCarnetBig').hidden));
  await p.click('#exportOk'); await p.waitForSelector('#exportDialog[open]', T);
  const dlg = await p.evaluate(() => ({ title: document.getElementById('exTitle').textContent, keep: document.getElementById('exMode-keep').checked, labels: [...document.querySelectorAll('#exportDialog .xp-mode')].map((l) => l.textContent.trim()), fields: !document.getElementById('exNew').hidden, focus: document.activeElement.id }));
  check('Options, export avec le carnet : fenêtre « Phrase secrète du fichier », garder la phrase du carnet par défaut', dlg.title === 'Phrase secrète du fichier' && dlg.keep && dlg.labels.join('|') === 'Garder la phrase secrète du carnet|Choisir une autre phrase' && !dlg.fields && dlg.focus === 'exMode-keep', JSON.stringify(dlg));
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  const file = JSON.parse(text);
  check('export : l’enveloppe chiffrée telle qu’enregistrée, avec activation et serveur de cartes', file.carnet && file.carnet.envelope.data === env1.data && file.carnet.envelope.kdf.salt === env1.kdf.salt && file.carnet.enabled === true && file.carnet.tiles === 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' && file.contains.includes('carnet'), JSON.stringify(file.carnet || {}).slice(0, 200));
  check('export : aucun nom, téléphone, e-mail ni phrase secrète en clair', !/Zylberstein|12 34 56 78|\+33612345678|ana@example\.org|Lyon|phrase de test/.test(text));
  check('export : un fichier complet reste lisible par les versions précédentes', file.minReaderVersion === 1 && file.formatVersion === 9, JSON.stringify({ min: file.minReaderVersion, v: file.formatVersion }));
  // Décoché : pas de carnet dans le fichier.
  await p.click('#exportBtn'); await p.waitForTimeout(300);
  await p.uncheck('#exportCarnetRow input');
  const [dl2] = await Promise.all([p.waitForEvent('download', T), p.click('#exportOk')]);
  check('export sans carnet : pas de fenêtre de phrase secrète', !(await p.evaluate(() => Boolean(document.getElementById('exportDialog') && document.getElementById('exportDialog').open))));
  const noC = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
  check('export : partie décochée, pas de carnet', !('carnet' in noC) && !noC.contains.includes('carnet'));
  check('export sans carnet : format 8 (versions publiées)', noC.formatVersion === 8, String(noC.formatVersion));

  // --- codes de partage : jamais le carnet, même glissé dans un code ---
  const share = await p.evaluate(async () => {
    const r = await buildShareCode({ agencyIds: [AGENCIES[0].id] });
    const m = r.code.match(/^[^:]+:\d+:(.+)$/);
    const json = new TextDecoder().decode(await gunzipBytes(fromB64url(m[1])));
    // Un code piégé qui porterait une enveloppe : ignorée.
    const obj = JSON.parse(json); obj.carnet = { envelope: (await chrome.storage.local.get('carnet')).carnet, enabled: true };
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    const gz = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    const parsed = await parseShareCode(`TabulaPix:1:${toB64url(gz)}`);
    return { json, carnet: parsed && parsed.carnet, err: parsed && parsed.error };
  });
  check('code de partage : aucune clé carnet', share.json.length > 20 && !/carnet/i.test(share.json), share.json.slice(0, 200));
  check('code de partage piégé : le carnet est ignoré', share.carnet === null && !share.err, JSON.stringify(share).slice(0, 200));

  const importFile = async (obj) => {
    await p.goto(POP); await p.waitForSelector('#list li');
    await p.click('#settings'); await p.waitForTimeout(300);
    await p.setInputFiles('#importFile', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) });
    await p.waitForSelector('#importConfirm:not([hidden])', T); await p.waitForTimeout(200);
  };

  // --- import sans carnet ici : restauré, la phrase de l'export l'ouvre ---
  await sw.evaluate(() => chrome.storage.local.remove(['carnet', 'carnetEnabled', 'carnetTiles']));
  await importFile(file);
  const box1 = await p.evaluate(() => ({ note: !document.getElementById('importCarnetNew').hidden && document.getElementById('importCarnetNew').textContent, opt: !document.getElementById('importCarnetMerge').hidden, ok: !document.getElementById('importOk').disabled }));
  check('import sans carnet ici : il sera restauré (dit), une seule case', box1.note && /restauré/.test(box1.note) && !box1.opt && box1.ok, JSON.stringify(box1));
  await p.click('#importOk'); await p.waitForTimeout(800);
  let st = await all();
  check('import sans carnet ici : enveloppe, activation et serveur de cartes restaurés', st.carnet && st.carnet.data === env1.data && st.carnetEnabled === true && st.carnetTiles === 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', JSON.stringify(Object.keys(st)));
  check('import : message « Carnet de photographes restauré : il s’ouvre avec la phrase secrète utilisée lors de l’export. »', (await p.textContent('#backupMsg')).includes("Carnet de photographes restauré : il s'ouvre avec la phrase secrète utilisée lors de l'export."), await p.textContent('#backupMsg'));
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  check('carnet restauré : la phrase de l’export l’ouvre, la fiche est là', await c.evaluate(() => Carnet.list().map((x) => x.lastName).join()) === 'Zylberstein');

  // --- import avec un carnet ici : il suit le mode ---
  await c.evaluate(() => Carnet.lock());
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  await makeCarnet(PASS2, 'Ici', '+33 1 00 00 00 00');
  await sw.evaluate(() => chrome.storage.local.set({ carnetLockMinutes: 15, carnetUnit: 'km' }));
  const env2 = (await all()).carnet;
  const settingsOf = async () => { const s = await all(); return JSON.stringify([s.carnetEnabled, s.carnetTiles, s.carnetLockMinutes, s.carnetUnit]); };
  const set2 = await settingsOf();
  const withAgency = JSON.parse(JSON.stringify(file));
  withAgency.agencies.push({ id: 'custom-maison', builtin: false, name: 'Maison', url: 'https://maison.example/s?q={q}', checked: true });
  Object.assign(withAgency.carnet, { lockMinutes: 240, unit: 'mi' });
  await importFile(withAgency);
  check('autre carnet ici : la case du carnet n’est pas cochée d’office, et il n’y a qu’une case', !(await p.isChecked('#importCarnetPart')) && await p.evaluate(() => document.querySelectorAll('#importCarnet input').length === 1));
  await p.click('#importOk'); await p.waitForTimeout(800);
  const pendingEnv = () => sw.evaluate(async () => (await chrome.storage.session.get('carnetPendingEnvelope')).carnetPendingEnvelope);
  check('case décochée : carnet et réglages inchangés, rien en attente, le reste importé', (await all()).carnet.data === env2.data && (await settingsOf()) === set2 && !(await pendingEnv()) && (await all()).customAgencies.some((x) => x.name === 'Maison'));
  check('case décochée : le bilan le dit', /carnet de photographes de cet ordinateur est gardé/.test(await p.textContent('#backupMsg')), await p.textContent('#backupMsg'));

  // Ajouter, case cochée : rien n'est écrit ici ; le carnet s'ouvre sur un aperçu « Ajouter » seulement.
  for (const x of ctx.pages()) if (x.url().endsWith('/carnet.html') && x !== c) await x.close();
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS2); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await importFile(file);
  await p.check('#importCarnetPart'); await p.waitForTimeout(150);
  const addBox = await p.evaluate(() => ({ text: document.getElementById('importConfirm').textContent, cls: document.getElementById('importOk').className }));
  check('Ajouter avec un carnet ici : annoncé, bouton principal', addBox.text.includes("Les fiches du carnet seront ajoutées dans le carnet de photographes, qui va s'ouvrir.") && addBox.cls === 'primary', JSON.stringify(addBox));
  await p.click('#importOk');
  await c.waitForSelector('#importDialog[open] #imAsk:not([hidden])', T);
  check('Ajouter : carnet et réglages d’ici inchangés', (await all()).carnet.data === env2.data && (await settingsOf()) === set2);
  await p.waitForFunction(() => /Les fiches du carnet seront ajoutées/.test(document.getElementById('backupMsg').textContent), null, T).catch(() => {});
  check('Ajouter : le bilan le dit', (await p.textContent('#backupMsg')).includes('Les fiches du carnet seront ajoutées'), await p.textContent('#backupMsg'));
  check('carnet : phrase du carnet exporté demandée', (await c.textContent('#imPassLabel')) === 'Phrase secrète du carnet exporté');
  // Un verrouillage garde le fichier en attente.
  await c.evaluate(() => { Carnet.lock(); onLocked(); });
  await c.fill('#pass1', PASS2); await c.click('#lockGo');
  await c.waitForSelector('#importDialog[open] #imAsk:not([hidden])', T);
  await c.fill('#imPass', PASS); await c.click('#imGo'); await c.waitForSelector('#imPreview:not([hidden])', T);
  check('carnet : « Ajouter » seulement', await c.isVisible('#imAdd') && await c.isHidden('#imReplace'));
  await c.click('#imAdd'); await c.waitForTimeout(500);
  check('carnet : les fiches sont fusionnées, l’attente est retirée', (await c.evaluate(() => Carnet.list().map((x) => x.lastName).sort().join())) === 'Ici,Zylberstein' && !(await pendingEnv()));

  // Remplacer : enveloppe et réglages du fichier, bouton rouge.
  await importFile(withAgency);
  await p.check('#importCarnetPart');
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  const rep = await p.evaluate(() => ({ text: document.getElementById('importConfirmText').textContent, cls: document.getElementById('importOk').className }));
  check('Remplacer : bouton rouge et la ligne qui le dit', rep.cls === 'danger' && rep.text.includes('Le carnet de cet ordinateur sera remplacé par celui du fichier.'), JSON.stringify(rep));
  check('Remplacer : « Exporter d’abord » est proposé', await p.isVisible('#importExport'));
  await p.click('#importOk'); await p.waitForSelector('#importCarnetStep:not([hidden])', T);
  const step = await p.evaluate(() => ({ title: document.getElementById('importTitleText').textContent, icon: getComputedStyle(document.querySelector('#importConfirmTitle svg')).display !== 'none', order: [...document.querySelectorAll('#importCarnetStep button')].map((b) => b.id).join(), focus: document.activeElement.id, others: document.getElementById('importOk').offsetParent === null && document.querySelector('#importConfirm .import-mode').offsetParent === null }));
  check('Remplacer le carnet : seconde étape, titre à l’icône d’alerte, [Exporter d’abord][Remplacer le carnet][Annuler], Annuler sous le focus', step.title === 'Remplacer le carnet de photographes ?' && step.icon && step.order === 'importCarnetExport,importCarnetGo,importCarnetBack' && step.focus === 'importCarnetBack' && step.others, JSON.stringify(step));
  check('seconde étape : rien d’écrit encore', (await all()).carnet.data !== env1.data);
  await p.click('#importCarnetBack');
  check('Annuler : la première étape revient, focus sur Remplacer', await p.isHidden('#importCarnetStep') && await p.evaluate(() => document.activeElement.id === 'importOk' && document.getElementById('importTitleText').textContent !== 'Remplacer le carnet de photographes ?'));
  await p.click('#importOk'); await p.click('#importCarnetGo'); await p.waitForTimeout(1000);
  check('Remplacer : enveloppe et réglages du fichier', (await all()).carnet.data === env1.data && (await all()).carnetLockMinutes === 240 && (await all()).carnetUnit === 'mi' && !(await pendingEnv()));
  const locked = await c.evaluate(() => ({ unlocked: Carnet.isUnlocked(), lock: !document.getElementById('lockView').hidden, rows: document.querySelectorAll('#people li').length }));
  check('onglet du carnet ouvert : verrouillé, sans fiche en mémoire', !locked.unlocked && locked.lock && locked.rows === 0, JSON.stringify(locked));
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  check('carnet remplacé : il s’ouvre avec la phrase du carnet exporté', await c.evaluate(() => Carnet.list().map((x) => x.lastName).join()) === 'Zylberstein');
  await c.evaluate(() => Carnet.lock());

  // --- enveloppe abîmée : écartée avec un message, le reste s'importe ---
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  const broken = JSON.parse(JSON.stringify(file));
  broken.carnet.envelope.cipher.iv = 'AAAA'; // 3 octets au lieu de 12
  broken.settings.options = { ...(broken.settings.options || {}), pixpalaceSubdomain: 'casse' };
  const parsedBad = await p.evaluate((f) => { const r = parseConfigImport(f); return { carnet: r.carnet, bad: r.summary && r.summary.carnetBad, err: r.error || null }; }, broken);
  check('enveloppe abîmée : refusée à la lecture, sans faire échouer le fichier', parsedBad.carnet === null && parsedBad.bad === true && !parsedBad.err, JSON.stringify(parsedBad));
  const iters = JSON.parse(JSON.stringify(file)); iters.carnet.envelope.kdf.m = 300000;
  check('enveloppe : plafond de mémoire Argon2id', await p.evaluate((f) => parseConfigImport(f).carnet === null, iters));
  await importFile(broken);
  const box3 = await p.evaluate(() => ({ carnet: !document.getElementById('importCarnet').hidden, notes: document.getElementById('importNotes').textContent }));
  check('enveloppe abîmée : le message le dit, pas d’option carnet', !box3.carnet && /abîmé : il n'est pas importé/.test(box3.notes), JSON.stringify(box3));
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  await p.click('#importOk'); await p.waitForTimeout(800);
  st = await all();
  check('enveloppe abîmée : le reste est importé, aucun carnet écrit', st.options && st.options.pixpalaceSubdomain === 'casse' && !('carnet' in st), JSON.stringify({ o: st.options, c: 'carnet' in st }));
  check('enveloppe abîmée : le bilan le redit', /abîmé/.test(await p.textContent('#backupMsg')), await p.textContent('#backupMsg'));

  // --- restauration annoncée, mais un carnet créé entre-temps ailleurs : il est gardé ---
  await sw.evaluate(() => chrome.storage.local.remove(['carnet', 'carnetTiles']).then(() => chrome.storage.local.set({ carnetEnabled: true })));
  await importFile(withAgency);
  check('restauration annoncée (pas de carnet à l’ouverture de la boîte)', await p.evaluate(() => !document.getElementById('importCarnetNew').hidden));
  await makeCarnet(PASS2, 'Entretemps', '+33 1 11 11 11 11');
  const envMid = (await all()).carnet;
  await p.click('#importOk'); await p.waitForTimeout(800);
  check('carnet créé entre-temps : gardé, pas écrasé par la restauration', (await all()).carnet.data === envMid.data && (await all()).customAgencies.some((x) => x.name === 'Maison'));

  // --- autre serveur de cartes, carnet désactivé dans le fichier : le bilan le dit ---
  await sw.evaluate(() => chrome.storage.local.remove(['carnet', 'carnetEnabled', 'carnetTiles']));
  const other = JSON.parse(JSON.stringify(file));
  other.carnet.tiles = 'https://tiles.example.org/{z}/{x}/{y}.png'; other.carnet.enabled = false;
  await importFile(other);
  check('boîte : restauration avec le serveur de cartes nommé', /avec le serveur de cartes : tiles\.example\.org/.test(await p.textContent('#importCarnetNew')), await p.textContent('#importCarnetNew'));
  await p.click('#importOk'); await p.waitForTimeout(800);
  const msgOther = await p.textContent('#backupMsg');
  check('bilan : serveur de cartes nommé, et comment rallumer le carnet', /restauré[^.]*avec le serveur de cartes : tiles\.example\.org/.test(msgOther) && /Cochez Carnet de photographes dans les Options pour l'ouvrir\./.test(msgOther) && (await all()).carnetEnabled === false && (await all()).carnetTiles === other.carnet.tiles, msgOther);
  // --- limites : enveloppe de plus de 8 Mo, fichier de plus de 10 Mo, écriture refusée ---
  const huge = await p.evaluate((f) => { const g = JSON.parse(JSON.stringify(f)); g.carnet.envelope.data = 'A'.repeat(8 * 1024 * 1024 + 4); const r = parseConfigImport(g); return { carnet: r.carnet, bad: r.summary.carnetBad, big: r.summary.carnetBig, err: r.error || null, msg: t('backup.carnet.big') }; }, file);
  check('enveloppe de plus de 8 Mo : écartée comme « trop volumineux » (pas « abîmé »), le fichier reste lisible', huge.carnet === null && huge.big === true && huge.bad === false && !huge.err && /trop volumineux/.test(huge.msg), JSON.stringify({ ...huge, carnet: undefined }));
  await p.goto(POP); await p.waitForSelector('#list li'); await p.click('#settings'); await p.waitForTimeout(300);
  await p.setInputFiles('#importFile', { name: 'big.json', mimeType: 'application/json', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 32) });
  await p.waitForTimeout(500);
  check('fichier de plus de 10 Mo : refusé, avec la limite dite', (await p.textContent('#backupMsg')) === 'Fichier trop gros (10 Mo au plus).', await p.textContent('#backupMsg'));
  const before = await all();
  const another = JSON.parse(JSON.stringify(file)); delete another.carnet; another.contains = another.contains.filter((x) => x !== 'carnet');
  another.agencies.push({ id: 'custom-autre', builtin: false, name: 'Autre', url: 'https://autre.example/s?q={q}', checked: true });
  await importFile(another);
  await p.evaluate(() => { chrome.storage.local.set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded')); });
  await p.click('#importOk'); await p.waitForTimeout(600);
  const wmsg = await p.evaluate(() => ({ text: document.getElementById('backupMsg').textContent, err: document.getElementById('backupMsg').classList.contains('err') }));
  check('écriture refusée (stockage plein) : message d’erreur, rien de modifié', wmsg.err && /n'a pas pu être enregistré/.test(wmsg.text) && JSON.stringify(Object.keys(await all()).sort()) === JSON.stringify(Object.keys(before).sort()), JSON.stringify(wmsg));

  // --- gros carnet (plus de 1 Mo) : l'export prévient que les anciennes versions ne l'ouvriront pas ---
  await sw.evaluate((env) => chrome.storage.local.set({ carnet: { ...env, data: 'A'.repeat(1100 * 1024) } }), env1);
  await p.goto(POP); await p.waitForSelector('#list li'); await p.click('#settings'); await p.waitForTimeout(300);
  await p.click('#exportBtn'); await p.waitForTimeout(800);
  const big = await p.evaluate(() => ({ shown: !document.getElementById('exportCarnetBig').hidden, text: document.getElementById('exportCarnetBig').textContent }));
  check('export de plus de 1 Mo avec le carnet : la note le dit', big.shown && big.text === "Avec le carnet, ce fichier dépasse 1 Mo : les versions plus anciennes de TabulaPix ne pourront pas l'ouvrir.", JSON.stringify(big));
  await p.uncheck('#exportCarnetRow input'); await p.waitForTimeout(200);
  check('carnet décoché : la note disparaît', await p.evaluate(() => document.getElementById('exportCarnetBig').hidden));
  await p.click('#exportCancel');
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));

  // --- sans carnet : pas de ligne à l'export ---
  await p.goto(POP); await p.waitForSelector('#list li');
  await p.click('#settings'); await p.waitForTimeout(300);
  await p.click('#exportBtn'); await p.waitForTimeout(300);
  check('export sans carnet : pas de partie carnet', await p.evaluate(() => document.getElementById('exportCarnetRow').hidden));
  const none = await p.evaluate(() => buildConfigExport());
  check('export sans carnet : aucune clé carnet', !('carnet' in none) && !none.contains.includes('carnet'));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
