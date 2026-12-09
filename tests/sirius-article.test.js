// Sirius : recherche normale dans la page d'images, ou, si l'onglet affiché est un article
// Sirius, dans le panneau de cet article, sans recharger la page (comme le bouton de Sirius).
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
// Fausse application Sirius : l'écran suit l'adresse (pushState / popstate), compte ses chargements.
// Comme le vrai Sirius (constaté) : le panneau de recherche, monté par un changement d'adresse,
// réécrit l'adresse sans la recherche et ne la lance pas ; déjà monté, il suit l'adresse.
const APP = `<!doctype html><title>Sirius</title><div id=app></div><script>
  sessionStorage.loads = String(Number(sessionStorage.loads || 0) + 1);
  let panel = null;
  const render = () => {
    const onPanel = location.pathname.endsWith('/medias/search/images');
    if (onPanel && !panel) {
      panel = document.createElement('div'); panel.setAttribute('role', 'dialog');
      panel.innerHTML = '<form><input type=search name=search></form><p id=res></p>';
      document.body.append(panel);
      panel.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); document.getElementById('res').textContent = 'results:' + panel.querySelector('input').value; });
      setTimeout(() => history.replaceState(history.state, '', location.pathname), 50); // la recherche disparaît
    } else if (onPanel) {
      const q = new URLSearchParams(location.search).get('search') || '';
      panel.querySelector('input').value = q;
      document.getElementById('res').textContent = q ? 'results:' + q : '';
    } else if (panel) { panel.remove(); panel = null; }
    document.getElementById('app').textContent = 'route:' + location.pathname;
  };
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
  const st = await art.evaluate(() => ({ route: document.getElementById('app').textContent, res: document.getElementById('res')?.textContent, input: document.querySelector('[role=dialog] input')?.value, loads: sessionStorage.loads }));
  check(`${granted ? 'site autorisé' : 'sans autorisation'} : panneau de l'article ouvert`, st.route === 'route:/articles/185013/medias/search/images', JSON.stringify(st));
  if (granted) check('…et la recherche lancée du premier coup (mot-clé dans le champ, résultats)', st.input === 'mélenchon' && st.res === 'results:mélenchon', JSON.stringify(st));
  check(granted ? 'sans recharger la page' : 'sans autorisation : la page est rechargée (repli)', granted ? st.loads === '1' : st.loads === '2', st.loads);
  check('pas d’autre onglet Sirius', (await siriusTabs()).length === 1, JSON.stringify(await siriusTabs()));
  // Onglet affiché ailleurs : la page d'images, dans un onglet à part.
  const other = await ctx.newPage(); await other.goto('about:blank'); await other.bringToFront();
  await sweepSirius('macron'); await other.waitForTimeout(1200);
  const tabs = await siriusTabs();
  check('hors article : la page de recherche d’images', tabs.includes('https://test.sirius.press/search/images?search=macron'), JSON.stringify(tabs));
  check('l’article n’a pas bougé', (await art.evaluate(() => location.pathname)) === '/articles/185013/medias/search/images');
  // Option décochée dans ⚙ : même depuis un article, la recherche s'ouvre dans un onglet à part.
  if (granted) {
    await sw.evaluate(() => chrome.storage.local.set({ options: { siriusSubdomain: 'test', siriusInArticle: 'off' } }));
    const art2 = await ctx.newPage(); await art2.goto('https://test.sirius.press/articles/42/'); await art2.bringToFront();
    await sweepSirius('chirac'); await art2.waitForTimeout(1200);
    const t2 = await siriusTabs();
    // Case « sans accents » cochée sur Sirius : la recherche dans l'article part sans accents aussi.
    await sw.evaluate(() => chrome.storage.local.set({ options: { siriusSubdomain: 'test' }, agencyOverrides: { sirius: { url: 'https://{opt:siriusSubdomain}.sirius.press/search/images?search={q}', ascii: true } } }));
    const art3 = await ctx.newPage(); await art3.goto('https://test.sirius.press/articles/7/'); await art3.bringToFront();
    await sw.evaluate(async () => {
      const options = await loadOptions(); const agencies = (await loadAgencies(options)).all;
      const a = agencies.find((x) => x.id === 'sirius');
      await sweep(validJobs([{ id: 'sirius', url: applyOptions(a.url, options).split('{q}').join('cafe') }], options, agencies), 'café');
    }); await art3.waitForTimeout(1200);
    const in3 = await art3.evaluate(() => document.querySelector('[role=dialog] input')?.value);
    check('case « sans accents » : dans l’article aussi', in3 === 'cafe', in3);
    await sw.evaluate(() => chrome.storage.local.set({ agencyOverrides: {}, options: { siriusSubdomain: 'test', siriusInArticle: 'off' } }));
    check('option décochée : onglet à part, article intact', t2.includes('https://test.sirius.press/search/images?search=chirac') && (await art2.evaluate(() => location.pathname)) === '/articles/42/', JSON.stringify(t2));
  }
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
