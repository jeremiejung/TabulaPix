// Allure des messages : couleur par sorte, déroulé et repli, dans la popup, l'éditeur et les options.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 700 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.evaluate(() => { document.documentElement.classList.add('panel'); navigator.clipboard.writeText = async () => {}; });
  const col = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return { txt: e.textContent.slice(0, 50), color: getComputedStyle(e).color, cls: e.className }; }, sel);
  const ref = await p.evaluate(() => { const c = (v) => { const d = document.createElement('i'); d.style.color = `var(${v})`; document.body.append(d); const r = getComputedStyle(d).color; d.remove(); return r; }; return { ok: c('--ok'), err: c('--err'), muted: c('--muted') }; });
  console.log('couleurs', JSON.stringify(ref));
  await p.hover('#list li.group[data-folder="tp-actu"] > .group-head'); await p.click('#list li.group[data-folder="tp-actu"] > .group-head .row-share'); await p.waitForTimeout(60);
  const a = await col('#msg'); check('copie : vert', a.color === ref.ok, JSON.stringify(a));
  await p.fill('#q', ''); await p.press('#q', 'Enter'); await p.waitForTimeout(60);
  const b = await col('#msg'); check('erreur : rouge', b.color === ref.err, b.txt);
  await p.evaluate(() => selNote('Note de test')); await p.waitForTimeout(60);
  const c = await col('#msg'); check('information : gris', c.color === ref.muted, c.txt);
  // options : export
  await p.click('#settings'); await p.waitForTimeout(300);
  await p.evaluate(() => flash(t('backup.exported', { file: 'test.json' }), backupMsg, 'ok')); await p.waitForTimeout(60);
  const d = await col('#backupMsg'); check('options, export : vert', d.color === ref.ok, d.cls);
  await p.evaluate(() => flash('Erreur de test', backupMsg, 'err')); await p.waitForTimeout(60);
  const e = await col('#backupMsg'); check('options, erreur : rouge', e.color === ref.err, e.cls);
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
