// Retour à la liste après le crayon d'une agence (ou les options) : la liste reste là où on
// l'avait laissée, et l'agence modifiée reste à l'écran.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 360, height: 600 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.evaluate(() => document.documentElement.classList.add('panel'));
  // Tous les dossiers ouverts, en mode Modifier, tout en bas.
  await p.evaluate(async () => { for (const g of document.querySelectorAll('li.group.collapsed')) await setCollapsed(g, false); });
  await p.click('#organize'); await p.waitForTimeout(300);
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(200);
  const before = await p.evaluate(() => scrollY);
  const row = 'li.agency[data-id="mojeek-images"]';
  await p.hover(row); await p.click(`${row} button.tool[aria-label^="Réglages"]`);
  await p.waitForSelector('#editorView:not([hidden])');
  check('éditeur : ouvert en haut', await p.evaluate(() => scrollY) === 0);
  await p.click('#edBack'); await p.waitForSelector('#editorView', { state: 'hidden' }); await p.waitForTimeout(300);
  const back = await p.evaluate(() => scrollY);
  check('Retour : même position dans la liste', Math.abs(back - before) <= 2, `${before} → ${back}`);
  // Enregistrer une modification : de retour au même endroit, l'agence visible.
  await p.hover(row); await p.click(`${row} button.tool[aria-label^="Réglages"]`);
  await p.waitForSelector('#editorView:not([hidden])');
  await p.fill('#newName', 'Mojeek (GB)'); await p.click('#agencySubmit');
  await p.waitForSelector('#editorView', { state: 'hidden' }); await p.waitForTimeout(500);
  const vis = await p.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); const top = document.querySelector('.masthead').getBoundingClientRect().bottom; return { top: Math.round(r.top), bottom: Math.round(r.bottom), mast: Math.round(top), h: innerHeight, y: scrollY }; }, row);
  check('Enregistrer : l’agence modifiée à l’écran, sous l’en-tête', vis.top >= vis.mast - 1 && vis.bottom <= vis.h + 1 && vis.y > 300, JSON.stringify(vis));
  // Options puis Retour : même position.
  await p.evaluate(() => scrollTo(0, 600)); await p.waitForTimeout(100);
  await p.evaluate(() => document.getElementById('organize').click()); await p.waitForTimeout(500);
  check('fin du mode Modifier : la liste ne saute pas', Math.abs((await p.evaluate(() => scrollY)) - 600) <= 20, String(await p.evaluate(() => scrollY)));
  await p.evaluate(() => scrollTo(0, 400)); await p.waitForTimeout(100);
  await p.evaluate(() => document.getElementById('settings').click()); // un vrai clic ne fait pas défiler la page
  await p.waitForSelector('#settingsView:not([hidden])');
  await p.evaluate(() => document.getElementById('back').click()); await p.waitForSelector('#settingsView', { state: 'hidden' }); await p.waitForTimeout(300);
  check('Options puis Retour : même position', Math.abs((await p.evaluate(() => scrollY)) - 400) <= 2, String(await p.evaluate(() => scrollY)));
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
