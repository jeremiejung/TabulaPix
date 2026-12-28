// Page admin de la rédaction (redaction.html) : carnet de la rédaction (collecter : code, .vcf, carnet personnel ;
// doublons réunis champ par champ ; tableau avec rev ; phrase de lecture), publication du carnet appliquée chez un
// iconographe, reprise depuis le fichier publié sur un autre poste (clé restaurée), ajout et retrait d'un admin.
// Trois profils : A (chef photo), R (même clé restaurée, sert aussi de poste d'iconographe), B (adjoint).
// Le fichier passe par la doublure de redaction-file.js (addInitScript), comme dans redaction-admin.test.js.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);

// Doublure : appels notés dans __calls (avec le texte écrit) ; readWritten rend __inPlace (null : aucun descripteur).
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
    async readWritten(o) { calls.push(['readWritten', o]); return typeof globalThis.__inPlace === 'string' ? { ok: true, text: globalThis.__inPlace, name: 'r', modified: 1 } : { ok: false, reason: 'none' }; },
    async forget(w) { calls.push(['forget', w]); if (w === 'write') globalThis.__inPlace = null; },
  };
};

const PASS = 'le café de la gare ouvre à six heures', PASS_B = 'la boulangerie ferme le lundi matin';
const PERSO = 'phrase du carnet personnel assez longue';
const READ = 'phrase de lecture de la rédaction', READ2 = 'nouvelle phrase de lecture du service';
const ANA = { firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org', phone: '+33 6 39 98 00 10', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] };
const VCF = [
  'BEGIN:VCARD', 'VERSION:3.0', 'N:Vasseur;Bruno;;;', 'FN:Bruno Vasseur', 'TEL;TYPE=CELL:+33 6 39 98 00 11', 'END:VCARD',
  'BEGIN:VCARD', 'VERSION:3.0', 'N:Quillevère;Anna;;;', 'FN:Anna Quillevère', 'TEL;TYPE=CELL:+33639980010', 'EMAIL:anna.autre@example.org', 'END:VCARD', '',
].join('\r\n');

(async () => {
  const errs = [], logged = [];
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); }); };
  const profile = async () => {
    const r = await launch(EXT, { acceptDownloads: true });
    await r.sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true, carnetLockMinutes: 240 })));
    r.store = (k) => r.sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
    return r;
  };
  const openAdmin = async (P) => {
    const p = await P.ctx.newPage();
    watch(p);
    await p.addInitScript(DOUBLE);
    await p.goto(`chrome-extension://${P.id}/redaction.html`);
    await p.waitForFunction(() => document.body.dataset.ready === '1');
    return p;
  };
  // Message final d'un écran (« Un instant… » pendant le calcul de la clé ne compte pas).
  const msgOf = (p, sel) => p.waitForFunction((s) => !['', 'Un instant…'].includes(document.querySelector(s).textContent), sel, { timeout: 30000 }).then(() => p.textContent(sel));
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  // Nouvelle rédaction (name) ou, sans nom, « Je rejoins une rédaction qui publie déjà ».
  const createKey = async (p, name, label, pass) => {
    await p.click(name ? '#choiceNew' : '#choiceJoin');
    if (name) await p.fill('#nrName', name);
    await p.fill('#nrLabel', label);
    await p.fill('#adPass1', pass); await p.fill('#adPass2', pass);
    await p.click('#createGo');
    await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
    await p.waitForFunction(() => document.getElementById('keyMsg').textContent !== '', null, { timeout: 30000 });
  };
  // Phrase de la visite gardée : « Verrouiller » visible dans le bandeau.
  const unlocked = (p) => p.evaluate(() => !document.body.classList.contains('locked'));
  // Champ de phrase rempli seulement s'il est demandé (phrase d'admin gardée pour la visite).
  const fillIf = async (p, sel, value) => { if (await visible(p, sel)) await p.fill(sel, value); };
  // « Clé et admins » est replié : ouvert pour agir sur les admins.
  const openKeys = (p) => p.evaluate(() => { document.getElementById('keySec').open = true; });
  // Retirer un admin : « Retirer », puis la confirmation qui nomme la personne.
  const revoke = async (p, pub) => {
    await openKeys(p);
    await p.click(`#adminList li[data-pub="${pub}"] .adm-revoke`);
    await p.waitForSelector(`#adminList li[data-pub="${pub}"] .adm-confirm`);
    const ask = await p.textContent(`#adminList li[data-pub="${pub}"] .adm-confirm-text`);
    await p.click(`#adminList li[data-pub="${pub}"] .adm-revoke-go`);
    return ask;
  };
  // Fiches du carnet de la rédaction gardé chez l'admin (déchiffré avec la phrase d'admin).
  const bookOf = async (P, p, pass) => p.evaluate(([admin, pass]) => (admin.carnetSealed ? openCarnet(admin.carnetSealed, pass).then((d) => d.people) : null), [await P.store('redactionAdmin'), pass]);
  // Publier… : emplacement en place `inPlace` (null : première publication), phrase de lecture au besoin ; rend le texte écrit.
  const publish = async (P, p, inPlace, { read = null, pass = PASS } = {}) => {
    const before = (await P.store('redactionAdmin')).lastPublished;
    await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, inPlace);
    await p.click('#publishBtn');
    if (inPlace === null) { await p.waitForSelector('#pubManual:not([hidden])'); await p.click('#pubSkipInPlace'); }
    await p.waitForSelector('#pubConfirm:not([hidden])');
    const askedRead = await visible(p, '#pubRead1');
    const summary = await p.textContent('#pubSummary');
    if (read) { await p.fill('#pubRead1', read); await p.fill('#pubRead2', read); }
    await fillIf(p, '#pubPass', pass);
    await p.click('#publishGo');
    const msg = await msgOf(p, '#pubMsg');
    if (!msg.startsWith('✓')) return { text: null, msg, askedRead, summary };
    await waitStorage(P.sw, 'redactionAdmin', (v) => v.lastPublished > before, { timeout: 30000 });
    const w = await p.evaluate(() => __calls.filter((c) => c[0] === 'write').map((c) => c[1]));
    return { text: w[w.length - 1], msg, askedRead, summary };
  };
  const payloadOf = (text) => JSON.parse(JSON.parse(text).payload);

  const A = await profile();
  // Carnet personnel de A (pour « Copier depuis mon carnet »), créé dans carnet.html.
  let cp = await A.ctx.newPage();
  watch(cp);
  await cp.goto(`chrome-extension://${A.id}/carnet.html`);
  await cp.evaluate(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe.l@example.org', phone: '+33 6 39 98 00 12' });
    await Carnet.save({ firstName: 'Paul', lastName: 'Morvan', email: 'paul.m@example.org' });
  }, PERSO);
  await cp.close();

  let a = await openAdmin(A);
  await createKey(a, 'Service photo — Exemple', 'Chef photo', PASS);
  const adminA = await A.store('redactionAdmin');
  const made = { fp: await a.textContent('#keyFp') };

  // --- Phrase d'admin gardée pour la visite : carnet ouvert après la création ; Verrouiller la fait oublier ---
  check('après la création : phrase gardée pour la visite, carnet de la rédaction ouvert', await unlocked(a) && await visible(a, '#bookOpenView') && !(await visible(a, '#bookPass')));
  await a.click('#lockNow');
  await a.waitForSelector('#bookPass', { state: 'visible' });
  check('carnet de la rédaction : verrouillé, phrase d’admin demandée', !(await unlocked(a)) && await visible(a, '#bookPass') && !(await visible(a, '#bookOpenView')));
  await a.fill('#bookPass', 'mauvaise phrase de passe');
  await a.click('#bookOpen');
  check('ouvrir le carnet : mauvaise phrase → message', (await msgOf(a, '#bookLockMsg')) === "Phrase d'admin incorrecte.");
  await a.fill('#bookPass', PASS);
  await a.click('#bookOpen');
  await a.waitForSelector('#bookOpenView:not([hidden])', { timeout: 30000 });
  check('ouvrir le carnet : vide, la phrase ne reste pas dans le champ, gardée pour la visite', (await a.inputValue('#bookPass')) === '' && (await a.$$('#bookTable tbody tr[data-rid]')).length === 0
    && (await a.$$('#bookTable tbody tr.adm-new')).length === 1 && await unlocked(a));

  // --- collecter : un code de partage (1 fiche) et un .vcf (2 contacts) ---
  const code = await a.evaluate((ana) => encodeCode(CARNET_CODE_PREFIX, 1, { people: [ana] }), ANA);
  await a.fill('#codeIn', code);
  await a.click('#codeGo');
  check('collecter : code collé → 1 fiche ajoutée', (await msgOf(a, '#collectMsg')) === '1 fiche ajoutée.', await a.textContent('#collectMsg'));
  await a.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await a.setInputFiles('#fileIn', { name: 'contacts.vcf', mimeType: 'text/vcard', buffer: Buffer.from(VCF) });
  check('collecter : .vcf de 2 contacts → 2 fiches ajoutées', (await msgOf(a, '#collectMsg')) === '2 fiches ajoutées.', await a.textContent('#collectMsg'));
  let book = await bookOf(A, a, PASS);
  check('collecter : 3 fiches avec rid et rev 1, provenance notée', book && book.length === 3 && book.every((x) => typeof x.id === 'string' && x.id.length >= 8 && x.rev === 1)
    && new Set(book.map((x) => x.id)).size === 3 && book.filter((x) => x.from === 'code').length === 1 && book.filter((x) => x.from === 'vcf').length === 2, JSON.stringify(book));
  const local = JSON.stringify(await A.sw.evaluate(() => chrome.storage.local.get(null)));
  check('collecter : carnet de la rédaction chiffré (aucun nom en clair dans le stockage)', !local.includes('Quillevere') && !local.includes('Vasseur'));
  check('tableau : 3 lignes, provenance affichée', (await a.$$('#bookTable tbody tr[data-rid]')).length === 3 && (await a.textContent('#bookTable tbody')).includes('Code collé'));
  // Même code une seconde fois : déjà là, rien d'ajouté.
  await a.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await a.fill('#codeIn', code);
  await a.click('#codeGo');
  check('collecter : même fiche une seconde fois → déjà présente, rien d’ajouté', (await msgOf(a, '#collectMsg')) === 'Aucune fiche ajoutée (1 déjà présente).' && (await bookOf(A, a, PASS)).length === 3, await a.textContent('#collectMsg'));

  // Copier depuis le carnet personnel : sa phrase secrète (carnet fermé), puis le choix des fiches.
  await a.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await a.click('#mineBtn');
  await a.waitForSelector('#askPassBox:not([hidden])');
  check('copier depuis mon carnet : phrase du carnet demandée', (await a.textContent('#askPassLabel')) === 'Phrase secrète de votre carnet');
  await a.fill('#askPass', 'pas la bonne phrase du tout');
  await a.click('#askPassGo');
  check('copier depuis mon carnet : phrase fausse → message', (await msgOf(a, '#collectMsg')) === 'Phrase incorrecte.' && await visible(a, '#askPassBox'));
  await a.fill('#askPass', PERSO);
  await a.click('#askPassGo');
  await a.waitForSelector('#mineBox:not([hidden])', { timeout: 30000 });
  const mineNames = await a.$$eval('#mineList label', (ls) => ls.map((l) => l.textContent.trim()));
  check('copier depuis mon carnet : fiches personnelles proposées', mineNames.length === 2 && mineNames.some((n) => n.includes('Laurentin')), JSON.stringify(mineNames));
  await a.check('#mineList label:has-text("Laurentin") input');
  await a.click('#mineGo');
  check('copier depuis mon carnet : 1 fiche ajoutée', (await msgOf(a, '#collectMsg')) === '1 fiche ajoutée.', await a.textContent('#collectMsg'));
  book = await bookOf(A, a, PASS);
  check('copier depuis mon carnet : provenance « mine », 4 fiches', book.length === 4 && book.some((x) => x.lastName === 'Laurentin' && x.from === 'mine'), JSON.stringify(book.map((x) => [x.lastName, x.from])));

  // --- doublons : même téléphone (Ana du code, Anna du .vcf) ---
  await a.waitForSelector('#dupList .adm-dup');
  const dups = await a.$$('#dupList .adm-dup');
  const dupText = await a.textContent('#dupList');
  check('doublons : la paire au même téléphone est proposée (et elle seule)', dups.length === 1 && dupText.includes('Quillevere') && dupText.includes('Quillevère'), dupText);
  // Prénom et nom : ceux du .vcf ; e-mail : celui du code.
  const pick = (field, value) => a.check(`#dupList .adm-dup input[data-field="${field}"][value="${value}"]`);
  await pick('firstName', 'b'); await pick('lastName', 'b'); await pick('email', 'a');
  // Une cellule en cours d'édition (la seconde fiche de la paire), puis un seul clic sur « Réunir » : la cellule est
  // validée en quittant le champ, et le clic n'est pas perdu (la liste des doublons n'est pas reconstruite sous lui).
  const annaRid = await a.$eval('#dupList .adm-dup', (d) => d.dataset.b);
  await a.fill(`#bookTable tr[data-rid="${annaRid}"] [data-f="notes"]`, 'Portraits');
  await a.click('#dupList .dup-merge');
  await a.waitForFunction(() => !document.querySelector('#dupList .adm-dup'));
  check('message de la collecte effacé à l’action suivante', (await a.textContent('#collectMsg')) === '' && (await a.textContent('#bookMsg')).startsWith('✓ Fiches réunies'));
  book = await bookOf(A, a, PASS);
  const merged = book.filter((x) => /quillev/i.test(x.lastName));
  check('doublons : réunies en une seule fiche, avec les champs choisis, rev 2',
    book.length === 3 && merged.length === 1 && merged[0].firstName === 'Anna' && merged[0].lastName === 'Quillevère' && merged[0].email === 'ana.q@example.org'
    && merged[0].places.length === 1 && merged[0].rev === 2, JSON.stringify(merged));
  const anaRid = merged[0].id;

  // --- rev : modifier une cellule ---
  const brunoRid = book.find((x) => x.lastName === 'Vasseur').id;
  await a.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Sport, Bretagne');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Tab');
  const brunoAfter = async () => (await bookOf(A, a, PASS)).find((x) => x.id === brunoRid);
  let bruno;
  for (let i = 0; i < 80 && !((bruno = await brunoAfter()) && bruno.rev === 2); i++) await a.waitForTimeout(100);
  check('rev : modifier une cellule fait passer rev de 1 à 2', bruno.rev === 2 && bruno.notes === 'Sport, Bretagne', JSON.stringify(bruno));
  // Échap : la cellule revient à la valeur enregistrée, rien n'est enregistré.
  await a.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Texte à oublier');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Escape');
  check('tableau : Échap remet la cellule', (await a.inputValue(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`)) === 'Sport, Bretagne');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Tab');
  await a.waitForTimeout(300);
  check('tableau : après Échap, rev inchangé', (await brunoAfter()).rev === 2);
  // Nom vidé : refusé, la cellule revient, rev inchangé.
  await a.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="lastName"]`, '');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="lastName"]`, 'Tab');
  check('tableau : nom vidé → refusé, la cellule revient', (await msgOf(a, '#bookMsg')) === 'Le nom est obligatoire.'
    && (await a.inputValue(`#bookTable tr[data-rid="${brunoRid}"] [data-f="lastName"]`)) === 'Vasseur' && (await brunoAfter()).rev === 2);
  // Filtre et tri.
  await a.fill('#bookFilter', 'lyon');
  const shown = await a.$$eval('#bookTable tbody tr[data-rid]', (rs) => rs.filter((r) => !r.hidden).map((r) => r.dataset.rid));
  check('tableau : filtre sur le lieu', shown.length === 1 && shown[0] === anaRid, JSON.stringify(shown));
  await a.fill('#bookFilter', '');
  await a.click('#bookTable th button[data-sort="lastName"]');
  const sorted = await a.$$eval('#bookTable tbody tr[data-rid] [data-f="lastName"]', (is) => is.map((i) => i.value));
  check('tableau : tri par nom', JSON.stringify(sorted) === JSON.stringify(['Laurentin', 'Quillevère', 'Vasseur']), JSON.stringify(sorted));
  // Sélection multiple : supprimer Laurentin.
  const zoeRid = (await bookOf(A, a, PASS)).find((x) => x.lastName === 'Laurentin').id;
  const zoeBefore = JSON.stringify((await bookOf(A, a, PASS)).find((x) => x.id === zoeRid));
  await a.check(`#bookTable tr[data-rid="${zoeRid}"] .row-sel`);
  await a.click('#bookDelete');
  await a.waitForFunction((rid) => !document.querySelector(`#bookTable tr[data-rid="${rid}"]`), zoeRid);
  // « Annuler » reste quelques secondes : vérifié tout de suite (chaque lecture du carnet chiffré prend du temps).
  check('supprimer la sélection : « 1 fiche supprimée · Annuler »', (await a.textContent('#bookMsg')) === '1 fiche supprimée · Annuler' && await visible(a, '#bookMsg .adm-undo'), await a.textContent('#bookMsg'));
  await a.click('#bookMsg .adm-undo');
  await a.waitForSelector(`#bookTable tr[data-rid="${zoeRid}"]`);
  let zoeBack;
  for (let i = 0; i < 80 && !(zoeBack = (await bookOf(A, a, PASS)).find((x) => x.id === zoeRid)); i++) await a.waitForTimeout(100);
  check('annuler la suppression : la fiche revient telle quelle (rid, rev, champs)', JSON.stringify(zoeBack) === zoeBefore, JSON.stringify(zoeBack));
  await a.check(`#bookTable tr[data-rid="${zoeRid}"] .row-sel`);
  await a.click('#bookDelete');
  await a.waitForFunction((rid) => !document.querySelector(`#bookTable tr[data-rid="${rid}"]`), zoeRid);
  for (let i = 0; i < 80 && (await bookOf(A, a, PASS)).length !== 2; i++) await a.waitForTimeout(100);
  check('tableau : sélection supprimée', (await bookOf(A, a, PASS)).length === 2);
  check('ligne d’édition : pas encore publiée', (await a.textContent('#pubState')) === 'Pas encore publiée');

  // --- publier le carnet : phrase de lecture demandée (deux fois) à la première publication ---
  const parts = await a.$$eval('#partList input', (bs) => bs.map((b) => [b.value, b.checked]));
  check('configuration : partie Carnet de la rédaction proposée, cochée', parts.some(([v, c]) => v === 'carnet' && c), JSON.stringify(parts));
  await a.evaluate(() => { __inPlace = null; __calls.length = 0; });
  await a.click('#publishBtn');
  await a.waitForSelector('#pubManual:not([hidden])');
  await a.click('#pubSkipInPlace');
  await a.waitForSelector('#pubConfirm:not([hidden])');
  check('première publication : le résumé compte les fiches (« + 2 fiches »)', (await a.textContent('#pubSummary')).includes('Carnet de la rédaction + 2 fiches'), await a.textContent('#pubSummary'));
  await a.fill('#pubRead1', READ); await a.fill('#pubRead2', READ + 'x'); await fillIf(a, '#pubPass', PASS);
  await a.click('#publishGo');
  check('première publication avec carnet : phrases de lecture différentes → message, rien d’écrit, aucun sélecteur',
    (await msgOf(a, '#pubMsg')) === 'Les deux phrases de lecture ne sont pas identiques.' && !(await a.evaluate(() => __calls.some((c) => c[0] === 'write' || c[0] === 'pickSave'))));
  await a.click('#publishCancel');
  const v1 = await publish(A, a, null, { read: READ });
  check('publier : phrase de lecture demandée la première fois', v1.askedRead && v1.text !== null, v1.msg);
  check('après la publication avec le carnet : « La phrase de lecture se donne à part. »', await visible(a, '#pubDoneRead') && (await a.textContent('#pubDoneRead')) === 'La phrase de lecture se donne à part.');
  await a.waitForFunction(() => document.getElementById('pubState').textContent.endsWith('rien à publier'));
  check('ligne d’édition après la publication : rien à publier', /^Version 1 publiée le \d\d\/\d\d · rien à publier$/.test(await a.textContent('#pubState')), await a.textContent('#pubState'));
  const p1 = payloadOf(v1.text);
  const opened1 = await a.evaluate(([env, read]) => openCarnet(env, read), [p1.carnet, READ]);
  check('publier : payload.carnet chiffré, { people: [{ id, rev, … }] } sans la provenance', p1.carnet && p1.carnet.v === 2 && p1.carnet.kdf.name === 'Argon2id'
    && opened1.people.length === 2 && opened1.people.every((x) => x.id && Number.isInteger(x.rev) && !('from' in x)) && !v1.text.includes('Quillev'), JSON.stringify(opened1));
  const st1 = await A.store('redactionAdmin');
  check('publier : la phrase de lecture n’est gardée que chiffrée (sel en clair seulement)', st1.readSalt === p1.carnet.kdf.salt && !JSON.stringify(st1).includes(READ));

  // Poste d'iconographe (profil R, carnet personnel). Pont provisoire, réécrit à la tâche 3 : la page d'administration
  // publie encore l'enveloppe v2 (phrase de lecture), alors que le carnet n'applique plus que l'enveloppe v3 (clé de
  // lecture du code d'invitation). Le pont ouvre l'enveloppe publiée avec la phrase, la re-scelle en v3 avec une clé de
  // lecture tirée par sel (même phrase = même sel = même clé, comme un code inchangé), et passe la clé seulement si
  // `give` (code collé). Le contenu publié par l'admin arrive donc bien tel quel chez l'iconographe.
  const R = await profile();
  const ico = await R.ctx.newPage();
  watch(ico);
  await ico.goto(`chrome-extension://${R.id}/carnet.html`);
  await ico.evaluate((pass) => Carnet.create(pass), PERSO);
  const apply = (payload, read, give) => ico.evaluate(async ([pd, read, give]) => {
    const keys = (window.__bridgeKeys ||= {});
    const key = (keys[pd.envelope.kdf.salt] ||= redactionNewReadKey());
    const envelope = await redactionSealBook(await openCarnet(pd.envelope, read), key);
    const r = await Carnet.applyRedaction({ ...pd, envelope }, give ? key : undefined);
    return { ok: r.ok, reason: r.reason, added: r.added, updated: r.updated, names: r.ok ? Carnet.list().filter((x) => x.redaction).map((x) => x.firstName + ' ' + x.lastName).sort() : null };
  }, [{ newsroomId: payload.newsroom.id, version: payload.version, envelope: payload.carnet }, read, give]);
  const r1 = await apply(p1, READ, true);
  check('publier le carnet : chez un iconographe, applyRedaction avec la clé de lecture donne les fiches de l’admin',
    r1.ok && r1.added === 2 && JSON.stringify(r1.names) === JSON.stringify(['Anna Quillevère', 'Bruno Vasseur']), JSON.stringify(r1));

  // Publication suivante sans changer la phrase : même sel, l'iconographe applique sans la retaper.
  const v2 = await publish(A, a, v1.text);
  check('publication sans changement : le résumé ne liste rien', v2.summary.trim() === '', v2.summary);
  const p2 = payloadOf(v2.text);
  const r2 = await apply(p2, READ, false);
  check('publication suivante : même sel, appliquée sans redonner le code chez l’iconographe',
    !v2.askedRead && p2.version === 2 && p2.carnet.kdf.salt === p1.carnet.kdf.salt && p2.carnet.cipher.iv !== p1.carnet.cipher.iv && r2.ok, JSON.stringify(r2));

  // --- changer la phrase de lecture ---
  await a.click('#readChange');
  await a.waitForSelector('#readBox:not([hidden])');
  await a.fill('#read1', READ2); await a.fill('#read2', READ2);
  await a.click('#readGo');
  check('changer la phrase de lecture : confirmé', (await msgOf(a, '#readMsg')).startsWith('✓'), await a.textContent('#readMsg'));
  const v3 = await publish(A, a, v2.text);
  const p3 = payloadOf(v3.text);
  const r3 = await apply(p3, READ2, false);
  check('changer la phrase de lecture : la publication suivante a un autre sel ; l’iconographe reçoit code-changed',
    p3.carnet.kdf.salt !== p2.carnet.kdf.salt && r3.ok === false && r3.reason === 'code-changed', JSON.stringify(r3));
  const r3b = await apply(p3, READ2, true);
  check('changer la phrase de lecture : le nouveau code ouvre le carnet', r3b.ok, JSON.stringify(r3b));

  // --- Mon code d'admin ---
  const myCodeA = (await a.textContent('#myCode')).trim();
  check('mon code d’admin : tabulapix-admin:<pub>:<label>', myCodeA === `tabulapix-admin:${adminA.myPub}:Chef%20photo`, myCodeA);

  // --- reprendre : second poste admin, clé restaurée ---
  const backup = { kind: 'tabulapix-redaction-key', newsroom: adminA.newsroom, pub: adminA.myPub, privSealed: adminA.privSealed };
  let r = await openAdmin(R);
  await r.evaluate((t) => { __pickText = t; }, JSON.stringify(backup));
  await r.click('#restoreBtn');
  await r.waitForSelector('#restoreBox:not([hidden])');
  check('restaurer : boîte carrée à escalier', await r.evaluate(() => document.getElementById('restoreBox').classList.contains('pix-box')));
  await r.fill('#restorePass', PASS);
  await r.click('#restoreGo');
  await r.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  check('reprendre : clé restaurée (libellé provisoire)', (await R.store('redactionAdmin')).lastPublished === 0);
  await r.evaluate((t) => { __pickText = t; }, v3.text);
  await r.click('#takeBtn');
  await r.waitForSelector('#takeBox:not([hidden])');
  const takeInfo = await r.textContent('#takeInfo');
  const takeConfig = await r.textContent('#takeConfig');
  check('reprendre : empreinte de la clé qui signe affichée, à vérifier', takeInfo.includes(made.fp) && takeInfo.includes('Vérifiez qu'), takeInfo);
  check('reprendre : fichier lu, version, signataire et configuration affichés pour information', takeInfo.includes('version 3') && takeInfo.includes('Chef photo')
    && takeConfig.includes('Agences'), takeInfo + ' | ' + takeConfig);
  check('reprendre : phrase d’admin gardée pour la visite, pas redemandée', !(await visible(r, '#takePass')) && await visible(r, '#takeRead'));
  await r.fill('#takeRead', READ); await fillIf(r, '#takePass', PASS);
  await r.click('#takeGo');
  check('reprendre : ancienne phrase de lecture → message, rien ne change', (await msgOf(r, '#takeMsg')) === 'Cette phrase de lecture ne permet pas de lire le carnet de la rédaction. Rien n\'a changé.'
    && (await R.store('redactionAdmin')).lastPublished === 0);
  await r.fill('#takeRead', READ2);
  await r.click('#takeGo');
  const took = await waitStorage(R.sw, 'redactionAdmin', (v) => v.lastPublished === 3, { timeout: 30000 });
  const bookA = await bookOf(A, a, PASS), bookR = await bookOf(R, r, PASS);
  const strip = (l) => JSON.stringify(l.map(({ from: _f, created: _c, modified: _m, ...x }) => x).sort((x, y) => (x.id < y.id ? -1 : 1)));
  check('reprendre : même carnet (rid et rev compris)', strip(bookA) === strip(bookR), strip(bookR));
  check('reprendre : lastPublished = 3, chaîne de clés et libellés du fichier', JSON.stringify(took.keys) === JSON.stringify(p3.keys) && took.keys[0].label === 'Chef photo'
    && took.readSalt === p3.carnet.kdf.salt, JSON.stringify(took.keys));
  check('reprendre : message', (await msgOf(r, '#takeMsg')).startsWith('✓'));
  const v4 = await publish(R, r, v3.text);
  const p4 = payloadOf(v4.text);
  const opened4 = await r.evaluate(([env, read]) => openCarnet(env, read), [p4.carnet, READ2]);
  check('reprendre : la publication suivante porte version + 1, même carnet, même phrase de lecture', p4.version === 4 && p4.carnet.kdf.salt === p3.carnet.kdf.salt
    && opened4.people.length === 2 && !v4.askedRead, JSON.stringify({ v: p4.version }));

  // --- ajouter un admin : B (adjoint) ---
  const B = await profile();
  let b = await openAdmin(B);
  await createKey(b, null, 'Adjoint', PASS_B);
  const adminB = await B.store('redactionAdmin');
  const codeB = (await b.textContent('#joinCode')).trim();
  check('« Je rejoins… » : clé sans nom de rédaction, en attente (joining)', adminB.joining === true && adminB.newsroom.name === '' && adminB.keys.length === 1);
  check('« Je rejoins… » : mon code d’admin en évidence, la consigne, « Reprendre » en action principale, pas de Publier…', await visible(b, '#joinCode')
    && codeB === `tabulapix-admin:${adminB.myPub}:Adjoint` && (await b.textContent('#myCode')).trim() === codeB && !(await visible(b, '#publishBtn'))
    && await visible(b, '#joinTake') && await b.evaluate(() => document.getElementById('joinTake').classList.contains('pix-go'))
    && (await b.textContent('#edJoin')).includes('Envoyez ce code à un admin de votre rédaction') && !(await visible(b, '#configSec')) && !(await visible(b, '#bookSec')), codeB);
  await openKeys(r);
  await r.fill('#addAdminCode', 'tabulapix-admin:pas-une-cle:X');
  await r.click('#addAdminGo');
  check('ajouter un admin : code illisible → message', (await msgOf(r, '#adminMsg')) === "Ce code n'est pas un code d'admin TabulaPix.");
  await r.evaluate(() => { document.getElementById('adminMsg').textContent = ''; });
  await r.fill('#addAdminCode', codeB);
  await r.click('#addAdminGo');
  check('ajouter un admin : ajouté, endossé à la publication suivante', (await msgOf(r, '#adminMsg')).startsWith('✓') && (await r.textContent('#adminList')).includes('Adjoint'), await r.textContent('#adminList'));
  const fpB = await b.textContent('#keyFp');
  check('ajouter un admin : empreinte de la clé ajoutée affichée', (await r.textContent('#adminList')).includes(fpB));
  const v5 = await publish(R, r, v4.text);
  const p5 = payloadOf(v5.text);
  const entB = p5.keys.find((k) => k.pub === adminB.myPub);
  check('ajouter un admin : publié par A, B endossé par A dans la chaîne', p5.version === 5 && entB && entB.label === 'Adjoint' && entB.endorsedBy === adminA.myPub
    && typeof entB.endorsement === 'string' && !('pending' in entB), JSON.stringify(p5.keys));
  // B reprend depuis le fichier publié (sa clé est dans la chaîne), puis publie.
  await b.evaluate((t) => { __pickText = t; }, v5.text);
  await b.click('#joinTake');
  await b.waitForSelector('#takeBox:not([hidden])');
  await b.fill('#takeRead', READ2); await fillIf(b, '#takePass', PASS_B);
  await b.click('#takeGo');
  const tookB = await waitStorage(B.sw, 'redactionAdmin', (v) => v.lastPublished === 5, { timeout: 30000 });
  check('ajouter un admin : B reprend (même rédaction, chaîne du fichier)', tookB.newsroom.id === adminA.newsroom.id && tookB.keys.length === 2);
  await b.waitForSelector('#edNormal:not([hidden])');
  check('« Je rejoins… » : après la reprise, la rédaction est rejointe (nom, Publier…, rien à publier)', !('joining' in tookB) && tookB.newsroom.name === 'Service photo — Exemple'
    && (await b.textContent('#nrTitle')) === 'Service photo — Exemple' && await visible(b, '#publishBtn') && !(await visible(b, '#edJoin'))
    && (await b.textContent('#pubState')).endsWith('rien à publier'), await b.textContent('#pubState'));
  const v6 = await publish(B, b, v5.text, { pass: PASS_B });
  const p6 = payloadOf(v6.text);
  const verify = (text, trust) => r.evaluate(([text, trust]) => redactionVerify(JSON.parse(text), trust).then((x) => ({ ok: x.ok, reason: x.reason, keys: x.keys, revoked: x.revoked })), [text, trust]);
  const onlyA = { newsroomId: adminA.newsroom.id, keys: [adminA.myPub], lastVersion: 3 };
  const res6 = await verify(v6.text, onlyA);
  check('ajouter un admin : une version publiée par B est acceptée par un poste qui ne connaissait que A', p6.version === 6 && res6.ok && res6.keys.includes(adminB.myPub), JSON.stringify(res6));

  // --- reprise : les fiches du carnet pas encore publiées sur ce poste ne sont pas perdues ---
  // R modifie Bruno (rev 2 → 3) et ajoute une fiche, puis veut publier : refusé (v6 de B plus récente) ; la reprise de
  // la v6 garde les deux (et la publication suivante les porte).
  await r.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Sport, Bretagne, Normandie');
  await r.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Tab');
  const cloeCode = await r.evaluate(() => encodeCode(CARNET_CODE_PREFIX, 1, { people: [{ firstName: 'Cloé', lastName: 'Tanguy', email: 'cloe.t@example.org' }] }));
  await r.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await r.fill('#codeIn', cloeCode);
  await r.click('#codeGo');
  await msgOf(r, '#collectMsg');
  for (let i = 0; i < 80; i++) { const bk = await bookOf(R, r, PASS); if (bk.some((x) => x.lastName === 'Tanguy') && bk.find((x) => x.id === brunoRid).rev === 3) break; await r.waitForTimeout(100); }
  await r.evaluate((t) => { __inPlace = t; document.getElementById('pubMsg').textContent = ''; }, v6.text);
  await r.click('#publishBtn');
  check('carnet modifié ici, publication refusée : une version plus récente existe', /plus récente/.test(await msgOf(r, '#pubMsg')), await r.textContent('#pubMsg'));
  await r.evaluate(() => closePublish());

  // --- reprise : un retrait pas encore publié sur ce poste n'est pas perdu ---
  // R (clé de A) retire B sans publier, puis reprend la version 6 publiée par B : le retrait reste et part ensuite.
  const askB = await revoke(r, adminB.myPub);
  check('retirer un admin : confirmation qui nomme la personne et son empreinte', askB.includes('Adjoint') && askB.includes(fpB), askB);
  await waitStorage(R.sw, 'redactionAdmin', (v) => v.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0);
  await r.waitForSelector(`#adminList li[data-pub="${adminB.myPub}"] .adm-unrevoke`);
  check('retrait pas encore publié : « Annuler le retrait »', (await r.textContent(`#adminList li[data-pub="${adminB.myPub}"]`)).includes('retirée à la prochaine publication'));
  await r.click(`#adminList li[data-pub="${adminB.myPub}"] .adm-unrevoke`);
  const back = await waitStorage(R.sw, 'redactionAdmin', (v) => !v.keys.find((k) => k.pub === adminB.myPub).revokedAt);
  check('annuler le retrait : la clé redevient active', !('revoking' in back.keys.find((k) => k.pub === adminB.myPub)) && Boolean(await r.$(`#adminList li[data-pub="${adminB.myPub}"] .adm-revoke`)));
  await revoke(r, adminB.myPub);
  await waitStorage(R.sw, 'redactionAdmin', (v) => v.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0);
  await r.evaluate((t) => { __pickText = t; document.getElementById('takeMsg').textContent = ''; }, v6.text);
  await r.click('#takeBtn');
  await r.waitForSelector('#takeBox:not([hidden])');
  await r.fill('#takeRead', READ2); await fillIf(r, '#takePass', PASS);
  await r.click('#takeGo');
  const tookR = await waitStorage(R.sw, 'redactionAdmin', (v) => v.lastPublished === 6, { timeout: 30000 });
  check('reprise : le retrait en attente survit (clé de B toujours retirée chez R)', tookR.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0 && tookR.keys.length === 2, JSON.stringify(tookR.keys));
  const takeMsgR = await msgOf(r, '#takeMsg');
  const bookR7 = await bookOf(R, r, PASS);
  check('reprise : les fiches pas encore publiées sont gardées, et dites', /Fiches du carnet pas encore publiées, gardées : 2\./.test(takeMsgR)
    && bookR7.find((x) => x.id === brunoRid).notes === 'Sport, Bretagne, Normandie' && bookR7.find((x) => x.id === brunoRid).rev === 3 && bookR7.some((x) => x.lastName === 'Tanguy'), takeMsgR + ' ' + JSON.stringify(bookR7.map((x) => [x.lastName, x.rev, x.notes])));
  const v7r = await publish(R, r, v6.text);
  const p7r = payloadOf(v7r.text);
  check('reprise : le retrait est dans la publication suivante (sans le marqueur local)', p7r.version === 7 && p7r.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0
    && !p7r.keys.some((k) => 'revoking' in k), JSON.stringify(p7r.keys));
  check('après la publication : le retrait publié ne s’annule plus', !(await r.$(`#adminList li[data-pub="${adminB.myPub}"] .adm-unrevoke`)));
  const opened7r = await r.evaluate(([env, read]) => openCarnet(env, read), [p7r.carnet, READ2]);
  check('reprise : la publication suivante porte les fiches gardées', opened7r.people.find((x) => x.id === brunoRid).notes === 'Sport, Bretagne, Normandie' && opened7r.people.some((x) => x.lastName === 'Tanguy'), JSON.stringify(opened7r.people.map((x) => [x.lastName, x.rev])));

  // --- retirer un admin : A retiré par B ---
  check('retirer un admin : pas de « Retirer » pour sa propre clé', !(await b.$(`#adminList li[data-pub="${adminB.myPub}"] .adm-revoke`)) && Boolean(await b.$(`#adminList li[data-pub="${adminA.myPub}"] .adm-revoke`)));
  await revoke(b, adminA.myPub);
  check('retirer un admin : retiré à la prochaine publication', (await msgOf(b, '#adminMsg')).startsWith('✓') && (await B.store('redactionAdmin')).keys.find((k) => k.pub === adminA.myPub).revokedAt > 0);
  const v7 = await publish(B, b, v6.text, { pass: PASS_B });
  const p7 = payloadOf(v7.text);
  const res7 = await verify(v7.text, { ...onlyA, lastVersion: 6 });
  check('retirer un admin : version 7 signée par B, A listé avec revokedAt', p7.keys.find((k) => k.pub === adminA.myPub).revokedAt > 0 && res7.ok && res7.revoked.includes(adminA.myPub), JSON.stringify(res7));
  // Une version ensuite signée par A (sa clé privée, hors de la page) est refusée.
  const v8 = await r.evaluate(async ([p7, admin, pass]) => {
    const opened = await openCarnet(admin.privSealed, pass);
    return JSON.stringify(await redactionSign({ ...p7, version: 8 }, base64ToBytes(opened.priv), admin.myPub));
  }, [p7, adminA, PASS]);
  const res8 = await verify(v8, { newsroomId: adminA.newsroom.id, keys: res7.keys, revoked: res7.revoked, lastVersion: 7 });
  check('retirer un admin : une version ensuite signée par A est refusée (unknown-key)', res8.ok === false && res8.reason === 'unknown-key', JSON.stringify(res8));

  // --- tableau : plusieurs lieux (montrés, ajoutés, retirés, rendus principaux) et ajout rapide par une ligne ---
  // Sur le poste de B (carnet ouvert par sa dernière publication).
  await b.waitForSelector('#bookOpenView:not([hidden])');
  const bookB = async () => bookOf(B, b, PASS_B);
  const waitB = async (pred) => { let bk; for (let i = 0; i < 80 && !pred(bk = await bookB()); i++) await b.waitForTimeout(100); return bk; };
  const brunoRow = `#bookTable tr[data-rid="${brunoRid}"]`;
  const revB0 = (await bookB()).find((x) => x.id === brunoRid).rev;
  // Ajouter un lieu : la recherche de lieux hors ligne propose la ville (avec son point), puis un pays entier.
  await b.focus(`${brunoRow} .adm-pl-add`);
  await b.waitForFunction(() => typeof PLACES !== 'undefined', null, { timeout: 30000 });
  const addPlace = async (typed, pickPrefix) => {
    await b.fill(`${brunoRow} .adm-pl-add`, typed);
    const opt = await b.$$eval('#placeList option', (os, pre) => (os.find((o) => o.value.startsWith(pre)) || {}).value || null, pickPrefix);
    if (opt) await b.fill(`${brunoRow} .adm-pl-add`, opt);
    await b.press(`${brunoRow} .adm-pl-add`, 'Enter');
    return opt;
  };
  // Texte libre : pas enregistré en quittant le champ (le brouillon reste) ; Entrée dit de choisir dans la liste.
  await b.fill(`${brunoRow} .adm-pl-add`, 'Zzyx-sur-Mer');
  await b.click('#bookFilter');
  await b.waitForTimeout(300);
  check('lieux : un texte libre n’est pas enregistré en quittant le champ, il reste', (await bookB()).find((x) => x.id === brunoRid).rev === revB0
    && (await b.inputValue(`${brunoRow} .adm-pl-add`)) === 'Zzyx-sur-Mer');
  await b.press(`${brunoRow} .adm-pl-add`, 'Enter');
  check('lieux : Entrée sur un texte qui n’est pas une proposition → choisir dans la liste, rien d’ajouté', (await msgOf(b, '#bookMsg')) === 'Choisissez un lieu dans la liste proposée.'
    && (await bookB()).find((x) => x.id === brunoRid).rev === revB0);
  await b.fill(`${brunoRow} .adm-pl-add`, '');
  const optMars = await addPlace('Marseille', 'Marseille (FR)');
  let bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).rev === revB0 + 1);
  let br = bk.find((x) => x.id === brunoRid);
  check('lieux : ajouter un lieu par la recherche (avec son point) fait monter rev', optMars === 'Marseille (FR)' && br.places.length === 1 && br.places[0].city === 'Marseille'
    && typeof br.places[0].lat === 'number' && br.rev === revB0 + 1, JSON.stringify(br));
  check('lieux : Entrée avec un lieu garde le focus dans le champ d’ajout (vidé)', await b.evaluate((s) => document.activeElement === document.querySelector(s) && document.activeElement.value === '', `${brunoRow} .adm-pl-add`));
  await addPlace('Nice', 'Nice (FR)');
  const optIt = await addPlace('Italie', 'Italie (tout le pays)');
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).places.length === 3);
  br = bk.find((x) => x.id === brunoRid);
  check('lieux : pays entier proposé comme dans le carnet', optIt === 'Italie (tout le pays)' && br.places[2].whole === true && br.places[2].country === 'IT' && br.rev === revB0 + 3, JSON.stringify(br.places));
  const cellText = async () => (await b.textContent(`${brunoRow} .adm-pl-list`)).replace(/\s+/g, ' ').trim();
  check('lieux : le principal, puis « aussi : … »', (await cellText()) === 'Marseille (FR)×aussi : Nice×, Italie (tout le pays)×', await cellText());
  // Rendre principal : Nice ; retirer : Italie.
  await b.click(`${brunoRow} .adm-pl-up[aria-label="Rendre principal : Nice (FR)"]`);
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).rev === revB0 + 4);
  br = bk.find((x) => x.id === brunoRid);
  check('lieux : rendre principal un autre lieu fait monter rev (lieu à plat suivi)', br.places.map((x) => x.city || x.country).join() === 'Nice,Marseille,IT' && br.city === 'Nice' && br.rev === revB0 + 4, JSON.stringify(br));
  await b.click(`${brunoRow} .adm-pl-x[aria-label="Retirer le lieu Italie (tout le pays)"]`);
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).rev === revB0 + 5);
  br = bk.find((x) => x.id === brunoRid);
  check('lieux : retirer un lieu fait monter rev', br.places.length === 2 && br.rev === revB0 + 5 && (await cellText()) === 'Nice (FR)×aussi : Marseille×', await cellText());
  for (const c of ['Lyon', 'Rennes', 'Brest']) await addPlace(c, c + ' (FR)');
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).places.length === 5);
  check('lieux : 5 au plus, le champ d’ajout disparaît', bk.find((x) => x.id === brunoRid).places.length === 5 && !(await visible(b, `${brunoRow} .adm-pl-add`)));
  check('lieux : filtre sur un lieu secondaire', await (async () => { await b.fill('#bookFilter', 'brest'); const r = await b.$$eval('#bookTable tbody tr[data-rid]', (rs) => rs.filter((x) => !x.hidden).map((x) => x.dataset.rid)); await b.fill('#bookFilter', ''); return r.length === 1 && r[0] === brunoRid; })());

  // Ajout rapide : la dernière ligne, toujours là.
  const nB = (await bookB()).length;
  check('ajout rapide : ligne vide en dernier, « + Ajouter un photographe »', await b.$eval('#bookTable tbody tr:last-child', (tr) => tr.classList.contains('adm-new') && tr.querySelector('input').placeholder === '+ Ajouter un photographe'));
  await b.focus('#bookTable tr.adm-new .adm-new-name');
  await b.press('#bookTable tr.adm-new .adm-new-name', 'Tab');
  await b.fill('#bookTable tr.adm-new .adm-new-name', '   ');
  await b.click('#bookFilter');
  await b.waitForTimeout(300);
  check('ajout rapide : ligne vide pas enregistrée', (await bookB()).length === nB && (await b.$$('#bookTable tbody tr[data-rid]')).length === nB);
  await b.focus('#bookTable tr.adm-new .adm-new-name');
  await b.keyboard.type('Ferrand');
  await b.keyboard.press('Tab');
  bk = await waitB((l) => l && l.length === nB + 1);
  const lou = bk.find((x) => x.lastName === 'Ferrand');
  check('ajout rapide : fiche créée (rid neuf, rev 1, provenance « saisie »)', lou && typeof lou.id === 'string' && lou.id.length >= 8 && lou.rev === 1 && lou.from === 'typed'
    && !bk.some((x) => x !== lou && x.id === lou.id), JSON.stringify(lou));
  const louRow = `#bookTable tr[data-rid="${lou.id}"]`;
  check('ajout rapide : le focus passe au prénom de la nouvelle ligne, la ligne d’ajout reste vide en dernier', await b.evaluate((s) => document.activeElement === document.querySelector(`${s} [data-f="firstName"]`)
    && document.querySelector('#bookTable tbody tr:last-child').classList.contains('adm-new') && document.querySelector('.adm-new-name').value === ''
    && document.querySelector(`${s} .adm-from`).textContent === 'Saisie', louRow));
  await b.keyboard.type('Lou');
  await b.keyboard.press('Enter');
  check('ajout rapide : Entrée passe au champ suivant (lieux)', await b.evaluate((s) => document.activeElement === document.querySelector(`${s} .adm-pl-add`), louRow));
  await b.keyboard.type('Bordeaux');
  const optBx = await b.$$eval('#placeList option', (os) => (os.find((o) => o.value === 'Bordeaux (FR)') || {}).value || null);
  await b.fill(`${louRow} .adm-pl-add`, optBx);
  await b.keyboard.press('Enter');
  await b.keyboard.press('Enter');
  check('ajout rapide : Entrée dans le champ de lieu vide passe au téléphone', await b.evaluate((s) => document.activeElement === document.querySelector(`${s} [data-f="phone"]`), louRow));
  await b.keyboard.type('06 39 98 00 13');
  await b.keyboard.press('Enter');
  await b.keyboard.type('lou.f@example.org');
  await b.keyboard.press('Tab');
  bk = await waitB((l) => l && (l.find((x) => x.lastName === 'Ferrand') || {}).email === 'lou.f@example.org');
  const lou2 = bk.find((x) => x.id === lou.id);
  check('ajout rapide : la ligne se complète au clavier, téléphone normalisé, rev qui monte', lou2.firstName === 'Lou' && lou2.phone === '+33 6 39 98 00 13'
    && lou2.places.length === 1 && lou2.places[0].city === 'Bordeaux' && typeof lou2.places[0].lat === 'number' && lou2.rev === 5, JSON.stringify(lou2));
  check('ajout rapide : carnet toujours chiffré au repos', !JSON.stringify(await B.sw.evaluate(() => chrome.storage.local.get(null))).includes('Ferrand'));
  // Ligne d'édition et résumé : les fiches changées depuis la version 7.
  await b.waitForFunction(() => document.getElementById('pubState').textContent.endsWith('2 changements à publier'));
  check('ligne d’édition : 2 changements à publier (1 fiche ajoutée, 1 modifiée)', /^Version 7 publiée le \d\d\/\d\d · 2 changements à publier$/.test(await b.textContent('#pubState')), await b.textContent('#pubState'));
  // Publication : la nouvelle fiche et tous les lieux.
  const v8b = await publish(B, b, v7.text, { pass: PASS_B });
  check('résumé : « + 1 fiche · 1 modifiée »', v8b.summary.includes('Carnet de la rédaction + 1 fiche · 1 modifiée'), v8b.summary);
  const p8b = payloadOf(v8b.text);
  const opened8 = p8b.carnet ? await b.evaluate(([env, read]) => openCarnet(env, read), [p8b.carnet, READ2]) : null;
  const pubLou = opened8 && opened8.people.find((x) => x.id === lou.id), pubBruno = opened8 && opened8.people.find((x) => x.id === brunoRid);
  check('publier : la fiche ajoutée et tous les lieux sont dans le fichier', pubLou && pubLou.rev === 5 && !('from' in pubLou) && pubLou.places[0].city === 'Bordeaux'
    && pubBruno && pubBruno.places.map((x) => x.city).join() === 'Nice,Marseille,Lyon,Rennes,Brest' && pubBruno.rev === revB0 + 8, JSON.stringify(opened8 && opened8.people));

  // --- Tableau à 760 px : rien de coupé sans le dire ---
  await b.setViewportSize({ width: 760, height: 900 });
  const narrow = await b.evaluate(() => {
    const wrap = document.getElementById('bookWrap');
    const x = document.querySelector('#bookTable .adm-pl-x'), up = document.querySelector('#bookTable .adm-pl-up');
    const rx = x.getBoundingClientRect(), ru = up.getBoundingClientRect();
    // Contraste du bord du filtre sur le papier (couleur calculée, mélange avec le fond).
    const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m; };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const paper = rgb(getComputedStyle(document.body).backgroundColor);
    const bc = rgb(getComputedStyle(document.getElementById('bookFilter')).borderTopColor);
    const a = bc.length > 3 ? bc[3] : 1;
    const mix = [0, 1, 2].map((i) => bc[i] * a + paper[i] * (1 - a));
    const L1 = lum(mix), L2 = lum(paper), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const cell = getComputedStyle(document.querySelector('#bookTable tr[data-rid] [data-f="email"]'));
    const sel = document.querySelector('#bookTable tr[data-rid] .adm-sel input').getBoundingClientRect();
    const first = document.querySelector('#bookTable tr[data-rid] [data-f="lastName"]').getBoundingClientRect();
    return { scrolls: wrap.scrollWidth > wrap.clientWidth, overflow: getComputedStyle(wrap).overflowX, tab: wrap.tabIndex, label: wrap.getAttribute('aria-label'),
      x: [rx.width, rx.height], up: [ru.width, ru.height], gap: rx.left - ru.right, ratio, cellBorder: cell.borderTopStyle !== 'none' && cell.borderTopColor !== 'rgba(0, 0, 0, 0)',
      selTop: Math.abs(sel.top - first.top) < 8, notesMax: getComputedStyle(document.querySelector('#bookTable td.adm-notes')).maxWidth };
  });
  check('tableau à 760 px : la zone défile (focusable, nommée), rien de coupé en silence', narrow.scrolls && narrow.overflow === 'auto' && narrow.tab === 0
    && narrow.label === 'Tableau des fiches (défile horizontalement)', JSON.stringify(narrow));
  check('tableau : × et lieu secondaire d’au moins 24 px, séparés', narrow.x[0] >= 24 && narrow.x[1] >= 24 && narrow.up[1] >= 24, JSON.stringify(narrow));
  check('tableau : cellules bordées au repos, bord du filtre ≥ 3:1, cases en haut des lignes, Notes limitées', narrow.cellBorder && narrow.ratio >= 3 && narrow.selTop && narrow.notesMax !== 'none', JSON.stringify(narrow));

  console.log('erreurs', JSON.stringify(errs));
  if (logged.length) console.log('console', JSON.stringify(logged));
  await Promise.all([A.ctx.close(), R.ctx.close(), B.ctx.close()]);
})().catch((e) => { console.log(e); process.exit(1); });
