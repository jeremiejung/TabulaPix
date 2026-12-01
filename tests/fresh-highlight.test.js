// Agence ajoutée puis déplacée : le surlignage vert ne doit pas revenir.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 800 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.evaluate(() => document.documentElement.classList.add('panel'));
  // simule une agence « tout juste ajoutée » : surlignage sur Sipa
  await p.evaluate(() => { highlightFresh('li.agency[data-id="sipa"]'); refreshList(); });
  await p.waitForTimeout(150);
  const during = await p.evaluate(() => document.querySelector('li.agency[data-id="sipa"]').classList.contains('fresh'));
  await p.waitForTimeout(2600);
  const after = await p.evaluate(() => document.querySelector('li.agency[data-id="sipa"]').classList.contains('fresh'));
  // déplacement au clavier (Alt+↓ sur sa case), deux fois
  await p.focus('li.agency[data-id="sipa"] input.agency-box'); await p.keyboard.press('Alt+ArrowDown'); await p.waitForTimeout(100); await p.keyboard.press('Alt+ArrowDown'); await p.waitForTimeout(100);
  const moved = await p.evaluate(() => document.querySelector('li.agency[data-id="sipa"]').classList.contains('fresh'));
  // ajoutée puis déplacée tout de suite
  await p.evaluate(() => { highlightFresh('li.agency[data-id="afp"]'); refreshList(); }); await p.waitForTimeout(150);
  await p.focus('li.agency[data-id="afp"] input.agency-box'); await p.keyboard.press('Alt+ArrowDown'); await p.waitForTimeout(100);
  const movedSoon = await p.evaluate(() => document.querySelector('li.agency[data-id="afp"]').classList.contains('fresh'));
  const check = (l, c) => console.log(c ? 'OK ' : 'ÉCHEC', l);
  check('surlignage à l’ajout', during); check('fini après 2,4 s', !after); check('déplacée ensuite : pas de clignotement', !moved); check('déplacée tout de suite : pas de clignotement', !movedSoon);
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
