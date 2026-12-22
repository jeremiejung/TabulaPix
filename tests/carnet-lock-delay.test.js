// Délai du verrou d'inactivité du carnet (carnetLockMinutes) : 1 h par défaut, réglable dans les Options et à côté
// de « Verrouiller », pris tout de suite ; 0 = seulement à la fermeture de l'onglet ; vérifié à l'horloge (veille).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const T = { timeout: 15000 };

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1100, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));
  const c = await ctx.newPage(); c.on('pageerror', (e) => errs.push(e.message));
  await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])', T);
  const when = await c.textContent('#lockWhen');
  check('création : « après 1 heure sans activité » (absent = 60)', /après 1 heure sans activité/.test(when) && /dans le menu de « Verrouiller »/.test(when), when);
  await c.evaluate(() => { window.checked = () => document.querySelector('#lockMenu [aria-checked="true"]')?.dataset.min; });
  check('défaut : 1 h, et le choix du bandeau le montre', await c.evaluate(() => Carnet.LOCK_MS === 3600000 && checked() === '60'));
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await c.evaluate(() => { window.checked = () => document.querySelector('#lockMenu [aria-checked="true"]')?.dataset.min; });
  const caret = '#lockMenuBtn';
  check('bandeau : plus de choix « Verrouillage auto » à part', !(await c.$('#lockDelay')) && !(await c.isVisible('#lockMenu')));
  const cr = await c.evaluate((s) => { const b = document.querySelector(s); return { pop: b.getAttribute('aria-haspopup'), exp: b.getAttribute('aria-expanded'), name: b.getAttribute('aria-label'), split: b.closest('.split').contains(document.getElementById('lockNow')) }; }, caret);
  check('« Verrouiller ▾ » : chevron nommé, aria-haspopup, fermé', cr.split && cr.pop === 'menu' && cr.exp === 'false' && cr.name === 'Délai du verrouillage automatique', JSON.stringify(cr));
  await c.click(caret);
  const mn = await c.evaluate(() => { const m = document.getElementById('lockMenu'); return { role: m.getAttribute('role'), exp: document.getElementById('lockMenuBtn').getAttribute('aria-expanded'), items: [...m.querySelectorAll('[role="menuitemradio"]')].map((b) => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join('|'), focus: document.activeElement.dataset.min }; });
  check('menu ouvert : role=menu, quatre menuitemradio, 1 h coché et sous le focus', mn.role === 'menu' && mn.exp === 'true' && mn.items === "15 min|1 h (par défaut)*|4 h|À la fermeture de l'onglet" && mn.focus === '60', JSON.stringify(mn));
  await c.keyboard.press('ArrowDown');
  check('flèche bas : « 4 h »', await c.evaluate(() => document.activeElement.dataset.min === '240'));
  await c.keyboard.press('ArrowUp'); await c.keyboard.press('ArrowUp');
  check('flèche haut : « 15 min »', await c.evaluate(() => document.activeElement.dataset.min === '15'));
  await c.keyboard.press('Escape');
  check('Échap : menu fermé, focus au chevron, rien changé', await c.evaluate(() => document.getElementById('lockMenu').hidden && document.activeElement.id === 'lockMenuBtn' && document.getElementById('lockMenuBtn').getAttribute('aria-expanded') === 'false' && checked() === '60'));

  // Horloge avancée : checkIdle verrouille selon le délai réglé (comme après une mise en veille).
  const idleAfter = (min) => c.evaluate((m) => { const real = Date.now; Date.now = () => real() + m * 60000; Carnet.checkIdle(); const locked = !Carnet.isUnlocked(); Date.now = real; return locked; }, min);
  check('1 h : pas verrouillé après 50 min', !(await idleAfter(50)));
  check('1 h : verrouillé après 61 min', await idleAfter(61));
  await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);

  // Bandeau → stockage → délai pris.
  await c.click('#lockMenuBtn'); await c.click('#lockMenu [data-min="0"]'); await c.waitForTimeout(200);
  check('menu : « Fermeture de l’onglet » enregistré (0), coché, menu fermé, focus au chevron', (await all()).carnetLockMinutes === 0 && await c.evaluate(() => checked() === '0' && document.getElementById('lockMenu').hidden && document.activeElement.id === 'lockMenuBtn'));
  check('0 : aucun verrou d’inactivité, même 10 h plus tard', !(await idleAfter(600)) && await c.evaluate(() => Carnet.isUnlocked()));

  // Options → la page ouverte suit tout de suite.
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li', T);
  await p.click('#settings'); await p.waitForTimeout(300);
  const opt = await p.evaluate(() => { const s = document.getElementById('carnetLock'); return { shown: !!s.offsetParent, v: s.value, label: s.labels[0].textContent, opts: [...s.options].map((o) => o.textContent) }; });
  check('Options : « Verrouillage automatique du carnet », valeur actuelle', opt.shown && opt.v === '0' && opt.label === 'Verrouillage automatique du carnet' && opt.opts.length === 4 && /par défaut/.test(opt.opts[1]), JSON.stringify(opt));
  await p.selectOption('#carnetLock', '15'); await p.waitForTimeout(300);
  check('Options : 15 min enregistré, la page ouverte le prend', (await all()).carnetLockMinutes === 15 && await c.evaluate(() => Carnet.LOCK_MS === 900000 && checked() === '15'));
  check('15 min : verrouillé après 16 min', await idleAfter(16));
  // Valeur inconnue : 1 h.
  await sw.evaluate(() => chrome.storage.local.set({ carnetLockMinutes: 7 }));
  await c.waitForTimeout(200);
  check('valeur inconnue : 1 h', await c.evaluate(() => Carnet.LOCK_MS === 3600000 && checked() === '60'));
  // EN
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en', carnetLockMinutes: 240 }).then(() => chrome.storage.local.remove('carnet')));
  await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])', T);
  check('EN : create text “after 4 hours without activity”', /after 4 hours without activity/.test(await c.textContent('#lockWhen')), await c.textContent('#lockWhen'));
  await sw.evaluate(() => chrome.storage.local.set({ carnetLockMinutes: 0 }));
  await c.reload(); await c.waitForSelector('#lockView:not([hidden])', T);
  check('EN : tab close only', /^You will be asked for it again when the tab is closed\./.test(await c.textContent('#lockWhen')), await c.textContent('#lockWhen'));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
