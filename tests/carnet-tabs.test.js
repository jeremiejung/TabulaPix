// Deux écrivains du même carnet : deux onglets carnet.html ouverts, les Options qui effacent.
// Une écriture qui n'est pas celle de la page est relue sans verrou par l'autre onglet (verrou seulement si le carnet a
// été verrouillé, sa phrase changée, ou une écriture de la page est en vol) ; une écriture préparée sur une version
// périmée du carnet est refusée (stale), une écriture après effacement aussi (erased).
// Pour rendre les courses déterministes, le chiffrement d'une page est retenu par une « barrière ».
const { PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PASS = 'phrase de test assez longue';
const PASS2 = 'autre phrase secrète longue';
const T = { timeout: 15000 };
const CHANGED = /modifié dans un autre onglet/;

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  const URL_ = `chrome-extension://${id}/carnet.html`;
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, undoSeconds: 15 })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const errs = [];
  const page = async () => {
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message));
    await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // nouvel onglet sans la clé de session : le verrou
    await pg.goto(URL_); await pg.waitForSelector('#lockView:not([hidden])', T);
    return pg;
  };
  const errOf = (pg, fn, arg) => pg.evaluate(async ([src, a]) => { try { await (0, eval)(src)(a); return 'ok'; } catch (x) { return x.message; } }, [fn.toString(), arg]);
  const unlockUI = async (pg, pass = PASS) => {
    await pg.waitForSelector('#lockView:not([hidden])', T);
    await pg.fill('#pass1', pass); await pg.click('#lockGo');
    await pg.waitForSelector('#bookView', { state: 'visible', ...T });
  };
  const addUI = async (pg, last) => {
    await pg.click('#addBtn');
    await pg.waitForSelector('#personForm:not([hidden])', T);
    await pg.fill('#pfLast', last);
    await pg.click('#pfSave');
    await pg.waitForSelector('#personForm', { state: 'hidden', ...T });
  };
  // Barrière : le prochain chiffrement de la page attend release().
  const gate = (pg) => pg.evaluate(() => {
    window.__gate = new Promise((r) => { window.__release = r; });
    if (!window.__origSeal) window.__origSeal = sealCarnetWithKey;
    sealCarnetWithKey = async (...a) => { await window.__gate; return window.__origSeal(...a); };
  });
  const release = (pg) => pg.evaluate(() => { window.__release(); sealCarnetWithKey = window.__origSeal; });
  // Noms enregistrés, lus dans une page à part qui déchiffre le stockage.
  const storedNames = (pg, pass = PASS) => pg.evaluate(async (pass) => {
    const d = await chrome.storage.local.get('carnet');
    if (!d.carnet) return null;
    try { return (await openCarnet(d.carnet, pass)).people.map((x) => x.lastName).sort().join(); } catch (e) { return e.message; }
  }, pass);

  const A = await page();
  await A.evaluate((p) => Carnet.create(p), PASS);
  await A.evaluate(() => Carnet.save({ lastName: 'Initiale' }));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session : le verrou
  await A.reload();
  const B = await page();
  await unlockUI(A); await unlockUI(B);

  const rows = (pg) => pg.$$eval('#people li[data-id] h3', (l) => l.map((x) => x.textContent.trim()).sort().join());
  const waitRows = (pg, want) => pg.waitForFunction((w) => [...document.querySelectorAll('#people li[data-id] h3')].map((x) => x.textContent.trim()).sort().join() === w, want, T).catch(() => {});
  const open = async (pg) => await pg.isVisible('#bookView') && !(await pg.isVisible('#lockView')) && (await pg.evaluate(() => Carnet.isUnlocked()));

  // --- Relecture silencieuse : une écriture d'ailleurs (fiche, puis secrets d'admin) ne verrouille pas ---
  await B.fill('#where', 'Lyon'); // ce que la personne a tapé reste
  await B.fill('#where', '');
  await addUI(A, 'Alice');
  await waitRows(B, 'Alice,Initiale');
  check('relecture : B reste ouvert et montre la fiche d’Alice', await open(B) && (await rows(B)) === 'Alice,Initiale', await rows(B));
  await B.click('#selBtn');
  await B.locator('#people li[data-id]', { hasText: 'Initiale' }).locator('.pick').check();
  // Écriture des secrets d'admin (page Rédaction) : aucune fiche ne change, la sélection reste.
  const before = await B.evaluate(() => chrome.storage.local.get('carnet').then((d) => d.carnet.data));
  await A.evaluate(() => Carnet.adminSet({ priv: 'x'.repeat(64), readKey: toB64url(redactionNewReadKey()), book: { people: [] } }));
  await B.waitForFunction((d) => chrome.storage.local.get('carnet').then((x) => x.carnet.data !== d), before, T);
  await B.waitForTimeout(400);
  check('secrets d’admin écrits ailleurs : B reste ouvert, sélection gardée', await open(B) && (await B.locator('#people .pick:checked').count()) === 1);
  check('relecture : B a les secrets relus', (await B.evaluate(() => Carnet.adminGet())) !== null);
  // B écrit sur la version relue : rien n'est perdu.
  await B.evaluate(() => Carnet.save({ lastName: 'Bernard' }));
  await waitRows(A, 'Alice,Bernard,Initiale');
  check('(a) B écrit après relecture : les trois fiches, A reste ouvert', await open(A) && (await storedNames(B)) === 'Alice,Bernard,Initiale', await storedNames(B));

  // Brouillon d'une nouvelle fiche : gardé. Fiche en modification changée ailleurs : formulaire fermé, dit.
  await B.click('#addBtn');
  await B.fill('#pfLast', 'Brouillon');
  await A.evaluate(() => Carnet.save({ lastName: 'Amandine' }));
  await B.waitForFunction(() => Carnet.list().some((x) => x.lastName === 'Amandine'), null, T).catch(() => {});
  await B.waitForTimeout(300);
  check('brouillon : gardé à la relecture', await open(B) && (await B.isVisible('#personForm')) && (await B.inputValue('#pfLast')) === 'Brouillon');
  await B.click('#pfCancel');
  await B.locator('#people li[data-id]', { hasText: 'Initiale' }).locator('.edit').click();
  await B.fill('#pfNotes', 'mes notes');
  await A.evaluate(() => Carnet.save({ ...Carnet.list().find((x) => x.lastName === 'Initiale'), notes: 'notes de A' }));
  await B.waitForSelector('#personForm', { state: 'hidden', ...T }).catch(() => {});
  check('fiche modifiée ailleurs : formulaire fermé, sans verrou, et dit', await open(B) && !(await B.isVisible('#personForm'))
    && /modifiée dans un autre onglet/.test(await B.textContent('#bookMsg')), await B.textContent('#bookMsg'));
  check('fiche modifiée ailleurs : les notes de A restent', (await A.evaluate(() => Carnet.list().find((x) => x.lastName === 'Initiale').notes)) === 'notes de A');

  // Aperçu puis confirmation d'un « Remplacer » ouverts dans B, A ajoute une fiche : aperçu recalculé, la fiche annoncée.
  const file = await B.evaluate((fp) => Carnet.exportSealed(fp), PASS2);
  await B.setInputFiles('#importFile', { name: 'carnet.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await B.waitForSelector('#importDialog[open]', T);
  await B.fill('#imPass', PASS2); await B.click('#imGo');
  await B.waitForSelector('#imPreview:not([hidden])', T);
  await B.click('#imReplace');
  await B.waitForSelector('#imConfirm:not([hidden])', T);
  await A.evaluate(() => Carnet.save({ lastName: 'Nouvelle' }));
  await B.waitForSelector('#imPreview:not([hidden]) #imSummary li', T).catch(() => {});
  check('import : retour à l’aperçu, et dit', await B.isVisible('#imPreview') && !(await B.isVisible('#imConfirm'))
    && /nouvel aperçu/.test(await B.textContent('#imMsg')), await B.textContent('#importDialog'));
  await B.click('#imReplace');
  check('import : « Remplacer » annonce la fiche ajoutée ailleurs', /Nouvelle/.test(await B.textContent('#imConfirmText')), await B.textContent('#imConfirmText'));
  await B.click('#imBack'); await B.click('#imCancel');
  await B.evaluate(() => Carnet.remove(Carnet.list().find((x) => x.lastName === 'Nouvelle').id));
  await A.waitForFunction(() => !Carnet.list().some((x) => x.lastName === 'Nouvelle'), null, T);

  // Délai « à la fermeture de l'onglet » (aucune clé de session gardée) : relu aussi.
  await B.evaluate(() => Carnet.setLockMinutes(0));
  await A.evaluate(() => Carnet.save({ lastName: 'Zelie' }));
  await B.waitForFunction(() => Carnet.isUnlocked() && Carnet.list().some((x) => x.lastName === 'Zelie'), null, T).catch(() => {});
  check('délai « onglet » : relu, sans verrou', await open(B));
  await B.evaluate(() => Carnet.setLockMinutes(60));

  // Verrouillé ailleurs (la clé de session retirée), puis une écriture : l'écran du verrou.
  await B.evaluate(() => chrome.storage.session.remove('carnetSessionKey'));
  const envNow = await B.evaluate(() => chrome.storage.local.get('carnet').then((d) => d.carnet));
  await sw.evaluate((env) => chrome.storage.local.set({ carnet: { ...env, data: env.data + ' ' } }), envNow);
  await B.waitForSelector('#lockView:not([hidden])', T).catch(() => {});
  check('verrouillé ailleurs : B se verrouille, « modifié dans un autre onglet »', await B.isVisible('#lockView') && CHANGED.test(await B.textContent('#lockMsg')), await B.textContent('#lockMsg'));
  await sw.evaluate((env) => chrome.storage.local.set({ carnet: env }), envNow);
  await unlockUI(B);
  await unlockUI(A).catch(() => {});

  // --- Formulaire ouvert dans B, enregistrement retenu, A écrit : message, texte gardé jusqu'au verrou ---
  await gate(B);
  await B.click('#addBtn');
  await B.waitForSelector('#personForm:not([hidden])', T);
  await B.fill('#pfLast', 'Brouillon');
  await B.click('#pfSave');
  await A.evaluate(() => Carnet.save({ lastName: 'Alain' }));
  await B.waitForSelector('#lockView:not([hidden])', T).catch(() => {});
  await release(B);
  await B.waitForTimeout(500);
  check('formulaire : B dit « modifié dans un autre onglet »', CHANGED.test(await B.textContent('#lockMsg')), await B.textContent('#lockMsg'));
  check('formulaire : le brouillon n’a pas été écrit, Alain est là', (await storedNames(B)) === 'Alain,Alice,Amandine,Bernard,Initiale,Zelie', await storedNames(B));
  await unlockUI(B);
  await A.waitForTimeout(200);
  check('B qui n’a rien écrit : A reste ouvert', await A.isVisible('#bookView'));

  // --- (b) A change la phrase : B ne peut pas re-sceller avec l'ancienne ---
  await gate(B);
  const bSave2 = B.evaluate(() => Carnet.save({ lastName: 'Vieille' }).then(() => 'ok', (e) => e.message));
  await A.evaluate(([o, n]) => Carnet.changePassphrase(o, n), [PASS, PASS2]);
  await B.waitForTimeout(300);
  await release(B); // la relecture passe après l'écriture retenue
  const bRes2 = await bSave2;
  await B.waitForSelector('#lockView:not([hidden])', T).catch(() => {});
  check('(b) B se verrouille quand A change la phrase', await B.isVisible('#lockView') && CHANGED.test(await B.textContent('#lockMsg')), await B.textContent('#lockMsg'));
  check('(b) l’écriture de B est refusée (stale)', bRes2 === 'stale', bRes2);
  await B.waitForTimeout(300);
  check('(b) la nouvelle phrase ouvre toujours le carnet', (await storedNames(B, PASS2)) === 'Alain,Alice,Amandine,Bernard,Initiale,Zelie', await storedNames(B, PASS2));
  check('(b) l’ancienne phrase ne l’ouvre plus', (await storedNames(B, PASS)) === 'bad-passphrase', await storedNames(B, PASS));
  check('(b) B ne se déverrouille plus avec l’ancienne', (await errOf(B, (p) => Carnet.unlock(p), PASS)) === 'bad-passphrase');
  await unlockUI(B, PASS2);
  check('(b) A, qui a changé la phrase, reste ouvert', await A.isVisible('#bookView') && (await A.evaluate(() => Carnet.isUnlocked())));
  // changePassphrase, remove, restore et applyImport passent par la même garde
  await gate(B);
  const bCp = B.evaluate(([o, n]) => Carnet.changePassphrase(o, n).then(() => 'ok', (e) => e.message), [PASS2, 'troisième phrase longue']);
  await A.evaluate(() => Carnet.save({ lastName: 'Agathe' }));
  await release(B);
  check('(b) changePassphrase sur une version périmée : stale', (await bCp) === 'stale', await bCp);
  check('(b) Agathe est là, toujours avec la nouvelle phrase', (await storedNames(B, PASS2)) === 'Agathe,Alain,Alice,Amandine,Bernard,Initiale,Zelie', await storedNames(B, PASS2));
  await unlockUI(B, PASS2);
  const bob = (await B.evaluate(() => Carnet.list())).find((x) => x.lastName === 'Bernard');
  await gate(B);
  const bRm = B.evaluate((id) => Carnet.remove(id).then(() => 'ok', (e) => e.message), bob.id);
  await A.evaluate(() => Carnet.save({ lastName: 'Albert' }));
  await release(B);
  check('remove sur une version périmée : stale', (await bRm) === 'stale', await bRm);
  check('remove périmé : Bernard est toujours là', /Bernard/.test(await storedNames(B, PASS2)), await storedNames(B, PASS2));

  // --- (c) effacement depuis les Options pendant un enregistrement : rien ne revient ---
  check('(c) A est ouvert avant l’effacement', await A.evaluate(() => Carnet.isUnlocked()));
  await gate(A);
  const aSave = A.evaluate(() => Carnet.save({ lastName: 'Fantome' }).then(() => 'ok', (e) => e.message));
  await sw.evaluate(() => chrome.storage.local.remove('carnet')); // ce que fait « Effacer » dans les Options
  await A.waitForTimeout(200);
  await release(A);
  const aRes = await aSave;
  await A.waitForTimeout(1500);
  check('(c) l’écriture après effacement est refusée (erased)', aRes === 'erased', aRes);
  check('(c) exists() === false', (await A.evaluate(() => Carnet.exists())) === false);
  check('(c) A est verrouillé', (await A.evaluate(() => Carnet.isUnlocked())) === false);
  // même course, chiffrement réel (600 000 itérations), effacement juste après le départ
  await A.evaluate((p) => Carnet.create(p), PASS);
  const aSlow = A.evaluate(() => Carnet.save({ lastName: 'Lente' }).then(() => 'ok', (e) => e.message));
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  const aSlowRes = await aSlow;
  await A.waitForTimeout(2000);
  check('(c) sans barrière : effacement pendant le chiffrement, rien ne revient', (await A.evaluate(() => Carnet.exists())) === false, aSlowRes);

  // --- Verrou pendant un enregistrement qui aboutit : pas de « n'a pas été enregistrée » ---
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session : le verrou
  await A.reload();
  await A.waitForSelector('#lockView:not([hidden])', T);
  await A.fill('#pass1', PASS); await A.fill('#pass2', PASS); await A.click('#lockGo');
  await A.waitForSelector('#bookView', { state: 'visible', ...T });
  await gate(A);
  await A.click('#addBtn');
  await A.waitForSelector('#personForm:not([hidden])', T);
  await A.fill('#pfLast', 'Tardive');
  await A.click('#pfSave');
  await A.evaluate(() => Carnet.lock()); // inactivité
  await A.waitForSelector('#lockView:not([hidden])', T);
  const during = await A.textContent('#lockMsg');
  check('verrou pendant l’écriture : pas « n’a pas été enregistrée »', !/pas été enregistr|rien n'a été enregistré/.test(during), during);
  await release(A);
  await A.waitForTimeout(800);
  const afterMsg = await A.textContent('#lockMsg');
  check('verrou pendant l’écriture : la fiche est bien enregistrée', /Tardive/.test(await storedNames(A)), await storedNames(A));
  check('verrou pendant l’écriture : le message ne dit pas le contraire', !/pas été enregistr|rien n'a été enregistré/.test(afterMsg) && afterMsg.length > 0, afterMsg);

  // --- titre de l'onglet ---
  check('titre de l’onglet : Photographes', (await A.title()) === 'Photographes', await A.title());

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
  process.exit(failed ? 1 : 0);
})();
