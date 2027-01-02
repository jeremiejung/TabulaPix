// Parcours guidé de la page Rédaction (redaction.html), la première fois. Nouvelle rédaction : Accueil, puis
// Rédaction · Contenu · Fichier · Équipe, dans cet ordre, au clavier ; carnet verrouillé ouvert à l'écran Rédaction ;
// reprise au même écran après un rechargement ; Retour et Suivant ; Contenu (parties, fiches de mon carnet, aperçu des
// Options de l'équipe) ; publication depuis l'écran Fichier (la fenêtre d'enregistrement dans le clic, avant toute
// écriture) ; Équipe (« C'est publié… », le message à copier, la sauvegarde de la clé) ; Terminer. Adjoint : Votre nom,
// Votre code (Copier), Ensuite, puis la récupération du fichier publié par l'admin, qui l'a ajouté.
// Le fichier passe par la doublure de redaction-file.js (addInitScript), comme dans redaction-admin.test.js.
const { launch, check, waitStorage } = require('./helpers');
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
    async readWritten(o) { calls.push(['readWritten', o]); return typeof globalThis.__inPlace === 'string' ? { ok: true, text: globalThis.__inPlace, name: 'Config photo.tabulapix', modified: 1 } /* le nom réel du fichier choisi (descripteur), jamais un nom écrit en dur */ : { ok: false, reason: 'none' }; },
    async forget(w) { calls.push(['forget', w]); if (w === 'write') globalThis.__inPlace = null; },
  };
  globalThis.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { globalThis.__copied.push(t); } }, configurable: true });
};

const PERSO = 'phrase du carnet personnel assez longue', BK = 'phrase de la sauvegarde de la clé';
const MINE = [
  { firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe.l@example.org', notes: 'Note personnelle de Zoé' },
  { firstName: 'Paul', lastName: 'Morvan', email: 'paul.m@example.org' },
];
const AGS = [{ id: 'custom-aaaa', name: 'Photothèque A', url: 'https://photos-a.example.org/s?q={q}' }];

(async () => {
  const errs = [], logged = [];
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); }); };
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const msgOf = (p, sel) => p.waitForFunction((s) => !['', 'Un instant…'].includes(document.querySelector(s).textContent), sel, { timeout: 30000 }).then(() => p.textContent(sel));
  const focused = (p) => p.evaluate(() => document.activeElement && document.activeElement.id);
  // Écran affiché et avancement : [libellé, état] (fait, en cours, à venir).
  const screen = (p) => p.evaluate(() => [...document.querySelectorAll('#guide .g-screen')].filter((s) => !s.hidden).map((s) => s.dataset.step).join(','));
  const prog = (p) => p.evaluate(() => (document.getElementById('gProg').hidden ? null : [...document.querySelectorAll('#gProg li')].map((li) => [li.firstChild.textContent,
    li.getAttribute('aria-current') === 'step' ? 'now' : li.classList.contains('done') ? 'done' : 'next'])));
  const at = (p, step) => p.waitForFunction((s) => !document.getElementById('guide').hidden && [...document.querySelectorAll('#guide .g-screen')].some((x) => !x.hidden && x.dataset.step === s), step, { timeout: 30000 });
  const setup = async () => {
    const L = await launch(EXT, { acceptDownloads: true, viewport: { width: 1100, height: 900 } });
    await L.sw.evaluate((ags) => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true,
      carnetLockMinutes: 240, customAgencies: ags })), AGS);
    L.store = (k) => L.sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
    const cp = await L.ctx.newPage();
    watch(cp);
    await cp.goto(`chrome-extension://${L.id}/carnet.html`);
    await cp.waitForFunction(() => typeof Carnet !== 'undefined');
    await cp.evaluate(async ([pass, people]) => { await Carnet.create(pass); for (const x of people) await Carnet.save(x); }, [PERSO, MINE]);
    L.cp = cp;
    L.open = async () => {
      const p = await L.ctx.newPage();
      watch(p);
      await p.addInitScript(DOUBLE);
      await p.goto(`chrome-extension://${L.id}/redaction.html`);
      await p.waitForFunction(() => document.body.dataset.ready === '1');
      return p;
    };
    return L;
  };

  // ===== Nouvelle rédaction =====
  const A = await setup();
  await A.cp.evaluate(() => Carnet.lock()); // carnet verrouillé : l'écran Rédaction le demandera
  let p = await A.open();
  await at(p, 'welcome');
  check('accueil : une phrase, deux choix, l’illustration (un seul pixel rouge), sans avancement ni rubriques',
    (await p.textContent('#gWelcomeTitle')) === 'Partagez vos agences et vos fiches avec votre équipe.'
    && (await p.textContent('#choiceNew strong')) === 'Lancer le partage' && (await p.textContent('#choiceJoin strong')) === 'Rejoindre les admins'
    && (await p.textContent('#choiceNew .help')) === 'Personne ne partage encore pour votre rédaction.'
    && (await p.textContent('#choiceJoin .help')) === 'Votre rédaction partage déjà : un admin vous ajoute.'
    && (await p.textContent('.g-receive')).replace(/\s+/g, ' ').trim() === 'Pour seulement recevoir la configuration : Options' /* \s compte aussi l'insécable */
    && (await prog(p)) === null && !(await visible(p, '#rubs')) && await p.evaluate(() => document.querySelectorAll('#gWelcome svg .g-red').length === 1)
    && await p.evaluate(() => document.getElementById('guide').classList.contains('pix-box')));
  check('accueil : pas de « Quitter le guide » avant la clé', !(await visible(p, '#guideQuit')));
  // Au clavier : Entrée sur « Première publication ».
  await p.focus('#choiceNew');
  await p.keyboard.press('Enter');
  await at(p, 'name');
  check('Rédaction : avancement en quatre étapes, « Rédaction » en cours', JSON.stringify(await prog(p)) === JSON.stringify([['Rédaction', 'now'], ['Contenu', 'next'], ['Fichier', 'next'], ['Équipe', 'next']]),
    JSON.stringify(await prog(p)));
  check('Rédaction, carnet verrouillé : sa phrase est demandée ici, les champs attendent ; le focus est dans le champ de la phrase',
    await visible(p, '#gUnlockPass') && !(await visible(p, '#nrName')) && !(await visible(p, '#createGo')) && (await focused(p)) === 'gUnlockPass'
    && (await p.textContent('#gGateText')) === "Vos droits d'admin sont rangés dans votre carnet de photographes. Déverrouillez-le.");
  await p.keyboard.type(PERSO);
  await p.keyboard.press('Enter');
  await p.waitForSelector('#gNameFields:not([hidden])', { timeout: 30000 });
  await p.waitForFunction(() => document.activeElement.id === 'nrName', null, { timeout: 15000 });
  check('Rédaction : carnet déverrouillé à sa place, le focus va au nom de la rédaction ; « Votre nom », et une phrase : visible par les autres admins seulement', await visible(p, '#nrLabel')
    && (await p.textContent('label[for="nrLabel"]')) === 'Votre nom' && (await p.textContent('#createFormTitle')) === 'Votre rédaction'
    && (await p.textContent('#gName .g-lead')) === 'Votre nom est visible par les autres admins seulement.'
    && (await p.getAttribute('#nrLabel', 'placeholder')) === 'Prénom Nom');
  // Reprise : fermer la page et revenir ramène au même écran.
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await at(p, 'name');
  check('rechargement avant la clé : le guide reprend à l’écran Rédaction (redactionGuide, rien de secret)', await visible(p, '#nrName')
    && JSON.stringify(await A.store('redactionGuide')) === JSON.stringify({ path: 'new', step: 'name' }));
  await p.focus('#nrName');
  await p.keyboard.type('Service photo — Exemple');
  await p.keyboard.press('Tab');
  await p.keyboard.type('Camille Martin');
  await p.keyboard.press('Enter');
  const made = await waitStorage(A.sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await at(p, 'content');
  check('Suivant (Entrée) : la clé est créée, le guide passe à Contenu (redactionAdmin.guide), redactionGuide retiré',
    made.guide && made.guide.step === 'content' && made.fresh === true && (await A.store('redactionGuide')) === undefined
    && JSON.stringify(await prog(p)) === JSON.stringify([['Rédaction', 'done'], ['Contenu', 'now'], ['Fichier', 'next'], ['Équipe', 'next']]), JSON.stringify(made.guide));
  check('avancement : l’étape faite le dit aux lecteurs d’écran', (await p.textContent('#gProg li.done')).includes('(fait)'));
  check('Contenu : « Quitter le guide » proposé une fois la clé créée', await visible(p, '#guideQuit'));
  // Contenu : la liste des parties (celle de Configuration), l'aperçu des Options d'un ou une iconographe.
  const content = await p.evaluate(() => ({ title: document.querySelector('#gContent .g-title').textContent, parts: [...document.querySelectorAll('#gParts input')].map((b) => b.value),
    inGuide: document.getElementById('partList').closest('#gContent') !== null, mini: document.getElementById('gMini').innerText, role: document.getElementById('gMini').getAttribute('role') }));
  check('Contenu : « Ce que l’équipe reçoit », les parties avec leurs comptes (la liste de Configuration, prêtée au guide) ; dossiers et sélections vides : une ligne « Rien à partager »',
    content.title === "Ce que l'équipe reçoit" && content.inGuide && JSON.stringify(content.parts) === JSON.stringify(['agencies', 'settings'])
    && (await p.textContent('#gParts .adm-parts-none')) === 'Aucun dossier ni aucune sélection à partager.'
    && (await p.textContent('#gParts input[value="agencies"] + span .help')) === '1 ajoutée ou modifiée', JSON.stringify(content));
  check('Contenu : Réglages nomme ce que la partie contient, valeurs par défaut comprises, comme l’aperçu (sans options des sites quand aucune n’est réglée)',
    /^Langue\s: français · Groupes\sd'onglets\s: désactivés · Délai\spour\sannuler\s: \d+\ss$/.test(await p.textContent('#gParts input[value="settings"] + span .help'))
    && /Langue\s: français · Groupes\sd'onglets\s: désactivés/.test(await p.textContent('#gMini')), await p.textContent('#gParts input[value="settings"] + span .help'));
  check('Contenu : sous l’aperçu, « Les réglages arrivent décochés : chaque personne choisit de les prendre. »', (await p.textContent('.g-mini-note')) === 'Les réglages arrivent décochés : chaque personne choisit de les prendre.');
  check('Contenu : aperçu inerte des Options de l’équipe, « ✓ Relié à « … » » et « Nouveautés de votre rédaction »', content.role === 'img'
    && content.mini.includes('✓ Relié à « Service photo — Exemple »') && content.mini.includes('Nouveautés de votre rédaction') && content.mini.includes('Agences')
    && !(await p.$('#gMini button, #gMini input')), content.mini);
  const dlg = await p.evaluate(() => [...document.querySelectorAll('#gMini .g-mini-dialog .g-mini-row')].map((r) => [r.querySelector('strong').textContent, r.querySelector('.g-mini-box').classList.contains('on')]));
  check('aperçu : dans l’ordre des cases (Agences, puis Réglages décochés par défaut), sans ligne « Sans changement »', JSON.stringify(dlg) === JSON.stringify([['Agences', true], ['Réglages', false]])
    && !(await p.textContent('#gMini')).includes('Sans changement'), JSON.stringify(dlg));
  await p.uncheck('#gParts input[value="agencies"]');
  check('aperçu : il suit les cases (Agences décochée, plus dans l’aperçu)', !(await p.textContent('#gMini')).includes('Agences'));
  await p.check('#gParts input[value="agencies"]');
  // Les fiches de mon carnet : une question, « Inclure mes notes » (décochée), Importer mon carnet ou Plus tard.
  check('Contenu : « Partager aussi les 2 fiches de votre carnet ? », « Inclure mes notes » décochée, sans avertissement', await visible(p, '#gBookOffer')
    && (await p.textContent('#gBookAsk')) === 'Partager aussi les 2 fiches de votre carnet ?' && !(await p.isChecked('#gBookNotes')) && !(await visible(p, '#gBookNotesWarn')), await p.textContent('#gBookAsk'));
  await p.check('#gBookNotes');
  check('« Inclure mes notes » cochée : « Vos notes partent aussi : toute l’équipe les lira. »', await visible(p, '#gBookNotesWarn')
    && (await p.textContent('#gBookNotesWarn')) === "Vos notes partent aussi : toute l'équipe les lira.");
  await p.uncheck('#gBookNotes');
  check('décochée de nouveau : l’avertissement part', !(await visible(p, '#gBookNotesWarn')));
  check('la question a sa réponse : « Oui, les partager » / « Plus tard »', (await p.textContent('#gBookGo')) === 'Oui, les partager' && (await p.textContent('#gBookLater')) === 'Plus tard');
  check('« Inclure mes notes » : une cible de 24 px au moins', await p.evaluate(() => document.querySelector('.g-notes').getBoundingClientRect().height >= 24));
  // « Plus tard » : la question se tait sur cet écran, et revient dès qu'on y revient (Retour puis Suivant), rien n'est gardé.
  await p.click('#gBookLater');
  check('Plus tard : la question part', !(await visible(p, '#gBookOffer')));
  await p.click('#gContentBack');
  await at(p, 'name');
  await p.click('#createGo');
  await at(p, 'content');
  check('Plus tard, puis Retour et Suivant : la question revient', await visible(p, '#gBookOffer') && !('bookLater' in (await A.store('redactionAdmin')).guide));
  await p.click('#gBookLater');
  await p.reload(); await p.waitForFunction(() => document.body.dataset.ready === '1');
  await at(p, 'content');
  check('Plus tard, puis page rechargée : la question revient', await visible(p, '#gBookOffer'));
  await p.click('#gBookGo');
  await p.waitForFunction(() => document.querySelectorAll('#gParts input').length === 3, null, { timeout: 15000 });
  check('Oui, les partager : 2 fiches dans le carnet de la rédaction, sans les notes personnelles ; la partie et l’aperçu suivent, la question part',
    (await msgOf(p, '#gBookMsg')).startsWith('✓ 2 fiches ajoutées') && !(await visible(p, '#gBookOffer')) && (await p.textContent('#gMini')).includes('Fiches de la rédaction')
    && await p.evaluate(() => Carnet.adminGet().then((s) => s.book.people.length === 2 && s.book.people.every((x) => !x.notes))));
  // On revient sur sa décision : Carnet décoché, les fiches ajoutées depuis mon carnet partent, la question revient (notes comprises).
  await p.uncheck('#gParts input[value="carnet"]');
  await p.waitForSelector('#gBookOffer:not([hidden])', { timeout: 15000 });
  check('Carnet décoché avant le premier partage : fiches retirées, la question revient avec « Inclure mes notes »', (await msgOf(p, '#gBookMsg')) === "Fiches retirées\u00a0: rien n'est partagé pour l'instant. Vous pouvez refaire le choix."
    && await visible(p, '#gBookNotes') && await p.evaluate(() => Carnet.adminGet().then((s) => s.book.people.length === 0)), await msgOf(p, '#gBookMsg'));
  await p.check('#gBookNotes');
  await p.click('#gBookGo');
  await p.waitForFunction(() => document.querySelectorAll('#gParts input').length === 3, null, { timeout: 15000 });
  check('nouveau choix, notes comprises : 2 fiches, la partie Carnet revient cochée', await p.isChecked('#gParts input[value="carnet"]')
    && await p.evaluate(() => Carnet.adminGet().then((s) => s.book.people.length === 2)));
  // Retour : l'écran Rédaction, ses champs remplis ; un nom corrigé ne crée pas d'autre clé.
  await p.click('#gContentBack');
  await at(p, 'name');
  check('Retour depuis Contenu : Rédaction, champs remplis, pas de retour à l’accueil (la clé existe)', (await p.inputValue('#nrName')) === 'Service photo — Exemple'
    && (await p.inputValue('#nrLabel')) === 'Camille Martin' && !(await visible(p, '#createBack')) && (await A.store('redactionAdmin')).guide.step === 'name');
  await p.fill('#nrName', 'Service photo — Exemple 2');
  await p.click('#createGo');
  await at(p, 'content');
  const renamed = await A.store('redactionAdmin');
  check('Suivant après Retour : le nom est corrigé, même clé, le guide revient à Contenu', renamed.newsroom.name === 'Service photo — Exemple 2' && renamed.myPub === made.myPub
    && renamed.keys.length === 1 && renamed.guide.step === 'content');
  // Reprise après la clé.
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await at(p, 'content');
  check('rechargement après la clé : le guide reprend à Contenu, sans rubriques', !(await visible(p, '#rubs')) && !(await visible(p, '#adminView')));
  await p.click('#gContentGo');
  await at(p, 'file');
  check('Fichier : une phrase (Publier ouvre une fenêtre), « Où se trouve le dossier partagé (facultatif) », l’aide (Chrome ne donne pas le chemin), un exemple neutre, Publier (le seul bouton à pixels)',
    (await p.textContent('#gFileLead')) === "Partager ouvre une fenêtre\u00a0: choisissez un dossier que toute l'équipe peut ouvrir. Le fichier y est créé."
    && (await p.textContent('label[for="gPlace"]')) === 'Où se trouve le dossier partagé (facultatif)' && (await p.textContent('#gPlaceHelp')) === 'Chrome ne donne pas le chemin du dossier : écrivez-le une fois, il est retenu.'
    && (await p.getAttribute('#gPlace', 'placeholder')) === 'Ex. Réseau › Photo'
    && (await p.textContent('#gPublish')) === 'Partager' && (await focused(p)) === 'gPlace'
    && await p.evaluate(() => [...document.querySelectorAll('.pix-go')].filter((b) => b.checkVisibility()).length === 1));
  await p.keyboard.type('Lecteur P: › Photo › TabulaPix');
  await p.evaluate(() => { __calls.length = 0; });
  await p.keyboard.press('Enter'); // Publier
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 30000 });
  await at(p, 'team');
  const order = await p.evaluate(() => __calls.map((c) => c[0]));
  const written = await p.evaluate(() => (__calls.find((c) => c[0] === 'write') || [])[1]);
  const relu = await p.evaluate((text) => { const r = redactionRead(text); return r.ok ? { v: r.payload.version, parts: Object.keys(r.payload.config), carnet: Boolean(r.payload.carnet) } : r; }, written);
  check('Publier (écran Fichier) : la fenêtre d’enregistrement d’abord (dans le clic), puis une seule écriture, version 1 signée avec le carnet de la rédaction',
    order.indexOf('pickSave') >= 0 && order.indexOf('pickSave') < order.indexOf('write') && order.filter((c) => c === 'write').length === 1 && relu.v === 1 && relu.carnet,
    JSON.stringify({ order, relu }));
  const after = await A.store('redactionAdmin');
  check('Publier : l’emplacement gardé pour le message, le guide passe à Équipe', after.teamPlace === 'Lecteur P: › Photo › TabulaPix' && after.guide.step === 'team');
  const team = await p.evaluate(() => ({ title: document.querySelector('#gTeam .g-title').textContent, text: document.getElementById('gTeamText').textContent }));
  const invite = await p.evaluate(() => document.getElementById('inviteCode').textContent.trim());
  check('Équipe : « C’est publié. Envoyez ce message à l’équipe. », le message avec le code d’invitation et l’emplacement', team.title === "C'est partagé. Envoyez ce message à l'équipe."
    && team.text.includes(invite) && team.text.includes('Config photo.tabulapix, dans Lecteur P: › Photo › TabulaPix.') && !/version \d/.test(team.text.split('\n')[0]) && invite.startsWith('TabulaPix-redaction:1:')
    && JSON.stringify(await prog(p)) === JSON.stringify([['Rédaction', 'done'], ['Contenu', 'done'], ['Fichier', 'done'], ['Équipe', 'now']]) && !(await visible(p, '#guideQuit')), JSON.stringify(team));
  await p.click('#gCopy');
  check('Copier le message : copié tel qu’affiché, « ✓ Message copié. », l’invitation notée', (await msgOf(p, '#gCopyMsg')) === '✓ Message copié.'
    && await p.evaluate((text) => __copied.at(-1) === text, team.text));
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.firstSteps && v.firstSteps.invite === true);
  // Sauvegarder la clé : la dernière étape conseillée, la boîte de Clé et équipe prêtée ici.
  check('Équipe : « Dernière étape conseillée : sauvegarder vos droits d’admin »', (await p.textContent('#gTeam .g-last-title')) === 'Dernière étape conseillée : sauvegarder vos droits d\'admin'
    && !(await visible(p, '#gBackupState')));
  check('Équipe : « Copier le message » est l’action principale (à pixels)', await p.evaluate(() => document.getElementById('gCopy').classList.contains('pix-go')
    && [...document.querySelectorAll('#gTeam .pix-go')].filter((b) => b.checkVisibility()).length === 1));
  await p.click('#gBackup');
  await p.waitForSelector('#gBackupSlot #backupBox:not([hidden])');
  check('boîte de sauvegarde ouverte : « Copier le message » redevient secondaire, « Télécharger la sauvegarde » est le seul bouton à pixels',
    await p.evaluate(() => !document.getElementById('gCopy').classList.contains('pix-go') && document.getElementById('gCopy').classList.contains('secondary')
      && document.getElementById('backupGo').classList.contains('pix-go') && [...document.querySelectorAll('#gTeam .pix-go')].filter((b) => b.checkVisibility()).length === 1));
  await p.check('#bkModeOther'); await p.fill('#bkPass1', BK); await p.fill('#bkPass2', BK);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#backupGo')]);
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.backupAt > 0);
  await p.waitForSelector('#gBackupState:not([hidden])');
  check('sauvegarde depuis le guide : fichier de clé téléchargé, état « ✓ Sauvegarde faite le … », focus revenu au bouton', dl.suggestedFilename() === 'tabulapix-cle-redaction.json'
    && (await p.textContent('#gBackupState')).startsWith('✓ Sauvegarde faite le') && (await focused(p)) === 'gBackup');
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await at(p, 'team');
  check('rechargement : le guide reprend à Équipe, avec le message', (await p.textContent('#gTeamText')).includes(invite));
  await p.click('#gFinish');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  const done = await A.store('redactionAdmin');
  check('Terminer : la page en rubriques (Publication), le message à transmettre, sans Premiers pas (redactionAdmin.guide.done)', done.guide && done.guide.done === true
    && await visible(p, '#pubDone') && !(await visible(p, '#firstSteps')) && !(await visible(p, '#guide')) && (await focused(p)) === 'publishBtn');
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#adminView:not([hidden])');
  check('rechargement après Terminer : la page en rubriques, plus de guide', !(await visible(p, '#guide')) && !(await visible(p, '#firstSteps')));

  // ===== Adjoint =====
  const D = await setup();
  let q = await D.open();
  await at(q, 'welcome');
  await q.click('#choiceJoin');
  await at(q, 'name');
  check('nouvel admin : « Devenir admin », son nom seul, trois étapes', !(await visible(q, '#nrName')) && await visible(q, '#nrLabel')
    && (await q.textContent('#createFormTitle')) === 'Devenir admin'
    && JSON.stringify(await prog(q)) === JSON.stringify([['Votre nom', 'now'], ['Votre code', 'next'], ['Ensuite', 'next']]));
  await q.fill('#nrLabel', 'Zoé Laurentin');
  await q.click('#createGo');
  const dep = await waitStorage(D.sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await at(q, 'code');
  const code = (await q.textContent('#gCodeText')).trim();
  check('Votre code : « Envoyez ce code à l’admin de votre rédaction », le code d’admin en grand (le nom en clair, sans %C3%A9), Copier (le bouton à pixels)', dep.joining === true && dep.guide.step === 'code'
    && (await q.textContent('#gCode .g-title')) === "Envoyez ce code à l'admin de votre rédaction" && code === `TabulaPix-admin:1:${dep.myPub}:Zoé Laurentin`
    && (await q.textContent('#gCodeCopy')) === 'Copier' && await q.evaluate(() => document.getElementById('gCodeCopy').classList.contains('pix-go')));
  await q.click('#gCodeCopy');
  check('Copier : « ✓ Code d’admin copié. », le code encodé (celui que lit « Ajouter un admin »)', (await msgOf(q, '#gCodeMsg')) === "✓ Code d'admin copié."
    && await q.evaluate((pub) => __copied.at(-1) === `TabulaPix-admin:1:${pub}:Zo%C3%A9%20Laurentin`, dep.myPub));
  await q.click('#gCodeGo');
  await at(q, 'wait');
  check('En attente d’ajout : ce qui se passe (l’admin ajoute le code et publie ; quand il ou elle prévient, le fichier), « Choisir le fichier de la rédaction… » en secondaire',
    (await q.textContent('#gWait .g-title')) === "En attente d'ajout"
    && (await q.textContent('#gWait .g-next-list li:first-child')) === "L'admin de votre rédaction ajoute votre code, puis partage."
    && (await q.textContent('#gWait .g-next-list li:last-child')) === 'Quand il ou elle vous prévient, choisissez le fichier de la rédaction dans le dossier partagé.'
    && (await q.textContent('#gTake')) === 'Choisir le fichier de la rédaction…' && await q.evaluate(() => document.getElementById('gTake').classList.contains('secondary'))
    && JSON.stringify(await prog(q)) === JSON.stringify([['Votre nom', 'done'], ['Votre code', 'done'], ['Ensuite', 'now']]));
  await q.reload();
  await q.waitForFunction(() => document.body.dataset.ready === '1');
  await at(q, 'wait');
  check('nouvel admin, rechargement : le guide reprend à « En attente d’ajout »', (await q.textContent('#gWait .g-title')) === "En attente d'ajout"
    && JSON.stringify(await prog(q)) === JSON.stringify([['Votre nom', 'done'], ['Votre code', 'done'], ['Ensuite', 'now']]));
  await q.click('#gWaitBack');
  await at(q, 'code');
  await q.click('#gCodeGo');
  await at(q, 'wait');
  // Fenêtre de fichier annulée : le guide reste.
  await q.evaluate(() => { __pickText = null; });
  await q.click('#gTake');
  await q.waitForFunction(() => __calls.some((c) => c[0] === 'pickText'));
  check('Récupérer…, fenêtre annulée : le guide reste à Ensuite', (await screen(q)) === 'wait' && !(await visible(q, '#adminView')));
  // Chez l'admin : rien de nouveau à partager (« Publier… » en secondaire), puis le code ajouté (compté), puis une publication.
  await p.waitForFunction(() => /rien de nouveau à partager/.test(document.getElementById('pubState').textContent));
  check('rien de nouveau à partager : « Publier… » reste, en bouton secondaire (sans pixels)', await p.evaluate(() => { const b = document.getElementById('publishBtn');
    return b.checkVisibility() && b.classList.contains('secondary') && !b.classList.contains('pix-go'); }));
  await p.click('#rubs a[data-rub="equipe"]');
  await p.click('#addAdminOpen');
  await p.fill('#addAdminCode', `tabulapix-admin:${dep.myPub}:Zo%C3%A9%20Laurentin`); // l'ancienne forme du code (avant « TabulaPix-admin:1: ») : toujours acceptée
  await p.click('#addAdminGo');
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.keys.length === 2);
  check('admin ajouté : nom en clair dans la liste', (await p.textContent('#adminList')).includes('Zoé Laurentin'));
  await p.click('#rubs a[data-rub="partage"]');
  await p.waitForFunction(() => /1 changement à partager/.test(document.getElementById('pubState').textContent));
  check('admin ajouté : compté comme changement à partager (ligne d’édition, point sur Publication, « Publier… » redevient l’action principale)',
    await p.evaluate(() => !document.querySelector('#rubs a[data-rub="partage"] .rub-dot').hidden && document.getElementById('publishBtn').classList.contains('pix-go')));
  await p.evaluate((t) => { __inPlace = t; }, written); // le fichier publié en place (la doublure repart de zéro au rechargement)
  await p.click('#publishBtn');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  check('résumé de la publication : « + 1 admin : Zoé Laurentin »', (await p.textContent('#pubSummary')).includes('+ 1 admin : Zoé Laurentin')
    && !(await visible(p, '#pubSummaryNone')), await p.textContent('#pubSummary'));
  await p.click('#publishGo');
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.lastPublished === 2, { timeout: 30000 });
  const v2 = await p.evaluate(() => __calls.filter((c) => c[0] === 'write').at(-1)[1]);
  // L'adjoint récupère : le fichier choisi dans le clic, la page en rubriques, le code d'invitation demandé.
  await q.evaluate((t) => { __pickText = t; }, v2);
  await q.click('#gTake');
  await q.waitForSelector('#takeBox:not([hidden])', { timeout: 30000 });
  check('Récupérer… : le guide se termine, la récupération continue sous la ligne d’édition (code d’invitation demandé)', !(await visible(q, '#guide'))
    && await visible(q, '#takeCode') && (await D.store('redactionAdmin')).guide.done === true);
  await q.fill('#takeCode', invite);
  await q.click('#takeGo');
  const joined = await waitStorage(D.sw, 'redactionAdmin', (v) => !v.joining && v.lastPublished === 2, { timeout: 30000 });
  check('adjoint : la rédaction est rejointe (version 2, même rédaction), sans Premiers pas', joined.newsroom.id === done.newsroom.id && !(await visible(q, '#firstSteps')));

  console.log('erreurs', JSON.stringify(errs));
  if (logged.length) console.log('console', JSON.stringify(logged));
  await A.ctx.close();
  await D.ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
