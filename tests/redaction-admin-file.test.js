// Page Rédaction, côté admin : le fichier partagé qui pose problème (simulation de décembre 2026, pertes 3 à 6 et
// blocage 17). Chaque cause a son message et sa première action (Réessayer d'abord quand ce peut être passager, puis
// Choisir de nouveau le fichier, puis un autre emplacement) ; un premier partage ne remplace jamais un fichier de
// rédaction déjà là ; un fichier déplacé ou un nouveau code d'invitation laisse un rappel qui reste jusqu'à la copie du
// message pour l'équipe, et le message le dit. Le disque partagé est une doublure de redaction-file.js (localStorage).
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
    async pickSave(name) { const path = shift('save'); if (!path) return null; const d = L(); d.dir = path.replace(/[^/]*$/, ''); S(d); if (d.files[path]) return { exists: { text: d.files[path], name: base(path) } }; d.files[path] = ''; d.write = path; S(d); return 'picked'; },
    async saveIn(name) { const d = L(); if (!d.dir) return null; const path = d.dir + name; if (d.files[path]) return { exists: { text: d.files[path], name } }; d.files[path] = ''; d.write = path; S(d); return 'picked'; },
    async pickWrite() { const path = shift('open'); if (!path) return null; const d = L(); d.write = path; S(d); return { name: base(path) }; },
    async askWrite() { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.perm === 'denied') return { ok: false, reason: 'denied' }; return { ok: true }; },
    async write(text) { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.perm === 'denied') return { ok: false, reason: 'denied' }; if (d.files[d.write] === undefined) return { ok: false, reason: 'missing' }; d.files[d.write] = text; S(d); return { ok: true }; },
    async readWritten() { const d = L(); if (!d.write) return { ok: false, reason: 'none' }; if (d.perm === 'denied') return { ok: false, reason: 'denied' }; if (d.offline) return { ok: false, reason: 'offline' }; const t = d.files[d.write]; if (t === undefined) return { ok: false, reason: 'missing' }; return { ok: true, text: t, name: base(d.write), modified: 1 }; },
    async forget(w) { const d = L(); d[w] = null; S(d); },
    async keepExisting() {},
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
  const A = await computer({ customAgencies: [AG('a', 'Photothèque A')] });
  await A.carnet([]);
  let a = await A.page();
  const disk = (fn) => a.evaluate((src) => { const d = JSON.parse(localStorage.getItem('__disk')); (0, eval)(src)(d); localStorage.setItem('__disk', JSON.stringify(d)); }, fn.toString());
  // Une autre rédaction a déjà son fichier, sous le nom proposé, dans le dossier partagé.
  const other = await a.evaluate(async () => {
    const k = await redactionGenerateKey();
    return JSON.stringify(await redactionSign({ newsroom: { id: 'nr-autre', name: 'Autre journal' }, version: 7, publishedAt: '2026-12-01T10:00:00Z', keys: [{ pub: k.pub, label: 'X' }], config: {} }, k.priv, k.pub));
  });
  await A.put(a, { [F]: other });

  // ---------- 4. Premier partage : le fichier d'une autre rédaction n'est jamais remplacé ----------
  await a.click('#choiceNew'); await settle(a);
  await a.fill('#nrName', 'Service photo — Exemple'); await a.fill('#nrLabel', 'Camille Martin');
  await a.click('#createGo'); await a.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
  await a.click('#gContentGo'); await a.waitForSelector('#gFile:not([hidden])');
  await A.plan(a, { save: [F] });
  await a.click('#gPublish'); await waitIdle(a); await settle(a, 800);
  check('4. premier partage, fichier d’une autre rédaction en place : pas touché, ce qu’il est est dit', (await A.disk(a)).files[F] === other
    && (await txt(a, '#gPubMsg')).includes('Autre journal') && (await txt(a, '#gPubMsg')).includes("n'a pas été touché"), await txt(a, '#gPubMsg'));
  await shot(a, '04-exists-other');
  check('4. un autre nom est proposé, dans le même dossier', (await vis(a, '#pubNameBox')) && (await a.inputValue('#pubNameIn')) === 'tabulapix-service-photo-exemple.tabulapix', await a.inputValue('#pubNameIn').catch(() => ''));
  await a.click('#pubNameGo'); await waitIdle(a); await settle(a, 1000);
  const F2 = 'P:/Photo/TabulaPix/tabulapix-service-photo-exemple.tabulapix';
  check('4. partagé sous l’autre nom ; le fichier de l’autre rédaction intact', (await vis(a, '#gTeam')) && payloadOf((await A.disk(a)).files[F2]).version === 1 && (await A.disk(a)).files[F] === other, await txt(a, '#gPubMsg'));
  await a.click('#gFinish'); await settle(a, 600);

  // ---------- 3 et 17. Dossier inaccessible, introuvable, accès refusé, fichier illisible ----------
  await disk((d) => { d.offline = true; });
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  await shot(a, '03-offline');
  check('3. dossier inaccessible : son message, « Réessayer » d’abord, pas d’autre emplacement proposé', (await txt(a, '#pubMsg')).startsWith('Dossier partagé inaccessible')
    && (await vis(a, '#pubRetry')) && !(await vis(a, '#pubElsewhere')), await txt(a, '#pubMsg'));
  await disk((d) => { d.offline = false; });
  await a.click('#pubRetry'); await waitIdle(a); await settle(a, 500);
  check('3. de retour sur le réseau, « Réessayer » : le résumé, sans rien changer d’autre', await vis(a, '#pubConfirm'), await txt(a, '#pubMsg'));
  await a.click('#publishCancel');
  await disk((d) => { d.perm = 'denied'; });
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  await shot(a, '17-denied');
  check('17. accès refusé : quoi faire (Réessayer puis Autoriser), « Réessayer » et « Choisir de nouveau le fichier… », pas d’autre emplacement', (await txt(a, '#pubMsg')).includes('Autoriser')
    && (await vis(a, '#pubRetry')) && (await vis(a, '#pubRepick')) && !(await vis(a, '#pubElsewhere')), await txt(a, '#pubMsg'));
  await disk((d) => { d.perm = 'granted'; });
  const good = (await A.disk(a)).files[F2];
  await A.put(a, { [F2]: good.slice(0, 80) });
  await a.click('#pubRetry'); await waitIdle(a); await settle(a, 500);
  await shot(a, '17-unreadable');
  check('17. fichier illisible (en cours d’enregistrement) : « Réessayer dans un instant », bouton Réessayer', (await txt(a, '#pubMsg')).includes('Réessayez dans un instant') && await vis(a, '#pubRetry'), await txt(a, '#pubMsg'));
  await A.put(a, { [F2]: good });

  // ---------- 5. Fichier déplacé : choisi de nouveau, puis le rappel pour l'équipe reste jusqu'à la copie ----------
  const F3 = 'Q:/Nouveau/tabulapix-service-photo-exemple.tabulapix';
  await disk((d) => { d.files['Q:/Nouveau/tabulapix-service-photo-exemple.tabulapix'] = d.files['P:/Photo/TabulaPix/tabulapix-service-photo-exemple.tabulapix']; delete d.files['P:/Photo/TabulaPix/tabulapix-service-photo-exemple.tabulapix']; });
  await a.click('#pubRetry'); await waitIdle(a); await settle(a, 500);
  await shot(a, '05-missing');
  check('5. fichier introuvable : Réessayer, Choisir de nouveau le fichier…, puis un autre emplacement', (await txt(a, '#pubMsg')).startsWith('Fichier de la rédaction introuvable')
    && (await vis(a, '#pubRetry')) && (await vis(a, '#pubRepick')) && (await vis(a, '#pubElsewhere')), await txt(a, '#pubMsg'));
  await A.plan(a, { open: [F3] });
  await a.click('#pubRepick'); await waitIdle(a); await settle(a, 600);
  await a.click('#publishGo'); await waitIdle(a); await settle(a, 1000);
  check('5. partagé au nouvel emplacement', payloadOf((await A.disk(a)).files[F3]).version === 2, await txt(a, '#pubMsg'));
  await shot(a, '05-moved-notice');
  check('5. rappel : chaque personne doit choisir de nouveau le fichier ; le message le dit ; l’emplacement redemandé', (await txt(a, '#teamNotice')).includes('changé de place')
    && (await txt(a, '#pubDoneText')).includes('Choisir de nouveau le fichier') && await vis(a, '#placeAsk'), await txt(a, '#teamNotice') + ' | ' + await txt(a, '#pubDoneText'));
  await a.reload(); await a.waitForFunction(() => document.body.dataset.ready === '1');
  check('5. le rappel reste après un rechargement', (await vis(a, '#teamNotice')) && (await txt(a, '#teamNotice')).includes('changé de place'));
  await a.click('#pubDoneCopy'); await settle(a, 500);
  check('5. message copié : le rappel s’en va', !(await vis(a, '#teamNotice')) && (await A.clip(a)).includes('Choisir de nouveau le fichier'), await txt(a, '#teamNotice'));

  // ---------- 6. Nouveau code d'invitation : le rappel reste jusqu'à la copie du message ----------
  await a.click('#rubs a[data-rub="equipe"]'); await settle(a, 300);
  await a.click('#inviteChange'); await a.click('#inviteChangeGo'); await waitIdle(a); await settle(a, 400);
  await a.click('#rubs a[data-rub="partage"]'); await settle(a, 300);
  await shot(a, '06-code-wait');
  check('6. code changé : partager d’abord, puis envoyer le message (rappel)', (await txt(a, '#teamNotice')).startsWith("Nouveau code d'invitation"), await txt(a, '#teamNotice'));
  await a.click('#publishBtn'); await waitIdle(a); await settle(a, 500);
  await a.click('#publishGo'); await waitIdle(a); await settle(a, 1000);
  await a.waitForTimeout(13000);
  await shot(a, '06-code-notice');
  check('6. après le partage, le rappel est toujours là après 13 s', (await txt(a, '#teamNotice')).includes('chaque personne doit coller le nouveau code'), await txt(a, '#teamNotice'));
  await a.reload(); await a.waitForFunction(() => document.body.dataset.ready === '1');
  check('6. et après un rechargement, avec le message prêt à copier', (await vis(a, '#teamNotice')) && (await vis(a, '#pubDoneCopy')) && (await txt(a, '#pubDoneText')).includes('Nouveau code'), await txt(a, '#pubDoneText'));
  await a.click('#pubDoneCopy'); await settle(a, 500);
  check('6. message copié : le rappel s’en va', !(await vis(a, '#teamNotice')));

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await A.ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack); process.exit(1); });
