// Agence fournie modifiée dont TabulaPix a changé la recherche depuis (« revised ») :
// pastille « Mise à jour » dans la liste, encadré dans ses réglages, deux choix.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const OLD = { url: 'https://recherche.signatures-photographies.com/recherche?q={q}' };
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const setup = (extra) => sw.evaluate(([ov, extra]) => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', checkedAgencies: ['signatures'], agencyOverrides: { signatures: ov, reuters: { url: 'https://www.reutersconnect.com/all?q={q}' } }, ...extra })), [OLD, extra]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const open = async () => { await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li'); };
  const pills = () => p.evaluate(() => [...document.querySelectorAll('.upd-pill')].map((b) => b.closest('li').dataset.id));

  await setup({}); await open();
  check('modifiée avant la mise à jour : pastille sur Signatures seulement (pas Reuters, sans « revised »)', (await pills()).join() === 'signatures', JSON.stringify(await pills()));
  check('pendingUpdate : version enregistrée plus ancienne → signalée, égale → non', await p.evaluate(() => pendingUpdate({ id: 'signatures', modified: true }, { signatures: '3.10.0' }) === '3.10.1' && pendingUpdate({ id: 'signatures', modified: true }, { signatures: '3.10.1' }) === null && pendingUpdate({ id: 'signatures', modified: false }, {}) === null));

  await p.click('.upd-pill');
  await p.waitForSelector('#editorView:not([hidden])');
  const box = await p.evaluate(() => ({ shown: !document.getElementById('updBox').hidden, text: document.getElementById('updText').textContent }));
  check('clic : réglages de l’agence, encadré avec la version', box.shown && /3\.10\.1/.test(box.text) && /Signatures/.test(box.text), JSON.stringify(box));
  await p.screenshot({ path: `${OUT}/agency-update.png` });

  await p.click('#updKeep');
  const kept = await p.evaluate(async () => ({ hidden: document.getElementById('updBox').hidden, seen: (await chrome.storage.local.get('overrideSeen')).overrideSeen, ov: Boolean((await chrome.storage.local.get('agencyOverrides')).agencyOverrides.signatures) }));
  check('« Garder la mienne » : encadré fermé, version gardée, réglages intacts', kept.hidden && kept.seen && kept.seen.signatures === chrome_version(EXT) && kept.ov, JSON.stringify(kept));
  await open();
  check('gardée : plus de pastille', (await pills()).length === 0, JSON.stringify(await pills()));

  await setup({}); await open();
  await p.click('.upd-pill'); await p.waitForSelector('#editorView:not([hidden])');
  await p.click('#updTake');
  await p.waitForSelector('#mainForm:not([hidden]), form#main:not([hidden]), #list li', { timeout: 5000 });
  await p.waitForTimeout(400);
  const taken = await p.evaluate(async () => ({ ov: (await chrome.storage.local.get('agencyOverrides')).agencyOverrides.signatures || null, url: (await loadAgencies()).all.find((a) => a.id === 'signatures').url }));
  check('« Reprendre la version de TabulaPix » : réglages livrés', !taken.ov && taken.url === 'https://recherche.signatures-photographies.com/', JSON.stringify(taken));
  check('reprise : plus de pastille', (await pills()).length === 0, JSON.stringify(await pills()));

  // Modifiée et enregistrée dans cette version : rien à signaler.
  await setup({ overrideSeen: { signatures: chrome_version(EXT) } }); await open();
  check('enregistrée dans cette version : pas de pastille', (await pills()).length === 0);
  // Renommer une agence fournie non modifiée : nouvelle version modifiée, à jour.
  const renamed = await p.evaluate(async () => { await chrome.storage.local.set({ agencyOverrides: {}, overrideSeen: {} }); const a = (await loadAgencies()).all.find((x) => x.id === 'signatures'); const i = document.createElement('input'); i.value = 'Signatures photo'; await renameAgency(a, i); const st = await chrome.storage.local.get(['agencyOverrides', 'overrideSeen']); return { ov: Boolean(st.agencyOverrides.signatures), seen: (st.overrideSeen || {}).signatures || null }; });
  check('renommée maintenant : version modifiée notée à jour', renamed.ov && renamed.seen === chrome_version(EXT), JSON.stringify(renamed));
  // Renommer une version modifiée ancienne : elle reste signalée (ses réglages restent anciens).
  const old = await p.evaluate(async (ov) => { await chrome.storage.local.set({ agencyOverrides: { signatures: ov }, overrideSeen: {} }); const a = (await loadAgencies()).all.find((x) => x.id === 'signatures'); const i = document.createElement('input'); i.value = 'Signatures bis'; await renameAgency(a, i); return ((await chrome.storage.local.get('overrideSeen')).overrideSeen || {}).signatures || null; }, OLD);
  check('ancienne version modifiée renommée : toujours signalée', old === null, String(old));
  // Mode Modifier : pas de pastille (on range, on ne règle pas).
  await setup({}); await open(); await p.click('#organize'); await p.waitForTimeout(300);
  check('mode Modifier : pas de pastille', (await pills()).length === 0);
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
function chrome_version(ext) { return JSON.parse(require('fs').readFileSync(require('path').join(ext, 'manifest.json'), 'utf8')).version; }
