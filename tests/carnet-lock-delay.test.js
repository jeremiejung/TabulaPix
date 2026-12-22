// Délai du verrou d'inactivité du carnet (carnetLockMinutes) : 1 h par défaut, réglable dans les Options et à côté
// de « Verrouiller », pris tout de suite ; 0 = seulement à la fermeture de l'onglet ; vérifié à l'horloge (veille).
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1100, height: 800 } });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));
  const c = await ctx.newPage(); c.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])', T);
  const when = await c.textContent('#lockWhen');
  check('création : « après 1 heure sans activité » (absent = 60)', /après 1 heure sans activité/.test(when) && /dans les Réglages du carnet/.test(when), when);
  await c.evaluate(() => { window.checked = () => document.getElementById('carnetLock')?.value; });
  check('défaut : 1 h, et la liste des Réglages le montre', await c.evaluate(() => Carnet.LOCK_MS === 3600000 && checked() === '60'));
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await c.evaluate(() => { window.checked = () => document.getElementById('carnetLock')?.value; });
  check('bandeau : seulement « Réglages » et « Verrouiller » (plus de menu ni de choix du délai)', !(await c.$('#lockDelay, #lockMenu, #lockMenuBtn, .mast-tools')) && await c.isVisible('#setBtn') && await c.isVisible('#lockNow'));
  await c.click('#setBtn');
  const pn = await c.evaluate(() => { const d = document.getElementById('setPanel'); const s = d.querySelector('.cset #carnetLock'); return { open: d.open, modal: d.matches(':modal'), focus: d.contains(document.activeElement), label: s.labels[0].firstChild.textContent, opts: [...s.options].map((o) => o.textContent + (o.selected ? '*' : '')).join('|') }; });
  check('Réglages : panneau ouvert (modal), focus dedans, le délai des Options (liste), 1 h choisi', pn.open && pn.modal && pn.focus && pn.label === 'Verrouillage automatique du carnet' && pn.opts === "15 min|1 h (par défaut)*|4 h|À la fermeture de l'onglet", JSON.stringify(pn));
  await c.keyboard.press('Escape'); await c.waitForTimeout(100);
  check('Échap : panneau fermé, focus revenu à « Réglages »', await c.evaluate(() => !document.getElementById('setPanel').open && document.activeElement.id === 'setBtn'));

  // Horloge avancée : checkIdle verrouille selon le délai réglé (comme après une mise en veille).
  const idleAfter = (min) => c.evaluate((m) => { const real = Date.now; Date.now = () => real() + m * 60000; let locked; try { Carnet.checkIdle(); locked = !Carnet.isUnlocked(); } finally { Date.now = real; } return locked; }, min);
  check('1 h : pas verrouillé après 50 min', !(await idleAfter(50)));
  check('1 h : verrouillé après 61 min', await idleAfter(61));
  await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);

  // Bandeau → stockage → délai pris.
  await c.click('#setBtn'); await c.selectOption('#carnetLock', '0'); await c.waitForTimeout(200);
  check('Réglages : « Fermeture de l’onglet » enregistré (0), choisi, « ✓ Enregistré » dit', (await all()).carnetLockMinutes === 0 && await c.evaluate(() => checked() === '0' && document.getElementById('carnetLockSaved').textContent === '✓ Enregistré'));
  await c.keyboard.press('Escape');
  check('0 : aucun verrou d’inactivité, même 10 h plus tard', !(await idleAfter(600)) && await c.evaluate(() => Carnet.isUnlocked()));

  // Options → la page ouverte suit tout de suite.
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li', T);
  await p.click('#settings'); await p.waitForTimeout(300);
  const opt = await p.evaluate(() => { const s = document.getElementById('carnetLock'); return { shown: !!s.offsetParent, v: s.value, label: s.labels[0].firstChild.textContent, opts: [...s.options].map((o) => o.textContent) }; });
  check('Options : « Verrouillage automatique du carnet », valeur actuelle', opt.shown && opt.v === '0' && opt.label === 'Verrouillage automatique du carnet' && opt.opts.length === 4 && /par défaut/.test(opt.opts[1]), JSON.stringify(opt));
  await p.selectOption('#carnetLock', '15'); await p.waitForTimeout(300);
  check('Options : 15 min enregistré, « ✓ Enregistré », la page ouverte le prend', (await all()).carnetLockMinutes === 15 && await p.evaluate(() => document.getElementById('carnetLockSaved').textContent === '✓ Enregistré') && await c.evaluate(() => Carnet.LOCK_MS === 900000 && checked() === '15'));
  // Un seul bloc : même balisage dans les deux pages (libellés, listes, réglage avancé).
  const shape = (pg) => pg.evaluate(() => { const b = document.querySelector('.cset'); return [...b.querySelectorAll('label, option, summary, input, select, .help')].map((e) => e.tagName + '#' + e.id + ':' + (e.tagName === 'INPUT' || e.tagName === 'SELECT' ? '' : e.textContent.trim())).join('|'); });
  const [sa, sb] = [await shape(p), await shape(c)];
  check('même bloc de réglages dans les Options et dans le carnet', sa === sb && /carnetLock/.test(sa) && /carnetUnit/.test(sa) && /carnetTiles/.test(sa), sa + ' ≠ ' + sb);
  check('15 min : verrouillé après 16 min', await idleAfter(16));
  // Valeur inconnue : 1 h.
  await sw.evaluate(() => chrome.storage.local.set({ carnetLockMinutes: 7 }));
  await c.waitForTimeout(200);
  check('valeur inconnue : 1 h', await c.evaluate(() => Carnet.LOCK_MS === 3600000 && checked() === '60'));
  // EN
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en', carnetLockMinutes: 240 }).then(() => chrome.storage.local.remove('carnet')));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])', T);
  check('EN : create text “after 4 hours without activity”', /after 4 hours without activity/.test(await c.textContent('#lockWhen')), await c.textContent('#lockWhen'));
  await sw.evaluate(() => chrome.storage.local.set({ carnetLockMinutes: 0 }));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await c.reload(); await c.waitForSelector('#lockView:not([hidden])', T);
  check('EN : tab close only', /^You will be asked for it again when the tab is closed\./.test(await c.textContent('#lockWhen')), await c.textContent('#lockWhen'));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
