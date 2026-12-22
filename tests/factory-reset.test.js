// Configuration d'usine : ce qui sera effacé d'abord, export possible, annulation ; import Remplacer : « Exporter d'abord ».
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, acceptDownloads: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done',
    customAgencies: [{ id: 'custom-abcd', name: 'Photothèque', url: 'https://photos.example.net/s?q={q}' }],
    selections: [{ id: 's-1', name: 'Forfait', agencies: ['reuters', 'afp'] }, { id: 's-2', name: 'Sport', agencies: ['afp'] }] })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let dialogs = 0; p.on('dialog', (d) => { dialogs++; d.dismiss(); });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.click('#settings'); await p.waitForTimeout(300);
  await p.click('#factoryBtn'); await p.waitForTimeout(300);
  const box = await p.evaluate(() => ({ open: !factoryBox.hidden, btn: document.getElementById('factoryBtn').hidden, items: [...document.querySelectorAll('#factoryList li')].map((l) => l.textContent), focus: document.activeElement.id }));
  check('usine : la boîte s’ouvre, sans fenêtre de Chrome', box.open && box.btn && dialogs === 0, JSON.stringify(box));
  check('usine : ce qui sera effacé est compté', box.items.some((x) => /ajoutées\s*: 1/.test(x)) && box.items.some((x) => /sélections enregistrées\s*: 2/.test(x)), JSON.stringify(box.items));
  check('usine : Annuler a le focus d’abord', box.focus === 'factoryCancel', box.focus);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#factoryExport')]);
  await p.waitForTimeout(200);
  check('usine : « Exporter d’abord » télécharge le fichier et le dit', Boolean(dl) && /tabulapix-config/.test(await p.textContent('#factoryMsg')), await p.textContent('#factoryMsg'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  const closed = await p.evaluate(async () => ({ hidden: factoryBox.hidden, kept: ((await chrome.storage.local.get('customAgencies')).customAgencies || []).length }));
  check('usine : Échap referme sans rien effacer', closed.hidden && closed.kept === 1, JSON.stringify(closed));
  // Quitter les options avec la boîte ouverte : elle est refermée au retour
  await p.click('#factoryBtn'); await p.waitForTimeout(200);
  await p.click('#back'); await p.waitForTimeout(300); await p.click('#settings'); await p.waitForTimeout(400);
  check('usine : refermée en revenant aux options', await p.evaluate(() => factoryBox.hidden && !document.getElementById('factoryBtn').hidden));
  // Import Remplacer : « Exporter d'abord », boîte seule en haut des options
  await p.evaluate(async () => { const f = await buildConfigExport(); await showImportConfirm(parseConfigImport(f)); });
  const add = await p.evaluate(() => ({ exp: document.getElementById('importExport').hidden, alone: settingsView.classList.contains('importing'), backup: getComputedStyle(document.getElementById('backupTitle')).display }));
  check('import : la boîte seule, en haut des options', add.alone && add.backup === 'none', JSON.stringify(add));
  check('import Ajouter : pas de « Exporter d’abord »', add.exp);
  await p.click('input[name="importMode"][value="replace"]');
  check('import Remplacer : « Exporter d’abord » proposé', await p.evaluate(() => !document.getElementById('importExport').hidden));
  await p.click('#importCancel'); await p.waitForTimeout(200);
  check('import annulé : les options reviennent', await p.evaluate(() => !settingsView.classList.contains('importing') && getComputedStyle(document.getElementById('backupTitle')).display !== 'none'));
  // Tout effacer
  await p.click('#factoryBtn'); await p.waitForTimeout(200);
  // Un carnet apparaît pendant que la boîte est ouverte (autre onglet) : le clic demande d'abord le mot.
  await sw.evaluate(() => chrome.storage.local.set({ carnet: { v: 2, kdf: { name: 'Argon2id', m: 65536, t: 3, p: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' }, cipher: { name: 'AES-GCM', iv: 'AAAAAAAAAAAAAAAA' }, data: 'AAAAAAAAAAAAAAAAAAAAAA==' } }));
  await p.click('#factoryOk'); await p.waitForTimeout(300);
  check('carnet apparu entre-temps : rien d’effacé, le mot est demandé', await p.evaluate(() => !document.getElementById('factoryWordLine').hidden && document.getElementById('factoryOk').disabled) && (await sw.evaluate(async () => 'carnet' in await chrome.storage.local.get(null))));
  // Changement de langue pendant que la boîte est ouverte : consigne et mot attendu suivent.
  await p.evaluate(() => { LANG = 'en'; applyI18n(); });
  check('changement de langue : « To confirm, type DELETE: », DELETE accepté', (await p.textContent('#factoryWordLabel')) === 'To confirm, type DELETE:' && await (async () => { await p.fill('#factoryWord', 'delete'); return !(await p.isDisabled('#factoryOk')); })());
  await p.evaluate(() => { LANG = 'fr'; applyI18n(); });
  await sw.evaluate(() => chrome.storage.local.remove('carnet'));
  await p.click('#factoryCancel'); await p.waitForTimeout(100);
  await p.click('#factoryBtn'); await p.waitForTimeout(200);
  check('usine sans carnet : pas de mot à taper, « Tout effacer » actif', !(await p.isVisible('#factoryWord')) && !(await p.isDisabled('#factoryOk')));
  await Promise.all([p.waitForEvent('load').catch(() => {}), p.click('#factoryOk')]);
  await p.waitForTimeout(800);
  const after = await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
  check('usine : « Tout effacer » efface', !after.includes('customAgencies') && !after.includes('selections'), JSON.stringify(after));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
