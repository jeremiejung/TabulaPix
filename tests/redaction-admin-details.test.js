// Page Rédaction, côté admin : hésitations et détails relevés par la simulation (décembre 2026). Dossier qui semble
// personnel au premier partage ; l'export dit que les droits d'admin n'y sont pas ; une sauvegarde récente reprend sans
// second secret, une ancienne dit pourquoi le code ; un seul code après « Changer le code », compté pareil dans le résumé
// et la ligne d'édition ; « Rejoindre les admins » choisi par erreur a son Retour ; le carnet s'active et se crée dans le
// guide ; « Sauvegarder… d'abord » ouvre la sauvegarde ; un partage ordinaire n'a rien à envoyer ; détails (Premiers pas,
// « Partager quand même », noms gardés, titres, admin retiré). Le disque partagé est une doublure de redaction-file.js.
const { launch: launchExt, check } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path');
const [EXT] = process.argv.slice(2);
const F = 'P:/Photo/TabulaPix/tabulapix-redaction.tabulapix';
const PERSO = 'phrase du carnet personnel assez longue';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tabulapix-details-'));

// Disque virtuel (localStorage de l'origine de l'extension). __plan : fichiers rendus par les sélecteurs, dans l'ordre.
// Un dossier « Téléchargements/ » ou « Bureau/ » rendu par le sélecteur de dossier semble personnel (comme le vrai).
const DOUBLE = () => {
  const L = () => JSON.parse(localStorage.getItem('__disk') || '{"files":{},"write":null,"read":null,"perm":"granted"}');
  const S = (d) => localStorage.setItem('__disk', JSON.stringify(d));
  const shift = (k) => { const p = JSON.parse(localStorage.getItem('__plan') || '{}'); const q = p[k]; let v = q; if (Array.isArray(q)) { v = q.shift(); localStorage.setItem('__plan', JSON.stringify(p)); } return v; };
  const base = (x) => x.split('/').pop();
  globalThis.__redactionFileDouble = {
    supported: () => true,
    async pick() { const path = shift('open'); if (!path) return null; const d = L(); d.read = path; S(d); return { name: base(path) }; },
    async state() { return 'granted'; },
    async read() { const d = L(); if (!d.read) return { ok: false, reason: 'none' }; const t = d.files[d.read]; if (t === undefined) return { ok: false, reason: 'missing' }; return { ok: true, text: t, name: base(d.read), modified: 1 }; },
    async pickText() { const path = shift('open'); if (!path) return null; const d = L(); return d.files[path] ?? null; },
    async saveAs(text, name) { const d = L(); d.files['Téléchargements/' + name] = text; S(d); return true; },
    async pickSave(name) {
      const path = shift('save'); if (!path) return null; const d = L(); d.dir = path.replace(/[^/]*$/, ''); S(d);
      const folder = d.dir.replace(/\/$/, '').split('/').pop();
      if (['Téléchargements', 'Bureau', 'Documents', 'Images'].includes(folder)) return { personal: folder };
      if (d.files[path]) return { exists: { text: d.files[path], name: base(path) } }; d.files[path] = ''; d.write = path; S(d); return 'picked';
    },
    async saveIn(name) { const d = L(); if (!d.dir) return null; const path = d.dir + name; if (d.files[path]) return { exists: { text: d.files[path], name } }; d.files[path] = ''; d.write = path; S(d); return 'picked'; },
    async pickWrite() { const path = shift('open'); if (!path) return null; const d = L(); d.write = path; S(d); return { name: base(path) }; },
    async askWrite() { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; return { ok: true }; },
    async write(text) { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.files[d.write] === undefined) return { ok: false, reason: 'missing' }; d.files[d.write] = text; S(d); return { ok: true }; },
    async readWritten() { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; const t = d.files[d.write]; if (t === undefined) return { ok: false, reason: 'missing' }; return { ok: true, text: t, name: base(d.write), modified: 1 }; },
    async forget(w) { const d = L(); d[w] = null; S(d); },
    async keepExisting() {},
  };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { localStorage.setItem('__clip', t); } }, configurable: true });
};

const errs = [];
const SHOTS = process.env.FIX_SHOTS || '';
const shot = (p, name, sel) => (!SHOTS ? null : sel ? p.locator(sel).first().screenshot({ path: path.join(SHOTS, name + '.png') }).catch(() => {}) : p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }).catch(() => {}));
async function computer(storage = {}) {
  const { ctx, sw, id } = await launchExt(EXT, { acceptDownloads: true, viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
  const C = { ctx, sw, id };
  C.store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  C.set = (o) => sw.evaluate((o) => chrome.storage.local.set(o), o);
  await sw.evaluate((o) => chrome.storage.local.clear().then(() => chrome.storage.local.set(o)), { lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true, carnetLockMinutes: 240, ...storage });
  C.page = async (hash = '') => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(DOUBLE);
    await p.goto(`chrome-extension://${id}/redaction.html${hash}`);
    await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 30000 });
    return p;
  };
  C.carnet = async (people = []) => {
    const cp = await ctx.newPage();
    await cp.goto(`chrome-extension://${id}/carnet.html`);
    await cp.waitForFunction(() => typeof Carnet !== 'undefined');
    await cp.evaluate(async ([pass, people]) => { await Carnet.create(pass); for (const x of people) await Carnet.save(x); }, [PERSO, people]);
    return cp;
  };
  C.disk = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('__disk') || '{"files":{}}'));
  C.put = (p, files) => p.evaluate((files) => { const d = JSON.parse(localStorage.getItem('__disk') || '{"files":{},"write":null,"read":null,"perm":"granted"}'); Object.assign(d.files, files); localStorage.setItem('__disk', JSON.stringify(d)); }, files);
  C.plan = (p, plan) => p.evaluate((pl) => localStorage.setItem('__plan', JSON.stringify(pl)), plan);
  return C;
}
const vis = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
const settle = (p, ms = 500) => p.waitForTimeout(ms);
const waitIdle = (p) => p.waitForFunction(() => ![...document.querySelectorAll('.status')].some((e) => e.textContent === 'Un instant…'), null, { timeout: 60000 }).catch(() => {});
const txt = (p, sel) => p.evaluate((s) => ((document.querySelector(s) || {}).innerText || '').replace(/[\u00a0\u202f]/g, ' '), sel);
const payloadOf = (text) => JSON.parse(JSON.parse(text).payload);
const AG = (k, name) => ({ id: 'custom-' + k.repeat(4), name, url: `https://photos-${k}.example.org/s?q={q}` });

(async () => {
  // ---------- Noms tapés avant la clé : gardés au rechargement ----------
  const A = await computer({ customAgencies: [AG('a', 'Photothèque A')] });
  await A.carnet([]);
  let a = await A.page();
  await a.click('#choiceNew'); await settle(a, 300);
  await a.fill('#nrName', 'Service photo — Exemple'); await a.fill('#nrLabel', 'Camille Martin');
  await settle(a, 700);
  await a.reload(); await a.waitForFunction(() => document.body.dataset.ready === '1');
  await a.waitForSelector('#nrName:not([hidden])', { timeout: 10000 }).catch(() => {});
  check('noms tapés avant la clé : retrouvés après un rechargement', (await a.inputValue('#nrName')) === 'Service photo — Exemple' && (await a.inputValue('#nrLabel')) === 'Camille Martin',
    JSON.stringify([await a.inputValue('#nrName'), await a.inputValue('#nrLabel')]));
  await a.click('#createGo'); await a.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
  check('clé créée : le brouillon des noms est oublié', (await A.store('redactionGuide')) === undefined);

  // ---------- Guide quitté à Contenu : Premiers pas mène à Contenu ; rien à reprendre pour une rédaction jamais partagée ----------
  await a.click('#guideQuit'); await a.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  await settle(a, 400);
  check('Premiers pas : « Choisir ce qui part » (avec « Ouvrir Contenu »)', (await txt(a, '#stepList li[data-step="content"]')).includes('Choisir ce qui part') && await vis(a, '#stepList li[data-step="content"] .adm-step-go'));
  check('rédaction créée ici, jamais partagée : pas de « Reprendre la dernière version… »', !(await vis(a, '#takeBtn')));
  await a.click('#stepList li[data-step="content"] .adm-step-go'); await settle(a, 400);
  check('« Ouvrir Contenu » : la rubrique Contenu ; l’étape est cochée', (await a.evaluate(() => location.hash)) === '#contenu' && Boolean((await A.store('redactionAdmin')).firstSteps.config));
  await a.click('#rubs a[data-rub="partage"]'); await settle(a, 300);

  // ---------- Premier partage dans un dossier qui semble personnel : une ligne calme, jamais bloquant ----------
  await A.plan(a, { save: ['C:/Users/camille/Téléchargements/tabulapix-redaction.tabulapix', 'C:/Users/camille/Bureau/tabulapix-redaction.tabulapix'] });
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  await a.click('#publishGo'); await waitIdle(a); await settle(a, 500);
  check('dossier Téléchargements : « Ce dossier semble personnel : l’équipe n’y aura pas accès. », rien d’écrit', (await txt(a, '#pubPersonalText')) === "Ce dossier semble personnel : l'équipe n'y aura pas accès."
    && await vis(a, '#pubPersonalOther') && await vis(a, '#pubPersonalGo') && !Object.keys((await A.disk(a)).files).length, await txt(a, '#pubPersonal'));
  check('dossier personnel : « Choisir un autre dossier » est l’action principale', await a.evaluate(() => document.getElementById('pubPersonalOther').classList.contains('primary') && document.activeElement.id === 'pubPersonalOther'));
  await shot(a, '01-personal-folder', '#pubSec');
  await a.click('#pubPersonalOther'); await waitIdle(a); await settle(a, 500);
  check('« Choisir un autre dossier » : le sélecteur de dossier de nouveau (Bureau : encore personnel)', await vis(a, '#pubPersonal'));
  await a.click('#pubPersonalGo'); await waitIdle(a); await settle(a, 1000);
  const written = (await A.disk(a)).files['C:/Users/camille/Bureau/tabulapix-redaction.tabulapix'];
  check('« Continuer quand même » : le fichier est créé dans ce dossier, version 1', Boolean(written) && payloadOf(written).version === 1 && !(await vis(a, '#pubPersonal')));
  check('premier partage : « À transmettre à l’équipe »', await vis(a, '#pubDone'));
  await a.fill('#placeAskIn', 'Lecteur P: › Photo › TabulaPix'); await a.click('#placeAskGo'); await settle(a, 400);

  // ---------- Partage ordinaire : rien à envoyer ----------
  await A.set({ customAgencies: [AG('a', 'Photothèque A'), AG('b', 'Photothèque B')] }); await settle(a, 800);
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  await a.click('#publishGo'); await waitIdle(a); await settle(a, 1000);
  check('partage ordinaire : « ✓ Version 2 partagée. Rien à envoyer : l’équipe la reçoit d’elle-même. », pas de message à transmettre',
    (await txt(a, '#pubMsg')) === "✓ Version 2 partagée. Rien à envoyer : l'équipe la reçoit d'elle-même." && !(await vis(a, '#pubDone')), await txt(a, '#pubMsg'));
  await shot(a, '02-routine-share', '#pubSec');
  // Rien de nouveau : « Partager quand même ».
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  check('rien de nouveau : « Aucun changement… » et « Partager quand même »', (await txt(a, '#pubSummaryNone')).startsWith('Aucun changement') && (await txt(a, '#publishGo')) === 'Partager quand même', await txt(a, '#publishGo'));
  await a.click('#publishCancel'); await settle(a, 300);

  // ---------- Changer le code : un seul code, compté pareil dans la ligne d'édition et le résumé ----------
  await a.click('#rubs a[data-rub="equipe"]'); await settle(a, 300);
  const oldCode = (await txt(a, '#inviteCode')).trim();
  await a.click('#inviteChange'); await a.click('#inviteChangeGo'); await waitIdle(a); await settle(a, 500);
  const newCode = (await txt(a, '#inviteCode')).trim();
  check('changer le code : Équipe montre le nouveau code seulement', newCode && newCode !== oldCode && !(await txt(a, '#keySec')).includes(oldCode));
  await a.click('#rubs a[data-rub="partage"]'); await settle(a, 300);
  check('changer le code : Partage ne montre pas l’ancien code', !(await txt(a, '#pubSec')).includes(oldCode));
  check('ligne d’édition : « 1 changement à partager »', (await txt(a, '#pubState')).includes('1 changement à partager'), await txt(a, '#pubState'));
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  const sum = await txt(a, '#pubSummary');
  check('résumé : la même chose, « Nouveau code d’invitation… » (plus « Aucun changement »)', sum.includes("Nouveau code d'invitation") && !(await vis(a, '#pubSummaryNone')) && (await txt(a, '#publishGo')) === 'Partager', sum);
  await shot(a, '03-new-code-summary', '#pubSec');
  await a.click('#publishCancel'); await settle(a, 300);

  // ---------- Admin retiré, code pas changé : le rappel dans le résumé ----------
  await a.evaluate(async () => {
    const adm = (await chrome.storage.local.get('redactionAdmin')).redactionAdmin;
    adm.keys.push({ pub: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', label: 'Bruno Petit', addedAt: 1, revokedAt: Date.now(), revoking: true });
    delete adm.inviteChanged;
    await chrome.storage.local.set({ redactionAdmin: adm });
  });
  await settle(a, 500);
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  const sum2 = await txt(a, '#pubSummary');
  check('admin retiré : « Pensez à changer aussi le code d’invitation (Équipe). » dans le résumé', sum2.includes('1 admin retiré : Bruno Petit') && sum2.includes("Pensez à changer aussi le code d'invitation (Équipe)."), sum2);
  await a.click('#publishCancel'); await settle(a, 300);
  await a.evaluate(async () => {
    const adm = (await chrome.storage.local.get('redactionAdmin')).redactionAdmin;
    adm.keys = adm.keys.filter((k) => k.label !== 'Bruno Petit');
    await chrome.storage.local.set({ redactionAdmin: adm });
  });

  // ---------- Export : les droits d'admin ne sont pas inclus ----------
  const pop = await A.ctx.newPage();
  pop.on('pageerror', (e) => errs.push(e.message));
  await pop.setViewportSize({ width: 360, height: 800 });
  await pop.goto(`chrome-extension://${A.id}/popup.html`);
  await pop.waitForSelector('#list li');
  await pop.click('#settings'); await pop.waitForSelector('#settingsView:not([hidden])');
  await pop.click('#exportBtn'); await settle(pop, 300);
  check('export, ordinateur d’admin : « Les droits d’admin ne sont pas inclus : utilisez « Sauvegarder mes droits d’admin… ». »',
    (await txt(pop, '#exportAdminNote')) === "Les droits d'admin ne sont pas inclus : utilisez « Sauvegarder mes droits d'admin… ».", await txt(pop, '#exportAdminNote'));
  await shot(pop, '04-export-admin-note', '#exportBox');
  await pop.close();

  // ---------- « Sauvegarder mes droits d'admin d'abord » (#sauvegarde) : Équipe, la sauvegarde ouverte ----------
  await a.close();
  a = await A.page('#sauvegarde');
  await settle(a, 600);
  check('#sauvegarde : Équipe, la sauvegarde ouverte, le focus dans sa phrase', (await a.evaluate(() => location.hash)) === '#equipe' && await vis(a, '#backupBox')
    && await a.evaluate(() => document.activeElement.id === 'bkPass1'), JSON.stringify([await a.evaluate(() => location.hash), await vis(a, '#backupBox')]));
  // Sauvegarde ancienne (sans empreinte d'ancrage) : faite à la main, comme avant.
  const oldBackup = await a.evaluate(async () => {
    const adm = (await chrome.storage.local.get('redactionAdmin')).redactionAdmin;
    const sec = await Carnet.adminGet();
    const sealed = await sealCarnet({ priv: sec.priv, readKey: sec.readKey }, 'phrase de sauvegarde longue');
    return JSON.stringify({ kind: 'tabulapix-redaction-key', v: 2, newsroom: adm.newsroom, pub: adm.myPub, sealed });
  });
  const shared = (await A.disk(a)).files['C:/Users/camille/Bureau/tabulapix-redaction.tabulapix'];
  await a.close();

  // ---------- Nouvel ordinateur, sauvegarde ancienne : une ligne dit pourquoi le code, avant de le demander ----------
  const N = await computer({});
  await N.carnet([]);
  let n = await N.page();
  await N.put(n, { [F]: shared, 'C:/cle.json': oldBackup });
  await n.click('#recoverBtn'); await settle(n, 300);
  await N.plan(n, { open: ['C:/cle.json'] });
  await n.click('#restoreBtn'); await waitIdle(n); await settle(n, 400);
  await n.fill('#restorePass', 'mauvaise phrase de sauvegarde');
  await n.click('#restoreGo'); await waitIdle(n); await settle(n, 600);
  check('phrase de la sauvegarde fausse : dire laquelle (pas celle du carnet)', (await txt(n, '#restoreMsg')) === 'Phrase secrète de la sauvegarde incorrecte : celle choisie au moment de la sauvegarde, pas celle du carnet.', await txt(n, '#restoreMsg'));
  await n.fill('#restorePass', 'phrase de sauvegarde longue');
  await n.click('#restoreGo'); await waitIdle(n); await settle(n, 1500);
  await N.plan(n, { open: [F] });
  await n.click('#takeBtn'); await waitIdle(n); await settle(n, 800);
  check('sauvegarde ancienne : « Votre sauvegarde date d’avant… », puis le code demandé', await vis(n, '#takeCodeWhy') && (await txt(n, '#takeCodeWhy')).startsWith("Votre sauvegarde date d'avant cette version de TabulaPix")
    && await vis(n, '#takeCode') && await n.evaluate(() => document.getElementById('takeCodeWhy').compareDocumentPosition(document.getElementById('takeCode')) & Node.DOCUMENT_POSITION_FOLLOWING), await txt(n, '#takeBox'));
  check('Code de vérification : une ligne dit quoi en faire', (await txt(n, '#takeInfo')).includes("Il doit être le même que celui affiché dans Équipe chez l'admin qui a partagé"), await txt(n, '#takeInfo'));
  await shot(n, '05-old-backup-why', '#takeBox');
  await n.fill('#takeCode', newCode);
  await n.click('#takeGo'); await waitIdle(n); await settle(n, 1200);
  check('sauvegarde ancienne, code collé : repris', (await N.store('redactionAdmin')).lastPublished === 2, JSON.stringify((await N.store('redactionAdmin')).lastPublished));
  await N.ctx.close();

  // ---------- « Rejoindre les admins » choisi par erreur : Retour dans le guide ----------
  const J = await computer({});
  await J.carnet([]);
  let j = await J.page();
  await j.click('#choiceJoin'); await settle(j, 300);
  await j.fill('#nrLabel', 'Bruno Petit');
  await j.click('#createGo'); await j.waitForSelector('#gCode:not([hidden])', { timeout: 30000 });
  await j.click('#gCodeBack'); await j.waitForSelector('#gName:not([hidden])');
  check('nouvel admin, « Votre nom » (clé créée) : Retour proposé', await vis(j, '#createBack'));
  await shot(j, '06-join-back', '#guide');
  await j.click('#createBack'); await settle(j, 300);
  check('Retour : l’accueil, « Lancer le partage » et « Rejoindre les admins »', await vis(j, '#choiceNew') && await vis(j, '#choiceJoin') && !(await vis(j, '#recoverBtn')));
  await j.click('#choiceNew'); await j.waitForSelector('#nrNameRow:not([hidden])', { timeout: 10000 });
  const jAdmin = await J.store('redactionAdmin');
  check('« Lancer le partage » : la clé devient celle d’une nouvelle rédaction (le nom à donner), même clé', !jAdmin.joining && jAdmin.fresh === true && await vis(j, '#nrName'));
  await j.fill('#nrName', 'Service photo — Exemple');
  await j.click('#createGo'); await j.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
  check('nouvelle rédaction : le guide continue à Contenu', (await J.store('redactionAdmin')).newsroom.name === 'Service photo — Exemple');
  await J.ctx.close();

  // ---------- Carnet désactivé : activé et créé dans le guide, sans détour ----------
  const K = await computer({ carnetEnabled: false });
  let k = await K.page();
  await k.click('#choiceNew'); await settle(k, 300);
  await k.click('#gCarnetGo'); await k.waitForSelector('#gCreate:not([hidden])', { timeout: 10000 });
  check('« Activer le carnet » : activé ici même, puis « Créer le carnet » ici même', (await K.store('carnetEnabled')) === true && K.ctx.pages().length === 2);
  await shot(k, '07-carnet-inline', '#guide');
  await k.fill('#gCreatePass1', 'courte');
  await k.click('#gCreateGo'); await settle(k, 300);
  check('phrase trop courte : le message du carnet', (await txt(k, '#gGateMsg')) === 'La phrase secrète doit compter au moins 12 caractères.', await txt(k, '#gGateMsg'));
  await k.fill('#gCreatePass1', PERSO); await k.fill('#gCreatePass2', PERSO);
  await k.click('#gCreateGo'); await k.waitForSelector('#gNameFields:not([hidden])', { timeout: 30000 });
  check('carnet créé ici : l’écran Rédaction, ses champs', await vis(k, '#nrName') && await k.evaluate(() => Carnet.isUnlocked()));
  await K.ctx.close();

  // ---------- Carnet pas encore créé (droits gardés) : titre juste ; l'onglet du carnet dit d'y revenir ----------
  const M = await computer({ redactionAdmin: { newsroom: { id: 'nr-ex', name: 'Service photo — Exemple' }, keys: [], myPub: 'AAAA', lastPublished: 1 } });
  let m = await M.page();
  check('carnet pas encore créé : « Créez votre carnet de photographes » (le titre dit la même chose que le texte)', (await txt(m, '#carnetOffTitle')) === 'Créez votre carnet de photographes', await txt(m, '#carnetOffTitle'));
  const [cTab] = await Promise.all([M.ctx.waitForEvent('page'), m.click('#carnetOffGo')]);
  await cTab.waitForLoadState();
  await cTab.waitForSelector('#backToRedaction:not([hidden])', { timeout: 10000 }).catch(() => {});
  check('onglet du carnet : « Revenez à l’onglet Rédaction pour continuer », avec un bouton', (await txt(cTab, '#backToRedaction')).startsWith("Revenez à l'onglet Rédaction pour continuer") && await vis(cTab, '#backToRedactionGo'), await txt(cTab, '#backToRedaction'));
  await shot(cTab, '08-carnet-back', 'body');
  await cTab.click('#backToRedactionGo'); await settle(cTab, 500);
  check('le bouton remet l’onglet Rédaction devant', await m.evaluate(() => document.visibilityState === 'visible' || document.hasFocus()));
  await M.ctx.close();

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await A.ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.message); process.exit(1); });
