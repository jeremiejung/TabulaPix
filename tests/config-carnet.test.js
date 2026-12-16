// Export de configuration complet : le carnet de photographes y va, chiffré (l'enveloppe enregistrée, jamais
// les fiches en clair ni la phrase secrète), avec son activation et son serveur de cartes ; partie cochée d'office
// s'il existe, absente sinon. Les codes de partage ne le portent jamais. Import : restauré s'il n'y a pas de carnet
// ici (la phrase de l'export l'ouvre) ; sinon gardé, sauf si « Remplacer le carnet de cet ordinateur » est coché ;
// une enveloppe abîmée est écartée avec un message, le reste s'importe ; un onglet du carnet ouvert se verrouille.
const { chromium } = require('playwright');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue', PASS2 = 'une autre phrase bien longue';
const T = { timeout: 15000 };

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 900, height: 900 }, acceptDownloads: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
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
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exportOk')]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  const file = JSON.parse(text);
  check('export : l’enveloppe chiffrée telle qu’enregistrée, avec activation et serveur de cartes', file.carnet && file.carnet.envelope.data === env1.data && file.carnet.envelope.kdf.salt === env1.kdf.salt && file.carnet.enabled === true && file.carnet.tiles === 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' && file.contains.includes('carnet'), JSON.stringify(file.carnet || {}).slice(0, 200));
  check('export : aucun nom, téléphone, e-mail ni phrase secrète en clair', !/Zylberstein|12 34 56 78|\+33612345678|ana@example\.org|Lyon|phrase de test/.test(text));
  check('export : un fichier complet reste lisible par les versions précédentes', file.minReaderVersion === 1 && file.formatVersion === 9, JSON.stringify({ min: file.minReaderVersion, v: file.formatVersion }));
  // Décoché : pas de carnet dans le fichier.
  await p.click('#exportBtn'); await p.waitForTimeout(300);
  await p.uncheck('#exportCarnetRow input');
  const [dl2] = await Promise.all([p.waitForEvent('download', T), p.click('#exportOk')]);
  const noC = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
  check('export : partie décochée, pas de carnet', !('carnet' in noC) && !noC.contains.includes('carnet'));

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
  const box1 = await p.evaluate(() => ({ note: !document.getElementById('importCarnetNew').hidden && document.getElementById('importCarnetNew').textContent, opt: !document.getElementById('importCarnetReplaceRow').hidden, ok: !document.getElementById('importOk').disabled }));
  check('import sans carnet ici : il sera restauré (dit), sans case à cocher', box1.note && /restauré/.test(box1.note) && !box1.opt && box1.ok, JSON.stringify(box1));
  await p.click('#importOk'); await p.waitForTimeout(800);
  let st = await all();
  check('import sans carnet ici : enveloppe, activation et serveur de cartes restaurés', st.carnet && st.carnet.data === env1.data && st.carnetEnabled === true && st.carnetTiles === 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', JSON.stringify(Object.keys(st)));
  check('import : message « Carnet de photographes restauré : il s’ouvre avec la phrase secrète utilisée lors de l’export. »', (await p.textContent('#backupMsg')).includes("Carnet de photographes restauré : il s'ouvre avec la phrase secrète utilisée lors de l'export."), await p.textContent('#backupMsg'));
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  check('carnet restauré : la phrase de l’export l’ouvre, la fiche est là', await c.evaluate(() => Carnet.list().map((x) => x.lastName).join()) === 'Zylberstein');

  // --- import avec un carnet ici : gardé, sauf case cochée ---
  await c.evaluate(() => Carnet.lock());
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  await makeCarnet(PASS2, 'Ici', '+33 1 00 00 00 00');
  const env2 = (await all()).carnet;
  // Le fichier apporte aussi une agence : sans la case, l'import se fait quand même, sans toucher au carnet d'ici.
  const withAgency = JSON.parse(JSON.stringify(file));
  withAgency.agencies.push({ id: 'custom-maison', builtin: false, name: 'Maison', url: 'https://maison.example/s?q={q}', checked: true });
  await importFile(withAgency);
  const box2 = await p.evaluate(() => { const b = document.getElementById('importCarnetReplace'); return { shown: !document.getElementById('importCarnetReplaceRow').hidden, checked: b.checked, text: document.getElementById('importCarnetReplaceRow').textContent, note: !document.getElementById('importCarnetNew').hidden }; });
  check('import avec un carnet ici : « Remplacer le carnet de cet ordinateur », non cochée, avec l’avertissement', box2.shown && !box2.checked && !box2.note && /Remplacer le carnet de cet ordinateur/.test(box2.text) && /il faudra la phrase secrète du carnet exporté ; celui d'ici sera remplacé/.test(box2.text), JSON.stringify(box2));
  await p.click('#importOk'); await p.waitForTimeout(800);
  check('sans la case : le carnet d’ici est gardé, le reste importé', (await all()).carnet.data === env2.data && (await all()).customAgencies.some((x) => x.name === 'Maison'));
  check('sans la case : le bilan le dit', /carnet de photographes de cet ordinateur est gardé/.test(await p.textContent('#backupMsg')), await p.textContent('#backupMsg'));
  // Avec la case, et un onglet du carnet ouvert : remplacé, l'onglet se verrouille.
  await c.goto(CAR); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS2); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await importFile(file);
  await p.check('#importCarnetReplace'); await p.waitForTimeout(150);
  check('avec la case : « Exporter d’abord » est proposé', await p.isVisible('#importExport'));
  await p.click('#importOk'); await p.waitForTimeout(1000);
  check('avec la case : carnet remplacé par celui du fichier', (await all()).carnet.data === env1.data);
  const locked = await c.evaluate(() => ({ unlocked: Carnet.isUnlocked(), lock: !document.getElementById('lockView').hidden, rows: document.querySelectorAll('#people li').length, msg: document.getElementById('lockMsg').textContent }));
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
  const iters = JSON.parse(JSON.stringify(file)); iters.carnet.envelope.kdf.iterations = 20000000;
  check('enveloppe : plafond d’itérations', await p.evaluate((f) => parseConfigImport(f).carnet === null, iters));
  await importFile(broken);
  const box3 = await p.evaluate(() => ({ carnet: !document.getElementById('importCarnet').hidden, notes: document.getElementById('importNotes').textContent }));
  check('enveloppe abîmée : le message le dit, pas d’option carnet', !box3.carnet && /abîmé : il n'est pas importé/.test(box3.notes), JSON.stringify(box3));
  await p.click('input[name="importMode"][value="replace"]'); await p.waitForTimeout(150);
  await p.click('#importOk'); await p.waitForTimeout(800);
  st = await all();
  check('enveloppe abîmée : le reste est importé, aucun carnet écrit', st.options && st.options.pixpalaceSubdomain === 'casse' && !('carnet' in st), JSON.stringify({ o: st.options, c: 'carnet' in st }));
  check('enveloppe abîmée : le bilan le redit', /abîmé/.test(await p.textContent('#backupMsg')), await p.textContent('#backupMsg'));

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
