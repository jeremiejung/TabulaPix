// Délai d'annulation dans la sauvegarde : exporté, repris en mode Remplacer (le menu des
// options suit tout de suite), ignoré s'il est absent ou inconnu.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', undoSeconds: 15 }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  check('export : délai dans les réglages', (await p.evaluate(async () => (await buildConfigExport()).settings.undoSeconds)) === 15);
  const parsed = await p.evaluate(async () => {
    const f = await buildConfigExport();
    const old = structuredClone(f); delete old.settings.undoSeconds;
    const bad = structuredClone(f); bad.settings.undoSeconds = 300;
    return { old: parseConfigImport(old).storage.undoSeconds ?? null, bad: parseConfigImport(bad).storage.undoSeconds ?? null };
  });
  check('fichier ancien ou valeur inconnue : ignoré', parsed.old === null && parsed.bad === null, JSON.stringify(parsed));
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.evaluate(async () => { const f = await buildConfigExport(); f.settings.undoSeconds = 5; await showImportConfirm(parseConfigImport(f)); });
  await p.click('input[name="importMode"][value="replace"]');
  const line = await p.evaluate(() => document.getElementById('importConfirm').textContent);
  check('le détail de l’import annonce le changement', /Délai pour annuler/.test(line), line.slice(0, 400));
  await p.click('#importOk');
  await p.waitForTimeout(900);
  const st = await p.evaluate(() => ({ sel: document.getElementById('undoSelect').value, ms: undoMs }));
  check('après l’import : 5 s, menu à jour', st.sel === '5' && st.ms === 5000, JSON.stringify(st));
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
