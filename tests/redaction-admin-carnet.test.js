// Page admin de la rédaction (redaction.html) : carnet de la rédaction (collecter : code, .vcf, carnet personnel ;
// doublons réunis champ par champ ; tableau avec rev), publication du carnet (enveloppe v3, revAt) appliquée chez un
// iconographe avec la clé du code d'invitation, « Changer le code d'invitation », reprise depuis le fichier publié sur
// un autre poste (clé restaurée de sa sauvegarde v2, puis adjoint avec le code), ajout et retrait d'un admin, et
// « Repartir du fichier publié » avec le code seul (clé perdue sans sauvegarde).
// Trois profils, chacun avec son carnet personnel : A (admin), R (même clé restaurée, sert aussi de poste
// d'iconographe), B (adjoint).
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

const PERSO = 'phrase du carnet personnel assez longue', BK = 'phrase de la sauvegarde de la clé';
const ANA = { firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org', phone: '+33 6 39 98 00 10', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] };
const VCF = [
  'BEGIN:VCARD', 'VERSION:3.0', 'N:Vasseur;Bruno;;;', 'FN:Bruno Vasseur', 'TEL;TYPE=CELL:+33 6 39 98 00 11', 'END:VCARD',
  'BEGIN:VCARD', 'VERSION:3.0', 'N:Quillevère;Anna;;;', 'FN:Anna Quillevère', 'TEL;TYPE=CELL:+33639980010', 'EMAIL:anna.autre@example.org', 'END:VCARD', '',
].join('\r\n');

(async () => {
  const errs = [], logged = [];
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); }); };
  // Profil avec son carnet personnel, créé dans carnet.html (onglet gardé ouvert : la page Rédaction s'ouvre avec la
  // clé de session du carnet).
  const profile = async (people = []) => {
    const r = await launch(EXT, { acceptDownloads: true });
    await r.sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true, carnetLockMinutes: 240 })));
    r.store = (k) => r.sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
    r.cp = await r.ctx.newPage();
    watch(r.cp);
    await r.cp.goto(`chrome-extension://${r.id}/carnet.html`);
    await r.cp.waitForFunction(() => typeof Carnet !== 'undefined');
    await r.cp.evaluate(async ([pass, people]) => { await Carnet.create(pass); for (const x of people) await Carnet.save(x); }, [PERSO, people]);
    return r;
  };
  const unlockAdmin = async (p) => {
    await p.fill('#unlockPass', PERSO);
    await p.click('#unlockGo');
    await p.waitForSelector('#lockView', { state: 'hidden', timeout: 30000 });
  };
  const openAdmin = async (P) => {
    const p = await P.ctx.newPage();
    watch(p);
    await p.addInitScript(DOUBLE);
    await p.goto(`chrome-extension://${P.id}/redaction.html`);
    await p.waitForFunction(() => document.body.dataset.ready === '1');
    if (!(await p.isHidden('#lockView'))) await unlockAdmin(p);
    return p;
  };
  // Message final d'un écran (« Un instant… » pendant le calcul de la clé ne compte pas).
  const msgOf = (p, sel) => p.waitForFunction((s) => !['', 'Un instant…'].includes(document.querySelector(s).textContent), sel, { timeout: 30000 }).then(() => p.textContent(sel));
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  // Nouvelle rédaction (name) ou, sans nom, « Je rejoins une rédaction qui publie déjà ».
  const createKey = async (p, name, label) => {
    await p.click(name ? '#choiceNew' : '#choiceJoin');
    if (name) await p.fill('#nrName', name);
    await p.fill('#nrLabel', label);
    await p.click('#createGo');
    // Le guide continue (Contenu, ou Votre code pour un adjoint) ; on le quitte pour la page en rubriques.
    await p.waitForSelector(name ? '#gContent:not([hidden])' : '#gCode:not([hidden])', { timeout: 30000 });
    await p.click('#guideQuit');
    await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
    await p.waitForFunction(() => document.activeElement.id === (document.getElementById('edJoin').hidden ? 'publishBtn' : 'copyJoinCode'), null, { timeout: 30000 });
  };
  // Page ouverte : « Verrouiller » visible dans le bandeau.
  const unlocked = (p) => p.evaluate(() => !document.body.classList.contains('locked'));
  // Rubriques de la page (Publication, Carnet de la rédaction, Configuration, Clé et équipe) : une seule affichée.
  const go = async (p, rub) => { await p.click(`#rubs a[data-rub="${rub}"]`); await p.waitForFunction((r) => !document.querySelector(`#adminView > [data-rub="${r}"]`).hidden, rub); };
  // Clé et équipe : code d'invitation, admins, sauvegarde, reprise.
  const openKeys = (p) => go(p, 'equipe');
  // Retirer un admin : « Retirer », puis la confirmation qui nomme la personne.
  const revoke = async (p, pub) => {
    await openKeys(p);
    await p.click(`#adminList li[data-pub="${pub}"] .adm-revoke`);
    await p.waitForSelector(`#adminList li[data-pub="${pub}"] .adm-confirm`);
    const ask = await p.textContent(`#adminList li[data-pub="${pub}"] .adm-confirm-text`);
    await p.click(`#adminList li[data-pub="${pub}"] .adm-revoke-go`);
    return ask;
  };
  // Fiches du carnet de la rédaction gardé chez l'admin (dans son carnet personnel, meta.admin).
  const bookOf = async (P, p) => p.evaluate(() => Carnet.adminGet().then((s) => (s ? s.book.people : null)));
  const secretsOf = (p) => p.evaluate(() => Carnet.adminGet());
  // keyId de la clé de lecture gardée dans le carnet (celle du code d'invitation en cours).
  const keyIdOf = (p) => p.evaluate(() => Carnet.adminGet().then((s) => (s && s.readKey ? redactionReadKeyId(fromB64url(s.readKey)) : null)));
  const inviteOf = async (p) => (await p.textContent('#inviteCode')).trim();
  // Code d'invitation → { newsroom, fp, readKey (base64url) }.
  const decode = (p, code) => p.evaluate((code) => { const r = redactionInviteDecode(code); return r.ok ? { ...r.invite, readKey: toB64url(r.invite.readKey) } : null; }, code);
  // Carnet d'une publication ouvert avec la clé d'un code d'invitation.
  const openWith = (p, env, code) => p.evaluate(([env, code]) => redactionOpenBook(env, redactionInviteDecode(code).invite.readKey), [env, code]);
  // Publier… : emplacement en place `inPlace` (null : première publication) ; rend le texte écrit.
  const publish = async (P, p, inPlace) => {
    const before = (await P.store('redactionAdmin')).lastPublished;
    await go(p, 'partage');
    await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, inPlace);
    await p.click('#publishBtn');
    // Aucun fichier en place : rédaction créée ici, droit au résumé ; sinon la question « Premier fichier ».
    if (inPlace === null) {
      await p.waitForSelector('#pubManual:not([hidden]), #pubConfirm:not([hidden])');
      if (await visible(p, '#pubManual')) await p.click('#pubSkipInPlace');
    }
    await p.waitForSelector('#pubConfirm:not([hidden])');
    const asked = Boolean(await p.$('#publishBox input[type=password]:visible'));
    const summary = await p.textContent('#pubSummary');
    await p.click('#publishGo');
    const msg = await msgOf(p, '#pubMsg');
    if (!msg.startsWith('✓')) return { text: null, msg, asked, summary };
    await waitStorage(P.sw, 'redactionAdmin', (v) => v.lastPublished > before, { timeout: 30000 });
    const w = await p.evaluate(() => __calls.filter((c) => c[0] === 'write').map((c) => c[1]));
    return { text: w[w.length - 1], msg, asked, summary };
  };
  const payloadOf = (text) => JSON.parse(JSON.parse(text).payload);

  // Carnet personnel de A (pour « Copier depuis mon carnet »).
  const A = await profile([
    { firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe.l@example.org', phone: '+33 6 39 98 00 12' },
    { firstName: 'Paul', lastName: 'Morvan', email: 'paul.m@example.org' },
  ]);

  let a = await openAdmin(A);
  await createKey(a, 'Service photo — Exemple', 'Camille Martin');
  const adminA = await A.store('redactionAdmin');
  const secA = await secretsOf(a);
  const made = { fp: await a.textContent('#keyFp') };
  const invite0 = await inviteOf(a);

  // --- Carnet de la rédaction ouvert avec la page ; « Verrouiller » verrouille toute la page ---
  await go(a, 'carnet');
  check('après la création : carnet de la rédaction ouvert, sans phrase', await unlocked(a) && await visible(a, '#bookOpenView') && !(await a.$('#bookSec input[type=password]:visible')));
  await a.click('#lockNow');
  await a.waitForSelector('#lockView:not([hidden])');
  check('verrouiller : toute la page (carnet de la rédaction compris), le carnet personnel est verrouillé', !(await unlocked(a)) && !(await visible(a, '#bookOpenView'))
    && !(await visible(a, '#adminView')) && (await a.$$('#bookTable tbody tr')).length === 0 && !(await a.evaluate(() => Carnet.isUnlocked())));
  await unlockAdmin(a);
  await a.waitForSelector('#adminView:not([hidden])');
  await go(a, 'carnet');
  await a.waitForSelector('#bookOpenView:not([hidden])');
  check('déverrouiller avec la phrase du carnet : carnet de la rédaction vide, ouvert', (await a.$$('#bookTable tbody tr[data-rid]')).length === 0
    && (await a.$$('#bookTable tbody tr.adm-new')).length === 1 && await unlocked(a));

  // --- collecter : un code de partage (1 fiche) et un .vcf (2 contacts) ---
  const code = await a.evaluate((ana) => encodeCode(CARNET_CODE_PREFIX, 1, { people: [ana] }), ANA);
  await a.fill('#codeIn', code);
  await a.click('#codeGo');
  check('collecter : code collé → 1 fiche ajoutée', (await msgOf(a, '#collectMsg')) === '✓ 1 fiche ajoutée.', await a.textContent('#collectMsg'));
  await a.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await a.setInputFiles('#fileIn', { name: 'contacts.vcf', mimeType: 'text/vcard', buffer: Buffer.from(VCF) });
  check('collecter : .vcf de 2 contacts → 2 fiches ajoutées', (await msgOf(a, '#collectMsg')) === '✓ 2 fiches ajoutées.', await a.textContent('#collectMsg'));
  let book = await bookOf(A, a);
  check('collecter : 3 fiches avec rid et rev 1, provenance notée', book && book.length === 3 && book.every((x) => typeof x.id === 'string' && x.id.length >= 8 && x.rev === 1)
    && new Set(book.map((x) => x.id)).size === 3 && book.filter((x) => x.from === 'code').length === 1 && book.filter((x) => x.from === 'vcf').length === 2, JSON.stringify(book));
  const local = JSON.stringify(await A.sw.evaluate(() => chrome.storage.local.get(null)));
  check('collecter : carnet de la rédaction chiffré dans le carnet personnel (aucun nom en clair dans le stockage)', !local.includes('Quillevere') && !local.includes('Vasseur')
    && !('carnetSealed' in (await A.store('redactionAdmin'))));
  check('tableau : 3 lignes, provenance affichée', (await a.$$('#bookTable tbody tr[data-rid]')).length === 3 && (await a.textContent('#bookTable tbody')).includes('Code collé'));
  // Même code une seconde fois : déjà là, rien d'ajouté.
  await a.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await a.fill('#codeIn', code);
  await a.click('#codeGo');
  check('collecter : même fiche une seconde fois → déjà présente, rien d’ajouté', (await msgOf(a, '#collectMsg')) === 'Aucune fiche ajoutée (1 déjà présente).' && (await bookOf(A, a)).length === 3, await a.textContent('#collectMsg'));

  // Copier depuis le carnet personnel : déjà ouvert avec la page, le choix des fiches tout de suite.
  await a.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await a.click('#importBtn');
  await a.click('#mineBtn');
  await a.waitForSelector('#mineBox:not([hidden])', { timeout: 30000 });
  const mineNames = await a.$$eval('#mineList label', (ls) => ls.map((l) => l.textContent.trim()));
  check('copier depuis mon carnet : aucune phrase demandée, fiches personnelles proposées', !(await visible(a, '#askPassBox')) && mineNames.length === 2
    && mineNames.some((n) => n.includes('Laurentin')), JSON.stringify(mineNames));
  await a.check('#mineList label:has-text("Laurentin") input');
  await a.click('#mineGo');
  check('copier depuis mon carnet : 1 fiche ajoutée', (await msgOf(a, '#collectMsg')) === '✓ 1 fiche ajoutée.', await a.textContent('#collectMsg'));
  book = await bookOf(A, a);
  check('copier depuis mon carnet : provenance « mine », 4 fiches, le carnet reste ouvert', book.length === 4 && book.some((x) => x.lastName === 'Laurentin' && x.from === 'mine')
    && await a.evaluate(() => Carnet.isUnlocked()) && await unlocked(a), JSON.stringify(book.map((x) => [x.lastName, x.from])));

  // --- doublons : même téléphone (Ana du code, Anna du .vcf) ---
  await a.waitForSelector('#dupList .adm-dup');
  const dups = await a.$$('#dupList .adm-dup');
  const dupText = await a.textContent('#dupList');
  check('doublons : la paire au même téléphone est proposée (et elle seule)', dups.length === 1 && dupText.includes('Quillevere') && dupText.includes('Quillevère'), dupText);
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
  book = await bookOf(A, a);
  const merged = book.filter((x) => /quillev/i.test(x.lastName));
  check('doublons : réunies en une seule fiche, avec les champs choisis, rev 2',
    book.length === 3 && merged.length === 1 && merged[0].firstName === 'Anna' && merged[0].lastName === 'Quillevère' && merged[0].email === 'ana.q@example.org'
    && merged[0].places.length === 1 && merged[0].rev === 2, JSON.stringify(merged));
  const anaRid = merged[0].id;

  // --- rev : modifier une cellule ---
  const brunoRid = book.find((x) => x.lastName === 'Vasseur').id;
  await a.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Sport, Bretagne');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Tab');
  const brunoAfter = async () => (await bookOf(A, a)).find((x) => x.id === brunoRid);
  let bruno;
  for (let i = 0; i < 80 && !((bruno = await brunoAfter()) && bruno.rev === 2); i++) await a.waitForTimeout(100);
  check('rev : modifier une cellule fait passer rev de 1 à 2', bruno.rev === 2 && bruno.notes === 'Sport, Bretagne', JSON.stringify(bruno));
  // Échap : la cellule revient à la valeur enregistrée, rien n'est enregistré.
  await a.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Texte à oublier');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Escape');
  check('tableau : Échap remet la cellule', (await a.inputValue(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`)) === 'Sport, Bretagne');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Tab');
  await a.waitForTimeout(300);
  check('tableau : après Échap, rev inchangé', (await brunoAfter()).rev === 2);
  // Nom vidé : refusé, la cellule revient, rev inchangé.
  await a.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="lastName"]`, '');
  await a.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="lastName"]`, 'Tab');
  check('tableau : nom vidé → refusé, la cellule revient', (await msgOf(a, '#bookMsg')) === 'Le nom est obligatoire.'
    && (await a.inputValue(`#bookTable tr[data-rid="${brunoRid}"] [data-f="lastName"]`)) === 'Vasseur' && (await brunoAfter()).rev === 2);
  // Filtre et tri.
  await a.fill('#bookFilter', 'lyon');
  const shown = await a.$$eval('#bookTable tbody tr[data-rid]', (rs) => rs.filter((r) => !r.hidden).map((r) => r.dataset.rid));
  check('tableau : filtre sur le lieu', shown.length === 1 && shown[0] === anaRid, JSON.stringify(shown));
  await a.fill('#bookFilter', '');
  await a.click('#bookTable th button[data-sort="lastName"]');
  const sorted = await a.$$eval('#bookTable tbody tr[data-rid] [data-f="lastName"]', (is) => is.map((i) => i.value));
  check('tableau : tri par nom', JSON.stringify(sorted) === JSON.stringify(['Laurentin', 'Quillevère', 'Vasseur']), JSON.stringify(sorted));
  // Sélection multiple : supprimer Laurentin.
  const zoeRid = (await bookOf(A, a)).find((x) => x.lastName === 'Laurentin').id;
  const zoeBefore = JSON.stringify((await bookOf(A, a)).find((x) => x.id === zoeRid));
  await a.check(`#bookTable tr[data-rid="${zoeRid}"] .row-sel`);
  await a.click('#bookDelete');
  await a.waitForFunction((rid) => !document.querySelector(`#bookTable tr[data-rid="${rid}"]`), zoeRid);
  // « Annuler » reste quelques secondes : vérifié tout de suite (chaque lecture du carnet chiffré prend du temps).
  check('supprimer la sélection : « 1 fiche supprimée · Annuler »', (await a.textContent('#bookMsg')) === '1 fiche supprimée · Annuler' && await visible(a, '#bookMsg .adm-undo'), await a.textContent('#bookMsg'));
  await a.click('#bookMsg .adm-undo');
  await a.waitForSelector(`#bookTable tr[data-rid="${zoeRid}"]`);
  let zoeBack;
  for (let i = 0; i < 80 && !(zoeBack = (await bookOf(A, a)).find((x) => x.id === zoeRid)); i++) await a.waitForTimeout(100);
  check('annuler la suppression : la fiche revient telle quelle (rid, rev, champs)', JSON.stringify(zoeBack) === zoeBefore, JSON.stringify(zoeBack));
  await a.check(`#bookTable tr[data-rid="${zoeRid}"] .row-sel`);
  await a.click('#bookDelete');
  await a.waitForFunction((rid) => !document.querySelector(`#bookTable tr[data-rid="${rid}"]`), zoeRid);
  for (let i = 0; i < 80 && (await bookOf(A, a)).length !== 2; i++) await a.waitForTimeout(100);
  check('tableau : sélection supprimée', (await bookOf(A, a)).length === 2);
  check('ligne d’édition : pas encore publiée', (await a.textContent('#pubState')) === 'Pas encore partagée');

  // --- publier le carnet : enveloppe v3, scellée par la clé de lecture du code d'invitation, sans aucune phrase ---
  const parts = await a.$$eval('#partList input', (bs) => bs.map((b) => [b.value, b.checked]));
  check('configuration : partie Carnet de la rédaction proposée, cochée', parts.some(([v, c]) => v === 'carnet' && c), JSON.stringify(parts));
  const v1 = await publish(A, a, null);
  check('première publication : le résumé compte les fiches (« + 2 fiches »), aucune phrase demandée', v1.summary.includes('Carnet de la rédaction + 2 fiches') && !v1.asked && v1.text !== null, v1.summary + ' ' + v1.msg);
  const done1 = await a.textContent('#pubDoneText');
  check('après la publication avec le carnet : le code d’invitation est dans « À transmettre à l’équipe »', done1.includes(invite0), done1);
  await a.waitForFunction(() => document.getElementById('pubState').textContent.endsWith('rien de nouveau à partager'));
  check('ligne d’édition après la publication : rien de nouveau à partager', /^Version 1 · partagée le \d{1,2} [a-zéû]+\.? · rien de nouveau à partager$/.test(await a.textContent('#pubState')), await a.textContent('#pubState'));
  const p1 = payloadOf(v1.text);
  const at1 = Date.parse(p1.publishedAt);
  const opened1 = await openWith(a, p1.carnet, invite0);
  const st1 = await A.store('redactionAdmin');
  const kid1 = await keyIdOf(a);
  check('publier : payload.carnet en enveloppe v3 (keyId du code), { people: [{ id, rev, revAt, … }] } sans la provenance', p1.carnet && p1.carnet.v === 3 && p1.carnet.cipher.name === 'AES-GCM'
    && p1.carnet.keyId === kid1 && opened1.people.length === 2 && opened1.people.every((x) => x.id && Number.isInteger(x.rev) && !('from' in x) && x.revAt === at1)
    && !v1.text.includes('Quillev'), JSON.stringify(opened1));
  check('publier : ni la clé de lecture ni les fiches en clair dans le stockage', !JSON.stringify(st1).includes(secA.readKey) && !JSON.stringify(await A.sw.evaluate(() => chrome.storage.local.get(null))).includes(secA.readKey));
  check('publier : la date de publication (revAt) est gardée sur les fiches publiées', (await bookOf(A, a)).every((x) => x.revAt === at1));

  // Poste d'iconographe (profil R, carnet personnel) : applyRedaction avec la clé du code d'invitation.
  const R = await profile();
  const ico = R.cp;
  const apply = (payload, code) => ico.evaluate(async ([pd, code]) => {
    // Poste relié (redactionTrust de cette rédaction) : sans lui, applyRedaction refuse l'attente (poste délié).
    if (!(await chrome.storage.local.get('redactionTrust')).redactionTrust) await chrome.storage.local.set({ redactionTrust: { newsroomId: pd.newsroomId, name: 'R', keys: [], revoked: [], lastVersion: 0, mode: 'linked' } });
    const r = await Carnet.applyRedaction(pd, code ? redactionInviteDecode(code).invite.readKey : undefined);
    return { ok: r.ok, reason: r.reason, added: r.added, updated: r.updated,
      list: r.ok ? Carnet.list().filter((x) => x.redaction).map((x) => ({ name: x.firstName + ' ' + x.lastName, rid: x.rid, revAt: x.revAt })).sort((x, y) => (x.name < y.name ? -1 : 1)) : null };
  }, [{ newsroomId: payload.newsroom.id, version: payload.version, envelope: payload.carnet }, code]);
  const r1 = await apply(p1, invite0);
  check('publier le carnet : chez un iconographe, applyRedaction avec la clé du code donne les fiches de l’admin (avec revAt)',
    r1.ok && r1.added === 2 && JSON.stringify(r1.list.map((x) => x.name)) === JSON.stringify(['Anna Quillevère', 'Bruno Vasseur']) && r1.list.every((x) => x.revAt === at1), JSON.stringify(r1));

  // Publication suivante sans changement : même clé de lecture, iv neuf ; l'iconographe applique sans redonner le code.
  const v2 = await publish(A, a, v1.text);
  check('publication sans changement : le résumé ne liste rien', v2.summary.trim() === '', v2.summary);
  const p2 = payloadOf(v2.text);
  const r2 = await apply(p2, null);
  const opened2 = await openWith(a, p2.carnet, invite0);
  check('publication suivante : même keyId, iv neuf, revAt inchangés, appliquée sans redonner le code chez l’iconographe',
    p2.version === 2 && p2.carnet.keyId === p1.carnet.keyId && p2.carnet.cipher.iv !== p1.carnet.cipher.iv && opened2.people.every((x) => x.revAt === at1) && r2.ok, JSON.stringify(r2));

  // --- une fiche modifiée et « Changer le code d'invitation » : revAt posé sur elle seule, nouveau keyId ---
  await go(a, 'carnet');
  await a.fill(`#bookTable tr[data-rid="${anaRid}"] [data-f="notes"]`, 'Portraits, Lyon');
  await a.press(`#bookTable tr[data-rid="${anaRid}"] [data-f="notes"]`, 'Tab');
  for (let i = 0; i < 80 && (await bookOf(A, a)).find((x) => x.id === anaRid).rev !== 3; i++) await a.waitForTimeout(100);
  await openKeys(a);
  await a.click('#inviteChange');
  await a.waitForSelector('#inviteChangeBox:not([hidden])');
  check('changer le code d’invitation : confirmation d’abord, rien ne change avant', (await a.textContent('#inviteChangeText')).includes('toute l\'équipe devra coller le nouveau code')
    && (await keyIdOf(a)) === kid1 && !(await A.store('redactionAdmin')).inviteChanged);
  // Sauvegarde notée : le code changé la fait revenir (« Clé non sauvegardée »), la sauvegarde n'a pas la nouvelle clé.
  await A.sw.evaluate(() => chrome.storage.local.get('redactionAdmin').then((d) => chrome.storage.local.set({ redactionAdmin: { ...d.redactionAdmin, backupAt: Date.now() } })));
  await a.click('#inviteChangeGo');
  const st2 = await waitStorage(A.sw, 'redactionAdmin', (v) => v.inviteChanged === true);
  await a.waitForFunction((old) => document.getElementById('inviteCode').textContent.trim() !== old, invite0);
  const kid2 = await keyIdOf(a);
  const invite1 = await inviteOf(a);
  const dec1 = await decode(a, invite1);
  check('changer le code d’invitation : nouveau code (même rédaction, même empreinte, autre clé de lecture), message',
    dec1 && dec1.fp === made.fp && dec1.newsroom.id === adminA.newsroom.id && dec1.readKey !== secA.readKey && (await msgOf(a, '#inviteMsg')).startsWith('✓') && kid2 !== kid1, invite1);
  check('changer le code : « Nouveau code valable après la prochaine publication. »', await visible(a, '#invitePending')
    && (await a.textContent('#invitePending')) === 'Nouveau code valable après le prochain partage.');
  check('changer le code : la sauvegarde de la clé est à refaire (backupAt effacé, « Clé non sauvegardée »)', !('backupAt' in st2)
    && await a.evaluate(() => !document.getElementById('keyUnsaved').hidden));
  await go(a, 'partage');
  await a.waitForFunction(() => / · 2 changements à partager$/.test(document.getElementById('pubState').textContent));
  check('changer le code : compté comme un changement à partager (ligne d’édition, point sur Publication)', await visible(a, '#rubs a[data-rub="partage"] .rub-dot'),
    await a.textContent('#pubState'));
  const v3 = await publish(A, a, v2.text);
  const done3 = await a.textContent('#pubDoneText');
  check('changer le code : le message « À transmettre à l’équipe » porte le nouveau code', done3.includes(invite1) && !done3.includes(invite0), done3);
  await a.waitForFunction(() => document.getElementById('pubState').textContent.endsWith('rien de nouveau à partager'));
  check('changer le code : après la publication, rien de nouveau à partager, plus de « Valable après… »', !(await A.store('redactionAdmin')).inviteChanged && !(await visible(a, '#invitePending'))
    && !(await visible(a, '#rubs a[data-rub="partage"] .rub-dot')));
  const p3 = payloadOf(v3.text);
  const at3 = Date.parse(p3.publishedAt);
  const opened3 = await openWith(a, p3.carnet, invite1);
  check('changer le code : la publication suivante a le nouveau keyId (celui de la clé gardée)', p3.carnet.keyId === kid2 && p3.carnet.keyId !== p1.carnet.keyId);
  check('revAt : posé sur la fiche modifiée seulement (les autres gardent la date de leur publication)', opened3.people.find((x) => x.id === anaRid).revAt === at3
    && opened3.people.find((x) => x.id === brunoRid).revAt === at1 && at3 > at1, JSON.stringify(opened3.people.map((x) => [x.lastName, x.rev, x.revAt])));
  const r3 = await apply(p3, null);
  check('changer le code : l’iconographe reçoit code-changed, rien ne change', r3.ok === false && r3.reason === 'code-changed', JSON.stringify(r3));
  const r3b = await apply(p3, invite1);
  check('changer le code : le nouveau code ouvre le carnet ; la date de mise à jour arrive chez l’iconographe', r3b.ok && r3b.updated === 1
    && r3b.list.find((x) => x.rid === anaRid).revAt === at3 && r3b.list.find((x) => x.rid === brunoRid).revAt === at1, JSON.stringify(r3b));

  // --- Mon code d'admin : plus affiché à un admin déjà dans la chaîne (seulement en attente d'ajout) ---
  check('admin dans la chaîne : pas de « Mon code d’admin » dans Admins et équipe', !(await a.$('#myCode')) && !(await a.$('#deputyBox')));

  // --- reprendre : second poste admin (avec son carnet), clé restaurée de la sauvegarde v2 ---
  await openKeys(a);
  await a.click('#backupKey');
  await a.fill('#bkPass1', BK); await a.fill('#bkPass2', BK);
  const [dlA] = await Promise.all([a.waitForEvent('download', { timeout: 30000 }), a.click('#backupGo')]);
  const backup = JSON.parse(require('fs').readFileSync(await dlA.path(), 'utf8'));
  check('sauvegarde v2 téléchargée chez A', backup.v === 2 && backup.pub === adminA.myPub && Boolean(backup.sealed));
  let r = await openAdmin(R);
  await r.evaluate((t) => { __pickText = t; }, JSON.stringify(backup));
  // Ordinateur relié (il a reçu la configuration plus haut) : « Rejoindre les admins de « … » » d'emblée, avec
  // « Récupérer mes droits d'admin… » en petit.
  if (await visible(r, '#gRecover')) await r.click('#gRecover'); else await r.click('#recoverBtn');
  await r.click('#restoreBtn');
  await r.waitForSelector('#restoreBox:not([hidden])');
  check('restaurer : boîte carrée à escalier', await r.evaluate(() => document.getElementById('restoreBox').classList.contains('pix-box')));
  await r.fill('#restorePass', BK);
  await r.click('#restoreGo');
  await r.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  check('reprendre : clé restaurée (libellé provisoire)', (await R.store('redactionAdmin')).lastPublished === 0);
  await r.evaluate((t) => { __pickText = t; }, v3.text);
  await openKeys(r);
  await r.click('#rubs a[data-rub="partage"]');
  await r.click('#takeBtn');
  await r.waitForSelector('#takeBox:not([hidden])');
  const takeInfo = await r.textContent('#takeInfo');
  const takeConfig = await r.textContent('#takePlan');
  check('récupérer (première fois) : l’empreinte de la clé qui signe affichée, à comparer', takeInfo.includes('Code de vérification : ' + made.fp) && !takeInfo.includes('..'), takeInfo);
  check('reprendre : fichier lu, version, signataire et configuration affichés pour information', takeInfo.includes('version 3') && takeInfo.includes('Camille Martin')
    && takeConfig.includes('Sur cet ordinateur'), takeInfo + ' | ' + takeConfig);
  // Première reprise (rien de publié ni repris ici) : le code d'invitation est exigé, il confirme d'où vient le fichier.
  check('reprendre (première fois) : le code d’invitation est demandé, aucune phrase', await visible(r, '#takeCode') && !(await r.$('#takeBox input[type=password]')));
  await r.click('#takeGo');
  check('reprendre (première fois) : sans code → message, rien ne change', (await msgOf(r, '#takeMsg')) !== '' && (await R.store('redactionAdmin')).lastPublished === 0);
  await r.fill('#takeCode', invite1);
  await r.click('#takeGo');
  const took = await waitStorage(R.sw, 'redactionAdmin', (v) => v.lastPublished === 3, { timeout: 30000 });
  const bookA = await bookOf(A, a), bookR = await bookOf(R, r);
  const strip = (l) => JSON.stringify(l.map(({ from: _f, created: _c, modified: _m, ...x }) => x).sort((x, y) => (x.id < y.id ? -1 : 1)));
  check('reprendre : même carnet (rid, rev et revAt compris)', strip(bookA) === strip(bookR) && bookR.find((x) => x.id === anaRid).revAt === at3, strip(bookR));
  check('reprendre : lastPublished = 3, chaîne de clés et libellés du fichier, même clé de lecture', JSON.stringify(took.keys) === JSON.stringify(p3.keys) && took.keys[0].label === 'Camille Martin'
    && (await keyIdOf(r)) === p3.carnet.keyId, JSON.stringify(took.keys));
  check('reprendre : message', (await msgOf(r, '#takeMsg')).startsWith('✓'));
  await openKeys(r);
  check('clé restaurée : même code d’invitation que chez A', (await inviteOf(r)) === invite1, await inviteOf(r));
  const v4 = await publish(R, r, v3.text);
  const p4 = payloadOf(v4.text);
  const opened4 = await openWith(r, p4.carnet, invite1);
  check('reprendre : la publication suivante porte version + 1, même carnet, même code', p4.version === 4 && p4.carnet.keyId === p3.carnet.keyId
    && opened4.people.length === 2 && !v4.asked, JSON.stringify({ v: p4.version }));

  // --- ajouter un admin : B (adjoint) ---
  const B = await profile();
  let b = await openAdmin(B);
  await createKey(b, null, 'Adjoint');
  const adminB = await B.store('redactionAdmin');
  const codeB = (await b.textContent('#joinCode')).trim();
  check('« Je rejoins… » : clé sans nom de rédaction, en attente (joining)', adminB.joining === true && adminB.newsroom.name === '' && adminB.keys.length === 1);
  check('« Je rejoins… » : en attente (dit), mon code d’admin à envoyer, « Récupérer la dernière version… » en secondaire, pas de Publier…', await visible(b, '#joinCode')
    && codeB === `TabulaPix-admin:1:${adminB.myPub}:Adjoint` && (await b.getAttribute('#joinCode', 'data-code')) === codeB && !(await visible(b, '#publishBtn'))
    && await visible(b, '#joinTake') && await b.evaluate(() => document.getElementById('joinTake').classList.contains('secondary') && !document.querySelector('#pubSec .pix-go:not([hidden])')?.checkVisibility())
    && (await b.textContent('#joinWait')) === 'En attente : un admin doit ajouter votre code, puis partager.' && !(await visible(b, '#configSec')) && !(await visible(b, '#bookSec'))
    && !(await b.evaluate(() => document.getElementById('inviteBlock').checkVisibility({ visibilityProperty: true }) && !document.getElementById('inviteBlock').hidden)), codeB);
  check('« Je rejoins… » : aucune clé de lecture inventée (elle viendra de la reprise)', (await secretsOf(b)).readKey === undefined);
  await openKeys(b);
  check('« Je rejoins… » : Admins et équipe dit que le code d’invitation viendra avec le fichier, pas de code ni « Changer »', await visible(b, '#inviteWait')
    && (await b.textContent('#inviteWait')) === 'Arrive avec le fichier de la rédaction, une fois choisi.' && !(await visible(b, '#inviteCode')) && !(await visible(b, '#inviteChange'))
    && (await b.textContent('#inviteCode')) === '');
  check('adjoint en attente : pas de « Ajouter un admin… », pas de point sur Clé et équipe (clé pas encore sauvegardée)', !(await visible(b, '#addAdminOpen'))
    && !(await visible(b, '#rubs a[data-rub="equipe"] .rub-dot')) && !(await visible(b, '#rubs a[data-rub="partage"] .rub-dot')));
  await go(b, 'partage');
  await openKeys(r);
  await r.click('#addAdminOpen');
  await r.fill('#addAdminCode', 'tabulapix-admin:pas-une-cle:X');
  await r.click('#addAdminGo');
  check('ajouter un admin : code illisible → message', (await msgOf(r, '#adminMsg')) === "Ce code n'est pas un code d'admin TabulaPix.");
  await r.evaluate(() => { document.getElementById('adminMsg').textContent = ''; });
  await r.fill('#addAdminCode', codeB);
  await r.click('#addAdminGo');
  check('ajouter un admin : « ✓ Ajout de Adjoint. Publiez pour qu’il compte. », le champ refermé', (await msgOf(r, '#adminMsg')) === "✓ Ajout de Adjoint. Partagez pour qu'il compte."
    && (await r.textContent('#adminList')).includes('Adjoint') && (await r.textContent('#adminList')).includes('ajout compté au prochain partage') && !(await visible(r, '#addAdminCode')), await r.textContent('#adminList'));
  const fpB = await b.textContent('#keyFp');
  check('ajouter un admin : pas d’empreinte dans la liste (seulement dans « Vérification »)', !(await r.textContent('#adminList')).includes(fpB) && !/empreinte/i.test(await r.textContent('#adminList')));
  const v5 = await publish(R, r, v4.text);
  const p5 = payloadOf(v5.text);
  const entB = p5.keys.find((k) => k.pub === adminB.myPub);
  check('ajouter un admin : publié par A, B endossé par A dans la chaîne', p5.version === 5 && entB && entB.label === 'Adjoint' && entB.endorsedBy === adminA.myPub
    && typeof entB.endorsement === 'string' && !('pending' in entB), JSON.stringify(p5.keys));
  // B reprend depuis le fichier publié (sa clé est dans la chaîne) : son carnet ne s'ouvre qu'avec le code d'invitation.
  await b.evaluate((t) => { __pickText = t; }, v5.text);
  await b.click('#joinTake');
  await b.waitForSelector('#takeBox:not([hidden])');
  check('adjoint : le code d’invitation est demandé pour le carnet du fichier', await visible(b, '#takeCode') && (await b.textContent('#takeCodeHelp')) === "Le code envoyé à l'équipe. Il confirme que le fichier vient de votre rédaction.");
  await b.fill('#takeCode', 'TabulaPix-redaction:1:abime');
  await b.click('#takeGo');
  check('adjoint : code illisible → message, rien ne change', (await msgOf(b, '#takeMsg')) === "Ce texte n'est pas un code d'invitation TabulaPix." && (await B.store('redactionAdmin')).lastPublished === 0);
  await b.evaluate(() => { document.getElementById('takeMsg').textContent = ''; });
  await b.fill('#takeCode', invite0);
  await b.click('#takeGo');
  check('adjoint : ancien code (changé depuis) → « Ce code ne correspond pas à ce fichier », rien ne change',
    (await msgOf(b, '#takeMsg')) === "Ce code ne correspond pas à ce fichier. Rien n'a changé." && (await B.store('redactionAdmin')).lastPublished === 0);
  const otherCode = await b.evaluate(() => redactionInviteEncode({ newsroom: { id: 'autre-redaction', name: 'Autre' }, fp: 'ABCD-EFGH-JKMN-PQRS', readKey: redactionNewReadKey() }));
  await b.evaluate(() => { document.getElementById('takeMsg').textContent = ''; });
  await b.fill('#takeCode', otherCode);
  await b.click('#takeGo');
  check('adjoint : code d’une autre rédaction → « Ce code ne correspond pas à ce fichier »', (await msgOf(b, '#takeMsg')) === "Ce code ne correspond pas à ce fichier. Rien n'a changé.");
  await b.fill('#takeCode', invite1);
  await b.click('#takeGo');
  const tookB = await waitStorage(B.sw, 'redactionAdmin', (v) => v.lastPublished === 5, { timeout: 30000 });
  check('ajouter un admin : B reprend (même rédaction, chaîne du fichier, clé de lecture du code)', tookB.newsroom.id === adminA.newsroom.id && tookB.keys.length === 2
    && (await keyIdOf(b)) === p5.carnet.keyId && (await secretsOf(b)).readKey === dec1.readKey && (await bookOf(B, b)).length === 2);
  await go(b, 'partage');
  await b.waitForSelector('#edNormal:not([hidden])');
  check('deux admins dans la chaîne : « Reprendre la dernière version… » proposé (un autre admin peut avoir partagé)', await visible(b, '#takeLine') && (await b.textContent('#takeBtn')) === 'Reprendre la dernière version…');
  check('« Je rejoins… » : le bouton de l’attente s’appelle « Choisir le fichier de la rédaction… »', (await b.textContent('#joinTake')) === 'Choisir le fichier de la rédaction…');
  check('« Je rejoins… » : après la reprise, la rédaction est rejointe (nom, Publier…, rien de nouveau à partager)', !('joining' in tookB) && tookB.newsroom.name === 'Service photo — Exemple'
    && (await b.textContent('#nrTitle')) === 'Service photo — Exemple' && await visible(b, '#publishBtn') && !(await visible(b, '#edJoin'))
    && (await b.textContent('#pubState')).endsWith('rien de nouveau à partager'), await b.textContent('#pubState'));
  await openKeys(b);
  const decB = await decode(b, await inviteOf(b));
  check('adjoint : son code d’invitation porte l’empreinte de A (clé la plus haute de la chaîne) et la même clé de lecture : le même code que A',
    decB && decB.readKey === dec1.readKey && decB.fp === made.fp && (await inviteOf(b)) === invite1, JSON.stringify(decB));
  const v6 = await publish(B, b, v5.text);
  const p6 = payloadOf(v6.text);
  const verify = (text, trust) => r.evaluate(([text, trust]) => redactionVerify(JSON.parse(text), trust).then((x) => ({ ok: x.ok, reason: x.reason, keys: x.keys, revoked: x.revoked })), [text, trust]);
  const onlyA = { newsroomId: adminA.newsroom.id, keys: [adminA.myPub], lastVersion: 3 };
  const res6 = await verify(v6.text, onlyA);
  check('ajouter un admin : une version publiée par B est acceptée par un poste qui ne connaissait que A', p6.version === 6 && res6.ok && res6.keys.includes(adminB.myPub), JSON.stringify(res6));
  // Code de B, collé par un nouveau poste : relie un fichier signé par A (v5) comme un fichier signé par B (v6).
  const pinB = { newsroomId: adminA.newsroom.id, keys: [], revoked: [], lastVersion: 0, pinFp: decB.fp };
  const linkA = await verify(v5.text, pinB), linkB = await verify(v6.text, pinB);
  check('code de l’adjoint : relie les fichiers signés par A et par B', linkA.ok && linkB.ok, JSON.stringify([linkA.reason, linkB.reason]));

  // --- adjoint qui reprend un fichier sans carnet : le code d'invitation est demandé, la clé de lecture apprise ---
  const D = await profile();
  const d = await openAdmin(D);
  await createKey(d, null, 'Adjoint 2');
  const adminD = await D.store('redactionAdmin');
  // Fichier de la rédaction signé par A, D endossé par A, sans partie Carnet.
  const noBook = await r.evaluate(async ([admin, priv, dPub]) => {
    const eD = await redactionEndorse(dPub, 'Adjoint 2', base64ToBytes(priv), admin.myPub);
    return JSON.stringify(await redactionSign({ newsroom: admin.newsroom, version: 20, publishedAt: new Date().toISOString(), keys: [{ pub: admin.myPub, label: 'Camille Martin', addedAt: 1 }, eD], config: {} }, base64ToBytes(priv), admin.myPub));
  }, [adminA, secA.priv, adminD.myPub]);
  // Premiers pas d'un poste qui ne connaît pas encore le code : « Inviter l'équipe » en attente, sans bouton.
  const stepWait = await d.evaluate(() => {
    renderSteps({ keys: [], lastPublished: 0, firstSteps: {} });
    const li = document.querySelector('#stepList li[data-step="invite"]');
    const out = { wait: li && li.querySelector('.adm-step-wait')?.textContent, button: Boolean(li && li.querySelector('button')) };
    document.getElementById('firstSteps').hidden = true;
    return out;
  });
  check('premiers pas sans code connu : « Inviter l’équipe » en attente, sans bouton vers un code caché', stepWait.wait === 'après le partage' && !stepWait.button, JSON.stringify(stepWait));
  // Sauvegarde notée avant : elle n'a pas la clé de lecture, elle sera à refaire.
  await D.sw.evaluate(() => chrome.storage.local.get('redactionAdmin').then((x) => chrome.storage.local.set({ redactionAdmin: { ...x.redactionAdmin, backupAt: Date.now() } })));
  // Fichier forgé : la vraie clé de A, plus D « endossé » par une clé C de l'attaquant, signé par C. Refusé à la
  // reprise (le code épingle A), rien d'écrit : sinon le code de D épinglerait C pour chaque nouveau poste.
  const forgedTake = await r.evaluate(async ([admin, dPub]) => {
    const C = await redactionGenerateKey();
    const eD = await redactionEndorse(dPub, 'Adjoint 2', C.priv, C.pub);
    return JSON.stringify(await redactionSign({ newsroom: admin.newsroom, version: 30, publishedAt: new Date().toISOString(),
      keys: [{ pub: admin.myPub, label: 'Camille Martin', addedAt: 1 }, eD, { pub: C.pub, label: 'C', addedAt: 1 }], config: {} }, C.priv, C.pub));
  }, [adminA, adminD.myPub]);
  const beforeForged = JSON.stringify(await D.store('redactionAdmin'));
  await d.evaluate((t) => { __pickText = t; }, forgedTake);
  await d.click('#joinTake');
  await d.waitForSelector('#takeBox:not([hidden])');
  await d.fill('#takeCode', invite1);
  await d.click('#takeGo');
  check('reprise d’un fichier forgé (D « endossé » par une clé inconnue) : refusée avec le code, rien d’écrit', (await msgOf(d, '#takeMsg')) === "Ce code ne correspond pas à ce fichier. Rien n'a changé."
    && JSON.stringify(await D.store('redactionAdmin')) === beforeForged && (await secretsOf(d)).readKey === undefined, await d.textContent('#takeMsg'));
  await d.click('#takeCancel');
  await d.evaluate(() => { document.getElementById('takeMsg').textContent = ''; });
  await go(d, 'partage');
  await d.evaluate((t) => { __pickText = t; }, noBook);
  await d.click('#joinTake');
  await d.waitForSelector('#takeBox:not([hidden])');
  check('adjoint, fichier sans carnet : le code d’invitation est demandé quand même', await visible(d, '#takeCode'));
  await d.click('#takeGo');
  check('adjoint, fichier sans carnet : sans code → message, rien ne change', (await msgOf(d, '#takeMsg')) !== '' && (await D.store('redactionAdmin')).lastPublished === 0);
  // Code de la bonne rédaction mais d'aucun admin du fichier : refusé.
  const strayCode = await d.evaluate((nr) => redactionInviteEncode({ newsroom: nr, fp: 'ABCD-EFGH-JKMN-PQRS', readKey: redactionNewReadKey() }), adminA.newsroom);
  await d.evaluate(() => { document.getElementById('takeMsg').textContent = ''; });
  await d.fill('#takeCode', strayCode);
  await d.click('#takeGo');
  check('adjoint, fichier sans carnet : code d’aucun admin du fichier → « Ce code ne correspond pas à ce fichier »', (await msgOf(d, '#takeMsg')) === "Ce code ne correspond pas à ce fichier. Rien n'a changé."
    && (await D.store('redactionAdmin')).lastPublished === 0 && (await secretsOf(d)).readKey === undefined);
  await d.fill('#takeCode', invite1);
  await d.click('#takeGo');
  const tookD = await waitStorage(D.sw, 'redactionAdmin', (v) => v.lastPublished === 20, { timeout: 30000 });
  await openKeys(d);
  await d.waitForSelector('#inviteHave:not([hidden])');
  const decD = await decode(d, await inviteOf(d));
  check('adjoint D : son code porte l’empreinte de A', decD && decD.fp === made.fp, JSON.stringify(decD));
  check('adjoint, fichier sans carnet : après la reprise, même clé de lecture que le premier admin (même code d’équipe)', (await secretsOf(d)).readKey === dec1.readKey
    && decD && decD.readKey === dec1.readKey && decD.newsroom.id === adminA.newsroom.id && !(await visible(d, '#inviteWait')), JSON.stringify(decD));
  check('adjoint : la sauvegarde de la clé est à refaire (clé de lecture apprise)', !('backupAt' in tookD) && await d.evaluate(() => !document.getElementById('keyUnsaved').hidden));
  await D.ctx.close();

  // --- reprise : les fiches du carnet pas encore publiées sur ce poste ne sont pas perdues ---
  // R modifie Bruno (rev 2 → 3) et ajoute une fiche, puis veut publier : refusé (v6 de B plus récente) ; la reprise de
  // la v6 garde les deux (et la publication suivante les porte).
  await go(r, 'carnet');
  await r.fill(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Sport, Bretagne, Normandie');
  await r.press(`#bookTable tr[data-rid="${brunoRid}"] [data-f="notes"]`, 'Tab');
  const cloeCode = await r.evaluate(() => encodeCode(CARNET_CODE_PREFIX, 1, { people: [{ firstName: 'Cloé', lastName: 'Tanguy', email: 'cloe.t@example.org' }] }));
  await r.evaluate(() => { document.getElementById('collectMsg').textContent = ''; });
  await r.fill('#codeIn', cloeCode);
  await r.click('#codeGo');
  await msgOf(r, '#collectMsg');
  for (let i = 0; i < 80; i++) { const bk = await bookOf(R, r); if (bk.some((x) => x.lastName === 'Tanguy') && bk.find((x) => x.id === brunoRid).rev === 3) break; await r.waitForTimeout(100); }
  await r.evaluate((t) => { __inPlace = t; document.getElementById('pubMsg').textContent = ''; }, v6.text);
  await go(r, 'partage');
  await r.click('#publishBtn');
  const took6 = await msgOf(r, '#pubMsg');
  check('carnet modifié ici, une version plus récente existe : elle est reprise d’abord (fiches d’ici gardées), puis le résumé', /^✓ Version 6 de Adjoint reprise/.test(took6) && /gardées\s:\s2\./.test(took6) && await visible(r, '#pubConfirm'), took6);
  await r.evaluate(() => closePublish());

  // --- reprise : un retrait pas encore publié sur ce poste n'est pas perdu ---
  // R (clé de A) retire B sans publier, puis reprend la version 6 publiée par B : le retrait reste et part ensuite.
  const askB = await revoke(r, adminB.myPub);
  check('retirer un admin : confirmation qui nomme la personne, sans empreinte, et rappelle de changer le code d’invitation', askB === "Retirer Adjoint ? Au prochain partage, cette personne ne sera plus admin. Annulable d'ici là. Changez aussi le code d'invitation.", askB);
  await waitStorage(R.sw, 'redactionAdmin', (v) => v.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0);
  await r.waitForSelector(`#adminList li[data-pub="${adminB.myPub}"] .adm-unrevoke`);
  check('retrait pas encore publié : « Annuler le retrait »', (await r.textContent(`#adminList li[data-pub="${adminB.myPub}"]`)).includes('retrait au prochain partage'));
  await r.click(`#adminList li[data-pub="${adminB.myPub}"] .adm-unrevoke`);
  const back = await waitStorage(R.sw, 'redactionAdmin', (v) => !v.keys.find((k) => k.pub === adminB.myPub).revokedAt);
  check('annuler le retrait : la clé redevient active', !('revoking' in back.keys.find((k) => k.pub === adminB.myPub)) && Boolean(await r.$(`#adminList li[data-pub="${adminB.myPub}"] .adm-revoke`)));
  await revoke(r, adminB.myPub);
  await waitStorage(R.sw, 'redactionAdmin', (v) => v.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0);
  await r.evaluate((t) => { __pickText = t; document.getElementById('takeMsg').textContent = ''; }, v6.text);
  await r.click('#rubs a[data-rub="partage"]');
  await r.click('#takeBtn');
  await r.waitForSelector('#takeBox:not([hidden])');
  check('reprise d’une version de B : pas de code demandé (même clé de lecture)', !(await visible(r, '#takeCode')));
  await r.click('#takeGo');
  const tookR = await waitStorage(R.sw, 'redactionAdmin', (v) => v.lastPublished === 6, { timeout: 30000 });
  check('reprise : le retrait en attente survit (clé de B toujours retirée chez R)', tookR.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0 && tookR.keys.length === 2, JSON.stringify(tookR.keys));
  const takeMsgR = await msgOf(r, '#takeMsg');
  const bookR7 = await bookOf(R, r);
  check('reprise : les fiches pas encore publiées sont gardées, et dites', /Fiches du carnet pas encore partagées, gardées : 2\./.test(takeMsgR)
    && bookR7.find((x) => x.id === brunoRid).notes === 'Sport, Bretagne, Normandie' && bookR7.find((x) => x.id === brunoRid).rev === 3 && bookR7.some((x) => x.lastName === 'Tanguy'), takeMsgR + ' ' + JSON.stringify(bookR7.map((x) => [x.lastName, x.rev, x.notes])));
  await r.waitForFunction(() => /changements? à partager/.test(document.getElementById('pubState').textContent));
  const v7r = await publish(R, r, v6.text);
  const p7r = payloadOf(v7r.text);
  check('retrait d’un admin : compté et listé au résumé de la publication (« 1 admin retiré : Adjoint »)', v7r.summary.includes('1 admin retiré : Adjoint'), v7r.summary);
  check('reprise : le retrait est dans la publication suivante (sans le marqueur local)', p7r.version === 7 && p7r.keys.find((k) => k.pub === adminB.myPub).revokedAt > 0
    && !p7r.keys.some((k) => 'revoking' in k), JSON.stringify(p7r.keys));
  check('après la publication : le retrait publié ne s’annule plus', !(await r.$(`#adminList li[data-pub="${adminB.myPub}"] .adm-unrevoke`)));
  const opened7r = await openWith(r, p7r.carnet, invite1);
  check('reprise : la publication suivante porte les fiches gardées', opened7r.people.find((x) => x.id === brunoRid).notes === 'Sport, Bretagne, Normandie' && opened7r.people.some((x) => x.lastName === 'Tanguy'), JSON.stringify(opened7r.people.map((x) => [x.lastName, x.rev])));

  // --- retirer un admin : A retiré par B ---
  check('retirer un admin : pas de « Retirer » pour sa propre clé', !(await b.$(`#adminList li[data-pub="${adminB.myPub}"] .adm-revoke`)) && Boolean(await b.$(`#adminList li[data-pub="${adminA.myPub}"] .adm-revoke`)));
  await revoke(b, adminA.myPub);
  check('retirer un admin : retiré à la prochaine publication', (await msgOf(b, '#adminMsg')).startsWith('✓') && (await B.store('redactionAdmin')).keys.find((k) => k.pub === adminA.myPub).revokedAt > 0);
  await openKeys(b);
  const pendingAnchor = await decode(b, await inviteOf(b));
  check('code d’invitation : retrait de A en attente, le code épingle toujours A', pendingAnchor.fp === made.fp, JSON.stringify(pendingAnchor));
  const v7 = await publish(B, b, v6.text);
  await openKeys(b);
  await b.waitForFunction((fp) => { const c = document.getElementById('inviteCode').textContent.trim(); try { return redactionInviteDecode(c).invite.fp !== fp; } catch (_) { return false; } }, made.fp, { timeout: 30000 });
  const publishedAnchor = await decode(b, await inviteOf(b));
  check('code d’invitation : retrait de A publié, le code épingle B', publishedAnchor.fp === fpB, JSON.stringify(publishedAnchor));
  const p7 = payloadOf(v7.text);
  const res7 = await verify(v7.text, { ...onlyA, lastVersion: 6 });
  check('retirer un admin : version 7 signée par B, A listé avec revokedAt', p7.keys.find((k) => k.pub === adminA.myPub).revokedAt > 0 && res7.ok && res7.revoked.includes(adminA.myPub), JSON.stringify(res7));
  // Une version ensuite signée par A (sa clé privée, hors de la page) est refusée.
  const v8 = await r.evaluate(async ([p7, admin, priv]) => JSON.stringify(await redactionSign({ ...p7, version: 8 }, base64ToBytes(priv), admin.myPub)), [p7, adminA, secA.priv]);
  const res8 = await verify(v8, { newsroomId: adminA.newsroom.id, keys: res7.keys, revoked: res7.revoked, lastVersion: 7 });
  check('retirer un admin : une version ensuite signée par A est refusée (unknown-key)', res8.ok === false && res8.reason === 'unknown-key', JSON.stringify(res8));

  // --- tableau : plusieurs lieux (montrés, ajoutés, retirés, rendus principaux) et ajout rapide par une ligne ---
  // Sur le poste de B (carnet ouvert par sa dernière publication).
  await go(b, 'carnet');
  await b.waitForSelector('#bookOpenView:not([hidden])');
  const bookB = async () => bookOf(B, b);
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
  check('lieux : un texte libre n’est pas enregistré en quittant le champ, il reste', (await bookB()).find((x) => x.id === brunoRid).rev === revB0
    && (await b.inputValue(`${brunoRow} .adm-pl-add`)) === 'Zzyx-sur-Mer');
  await b.press(`${brunoRow} .adm-pl-add`, 'Enter');
  check('lieux : Entrée sur un texte qui n’est pas une proposition → choisir dans la liste, rien d’ajouté', (await msgOf(b, '#bookMsg')) === 'Choisissez un lieu dans la liste proposée.'
    && (await bookB()).find((x) => x.id === brunoRid).rev === revB0);
  await b.fill(`${brunoRow} .adm-pl-add`, '');
  const optMars = await addPlace('Marseille', 'Marseille (FR)');
  let bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).rev === revB0 + 1);
  let br = bk.find((x) => x.id === brunoRid);
  check('lieux : ajouter un lieu par la recherche (avec son point) fait monter rev', optMars === 'Marseille (FR)' && br.places.length === 1 && br.places[0].city === 'Marseille'
    && typeof br.places[0].lat === 'number' && br.rev === revB0 + 1, JSON.stringify(br));
  check('lieux : Entrée avec un lieu garde le focus dans le champ d’ajout (vidé)', await b.evaluate((s) => document.activeElement === document.querySelector(s) && document.activeElement.value === '', `${brunoRow} .adm-pl-add`));
  await addPlace('Nice', 'Nice (FR)');
  const optIt = await addPlace('Italie', 'Italie (tout le pays)');
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).places.length === 3);
  br = bk.find((x) => x.id === brunoRid);
  check('lieux : pays entier proposé comme dans le carnet', optIt === 'Italie (tout le pays)' && br.places[2].whole === true && br.places[2].country === 'IT' && br.rev === revB0 + 3, JSON.stringify(br.places));
  const cellText = async () => (await b.textContent(`${brunoRow} .adm-pl-list`)).replace(/\s+/g, ' ').trim(); // \s compte aussi l'insécable
  check('lieux : le principal, puis « aussi : … »', (await cellText()) === 'Marseille (FR)×aussi : Nice×, Italie (tout le pays)×', await cellText());
  // Rendre principal : Nice ; retirer : Italie.
  await b.click(`${brunoRow} .adm-pl-up[aria-label="Rendre principal : Nice (FR)"]`);
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).rev === revB0 + 4);
  br = bk.find((x) => x.id === brunoRid);
  check('lieux : rendre principal un autre lieu fait monter rev (lieu à plat suivi)', br.places.map((x) => x.city || x.country).join() === 'Nice,Marseille,IT' && br.city === 'Nice' && br.rev === revB0 + 4, JSON.stringify(br));
  await b.click(`${brunoRow} .adm-pl-x[aria-label="Retirer le lieu Italie (tout le pays)"]`);
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).rev === revB0 + 5);
  br = bk.find((x) => x.id === brunoRid);
  check('lieux : retirer un lieu fait monter rev', br.places.length === 2 && br.rev === revB0 + 5 && (await cellText()) === 'Nice (FR)×aussi : Marseille×', await cellText());
  for (const c of ['Lyon', 'Rennes', 'Brest']) await addPlace(c, c + ' (FR)');
  bk = await waitB((l) => l && l.find((x) => x.id === brunoRid).places.length === 5);
  check('lieux : 5 au plus, le champ d’ajout disparaît', bk.find((x) => x.id === brunoRid).places.length === 5 && !(await visible(b, `${brunoRow} .adm-pl-add`)));
  check('lieux : filtre sur un lieu secondaire', await (async () => { await b.fill('#bookFilter', 'brest'); const r = await b.$$eval('#bookTable tbody tr[data-rid]', (rs) => rs.filter((x) => !x.hidden).map((x) => x.dataset.rid)); await b.fill('#bookFilter', ''); return r.length === 1 && r[0] === brunoRid; })());

  // Ajout rapide : la dernière ligne, toujours là.
  const nB = (await bookB()).length;
  check('ajout rapide : ligne vide en dernier, « + Ajouter un photographe »', await b.$eval('#bookTable tbody tr:last-child', (tr) => tr.classList.contains('adm-new') && tr.querySelector('input').placeholder === '+ Ajouter une fiche'));
  await b.focus('#bookTable tr.adm-new .adm-new-name');
  await b.press('#bookTable tr.adm-new .adm-new-name', 'Tab');
  await b.fill('#bookTable tr.adm-new .adm-new-name', '   ');
  await b.click('#bookFilter');
  await b.waitForTimeout(300);
  check('ajout rapide : ligne vide pas enregistrée', (await bookB()).length === nB && (await b.$$('#bookTable tbody tr[data-rid]')).length === nB);
  await b.focus('#bookTable tr.adm-new .adm-new-name');
  await b.keyboard.type('Ferrand');
  await b.keyboard.press('Tab');
  bk = await waitB((l) => l && l.length === nB + 1);
  const lou = bk.find((x) => x.lastName === 'Ferrand');
  check('ajout rapide : fiche créée (rid neuf, rev 1, provenance « saisie »)', lou && typeof lou.id === 'string' && lou.id.length >= 8 && lou.rev === 1 && lou.from === 'typed'
    && !bk.some((x) => x !== lou && x.id === lou.id), JSON.stringify(lou));
  const louRow = `#bookTable tr[data-rid="${lou.id}"]`;
  check('ajout rapide : le focus passe au prénom de la nouvelle ligne, la ligne d’ajout reste vide en dernier', await b.evaluate((s) => document.activeElement === document.querySelector(`${s} [data-f="firstName"]`)
    && document.querySelector('#bookTable tbody tr:last-child').classList.contains('adm-new') && document.querySelector('.adm-new-name').value === ''
    && document.querySelector(`${s} .adm-from`).textContent === 'Saisie', louRow));
  await b.keyboard.type('Lou');
  await b.keyboard.press('Enter');
  check('ajout rapide : Entrée passe au champ suivant (lieux)', await b.evaluate((s) => document.activeElement === document.querySelector(`${s} .adm-pl-add`), louRow));
  await b.keyboard.type('Bordeaux');
  const optBx = await b.$$eval('#placeList option', (os) => (os.find((o) => o.value === 'Bordeaux (FR)') || {}).value || null);
  await b.fill(`${louRow} .adm-pl-add`, optBx);
  await b.keyboard.press('Enter');
  await b.keyboard.press('Enter');
  check('ajout rapide : Entrée dans le champ de lieu vide passe au téléphone', await b.evaluate((s) => document.activeElement === document.querySelector(`${s} [data-f="phone"]`), louRow));
  await b.keyboard.type('06 39 98 00 13');
  await b.keyboard.press('Enter');
  await b.keyboard.type('lou.f@example.org');
  await b.keyboard.press('Tab');
  bk = await waitB((l) => l && (l.find((x) => x.lastName === 'Ferrand') || {}).email === 'lou.f@example.org');
  const lou2 = bk.find((x) => x.id === lou.id);
  check('ajout rapide : la ligne se complète au clavier, téléphone normalisé, rev qui monte', lou2.firstName === 'Lou' && lou2.phone === '+33 6 39 98 00 13'
    && lou2.places.length === 1 && lou2.places[0].city === 'Bordeaux' && typeof lou2.places[0].lat === 'number' && lou2.rev === 5, JSON.stringify(lou2));
  check('ajout rapide : carnet toujours chiffré au repos', !JSON.stringify(await B.sw.evaluate(() => chrome.storage.local.get(null))).includes('Ferrand'));
  // Ligne d'édition et résumé : les fiches changées depuis la version 7.
  await b.waitForFunction(() => document.getElementById('pubState').textContent.endsWith('2 changements à partager'));
  check('ligne d’édition : 2 changements à partager (1 fiche ajoutée, 1 modifiée)', /^Version 7 · partagée le \d{1,2} [a-zéû]+\.? · 2 changements à partager$/.test(await b.textContent('#pubState')), await b.textContent('#pubState'));
  // Publication : la nouvelle fiche et tous les lieux.
  const v8b = await publish(B, b, v7.text);
  check('résumé : « + 1 fiche · 1 modifiée »', v8b.summary.includes('Carnet de la rédaction + 1 fiche · 1 modifiée'), v8b.summary);
  const p8b = payloadOf(v8b.text);
  const opened8 = p8b.carnet ? await openWith(b, p8b.carnet, invite1) : null;
  const pubLou = opened8 && opened8.people.find((x) => x.id === lou.id), pubBruno = opened8 && opened8.people.find((x) => x.id === brunoRid);
  check('publier : la fiche ajoutée et tous les lieux sont dans le fichier', pubLou && pubLou.rev === 5 && !('from' in pubLou) && pubLou.places[0].city === 'Bordeaux'
    && pubBruno && pubBruno.places.map((x) => x.city).join() === 'Nice,Marseille,Lyon,Rennes,Brest' && pubBruno.rev === revB0 + 8, JSON.stringify(opened8 && opened8.people));

  // --- Tableau à 760 px : rien de coupé sans le dire ---
  await go(b, 'carnet');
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
  check('tableau à 760 px : la zone défile (focusable, nommée), rien de coupé en silence', narrow.scrolls && narrow.overflow === 'auto' && narrow.tab === 0
    && narrow.label === 'Tableau des fiches (défile horizontalement)', JSON.stringify(narrow));
  check('tableau : × et lieu secondaire d’au moins 24 px, séparés', narrow.x[0] >= 24 && narrow.x[1] >= 24 && narrow.up[1] >= 24, JSON.stringify(narrow));
  check('tableau : cellules bordées au repos, bord du filtre ≥ 3:1, cases en haut des lignes, Notes limitées', narrow.cellBorder && narrow.ratio >= 3 && narrow.selTop && narrow.notesMax !== 'none', JSON.stringify(narrow));

  // --- Repartir du fichier publié : seul admin, clé perdue sans sauvegarde, avec le code d'invitation ---
  // Chez A : la clé quitte le carnet (carnet effacé ou remplacé) ; la rédaction est reprise du dernier fichier publié.
  await b.setViewportSize({ width: 1280, height: 900 });
  await a.evaluate(() => Carnet.adminSet(null));
  await a.reload();
  await a.waitForFunction(() => document.body.dataset.ready === '1');
  await a.waitForSelector('#guide:not([hidden])');
  check('repartir : clé absente du carnet, la page propose de repartir du fichier publié (chemins ouverts d’office)', await visible(a, '#orphanNote') && await visible(a, '#restartBtn'));
  await a.evaluate((t) => { __pickText = t; }, v8b.text);
  await a.click('#restartBtn');
  await a.waitForSelector('#restartBox:not([hidden])');
  check('repartir : le fichier lu est nommé (rédaction, version), le code d’invitation demandé', (await a.textContent('#restartInfo')) === '« Service photo — Exemple », version 8'
    && await visible(a, '#restartCode') && await a.evaluate(() => document.getElementById('restartBox').classList.contains('pix-box')));
  await a.fill('#restartCode', invite0);
  await a.click('#restartGo');
  check('repartir : ancien code → « Ce code ne correspond pas à ce fichier », rien d’écrit', (await msgOf(a, '#restartMsg')) === "Ce code ne correspond pas à ce fichier. Rien n'a changé."
    && (await A.store('redactionAdmin')).myPub === adminA.myPub && (await secretsOf(a)) === null);
  // Fichier de la même rédaction signé par une clé sans lien avec celle du code : refusé, rien n'est repris.
  const forged = await a.evaluate(async (p) => { const k = await redactionGenerateKey(); return JSON.stringify(await redactionSign({ ...p, version: 50, keys: [{ pub: k.pub, label: 'Autre', addedAt: 1 }] }, k.priv, k.pub)); }, p8b);
  await a.click('#restartCancel');
  await a.evaluate((t) => { __pickText = t; }, forged);
  await a.click('#restartBtn');
  await a.waitForSelector('#restartBox:not([hidden])');
  await a.fill('#restartCode', invite1);
  await a.click('#restartGo');
  check('repartir : fichier signé par une clé sans lien avec le code → refusé, rien d’écrit', (await msgOf(a, '#restartMsg')) === "Ce code ne correspond pas à ce fichier. Rien n'a changé."
    && (await A.store('redactionAdmin')).myPub === adminA.myPub && (await secretsOf(a)) === null);
  await a.click('#restartCancel');
  await a.evaluate((t) => { __pickText = t; }, v8b.text);
  await a.click('#restartBtn');
  await a.waitForSelector('#restartBox:not([hidden])');
  await a.evaluate(() => { document.getElementById('restartMsg').textContent = ''; });
  await a.fill('#restartCode', invite1);
  await a.fill('#restartLabel', 'Camille Martin');
  await a.click('#restartGo');
  // D'abord ce qui change sur cet ordinateur (rien d'écrit), puis un second clic repart.
  await a.waitForSelector('#restartPlan:not([hidden])');
  check('repartir : la liste de ce qui change ici, rien d’écrit encore', (await A.store('redactionAdmin')).myPub === adminA.myPub && (await a.textContent('#restartPlan')).includes('Sur cet ordinateur'));
  await a.click('#restartGo');
  const again = await waitStorage(A.sw, 'redactionAdmin', (v) => v.myPub !== adminA.myPub, { timeout: 30000 });
  await a.waitForSelector('#adminView:not([hidden])');
  const secAgain = await secretsOf(a);
  const bookAgain = await bookOf(A, a);
  check('repartir : nouvelle clé, même rédaction, version du fichier, chaîne réduite à la nouvelle clé', again.newsroom.id === adminA.newsroom.id && again.newsroom.name === 'Service photo — Exemple'
    && again.lastPublished === 8 && again.keys.length === 1 && again.keys[0].pub === again.myPub && again.keys[0].label === 'Camille Martin' && secAgain.pub === again.myPub, JSON.stringify(again));
  check('repartir : fiches publiées reprises (rid, rev, revAt), nouvelle clé de lecture', strip(bookAgain) === strip(opened8.people) && secAgain.readKey !== dec1.readKey
    && (await keyIdOf(a)) !== p8b.carnet.keyId, strip(bookAgain));
  check('repartir : message (publier, puis envoyer le nouveau code)', (await msgOf(a, '#pubMsg')).includes('coller le nouveau code'), await a.textContent('#pubMsg'));
  await openKeys(a);
  const invite2 = await inviteOf(a);
  const dec2 = await decode(a, invite2);
  check('repartir : nouveau code d’invitation (empreinte de la nouvelle clé)', invite2 !== invite1 && dec2.fp === (await a.textContent('#keyFp')) && dec2.fp !== made.fp, invite2);
  const v9 = await publish(A, a, v8b.text);
  const p9 = payloadOf(v9.text);
  const opened9 = await openWith(a, p9.carnet, invite2);
  const res9 = await a.evaluate(([text, fp, nr]) => redactionVerify(JSON.parse(text), { newsroomId: nr, keys: [], revoked: [], lastVersion: 0, pinFp: fp }).then((x) => ({ ok: x.ok, reason: x.reason })), [v9.text, dec2.fp, adminA.newsroom.id]);
  check('repartir : publication suivante en version 9, signée par la nouvelle clé, carnet lisible avec le nouveau code, relié par ce code', p9.version === 9 && p9.keys.length === 1
    && p9.keys[0].pub === again.myPub && opened9.people.length === opened8.people.length && res9.ok, JSON.stringify(res9));

  // --- Reprise : une version publiée d'ici entre-temps (autre onglet) n'est jamais remplacée par une plus ancienne ---
  await go(a, 'partage');
  await a.evaluate((t) => { __pickText = t; document.getElementById('takeMsg').textContent = ''; }, v9.text);
  // Admin seul : le lien « Reprendre la dernière version… » est masqué ; la reprise elle-même reste protégée.
  await a.evaluate(() => pickTake());
  await a.waitForSelector('#takeBox:not([hidden])');
  await A.sw.evaluate(() => chrome.storage.local.get('redactionAdmin').then((d) => chrome.storage.local.set({ redactionAdmin: { ...d.redactionAdmin, lastPublished: 10 } })));
  await a.click('#takeGo');
  check('reprise d’une version 9 alors que la 10 a été publiée d’ici entre-temps : arrêtée, dite, lastPublished ne recule pas',
    (await msgOf(a, '#takeMsg')) === 'Ce fichier est plus ancien que la version 10, déjà partagée depuis cet ordinateur.' && (await A.store('redactionAdmin')).lastPublished === 10
    && !(await visible(a, '#takeBox')), await a.textContent('#takeMsg'));
  await A.sw.evaluate(() => chrome.storage.local.get('redactionAdmin').then((d) => chrome.storage.local.set({ redactionAdmin: { ...d.redactionAdmin, lastPublished: 9 } })));

  // --- Publication réussie, tenue de compte en panne (écriture des secrets) : « Version N publiée, mais… », jamais
  // « Rien n'a été publié » ; la version publiée est notée. ---
  await a.evaluate(() => { globalThis.__adminSet = Carnet.adminSet; Carnet.adminSet = async () => { throw new Error('panne simulée des secrets'); }; });
  const v10 = await publish(A, a, v9.text);
  const st10 = await A.store('redactionAdmin');
  check('publié puis panne de la tenue de compte : « Version 10 partagée, mais… », lastPublished = 10, le fichier écrit',
    v10.msg === "Version 10 partagée, mais cet ordinateur n'a pas pu tout enregistrer : rechargez la page avant de continuer." && st10.lastPublished === 10
    && await a.evaluate(() => { const w = __calls.filter((c) => c[0] === 'write'); return w.length === 1 && JSON.parse(JSON.parse(w[0][1]).payload).version === 10; })
    && logged.some((l) => l.includes('panne simulée des secrets')), v10.msg);
  await a.evaluate(() => { Carnet.adminSet = globalThis.__adminSet; });

  console.log('erreurs', JSON.stringify(errs));
  if (logged.length) console.log('console', JSON.stringify(logged));
  await Promise.all([A.ctx.close(), R.ctx.close(), B.ctx.close()]);
})().catch((e) => { console.log(e); process.exit(1); });
