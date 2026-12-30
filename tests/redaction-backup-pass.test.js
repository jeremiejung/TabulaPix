// Sauvegarde des droits d'admin : « Utiliser votre phrase secrète » par défaut (scellée avec la clé du carnet ouvert,
// mêmes réglages Argon2id), « Choisir une autre phrase » sinon ; une sauvegarde ancienne (phrase à part) s'ouvre toujours.
// Récupérer demande la phrase utilisée au moment de la sauvegarde.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const SHOTS = process.env.FIX_SHOTS || '';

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
    async saveAs() { return true; },
    async pickSave(name) { calls.push(['pickSave', name]); globalThis.__inPlace = ''; return 'picked'; },
    async pickWrite() { return null; },
    async askWrite() { return { ok: true }; },
    async write(text) { calls.push(['write', text]); globalThis.__inPlace = text; return { ok: true }; },
    async readWritten() { return typeof globalThis.__inPlace === 'string' ? { ok: true, text: globalThis.__inPlace, name: 'Config photo.tabulapix', modified: 1 } : { ok: false, reason: 'none' }; },
    async forget(w) { if (w === 'write') globalThis.__inPlace = null; },
  };
  globalThis.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { globalThis.__copied.push(t); } }, configurable: true });
};

const PERSO = 'phrase du carnet personnel assez longue';


(async () => {
  const errs = [];
  const watch = (p) => p.on('pageerror', (e) => errs.push(e.message));
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const at = (p, step) => p.waitForFunction((s) => !document.getElementById('guide').hidden && [...document.querySelectorAll('#guide .g-screen')].some((x) => !x.hidden && x.dataset.step === s), step, { timeout: 30000 });
  const msgOf = (p, sel) => p.waitForFunction((s) => !['', 'Un instant…'].includes(document.querySelector(s).textContent), sel, { timeout: 30000 }).then(() => p.textContent(sel)).then((x) => x.replace(/\u00a0/g, ' '));
  const setup = async (pass) => {
    const L = await launch(EXT, { viewport: { width: 1100, height: 900 }, acceptDownloads: true });
    await L.sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true, carnetLockMinutes: 240 })));
    L.store = (k) => L.sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
    const cp = await L.ctx.newPage();
    watch(cp);
    await cp.goto(`chrome-extension://${L.id}/carnet.html`);
    await cp.waitForFunction(() => typeof Carnet !== 'undefined');
    await cp.evaluate((p) => Carnet.create(p), pass);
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
  const backup = async (p, other) => {
    await p.click('#backupKey');
    await p.waitForSelector('#backupBox:not([hidden])');
    if (other) { await p.check('#bkModeOther'); await p.fill('#bkPass1', other); await p.fill('#bkPass2', other); }
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#backupGo')]);
    return JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  };
  const restore = async (pass, file, tries) => {
    const L = await setup(pass);
    const p = await L.open();
    await at(p, 'welcome');
    await p.click('#recoverBtn');
    await p.evaluate((t) => { __pickText = t; }, JSON.stringify(file));
    await p.click('#restoreBtn');
    await p.waitForSelector('#restoreBox:not([hidden])');
    const out = [];
    for (const t of tries) {
      await p.evaluate(() => { document.getElementById('restoreMsg').textContent = ''; });
      await p.fill('#restorePass', t);
      await p.click('#restoreGo');
      out.push(await Promise.race([msgOf(p, '#restoreMsg'), L.sw.evaluate(() => new Promise((r) => { const f = () => chrome.storage.local.get('redactionAdmin').then((d) => (d.redactionAdmin ? r('restored') : setTimeout(f, 50))); f(); }))]));
    }
    await L.ctx.close();
    return out;
  };

  const A = await setup(PERSO);
  const p = await A.open();
  await at(p, 'welcome');
  await p.click('#choiceNew');
  await at(p, 'name');
  await p.fill('#nrName', 'Service photo — Exemple');
  await p.fill('#nrLabel', 'Camille Martin');
  await p.click('#createGo');
  await at(p, 'content');
  await p.click('#guideQuit');
  await p.waitForSelector('#adminView:not([hidden])');
  await p.evaluate(() => { location.hash = '#equipe'; });
  const sec = await p.evaluate(() => Carnet.adminGet());
  const admin = await A.store('redactionAdmin');

  // Votre phrase secrète (par défaut).
  const mine = await backup(p, null);
  const env = await A.sw.evaluate(() => chrome.storage.local.get(null).then((d) => Object.values(d).find((v) => v && v.kdf && v.kdf.name === 'Argon2id' && v.data)));
  const opened = await p.evaluate(([s, pass]) => openCarnet(s, pass), [mine.sealed, PERSO]);
  check('sauvegarde, votre phrase secrète : v2, Argon2id avec les réglages du carnet (au moins aussi forte qu’un export)', mine.v === 2 && mine.pub === admin.myPub
    && mine.sealed.kdf.name === 'Argon2id' && env && mine.sealed.kdf.m === env.kdf.m && mine.sealed.kdf.t === env.kdf.t && mine.sealed.kdf.p === env.kdf.p
    && await p.evaluate((k) => k.m >= CARNET_ARGON2.m && k.t >= CARNET_ARGON2.t, mine.sealed.kdf), JSON.stringify([mine.sealed.kdf, env && env.kdf]));
  check('sauvegarde, votre phrase secrète : elle s’ouvre avec la phrase du carnet, droits complets, rien en clair', opened.priv === sec.priv && opened.readKey === sec.readKey
    && !JSON.stringify(mine).includes(sec.priv) && !JSON.stringify(mine).includes(sec.readKey));
  check('sauvegarde : rien de secret dans storage.local', !JSON.stringify(await A.sw.evaluate(() => chrome.storage.local.get(null))).includes(sec.priv));
  const r1 = await restore('autre phrase du carnet neuf', mine, ['autre phrase du carnet neuf', PERSO]);
  check('récupérer (votre phrase secrète) : une autre phrase est refusée, avec le message juste ; la phrase du carnet au moment de la sauvegarde ouvre',
    r1[0] === 'Phrase incorrecte : celle choisie au moment de la sauvegarde.' && r1[1] === 'restored', JSON.stringify(r1));

  // Autre phrase.
  const OTHER = 'phrase de sauvegarde à part';
  const oth = await backup(p, OTHER);
  check('sauvegarde, autre phrase : s’ouvre avec elle, pas avec la phrase du carnet', (await p.evaluate(([s, pass]) => openCarnet(s, pass).then((d) => d.priv), [oth.sealed, OTHER])) === sec.priv
    && (await p.evaluate(([s, pass]) => openCarnet(s, pass).then(() => 'ok', (e) => e.message), [oth.sealed, PERSO])) === 'bad-passphrase');
  const r2 = await restore(PERSO, oth, [PERSO, OTHER]);
  check('récupérer (autre phrase) : la phrase du carnet refusée, l’autre phrase ouvre', r2[0] === 'Phrase incorrecte : celle choisie au moment de la sauvegarde.' && r2[1] === 'restored', JSON.stringify(r2));

  // Sauvegarde ancienne (avant cette version : toujours une phrase à part, scellée par sealCarnet).
  const OLD = 'ancienne phrase de sauvegarde';
  const old = { kind: 'tabulapix-redaction-key', v: 2, newsroom: admin.newsroom, pub: admin.myPub, sealed: await p.evaluate(([d, pass]) => sealCarnet(d, pass), [{ priv: sec.priv, readKey: sec.readKey }, OLD]) };
  const r3 = await restore('phrase du nouveau carnet', old, [OLD]);
  check('sauvegarde ancienne (phrase à part) : elle s’ouvre toujours', r3[0] === 'restored', JSON.stringify(r3));

  // Verrouiller depuis Équipe : la boîte ne redit pas son titre (« … pour sauvegarder vos droits d'admin » seulement en
  // arrivant par #sauvegarde).
  await p.click('#lockNow');
  await p.waitForSelector('#lockView:not([hidden])');
  check('Verrouiller depuis Équipe : pas de seconde ligne « Déverrouillez… », le champ s’appelle « Votre phrase secrète »', !(await visible(p, '#lockForKey'))
    && (await p.textContent('label[for="unlockPass"]')) === 'Votre phrase secrète' && !(await p.$('#lockView .adm-lead')));
  console.log('erreurs', JSON.stringify(errs));
  await A.ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
