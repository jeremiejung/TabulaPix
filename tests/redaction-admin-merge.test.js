// Page Rédaction, côté admin : partager part de la dernière version de l'équipe (simulation de décembre 2026, pertes 1,
// 2 et 18, et le blocage 16). Reprendre ramène la configuration partagée sur cet ordinateur (fusion, conflits montrés) ;
// partager après un autre admin reprend sa version puis ajoute mes changements par-dessus, sans jamais retirer les siens ;
// après une récupération des droits, « Reprendre » passe devant « Partager » ; Repartir du fichier montre ce qui change
// ici puis l'applique ; un admin retiré lit « Vous n'êtes plus admin ». Deux profils Chromium (deux ordinateurs) ; le
// disque partagé est une doublure de redaction-file.js gardée dans localStorage, recopiée d'un profil à l'autre.
const { launch: launchExt, check } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path');
const [EXT] = process.argv.slice(2);
const F = 'P:/Photo/TabulaPix/tabulapix-redaction.tabulapix';
const PERSO = 'phrase du carnet personnel assez longue';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tabulapix-merge-'));

// Disque virtuel (localStorage de l'origine de l'extension : partagé entre onglets, gardé au rechargement). __plan :
// fichiers rendus par les sélecteurs, dans l'ordre.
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
    async pickSave(name) { const path = shift('save'); if (!path) return null; const d = L(); if (d.files[path]) return { exists: { text: d.files[path], name: base(path) } }; d.files[path] = ''; d.write = path; S(d); return 'picked'; },
    async saveIn(name) { const d = L(); const dir = (d.write || shift('save') || 'P:/x/').replace(/[^/]*$/, ''); const path = dir + name; if (d.files[path]) return { exists: { text: d.files[path], name } }; d.files[path] = ''; d.write = path; S(d); return 'picked'; },
    async pickWrite() { const path = shift('open'); if (!path) return null; const d = L(); d.write = path; S(d); return { name: base(path) }; },
    async askWrite() { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.perm === 'denied') return { ok: false, reason: 'denied' }; return { ok: true }; },
    async write(text) { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.perm === 'denied') return { ok: false, reason: 'denied' }; if (d.files[d.write] === undefined) return { ok: false, reason: 'missing' }; d.files[d.write] = text; S(d); return { ok: true }; },
    async readWritten() { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.perm === 'denied') return { ok: false, reason: 'denied' }; if (d.offline) return { ok: false, reason: 'offline' }; const t = d.files[d.write]; if (t === undefined) return { ok: false, reason: 'missing' }; return { ok: true, text: t, name: base(d.write), modified: 1 }; },
    async forget(w) { const d = L(); d[w] = null; S(d); },
  };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { localStorage.setItem('__clip', t); } }, configurable: true });
};

const errs = [];
// Captures (FIX_SHOTS=<dossier>) : les écrans des nouveaux messages.
const SHOTS = process.env.FIX_SHOTS || '';
const shot = (p, name) => (SHOTS ? p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }).catch(() => {}) : null);
async function computer(storage = {}) {
  const { ctx, sw, id } = await launchExt(EXT, { acceptDownloads: true, viewport: { width: 1100, height: 900 } });
  const C = { ctx, sw, id };
  C.store = (k) => sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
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
  C.clip = (p) => p.evaluate(() => localStorage.getItem('__clip'));
  return C;
}
const vis = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
const settle = (p, ms = 500) => p.waitForTimeout(ms);
const waitIdle = (p) => p.waitForFunction(() => ![...document.querySelectorAll('.status')].some((e) => e.textContent === 'Un instant…'), null, { timeout: 60000 }).catch(() => {});
const txt = (p, sel) => p.evaluate((s) => (document.querySelector(s) || {}).innerText || '', sel);
const payloadOf = (text) => JSON.parse(JSON.parse(text).payload);
const AG = (k, name) => ({ id: 'custom-' + k.repeat(4), name, url: `https://photos-${k}.example.org/s?q={q}` });

// Partager depuis la rubrique Partage ; le fichier existant est choisi si l'ordinateur ne le connaît pas. Rend le texte du résumé.
async function share(C, p, { go = true } = {}) {
  await p.click('#rubs a[data-rub="partage"]'); await settle(p, 300);
  await p.click('#publishBtn'); await waitIdle(p); await settle(p, 600);
  if (await vis(p, '#pubPickInPlace')) { await C.plan(p, { open: [F] }); await p.click('#pubPickInPlace'); await waitIdle(p); await settle(p, 800); }
  const summary = (await vis(p, '#pubConfirm')) ? await txt(p, '#pubConfirm') : '';
  if (go && await vis(p, '#publishGo')) { await p.click('#publishGo'); await waitIdle(p); await settle(p, 1000); }
  return summary;
}
const copyFile = async (C1, p1, C2, p2) => { const t = (await C1.disk(p1)).files[F]; await C2.put(p2, { [F]: t }); return t; };

(async () => {
  // ---------- Premier ordinateur : la rédaction partagée (v1, puis v2 avec une agence de plus), sauvegarde ----------
  const A = await computer({ customAgencies: [AG('a', 'Photothèque A')] });
  await A.carnet([]);
  const a = await A.page();
  await a.click('#choiceNew'); await settle(a);
  await a.fill('#nrName', 'Service photo — Exemple'); await a.fill('#nrLabel', 'Camille Martin');
  await a.click('#createGo'); await a.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
  await a.click('#gContentGo'); await a.waitForSelector('#gFile:not([hidden])');
  await A.plan(a, { save: [F] });
  await a.click('#gPublish'); await a.waitForSelector('#gTeam:not([hidden])', { timeout: 30000 });
  await a.click('#gFinish'); await settle(a, 800);
  const invite = await a.evaluate(() => document.getElementById('inviteCode').textContent.trim());
  await a.click('#rubs a[data-rub="equipe"]'); await settle(a, 300);
  await a.click('#backupKey'); await a.check('#bkModeOther'); await a.fill('#bkPass1', 'phrase de sauvegarde longue'); await a.fill('#bkPass2', 'phrase de sauvegarde longue');
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('#backupGo')]);
  const bpath = path.join(TMP, 'cle.json'); await dl.saveAs(bpath);
  const backup = fs.readFileSync(bpath, 'utf8');
  await A.set({ customAgencies: [AG('a', 'Photothèque A'), AG('c', 'Photothèque C')] });
  await settle(a, 600);
  await share(A, a);
  const v2 = (await A.disk(a)).files[F];
  check('départ : version 2 partagée avec deux agences', payloadOf(v2).version === 2 && payloadOf(v2).config.agencies.filter((x) => !x.builtin).length === 2, JSON.stringify(payloadOf(v2).config.agencies.filter((x) => !x.builtin)));

  // ---------- 18 et 1 : nouvel ordinateur, droits récupérés, puis Reprendre ----------
  const N = await computer({ customAgencies: [] });
  await N.carnet([]);
  let n = await N.page();
  await N.put(n, { [F]: v2, 'C:/cle.json': backup });
  await n.click('#recoverBtn'); await settle(n, 300);
  await N.plan(n, { open: ['C:/cle.json'] });
  await n.click('#restoreBtn'); await waitIdle(n); await settle(n, 400);
  await n.fill('#restorePass', 'phrase de sauvegarde longue');
  await n.click('#restoreGo'); await waitIdle(n); await settle(n, 1500);
  const takePrimary = await n.evaluate(() => document.getElementById('takeBtn').classList.contains('primary') && document.getElementById('publishBtn').classList.contains('secondary'));
  check('18. droits récupérés : « Reprendre la dernière version… » est l’action principale, « Partager » passe derrière', takePrimary && await vis(n, '#takeBtn'), await txt(n, '#edition'));
  check('18. la ligne d’édition dit de reprendre d’abord (plus « Pas encore partagée »)', (await txt(n, '#pubState')).includes('reprenez d’abord') || (await txt(n, '#pubState')).includes("reprenez d'abord"), await txt(n, '#pubState'));
  await shot(n, '18-restored');
  check('18. pas de Premiers pas pour une rédaction déjà partagée', !(await vis(n, '#firstSteps')));
  await N.plan(n, { open: [F] });
  await n.click('#takeBtn'); await waitIdle(n); await settle(n, 800);
  const plan = await txt(n, '#takePlan');
  await shot(n, '01-take-plan');
  check('1. la reprise dit ce qui change sur cet ordinateur (Agences + 2)', plan.includes('Sur cet ordinateur') && plan.includes('Agences') && plan.includes('+ 2'), plan);
  check('1. sauvegarde récente : aucun code d’invitation demandé (elle le porte déjà)', !(await vis(n, '#takeCode')));
  await n.click('#takeGo'); await waitIdle(n); await settle(n, 1200);
  const nAgs = (await N.store('customAgencies')) || [];
  check('1. Reprendre ramène les agences de l’équipe sur cet ordinateur', ['custom-aaaa', 'custom-cccc'].every((id) => nAgs.some((x) => x.id === id)), JSON.stringify(nAgs));
  check('1. après la reprise : rien de nouveau à partager', (await txt(n, '#pubState')).includes('rien de nouveau à partager'), await txt(n, '#pubState'));
  const nSummary = await share(N, n, { go: false });
  await shot(n, '01-after-take-summary');
  check('1. Partager ensuite : aucun changement, aucune agence retirée', !nSummary.includes('−') && nSummary.includes('Aucun changement'), nSummary);
  await n.click('#publishCancel').catch(() => {});
  await N.ctx.close();

  // ---------- 2 : deux admins ; aucun ne retire les agences de l'autre ----------
  const B = await computer({ customAgencies: [AG('b', 'Agence de Bruno')] });
  await B.carnet([]);
  const b = await B.page();
  await b.click('#choiceJoin'); await settle(b);
  await b.fill('#nrLabel', 'Bruno Petit'); await b.click('#createGo'); await waitIdle(b); await settle(b, 1200);
  await b.click('#gCodeCopy'); const bcode = await B.clip(b);
  await b.click('#gCodeGo'); await settle(b, 400);
  await a.click('#rubs a[data-rub="equipe"]'); await settle(a, 300);
  await a.click('#addAdminOpen'); await a.fill('#addAdminCode', bcode); await a.click('#addAdminGo'); await waitIdle(a); await settle(a, 600);
  await share(A, a); // v3 : Bruno ajouté
  await copyFile(A, a, B, b);
  await B.plan(b, { open: [F] });
  await b.click('#gTake'); await waitIdle(b); await settle(b, 1000);
  await b.fill('#takeCode', invite); await b.click('#takeGo'); await waitIdle(b); await settle(b, 1200);
  const bAgs = (await B.store('customAgencies')) || [];
  check('2. Bruno reprend : les agences de l’équipe arrivent, la sienne reste', ['custom-aaaa', 'custom-cccc', 'custom-bbbb'].every((id) => bAgs.some((x) => x.id === id)), JSON.stringify(bAgs));
  // Camille ajoute une agence et partage (v4) ; Bruno partage ensuite, sans avoir repris.
  await A.set({ customAgencies: [AG('a', 'Photothèque A'), AG('c', 'Photothèque C'), AG('d', 'Photothèque D')] }); await settle(a, 600);
  await share(A, a);
  await copyFile(A, a, B, b);
  const bSummary = await share(B, b, { go: false });
  check('2. Bruno partage après Camille : sa version est reprise d’elle-même, puis le résumé ne montre que son ajout', bSummary.includes('Agences') && bSummary.includes('+ 1') && !bSummary.includes('−'), bSummary + ' | ' + await txt(b, '#pubMsg'));
  await shot(b, '02-auto-take-summary');
  check('2. un message dit que la version de Camille est reprise', (await txt(b, '#pubMsg')).includes('reprise'), await txt(b, '#pubMsg'));
  await b.click('#publishGo'); await waitIdle(b); await settle(b, 1000);
  const v5 = await copyFile(B, b, A, a);
  const ids5 = payloadOf(v5).config.agencies.filter((x) => !x.builtin).map((x) => x.id).sort();
  check('2. version 5 : les agences des deux admins (rien de retiré)', payloadOf(v5).version === 5 && JSON.stringify(ids5) === JSON.stringify(['custom-aaaa', 'custom-bbbb', 'custom-cccc', 'custom-dddd']), JSON.stringify([payloadOf(v5).version, ids5]));
  // Camille partage de nouveau sans rien changer : la version de Bruno arrive chez elle, rien n'est retiré.
  const aSummary = await share(A, a, { go: false });
  const aAgs = (await A.store('customAgencies')) || [];
  check('2. Camille partage ensuite : l’agence de Bruno arrive chez elle, aucun retrait', aAgs.some((x) => x.id === 'custom-bbbb') && !aSummary.includes('−'), aSummary + ' | ' + JSON.stringify(aAgs.map((x) => x.id)));
  await a.click('#publishCancel').catch(() => {});
  // Conflit : les deux renomment la même agence ; Bruno partage d'abord, Camille voit le conflit et garde la sienne.
  await B.set({ customAgencies: ((await B.store('customAgencies')) || []).map((x) => (x.id === 'custom-aaaa' ? { ...x, name: 'A (Bruno)' } : x)) });
  await A.set({ customAgencies: ((await A.store('customAgencies')) || []).map((x) => (x.id === 'custom-aaaa' ? { ...x, name: 'A (Camille)' } : x)) });
  await settle(b, 600);
  await share(B, b);
  await copyFile(B, b, A, a);
  await share(A, a, { go: false });
  const conflictRows = await a.$$eval('#takePlan input[data-id]', (xs) => xs.map((x) => x.closest('label').innerText));
  await shot(a, '02-conflict');
  check('2. même agence modifiée des deux côtés : Camille voit le conflit avant de partager', (await vis(a, '#takeBox')) && conflictRows.length === 1 && conflictRows[0].includes('A (Camille)'), JSON.stringify(conflictRows) + ' | ' + await txt(a, '#takeMsg'));
  await a.click('#takeGo'); await waitIdle(a); await settle(a, 1000);
  if (await vis(a, '#publishGo')) { await a.click('#publishGo'); await waitIdle(a); await settle(a, 1000); }
  const v7 = (await A.disk(a)).files[F];
  const a7 = payloadOf(v7).config.agencies.find((x) => x.id === 'custom-aaaa');
  check('2. conflit décoché : la version de Camille part, celle de Bruno n’était pas perdue en silence', payloadOf(v7).version === 7 && a7 && a7.name === 'A (Camille)', JSON.stringify([payloadOf(v7).version, a7]));

  // ---------- 16 : Bruno retiré, puis il essaie de partager ----------
  await a.click('#rubs a[data-rub="equipe"]'); await settle(a, 300);
  await a.click('#adminList .adm-revoke'); await settle(a, 200);
  await a.click('#adminList .adm-revoke-go'); await waitIdle(a); await settle(a, 500);
  await share(A, a);
  await copyFile(A, a, B, b);
  await share(B, b, { go: false });
  const removedMsg = await txt(b, '#takeMsg');
  check('16. admin retiré : « Vous n’êtes plus admin de « … » », pas « pas encore admin »', removedMsg.includes('Vous n') && removedMsg.includes('plus admin') && !removedMsg.includes('pas encore'), removedMsg);
  await shot(b, '16-removed');
  check('16. la page le garde : l’encart « Vous n’êtes plus admin » et plus de bouton Partager', (await vis(b, '#edRemoved')) && !(await vis(b, '#publishBtn')), await txt(b, '#edition'));

  // ---------- Repartir du fichier (seul admin sans sauvegarde) : ce qui change ici, puis appliqué ----------
  const R = await computer({ customAgencies: [] });
  await R.carnet([]);
  const r = await R.page();
  await R.put(r, { [F]: (await A.disk(a)).files[F] });
  await r.click('#recoverBtn'); await settle(r, 300);
  await R.plan(r, { open: [F] });
  await r.click('#restartBtn'); await waitIdle(r); await settle(r, 400);
  await r.fill('#restartCode', invite); await r.fill('#restartLabel', 'Camille Martin');
  await r.click('#restartGo'); await waitIdle(r); await settle(r, 800);
  const rPlan = await txt(r, '#restartPlan');
  await shot(r, 'restart-plan');
  check('Repartir : d’abord ce qui change sur cet ordinateur, rien d’écrit encore', rPlan.includes('Agences') && !(await R.store('redactionAdmin')), rPlan);
  await r.click('#restartGo'); await waitIdle(r); await settle(r, 1500);
  const rAgs = (await R.store('customAgencies')) || [];
  check('Repartir : la configuration de l’équipe est sur cet ordinateur', ['custom-aaaa', 'custom-cccc', 'custom-dddd'].every((id) => rAgs.some((x) => x.id === id)), JSON.stringify(rAgs));
  await R.ctx.close();

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await A.ctx.close(); await B.ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack); process.exit(1); });
