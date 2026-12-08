// Sirius : recherche normale dans la page d'images, ou, si l'onglet affiché est un article
// Sirius, dans le panneau de cet article, sans recharger la page (comme le bouton de Sirius).
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
// Fausse application Sirius : l'écran suit l'adresse (pushState / popstate), compte ses chargements.
const APP = `<!doctype html><title>Sirius</title><div id=app></div><script>
  sessionStorage.loads = String(Number(sessionStorage.loads || 0) + 1);
  const render = () => { document.getElementById('app').textContent = 'route:' + location.pathname + location.search; };
  addEventListener('popstate', render); render();</script>`;
async function run(extDir, granted) {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`] });
  await ctx.route(/https:\/\/test\.sirius\.press\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: APP }));
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  await sw.evaluate(() => chrome.storage.local.set({ options: { siriusSubdomain: 'test' } }));
  const sweepSirius = (q) => sw.evaluate(async (q) => {
    const options = await loadOptions(); const agencies = (await loadAgencies(options)).all;
    const a = agencies.find((x) => x.id === 'sirius');
    const url = applyOptions(a.url, options).split('{q}').join(encodeURIComponent(q));
    await sweep(validJobs([{ id: 'sirius', url }], options, agencies), q);
  }, q);
  const siriusTabs = () => sw.evaluate(async () => (await chrome.tabs.query({})).filter((t) => /sirius\.press/.test(t.url || t.pendingUrl || '')).map((t) => t.url || t.pendingUrl));
  // L'onglet affiché est un article.
  const art = await ctx.newPage(); await art.goto('https://test.sirius.press/articles/185013/'); await art.bringToFront();
  await sweepSirius('mélenchon'); await art.waitForTimeout(1200);
  const st = await art.evaluate(() => ({ url: location.href, route: document.getElementById('app').textContent, loads: sessionStorage.loads }));
  const want = 'https://test.sirius.press/articles/185013/medias/search/images?search=m%C3%A9lenchon';
  check(`${granted ? 'site autorisé' : 'sans autorisation'} : recherche dans l'article`, st.url === want && st.route === 'route:/articles/185013/medias/search/images?search=m%C3%A9lenchon', JSON.stringify(st));
  check(granted ? 'sans recharger la page' : 'sans autorisation : la page est rechargée (repli)', granted ? st.loads === '1' : st.loads === '2', st.loads);
  check('pas d’autre onglet Sirius', (await siriusTabs()).length === 1, JSON.stringify(await siriusTabs()));
  // Onglet affiché ailleurs : la page d'images, dans un onglet à part.
  const other = await ctx.newPage(); await other.goto('about:blank'); await other.bringToFront();
  await sweepSirius('macron'); await other.waitForTimeout(1200);
  const tabs = await siriusTabs();
  check('hors article : la page de recherche d’images', tabs.includes('https://test.sirius.press/search/images?search=macron'), JSON.stringify(tabs));
  check('l’article n’a pas bougé', (await art.evaluate(() => location.href)) === want);
  await ctx.close();
}
(async () => {
  // Copie de l'extension avec l'accès aux sites accordé d'avance (comme après « Autoriser »).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-sirius-'));
  fs.cpSync(EXT, tmp, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
  m.host_permissions = ['https://*/*'];
  fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(m));
  await run(tmp, true);
  await run(EXT, false);
  fs.rmSync(tmp, { recursive: true, force: true });
})();
