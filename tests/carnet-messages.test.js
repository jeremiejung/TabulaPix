// Messages du carnet et avis de la fenêtre « Ce code contient des fiches… » : comme les messages des agences, ils se
// déroulent en arrivant (.unfold), restent 15 s, puis se replient ; sans animation si le système la réduit.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const T = { timeout: 15000 };

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 900, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const state = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return { text: e.textContent, anim: getComputedStyle(e).animationName, cls: e.className, hidden: e.hidden }; }, sel);

  const c = await ctx.newPage(); c.on('pageerror', (e) => errs.push(e.message));
  await c.clock.install();
  await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.evaluate(async () => { await Carnet.create('phrase de test assez longue'); openBook(); });
  await c.evaluate(() => say('Import terminé : 1 fiche ajoutée', 'ok'));
  let m = await state(c, '#bookMsg');
  check('message de succès : il se déroule', /unfold/.test(m.cls) && m.anim === 'unfold', JSON.stringify(m));
  await c.clock.fastForward(14000);
  check('encore là avant 15 s', (await state(c, '#bookMsg')).text !== '');
  await c.clock.fastForward(2000);
  await c.waitForFunction(() => document.getElementById('bookMsg').textContent === '', null, T);
  check('au bout de 15 s : replié et vidé', true);
  await c.emulateMedia({ reducedMotion: 'reduce' });
  await c.evaluate(() => say('Enregistré', 'ok'));
  check('animations réduites : pas d’animation', (await state(c, '#bookMsg')).anim === 'none');
  await c.clock.fastForward(16000);
  check('animations réduites : retiré quand même', (await state(c, '#bookMsg')).text === '');

  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install();
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li', T);
  await p.fill('#q', 'TabulaPix-carnet:1:AAAAAAAAAAAA');
  await p.waitForSelector('#carnetCodeNote:not([hidden])', T);
  check('avis « fiches de photographes » : il se déroule', (await state(p, '#carnetCodeNote')).anim === 'unfold');
  await p.clock.fastForward(16000);
  await p.waitForSelector('#carnetCodeNote', { state: 'hidden', ...T });
  check('avis replié après 15 s', true);

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
