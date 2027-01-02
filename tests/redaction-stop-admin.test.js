// Page Rédaction, « Ne plus administrer sur cet ordinateur… » (Équipe) : la boîte dit la situation en une ligne (seul
// admin sans sauvegarde, avec « Sauvegarder mes droits d'admin… » ; sauvegarde faite ; d'autres admins), puis
// l'ordinateur passe à la réception sans code ni fichier à choisir : relié, version partagée d'ici appliquée (rien « à
// appliquer », aucun conflit), fiches de la rédaction dans le carnet, secrets d'admin partis, rien de secret dans
// chrome.storage.local. Une version plus récente d'un autre admin arrive par le dialogue habituel. Revenir : récupérer
// ses droits avec la sauvegarde, puis reprendre ; un admin retiré passe à la réception par « Recevoir dans les Options »
// (plus d'impasse) ; « Devenir admin… » rejoint les admins ; un fichier inaccessible au moment du changement n'arrête
// rien (les Options disent « Réessayer », puis proposent la partie Carnet seule). Deux profils Chromium (deux
// ordinateurs) ; le disque partagé est une doublure de redaction-file.js gardée dans localStorage, recopiée d'un
// profil à l'autre. Données fictives (example.org).
const { launch: launchExt, check } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path');
const [EXT] = process.argv.slice(2);
const F = 'P:/Photo/TabulaPix/tabulapix-redaction.tabulapix';
const PERSO = 'phrase du carnet personnel assez longue';
const NAME = 'Service photo — Exemple';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tabulapix-stop-'));

// Disque virtuel : d.read (fichier suivi), d.write (fichier partagé d'ici), d.offline (dossier inaccessible).
const DOUBLE = () => {
  const L = () => JSON.parse(localStorage.getItem('__disk') || '{"files":{},"write":null,"read":null,"perm":"granted"}');
  const S = (d) => localStorage.setItem('__disk', JSON.stringify(d));
  const shift = (k) => { const p = JSON.parse(localStorage.getItem('__plan') || '{}'); const q = p[k]; let v = q; if (Array.isArray(q)) { v = q.shift(); localStorage.setItem('__plan', JSON.stringify(p)); } return v; };
  const base = (x) => x.split('/').pop();
  const get = (which) => { const d = L(); if (!d[which]) return { ok: false, reason: 'none' }; if (d.offline) return { ok: false, reason: 'offline' }; const t = d.files[d[which]]; if (t === undefined) return { ok: false, reason: 'missing' }; return { ok: true, text: t, name: base(d[which]), modified: t.length }; };
  globalThis.__redactionFileDouble = {
    supported: () => true,
    async pick() { const path = shift('open'); if (!path) return null; const d = L(); d.read = path; S(d); return { name: base(path) }; },
    async state() { return L().read ? 'granted' : 'none'; },
    async read() { return get('read'); },
    async pickText() { const path = shift('open'); if (!path) return null; const d = L(); return d.files[path] ?? null; },
    async saveAs(text, name) { const d = L(); d.files['Téléchargements/' + name] = text; S(d); return true; },
    async pickSave(name) { const path = shift('save'); if (!path) return null; const d = L(); if (d.files[path]) return { exists: { text: d.files[path], name: base(path) } }; d.files[path] = ''; d.write = path; S(d); return 'picked'; },
    async saveIn(name) { const d = L(); const dir = (d.write || shift('save') || 'P:/x/').replace(/[^/]*$/, ''); const path = dir + name; if (d.files[path]) return { exists: { text: d.files[path], name } }; d.files[path] = ''; d.write = path; S(d); return 'picked'; },
    async pickWrite() { const path = shift('open'); if (!path) return null; const d = L(); d.write = path; S(d); return { name: base(path) }; },
    async askWrite() { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; return { ok: true }; },
    async write(text) { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.files[d.write] === undefined) return { ok: false, reason: 'missing' }; d.files[d.write] = text; S(d); return { ok: true }; },
    async readWritten() { return get('write'); },
    async forget(w) { const d = L(); d[w] = null; S(d); },
    async adoptWritten() { const d = L(); if (!d.write) return false; d.read = d.write; d.write = null; S(d); return true; },
  };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { localStorage.setItem('__clip', t); } }, configurable: true });
};

const errs = [];
const SHOTS = process.env.FIX_SHOTS || '';
// Capture : la page entière, ou la zone qui va de `el` (premier sélecteur) au bas du second.
async function shot(p, name, el) {
  if (!SHOTS) return;
  const file = path.join(SHOTS, name + '.png');
  if (!el) { await p.screenshot({ path: file, fullPage: true }).catch(() => {}); return; }
  const [from, to = from] = el.split(' .. ');
  const clip = await p.evaluate(([f, t]) => { const a = document.querySelector(f).getBoundingClientRect(), b = document.querySelector(t).getBoundingClientRect(); const x = Math.min(a.left, b.left) - 16; return { x, y: a.top + scrollY - 16, width: Math.max(a.right, b.right) - x + 16, height: b.bottom - a.top + 32 }; }, [from, to]);
  await p.screenshot({ path: file, clip, fullPage: true }).catch(() => {});
}
async function computer(storage = {}) {
  const { ctx, sw, id } = await launchExt(EXT, { acceptDownloads: true, viewport: { width: 1000, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const C = { ctx, sw, id };
  C.store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
  C.all = () => sw.evaluate(() => chrome.storage.local.get(null));
  C.session = (k) => sw.evaluate((key) => chrome.storage.session.get(key).then((d) => d[key]), k);
  C.set = (o) => sw.evaluate((o) => chrome.storage.local.set(o), o);
  await sw.evaluate((o) => chrome.storage.local.clear().then(() => chrome.storage.local.set(o)), { lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true, carnetLockMinutes: 240, ...storage });
  C.page = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(DOUBLE);
    await p.goto(`chrome-extension://${id}/redaction.html`);
    await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 30000 });
    return p;
  };
  C.opts = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(DOUBLE);
    await p.setViewportSize({ width: 420, height: 1000 });
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.waitForSelector('#list li');
    await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
    await p.waitForTimeout(1500); // lecture du fichier à l'ouverture
    return p;
  };
  C.carnet = async (people = []) => {
    const cp = await ctx.newPage();
    await cp.goto(`chrome-extension://${id}/carnet.html`);
    await cp.waitForFunction(() => typeof Carnet !== 'undefined');
    await cp.evaluate(async ([pass, people]) => { await Carnet.create(pass); for (const x of people) await Carnet.save(x); }, [PERSO, people]);
  };
  C.disk = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('__disk') || '{"files":{}}'));
  C.put = (p, files, extra = {}) => p.evaluate(([files, extra]) => { const d = JSON.parse(localStorage.getItem('__disk') || '{"files":{},"write":null,"read":null,"perm":"granted"}'); Object.assign(d.files, files); Object.assign(d, extra); localStorage.setItem('__disk', JSON.stringify(d)); }, [files, extra]);
  C.plan = (p, plan) => p.evaluate((pl) => localStorage.setItem('__plan', JSON.stringify(pl)), plan);
  C.clip = (p) => p.evaluate(() => localStorage.getItem('__clip'));
  return C;
}
const vis = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
const settle = (p, ms = 500) => p.waitForTimeout(ms);
const waitIdle = (p) => p.waitForFunction(() => ![...document.querySelectorAll('.status')].some((e) => e.textContent === 'Un instant…'), null, { timeout: 60000 }).catch(() => {});
const txt = (p, sel) => p.evaluate((s) => ((document.querySelector(s) || {}).innerText || '').replace(/[\u00a0\u202f]/g, ' '), sel);
const payloadOf = (text) => JSON.parse(JSON.parse(text).payload);
const AG = (k, name) => ({ id: 'custom-' + k.repeat(4), name, url: `https://photos-${k}.example.org/s?q={q}` });

async function share(C, p, { go = true } = {}) {
  await p.click('#rubs a[data-rub="partage"]'); await settle(p, 300);
  await p.click('#publishBtn'); await waitIdle(p); await settle(p, 600);
  if (await vis(p, '#pubPickInPlace')) { await C.plan(p, { open: [F] }); await p.click('#pubPickInPlace'); await waitIdle(p); await settle(p, 800); }
  if (go && await vis(p, '#publishGo')) { await p.click('#publishGo'); await waitIdle(p); await settle(p, 1000); }
}
const copyFile = async (C1, p1, C2, p2) => { const t = (await C1.disk(p1)).files[F]; await C2.put(p2, { [F]: t }); return t; };
const equipe = async (p) => { await p.click('#rubs a[data-rub="equipe"]'); await settle(p, 300); };
const openStop = async (p) => { await equipe(p); await p.click('#stopOpen'); await settle(p, 300); };

(async () => {
  // ---------- A : une rédaction, une fiche du carnet partagée, version 1 ----------
  const martine = { firstName: 'Martine', lastName: 'Dupont', email: 'martine@example.org' };
  const A = await computer({ customAgencies: [AG('a', 'Photothèque A')] });
  await A.carnet([martine]);
  let a = await A.page();
  await a.click('#choiceNew'); await settle(a);
  await a.fill('#nrName', NAME); await a.fill('#nrLabel', 'Camille Martin');
  await a.click('#createGo'); await a.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
  if (await vis(a, '#gBookGo')) { await a.click('#gBookGo'); await waitIdle(a); await settle(a, 600); }
  await a.click('#gContentGo'); await a.waitForSelector('#gFile:not([hidden])');
  await A.plan(a, { save: [F] });
  await a.click('#gPublish'); await a.waitForSelector('#gTeam:not([hidden])', { timeout: 30000 });
  await a.click('#gFinish'); await settle(a, 800);
  const invite = await a.evaluate(() => document.getElementById('inviteCode').textContent.trim());
  const v1 = (await A.disk(a)).files[F];
  check('départ : version 1 partagée, avec le carnet de la rédaction', payloadOf(v1).version === 1 && Boolean(payloadOf(v1).carnet), JSON.stringify(Object.keys(payloadOf(v1))));

  // ---------- Options d'un ordinateur d'admin : pas d'étapes (constat de départ) ----------
  let o = await A.opts();
  check('constat : ordinateur d’admin, les Options n’ont que « Administrer la rédaction » (pas d’étapes)', !(await vis(o, '#redactionSteps')) && !(await vis(o, '#redactionState')) && (await txt(o, '#redactionAdminOpen')) === 'Administrer la rédaction', await txt(o, '#redactionBox'));
  await o.close();

  // ---------- Seul admin, sans sauvegarde ----------
  await openStop(a);
  check('seul admin sans sauvegarde : la ligne le dit', (await txt(a, '#stopText')) === "Personne ne pourra plus partager de nouvelle version. Sauvegardez d'abord vos droits d'admin pour pouvoir revenir.", await txt(a, '#stopText'));
  check('seul admin sans sauvegarde : « Sauvegarder mes droits d’admin… » dans la boîte, « Sauvegarder » principal, « Ne plus administrer » secondaire et « Annuler »',
    (await vis(a, '#stopBackup')) && (await txt(a, '#stopGo')) === 'Ne plus administrer' && await a.evaluate(() => document.getElementById('stopBackup').classList.contains('primary') && document.getElementById('stopGo').classList.contains('secondary')) && (await txt(a, '#stopCancel')) === 'Annuler');
  check('la boîte ne bloque rien : « Ne plus administrer » est actif', await a.evaluate(() => !document.getElementById('stopGo').disabled));
  await shot(a, 'owner-1-stop-alone', '#verifyBox .. #stopBox');
  await a.click('#stopBackup'); await settle(a, 400);
  check('« Sauvegarder mes droits d’admin… » : la boîte de sauvegarde s’ouvre, celle-ci se ferme', (await vis(a, '#backupBox')) && !(await vis(a, '#stopBox')));
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('#backupGo')]);
  const bpath = path.join(TMP, 'cle.json'); await dl.saveAs(bpath);
  const backup = fs.readFileSync(bpath, 'utf8');
  await settle(a, 600);

  // ---------- Seul admin, sauvegarde faite ----------
  await openStop(a);
  check('sauvegarde faite : « Vous pourrez redevenir admin avec votre sauvegarde. », sans bouton de sauvegarde', (await txt(a, '#stopText')) === 'Vous pourrez redevenir admin avec votre sauvegarde.' && !(await vis(a, '#stopBackup')), await txt(a, '#stopText'));
  await shot(a, 'owner-2-stop-saved', '#verifyBox .. #stopBox');
  await a.click('#stopCancel'); await settle(a, 200);
  check('Annuler ferme la boîte, le focus revient au lien', !(await vis(a, '#stopBox')) && await a.evaluate(() => document.activeElement.id === 'stopOpen'));

  // ---------- B rejoint les admins ; version 2 ----------
  const B = await computer({ customAgencies: [AG('b', 'Agence de Bruno')] });
  await B.carnet([]);
  const b = await B.page();
  await b.click('#choiceJoin'); await settle(b);
  await b.fill('#nrLabel', 'Bruno Petit'); await b.click('#createGo'); await waitIdle(b); await settle(b, 1200);
  await b.click('#gCodeCopy'); const bcode = await B.clip(b);
  await b.click('#gCodeGo'); await settle(b, 400);
  await equipe(a);
  await a.click('#addAdminOpen'); await a.fill('#addAdminCode', bcode); await a.click('#addAdminGo'); await waitIdle(a); await settle(a, 600);
  await share(A, a); // v2
  await copyFile(A, a, B, b);
  await B.plan(b, { open: [F] });
  await b.click('#gTake'); await waitIdle(b); await settle(b, 1000);
  await b.fill('#takeCode', invite); await b.click('#takeGo'); await waitIdle(b); await settle(b, 1200);
  check('B est admin : il a repris la version 2', Number((await B.store('redactionAdmin')).lastPublished) === 2, JSON.stringify(await B.store('redactionAdmin')));

  // ---------- Plusieurs admins : la ligne, puis le changement ----------
  await openStop(a);
  check('plusieurs admins : « Les autres admins continuent de partager. »', (await txt(a, '#stopText')) === 'Les autres admins continuent de partager.' && !(await vis(a, '#stopBackup')), await txt(a, '#stopText'));
  await shot(a, 'owner-3-stop-others', '#verifyBox .. #stopBox');
  const secBefore = await a.evaluate(() => Carnet.adminGet());
  const agsBefore = await A.store('customAgencies');
  const personalBefore = await a.evaluate(() => Carnet.list().filter((x) => !x.redaction).map((x) => [x.id, x.email, x.modified]));
  await a.click('#stopGo'); await waitIdle(a); await settle(a, 1500);
  const trust = await A.store('redactionTrust');
  check('changement : relié à la rédaction, par le fichier partagé d’ici (aucun code, aucun fichier à choisir)', trust && trust.newsroomId === payloadOf(v1).newsroom.id && trust.name === NAME && trust.mode === 'linked', JSON.stringify(trust));
  check('la version partagée d’ici est appliquée : version 2, rien « à appliquer »', trust.lastVersion === 2 && trust.lastSeenVersion === 2, JSON.stringify(trust));
  const base = await A.store('redactionBase');
  check('la base de la fusion est la version 2 (agences du fichier)', base && Array.isArray(base.agencies) && base.agencies.some((x) => x.id === 'custom-aaaa'), JSON.stringify(base && Object.keys(base)));
  check('droits d’admin retirés de cet ordinateur (redactionAdmin, guide)', !(await A.store('redactionAdmin')) && !(await A.store('redactionGuide')));
  check('secrets d’admin retirés du carnet (meta.admin)', (await a.evaluate(() => Carnet.adminGet())) === null);
  const disk = await A.disk(a);
  check('le fichier partagé d’ici est maintenant le fichier suivi', disk.read === F && !disk.write, JSON.stringify([disk.read, disk.write]));
  const local = JSON.stringify(await A.all());
  check('rien de secret dans chrome.storage.local (clé privée, clé de lecture)', !local.includes(secBefore.priv) && !local.includes(secBefore.readKey));
  const list = await a.evaluate(() => Carnet.list().map((x) => ({ red: Boolean(x.redaction), email: x.email, id: x.id, modified: x.modified })));
  check('la partie Carnet est reprise : les fiches de la rédaction sont dans le carnet', list.some((x) => x.red && x.email === 'martine@example.org') && trust.carnetApplied === true, JSON.stringify(list));
  const personalAfter = list.filter((x) => !x.red).map((x) => [x.id, x.email, x.modified]);
  check('fiches personnelles inchangées', JSON.stringify(personalAfter) === JSON.stringify(personalBefore), JSON.stringify([personalBefore, personalAfter]));
  check('agences inchangées', JSON.stringify(await A.store('customAgencies')) === JSON.stringify(agsBefore));
  check('clé de lecture : plus en session une fois le carnet appliqué (le carnet la garde, chiffrée)', !(await A.session('redactionReadKey')));
  check('la page : « ✓ Cet ordinateur reçoit maintenant la configuration de « … » », en titre, le focus dessus', (await txt(a, '#switchedTitle')) === `✓ Cet ordinateur reçoit maintenant la configuration de « ${NAME} ».`
    && (await vis(a, '#switchedView')) && (await a.evaluate(() => document.activeElement.id)) === 'switchedTitle', await txt(a, '#switchedView'));
  check('la page : pas de formulaire « Rejoindre les admins » d’emblée ; « Ouvrir les Options » et « Devenir admin… »', !(await vis(a, '#guide')) && !(await vis(a, '#adminView'))
    && (await txt(a, '#switchedOpts')) === 'Ouvrir les Options' && (await txt(a, '#switchedAdmin')) === 'Devenir admin…', await txt(a, '#switchedView'));
  await shot(a, 'owner-4-after-page');
  await a.click('#switchedAdmin'); await settle(a, 300);
  check('« Devenir admin… » : l’état d’un ordinateur relié (« Rejoindre les admins de « … » »)', (await txt(a, '#createFormTitle')) === `Rejoindre les admins de « ${NAME} »` && (await vis(a, '#gOtherLine')) && !(await vis(a, '#switchedView')), await txt(a, '#guide'));
  o = await A.opts();
  const state = await txt(o, '#redactionState');
  check('Options : « ✓ Relié à « … » », version 2, rien à appliquer', state.includes(`✓ Relié à « ${NAME} »`) && state.includes('version 2') && !state.includes('à appliquer'), state);
  check('Options : « Vérifier maintenant », « Devenir admin… », pas d’étapes, pas de dialogue', (await vis(o, '#redactionCheck')) && (await txt(o, '#redactionAdminOpen')) === 'Devenir admin…' && !(await vis(o, '#redactionSteps')) && !(await vis(o, '#redactionApply')), await txt(o, '#redactionBox'));
  await shot(o, 'owner-5-after-options');
  await o.click('#redactionCheck'); await settle(o, 1200);
  check('Vérifier maintenant : « ✓ À jour : version 2. »', (await txt(o, '#redactionMsg')).includes('À jour : version 2'), await txt(o, '#redactionMsg'));
  await o.close();

  // ---------- Version plus récente d'un autre admin : le dialogue habituel, sans conflit ----------
  await B.set({ customAgencies: [...((await B.store('customAgencies')) || []), AG('d', 'Photothèque D')] }); await settle(b, 600);
  await share(B, b); // v3
  await copyFile(B, b, A, a);
  o = await A.opts();
  check('version 3 de B : « version 3 à appliquer · Appliquer… »', (await txt(o, '#redactionState')).includes('version 3 à appliquer'), await txt(o, '#redactionState'));
  if (!(await vis(o, '#redactionApply'))) { await o.click('#redactionApplyPending'); await settle(o, 1200); }
  check('version 3 de B : Appliquer… ouvre le dialogue, ses agences (Agences + 2), aucun conflit pour ce que cet ordinateur a partagé', (await vis(o, '#redactionApply')) && (await txt(o, '#redactionApplyParts')).includes('Agences + 2') && !(await vis(o, '#redactionApplyConflicts')), await txt(o, '#redactionApply'));
  await o.click('#redactionApplyOk'); await settle(o, 1200);
  check('appliquée : version 3, l’agence de B est là', (await A.store('redactionTrust')).lastVersion === 3 && (await A.store('customAgencies')).some((x) => x.id === 'custom-dddd'));
  await o.close();

  // ---------- Revenir : récupérer ses droits avec la sauvegarde, puis reprendre ----------
  await a.reload(); await a.waitForFunction(() => document.body.dataset.ready === '1');
  await a.click('#gRecover'); await settle(a, 300);
  await A.plan(a, { open: ['C:/cle.json'] }); await A.put(a, { 'C:/cle.json': backup });
  await a.click('#restoreBtn'); await waitIdle(a); await settle(a, 400);
  await a.fill('#restorePass', PERSO);
  await a.click('#restoreGo'); await waitIdle(a); await settle(a, 1500);
  check('retour par la sauvegarde : droits récupérés, « Reprendre » d’abord', Boolean(await A.store('redactionAdmin')) && (await vis(a, '#takeBtn')), await txt(a, '#edition'));
  await A.plan(a, { open: [F] });
  await a.click('#takeBtn'); await waitIdle(a); await settle(a, 800);
  if (await vis(a, '#takeCode')) await a.fill('#takeCode', invite);
  await a.click('#takeGo'); await waitIdle(a); await settle(a, 1200);
  check('retour par la sauvegarde : version 3 reprise, la page d’admin revient', Number((await A.store('redactionAdmin')).lastPublished) === 3 && (await vis(a, '#adminView')), await txt(a, '#takeMsg') + ' | ' + JSON.stringify(await A.store('redactionAdmin')));

  // ---------- Admin retiré : « Recevoir dans les Options » passe à la réception ----------
  await equipe(b);
  await b.evaluate(() => { const li = [...document.querySelectorAll('#adminList li')].find((x) => x.textContent.includes('Camille')); li.querySelector('.adm-revoke').click(); });
  await settle(b, 200);
  await b.click('#adminList .adm-revoke-go'); await waitIdle(b); await settle(b, 500);
  await share(B, b); // v4 : Camille retirée
  await copyFile(B, b, A, a);
  await share(A, a, { go: false });
  check('retiré : « Vous n’êtes plus admin »', await vis(a, '#edRemoved'), await txt(a, '#edition'));
  await a.click('#removedOpts'); await waitIdle(a); await settle(a, 1500);
  const t2 = await A.store('redactionTrust');
  check('retiré : « Recevoir dans les Options » relie cet ordinateur (plus d’impasse) ; la version du retrait, pas reprise d’ici, reste à appliquer', t2 && t2.lastVersion === 3 && t2.lastSeenVersion === 4 && !(await A.store('redactionAdmin')), JSON.stringify(t2));
  const pages = A.ctx.pages().filter((x) => x.url().includes('popup.html'));
  for (const x of pages) await x.close();
  o = await A.opts();
  check('retiré : les Options montrent « Relié à « … » », version 4 à appliquer', (await txt(o, '#redactionState')).includes(`Relié à « ${NAME} »`) && (await txt(o, '#redactionState')).includes('version 4 à appliquer') && !(await vis(o, '#redactionSteps')), await txt(o, '#redactionBox'));
  await o.close();

  // ---------- Devenir admin… : rejoindre les admins ----------
  await a.reload(); await a.waitForFunction(() => document.body.dataset.ready === '1');
  await a.fill('#nrLabel', 'Camille Martin'); await a.click('#createGo'); await waitIdle(a); await settle(a, 1200);
  await a.click('#gCodeCopy'); const acode = await A.clip(a);
  await a.click('#gCodeGo'); await settle(a, 400);
  await equipe(b);
  await b.click('#addAdminOpen'); await b.fill('#addAdminCode', acode); await b.click('#addAdminGo'); await waitIdle(b); await settle(b, 600);
  await share(B, b); // v5 : Camille de nouveau admin
  await copyFile(B, b, A, a);
  await A.plan(a, { open: [F] });
  await a.click('#gTake'); await waitIdle(a); await settle(a, 1000);
  if (await vis(a, '#takeCode')) await a.fill('#takeCode', invite);
  await a.click('#takeGo'); await waitIdle(a); await settle(a, 1200);
  check('retour en rejoignant : admin de nouveau, version 5 reprise', Number((await A.store('redactionAdmin') || {}).lastPublished) === 5 && !(await A.store('redactionAdmin')).joining, await txt(a, '#takeMsg'));

  // ---------- Fichier inaccessible au moment du changement ----------
  await B.put(b, {}, { offline: true });
  await openStop(b);
  await b.click('#stopGo'); await waitIdle(b); await settle(b, 1500);
  const t3 = await B.store('redactionTrust');
  check('inaccessible : le changement se fait quand même', t3 && t3.lastVersion === 5 && !(await B.store('redactionAdmin')) && (await b.evaluate(() => Carnet.adminGet())) === null, JSON.stringify(t3));
  check('inaccessible : la partie Carnet attend la prochaine lecture (carnetLost), clé de lecture en session', t3.carnetLost === true && Boolean(await B.session('redactionReadKey')), JSON.stringify(t3));
  check('inaccessible : rien de secret dans chrome.storage.local', !JSON.stringify(await B.all()).includes((await B.session('redactionReadKey')).keyRaw));
  o = await B.opts();
  check('inaccessible : à l’ouverture, la ligne le dit ; les Options proposent « Réessayer »', (await txt(o, '#redactionLineText')).includes('Hors du bureau') && (await txt(o, '#redactionCheck')) === 'Réessayer', await txt(o, '#redactionLineText') + ' | ' + await txt(o, '#redactionBox'));
  await shot(o, 'stop-offline-options');
  await B.put(o, {}, { offline: false });
  await o.click('#redactionCheck'); await settle(o, 1500);
  const parts = await o.$$eval('#redactionApplyParts input', (xs) => xs.map((x) => x.value));
  check('de retour sur le réseau : Réessayer propose la partie Carnet seule', (await vis(o, '#redactionApply')) && JSON.stringify(parts) === '["carnet"]', JSON.stringify(parts) + ' | ' + await txt(o, '#redactionBox'));
  await o.click('#redactionApplyOk'); await settle(o, 1500);
  const t4 = await B.store('redactionTrust');
  check('partie Carnet appliquée : plus de carnetLost, version 5 toujours appliquée', !t4.carnetLost && t4.lastVersion === 5 && t4.carnetApplied === true, JSON.stringify(t4));
  await o.close();

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await A.ctx.close(); await B.ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack); process.exit(1); });
