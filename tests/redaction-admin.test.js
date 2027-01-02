// Page admin de la rédaction (redaction.html) : ouverte par le carnet personnel (désactivé, pas créé, verrouillé,
// déverrouillé ici ou dans un autre onglet, « Verrouiller »), création de la clé sans phrase (secrets dans le carnet),
// code d'invitation, sauvegarde v2 (phrase propre au fichier) et restauration, Publier… (résumé des changements,
// première écriture par pickSave, puis write), carnet verrouillé en cours de route, refus d'écraser une version plus
// récente, échecs d'écriture, parcours sans API (téléchargement), et de bout en bout : le fichier publié est relié et
// appliqué par un poste d'iconographe. Le fichier passe par la doublure de redaction-file.js (addInitScript).
const { launch, check, waitStorage } = require('./helpers');
const fs = require('fs');
const [EXT] = process.argv.slice(2);

// Doublure : appels notés dans __calls (avec le texte écrit) ; readWritten rend __inPlace (null : aucun descripteur).
const DOUBLE = () => {
  const calls = [];
  globalThis.__calls = calls;
  globalThis.__inPlace = null;
  globalThis.__saveAsOk = true;
  globalThis.__writeRes = { ok: true };
  globalThis.__pickSaveRes = 'picked';
  globalThis.__askRes = { ok: true };
  globalThis.__redactionFileDouble = {
    supported() { return true; },
    async pick() { calls.push(['pick']); return { name: 'redaction.tabulapix' }; },
    async state() { return 'granted'; },
    async read(o) { calls.push(['read', o]); return { ok: true, text: globalThis.__fileText, name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { calls.push(['pickText']); return globalThis.__pickText; },
    async saveAs(text, name) { calls.push(['saveAs', text, name]); return globalThis.__saveAsOk; },
    // Comme Chromium : un emplacement choisi par le sélecteur d'enregistrement est vidé dès la confirmation.
    async pickSave(name) { calls.push(['pickSave', name]); if (globalThis.__pickSaveRes === 'picked') globalThis.__inPlace = ''; return globalThis.__pickSaveRes; },
    // Sélecteur d'ouverture : le fichier choisi (__openedContent, null : annulé) devient le fichier publié, intact.
    async pickWrite() { calls.push(['pickWrite']); if (globalThis.__openedContent == null) return null; globalThis.__inPlace = globalThis.__openedContent; return { name: 'tabulapix-redaction.tabulapix' }; },
    async askWrite() { calls.push(['askWrite']); return globalThis.__askRes; },
    async write(text, o) { calls.push(['write', text, o]); return globalThis.__writeRes; },
    async readWritten(o) { calls.push(['readWritten', o]); return typeof globalThis.__inPlace === 'string' ? { ok: true, text: globalThis.__inPlace, name: 'r', modified: 1 } : { ok: false, reason: 'none' }; },
    async forget(w) { calls.push(['forget', w]); if (w === 'write') globalThis.__inPlace = null; },
  };
};

const PERSO = 'phrase du carnet personnel assez longue', BK = 'phrase de la sauvegarde de la clé';
const AGS = [
  { id: 'custom-aaaa', name: 'Photothèque A', url: 'https://photos-a.example.org/s?q={q}' },
  { id: 'custom-bbbb', name: 'Photothèque B', url: 'https://photos-b.example.org/s?q={q}' },
];

(async () => {
  const { ctx, sw, id } = await launch(EXT, { acceptDownloads: true });
  await sw.evaluate((ags) => chrome.storage.local.clear().then(() => chrome.storage.local.set({
    lang: 'fr', tabGroupsOffer: 'done', customAgencies: ags, lastQuery: 'requête-très-secrète', carnetLockMinutes: 240,
  })), AGS);
  const errs = [], logged = [];
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); }); };
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const patchAdmin = (o) => sw.evaluate((o) => chrome.storage.local.get('redactionAdmin').then((d) => chrome.storage.local.set({ redactionAdmin: { ...d.redactionAdmin, ...o } })), o);
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  // Message final d'un écran (« Un instant… » pendant un calcul ne compte pas).
  const msgOf = (p, sel) => p.waitForFunction((s) => !['', 'Un instant…'].includes(document.querySelector(s).textContent), sel, { timeout: 30000 }).then(() => p.textContent(sel));
  const openAdmin = async ({ double = true, unlock = true } = {}) => {
    const p = await ctx.newPage();
    watch(p);
    if (double) await p.addInitScript(DOUBLE);
    await p.goto(`chrome-extension://${id}/redaction.html`);
    await p.waitForFunction(() => document.body.dataset.ready === '1');
    // Dernier onglet du carnet ou de la page Rédaction fermé : le carnet s'est verrouillé, sa phrase rouvre la page.
    if (unlock && !(await p.isHidden('#lockView'))) await unlockAdmin(p);
    return p;
  };
  // Page ouverte (carnet déverrouillé) : « Verrouiller » visible dans le bandeau.
  const unlocked = (p) => p.evaluate(() => !document.body.classList.contains('locked') && getComputedStyle(document.getElementById('lockNow')).visibility === 'visible');
  const writes = (p) => p.evaluate(() => __calls.filter((c) => c[0] === 'write' || c[0] === 'saveAs'));
  const order = (p) => p.evaluate(() => __calls.map((c) => c[0]));
  // Page du carnet personnel (même profil) : sert à le créer, et à le verrouiller « dans un autre onglet ».
  const carnetPage = async () => {
    const c = await ctx.newPage();
    watch(c);
    await c.goto(`chrome-extension://${id}/carnet.html`);
    await c.waitForFunction(() => typeof Carnet !== 'undefined');
    return c;
  };
  const unlockAdmin = async (p) => {
    await p.waitForSelector('#lockView:not([hidden])');
    await p.fill('#unlockPass', PERSO);
    await p.click('#unlockGo');
    await p.waitForSelector('#lockView', { state: 'hidden', timeout: 30000 });
  };
  const secrets = (p) => p.evaluate(() => Carnet.adminGet());
  // Rubriques de la page (Publication, Carnet de la rédaction, Configuration, Clé et équipe) : une seule affichée.
  const go = async (p, rub) => { await p.click(`#rubs a[data-rub="${rub}"]`); await p.waitForFunction((r) => !document.querySelector(`#adminView > [data-rub="${r}"]`).hidden, rub); };

  // --- Bouton dans les Options : seulement case cochée ; ouvre la page dans un onglet ---
  let pop = await ctx.newPage();
  watch(pop);
  await pop.addInitScript(DOUBLE);
  await pop.goto(`chrome-extension://${id}/popup.html`); await pop.waitForSelector('#list li');
  await pop.click('#settings'); await pop.waitForSelector('#settingsView:not([hidden])');
  check('options, case décochée : pas de bouton admin', !(await visible(pop, '#redactionAdminOpen')));
  await pop.check('#redactionOn');
  await waitStorage(sw, 'redactionEnabled', (v) => v === true);
  await pop.waitForSelector('#redactionAdminOpen');
  check('options, case cochée : « Je publie la configuration de ma rédaction… »', await visible(pop, '#redactionAdminOpen')
    && (await pop.textContent('#redactionAdminOpen')).trim() === 'Je partage la configuration de ma rédaction…', await pop.textContent('#redactionAdminOpen'));
  const [tab] = await Promise.all([ctx.waitForEvent('page'), pop.click('#redactionAdminOpen')]);
  await tab.waitForLoadState();
  check('le bouton ouvre redaction.html dans un onglet', tab.url() === `chrome-extension://${id}/redaction.html`, tab.url());
  await tab.close();
  await pop.close();

  // --- Case décochée : la page ne propose rien ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: false }));
  let p = await openAdmin();
  check('case décochée : page désactivée, ni guide ni publication', await visible(p, '#offView') && !(await visible(p, '#guide')) && !(await visible(p, '#adminView')));
  await p.close();
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));

  // --- Première fois, carnet de photographes désactivé : le guide s'ouvre ; son écran Rédaction le dit et mène aux Options ---
  p = await openAdmin();
  check('première fois, carnet désactivé : l’accueil du guide (une phrase, deux choix), sans avancement ni rubriques', await visible(p, '#gWelcome')
    && (await p.textContent('#gWelcomeTitle')) === 'Partagez vos agences et vos fiches avec votre équipe.' && !(await visible(p, '#gProg'))
    && !(await visible(p, '#rubs')) && !(await visible(p, '#carnetOffView')) && !(await visible(p, '#lockView')) && !(await unlocked(p)));
  await p.click('#choiceNew');
  await p.waitForSelector('#gName:not([hidden])');
  check('carnet désactivé : l’écran Rédaction le dit d’abord, sans les champs', await visible(p, '#gGate') && !(await visible(p, '#nrName')) && !(await visible(p, '#createGo'))
    && (await p.textContent('#gGateText')) === "Vos droits d'admin sont rangés dans votre carnet de photographes. Activez-le d'abord.");
  // « Ouvrir les Options » : dans TabulaPix même (popup ou colonne), à « Photographes », jamais un onglet pleine page.
  // La vue ouverte n'est pas une page Playwright : lue par chrome.extension.getViews depuis la page Rédaction.
  const viewOf = async (pg, type) => {
    for (let end = Date.now() + 15000; ; await new Promise((r) => setTimeout(r, 50))) {
      const r = await viewNow(pg, type);
      if ((r && r.photographes && !r.pending) || Date.now() > end) return r || {};
    }
  };
  const viewNow = (pg, type) => pg.evaluate(async (ty) => {
    const ctxs = await chrome.runtime.getContexts({ contextTypes: [ty] });
    const v = chrome.extension.getViews().find((w) => w !== window && w.location.pathname.endsWith('/popup.html'));
    const sv = v && v.document.getElementById('settingsView'); // vue encore en chargement : pas encore là
    if (!ctxs.length || !sv || sv.hidden) return null;
    const pending = (await chrome.storage.session.get('settingsPending')).settingsPending;
    // « Photographes » en haut de la vue, juste sous le bandeau qui reste affiché.
    const top = v.document.getElementById('carnetOptTitle').getBoundingClientRect().top;
    const head = v.document.getElementById('masthead');
    const under = head ? head.getBoundingClientRect().bottom : 0;
    return { photographes: v.document.scrollingElement.scrollTop > 0 && Math.abs(top - under) < 24, pending: pending !== undefined, top, under };
  }, type);
  const closeViews = (pg) => pg.evaluate(() => chrome.extension.getViews().filter((w) => w !== window && w.location.pathname.endsWith('/popup.html')).forEach((w) => w.close()));
  const tabsBefore = ctx.pages().length;
  check('carnet désactivé : bouton « Activer le carnet »', (await p.textContent('#gCarnetGo')) === 'Activer le carnet');
  // Les Options dans TabulaPix même (popup ou colonne, jamais un onglet) : « Pour seulement recevoir… : Options », à l'accueil.
  await p.click('#createBack');
  await p.waitForSelector('#receiveOpts');
  await p.click('#receiveOpts');
  let v = await viewOf(p, 'POPUP');
  check('« Options » de l’accueil (mode fenêtre) : la popup s’ouvre sur les Options, à « Photographes », sans onglet', v.photographes && !v.pending && ctx.pages().length === tabsBefore, JSON.stringify(v));
  await closeViews(p);
  // Mode colonne retenu : la colonne s'ouvre sur les Options.
  await sw.evaluate(() => chrome.storage.local.set({ preferredMode: 'panel' }));
  await p.click('#receiveOpts');
  v = await viewOf(p, 'SIDE_PANEL');
  check('« Options » de l’accueil (mode colonne) : la colonne s’ouvre sur les Options, à « Photographes »', v.photographes && !v.pending && ctx.pages().length === tabsBefore, JSON.stringify(v));
  // Colonne déjà ouverte, revenue à la liste : elle bascule sur les Options.
  await p.evaluate(() => chrome.extension.getViews().find((w) => w !== window && w.location.pathname.endsWith('/popup.html')).showMain());
  await p.click('#receiveOpts');
  v = await viewOf(p, 'SIDE_PANEL');
  check('colonne déjà ouverte : elle bascule sur les Options, à « Photographes »', v.photographes && !v.pending && ctx.pages().length === tabsBefore, JSON.stringify(v));
  await closeViews(p);
  await sw.evaluate(() => chrome.storage.local.remove('preferredMode'));
  // Ni popup ni colonne possibles : repli sur la fenêtre dans un onglet, à #settings.
  await p.evaluate(() => { chrome.action.openPopup = () => Promise.reject(new Error('refusé')); chrome.sidePanel.open = () => Promise.reject(new Error('refusé')); });
  const [opts] = await Promise.all([ctx.waitForEvent('page'), p.click('#receiveOpts')]);
  await opts.waitForSelector('#settingsView:not([hidden])');
  check('repli : popup refusée, les Options dans un onglet, demande en session retirée', opts.url().endsWith('popup.html#settings')
    && !(await sw.evaluate(() => chrome.storage.session.get('settingsPending'))).settingsPending, opts.url());
  await opts.close();
  // « Activer le carnet » : ici même, sans Options ni autre onglet ; puis le carnet se crée ici même.
  await p.click('#choiceNew');
  await p.waitForSelector('#gCarnetGo:not([hidden])');
  const pagesBefore = ctx.pages().length;
  await p.click('#gCarnetGo');
  await p.waitForSelector('#gCreate:not([hidden])', { timeout: 10000 });
  check('« Activer le carnet » : activé ici même, sans Options ni onglet ; « Créer le carnet » ici même', (await store('carnetEnabled')) === true && ctx.pages().length === pagesBefore
    && await visible(p, '#gGate') && (await p.textContent('#gGateText')).includes('Créez-le') && await visible(p, '#gCreatePass1') && !(await visible(p, '#gCarnetGo')));
  // Créé dans un autre onglet (avec une fiche personnelle) : la page s'ouvre avec sa clé de session.
  let cp = await carnetPage();
  await cp.evaluate(async (pass) => { await Carnet.create(pass); await Carnet.save({ firstName: 'Iris', lastName: 'Secretperso', email: 'iris.s@example.org' }); }, PERSO);
  await p.waitForSelector('#gNameFields:not([hidden])', { timeout: 15000 });
  check('carnet créé dans un autre onglet : l’écran Rédaction montre ses champs, « Verrouiller » visible', await visible(p, '#nrName') && await visible(p, '#createGo') && await unlocked(p));
  // Verrouillé dans l'autre onglet : l'écran Rédaction demande la phrase du carnet, à sa place.
  await cp.evaluate(() => Carnet.lock());
  await p.waitForSelector('#gUnlock:not([hidden])', { timeout: 15000 });
  check('carnet verrouillé ailleurs : l’écran Rédaction demande la phrase du carnet, sans les champs', (await p.textContent('#gGateText')) === "Vos droits d'admin sont rangés dans votre carnet de photographes. Déverrouillez-le."
    && await visible(p, '#gUnlockPass') && !(await visible(p, '#nrName')) && !(await visible(p, '#lockView')) && !(await visible(p, '#adminView')) && !(await unlocked(p)));
  await cp.close();
  await p.fill('#gUnlockPass', 'pas la bonne phrase du tout');
  await p.click('#gUnlockGo');
  check('déverrouiller : phrase fausse → message', (await msgOf(p, '#gGateMsg')) === 'Phrase secrète incorrecte.' && await visible(p, '#gUnlock'));
  await p.fill('#gUnlockPass', PERSO);
  await p.click('#gUnlockGo');
  await p.waitForSelector('#gNameFields:not([hidden])', { timeout: 30000 });
  check('déverrouiller : la phrase du carnet ouvre l’écran, elle ne reste pas dans le champ, le focus va au nom de la rédaction', (await p.inputValue('#gUnlockPass')) === '' && await unlocked(p)
    && await p.evaluate(() => document.activeElement.id === 'nrName'));
  await p.close();

  // --- Créer ---
  p = await openAdmin();
  // Page rouverte : le guide reprend où il en était (écran Rédaction), carnet à déverrouiller à sa place.
  if (await visible(p, '#gUnlock')) { await p.fill('#gUnlockPass', PERSO); await p.click('#gUnlockGo'); }
  await p.waitForSelector('#gNameFields:not([hidden])', { timeout: 30000 });
  check('page rouverte : le guide reprend à l’écran Rédaction (avancement « Rédaction » en cours)', await visible(p, '#nrName')
    && await p.evaluate(() => document.querySelector('#gProg [aria-current="step"]').textContent === 'Rédaction'));
  await p.click('#createBack');
  check('sans clé : l’accueil du guide, d’abord le choix (nouvelle rédaction ou rédaction qui publie déjà)', await visible(p, '#guide') && !(await visible(p, '#adminView'))
    && await visible(p, '#choiceNew') && await visible(p, '#choiceJoin') && !(await visible(p, '#nrName'))
    && (await p.textContent('#choiceJoin')).includes('Rejoindre les admins') && (await p.textContent('#choiceNew')).includes('Lancer le partage'));
  await p.click('#choiceJoin');
  check('choix « Je deviens admin moi aussi » : pas de nom de rédaction, « Devenir admin », Suivant', !(await visible(p, '#nrName')) && await visible(p, '#nrLabel')
    && (await p.textContent('#createGo')) === 'Suivant' && (await p.textContent('#createFormTitle')) === 'Devenir admin'
    && JSON.stringify(await p.$$eval('#gProg li', (ls) => ls.map((l) => l.firstChild.textContent))) === '["Votre nom","Votre code","Ensuite"]');
  await p.click('#createBack');
  await p.click('#choiceNew');
  check('choix « Première publication » : nom de la rédaction demandé, aucune phrase à choisir, quatre étapes', await visible(p, '#nrName') && (await p.textContent('#createGo')) === 'Suivant'
    && !(await p.$('#createForm input[type=password]'))
    && JSON.stringify(await p.$$eval('#gProg li', (ls) => ls.map((l) => l.firstChild.textContent))) === '["Rédaction","Contenu","Fichier","Équipe"]');
  await p.fill('#nrLabel', 'Camille Martin');
  await p.click('#createGo');
  check('créer : nom manquant → message, rien d’écrit', (await msgOf(p, '#createMsg')) === 'Le nom de la rédaction est obligatoire.' && (await store('redactionAdmin')) === undefined);
  await p.fill('#nrName', 'Service photo — Exemple');
  await p.fill('#nrLabel', '  ');
  await p.click('#createGo');
  check('créer : « Votre nom » vide → message, focus sur le champ, rien d’écrit', (await msgOf(p, '#createMsg')) === 'Votre nom est obligatoire\u00a0: les autres admins le voient.'
    && (await p.evaluate(() => document.activeElement.id)) === 'nrLabel' && (await store('redactionAdmin')) === undefined);
  await p.fill('#nrLabel', 'Camille Martin');
  await p.click('#createGo');
  const admin = await waitStorage(sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await p.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
  check('créer : le guide passe à Contenu (gardé dans redactionAdmin.guide), le guide d’avant la clé est retiré', admin.guide && admin.guide.step === 'content'
    && (await store('redactionGuide')) === undefined);
  // Quitter le guide : la page en rubriques, avec les Premiers pas et « Reprendre le guide » (le guide est en pause).
  await p.click('#guideQuit');
  await p.waitForSelector('#adminView:not([hidden])');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'publishBtn', null, { timeout: 30000 });
  check('quitter le guide : redactionAdmin.guide en pause (écran gardé), « Reprendre le guide » proposé', await store('redactionAdmin').then((a) => a.guide && a.guide.paused === true && a.guide.step === 'content')
    && await p.evaluate(() => document.getElementById('guideResume').checkVisibility()));
  const sec0 = await secrets(p);
  const made = await p.evaluate(async ([admin, sec]) => ({ fp: await redactionFingerprint(admin.myPub), shown: document.getElementById('keyFp').textContent,
    keyId: await redactionReadKeyId(fromB64url(sec.readKey)), note: document.getElementById('keyNote').textContent, warn: document.getElementById('backupWarn').textContent }), [admin, sec0]);
  check('créer : redactionAdmin sans rien de secret (id aléatoire, nom, clé {pub, label, addedAt}, myPub, lastPublished 0, pas de code changé)',
    /^[0-9a-f-]{36}$/.test(admin.newsroom.id) && admin.newsroom.name === 'Service photo — Exemple' && admin.keys.length === 1
    && admin.keys[0].pub === admin.myPub && admin.keys[0].label === 'Camille Martin' && admin.keys[0].addedAt > 0 && admin.lastPublished === 0
    && !('inviteKeyId' in admin) && !('inviteChanged' in admin) && typeof made.keyId === 'string' && !('privSealed' in admin) && !('carnetSealed' in admin) && !('readSalt' in admin), JSON.stringify(admin));
  check('créer : clé privée, clé de lecture et carnet de la rédaction dans le carnet personnel (meta.admin)', sec0 && sec0.pub === admin.myPub && typeof sec0.priv === 'string'
    && sec0.priv.length > 40 && /^[A-Za-z0-9_-]{43}$/.test(sec0.readKey) && Array.isArray(sec0.book.people) && !sec0.book.people.length, JSON.stringify(Object.keys(sec0 || {})));
  const everything = JSON.stringify(await sw.evaluate(() => Promise.all([chrome.storage.local.get(null), chrome.storage.session.get(null)])));
  check('créer : ni la clé privée ni la clé de lecture en clair dans le stockage', !everything.includes(sec0.priv) && !everything.includes(sec0.readKey) && !everything.includes(sec0.priv.slice(20, 60)));
  check('créer : empreinte affichée conforme, pour qui veut vérifier', made.shown === made.fp && /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/.test(made.fp)
    && made.note.startsWith('À comparer de vive voix'), JSON.stringify(made));
  check('créer : Publication ouverte, avec les premiers pas, Publier… en focus, sans message de confirmation', await visible(p, '#firstSteps') && await visible(p, '#publishBtn')
    && (await p.textContent('#pubMsg')) === '' && !(await visible(p, '#keySec')) && admin.fresh === true);
  await go(p, 'equipe');
  check('créer : sauvegarde des droits d’admin proposée, avec à quoi elle sert (et à quoi pas)', await visible(p, '#backupKey') && (await p.textContent('#backupKey')) === "Sauvegarder mes droits d'admin…" && made.warn === "Pour pouvoir encore partager après un changement d'ordinateur ou la perte de votre carnet. Pour recevoir la configuration, le code d'invitation suffit.", made.warn);
  check('créer : l’empreinte n’est que dans le volet « Vérification », fermé', !(await visible(p, '#keyFp')) && await p.evaluate(() => document.getElementById('keyFp').closest('details#verifyBox') !== null)
    && await p.evaluate(() => document.querySelectorAll('#keySec code').length === 2) && !(await p.$('#deputyBox'))); // code d'invitation, empreinte ; plus de « Ajouter un autre admin : votre code »
  // Code d'invitation : la rédaction, l'empreinte de la clé, la clé de lecture.
  const invite0 = (await p.textContent('#inviteCode')).trim();
  const inv = await p.evaluate((code) => { const r = redactionInviteDecode(code); return r.ok ? { ...r.invite, readKey: toB64url(r.invite.readKey) } : r; }, invite0);
  check('code d’invitation : affiché dans « Clé et équipe », décodable (rédaction, empreinte de la clé, clé de lecture)', invite0.startsWith('TabulaPix-redaction:1:')
    && inv.newsroom && inv.newsroom.id === admin.newsroom.id && inv.newsroom.name === admin.newsroom.name && inv.fp === made.fp && inv.readKey === sec0.readKey, JSON.stringify(inv));
  check('créer : « Droits d’admin non sauvegardés » dans Admins et équipe, avec un point sur la rubrique',
    await visible(p, '#keyUnsaved') && (await p.textContent('#keyUnsaved')).includes("Droits d'admin non sauvegardés") && await visible(p, '#rubs a[data-rub="equipe"] .rub-dot'));
  await go(p, 'partage');
  check('ligne d’édition en haut : « Pas encore publiée » et Publier…, avant la configuration', (await p.textContent('#pubState')) === 'Pas encore partagée' && await visible(p, '#publishBtn')
    && await p.evaluate(() => Boolean(document.getElementById('edition').compareDocumentPosition(document.getElementById('configSec')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  check('créer : page ouverte (Verrouiller visible), la phrase du carnet jamais dans le stockage',
    await unlocked(p) && !JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))).includes(PERSO));

  // Sauvegarde de la clé : une phrase propre au fichier, puis un téléchargement, jamais le fichier publié.
  await go(p, 'equipe');
  await p.click('#backupKey');
  await p.waitForSelector('#backupBox:not([hidden])');
  check('sauvegarde : « Utiliser votre phrase secrète » coché par défaut, sans champ ; boîte carrée à escalier', await p.isChecked('#bkModeKeep') && !(await visible(p, '#bkPass1'))
    && (await p.textContent('label:has(#bkModeKeep)')).trim() === 'Utiliser votre phrase secrète' && (await p.textContent('label:has(#bkModeOther)')).trim() === 'Choisir une autre phrase'
    && (await p.textContent('#bkKeepHelp')) === 'Elle s\'ouvrira avec votre phrase secrète actuelle.'
    && await p.evaluate(() => document.getElementById('backupBox').classList.contains('pix-box')));
  await p.check('#bkModeOther');
  check('sauvegarde : « Choisir une autre phrase » → la phrase demandée deux fois, « Notez-la… »', await visible(p, '#bkPass1') && await visible(p, '#bkPass2') && !(await visible(p, '#bkKeepHelp'))
    && (await p.textContent('#bkOtherHelp')) === "Notez-la : elle sera demandée pour récupérer vos droits d'admin.");
  await p.fill('#bkPass1', 'trop court'); await p.fill('#bkPass2', 'trop court');
  await p.click('#backupGo');
  check('sauvegarde : phrase trop courte → message, rien de téléchargé', (await msgOf(p, '#keyMsg')) === 'La phrase doit compter au moins 12 caractères.');
  await p.fill('#bkPass1', BK); await p.fill('#bkPass2', BK + 'x');
  await p.click('#backupGo');
  check('sauvegarde : phrases différentes → message', (await msgOf(p, '#keyMsg')) === 'Les deux phrases ne sont pas identiques.');
  await p.fill('#bkPass2', BK);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#backupGo')]);
  const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const inBackup = await p.evaluate(([env, pass]) => openCarnet(env, pass), [backup.sealed, BK]);
  check('sauvegarde v2 : { kind, v: 2, newsroom, pub, sealed }, sealed = { priv, readKey } sous la phrase du fichier, sans passer par saveAs',
    dl.suggestedFilename() === 'tabulapix-cle-redaction.json' && backup.kind === 'tabulapix-redaction-key' && backup.v === 2 && backup.pub === admin.myPub
    && JSON.stringify(backup.newsroom) === JSON.stringify(admin.newsroom) && backup.sealed.kdf.name === 'Argon2id' && !('privSealed' in backup)
    && inBackup.priv === sec0.priv && inBackup.readKey === sec0.readKey && !JSON.stringify(backup).includes(sec0.priv) && !JSON.stringify(backup).includes(sec0.readKey)
    && !(await p.evaluate(() => __calls.some((c) => c[0] === 'saveAs'))), JSON.stringify(backup));
  await waitStorage(sw, 'redactionAdmin', (v) => v.backupAt > 0);
  await p.waitForFunction(() => document.getElementById('keyUnsaved').hidden);
  check('sauvegarde : notée (backupAt), le rappel « Clé non sauvegardée » disparaît', true);

  // Parties : comptes affichés.
  const counts = await p.evaluate(async () => {
    const c = await buildConfigExport([...EXPORT_PARTS]);
    return [...document.querySelectorAll('#partList input')].map((b) => [b.value, b.checked, b.value === 'settings' || c[b.value].length > 0]);
  });
  check('configuration : les parties qui ont quelque chose, cochées ; une partie vide (0 sélection) sans case, nommée dans « Rien à partager »',
    counts.length === 3 && counts.every(([, on, full]) => on && full) && counts.some(([v, on]) => v === 'agencies' && on) && !counts.some(([v]) => v === 'selections')
    && (await p.textContent('#partList .adm-parts-none')) === 'Aucune sélection à partager.', JSON.stringify(counts));

  // --- Verrouiller : toute la page (le carnet personnel), puis la boîte ---
  await p.click('#lockNow');
  await p.waitForSelector('#lockView:not([hidden])');
  check('verrouiller : le carnet se verrouille, toute la page laisse place à la boîte (code d’invitation effacé de la page)', !(await unlocked(p))
    && !(await visible(p, '#adminView')) && !(await p.evaluate(() => Carnet.isUnlocked())) && (await p.textContent('#inviteCode')) === ''
    && !(await sw.evaluate(() => chrome.storage.session.get('carnetSessionKey').then((d) => d.carnetSessionKey))));
  // Arrivée par « Sauvegarder la clé d'abord » (redaction.html#cle) sur la boîte : elle dit pourquoi déverrouiller.
  await p.evaluate(() => { history.replaceState(null, '', '#cle'); });
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#lockView:not([hidden])');
  check('ancienne adresse #cle sur la boîte : « Déverrouillez votre carnet pour sauvegarder vos droits d’admin. »', await visible(p, '#lockForKey')
    && (await p.textContent('#lockForKey')) === "Déverrouillez votre carnet pour sauvegarder vos droits d'admin.", await p.textContent('#lockForKey'));
  await unlockAdmin(p);
  await p.waitForSelector('#keySec:not([hidden])');
  check('#cle : déverrouillé, la rubrique Clé et équipe s’ouvre', await visible(p, '#backupKey') && !(await visible(p, '#lockForKey')));
  await p.waitForSelector('#adminView:not([hidden])');
  check('déverrouiller : la page revient, avec le même code d’invitation', await unlocked(p) && (await p.textContent('#inviteCode')).trim() === invite0);
  await go(p, 'partage');

  // --- Rédaction tout juste créée ici : pas de question sur un fichier existant, droit au résumé ---
  await p.click('#publishBtn');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  check('première publication d’une rédaction créée ici : droit au résumé, pas de « Premier fichier », aucun sélecteur ouvert avant Publier',
    !(await visible(p, '#pubManual')) && await visible(p, '#publishGo') && !(await p.evaluate(() => __calls.some((c) => c[0] === 'pickSave' || c[0] === 'pickWrite'))));
  check('première publication : « Enregistrez le fichier dans un dossier partagé que toute l’équipe peut ouvrir. » avant la fenêtre d’enregistrement',
    await visible(p, '#pubShared') && (await p.textContent('#pubShared')) === "Choisissez le dossier partagé de l'équipe. Chrome refuse le Bureau, Documents et Téléchargements\u00a0: au besoin, créez-y un sous-dossier.");
  const summary = await p.textContent('#pubSummary');
  check('publier… : résumé avant d’écrire (ce que l’équipe recevra, agences comptées ; parties vides absentes, pas de « aucun changement »)', summary.includes('Agences') && /Agences \+ \d+/.test(summary) && /Réglages Langue\s: français/.test(summary)
    && (await p.textContent('#pubSummaryTitle')) === "Ce que l'équipe recevra" && !summary.includes('aucun changement') && !summary.includes('Sélections'), summary);
  check('publier… : une seule action principale visible (Publier, dans la boîte), aucune phrase demandée',
    !(await visible(p, '#publishBtn')) && await visible(p, '#publishGo') && !(await p.$('#publishBox input[type=password]'))
    && await p.evaluate(() => [...document.querySelectorAll('.pix-go')].filter((b) => b.checkVisibility()).length === 1));
  check('publier… : boîte carrée à escalier (pix-box)', await p.evaluate(() => document.getElementById('publishBox').classList.contains('pix-box') && getComputedStyle(document.getElementById('publishBox')).borderRadius === '0px'));
  // --- Carnet verrouillé en cours de route (autre onglet), résumé ouvert : la boîte, rien d'écrit à moitié ---
  const adminBefore = JSON.stringify(await store('redactionAdmin')), carnetBefore = JSON.stringify(await store('carnet'));
  await p.evaluate(() => { __calls.length = 0; });
  cp = await carnetPage();
  await cp.waitForFunction(() => Carnet.isUnlocked(), null, { timeout: 15000 }); // rouvert par la clé de session
  await cp.evaluate(() => Carnet.lock());
  await p.waitForSelector('#lockView:not([hidden])', { timeout: 15000 });
  check('verrouillé en cours de route : la page passe en boîte, la publication en cours se ferme, rien d’écrit',
    !(await visible(p, '#publishBox')) && !(await visible(p, '#adminView')) && !(await p.evaluate(() => Carnet.isUnlocked())) && !(await order(p)).length
    && JSON.stringify(await store('redactionAdmin')) === adminBefore && JSON.stringify(await store('carnet')) === carnetBefore);
  await cp.close();
  await unlockAdmin(p);
  await p.waitForSelector('#adminView:not([hidden])');
  await p.click('#publishBtn');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  await p.evaluate(() => { __calls.length = 0; });

  // --- Publier et relire ---
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 20000 });
  let w;
  w = await writes(p);
  let seq = await order(p);
  const published = w.length === 1 && w[0][0] === 'write' ? w[0][1] : null;
  const pickedName = await p.evaluate(() => (__calls.find((c) => c[0] === 'pickSave') || [])[1]);
  check('première publication : pickSave dans le clic, emplacement relu, puis write', JSON.stringify(seq.slice(0, 3)) === JSON.stringify(['pickSave', 'readWritten', 'write']), JSON.stringify(seq));
  const relu = await p.evaluate(async ([text, admin]) => {
    const file = JSON.parse(text);
    const res = await redactionVerify(file, { newsroomId: admin.newsroom.id, keys: [admin.myPub], lastVersion: 0 });
    const mine = await buildConfigExport([...EXPORT_PARTS]);
    return { ok: res.ok, reason: res.reason, version: res.payload && res.payload.version, keys: res.payload && res.payload.keys,
      same: res.ok && JSON.stringify(res.payload.config.agencies) === JSON.stringify(mine.agencies), n: res.ok && res.payload.config.agencies.length,
      hasCarnet: res.ok && 'carnet' in res.payload, contains: res.ok && res.payload.config.contains };
  }, [published, admin]);
  check('publier : première fois par l’emplacement choisi, fichier vérifié (version 1, agences = celles de l’admin)',
    published && relu.ok && relu.version === 1 && relu.same && relu.n > 2 && JSON.stringify(relu.keys) === JSON.stringify(admin.keys)
    && pickedName.endsWith('.tabulapix'), JSON.stringify({ w: w.map((c) => [c[0], c[2]]), relu }));
  check('jamais la dernière recherche ni le carnet : ni lastQuery, ni carnet personnel, pas de payload.carnet',
    !published.includes('requête-très-secrète') && !published.includes('Secretperso') && relu.hasCarnet === false
    && !relu.contains.includes('carnet'), JSON.stringify(relu.contains));
  await p.waitForFunction(() => document.getElementById('pubState').textContent.includes('rien de nouveau à partager'));
  check('publier : message et ligne d’édition « Version 1 publiée le JJ/MM · rien de nouveau à partager »', (await msgOf(p, '#pubMsg')) === '✓ Version 1 partagée.'
    && /^Version 1 · partagée le \d{1,2} [a-zéû]+\.? · rien de nouveau à partager$/.test(await p.textContent('#pubState')), await p.textContent('#pubState'));
  const doneText = await p.textContent('#pubDoneText');
  check('après la publication : « À transmettre à l’équipe », en lignes numérotées (Options, code d’invitation, puis le fichier), à copier',
    await visible(p, '#pubDone') && (await p.textContent('#pubDone h3')) === "À transmettre à l'équipe" && doneText === [
      'TabulaPix — Configuration de la rédaction « Service photo — Exemple »',
      '1. Ouvrez TabulaPix › Options › cochez « Configuration de la rédaction ».', "2. Collez ce code d'invitation :", invite0,
      '3. Choisissez le fichier r, dans le dossier partagé de la rédaction.'].join('\n') && !doneText.includes(made.fp) && await visible(p, '#pubDoneCopy')
    && !(await visible(p, '#pubDoneFile')), doneText);
  check('après la première publication : l’emplacement pour l’équipe est demandé une fois', await visible(p, '#placeAsk') && (await p.getAttribute('#placeAskIn', 'placeholder')) === 'Ex. Réseau › Photo'
    && (await p.textContent('#placeAskHelp')) === 'Chrome ne donne pas le chemin du dossier : écrivez-le une fois, il est retenu.');
  check('après la publication : plus de rédaction « fraîche » (la question du fichier existant revient si l’emplacement se perd)', !('fresh' in (await store('redactionAdmin'))));
  check('après la publication : la page reste ouverte', await unlocked(p));

  // --- Deuxième publication : write sur le fichier en place, résumé contre la version en place ---
  await sw.evaluate(() => chrome.storage.local.get('customAgencies').then((d) => chrome.storage.local.set({ customAgencies: [...d.customAgencies, { id: 'custom-cccc', name: 'Photothèque C', url: 'https://photos-c.example.org/s?q={q}' }] })));
  await p.waitForFunction(() => document.getElementById('pubState').textContent.includes('1 changement à partager'));
  check('ligne d’édition : la configuration changée dans la fenêtre compte « 1 changement à partager »', (await p.textContent('#pubState')).endsWith('· 1 changement à partager'), await p.textContent('#pubState'));
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; }, published);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  const summary2 = { title: await p.textContent('#pubSummaryTitle'), text: await p.textContent('#pubSummary') };
  check('deuxième publication : résumé depuis la version 1 (+ 1 agence), parties inchangées absentes', summary2.title.includes('version 1') && summary2.text.includes('+ 1')
    && !summary2.text.includes('Réglages') && !summary2.text.includes('aucun changement'), JSON.stringify(summary2));
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 2, { timeout: 20000 });
  w = await writes(p);
  const v2 = w.length === 1 && w[0][0] === 'write' ? JSON.parse(JSON.parse(w[0][1]).payload) : null;
  check('deuxième publication : write (avec autorisation), version 2', v2 && v2.version === 2 && JSON.stringify(w[0][2]) === '{"ask":true}'
    && v2.config.agencies.some((a) => a.id === 'custom-cccc'), JSON.stringify(w.map((c) => c[0])));
  seq = (await order(p)).filter((n) => n !== 'readWritten');
  check('deuxième publication : autorisation d’écrire demandée dans le clic ; pas de pickSave',
    JSON.stringify(seq) === JSON.stringify(['askWrite', 'write']), JSON.stringify(await order(p)));
  const published2 = w[0][1];

  // --- Échec d'écriture : le fichier n'a pas pu être écrit ---
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; __writeRes = { ok: false, reason: 'missing' }; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  await p.click('#publishGo');
  const failMsg = await msgOf(p, '#pubMsg');
  check('échec d’écriture : message « n’a pas pu être écrit », lastPublished inchangé',
    failMsg.startsWith("Fichier de la rédaction introuvable. Rien n'a été partagé.") && (await store('redactionAdmin')).lastPublished === 2
    && await visible(p, '#pubRetry') && await visible(p, '#pubRepick'), failMsg);
  await p.evaluate(() => { __writeRes = { ok: true }; });
  // saveAs annulé ou en échec (première écriture) : même prudence.
  await p.evaluate(() => { __inPlace = null; __pickSaveRes = null; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; });
  await p.click('#publishCancel');
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubSkipInPlace');
  await p.click('#publishGo');
  const saveMsg = await msgOf(p, '#pubMsg');
  check('dossier non choisi (fermé, ou refusé par Chrome) : « Aucun dossier choisi », la ligne sur le dossier reste, lastPublished inchangé', saveMsg === "Aucun dossier choisi\u00a0: rien n'a été partagé."
    && await visible(p, '#pubShared') && (await store('redactionAdmin')).lastPublished === 2 && JSON.stringify(await order(p)) === '["readWritten","pickSave"]', saveMsg + ' ' + JSON.stringify(await order(p)));
  // Dossier choisi mais fichier impossible à créer : l'erreur d'écriture.
  await p.evaluate(() => { __pickSaveRes = { failed: true }; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; });
  await p.click('#publishGo');
  const createFailMsg = await msgOf(p, '#pubMsg');
  check('fichier impossible à créer dans le dossier : « n’a pas été enregistré »', createFailMsg === "Le fichier n'a pas été enregistré (annulé ou impossible à écrire). Rien n'a été partagé."
    && (await store('redactionAdmin')).lastPublished === 2, createFailMsg);
  await p.evaluate(() => { __pickSaveRes = 'picked'; });
  await p.click('#publishCancel');

  // --- Pas d'écrasement : version 5 en place, lastPublished 3 ---
  await patchAdmin({ lastPublished: 3 });
  // Version signée par un autre admin, endossé par la clé de ce poste (la reprise vérifie avec les clés connues d'ici).
  const v5 = await p.evaluate(async (admin) => {
    const other = await redactionGenerateKey();
    const eOther = await redactionEndorse(other.pub, 'Adjoint', base64ToBytes((await Carnet.adminGet()).priv), admin.myPub);
    const payload = { newsroom: admin.newsroom, version: 5, publishedAt: '2027-01-03T10:00:00Z', keys: [...admin.keys, eOther],
      config: { format: 'tabulapix-config', formatVersion: 8, contains: [] } };
    return JSON.stringify(await redactionSign(payload, other.priv, other.pub));
  }, admin);
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, v5);
  const beforeTake = await store('redactionAdmin');
  await p.click('#publishBtn');
  // Une version plus récente en place, d'un admin connu d'ici, sans code à coller ni conflit : elle est reprise d'elle-même
  // (mes changements partiront par-dessus), puis le résumé s'ouvre ; rien n'est écrit avant Partager.
  const took = await msgOf(p, '#pubMsg');
  check('version plus récente en place : reprise d’elle-même, puis le résumé ; rien d’écrit', took.startsWith('✓ Version 5 de Adjoint reprise')
    && !(await writes(p)).length && await visible(p, '#publishBox') && (await store('redactionAdmin')).lastPublished === 5, took);
  await p.click('#publishCancel');
  await sw.evaluate((a) => chrome.storage.local.set({ redactionAdmin: a }), beforeTake); // la suite repart de la version 3
  await p.evaluate((t) => { __pickText = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, v5);
  await p.evaluate(() => pickTake());
  await p.waitForSelector('#takeBox:not([hidden])');
  const takeNewer = await p.evaluate(() => ({ info: document.getElementById('takeInfo').textContent, bold: [...document.querySelectorAll('#takeInfo strong')].map((b) => b.textContent) }));
  check('reprendre une version : version 5 d’Adjoint ; pas d’empreinte (ce n’est pas une première récupération)', takeNewer.info.includes('version 5') && takeNewer.info.includes('Adjoint')
    && !takeNewer.bold.length && !/empreinte/i.test(takeNewer.info), JSON.stringify(takeNewer));
  check('reprendre : boîte carrée à escalier sous la ligne d’édition (Publication), une seule action principale', await p.evaluate(() => document.getElementById('takeBox').classList.contains('pix-box')
    && [...document.querySelectorAll('.pix-go')].filter((b) => b.checkVisibility()).length === 1) && await visible(p, '#pubSec') && (await p.textContent('#takeGo')) === 'Reprendre');
  await p.click('#takeCancel');
  // Poste qui a déjà publié : la reprise vérifie avec ses clés connues ; un fichier de la rédaction signé par une clé
  // que personne d'ici n'a endossée est refusé (même s'il porte la clé de ce poste dans sa chaîne).
  const stray = await p.evaluate(async (admin) => {
    const other = await redactionGenerateKey();
    const payload = { newsroom: admin.newsroom, version: 6, publishedAt: '2027-01-04T10:00:00Z', keys: [...admin.keys, { pub: other.pub, label: 'Inconnu', addedAt: 1 }], config: {} };
    return JSON.stringify(await redactionSign(payload, other.priv, other.pub));
  }, admin);
  await p.evaluate((t) => { __pickText = t; document.getElementById('takeMsg').textContent = ''; }, stray);
  await go(p, 'partage');
  await p.evaluate(() => pickTake()); // admin seul : le lien est masqué, la reprise reste vérifiée
  check('récupérer (clés connues ici) : signé par une clé que cet ordinateur ne connaît pas → refusé', (await msgOf(p, '#takeMsg')) === "Ce fichier ne vient pas d'un admin connu de cet ordinateur. Rien n'a changé."
    && !(await visible(p, '#takeBox')) && (await store('redactionAdmin')).lastPublished === 3, await p.textContent('#takeMsg'));
  await go(p, 'partage');
  // Le fichier en place devient plus récent entre le résumé et la confirmation : même arrêt.
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  await p.evaluate((t) => { __inPlace = t; }, v5);
  await p.click('#publishGo');
  const stop2 = await msgOf(p, '#pubMsg');
  check('pas d’écrasement, version arrivée pendant la confirmation : arrêt, rien d’écrit', stop2.startsWith('Adjoint a partagé une version plus récente') && /Reprenez-la\s:\svos changements s'y ajouteront\.$/.test(stop2) && !(await writes(p)).length, stop2);
  check('pas d’écrasement : le message a l’action « Reprendre cette version »', await visible(p, '#pubTakeNewer') && (await p.textContent('#pubTakeNewer')).trim() === 'Reprendre cette version');
  await p.waitForTimeout(16000);
  check('erreur qui reste : le message d’arrêt est toujours là après 16 s (pas de repli)', (await p.textContent('#pubMsg')) === stop2 && await visible(p, '#pubMsg'));

  // Emplacement inconnu (nouveau poste : lastPublished 0), fichier publié choisi qui porte la version 5 : arrêt.
  await patchAdmin({ lastPublished: 0 });
  await p.evaluate((t) => { __inPlace = null; __openedContent = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, v5);
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubPickInPlace');
  // Première reprise (rien de partagé ni repris d'ici) : la version 5 est à reprendre d'abord, avec le code d'invitation.
  await p.waitForSelector('#takeBox:not([hidden])');
  check('emplacement inconnu, fichier publié choisi en version 5 (lastPublished 0) : la reprise s’ouvre (code demandé), rien d’écrit ni vidé',
    await visible(p, '#takeCode') && await visible(p, '#takeNewer') && !(await writes(p)).length && !(await visible(p, '#publishBox'))
    && JSON.stringify(await order(p)) === JSON.stringify(['readWritten', 'pickWrite', 'readWritten']), JSON.stringify(await order(p)));
  await p.click('#takeCancel');
  // Fichier choisi en version 2 (déjà publiée depuis ce poste, descripteur perdu) : résumé depuis la version 2, écriture
  // demandée dans le clic, version 3 sur ce fichier.
  await patchAdmin({ lastPublished: 2 });
  await p.evaluate((t) => { __inPlace = null; __openedContent = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubPickInPlace');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  const titleV2 = await p.textContent('#pubSummaryTitle');
  await p.evaluate(() => { __calls.length = 0; });
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 3, { timeout: 20000 });
  w = await writes(p);
  check('emplacement inconnu, fichier choisi en version 2 : résumé depuis la version 2, askWrite dans le clic, version 3 écrite sur ce fichier, sans pickSave',
    titleV2.includes('version 2') && JSON.stringify(await order(p)) === JSON.stringify(['askWrite', 'readWritten', 'write'])
    && JSON.parse(JSON.parse(w[0][1]).payload).version === 3, titleV2 + ' ' + JSON.stringify(await order(p)));
  // Fichier choisi illisible : refusé, descripteur oublié, l'étape reste.
  await p.evaluate((t) => { __inPlace = null; __openedContent = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2.slice(0, 60));
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubPickInPlace');
  const badPick = await msgOf(p, '#pubMsg');
  check('emplacement inconnu, fichier choisi illisible : refusé, descripteur oublié, rien d’écrit', badPick.startsWith("Ce fichier n'est pas un fichier de rédaction")
    && await visible(p, '#pubManual') && (await order(p)).includes('forget') && !(await writes(p)).length, badPick);
  // « Première publication » : sélecteur d'enregistrement (emplacement vidé), version 1.
  await patchAdmin({ lastPublished: 0 });
  await p.evaluate(() => { __inPlace = null; __openedContent = null; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; });
  await p.click('#publishCancel');
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubSkipInPlace');
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 20000 });
  w = await writes(p);
  check('« Première publication » : pickSave dans le clic, puis version 1 écrite', JSON.stringify((await order(p)).filter((n) => n !== 'readWritten')) === JSON.stringify(['pickSave', 'write'])
    && JSON.parse(JSON.parse(w[0][1]).payload).version === 1, JSON.stringify(await order(p)));
  await p.evaluate(() => { __inPlace = null; });

  // Descripteur perdu entre le résumé et la confirmation (autre onglet) : pas de sélecteur d'enregistrement, retour au choix.
  await patchAdmin({ lastPublished: 3 });
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  await p.evaluate(() => { __inPlace = null; __askRes = { ok: false, reason: 'none' }; __calls.length = 0; });
  await p.click('#publishGo');
  const lost = await msgOf(p, '#pubMsg');
  check('descripteur perdu avant la confirmation : pas de pickSave, retour au choix, rien d’écrit',
    lost === "Cet ordinateur ne retrouve plus le fichier de la rédaction. Choisissez-le, ou créez-en un nouveau. Rien n'a été partagé."
    && await visible(p, '#pubManual') && !(await writes(p)).length
    && JSON.stringify(await order(p)) === JSON.stringify(['askWrite', 'readWritten']) && (await store('redactionAdmin')).lastPublished === 3, lost + ' ' + JSON.stringify(await order(p)));
  await p.evaluate(() => { __askRes = { ok: true }; });
  await p.click('#publishCancel');

  // Fichier en place illisible (JSON tronqué : un autre poste l'écrit peut-être) : refusé, rien d'écrit.
  await patchAdmin({ lastPublished: 3 });
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2.slice(0, 60));
  await p.click('#publishBtn');
  const bad = await msgOf(p, '#pubMsg');
  check('fichier en place tronqué : refusé avec un message clair, rien d’écrit',
    bad.startsWith("Le fichier en place est illisible, peut-être en cours d'enregistrement par un autre ordinateur.") && await visible(p, '#pubRetry')
    && !(await writes(p)).length && !(await visible(p, '#publishBox')), bad);
  // Tronqué entre le résumé et la confirmation : même refus.
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  await p.evaluate((t) => { __inPlace = t; }, published2.slice(0, 60));
  await p.click('#publishGo');
  const bad2 = await msgOf(p, '#pubMsg');
  check('fichier en place tronqué pendant la confirmation : refusé, rien d’écrit', bad2.startsWith("Le fichier en place est illisible") && !(await writes(p)).length, bad2);
  await p.close();

  // --- Sans API (Brave) : fichier en place choisi à la main ou étape passée, puis téléchargement ---
  p = await ctx.newPage();
  watch(p);
  await p.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; delete window.showDirectoryPicker; });
  await p.goto(`chrome-extension://${id}/redaction.html`);
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  if (!(await p.isHidden('#lockView'))) await unlockAdmin(p);
  const pickInPlace = async (text) => {
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#pubPickInPlace')]);
    await fc.setFiles({ name: 'tabulapix-redaction.tabulapix', mimeType: 'application/json', buffer: Buffer.from(text) });
  };
  const verifyDl = (text, last) => p.evaluate(async ([text, admin, last]) => {
    const r = redactionRead(text);
    const res = r.ok ? await redactionVerify(r.file, { newsroomId: admin.newsroom.id, keys: [admin.myPub], lastVersion: last }) : r;
    return { ok: res.ok, reason: res.reason, version: res.payload && res.payload.version };
  }, [text, admin, last]);
  // Fichier choisi plus récent (version 5, lastPublished 3) : arrêt.
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  check('sans API : étape « Choisir le fichier publié actuellement… » / « Première publication », sans Publier',
    (await p.textContent('#pubPickInPlace')).trim() === 'Choisir le fichier existant…' && (await p.textContent('#pubSkipInPlace')).trim() === 'Créer un nouveau fichier'
    && !(await visible(p, '#publishGo')));
  const beforeTake3 = await store('redactionAdmin');
  await pickInPlace(v5);
  const stop3 = await msgOf(p, '#pubMsg');
  check('sans API, fichier choisi plus récent (connu d’ici) : la version est reprise d’elle-même, puis le fichier à choisir de nouveau pour partager', stop3.startsWith('✓ Version 5 de Adjoint reprise') && await visible(p, '#pubManual'), stop3);
  await p.click('#publishCancel');
  await sw.evaluate((a) => chrome.storage.local.set({ redactionAdmin: a }), beforeTake3);
  // Fichier choisi en version 2 : résumé depuis la version 2, téléchargement en version 4.
  await p.evaluate(() => { document.getElementById('pubMsg').textContent = ''; });
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await pickInPlace(published2);
  await p.waitForSelector('#pubConfirm:not([hidden])');
  const titleB = await p.textContent('#pubSummaryTitle');
  check('sans API, nouvelle visite : aucune phrase demandée pour publier', await unlocked(p) && !(await p.$('#publishBox input[type=password]')));
  const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#publishGo')]);
  const downloaded = fs.readFileSync(await dl2.path(), 'utf8');
  const relu2 = await verifyDl(downloaded, 3);
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 4, { timeout: 20000 });
  check('sans API, fichier choisi (version 2) : résumé depuis la version 2, fichier téléchargé (.tabulapix), vérifié, version 4',
    titleB.includes('version 2') && relu2.ok && relu2.version === 4 && dl2.suggestedFilename().endsWith('.tabulapix'), JSON.stringify({ titleB, relu2 }));
  // Étape passée : tout est nouveau, version 5.
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubSkipInPlace');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  const titleC = await p.textContent('#pubSummaryTitle');
  const [dl3] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#publishGo')]);
  const relu3 = await verifyDl(fs.readFileSync(await dl3.path(), 'utf8'), 4);
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 5, { timeout: 20000 });
  check('sans API, étape passée : tout est nouveau, téléchargé en version 5', titleC === "Ce que l'équipe recevra" && relu3.ok && relu3.version === 5, JSON.stringify({ titleC, relu3 }));
  // La version est notée avant la fin de la tenue de compte : le message suit une fois la publication finie (il ne porte
  // plus de numéro de version : il reste juste au partage suivant).
  await p.waitForFunction(() => !document.getElementById('pubDone').hidden && document.getElementById('pubState').textContent.startsWith('Version 5'), null, { timeout: 20000 });
  check('sans API : le fichier téléchargé se dit à l’admin seul (à déposer), jamais dans le message pour l’équipe', await visible(p, '#pubDoneFile')
    && (await p.textContent('#pubDoneFile')) === "Fichier téléchargé : déposez-le dans le dossier partagé de l'équipe." && !(await p.textContent('#pubDoneText')).includes('téléchargé')
    && (await p.textContent('#pubDoneText')).includes('3. Choisissez le fichier tabulapix-redaction.tabulapix,'), await p.textContent('#pubDoneText'));
  await p.close();

  // --- Clé absente du carnet (carnet effacé ou remplacé), puis restaurée depuis sa sauvegarde v2 ---
  const saved = await store('redactionAdmin');
  p = await openAdmin();
  await p.evaluate(() => Carnet.adminSet(null));
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#guide:not([hidden])');
  check('clé absente du carnet : la page le dit, les deux chemins ouverts d’office (restaurer, repartir du fichier publié)', await visible(p, '#orphanNote')
    && (await p.textContent('#orphanNote')).includes('Vos droits d\'admin de « Service photo — Exemple » ne sont plus dans votre carnet') && await visible(p, '#restoreBtn') && await visible(p, '#restartBtn'));
  await sw.evaluate(() => chrome.storage.local.remove('redactionAdmin'));
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#guide:not([hidden])');
  check('sans rédaction gardée : un seul lien « Vous aviez déjà une rédaction ? Récupérer… », pas de note', !(await visible(p, '#restoreBtn')) && !(await visible(p, '#orphanNote'))
    && (await p.textContent('#recoverBtn')) === 'Récupérer…' && (await p.getAttribute('#recoverBtn', 'aria-expanded')) === 'false');
  await p.click('#recoverBtn');
  check('« Récupérer… » ouvre les deux chemins : restaurer une clé (avec sa sauvegarde), repartir du fichier publié (sans)', await visible(p, '#restoreBtn') && await visible(p, '#restartBtn')
    && (await p.getAttribute('#recoverBtn', 'aria-expanded')) === 'true');
  await p.evaluate((t) => { __pickText = t; }, JSON.stringify({ kind: 'tabulapix-redaction-key', newsroom: admin.newsroom, pub: admin.myPub, privSealed: backup.sealed }));
  await p.click('#restoreBtn');
  check('restaurer : une sauvegarde de l’ancienne forme (privSealed) est refusée', (await msgOf(p, '#restoreMsg')) === "Ce fichier n'est pas une sauvegarde de droits d'admin TabulaPix." && !(await visible(p, '#restoreBox')));
  await p.evaluate((t) => { __pickText = t; document.getElementById('restoreMsg').textContent = ''; }, JSON.stringify(backup));
  await p.click('#restoreBtn');
  await p.waitForSelector('#restoreBox:not([hidden])');
  await p.fill('#restorePass', 'mauvaise phrase de passe');
  await p.click('#restoreGo');
  check('restaurer : mauvaise phrase → message, rien d’écrit', (await msgOf(p, '#restoreMsg')).replace(/\u00a0/g, ' ') === 'Phrase incorrecte : celle choisie au moment de la sauvegarde.' && (await store('redactionAdmin')) === undefined
    && (await secrets(p)) === null);
  await p.fill('#restorePass', BK);
  await p.click('#restoreGo');
  const restored = await waitStorage(sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await p.waitForSelector('#adminView:not([hidden])');
  const secR = await secrets(p);
  check('restaurer : même rédaction, même clé, empreinte affichée, clé privée et clé de lecture dans le carnet', restored.myPub === admin.myPub
    && JSON.stringify(restored.newsroom) === JSON.stringify(admin.newsroom) && restored.keys[0].pub === admin.myPub && (await p.textContent('#keyFp')) === made.fp
    && secR.priv === sec0.priv && secR.readKey === sec0.readKey && !('inviteKeyId' in restored), JSON.stringify(restored));
  check('restaurer : même code d’invitation', (await p.textContent('#inviteCode')).trim() === invite0);
  check('récupérer mes droits d’admin : la suite est dite (reprendre la dernière version)', (await msgOf(p, '#pubMsg')) === '✓ Droits d\'admin récupérés. Reprenez maintenant la dernière version.' && (await p.textContent('#restoreBtn')) === "Récupérer mes droits d'admin…");
  check('restaurer : la sauvegarde existe (backupAt, pas de point ni de « Clé non sauvegardée »), Publication ouverte', restored.backupAt > 0
    && !(await p.evaluate(() => document.getElementById('keyUnsaved').hidden === false)) && !(await visible(p, '#rubs a[data-rub="equipe"] .rub-dot')) && await visible(p, '#pubSec'));
  await p.close();
  await sw.evaluate((a) => chrome.storage.local.set({ redactionAdmin: a }), saved);

  // --- De bout en bout : le poste d'un iconographe relie le fichier publié et l'applique ---
  const adminAgencies = JSON.parse(JSON.parse(downloaded).payload).config.agencies;
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true })));
  pop = await ctx.newPage();
  watch(pop);
  await pop.addInitScript(DOUBLE);
  await pop.addInitScript((t) => { globalThis.__fileText = t; }, downloaded);
  await pop.goto(`chrome-extension://${id}/popup.html`); await pop.waitForSelector('#list li');
  await pop.click('#settings'); await pop.waitForSelector('#redactionSteps:not([hidden])');
  await pop.fill('#redactionCode', invite0);
  await pop.click('#redactionPick');
  const pinned = await waitStorage(sw, 'redactionTrust', (v) => v !== undefined);
  check('bout en bout : le code de l’admin relie le fichier publié (clé de l’admin retenue)', JSON.stringify(pinned.keys) === JSON.stringify([admin.myPub]), JSON.stringify(pinned.keys));
  await pop.waitForSelector('#redactionApply:not([hidden])');
  await pop.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 4);
  const theirs = await pop.evaluate(() => buildConfigExport([...EXPORT_PARTS]).then((c) => c.agencies));
  const key = (list) => JSON.stringify(list.map((a) => [a.id, a.builtin, a.name, a.url || '']).sort());
  check('bout en bout : agences du poste identiques à celles de l’admin', key(theirs) === key(adminAgencies), JSON.stringify({ theirs: key(theirs), adminAgencies: key(adminAgencies) }));
  await pop.close();

  console.log('erreurs', JSON.stringify(errs));
  if (logged.length) console.log('console', JSON.stringify(logged));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
