// Import en mode Remplacer d'un fichier qui active les groupes d'onglets : la case
// « Ouvrir les onglets en groupes » est cochée tout de suite (sans quitter les options).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  // Chrome accepte la demande d'autorisation (la vraie fenêtre ne s'ouvre pas en test) :
  // l'autorisation n'arrive qu'après un court délai, comme quand on clique « Autoriser ».
  await p.evaluate(() => {
    let granted = false;
    chrome.permissions.contains = async () => granted;
    chrome.permissions.request = () => new Promise((r) => setTimeout(() => { granted = true; r(true); }, 300));
  });
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  check('avant : case décochée', !(await p.evaluate(() => tabGroupsOn.checked)));
  await p.evaluate(async () => { const f = await buildConfigExport(); f.settings.tabGroups = { enabled: true, collapsed: true }; await showImportConfirm(parseConfigImport(f)); });
  await p.click('input[name="importMode"][value="replace"]');
  await p.click('#importOk');
  await p.waitForTimeout(900);
  const st = await p.evaluate(() => ({ on: tabGroupsOn.checked, collapse: tabGroupsCollapse.checked, collapseOn: !tabGroupsCollapse.disabled, view: !settingsView.hidden }));
  check('après l’import, sans quitter les options : case cochée, « replier » cochée et active', st.view && st.on && st.collapse && st.collapseOn, JSON.stringify(st));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
