const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 760 });
  const load = async () => { await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li'); await p.evaluate(() => document.documentElement.classList.add('panel')); await p.waitForTimeout(300); };
  await load();
  const code = await p.evaluate(async () => (await buildShareCode({ folderId: 'tp-people' })).code);
  // Destinataire : n'a plus le dossier People et a supprimé Bestimage
  await p.evaluate(async () => { const st = await chrome.storage.local.get(null); await chrome.storage.local.set({ agencyFolders: st.agencyFolders.filter((f) => f.id !== 'tp-people'), removedAgencies: ['bestimage'] }); });
  await load();
  const paste = async () => { await p.evaluate((c) => { const q = document.getElementById('q'); q.value = c; q.dispatchEvent(new Event('input')); }, code); await p.waitForTimeout(800); };
  const view = () => p.evaluate(() => {
    const vis = (el) => el && el.offsetParent !== null;
    return {
      titre: document.getElementById('editorTitle').textContent,
      contenu: document.getElementById('importConfirmText').textContent,
      effet: document.getElementById('shareEffects').textContent,
      boutons: [...document.querySelectorAll('#importConfirm .replace-actions button')].filter(vis).map((b) => b.textContent),
      focus: document.activeElement.textContent,
      formulaireVisible: ['detQ', 'detectBtn', 'manualLink', 'detUrl'].filter((x) => vis(document.getElementById(x))),
      cases: vis(document.querySelector('#importConfirm .import-parts')),
    };
  });
  await paste();
  console.log('1. code utile :', JSON.stringify(await view()));
  await p.screenshot({ path: `${OUT}/share-add.png`, fullPage: false });
  await p.keyboard.press('Enter'); await p.waitForTimeout(1000);
  console.log('   après Ajouter :', JSON.stringify({ msg: await p.textContent('#msg'), liste: await p.evaluate(() => !document.getElementById('form').hidden) }));
  await paste();
  console.log('2. même code :', JSON.stringify(await view()));
  await p.screenshot({ path: `${OUT}/share-nothing.png`, fullPage: false });
  await p.click('#importCancel'); await p.waitForTimeout(400);
  console.log('   Retour → liste :', await p.evaluate(() => !document.getElementById('form').hidden && document.getElementById('editorView').hidden));
  await paste(); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  console.log('3. Échap → liste :', await p.evaluate(() => !document.getElementById('form').hidden && document.getElementById('editorView').hidden));
  // 4. + Ajouter une agence ensuite : formulaire complet de retour
  await p.click('#list .add-agency button'); await p.waitForTimeout(400);
  console.log('4. ajout normal :', JSON.stringify(await p.evaluate(() => ({ titre: document.getElementById('editorTitle').textContent, detQ: document.getElementById('detQ').offsetParent !== null, classe: document.getElementById('editorView').className }))));
  await p.click('#edBack'); await p.waitForTimeout(300);
  // 5. Dans les options
  await p.click('#settings'); await p.waitForTimeout(300);
  await p.fill('#shareCodeInput', code); await p.waitForTimeout(800);
  console.log('5. options :', JSON.stringify(await p.evaluate(() => ({ titre: document.getElementById('importTitleText').textContent, boutons: [...document.querySelectorAll('#importConfirm .replace-actions button')].filter((b) => b.offsetParent).map((b) => b.textContent), effet: document.getElementById('shareEffects').textContent }))));
  await p.click('#importCancel'); await p.waitForTimeout(300);
  console.log('   Fermer : toujours dans les options :', await p.evaluate(() => !document.getElementById('settingsView').hidden));
  // 6. Import d'un fichier : boîte classique intacte
  const file = await p.evaluate(async () => JSON.stringify(await buildConfigExport()));
  await p.setInputFiles('#importFile', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(file) }); await p.waitForTimeout(800);
  console.log('6. fichier :', JSON.stringify(await p.evaluate(() => ({ cases: document.querySelector('#importConfirm .import-parts').offsetParent !== null, modes: document.querySelector('#importConfirm .import-mode').offsetParent !== null, boutons: [...document.querySelectorAll('#importConfirm .replace-actions button')].filter((b) => b.offsetParent).map((b) => b.textContent) }))));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
