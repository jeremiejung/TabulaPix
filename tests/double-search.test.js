// Deux recherches coup sur coup (double clic sur « Lancer la recherche ») : la seconde
// attend la première et reprend ses onglets, jamais un deuxième onglet par agence.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  // Faux sites lents (aucune requête réelle)
  await ctx.route(/https:\/\/a\d+\.test\/.*/, async (r) => { await new Promise((x) => setTimeout(x, 600)); r.fulfill({ status: 200, contentType: 'text/html', body: '<title>a</title><form onsubmit="event.preventDefault()"><input id=kw><button type=submit>Go</button></form>' }); });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const jobs = Array.from({ length: 25 }, (_, i) => ({ id: 'a' + i, url: `https://a${i}.test/home`, host: `a${i}.test`, fill: i % 3 ? null : { input: '#kw', submit: 'button', delay: 0 } }));
  const count = () => sw.evaluate(async () => (await chrome.tabs.query({})).filter((t) => /\.test\//.test(t.url || t.pendingUrl || '')).length);
  for (const gap of [0, 200, 800]) {
    await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) if (/\.test\//.test(t.url || t.pendingUrl || '')) await chrome.tabs.remove(t.id); await chrome.storage.session.clear(); });
    const first = sw.evaluate((jobs) => sweep(jobs, 'a'), jobs);
    await new Promise((r) => setTimeout(r, gap));
    await sw.evaluate((jobs) => sweep(jobs, 'b'), jobs);
    await first;
    await new Promise((r) => setTimeout(r, 1500));
    const n = await count();
    check(`deux recherches à ${gap} ms : un onglet par agence (25)`, n === 25, String(n));
  }
  await ctx.close();
})();
