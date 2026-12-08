// × sur une agence dont l'onglet (ouvert par TabulaPix) est encore ouvert : il le ferme.
// Jamais un onglet ouvert à la main, ni un onglet emmené sur un autre site.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  // Faux sites (aucune requête réelle)
  await ctx.route(/https:\/\/(www\.reutersconnect\.com|news\.afp\.com|ailleurs\.test)\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>x</title><p>page</p>' }));
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', checkedAgencies: ['reuters', 'afp', 'sipa'] }));
  // Une recherche ouvre Reuters et AFP ; un onglet Reuters ouvert à la main à côté.
  await sw.evaluate(() => sweep([{ id: 'reuters', url: 'https://www.reutersconnect.com/all?q=a', host: 'www.reutersconnect.com' }, { id: 'afp', url: 'https://news.afp.com/s?q=a', host: 'news.afp.com' }], 'a'));
  const mine = await ctx.newPage(); await mine.goto('https://www.reutersconnect.com/lightbox');
  await new Promise((r) => setTimeout(r, 800));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const xs = () => p.evaluate(() => [...document.querySelectorAll('#list .tab-close')].map((b) => b.closest('li').dataset.id).sort().join());
  check('× sur les agences dont l’onglet est ouvert (Reuters, AFP), pas sur Sipa', (await xs()) === 'afp,reuters', await xs());
  check('libellé du ×', await p.evaluate(() => document.querySelector('#list li[data-id="reuters"] .tab-close').getAttribute('aria-label') === 'Fermer l’onglet de Reuters (points)'.replace('’', "'")));
  await p.screenshot({ path: `${OUT}/tab-close.png` });
  // Clic sur le × de Reuters : son onglet se ferme, pas celui ouvert à la main.
  await p.click('#list li[data-id="reuters"] .tab-close');
  await new Promise((r) => setTimeout(r, 600));
  const urls = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url));
  check('Reuters : l’onglet de TabulaPix fermé', !urls.some((u) => u.startsWith('https://www.reutersconnect.com/all')), JSON.stringify(urls));
  check('Reuters : l’onglet ouvert à la main reste', urls.some((u) => u.startsWith('https://www.reutersconnect.com/lightbox')));
  check('× de Reuters retiré, celui d’AFP reste', (await xs()) === 'afp', await xs());
  const after = await p.evaluate(async () => ({ box: document.querySelector('.agency-box[value="reuters"]').checked, saved: (await chrome.storage.local.get('checkedAgencies')).checkedAgencies, afp: document.querySelector('.agency-box[value="afp"]').checked }));
  check('Reuters décochée (et enregistré), AFP toujours cochée', !after.box && !after.saved.includes('reuters') && after.saved.includes('afp') && after.afp, JSON.stringify(after));
  // Onglet AFP emmené sur un autre site : plus de × (il n'est plus celui de l'agence).
  // (au-delà des 15 s où un changement de site compte comme une redirection de l'agence)
  await sw.evaluate(async () => { const o = (await chrome.storage.session.get('agencyTabs')).agencyTabs; for (const k in o) o[k].at -= 20000; await chrome.storage.session.set({ agencyTabs: o }); });
  await sw.evaluate(async () => { const [t] = (await chrome.tabs.query({})).filter((x) => x.url.startsWith('https://news.afp.com')); await chrome.tabs.update(t.id, { url: 'https://ailleurs.test/' }); });
  await new Promise((r) => setTimeout(r, 1000));
  check('onglet emmené ailleurs : plus de ×', (await xs()) === '', await xs());
  // Mode Modifier : pas de ×.
  await sw.evaluate(() => sweep([{ id: 'afp', url: 'https://news.afp.com/s?q=b', host: 'news.afp.com' }], 'b'));
  await new Promise((r) => setTimeout(r, 800));
  await p.reload(); await p.waitForSelector('#list li');
  check('nouvelle recherche : × revenu sur AFP', (await xs()) === 'afp', await xs());
  await p.click('#organize'); await p.waitForTimeout(300);
  check('mode Modifier : pas de ×', (await xs()) === '', await xs());
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
