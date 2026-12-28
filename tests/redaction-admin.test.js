// Page admin de la rédaction (redaction.html) : création de la clé (empreinte, sauvegarde), restauration, Publier…
// (phrase d'admin, résumé des changements, première écriture par saveAs, puis write), refus d'écraser une version plus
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

const PASS = 'le café de la gare ouvre à six heures';
const AGS = [
  { id: 'custom-aaaa', name: 'Photothèque A', url: 'https://photos-a.example.org/s?q={q}' },
  { id: 'custom-bbbb', name: 'Photothèque B', url: 'https://photos-b.example.org/s?q={q}' },
];

(async () => {
  const { ctx, sw, id } = await launch(EXT, { acceptDownloads: true });
  await sw.evaluate((ags) => chrome.storage.local.clear().then(() => chrome.storage.local.set({
    lang: 'fr', tabGroupsOffer: 'done', customAgencies: ags, lastQuery: 'requête-très-secrète',
    carnet: { v: 2, marker: 'carnet-personnel-secret' },
  })), AGS);
  const errs = [], logged = [];
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); }); };
  const store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  const patchAdmin = (o) => sw.evaluate((o) => chrome.storage.local.get('redactionAdmin').then((d) => chrome.storage.local.set({ redactionAdmin: { ...d.redactionAdmin, ...o } })), o);
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const msgOf = (p, sel) => p.waitForFunction((s) => document.querySelector(s).textContent !== '', sel).then(() => p.textContent(sel));
  const openAdmin = async ({ double = true } = {}) => {
    const p = await ctx.newPage();
    watch(p);
    if (double) await p.addInitScript(DOUBLE);
    await p.goto(`chrome-extension://${id}/redaction.html`);
    await p.waitForFunction(() => document.body.dataset.ready === '1');
    // Calcul de la clé (Argon2id) noté dans le journal des appels : l'ordre geste → calcul se vérifie.
    if (double) await p.evaluate(() => { const open = openCarnet; openCarnet = (...a) => { __calls.push(['openCarnet']); return open(...a); }; });
    return p;
  };
  // Phrase d'admin : demandée seulement si elle n'est pas déjà gardée pour la visite.
  const unlocked = (p) => p.evaluate(() => !document.body.classList.contains('locked') && getComputedStyle(document.getElementById('lockNow')).visibility === 'visible');
  const fillPass = async (p, pass = PASS) => { if (await visible(p, '#pubPass')) await p.fill('#pubPass', pass); };
  const writes = (p) => p.evaluate(() => __calls.filter((c) => c[0] === 'write' || c[0] === 'saveAs'));
  const order = (p) => p.evaluate(() => __calls.map((c) => c[0]));

  // --- Bouton dans les Options : seulement case cochée ; ouvre la page dans un onglet ---
  let pop = await ctx.newPage();
  watch(pop);
  await pop.addInitScript(DOUBLE);
  await pop.goto(`chrome-extension://${id}/popup.html`); await pop.waitForSelector('#list li');
  await pop.click('#settings'); await pop.waitForSelector('#settingsView:not([hidden])');
  check('options, case décochée : pas de bouton admin', !(await visible(pop, '#redactionAdminOpen')));
  await pop.check('#redactionOn');
  await waitStorage(sw, 'redactionEnabled', (v) => v === true);
  await pop.waitForSelector('#redactionAdminOpen');
  check('options, case cochée : « Je publie la configuration de ma rédaction… »', await visible(pop, '#redactionAdminOpen')
    && (await pop.textContent('#redactionAdminOpen')).trim() === 'Je publie la configuration de ma rédaction…', await pop.textContent('#redactionAdminOpen'));
  const [tab] = await Promise.all([ctx.waitForEvent('page'), pop.click('#redactionAdminOpen')]);
  await tab.waitForLoadState();
  check('le bouton ouvre redaction.html dans un onglet', tab.url() === `chrome-extension://${id}/redaction.html`, tab.url());
  await tab.close();
  await pop.close();

  // --- Case décochée : la page ne propose rien ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: false }));
  let p = await openAdmin();
  check('case décochée : page désactivée, ni création ni publication', await visible(p, '#offView') && !(await visible(p, '#createView')) && !(await visible(p, '#adminView')));
  await p.close();
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));

  // --- Créer ---
  p = await openAdmin();
  check('sans clé : écran de création, d’abord le choix (nouvelle rédaction ou rédaction qui publie déjà)', await visible(p, '#createView') && !(await visible(p, '#adminView'))
    && await visible(p, '#choiceNew') && await visible(p, '#choiceJoin') && !(await visible(p, '#nrName'))
    && (await p.textContent('#choiceJoin')).includes('Je rejoins une rédaction qui publie déjà') && (await p.textContent('#choiceNew')).includes('Ma rédaction ne publie pas encore'));
  await p.click('#choiceJoin');
  check('choix « Je rejoins… » : pas de nom de rédaction, « Créer ma clé »', !(await visible(p, '#nrName')) && await visible(p, '#nrLabel') && (await p.textContent('#createGo')) === 'Créer ma clé');
  await p.click('#createBack');
  await p.click('#choiceNew');
  check('choix « Ma rédaction ne publie pas encore » : nom de la rédaction demandé', await visible(p, '#nrName') && (await p.textContent('#createGo')) === 'Créer la clé');
  await p.fill('#nrName', 'Service photo — Exemple');
  await p.fill('#nrLabel', 'Chef photo');
  await p.fill('#adPass1', PASS);
  await p.fill('#adPass2', PASS + 'x');
  await p.click('#createGo');
  check('créer : phrases différentes → message, rien d’écrit', (await msgOf(p, '#createMsg')) === 'Les deux phrases ne sont pas identiques.' && (await store('redactionAdmin')) === undefined);
  await p.fill('#adPass2', PASS);
  await p.click('#createGo');
  const admin = await waitStorage(sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await p.waitForSelector('#adminView:not([hidden])');
  await p.waitForFunction(() => document.getElementById('keyMsg').textContent !== '', null, { timeout: 30000 }); // clé créée, phrase gardée, carnet ouvert
  const made = await p.evaluate(async ([admin, pass]) => {
    const opened = await openCarnet(admin.privSealed, pass);
    return { priv: opened.priv, fp: await redactionFingerprint(admin.myPub), shown: document.getElementById('keyFp').textContent,
      note: document.getElementById('keyNote').textContent, warn: document.getElementById('backupWarn').textContent };
  }, [admin, PASS]);
  check('créer : redactionAdmin (id aléatoire, nom, clé {pub, label, addedAt}, myPub, lastPublished 0)',
    /^[0-9a-f-]{36}$/.test(admin.newsroom.id) && admin.newsroom.name === 'Service photo — Exemple' && admin.keys.length === 1
    && admin.keys[0].pub === admin.myPub && admin.keys[0].label === 'Chef photo' && admin.keys[0].addedAt > 0 && admin.lastPublished === 0, JSON.stringify(admin));
  check('créer : privSealed est une enveloppe Argon2id qui ne contient pas la clé en clair',
    admin.privSealed.v === 2 && admin.privSealed.kdf.name === 'Argon2id' && typeof made.priv === 'string' && made.priv.length > 40
    && !JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))).includes(made.priv));
  check('créer : empreinte affichée conforme, avec la consigne', made.shown === made.fp && /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/.test(made.fp)
    && made.note === 'Communiquez cette empreinte à votre équipe de vive voix ou par écrit.', JSON.stringify(made));
  check('créer : sauvegarde de la clé proposée, avec « Phrase oubliée = clé perdue »', await visible(p, '#backupKey') && made.warn.includes('Phrase oubliée = clé perdue'), made.warn);
  check('créer : « Clé et admins » ouvert juste après la création, rappel « Clé non sauvegardée » dans la ligne d’édition',
    await p.evaluate(() => document.getElementById('keySec').open) && await visible(p, '#keyUnsaved') && (await p.textContent('#keyUnsaved')).includes('Clé non sauvegardée'));
  check('ligne d’édition en haut : « Pas encore publiée » et Publier…, avant la configuration', (await p.textContent('#pubState')) === 'Pas encore publiée' && await visible(p, '#publishBtn')
    && await p.evaluate(() => Boolean(document.getElementById('edition').compareDocumentPosition(document.getElementById('configSec')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  check('créer : la phrase d’admin est gardée pour la visite (Verrouiller visible), jamais dans le stockage',
    await unlocked(p) && !JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))).includes(PASS));

  // Sauvegarde de la clé : un téléchargement, jamais le fichier publié.
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#backupKey')]);
  const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  check('sauvegarde : tabulapix-cle-redaction.json = { kind, newsroom, pub, privSealed }, sans passer par saveAs',
    dl.suggestedFilename() === 'tabulapix-cle-redaction.json' && backup.kind === 'tabulapix-redaction-key' && backup.pub === admin.myPub
    && JSON.stringify(backup.newsroom) === JSON.stringify(admin.newsroom) && JSON.stringify(backup.privSealed) === JSON.stringify(admin.privSealed)
    && !(await p.evaluate(() => __calls.some((c) => c[0] === 'saveAs'))), JSON.stringify(backup));
  await waitStorage(sw, 'redactionAdmin', (v) => v.backupAt > 0);
  await p.waitForFunction(() => document.getElementById('keyUnsaved').hidden);
  check('sauvegarde : notée (backupAt), le rappel « Clé non sauvegardée » disparaît', true);

  // Parties : comptes affichés.
  const counts = await p.evaluate(async () => {
    const c = await buildConfigExport([...EXPORT_PARTS]);
    return [...document.querySelectorAll('#partList input')].map((b) => [b.value, b.checked, b.value === 'settings' || c[b.value].length > 0]);
  });
  check('configuration : quatre parties ; cochées si elles ont quelque chose, une partie vide (0 sélection) décochée',
    counts.length === 4 && counts.every(([, on, full]) => on === full) && counts.some(([v, on]) => v === 'agencies' && on), JSON.stringify(counts));

  // --- Verrouiller : la phrase est oubliée, redemandée ---
  await p.click('#lockNow');
  await p.waitForSelector('#bookPass', { state: 'visible' });
  check('verrouiller : le bouton disparaît, le carnet de la rédaction se referme', !(await unlocked(p)) && await visible(p, '#bookPass') && !(await visible(p, '#bookOpenView')));

  // --- Emplacement inconnu : étape « Choisir le fichier publié actuellement… » / « Première publication » ---
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  check('emplacement inconnu : choisir le fichier publié ou « Première publication », sans phrase ni Publier, aucun sélecteur ouvert',
    (await p.textContent('#pubSkipInPlace')).trim() === 'Première publication' && !(await visible(p, '#pubPass')) && !(await visible(p, '#publishGo'))
    && !(await p.evaluate(() => __calls.some((c) => c[0] === 'pickSave' || c[0] === 'pickWrite'))));
  await p.click('#pubSkipInPlace');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  // --- Mauvaise phrase d'admin ---
  const summary = await p.textContent('#pubSummary');
  check('publier… : résumé avant d’écrire (première version, agences comptées ; parties vides absentes, pas de « aucun changement »)', summary.includes('Agences') && /\+ \d+/.test(summary)
    && (await p.textContent('#pubSummaryTitle')).includes('tout est nouveau') && !summary.includes('aucun changement') && !summary.includes('Sélections'), summary);
  check('publier… : une seule action principale visible (Publier, dans la boîte), phrase d’admin demandée après Verrouiller',
    !(await visible(p, '#publishBtn')) && await visible(p, '#publishGo') && await visible(p, '#pubPass')
    && await p.evaluate(() => [...document.querySelectorAll('.pix-go')].filter((b) => b.checkVisibility()).length === 1));
  check('publier… : boîte carrée à escalier (pix-box)', await p.evaluate(() => document.getElementById('publishBox').classList.contains('pix-box') && getComputedStyle(document.getElementById('publishBox')).borderRadius === '0px'));
  await p.evaluate(() => { __calls.length = 0; });
  await p.fill('#pubPass', 'mauvaise phrase de passe');
  await p.click('#publishGo');
  check('mauvaise phrase d’admin : message, rien d’écrit', (await msgOf(p, '#pubMsg')) === "Phrase d'admin incorrecte. Rien n'a été publié."
    && !(await writes(p)).length && (await store('redactionAdmin')).lastPublished === 0, await p.textContent('#pubMsg'));
  let seq = await order(p);
  check('première publication : l’emplacement est choisi dans le clic, avant le calcul de la clé ; oublié après une phrase fausse',
    JSON.stringify(seq) === JSON.stringify(['pickSave', 'openCarnet', 'forget']) && (await p.evaluate(() => __calls[2][1])) === 'write', JSON.stringify(seq));
  await p.evaluate(() => { __calls.length = 0; });

  // --- Publier et relire ---
  await fillPass(p);
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 20000 });
  let w = await writes(p);
  seq = await order(p);
  const published = w.length === 1 && w[0][0] === 'write' ? w[0][1] : null;
  const pickedName = await p.evaluate(() => (__calls.find((c) => c[0] === 'pickSave') || [])[1]);
  check('première publication : pickSave, puis calcul de la clé, emplacement relu, puis write', JSON.stringify(seq.slice(0, 4)) === JSON.stringify(['pickSave', 'openCarnet', 'readWritten', 'write']), JSON.stringify(seq));
  const relu = await p.evaluate(async ([text, admin]) => {
    const file = JSON.parse(text);
    const res = await redactionVerify(file, { newsroomId: admin.newsroom.id, keys: [admin.myPub], lastVersion: 0 });
    const mine = await buildConfigExport([...EXPORT_PARTS]);
    return { ok: res.ok, reason: res.reason, version: res.payload && res.payload.version, keys: res.payload && res.payload.keys,
      same: res.ok && JSON.stringify(res.payload.config.agencies) === JSON.stringify(mine.agencies), n: res.ok && res.payload.config.agencies.length,
      hasCarnet: res.ok && 'carnet' in res.payload, contains: res.ok && res.payload.config.contains };
  }, [published, admin]);
  check('publier : première fois par l’emplacement choisi, fichier vérifié (version 1, agences = celles de l’admin)',
    published && relu.ok && relu.version === 1 && relu.same && relu.n > 2 && JSON.stringify(relu.keys) === JSON.stringify(admin.keys)
    && pickedName.endsWith('.tabulapix'), JSON.stringify({ w: w.map((c) => [c[0], c[2]]), relu }));
  check('jamais la dernière recherche ni le carnet : ni lastQuery, ni carnet personnel, pas de payload.carnet',
    !published.includes('requête-très-secrète') && !published.includes('carnet-personnel-secret') && relu.hasCarnet === false
    && !relu.contains.includes('carnet'), JSON.stringify(relu.contains));
  await p.waitForFunction(() => document.getElementById('pubState').textContent.includes('rien à publier'));
  check('publier : message et ligne d’édition « Version 1 publiée le JJ/MM · rien à publier »', (await msgOf(p, '#pubMsg')) === '✓ Version 1 publiée.'
    && /^Version 1 publiée le \d\d\/\d\d · rien à publier$/.test(await p.textContent('#pubState')), await p.textContent('#pubState'));
  const doneText = await p.textContent('#pubDoneText');
  check('après la publication : « À transmettre à l’équipe », avec l’empreinte et le fichier, à copier ; pas de phrase de lecture sans carnet',
    await visible(p, '#pubDone') && (await p.textContent('#pubDone h3')) === "À transmettre à l'équipe" && doneText.includes(made.fp) && doneText.includes('version 1')
    && doneText.includes('Service photo — Exemple') && !(await visible(p, '#pubDoneRead')) && await visible(p, '#pubDoneCopy'), doneText);
  check('après la publication : la phrase d’admin reste gardée pour la visite', await unlocked(p));

  // --- Deuxième publication : write sur le fichier en place, résumé contre la version en place ---
  await sw.evaluate(() => chrome.storage.local.get('customAgencies').then((d) => chrome.storage.local.set({ customAgencies: [...d.customAgencies, { id: 'custom-cccc', name: 'Photothèque C', url: 'https://photos-c.example.org/s?q={q}' }] })));
  await p.waitForFunction(() => document.getElementById('pubState').textContent.includes('1 changement à publier'));
  check('ligne d’édition : la configuration changée dans la fenêtre compte « 1 changement à publier »', (await p.textContent('#pubState')).endsWith('· 1 changement à publier'), await p.textContent('#pubState'));
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; }, published);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  const summary2 = { title: await p.textContent('#pubSummaryTitle'), text: await p.textContent('#pubSummary') };
  check('deuxième publication : résumé depuis la version 1 (+ 1 agence), parties inchangées absentes', summary2.title.includes('version 1') && summary2.text.includes('+ 1')
    && !summary2.text.includes('Réglages') && !summary2.text.includes('aucun changement'), JSON.stringify(summary2));
  check('deuxième publication : phrase d’admin pas redemandée (gardée pour la visite)', !(await visible(p, '#pubPass')) && await visible(p, '#publishGo'));
  await fillPass(p);
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 2, { timeout: 20000 });
  w = await writes(p);
  const v2 = w.length === 1 && w[0][0] === 'write' ? JSON.parse(JSON.parse(w[0][1]).payload) : null;
  check('deuxième publication : write (avec autorisation), version 2', v2 && v2.version === 2 && JSON.stringify(w[0][2]) === '{"ask":true}'
    && v2.config.agencies.some((a) => a.id === 'custom-cccc'), JSON.stringify(w.map((c) => c[0])));
  seq = (await order(p)).filter((n) => n !== 'readWritten');
  check('deuxième publication : autorisation d’écrire demandée dans le clic, avant le calcul de la clé ; pas de pickSave',
    JSON.stringify(seq) === JSON.stringify(['askWrite', 'openCarnet', 'write']), JSON.stringify(await order(p)));
  const published2 = w[0][1];

  // --- Échec d'écriture : le fichier n'a pas pu être écrit ---
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; __writeRes = { ok: false, reason: 'missing' }; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  await fillPass(p);
  await p.click('#publishGo');
  const failMsg = await msgOf(p, '#pubMsg');
  check('échec d’écriture : message « n’a pas pu être écrit », lastPublished inchangé',
    failMsg === "Le fichier de la rédaction n'a pas pu être écrit (lecteur absent ou fichier introuvable). Rien n'a été publié." && (await store('redactionAdmin')).lastPublished === 2, failMsg);
  await p.evaluate(() => { __writeRes = { ok: true }; });
  // saveAs annulé ou en échec (première écriture) : même prudence.
  await p.evaluate(() => { __inPlace = null; __pickSaveRes = null; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; });
  await p.click('#publishCancel');
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubSkipInPlace');
  await fillPass(p);
  await p.click('#publishGo');
  const saveMsg = await msgOf(p, '#pubMsg');
  check('emplacement annulé : message, phrase pas même vérifiée, lastPublished inchangé', saveMsg === "Le fichier n'a pas été enregistré (annulé ou impossible à écrire). Rien n'a été publié."
    && (await store('redactionAdmin')).lastPublished === 2 && JSON.stringify(await order(p)) === '["readWritten","pickSave"]', saveMsg + ' ' + JSON.stringify(await order(p)));
  await p.evaluate(() => { __pickSaveRes = 'picked'; });
  await p.click('#publishCancel');

  // --- Pas d'écrasement : version 5 en place, lastPublished 3 ---
  await patchAdmin({ lastPublished: 3 });
  const v5 = await p.evaluate(async (admin) => {
    const other = await redactionGenerateKey();
    const payload = { newsroom: admin.newsroom, version: 5, publishedAt: '2027-01-03T10:00:00Z', keys: [...admin.keys, { pub: other.pub, label: 'Adjoint', addedAt: 1 }],
      config: { format: 'tabulapix-config', formatVersion: 8, contains: [] } };
    return JSON.stringify(await redactionSign(payload, other.priv, other.pub));
  }, admin);
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, v5);
  await p.click('#publishBtn');
  const stop = await msgOf(p, '#pubMsg');
  check('pas d’écrasement : arrêt avec le message, rien d’écrit, pas de phrase demandée',
    stop === 'Une version plus récente a été publiée par Adjoint le 3 janvier. Reprenez-la d\'abord.' && !(await writes(p)).length
    && !(await visible(p, '#publishBox')) && (await store('redactionAdmin')).lastPublished === 3, stop);
  // « Reprendre cette version… » : la reprise s'ouvre sur le fichier lu, sans rien choisir ; l'empreinte seule en gras.
  check('pas d’écrasement : le message a l’action « Reprendre cette version… »', await visible(p, '#pubTakeNewer') && (await p.textContent('#pubTakeNewer')).trim() === 'Reprendre cette version…');
  await p.evaluate(() => { __calls.length = 0; });
  await p.click('#pubTakeNewer');
  await p.waitForSelector('#takeBox:not([hidden])');
  const takeNewer = await p.evaluate(() => ({ info: document.getElementById('takeInfo').textContent, bold: [...document.querySelectorAll('#takeInfo strong')].map((b) => b.textContent),
    weight: getComputedStyle(document.getElementById('takeInfo')).fontWeight, picked: __calls.some((c) => c[0] === 'pickText') }));
  check('reprendre cette version : version 5 d’Adjoint, sans sélecteur, seule l’empreinte en gras', takeNewer.info.includes('version 5') && takeNewer.info.includes('Adjoint') && !takeNewer.picked
    && takeNewer.bold.length === 1 && /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/.test(takeNewer.bold[0]) && Number(takeNewer.weight) < 600, JSON.stringify(takeNewer));
  check('reprendre : boîte carrée à escalier, une seule action principale', await p.evaluate(() => document.getElementById('takeBox').classList.contains('pix-box')
    && [...document.querySelectorAll('.pix-go')].filter((b) => b.checkVisibility()).length === 1));
  await p.click('#takeCancel');
  // Le fichier en place devient plus récent entre le résumé et la confirmation : même arrêt.
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  await p.evaluate((t) => { __inPlace = t; }, v5);
  await fillPass(p);
  await p.click('#publishGo');
  const stop2 = await msgOf(p, '#pubMsg');
  check('pas d’écrasement, version arrivée pendant la confirmation : arrêt, rien d’écrit', stop2.startsWith('Une version plus récente') && !(await writes(p)).length, stop2);

  // Emplacement inconnu (nouveau poste : lastPublished 0), fichier publié choisi qui porte la version 5 : arrêt.
  await patchAdmin({ lastPublished: 0 });
  await p.evaluate((t) => { __inPlace = null; __openedContent = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, v5);
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubPickInPlace');
  const stop4 = await msgOf(p, '#pubMsg');
  check('emplacement inconnu, fichier publié choisi en version 5 (lastPublished 0) : arrêt, rien d’écrit ni vidé, descripteur oublié',
    stop4.startsWith('Une version plus récente a été publiée par Adjoint') && !(await writes(p)).length && !(await visible(p, '#publishBox'))
    && JSON.stringify(await order(p)) === JSON.stringify(['readWritten', 'pickWrite', 'readWritten', 'forget']), stop4 + ' ' + JSON.stringify(await order(p)));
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
  await fillPass(p);
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 3, { timeout: 20000 });
  w = await writes(p);
  check('emplacement inconnu, fichier choisi en version 2 : résumé depuis la version 2, askWrite avant le calcul de la clé, version 3 écrite sur ce fichier, sans pickSave',
    titleV2.includes('version 2') && JSON.stringify(await order(p)) === JSON.stringify(['askWrite', 'openCarnet', 'readWritten', 'write'])
    && JSON.parse(JSON.parse(w[0][1]).payload).version === 3, titleV2 + ' ' + JSON.stringify(await order(p)));
  // Fichier choisi illisible : refusé, descripteur oublié, l'étape reste.
  await p.evaluate((t) => { __inPlace = null; __openedContent = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2.slice(0, 60));
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubPickInPlace');
  const badPick = await msgOf(p, '#pubMsg');
  check('emplacement inconnu, fichier choisi illisible : refusé, descripteur oublié, rien d’écrit', badPick.startsWith("Ce fichier n'est pas un fichier de rédaction")
    && await visible(p, '#pubManual') && (await order(p)).includes('forget') && !(await writes(p)).length, badPick);
  // « Première publication » : sélecteur d'enregistrement (emplacement vidé), version 1.
  await patchAdmin({ lastPublished: 0 });
  await p.evaluate(() => { __inPlace = null; __openedContent = null; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; });
  await p.click('#publishCancel');
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubSkipInPlace');
  await fillPass(p);
  await p.click('#publishGo');
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 20000 });
  w = await writes(p);
  check('« Première publication » : pickSave dans le clic, puis version 1 écrite', JSON.stringify((await order(p)).filter((n) => n !== 'readWritten')) === JSON.stringify(['pickSave', 'openCarnet', 'write'])
    && JSON.parse(JSON.parse(w[0][1]).payload).version === 1, JSON.stringify(await order(p)));
  await p.evaluate(() => { __inPlace = null; });

  // Descripteur perdu entre le résumé et la confirmation (autre onglet) : pas de sélecteur d'enregistrement, retour au choix.
  await patchAdmin({ lastPublished: 3 });
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  await p.evaluate(() => { __inPlace = null; __askRes = { ok: false, reason: 'none' }; __calls.length = 0; });
  await fillPass(p);
  await p.click('#publishGo');
  const lost = await msgOf(p, '#pubMsg');
  check('descripteur perdu avant la confirmation : pas de pickSave, retour au choix, rien d’écrit, phrase pas vérifiée',
    lost === "Ce poste ne connaît plus le fichier de la rédaction. Choisissez le fichier publié actuellement, ou « Première publication ». Rien n'a été publié."
    && await visible(p, '#pubManual') && !(await visible(p, '#pubPass')) && !(await writes(p)).length
    && JSON.stringify(await order(p)) === JSON.stringify(['askWrite', 'readWritten']) && (await store('redactionAdmin')).lastPublished === 3, lost + ' ' + JSON.stringify(await order(p)));
  await p.evaluate(() => { __askRes = { ok: true }; });
  await p.click('#publishCancel');

  // Fichier en place illisible (JSON tronqué : un autre poste l'écrit peut-être) : refusé, rien d'écrit.
  await patchAdmin({ lastPublished: 3 });
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2.slice(0, 60));
  await p.click('#publishBtn');
  const bad = await msgOf(p, '#pubMsg');
  check('fichier en place tronqué : refusé avec un message clair, rien d’écrit, pas de phrase demandée',
    bad === "Le fichier en place n'est pas un fichier de rédaction lisible (peut-être en cours d'écriture par un autre poste). Rien n'a été publié."
    && !(await writes(p)).length && !(await visible(p, '#publishBox')), bad);
  // Tronqué entre le résumé et la confirmation : même refus.
  await p.evaluate((t) => { __inPlace = t; __calls.length = 0; document.getElementById('pubMsg').textContent = ''; }, published2);
  await p.click('#publishBtn');
  await p.waitForSelector('#publishBox:not([hidden])');
  await p.evaluate((t) => { __inPlace = t; }, published2.slice(0, 60));
  await fillPass(p);
  await p.click('#publishGo');
  const bad2 = await msgOf(p, '#pubMsg');
  check('fichier en place tronqué pendant la confirmation : refusé, rien d’écrit', bad2.startsWith("Le fichier en place n'est pas") && !(await writes(p)).length, bad2);
  await p.close();

  // --- Sans API (Brave) : fichier en place choisi à la main ou étape passée, puis téléchargement ---
  p = await ctx.newPage();
  watch(p);
  await p.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await p.goto(`chrome-extension://${id}/redaction.html`);
  await p.waitForFunction(() => document.body.dataset.ready === '1');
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
  check('sans API : étape « Choisir le fichier publié actuellement… » / « Première publication », sans phrase ni Publier',
    (await p.textContent('#pubPickInPlace')).trim() === 'Choisir le fichier publié actuellement…' && (await p.textContent('#pubSkipInPlace')).trim() === 'Première publication'
    && !(await visible(p, '#pubPass')) && !(await visible(p, '#publishGo')));
  await pickInPlace(v5);
  const stop3 = await msgOf(p, '#pubMsg');
  check('sans API, fichier choisi plus récent : arrêt avec le message', stop3.startsWith('Une version plus récente a été publiée par Adjoint') && !(await visible(p, '#publishBox')), stop3);
  // Fichier choisi en version 2 : résumé depuis la version 2, téléchargement en version 4.
  await p.evaluate(() => { document.getElementById('pubMsg').textContent = ''; });
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await pickInPlace(published2);
  await p.waitForSelector('#pubConfirm:not([hidden])');
  const titleB = await p.textContent('#pubSummaryTitle');
  check('sans API, nouvelle visite : phrase d’admin demandée', await visible(p, '#pubPass'));
  await fillPass(p);
  const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#publishGo')]);
  const downloaded = fs.readFileSync(await dl2.path(), 'utf8');
  const relu2 = await verifyDl(downloaded, 3);
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 4, { timeout: 20000 });
  check('sans API, fichier choisi (version 2) : résumé depuis la version 2, fichier téléchargé (.tabulapix), vérifié, version 4',
    titleB.includes('version 2') && relu2.ok && relu2.version === 4 && dl2.suggestedFilename().endsWith('.tabulapix'), JSON.stringify({ titleB, relu2 }));
  // Étape passée : tout est nouveau, version 5.
  await p.click('#publishBtn');
  await p.waitForSelector('#pubManual:not([hidden])');
  await p.click('#pubSkipInPlace');
  await p.waitForSelector('#pubConfirm:not([hidden])');
  const titleC = await p.textContent('#pubSummaryTitle');
  await fillPass(p);
  const [dl3] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#publishGo')]);
  const relu3 = await verifyDl(fs.readFileSync(await dl3.path(), 'utf8'), 4);
  await waitStorage(sw, 'redactionAdmin', (v) => v.lastPublished === 5, { timeout: 20000 });
  check('sans API, étape passée : tout est nouveau, téléchargé en version 5', titleC.includes('tout est nouveau') && relu3.ok && relu3.version === 5, JSON.stringify({ titleC, relu3 }));
  check('sans API : « À transmettre » dit le fichier téléchargé, à déposer sur le lecteur', (await p.textContent('#pubDoneText')).includes('téléchargé, à déposer sur le lecteur partagé'), await p.textContent('#pubDoneText'));
  await p.close();

  // --- Restaurer une clé (autre poste : redactionAdmin absent) ---
  const saved = await store('redactionAdmin');
  await sw.evaluate(() => chrome.storage.local.remove('redactionAdmin'));
  p = await openAdmin();
  await p.evaluate((t) => { __pickText = t; }, JSON.stringify(backup));
  check('restaurer : proposé sur l’écran du choix', await visible(p, '#restoreBtn'));
  await p.click('#restoreBtn');
  await p.waitForSelector('#restoreBox:not([hidden])');
  await p.fill('#restorePass', 'mauvaise phrase de passe');
  await p.click('#restoreGo');
  check('restaurer : mauvaise phrase → message, rien d’écrit', (await msgOf(p, '#restoreMsg')) === "Phrase d'admin incorrecte." && (await store('redactionAdmin')) === undefined);
  await p.fill('#restorePass', PASS);
  await p.click('#restoreGo');
  const restored = await waitStorage(sw, 'redactionAdmin', (v) => v !== undefined, { timeout: 20000 });
  await p.waitForSelector('#adminView:not([hidden])');
  check('restaurer : même rédaction, même clé, empreinte affichée', restored.myPub === admin.myPub && JSON.stringify(restored.newsroom) === JSON.stringify(admin.newsroom)
    && restored.keys[0].pub === admin.myPub && (await p.textContent('#keyFp')) === made.fp, JSON.stringify(restored));
  check('restaurer : la sauvegarde existe (backupAt, pas de rappel), « Clé et admins » replié', restored.backupAt > 0 && !(await visible(p, '#keyUnsaved'))
    && !(await p.evaluate(() => document.getElementById('keySec').open)));
  await p.evaluate(() => { __pickText = '{"kind":"autre"}'; });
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
  await pop.click('#settings'); await pop.waitForSelector('#redactionLink:not([hidden])');
  await pop.click('#redactionLink');
  await pop.waitForSelector('#redactionConfirm:not([hidden])');
  check('bout en bout : l’iconographe voit la même empreinte', (await pop.textContent('#redactionFp')) === made.fp, await pop.textContent('#redactionFp'));
  await pop.click('#redactionConfirmOk');
  await pop.waitForSelector('#redactionApply:not([hidden])');
  await pop.click('#redactionApplyOk');
  await waitStorage(sw, 'redactionTrust', (v) => v && v.lastVersion === 4);
  const theirs = await pop.evaluate(() => buildConfigExport([...EXPORT_PARTS]).then((c) => c.agencies));
  const key = (list) => JSON.stringify(list.map((a) => [a.id, a.builtin, a.name, a.url || '']).sort());
  check('bout en bout : agences du poste identiques à celles de l’admin', key(theirs) === key(adminAgencies), JSON.stringify({ theirs: key(theirs), adminAgencies: key(adminAgencies) }));
  await pop.close();

  console.log('erreurs', JSON.stringify(errs));
  if (logged.length) console.log('console', JSON.stringify(logged));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
