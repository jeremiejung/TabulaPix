const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  const open = async (granted) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewportSize({ width: 400, height: 700 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.evaluate((g) => { document.documentElement.classList.add('panel'); chrome.permissions.request = async () => g; }, granted);
    await p.waitForTimeout(200); return p;
  };
  const st = () => sw.evaluate(() => chrome.storage.local.get(['tabGroupsOffer', 'tabGroups']));
  const vis = (p) => p.evaluate(() => !document.getElementById('tgOffer').hidden);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  let p = await open(true);
  const seen = [];
  for (let i = 0; i < 4; i++) { await p.evaluate(() => { document.getElementById('tgOffer').hidden = true; return showTabGroupsOffer(); }); seen.push(await vis(p)); }
  console.log('limite de trois :', JSON.stringify(seen), JSON.stringify(await st()));
  await sw.evaluate(() => chrome.storage.local.set({ tabGroupsOffer: { shown: 0 } }));
  await p.evaluate(() => showTabGroupsOffer()); await p.click('#tgYes'); await p.waitForTimeout(300);
  console.log('Activer :', JSON.stringify(await st()), '|', await p.textContent('#msg'));
  await p.close();
  await sw.evaluate(() => chrome.storage.local.set({ tabGroupsOffer: { shown: 0, pending: true }, tabGroups: { enabled: false } }));
  p = await open(false);
  console.log('ouverture avec proposition en attente :', await vis(p));
  await p.click('#tgNo'); await p.waitForTimeout(400);
  console.log('Non merci :', await vis(p), JSON.stringify(await st()));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
