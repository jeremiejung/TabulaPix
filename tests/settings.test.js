const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2]; const errs = [];
  for (const l of ['fr', 'en']) {
    await sw.evaluate((l) => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: l })), l);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.setViewportSize({ width: 400, height: 1400 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.evaluate(() => document.documentElement.classList.add('panel'));
    console.log(l, 'bouton :', JSON.stringify(await p.evaluate(() => [document.querySelector('#organize .lbl').textContent, document.getElementById('organize').title])));
    await p.click('#settings'); await p.waitForTimeout(400);
    console.log(l, 'options :', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('#settingsView h2')].filter((h) => h.offsetParent).map((h) => h.textContent))));
    console.log(l, 'champ Pixpalace :', await p.evaluate(() => !!document.querySelector('#fields input')));
    if (l === 'fr') await p.screenshot({ path: `${OUT}/options-order.png`, fullPage: true });
    await p.close();
  }
  console.log('erreurs', JSON.stringify(errs)); await ctx.close();
})();
