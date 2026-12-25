// Partager des fiches (fichier chiffré ou vCard, une ou plusieurs) ; réglages du carnet dans le fichier de
// configuration ; fichier de configuration importé depuis le carnet.
const { check, PNG, launch } = require('./helpers');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue', FILEPASS = 'phrase du fichier partagé';
const T = { timeout: 15000 };
const SHOTS = process.env.CARNET_SHOTS;

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetUnit: 'mi', carnetLockMinutes: 240 })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey'));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(() => ensurePlaces()); // lieux chargés comme carnet ouvert (ici des analyses directes, carnet verrouillé)
  const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'places', 'website', 'links', 'notes'];
  await p.evaluate(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', email: 'ana@example.org', phone: '+33 6 12 34 56 78', website: 'https://ana.example.org', links: ['https://www.instagram.com/ana', 'https://example.net/portfolio'], notes: 'Portraits ; sport,\nnuit \\ studio. ' + 'é'.repeat(120),
      places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }, { city: '', country: 'ML', lat: 12.609, lon: -7.975, whole: true }] });
    await Carnet.save({ lastName: 'Keita', email: 'k@example.org', places: [{ city: 'Nantes', country: 'FR', lat: 47.22, lon: -1.55 }] });
    await Carnet.save({ lastName: 'Autre' });
    people = Carnet.list(); openBook();
  }, PASS);
  await p.waitForSelector('body:not(.locked)', T);
  const original = await p.evaluate(() => Carnet.list());
  const pick = (list, name) => JSON.stringify(FIELDS.map((k) => list.find((x) => x.lastName === name)[k]));
  const card = (name) => p.locator('#people li.card', { hasText: name });
  const dl = async (sel) => { const [d] = await Promise.all([p.waitForEvent('download', T), p.click(sel)]); return { name: d.suggestedFilename(), path: await d.path(), text: fs.readFileSync(await d.path(), 'utf8') }; };
  // Fiches choisies, fichier chiffré : la même fenêtre que l'export, « Choisir une autre phrase » coché d'abord (fichier à donner).
  const seal = async () => {
    await p.waitForSelector('#exportDialog[open]', T);
    check('partage en fichier : « Phrase secrète du fichier », une autre phrase cochée, champs montrés', await p.evaluate(() => document.getElementById('exTitle').textContent === 'Phrase secrète du fichier' && document.getElementById('exMode-other').checked && !document.getElementById('exNew').hidden && document.activeElement.id === 'exPass'));
    await p.fill('#exPass', FILEPASS); await p.fill('#exPass2', FILEPASS); return dl('#exGo');
  };

  // Une fiche : fenêtre, avertissement, vCard.
  const menuPick = async (loc, item) => { await loc.click(); await p.click(item); };
  await menuPick(card('Zylberstein').locator('.share-more'), '#smVcf');
  const dlg = await p.evaluate(() => { const d = document.getElementById('shareDialog'); return { open: d.matches(':modal'), label: document.getElementById(d.getAttribute('aria-labelledby')).textContent, who: document.getElementById('shWho').textContent, focus: document.activeElement.id }; });
  check('« Fiche contact (.vcf)… » : fenêtre nommée, la fiche, focus sur Télécharger', dlg.open && dlg.label === 'Partager : fiche contact (.vcf)' && /Ana Zylberstein/.test(dlg.who) && dlg.focus === 'shGet', JSON.stringify(dlg));
  if (SHOTS) await p.screenshot({ path: SHOTS + '/v10-share.png' });
  await p.keyboard.press('Escape');
  check('Échap ferme, le focus revient au chevron', await p.evaluate(() => !document.getElementById('shareDialog').open && document.activeElement.classList.contains('share-more')));
  await menuPick(card('Zylberstein').locator('.share-more'), '#smVcf');
  check('vCard : avertissement « pas chiffré » avant le téléchargement', await p.isVisible('#shWarn') && /n'est pas chiffré : toute personne qui le reçoit peut le lire/.test(await p.textContent('#shWarn')));
  const vcf = await dl('#shGet');
  const flat = vcf.text.replace(/\r\n /g, '');
  check('vCard 3.0 : nom du fichier et champs', vcf.name === 'photographe-Zylberstein.vcf' && ['VERSION:3.0', 'N:Zylberstein;Ana;;;', 'FN:Ana Zylberstein', 'TEL;TYPE=CELL:+33612345678', 'ADR;TYPE=WORK:;;;Lyon;;;France', 'ADR;TYPE=WORK:;;;;;;Mali', 'URL:https://ana.example.org', 'X-SOCIALPROFILE:https://www.instagram.com/ana'].every((l) => flat.includes(l)) && vcf.text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75), vcf.name + '\n' + vcf.text);
  const back = await p.evaluate((t) => contactsFromVcards([new TextEncoder().encode(t)]).people.map((x) => Carnet.normalize(x)), vcf.text);
  check('vCard relue : mêmes champs', pick(back, 'Zylberstein') === pick(original, 'Zylberstein'), pick(back, 'Zylberstein') + '\n' + pick(original, 'Zylberstein'));

  // Sélection de deux fiches.
  await p.click('#selBtn');
  await p.check('#people input[aria-label="Sélectionner Ana Zylberstein"]');
  await p.check('#people input[aria-label="Sélectionner Keita"]');
  check('sélection : cases nommées, « Partager (2) »', (await p.textContent('#selShare')) === 'Partager (2)' && (await p.$$('#people .pick')).length === 3);
  const hit = await p.evaluate(() => { const h = document.querySelector('#people .pick-hit'), t = h.parentElement.querySelector('.card-tabs'); const a = h.getBoundingClientRect(), b = t.getBoundingClientRect(); return { w: a.width, h: a.height, gap: b.left - a.right }; });
  check('case du mode Sélectionner : cible d’au moins 24 px, écartée des onglets', hit.w >= 24 && hit.h >= 24 && hit.gap >= 4, JSON.stringify(hit));
  const keep = await p.evaluate(() => { const h = document.querySelector('#people .pick-hit'), b = h.querySelector('input'), was = b.checked; const r = h.getBoundingClientRect(); return { was, x: r.left + 2, y: r.top + 2 }; });
  await p.mouse.click(keep.x, keep.y);
  check('clic au bord de la cible : la case change', (await p.evaluate(() => document.querySelector('#people .pick').checked)) !== keep.was);
  await p.mouse.click(keep.x, keep.y);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/v10-select.png' });
  await menuPick(p.locator('#selShareMore'), '#smFile');
  const sealed = await seal();
  await menuPick(p.locator('#selShareMore'), '#smVcf');
  const many = await dl('#shGet');
  check('deux fiches en vCard : un fichier daté, deux cartes', /^photographes-\d{4}-\d\d-\d\d\.vcf$/.test(many.name) && many.text.split('BEGIN:VCARD').length === 3, many.name);
  await p.click('#selBtn'); await p.click('#selBtn');
  check('quitter le mode vide la sélection', (await p.textContent('#selShare')) === 'Partager (0)' && await p.isDisabled('#selShare') && await p.isDisabled('#selShareMore'));

  // Une seule fiche, chiffrée.
  await p.check('#people input[aria-label="Sélectionner Keita"]');
  await menuPick(p.locator('#selShareMore'), '#smFile');
  const one = await seal();

  // Fichiers de configuration : avec les réglages du carnet ; valeurs inconnues écartées.
  const cfg = await p.evaluate(async () => {
    const file = await buildConfigExport(['settings', 'carnet']);
    const bad = JSON.parse(JSON.stringify(file)); Object.assign(bad.carnet, { lockMinutes: 7, unit: 'furlong', tiles: 'http://x', enabled: 'oui' });
    const r = parseConfigImport(bad).carnet, ok = parseConfigImport(file).carnet;
    const bare = JSON.parse(JSON.stringify(file)); delete bare.carnet; bare.contains = ['settings'];
    return { file, bare, ok: [ok.lockMinutes, ok.unit, ok.enabled], bad: [r.lockMinutes, r.unit, r.tiles, r.enabled] };
  });
  check('export : lockMinutes et unit avec le carnet, relus', cfg.file.carnet.lockMinutes === 240 && cfg.file.carnet.unit === 'mi' && JSON.stringify(cfg.ok) === '[240,"mi",true]', JSON.stringify(cfg.ok));
  check('import : valeurs invalides écartées', JSON.stringify(cfg.bad) === '[null,null,null,false]', JSON.stringify(cfg.bad));

  // Autre carnet (effacé puis recréé).
  await p.evaluate(async () => { await Carnet.erase(); });
  await p.reload(); await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.fill('#pass2', PASS); await p.click('#lockGo'); await p.waitForSelector('body:not(.locked)', T);
  const importFile = async (name, text) => { await p.setInputFiles('#importFile', { name, mimeType: 'application/json', buffer: Buffer.from(text) }); };
  const add = async (pass) => { await p.fill('#imPass', pass); await p.click('#imGo'); await p.waitForSelector('#imPreview:not([hidden])', T); await p.click('#imAdd'); await p.waitForFunction(() => !document.getElementById('importDialog').open, null, T); };
  const names = () => p.evaluate(() => Carnet.list().map((x) => x.lastName).sort().join());
  await p.click('#setBtn');
  await importFile('one.json', one.text); await add(FILEPASS);
  check('fiche partagée chiffrée : importée dans un autre carnet', (await names()) === 'Keita', await names());
  await importFile('two.json', sealed.text); await add(FILEPASS);
  check('deux fiches sélectionnées : elles seules, champs gardés', (await names()) === 'Keita,Zylberstein' && pick(await p.evaluate(() => Carnet.list()), 'Zylberstein') === pick(original, 'Zylberstein'), await names());

  await importFile('config.json', JSON.stringify(cfg.bare));
  await p.waitForFunction(() => /carnet/.test(document.getElementById('setMsg').textContent), null, T);
  check('configuration sans carnet : dit', (await p.textContent('#setMsg')) === 'Ce fichier de configuration ne contient pas de carnet.' && !(await p.evaluate(() => document.getElementById('importDialog').open)), await p.textContent('#setMsg'));
  await importFile('config.json', JSON.stringify(cfg.file));
  await p.waitForSelector('#importDialog[open]', T); // le fichier est lu sans attendre : la boîte s'ouvre ensuite
  check('configuration avec carnet : phrase du carnet exporté demandée', (await p.textContent('#imPassLabel')) === 'Phrase secrète du carnet exporté');
  await add(PASS);
  check('configuration : fiches ajoutées', (await names()) === 'Autre,Keita,Zylberstein', await names());
  check('configuration : réglages ignorés, et dit', /Les réglages de TabulaPix contenus dans ce fichier ont été ignorés : pour les importer, passez par les Options de TabulaPix\./.test(await p.textContent('#setMsg')), await p.textContent('#setMsg'));

  // Verrou : la sélection ne reste pas.
  await p.click('#setClose'); await p.click('#selBtn'); await p.click('#people .pick >> nth=0'); await p.click('#lockNow');
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou : mode et sélection effacés', await p.evaluate(() => !selecting && !selected.size && document.getElementById('selBar').hidden));

  // Import par les Options : réglages du carnet annoncés puis repris.
  await sw.evaluate(() => chrome.storage.local.remove(['carnet', 'carnetUnit', 'carnetLockMinutes']));
  const o = await ctx.newPage(); o.on('pageerror', (e) => errs.push(e.message));
  await o.goto(`chrome-extension://${id}/popup.html`); await o.waitForSelector('#list li', T); await o.click('#settings'); await o.waitForTimeout(300);
  await o.setInputFiles('#importFile', { name: 'config.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(cfg.file)) });
  await o.waitForSelector('#importConfirm:not([hidden])', T);
  const said = await o.textContent('#importCarnetSettings');
  check('Options : réglages du carnet annoncés', /carte : OpenStreetMap, verrouillage : 4 h, unité : Miles \(mi\)/.test(said), said);
  await o.click('#importOk'); await o.waitForTimeout(800);
  const st = await sw.evaluate(() => chrome.storage.local.get(null));
  check('Options : réglages du carnet repris', st.carnetUnit === 'mi' && st.carnetLockMinutes === 240 && !!st.carnet, JSON.stringify([st.carnetUnit, st.carnetLockMinutes]));
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})();
