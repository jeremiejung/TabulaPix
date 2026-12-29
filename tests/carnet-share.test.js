// Export et import chiffrés du carnet : aller-retour, fusion « la plus récente gagne »,
// refus nets (sans effet sur le carnet), aperçu, remplacement confirmé, verrou.
const { PNG, launch } = require('./helpers');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PASS = 'phrase de test assez longue';
const FP = 'phrase du fichier longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, undoSeconds: 15 })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const errOf = (fn, arg) => p.evaluate(async ([src, a]) => { try { await (0, eval)(src)(a); return 'ok'; } catch (x) { return x.message; } }, [fn.toString(), arg]);
  const stored = async () => JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet')));
  // Fichier fabriqué à la main (peu d'itérations : le test reste rapide).
  const makeFile = (people, over = {}) => ev(async ([people, over, fp]) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people }, fp, 1000)), ...over }), [people, over, FP]);
  const P = (o) => ({ id: 'x', firstName: '', lastName: 'Z', email: '', phone: '', city: '', country: '', lat: null, lon: null, notes: '', created: 1, modified: 1, ...o });

  await ev((pass) => Carnet.create(pass), PASS);

  // --- aller-retour ---
  await ev(async () => {
    await Carnet.save({ firstName: 'Martin', lastName: 'Durand', email: 'm@ex.org', phone: '03 89 11 22 33', city: 'Colmar' });
    await Carnet.save({ firstName: 'Claire', lastName: 'Petit', phone: '06 99 88 77 66' });
  });
  const orig = await ev(() => Carnet.list());
  const file = await ev((fp) => Carnet.exportSealed(fp), FP);
  check('export : kind et enveloppe', file.kind === 'tabulapix-carnet' && file.v === 2 && file.kdf.name === 'Argon2id' && file.kdf.m === 65536 && typeof file.data === 'string', JSON.stringify(file).slice(0, 200));
  check('export : ni nom ni téléphone en clair', !JSON.stringify(file).includes('Durand') && !JSON.stringify(file).includes('03 89'));
  check('export : le carnet est inchangé', JSON.stringify(await ev(() => Carnet.list())) === JSON.stringify(orig));
  await ev(() => Carnet.erase());
  await ev((pass) => Carnet.create(pass), PASS);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'replace'), [file, FP]);
  const back = await ev(() => Carnet.list());
  check('aller-retour : mêmes fiches (replace dans un carnet vide)', JSON.stringify(back) === JSON.stringify(orig), JSON.stringify(back));
  // Ancien fichier exporté (v1, PBKDF2) : toujours importé.
  const oldFile = await makeFile([P({ id: 'v1', lastName: 'AncienFormat' })]);
  const pvOld = await ev(([f, fp]) => Carnet.previewImport(f, fp), [oldFile, FP]);
  check('ancien fichier v1 (PBKDF2) : lu et importable', oldFile.v === 1 && pvOld.added.length === 1 && pvOld.added[0].lastName === 'AncienFormat', JSON.stringify({ v: oldFile.v, n: pvOld.added.length }));
  await ev(() => Carnet.lock());
  await ev((pass) => Carnet.unlock(pass), PASS);
  check('après import : scellé avec la phrase de l’utilisateur', (await ev(() => Carnet.list())).length === 2);
  check('après import : la phrase du fichier n’ouvre pas le carnet', (await errOf((fp) => Carnet.lock() || Carnet.unlock(fp), FP)) === 'bad-passphrase');
  await ev((pass) => Carnet.unlock(pass), PASS);

  // --- ajouter, la plus récente gagne ---
  await ev(async () => { Carnet.lock(); });
  await ev(async (pass) => { await Carnet.unlock(pass); await Carnet.erase(); await Carnet.create(pass); }, PASS);
  await ev(() => Carnet.restore({ id: 'L1', lastName: 'Durand', firstName: 'Paul', phone: 'B', created: 50, modified: 200 }));
  let f = await makeFile([P({ id: 'F9', lastName: 'Durand', firstName: 'Paul', phone: 'A', modified: 100 })]);
  // pas d'email : ids différents, donc pas un doublon
  let pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [f, FP]);
  check('sans email, même nom, ids différents : pas un doublon', pv.added.length === 1 && pv.updated.length === 0 && pv.unchanged === 0, JSON.stringify(pv));
  // même id : doublon
  f = await makeFile([P({ id: 'L1', lastName: 'Durand', firstName: 'Paul', phone: 'A', modified: 100 })]);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [f, FP]);
  let l = await ev(() => Carnet.list());
  check('ajouter : le local plus récent reste (téléphone B)', l.length === 1 && l[0].phone === 'B', JSON.stringify(l));
  pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [f, FP]);
  check('aperçu : le local gagne = unchanged', pv.unchanged === 1 && pv.updated.length === 0 && pv.added.length === 0, JSON.stringify(pv));
  f = await makeFile([P({ id: 'L1', lastName: 'Durand', firstName: 'Paul', phone: 'A', modified: 300 })]);
  pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [f, FP]);
  check('aperçu : le fichier plus récent est dans updated', pv.updated.length === 1 && pv.updated[0].phone === 'A' && pv.added.length === 0 && pv.unchanged === 0, JSON.stringify(pv));
  check('aperçu : rien n’est appliqué', (await ev(() => Carnet.list()))[0].phone === 'B');
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [f, FP]);
  l = await ev(() => Carnet.list());
  check('ajouter : le fichier plus récent gagne (téléphone A)', l.length === 1 && l[0].phone === 'A' && l[0].modified === 300 && l[0].created === 50, JSON.stringify(l));

  // égalité : le local reste
  f = await makeFile([P({ id: 'L1', lastName: 'Durand', phone: 'T', modified: 300 })]);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [f, FP]);
  check('égalité de modified : le local reste', (await ev(() => Carnet.list()))[0].phone === 'A');

  // --- doublon sans id commun ---
  await ev(() => Carnet.restore({ id: 'L2', firstName: 'Anne', lastName: 'Roux', email: 'anne@ex.org', phone: 'old', modified: 10, created: 10 }));
  f = await makeFile([P({ id: 'F-other', firstName: ' ANNE ', lastName: 'roux', email: ' Anne@EX.org ', phone: 'new', modified: 99 })]);
  pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [f, FP]);
  check('doublon sans id : une mise à jour, pas deux fiches', pv.updated.length === 1 && pv.added.length === 0, JSON.stringify(pv));
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [f, FP]);
  l = await ev(() => Carnet.list());
  const anne = l.filter((x) => x.lastName.toLowerCase() === 'roux');
  check('doublon sans id : une seule fiche, id local gardé, téléphone du fichier', anne.length === 1 && anne[0].id === 'L2' && anne[0].phone === 'new', JSON.stringify(anne));
  check('le carnet compte 2 fiches', l.length === 2);
  // fiche absente : ajoutée
  f = await makeFile([P({ id: 'N1', lastName: 'Nouveau', modified: 5 })]);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [f, FP]);
  check('fiche absente : ajoutée, rien n’est retiré', (await ev(() => Carnet.list())).length === 3);
  // fiche du fichier sans lastName : refus net
  const before0 = await stored();
  f = await makeFile([P({ id: 'N2', lastName: '' })]);
  check('fiche sans nom : refusée (bad-envelope)', (await errOf(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [f, FP])) === 'bad-envelope' && (await stored()) === before0);

  // --- fichiers refusés : le carnet ne bouge pas, octet pour octet ---
  const before = await stored();
  const good = await makeFile([P({ id: 'G', lastName: 'Gentil' })]);
  const bad = {
    'config TabulaPix': { format: 'tabulapix-config', version: 1, settings: { lang: 'fr' } },
    'kind absent': (({ kind, ...r }) => r)(good),
    'kind autre': { ...good, kind: 'autre' },
    'v: 2': { ...good, v: 2 },
    'null': null,
  };
  for (const [name, env] of Object.entries(bad)) {
    for (const [fn, label] of [[([e, fp]) => Carnet.previewImport(e, fp), 'aperçu'], [([e, fp]) => Carnet.applyImport(e, fp, 'add'), 'import'], [([e, fp]) => Carnet.applyImport(e, fp, 'replace'), 'remplacement']]) {
      const r = await errOf(fn, [env, FP]);
      check(`${name} (${label}) : bad-envelope`, r === 'bad-envelope', r);
    }
  }
  const notArray = await ev(async (fp) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: 'oups' }, fp, 1000)) }), FP);
  check('people qui n’est pas une liste : bad-envelope', (await errOf(([e, fp]) => Carnet.applyImport(e, fp, 'replace'), [notArray, FP])) === 'bad-envelope');
  check('mauvaise phrase de fichier : bad-passphrase', (await errOf(([e]) => Carnet.applyImport(e, 'pas la bonne phrase', 'add'), [good])) === 'bad-passphrase');
  check('mauvaise phrase (aperçu) : bad-passphrase', (await errOf(([e]) => Carnet.previewImport(e, 'pas la bonne phrase'), [good])) === 'bad-passphrase');
  check('mode inconnu refusé', (await errOf(([e, fp]) => Carnet.applyImport(e, fp, 'fusion'), [good, FP])) === 'bad-mode');
  check('aucun échec n’a touché au carnet (octet pour octet)', (await stored()) === before);

  // --- fiches du même fichier : pas de fusion entre elles ---
  const pre = await stored();
  await ev(async (pass) => { await Carnet.erase(); await Carnet.create(pass); }, PASS);
  f = await makeFile([P({ id: 'a1', firstName: 'Eva', lastName: 'Lin', email: 'e@ex.org', modified: 5 }), P({ id: 'a2', firstName: 'eva', lastName: 'LIN', email: 'E@ex.org', modified: 9 })]);
  pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [f, FP]);
  check('deux fiches du fichier au même nom et email : 2 à ajouter, 0 mise à jour', pv.added.length === 2 && pv.updated.length === 0, JSON.stringify(pv));
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [f, FP]);
  check('importées dans un carnet vide : 2 fiches', (await ev(() => Carnet.list())).length === 2);
  // clé __proto__ dans une fiche : écartée, rien n'est pollué
  const evil = await ev(async (fp) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: [JSON.parse('{"id":"ev","lastName":"Evil","__proto__":{"polluted":1},"constructor":{"x":1}}')] }, fp, 1000)) }), FP);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [evil, FP]);
  const evilP = (await ev(() => Carnet.list())).find((x) => x.id === 'ev');
  check('clé __proto__ : fiche gardée sans la clé, Object.prototype intact', evilP && !('polluted' in evilP) && !Object.prototype.hasOwnProperty.call(evilP, '__proto__') && !evilP.constructor.x && (await ev(() => ({}).polluted)) === undefined, JSON.stringify(evilP));
  await ev(async (pass) => { await Carnet.erase(); await Carnet.create(pass); }, PASS);
  await sw.evaluate((v) => chrome.storage.local.set({ carnet: JSON.parse(v).carnet }), pre);
  await ev((pass) => { Carnet.lock(); return Carnet.unlock(pass); }, PASS);

  // --- verrou ---
  const goodList = await makeFile([P({ id: 'G', lastName: 'Gentil' })]);
  await ev(() => Carnet.lock());
  check('applyImport verrouillé : locked', (await errOf(([e, fp]) => Carnet.applyImport(e, fp, 'add'), [goodList, FP])) === 'locked');
  check('previewImport verrouillé : locked', (await errOf(([e, fp]) => Carnet.previewImport(e, fp), [goodList, FP])) === 'locked');
  check('exportSealed verrouillé : locked', (await errOf((fp) => Carnet.exportSealed(fp), FP)) === 'locked');
  check('verrouillé : le carnet ne bouge pas', (await stored()) === before);
  await ev((pass) => Carnet.unlock(pass), PASS);

  // --- remplacer ---
  f = await makeFile([P({ id: 'R1', lastName: 'Seul', phone: '1', modified: 5 })]);
  pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [f, FP]);
  check('aperçu : nombre de fiches locales retirées en mode remplacer', pv.removed === 3 && pv.added.length === 1, JSON.stringify(pv));
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'replace'), [f, FP]);
  l = await ev(() => Carnet.list());
  check('remplacer : le carnet devient exactement le fichier', l.length === 1 && l[0].id === 'R1' && l[0].lastName === 'Seul', JSON.stringify(l));
  await ev(() => Carnet.lock());
  await ev((pass) => Carnet.unlock(pass), PASS);
  check('remplacer : scellé avec la phrase de l’utilisateur', (await ev(() => Carnet.list())).length === 1);

  // ============ Interface ============
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await ev(() => Carnet.erase().then(() => Carnet.create('phrase de test assez longue')));
  await ev(async () => {
    await Carnet.save({ firstName: 'Martin', lastName: 'Durand', email: 'm@ex.org', phone: '03 89 11 22 33' });
    await Carnet.save({ firstName: 'Claire', lastName: 'Petit', phone: '06 99 88 77 66' });
  });
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 2, null, T);

  // export : validations
  await p.click('#setBtn'); await p.click('#exportBtn');
  await p.waitForSelector('#exportDialog[open]', T);
  check('Réglages : plus de ligne « Le fichier est chiffré par sa propre phrase secrète. »', await p.evaluate(() => !/propre phrase/.test(document.getElementById('setPanel').textContent)));
  const xp = await p.evaluate(() => ({ title: document.getElementById('exTitle').textContent, keep: document.getElementById('exMode-keep').checked, fields: !document.getElementById('exNew').hidden, focus: document.activeElement.id, labelled: document.getElementById('exportDialog').getAttribute('aria-labelledby') }));
  check('export : « Phrase secrète du fichier », garder celle du carnet coché, aucun champ, focus sur le choix', xp.title === 'Phrase secrète du fichier' && xp.keep && !xp.fields && xp.focus === 'exMode-keep' && xp.labelled === 'exTitle', JSON.stringify(xp));
  await p.check('#exMode-other');
  const xo = await p.evaluate(() => ({ fields: !document.getElementById('exNew').hidden, cur: !document.getElementById('exCur').hidden, focus: document.activeElement.id, help: document.getElementById('exHelp').textContent }));
  check('export : « Choisir une autre phrase » montre la phrase et sa confirmation (pas la phrase actuelle : carnet ouvert), le focus reste sur le choix', xo.fields && !xo.cur && xo.focus === 'exMode-other' && xo.help === 'À transmettre à part.', JSON.stringify(xo));
  await p.fill('#exPass', 'onze caract'); await p.fill('#exPass2', 'onze caract');
  await p.click('#exGo');
  check('export : phrase de 11 caractères refusée', /12/.test(await p.textContent('#exMsg')), await p.textContent('#exMsg'));
  await p.fill('#exPass', FP); await p.fill('#exPass2', FP + 'x');
  await p.click('#exGo');
  check('export : confirmation différente refusée', (await p.textContent('#exMsg')).length > 0 && (await p.isVisible('#exportDialog')));
  await p.fill('#exPass2', FP);
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  const name = dl.suggestedFilename();
  const body = fs.readFileSync(await dl.path(), 'utf8');
  check('fichier téléchargé : nom tabulapix-carnet-AAAA-MM-JJ.json', /^tabulapix-carnet-\d{4}-\d{2}-\d{2}\.json$/.test(name), name);
  check('fichier téléchargé : ni nom ni téléphone en clair', !/Durand|Petit|03 89|06 99|m@ex\.org/.test(body));
  const parsed = JSON.parse(body);
  check('fichier téléchargé : kind et enveloppe', parsed.kind === 'tabulapix-carnet' && parsed.v === 2 && parsed.kdf.name === 'Argon2id', body.slice(0, 120));
  await p.waitForSelector('#exportDialog', { state: 'hidden', ...T });
  check('export : message de confirmation', /exporté|Exporté/.test(await p.textContent('#setMsg')), await p.textContent('#setMsg'));
  const dlPath = await dl.path();
  check('autre phrase : sel neuf (différent de celui du carnet)', parsed.kdf.salt !== JSON.parse(await stored()).carnet.kdf.salt);

  // export : garder la phrase du carnet (par défaut) — même sel et mêmes réglages que le carnet, iv neuf, et la phrase du carnet l'ouvre
  await p.click('#exportBtn'); await p.waitForSelector('#exportDialog[open]', T);
  check('export rouvert : les champs sont vides, « garder » de nouveau coché', await p.evaluate(() => document.getElementById('exMode-keep').checked && !document.getElementById('exPass').value && !document.getElementById('exPass2').value));
  const [dlK] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  const keepBody = fs.readFileSync(await dlK.path(), 'utf8'), keepFile = JSON.parse(keepBody), envNow = JSON.parse(await stored()).carnet;
  check('garder : fichier tabulapix-carnet v2, sel et réglages Argon2id du carnet, iv neuf, rien en clair', keepFile.kind === 'tabulapix-carnet' && keepFile.v === 2 && keepFile.kdf.salt === envNow.kdf.salt && keepFile.kdf.m === envNow.kdf.m && keepFile.kdf.t === envNow.kdf.t && keepFile.cipher.iv !== envNow.cipher.iv && !/Durand|Petit|03 89|06 99/.test(keepBody), keepBody.slice(0, 160));
  await p.waitForFunction(() => /Il s'ouvre avec la phrase secrète du carnet/.test(document.getElementById('setMsg').textContent), null, T).catch(() => {}); // le message suit le téléchargement : l'attendre
  check('garder : message « Il s’ouvre avec la phrase secrète du carnet. »', /Il s'ouvre avec la phrase secrète du carnet/.test(await p.textContent('#setMsg')), await p.textContent('#setMsg'));
  const opened = await ev(async ([f, a, b]) => { const r = {}; try { r.carnet = (await openCarnet(f, a)).people.length; } catch (x) { r.carnet = x.message; } try { await openCarnet(f, b); r.other = 'ok'; } catch (x) { r.other = x.message; } return r; }, [keepFile, PASS, FP]);
  check('garder : la phrase du carnet ouvre le fichier (2 fiches), une autre non', opened.carnet === 2 && opened.other === 'bad-passphrase', JSON.stringify(opened));
  const keepPath = `${require('os').tmpdir()}/carnet-keep-${process.pid}.json`;
  fs.writeFileSync(keepPath, keepBody);
  await p.setInputFiles('#importFile', keepPath);
  await p.waitForSelector('#importDialog[open]', T);
  await p.fill('#imPass', PASS); await p.click('#imGo');
  await p.waitForSelector('#imPreview:not([hidden])', T);
  check('garder : import du fichier avec la phrase du carnet, aperçu « déjà présentes : 2 »', /déjà présentes : 2/.test(await p.textContent('#imPreview')), await p.textContent('#imPreview'));
  await p.click('#imCancel'); await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
  // Ancien fichier (v1, PBKDF2, sa propre phrase) : toujours lu.
  const oldFile2 = await makeFile([P({ id: "old1", lastName: 'Ancien' })]);
  const oldPath = `${require('os').tmpdir()}/carnet-old-${process.pid}.json`;
  fs.writeFileSync(oldPath, JSON.stringify(oldFile2));
  await p.setInputFiles('#importFile', oldPath);
  await p.waitForSelector('#importDialog[open]', T);
  await p.fill('#imPass', FP); await p.click('#imGo');
  await p.waitForSelector('#imPreview:not([hidden])', T);
  check('ancien format (v1, PBKDF2) : toujours importable, aperçu « à ajouter : 1 »', oldFile2.v === 1 && /à ajouter : 1/.test(await p.textContent('#imPreview')), await p.textContent('#imPreview'));
  await p.click('#imCancel'); await p.waitForSelector('#importDialog', { state: 'hidden', ...T });

  // import : mauvais fichier
  const tmp = require('os').tmpdir();
  const junk = `${tmp}/carnet-junk-${process.pid}.json`;
  fs.writeFileSync(junk, JSON.stringify({ format: 'tabulapix-config', settings: {} }));
  const beforeUi = await stored();
  await p.setInputFiles('#importFile', junk);
  await p.waitForFunction(() => /pas un carnet|illisible|ne contient pas de carnet/i.test(document.querySelector('#setMsg').textContent), null, T);
  check('import d’un fichier de configuration : refus net', !(await p.isVisible('#importDialog')) && (await stored()) === beforeUi, await p.textContent('#setMsg'));
  check('erreur d’import : en haut des Réglages ouverts, avec l’icône d’erreur des messages de la fenêtre', await p.evaluate(() => { const m = document.getElementById('setMsg'); return document.getElementById('setPanel').open && m.classList.contains('err') && getComputedStyle(m, '::before').maskImage.includes('svg') && m.getBoundingClientRect().top < 200 && !document.getElementById('bookMsg').textContent; }));
  fs.writeFileSync(junk, 'pas du json');
  await p.setInputFiles('#importFile', junk);
  await p.waitForFunction(() => /pas un carnet|illisible|ne contient pas de carnet/i.test(document.querySelector('#setMsg').textContent), null, T);
  check('import d’un texte quelconque : refus net', (await stored()) === beforeUi);
  // Fichier de plus de 10 Mo : refusé avant d'être lu.
  await p.evaluate(() => { document.getElementById('setMsg').textContent = ''; });
  await p.setInputFiles('#importFile', { name: 'gros.json', mimeType: 'application/json', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 32) });
  await p.waitForFunction(() => /trop gros/i.test(document.querySelector('#setMsg').textContent), null, T);
  check('import d’un fichier de plus de 10 Mo : refusé avant lecture', !(await p.isVisible('#importDialog')) && (await stored()) === beforeUi, await p.textContent('#setMsg'));

  // import : un fichier avec 8 nouvelles fiches, une mise à jour, une identique
  const people = [];
  for (let i = 1; i <= 7; i++) people.push(P({ id: 'n' + i, lastName: 'Nom' + i, firstName: 'Pr' + i, modified: 5 }));
  const martin = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Durand');
  const claire = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Petit');
  people.push({ ...martin, phone: 'NOUVEAU', modified: martin.modified + 1000 });
  people.push({ ...claire });
  const fileEnv = await makeFile(people);
  const share = `${tmp}/carnet-share-${process.pid}.json`;
  fs.writeFileSync(share, JSON.stringify(fileEnv));
  await p.setInputFiles('#importFile', share);
  await p.waitForSelector('#importDialog[open]', T);
  await p.fill('#imPass', 'pas la bonne phrase');
  await p.click('#imGo');
  await p.waitForFunction(() => /incorrecte/i.test(document.querySelector('#imMsg').textContent), null, T);
  check('import : mauvaise phrase, message clair, on peut réessayer', (await stored()) === beforeUi && (await p.isVisible('#imPass')), await p.textContent('#imMsg'));
  await p.fill('#imPass', FP);
  await p.click('#imGo');
  await p.waitForSelector('#imPreview:not([hidden])', T);
  const pvText = await p.textContent('#imPreview');
  check('aperçu : à ajouter : 7, trois noms puis « et 4 autres » (règle commune)', /à ajouter : 7 \([^,]+, [^,]+, [^,]+ et 4 autres\)/.test(pvText) && /Nom1/.test(pvText) && !/Nom7/.test(pvText), pvText);
  check('aperçu : mises à jour : 1 avec le nom', /mises à jour : 1/.test(pvText) && /Martin Durand/.test(pvText), pvText);
  check('aperçu : déjà présentes : 1', /déjà présentes : 1/.test(pvText), pvText);
  check('aperçu : « Ajouter » est le bouton par défaut', (await p.evaluate(() => document.activeElement.id)) === 'imAdd' && /primary/.test(await p.getAttribute('#imAdd', 'class')));
  check('aperçu : rien n’a changé', (await stored()) === beforeUi);
  // Carnet changé dans un autre onglet : pendant le recalcul de l'aperçu, ni « Ajouter » ni « Remplacer ».
  const recalc = await p.evaluate(() => {
    const el = (id) => document.getElementById(id);
    const run = refreshImportPreview();
    const st = { add: el('imAdd').disabled, rep: el('imReplace').disabled };
    askReplace(); // un clic sur « Remplacer » pendant le recalcul : rien
    st.confirm = !el('imConfirm').hidden;
    return run.then(() => ({ ...st, after: !el('imAdd').disabled && !el('imReplace').disabled && !el('imPreview').hidden }));
  });
  check('aperçu recalculé : « Ajouter » et « Remplacer » désactivés pendant le calcul, « Remplacer » sans effet, rendus ensuite',
    recalc.add && recalc.rep && !recalc.confirm && recalc.after, JSON.stringify(recalc));
  await p.click('#imCancel');
  await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
  check('Annuler : fermé, carnet inchangé', (await stored()) === beforeUi);

  // Remplacer demande une seconde confirmation
  await p.setInputFiles('#importFile', share);
  await p.waitForSelector('#importDialog[open]', T);
  await p.fill('#imPass', FP); await p.click('#imGo');
  await p.waitForSelector('#imPreview:not([hidden])', T);
  await p.click('#imReplace');
  await p.waitForSelector('#imConfirm:not([hidden])', T);
  const cf = (await p.textContent('#imTitle')) + ' ' + (await p.textContent('#imConfirm'));
  const anat = await p.evaluate(() => ({ icon: !!document.querySelector('#imTitle.warn-title svg'), order: [...document.querySelectorAll('#imConfirm .acts button')].map((b) => b.id).join(), focus: document.activeElement.id, go: !document.getElementById('imReplaceGo').disabled }));
  check('Remplacer : titre à l’icône d’alerte, [Exporter d’abord][Remplacer le carnet][Annuler], Annuler sous le focus', anat.icon && anat.order === 'imExportFirst,imReplaceGo,imBack' && anat.focus === 'imBack' && anat.go, JSON.stringify(anat));
  check('Remplacer : la fiche modifiée et les 7 ajouts comptés, aucune disparition', /\(9 fiches\)/.test(cf) && /1 fiche modifiée ici reviendra à la version du fichier : Martin Durand/.test(cf) && /7 fiches du fichier seront ajoutées/.test(cf) && !/disparaîtr/.test(cf) && /ne peut pas être annulée/.test(cf), cf);
  // « Exporter d'abord » : la fenêtre d'export par-dessus, puis retour à la confirmation, qui le dit.
  await p.click('#imExportFirst'); await p.waitForSelector('#exportDialog[open]', T);
  await p.check('#exMode-other'); await p.fill('#exPass', FP); await p.fill('#exPass2', FP);
  await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  await p.waitForSelector('#exportDialog', { state: 'hidden', ...T });
  const ef = await p.evaluate(() => ({ confirm: !document.getElementById('imConfirm').hidden && document.getElementById('importDialog').open, msg: document.getElementById('imExportMsg').textContent, focus: document.activeElement.id }));
  check('Remplacer → « Exporter d’abord » : export fait, la confirmation reste, le dit, focus revenu', ef.confirm && /Carnet exporté/.test(ef.msg) && ef.focus === 'imExportFirst', JSON.stringify(ef));
  check('Remplacer : rien n’a changé avant la confirmation', (await stored()) === beforeUi);
  await p.click('#imBack');
  await p.waitForSelector('#imPreview:not([hidden])', T);
  // Ajouter
  await p.click('#imAdd');
  await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 9, null, T);
  const after = await ev(() => Carnet.list());
  check('Ajouter : 9 fiches, la mise à jour est appliquée', after.length === 9 && after.find((x) => x.id === martin.id).phone === 'NOUVEAU', JSON.stringify(after.map((x) => x.lastName)));
  check('Ajouter : message de résultat', /7/.test(await p.textContent('#setMsg')), await p.textContent('#setMsg'));

  // Remplacer, avec des fiches locales qui disparaissent
  fs.writeFileSync(share, JSON.stringify(await makeFile([P({ id: 'only', lastName: 'Unique', modified: 5 })])));
  await p.setInputFiles('#importFile', share);
  await p.waitForSelector('#importDialog[open]', T);
  await p.fill('#imPass', FP); await p.click('#imGo');
  await p.waitForSelector('#imPreview:not([hidden])', T);
  await p.click('#imReplace');
  await p.waitForSelector('#imConfirm:not([hidden])', T);
  check('Remplacer : « 9 fiches… disparaîtront », trois noms puis « et 6 autres »', /9 fiches de ce carnet, absentes du fichier, disparaîtront : [^,]+, [^,]+, [^,]+ et 6 autres/.test(await p.textContent('#imConfirm')), await p.textContent('#imConfirm'));
  await p.click('#imReplaceGo');
  await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 1, null, T);
  check('Remplacer : le carnet est exactement le fichier', (await ev(() => Carnet.list()))[0].lastName === 'Unique');

  // Résumé de « Remplacer » : contenu identique, puis 2 fiches absentes du fichier et 1 modifiée.
  const summary = async () => {
    await p.setInputFiles('#importFile', share);
    await p.waitForSelector('#importDialog[open]', T);
    await p.fill('#imPass', FP); await p.click('#imGo');
    await p.waitForSelector('#imPreview:not([hidden])', T);
    await p.click('#imReplace');
    await p.waitForSelector('#imConfirm:not([hidden])', T);
    const lines = [await p.textContent('#imTitle'), ...await p.$$eval('#imConfirmText p', (l) => l.map((x) => x.textContent))];
    lines.disabled = await p.isDisabled('#imReplaceGo');
    await p.click('#imBack'); await p.click('#imCancel');
    await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
    return lines;
  };
  fs.writeFileSync(share, JSON.stringify(await makeFile(await ev(() => Carnet.list()))));
  let lines = await summary();
  check('Remplacer, contenu identique : « mêmes fiches », rien d’autre, « Remplacer le carnet » grisé', lines.join('|') === 'Remplacer le carnet par le contenu du fichier (1 fiche) ?|Le fichier contient les mêmes fiches que ce carnet.' && lines.disabled, JSON.stringify(lines));
  await ev(async () => {
    await Carnet.save({ ...Carnet.list()[0], phone: '1234567' });
    await Carnet.save({ firstName: 'Ada', lastName: 'Une' });
    await Carnet.save({ firstName: 'Béa', lastName: 'Deux' });
    people = Carnet.list(); render();
  });
  lines = await summary();
  check('Remplacer : 2 absentes et 1 modifiée, avec les noms', lines.length === 4 && lines[1].startsWith('– 2 fiches de ce carnet, absentes du fichier, disparaîtront : ') && /Ada Une/.test(lines[1]) && /Béa Deux/.test(lines[1]) && lines[2] === '– 1 fiche modifiée ici reviendra à la version du fichier : Unique', JSON.stringify(lines));

  // verrou pendant l'aperçu
  fs.writeFileSync(share, JSON.stringify(await makeFile([P({ id: 'z', lastName: 'Zed', modified: 5 })])));
  await p.setInputFiles('#importFile', share);
  await p.waitForSelector('#importDialog[open]', T);
  await p.fill('#imPass', FP); await p.click('#imGo');
  await p.waitForSelector('#imPreview:not([hidden])', T);
  const beforeLock = await stored();
  await p.evaluate(() => Carnet.lock());
  await p.click('#imAdd', { force: true, noWaitAfter: true }).catch(() => {});
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrouillé pendant l’aperçu : l’import est refusé et dit', !(await p.isVisible('#importDialog')) && /verrouill/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  check('verrouillé pendant l’aperçu : carnet inchangé', (await stored()) === beforeLock);

  // --- coordonnées hors limites dans un fichier importé : écartées, la fiche s'ouvre et se supprime ---
  const within = (pr, ms = 20000) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé (page figée ?)')), ms))]);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  for (const [hid, lat, lon] of [['huge', 1e300, 1e300], ['far', 9999, 5]]) {
    fs.writeFileSync(share, JSON.stringify(await makeFile([P({ id: hid, lastName: 'Hors' + hid, lat, lon, modified: 5 })])));
    await p.setInputFiles('#importFile', share);
    await p.waitForSelector('#importDialog[open]', T);
    await p.fill('#imPass', FP); await p.click('#imGo');
    await p.waitForSelector('#imPreview:not([hidden])', T);
    await p.click('#imAdd');
    await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
    const rec = (await ev(() => Carnet.list())).find((x) => x.id === hid);
    check(`lat ${lat}, lon ${lon} : enregistrée sans coordonnées`, rec && rec.lat === null && rec.lon === null, JSON.stringify(rec));
    let opened = false, gone = false;
    try {
      await within(p.click(`#people li[data-id="${hid}"] .edit`, T));
      await within(p.waitForSelector('#personForm:not([hidden])', T));
      opened = true;
      await within(p.click('#pfDelete', T));
      await within(p.waitForFunction((h) => !Carnet.list().some((x) => x.id === h), hid, T));
      gone = true;
    } catch (e) { console.log('  ', e.message); }
    check(`lat ${lat}, lon ${lon} : le formulaire s’ouvre`, opened);
    check(`lat ${lat}, lon ${lon} : la fiche se supprime`, gone);
    if (!opened) break; // page figée : la suite ne répondrait pas
  }

  // --- verrou pendant l'export ou pendant la lecture d'un import : un message le dit toujours ---
  if (!(await p.isVisible('#bookView'))) { await p.fill('#pass1', PASS); await p.click('#lockGo'); await p.waitForSelector('#bookView', { state: 'visible', ...T }); }
  await ev(() => { window.__seal = sealCarnet; window.sealCarnet = async (...a) => { const r = await window.__seal(...a); Carnet.lock(); return r; }; });
  await p.click('#setBtn'); await p.click('#exportBtn');
  await p.waitForSelector('#exportDialog[open]', T);
  await p.check('#exMode-other'); await p.fill('#exPass', FP); await p.fill('#exPass2', FP);
  await p.click('#exGo');
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou pendant l’export : fenêtre fermée, message', !(await p.isVisible('#exportDialog')) && /verrouill/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  await ev(() => { window.sealCarnet = window.__seal; });
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  fs.writeFileSync(share, JSON.stringify(await makeFile([P({ id: 'q1', lastName: 'Quand', modified: 5 })])));
  await p.setInputFiles('#importFile', share);
  await p.waitForSelector('#importDialog[open]', T);
  await ev(() => { window.__open = openCarnet; window.openCarnet = async (...a) => { const r = await window.__open(...a); Carnet.lock(); return r; }; });
  await p.fill('#imPass', FP); await p.click('#imGo');
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou pendant la lecture de l’import : fenêtre fermée, message', !(await p.isVisible('#importDialog')) && /verrouill/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  await ev(() => { window.openCarnet = window.__open; });

  // --- verrou à la lecture du fichier d'import (avant la phrase) : un message le dit ---
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await ev(() => { const jp = JSON.parse; JSON.parse = (...a) => { JSON.parse = jp; Carnet.lock(); return jp(...a); }; });
  await p.setInputFiles('#importFile', share);
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou à la lecture du fichier d’import : message', !(await p.isVisible('#importDialog')) && /verrouill/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));

  console.log('erreurs', JSON.stringify(errs));
  for (const f of [junk, share]) { try { fs.unlinkSync(f); } catch {} }
  await within(ctx.close(), 10000).catch(() => {});
  process.exit(failed ? 1 : 0);
})();
