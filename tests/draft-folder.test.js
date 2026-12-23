// Réouverture après le repérage sur le site : l'éditeur revient directement, et le menu
// « Dossier » doit garder tous les dossiers (et le choix fait avant le repérage).
const { check, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(async () => { await chrome.storage.local.clear(); await chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }); });
  const p0 = await ctx.newPage(); await p0.goto(`chrome-extension://${id}/popup.html`); await p0.waitForSelector('#list li'); await p0.waitForTimeout(500); await p0.close(); // dossiers fournis en place
  await sw.evaluate(async () => {
    await chrome.storage.session.set({
      agencyDraft: { id: 'custom-test01', mode: 'fill', fill: null, name: 'Essai', url: 'https://essai.example/', folder: 'tp-archives', detUrl: 'https://essai.example/', detQ: '', step2: true, step2Msg: '' },
      pickResult: { draftId: 'custom-test01', input: 'input[name="q"]', submit: 'button[type="submit"]' },
    });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`);
  await p.waitForFunction(() => !document.getElementById('editorView').hidden, null, { timeout: 5000 });
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => ({ n: document.getElementById('newFolder').options.length, v: document.getElementById('newFolder').value }));
  check('éditeur rouvert : tous les dossiers dans le menu', r.n > 5, JSON.stringify(r));
  check('éditeur rouvert : le dossier choisi avant le repérage', r.v === 'tp-archives', JSON.stringify(r));
  await p.selectOption('#newFolder', 'tp-actu').catch(() => {});
  check('on peut choisir un autre dossier', (await p.inputValue('#newFolder')) === 'tp-actu', await p.inputValue('#newFolder'));
  check('aucune erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
