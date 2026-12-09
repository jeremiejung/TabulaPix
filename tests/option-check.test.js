// Option en case à cocher (Sirius : chercher dans l'article affiché) : cochée par défaut,
// enregistrée « off » / « on », reprise par l'import avec un libellé lisible.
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
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  const box = '#opt-siriusInArticle';
  check('case présente et cochée par défaut', await p.isChecked(box));
  check('libellé', (await p.evaluate(() => document.getElementById('opt-siriusInArticle').closest('label').textContent)).includes('Chercher dans l’article Sirius affiché'.replace('’', "'")));
  await p.click(box); await p.waitForTimeout(300);
  check('décochée : « off » enregistré', (await sw.evaluate(() => chrome.storage.local.get('options'))).options.siriusInArticle === 'off');
  check('le sous-domaine n’est pas touché', (await p.inputValue('#opt-siriusSubdomain')) === 'www');
  await p.click(box); await p.waitForTimeout(300);
  check('recochée : « on »', (await sw.evaluate(() => chrome.storage.local.get('options'))).options.siriusInArticle === 'on');
  await p.evaluate(async () => { const f = await buildConfigExport(); f.settings.options.siriusInArticle = 'off'; await showImportConfirm(parseConfigImport(f)); });
  await p.click('input[name="importMode"][value="replace"]');
  const txt = await p.evaluate(() => document.getElementById('importConfirm').textContent);
  check('import : réglage nommé', /Recherche dans l'article Sirius/.test(txt), txt.slice(0, 300));
  await p.click('#importOk'); await p.waitForTimeout(900);
  check('après l’import : case décochée', !(await p.isChecked(box)));
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
