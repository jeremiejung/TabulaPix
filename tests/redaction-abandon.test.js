// Page Rédaction, Équipe : une rédaction jamais partagée (« Abandonner cette rédaction… ») et un nouvel admin en
// attente (« Ne plus rejoindre les admins… ») ont une sortie : ce qui a été préparé ici est effacé (droits dans le
// carnet, redactionAdmin, guide), rien de personnel ne change (agences, fiches), la page revient à l'accueil.
// Même boîte que « Ne plus administrer » ; doublure du disque partagé reprise de redaction-stop-admin. Données fictives.
const { launch: launchExt, check } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path');
const [EXT] = process.argv.slice(2);
const F = 'P:/Photo/TabulaPix/tabulapix-redaction.tabulapix';
const PERSO = 'phrase du carnet personnel assez longue';
const NAME = 'Service photo — Exemple';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tabulapix-abandon-'));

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
const AG = (k, name) => ({ id: 'custom-' + k.repeat(4), name, url: `https://photos-${k}.example.org/s?q={q}` });
const openEquipe = async (p) => {
  if (await vis(p, '#guideQuit')) { await p.click('#guideQuit'); await waitIdle(p); await settle(p, 600); }
  await p.click('#rubs a[data-rub="equipe"]'); await settle(p, 300);
};

(async () => {
  const martine = { firstName: 'Martine', lastName: 'Dupont', email: 'martine@example.org' };
  // ---------- Rédaction préparée, jamais partagée ----------
  const A = await computer({ customAgencies: [AG('a', 'Photothèque A')] });
  await A.carnet([martine]);
  let a = await A.page();
  await a.click('#choiceNew'); await settle(a);
  await a.fill('#nrName', NAME); await a.fill('#nrLabel', 'Camille Martin');
  await a.click('#createGo'); await a.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
  await openEquipe(a);
  check('jamais partagée : « Abandonner cette rédaction… » en bas d’Équipe', (await vis(a, '#stopLine')) && (await txt(a, '#stopOpen')) === 'Abandonner cette rédaction…', await txt(a, '#stopLine'));
  await a.click('#stopOpen'); await settle(a, 300);
  check('jamais partagée : la boîte le dit, « Abandonner » principal, pas de sauvegarde proposée',
    (await txt(a, '#stopText')) === "Rien n'a encore été partagé. La rédaction préparée ici sera effacée ; vos réglages, agences et fiches ne changent pas."
    && (await txt(a, '#stopGo')) === 'Abandonner' && await a.evaluate(() => document.getElementById('stopGo').classList.contains('primary')) && !(await vis(a, '#stopBackup')), await txt(a, '#stopBox'));
  await shot(a, 'owner-abandon-1', '#stopLine .. #stopBox');
  await a.click('#stopGo'); await waitIdle(a); await settle(a, 1000);
  check('abandonnée : droits retirés (redactionAdmin, guide, carnet)', !(await A.store('redactionAdmin')) && !(await A.store('redactionGuide')) && (await a.evaluate(() => Carnet.adminGet())) === null);
  check('abandonnée : agences et fiches inchangées', JSON.stringify((await A.store('customAgencies')).map((x) => x.id)) === '["custom-aaaa"]'
    && (await a.evaluate(() => Carnet.list().map((x) => x.email))).includes('martine@example.org'));
  check('abandonnée : l’accueil, avec « ✓ Rédaction « … » abandonnée. »', (await vis(a, '#gWelcome')) && (await txt(a, '#gAbandoned')) === `✓ Rédaction « ${NAME} » abandonnée.`, await txt(a, '#gAbandoned'));
  await shot(a, 'owner-abandon-2');

  // ---------- Nouvel admin en attente ----------
  const B = await computer();
  await B.carnet([]);
  let b = await B.page();
  await b.click('#choiceJoin'); await settle(b);
  await b.fill('#nrLabel', 'Sacha Petit');
  await b.click('#createGo'); await waitIdle(b); await settle(b, 1200);
  check('nouvel admin : la clé est créée, en attente', Boolean((await B.store('redactionAdmin') || {}).joining));
  await openEquipe(b);
  check('en attente : « Ne plus rejoindre les admins… »', (await vis(b, '#stopLine')) && (await txt(b, '#stopOpen')) === 'Ne plus rejoindre les admins…', await txt(b, '#stopLine'));
  await b.click('#stopOpen'); await settle(b, 300);
  check('en attente : la boîte le dit, « Ne plus rejoindre »', (await txt(b, '#stopText')) === "Votre code d'admin n'a pas encore été ajouté par un admin. La demande préparée ici sera effacée ; vos réglages, agences et fiches ne changent pas."
    && (await txt(b, '#stopGo')) === 'Ne plus rejoindre', await txt(b, '#stopBox'));
  await shot(b, 'owner-abandon-3', '#stopLine .. #stopBox');
  await b.click('#stopGo'); await waitIdle(b); await settle(b, 1000);
    check('plus en attente : droits retirés, l’accueil le dit', !(await B.store('redactionAdmin')) && (await b.evaluate(() => Carnet.adminGet())) === null
    && (await txt(b, '#gAbandoned')) === '✓ Vous ne rejoignez plus les admins.', await txt(b, '#gAbandoned'));

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await A.ctx.close(); await B.ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack); process.exit(1); });
