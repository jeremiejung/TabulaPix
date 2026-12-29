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
    async readWritten(o) { calls.push(['readWritten', o]); return typeof globalThis.__inPlace === 'string' ? { ok: true, text: globalThis.__inPlace, name: 'tabulapix-redaction.tabulapix', modified: 1 } : { ok: false, reason: 'none' }; },
    async forget(w) { calls.push(['forget', w]); if (w === 'write') globalThis.__inPlace = null; },
  };
  globalThis.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { globalThis.__copied.push(t); } }, configurable: true });
};

const PERSO = 'phrase du carnet personnel assez longue', BK = 'phrase de la sauvegarde de la clé';
const MINE = [
  { firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe.l@example.org' },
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
  check('accueil : une phrase, deux choix, l’illustration (un seul pixel rouge), sans avancement ni rubriques',
    (await p.textContent('#gWelcomeTitle')) === 'Partagez vos agences et vos fiches avec votre équipe.'
    && (await p.textContent('#choiceNew strong')) === 'Ma rédaction commence' && (await p.textContent('#choiceJoin strong')) === 'Je rejoins une rédaction'
    && (await prog(p)) === null && !(await visible(p, '#rubs')) && await p.evaluate(() => document.querySelectorAll('#gWelcome svg .g-red').length === 1)
    && await p.evaluate(() => document.getElementById('guide').classList.contains('pix-box')));
  check('accueil : pas de « Quitter le guide » avant la clé', !(await visible(p, '#guideQuit')));
  // Au clavier : Entrée sur « Ma rédaction commence ».
  await p.focus('#choiceNew');
  await p.keyboard.press('Enter');
  await at(p, 'name');
  check('Rédaction : avancement en quatre étapes, « Rédaction » en cours', JSON.stringify(await prog(p)) === JSON.stringify([['Rédaction', 'now'], ['Contenu', 'next'], ['Fichier', 'next'], ['Équipe', 'next']]),
    JSON.stringify(await prog(p)));
  check('Rédaction, carnet verrouillé : sa phrase est demandée ici, les champs attendent ; le focus est dans le champ de la phrase',
    await visible(p, '#gUnlockPass') && !(await visible(p, '#nrName')) && !(await visible(p, '#createGo')) && (await focused(p)) === 'gUnlockPass'
    && (await p.textContent('#gGateText')) === 'La clé de la rédaction se range dans votre carnet. Déverrouillez-le.');
  await p.keyboard.type(PERSO);
  await p.keyboard.press('Enter');
  await p.waitForSelector('#gNameFields:not([hidden])', { timeout: 30000 });
  await p.waitForFunction(() => document.activeElement.id === 'nrName', null, { timeout: 15000 });
  check('Rédaction : carnet déverrouillé à sa place, le focus va au nom de la rédaction ; « Votre nom (vu par les autres admins) »', await visible(p, '#nrLabel')
    && (await p.textContent('label[for="nrLabel"]')) === 'Votre nom (vu par les autres admins)' && (await p.textContent('#createFormTitle')) === 'Votre rédaction');
  // Reprise : fermer la page et revenir ramène au même écran.
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await at(p, 'name');
  check('rechargement avant la clé : le guide reprend à l’écran Rédaction (redactionGuide, rien de secret)', await visible(p, '#nrName')
    && JSON.stringify(await A.store('redactionGuide')) === JSON.stringify({ path: 'new', step: 'name' }));
  await p.focus('#nrName');
  await p.keyboard.type('Service photo — Exemple');
  await p.keyboard.press('Tab');
  await p.keyboard.type('Cheffe photo');
  await p.keyboard.press('Enter');
  const made = await waitStorage(A.sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await at(p, 'content');
  check('Suivant (Entrée) : la clé est créée, le guide passe à Contenu (redactionAdmin.guide), redactionGuide retiré',
    made.guide && made.guide.step === 'content' && made.fresh === true && (await A.store('redactionGuide')) === undefined
    && JSON.stringify(await prog(p)) === JSON.stringify([['Rédaction', 'done'], ['Contenu', 'now'], ['Fichier', 'next'], ['Équipe', 'next']]), JSON.stringify(made.guide));
  check('avancement : l’étape faite le dit aux lecteurs d’écran', (await p.textContent('#gProg li.done')).includes('(fait)'));
  check('Contenu : « Quitter le guide » proposé une fois la clé créée', await visible(p, '#guideQuit'));
  // Contenu : la liste des parties (celle de Configuration), l'aperçu des Options d'un ou une iconographe.
  const content = await p.evaluate(() => ({ title: document.querySelector('#gContent .g-title').textContent, parts: [...document.querySelectorAll('#gParts input')].map((b) => b.value),
    inGuide: document.getElementById('partList').closest('#gContent') !== null, mini: document.getElementById('gMini').innerText, role: document.getElementById('gMini').getAttribute('role') }));
  check('Contenu : « Ce que l’équipe reçoit », les parties avec leurs comptes (la liste de Configuration, prêtée au guide)', content.title === "Ce que l'équipe reçoit" && content.inGuide
    && JSON.stringify(content.parts) === JSON.stringify(['settings', 'agencies', 'folders', 'selections']), JSON.stringify(content));
  check('Contenu : aperçu inerte des Options de l’équipe, « Relié à « … » ✓ » et « Nouveautés de votre rédaction »', content.role === 'img'
    && content.mini.includes('Relié à « Service photo — Exemple » ✓') && content.mini.includes('Nouveautés de votre rédaction') && content.mini.includes('Agences')
    && !(await p.$('#gMini button, #gMini input')), content.mini);
  const dlg = await p.evaluate(() => [...document.querySelectorAll('#gMini .g-mini-dialog .g-mini-row')].map((r) => [r.querySelector('strong').textContent, r.querySelector('.g-mini-box').classList.contains('on')]));
  check('aperçu : comme la fenêtre des Options (Agences, puis Réglages décochés par défaut)', JSON.stringify(dlg) === JSON.stringify([['Agences', true], ['Réglages', false]]), JSON.stringify(dlg));
  await p.uncheck('#gParts input[value="agencies"]');
  check('aperçu : il suit les cases (Agences décochée, plus dans l’aperçu)', !(await p.textContent('#gMini')).includes('Agences'));
  await p.check('#gParts input[value="agencies"]');
  // Les fiches de mon carnet : une question, Importer mon carnet ou Plus tard.
  check('Contenu : « Partager aussi les 2 fiches de votre carnet ? Notes comprises. »', await visible(p, '#gBookOffer')
    && (await p.textContent('#gBookAsk')) === 'Partager aussi les 2 fiches de votre carnet ? Notes comprises.', await p.textContent('#gBookAsk'));
  await p.click('#gBookGo');
  await p.waitForFunction(() => document.querySelectorAll('#gParts input').length === 5, null, { timeout: 15000 });
  check('Importer mon carnet : 2 fiches dans le carnet de la rédaction, la partie et l’aperçu suivent, la question part',
    (await msgOf(p, '#gBookMsg')).startsWith('2 fiches ajoutées') && !(await visible(p, '#gBookOffer')) && (await p.textContent('#gMini')).includes('Carnet')
    && await p.evaluate(() => Carnet.adminGet().then((s) => s.book.people.length === 2)));
  // Retour : l'écran Rédaction, ses champs remplis ; un nom corrigé ne crée pas d'autre clé.
  await p.click('#gContentBack');
  await at(p, 'name');
  check('Retour depuis Contenu : Rédaction, champs remplis, pas de retour à l’accueil (la clé existe)', (await p.inputValue('#nrName')) === 'Service photo — Exemple'
    && (await p.inputValue('#nrLabel')) === 'Cheffe photo' && !(await visible(p, '#createBack')) && (await A.store('redactionAdmin')).guide.step === 'name');
  await p.fill('#nrName', 'Service photo — Exemple 2');
  await p.click('#createGo');
  await at(p, 'content');
  const renamed = await A.store('redactionAdmin');
  check('Suivant après Retour : le nom est corrigé, même clé, le guide revient à Contenu', renamed.newsroom.name === 'Service photo — Exemple 2' && renamed.myPub === made.myPub
    && renamed.keys.length === 1 && renamed.guide.step === 'content');
  // Reprise après la clé.
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await at(p, 'content');
  check('rechargement après la clé : le guide reprend à Contenu, sans rubriques', !(await visible(p, '#rubs')) && !(await visible(p, '#adminView')));
  await p.click('#gContentGo');
  await at(p, 'file');
  check('Fichier : une phrase, « Emplacement pour l’équipe », Publier (le seul bouton à pixels)', (await p.textContent('#gFileLead')) === "Choisissez un dossier que toute l'équipe peut ouvrir."
    && (await p.textContent('label[for="gPlace"]')) === "Emplacement pour l'équipe" && (await p.textContent('#gPublish')) === 'Publier' && (await focused(p)) === 'gPlace'
    && await p.evaluate(() => [...document.querySelectorAll('.pix-go')].filter((b) => b.checkVisibility()).length === 1));
  await p.keyboard.type('Lecteur P: › Photo › TabulaPix');
  await p.evaluate(() => { __calls.length = 0; });
  await p.keyboard.press('Enter'); // Publier
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 30000 });
  await at(p, 'team');
  const order = await p.evaluate(() => __calls.map((c) => c[0]));
  const written = await p.evaluate(() => (__calls.find((c) => c[0] === 'write') || [])[1]);
  const relu = await p.evaluate((text) => { const r = redactionRead(text); return r.ok ? { v: r.payload.version, parts: Object.keys(r.payload.config), carnet: Boolean(r.payload.carnet) } : r; }, written);
  check('Publier (écran Fichier) : la fenêtre d’enregistrement d’abord (dans le clic), puis une seule écriture, version 1 signée avec le carnet de la rédaction',
    order.indexOf('pickSave') >= 0 && order.indexOf('pickSave') < order.indexOf('write') && order.filter((c) => c === 'write').length === 1 && relu.v === 1 && relu.carnet,
    JSON.stringify({ order, relu }));
  const after = await A.store('redactionAdmin');
  check('Publier : l’emplacement gardé pour le message, le guide passe à Équipe', after.teamPlace === 'Lecteur P: › Photo › TabulaPix' && after.guide.step === 'team');
  const team = await p.evaluate(() => ({ title: document.querySelector('#gTeam .g-title').textContent, text: document.getElementById('gTeamText').textContent }));
  const invite = await p.evaluate(() => document.getElementById('inviteCode').textContent.trim());
  check('Équipe : « C’est publié. Votre équipe peut se relier. », le message avec le code d’invitation et l’emplacement', team.title === "C'est publié. Votre équipe peut se relier."
    && team.text.includes(invite) && team.text.includes('dans Lecteur P: › Photo › TabulaPix.') && invite.startsWith('TabulaPix-redaction:1:')
    && JSON.stringify(await prog(p)) === JSON.stringify([['Rédaction', 'done'], ['Contenu', 'done'], ['Fichier', 'done'], ['Équipe', 'now']]) && !(await visible(p, '#guideQuit')), JSON.stringify(team));
  await p.click('#gCopy');
  check('Copier le message : copié tel qu’affiché, « ✓ Message copié. », l’invitation notée', (await msgOf(p, '#gCopyMsg')) === '✓ Message copié.'
    && await p.evaluate((text) => __copied.at(-1) === text, team.text));
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.firstSteps && v.firstSteps.invite === true);
  // Sauvegarder la clé : la dernière étape conseillée, la boîte de Clé et équipe prêtée ici.
  check('Équipe : « Dernière étape conseillée : sauvegarder la clé »', (await p.textContent('#gTeam .g-last-title')) === 'Dernière étape conseillée : sauvegarder la clé'
    && !(await visible(p, '#gBackupState')));
  await p.click('#gBackup');
  await p.waitForSelector('#gBackupSlot #backupBox:not([hidden])');
  await p.fill('#bkPass1', BK); await p.fill('#bkPass2', BK);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#backupGo')]);
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.backupAt > 0);
  await p.waitForSelector('#gBackupState:not([hidden])');
  check('sauvegarde depuis le guide : fichier de clé téléchargé, état « ✓ Sauvegarde faite le … », focus revenu au bouton', dl.suggestedFilename() === 'tabulapix-cle-redaction.json'
    && (await p.textContent('#gBackupState')).startsWith('✓ Sauvegarde faite le') && (await focused(p)) === 'gBackup');
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await at(p, 'team');
  check('rechargement : le guide reprend à Équipe, avec le message', (await p.textContent('#gTeamText')).includes(invite));
  await p.click('#gFinish');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  const done = await A.store('redactionAdmin');
  check('Terminer : la page en rubriques (Publication), le message à transmettre, sans Premiers pas (redactionAdmin.guide.done)', done.guide && done.guide.done === true
    && await visible(p, '#pubDone') && !(await visible(p, '#firstSteps')) && !(await visible(p, '#guide')) && (await focused(p)) === 'publishBtn');
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready === '1');
  await p.waitForSelector('#adminView:not([hidden])');
  check('rechargement après Terminer : la page en rubriques, plus de guide', !(await visible(p, '#guide')) && !(await visible(p, '#firstSteps')));

  // ===== Adjoint =====
  const D = await setup();
  let q = await D.open();
  await at(q, 'welcome');
  await q.click('#choiceJoin');
  await at(q, 'name');
  check('adjoint : « Rejoindre une rédaction », son nom seul, trois étapes', !(await visible(q, '#nrName')) && await visible(q, '#nrLabel')
    && JSON.stringify(await prog(q)) === JSON.stringify([['Votre nom', 'now'], ['Votre code', 'next'], ['Ensuite', 'next']]));
  await q.fill('#nrLabel', 'Adjointe photo');
  await q.click('#createGo');
  const dep = await waitStorage(D.sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await at(q, 'code');
  const code = (await q.textContent('#gCodeText')).trim();
  check('Votre code : « Envoyez ce code à votre chef ou cheffe photo », le code d’admin en grand, Copier (le bouton à pixels)', dep.joining === true && dep.guide.step === 'code'
    && (await q.textContent('#gCode .g-title')) === 'Envoyez ce code à votre chef ou cheffe photo' && code.startsWith('tabulapix-admin:')
    && (await q.textContent('#gCodeCopy')) === 'Copier' && await q.evaluate(() => document.getElementById('gCodeCopy').classList.contains('pix-go')));
  await q.click('#gCodeCopy');
  check('Copier : « ✓ Code d’admin copié. »', (await msgOf(q, '#gCodeMsg')) === "✓ Code d'admin copié." && await q.evaluate((c) => __copied.at(-1) === c, code));
  await q.click('#gCodeGo');
  await at(q, 'wait');
  check('Ensuite : ce qui se passe (un admin ajoute le code et publie ; puis la récupération), « Récupérer la dernière version… »',
    (await q.textContent('#gWait .g-next-list')).includes('ajoute votre code, puis publie') && (await q.textContent('#gTake')) === 'Récupérer la dernière version…'
    && JSON.stringify(await prog(q)) === JSON.stringify([['Votre nom', 'done'], ['Votre code', 'done'], ['Ensuite', 'now']]));
  await q.reload();
  await q.waitForFunction(() => document.body.dataset.ready === '1');
  await at(q, 'wait');
  check('adjoint, rechargement : le guide reprend à Ensuite', true);
  await q.click('#gWaitBack');
  await at(q, 'code');
  await q.click('#gCodeGo');
  await at(q, 'wait');
  // Fenêtre de fichier annulée : le guide reste.
  await q.evaluate(() => { __pickText = null; });
  await q.click('#gTake');
  await q.waitForFunction(() => __calls.some((c) => c[0] === 'pickText'));
  check('Récupérer…, fenêtre annulée : le guide reste à Ensuite', (await screen(q)) === 'wait' && !(await visible(q, '#adminView')));
  // Chez l'admin : le code ajouté, puis une publication.
  await p.click('#rubs a[data-rub="cle"]');
  await p.click('#addAdminOpen');
  await p.fill('#addAdminCode', code);
  await p.click('#addAdminGo');
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.keys.length === 2);
  await p.click('#rubs a[data-rub="publication"]');
  await p.evaluate((t) => { __inPlace = t; }, written); // le fichier publié en place (la doublure repart de zéro au rechargement)
  await p.click('#publishBtn');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  await p.click('#publishGo');
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.lastPublished === 2, { timeout: 30000 });
  const v2 = await p.evaluate(() => __calls.filter((c) => c[0] === 'write').at(-1)[1]);
  // L'adjoint récupère : le fichier choisi dans le clic, la page en rubriques, le code d'invitation demandé.
  await q.evaluate((t) => { __pickText = t; }, v2);
  await q.click('#gTake');
  await q.waitForSelector('#takeBox:not([hidden])', { timeout: 30000 });
  check('Récupérer… : le guide se termine, la récupération continue sous la ligne d’édition (code d’invitation demandé)', !(await visible(q, '#guide'))
    && await visible(q, '#takeCode') && (await D.store('redactionAdmin')).guide.done === true);
  await q.fill('#takeCode', invite);
  await q.click('#takeGo');
  const joined = await waitStorage(D.sw, 'redactionAdmin', (v) => !v.joining && v.lastPublished === 2, { timeout: 30000 });
  check('adjoint : la rédaction est rejointe (version 2, même rédaction), sans Premiers pas', joined.newsroom.id === done.newsroom.id && !(await visible(q, '#firstSteps')));

  console.log('erreurs', JSON.stringify(errs));
  if (logged.length) console.log('console', JSON.stringify(logged));
  await A.ctx.close();
  await D.ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
