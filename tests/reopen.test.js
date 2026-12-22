const { launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  const errs = [];
  const look = async (label) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li'); await p.waitForTimeout(400);
    const r = await p.evaluate(async () => ({ trois: ['abacapress', 'bloomberg', 'pixpalace'].map((x) => document.querySelector(`.agency-box[value="${x}"]`)?.checked), bandeau: !document.getElementById('permBanner').hidden, bouton: document.getElementById('goCount').textContent, enregistrées: (await chrome.storage.local.get('checkedAgencies')).checkedAgencies?.length ?? 'rien' }));
    console.log(label, JSON.stringify(r)); await p.close();
  };
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  await look('nouvelle install, 1re ouverture');
  await look('nouvelle install, 2e ouverture');
  await look('nouvelle install, 3e ouverture');
  await sw.evaluate(async () => { await chrome.storage.local.clear(); await chrome.storage.local.set({ lang: 'fr', seenAgencies: AGENCIES.map((a) => a.id), shippedFoldersDone: true }); });
  await look('ancien utilisateur, 1re ouverture');
  await look('ancien utilisateur, 2e ouverture');
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
