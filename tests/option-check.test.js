// Option en case à cocher (Sirius : chercher dans l'article affiché) : cochée par défaut,
// enregistrée « off » / « on », reprise par l'import avec un libellé lisible. Montrée seulement
// quand Sirius est dans la liste (livrée masquée) : elle paraît dès qu'on l'y affiche.
const { check, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  const box = '#opt-siriusInArticle';
  check('Sirius masqué (livré ainsi) : la case n’est pas montrée', !(await p.isVisible(box)));
  await sw.evaluate(async () => { const { hiddenAgencies = [] } = await chrome.storage.local.get('hiddenAgencies'); await chrome.storage.local.set({ hiddenAgencies: hiddenAgencies.filter((x) => x !== 'sirius') }); });
  await p.waitForSelector(box, { state: 'visible', timeout: 5000 }).catch(() => {});
  check('Sirius affiché dans la liste, options ouvertes : la case paraît, dans « Recherche »', await p.isVisible(box) && await p.evaluate(() => document.getElementById('searchOptions').contains(document.getElementById('opt-siriusInArticle'))));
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
