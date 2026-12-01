const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  const open = async () => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewportSize({ width: 300, height: 900 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.evaluate(() => document.documentElement.classList.remove('panel')); await p.waitForTimeout(400);
    return p;
  };
  const state = (p) => p.evaluate(async () => ({
    bandeau: document.getElementById('permBanner').hidden ? 'caché' : document.getElementById('permText').textContent,
    bouton: document.getElementById('goCount').textContent,
    cochées: (await chrome.storage.local.get('checkedAgencies')).checkedAgencies?.length ?? 'non enregistré',
    trois: ['abacapress', 'bloomberg', 'pixpalace'].map((x) => document.querySelector(`.agency-box[value="${x}"]`)?.checked),
  }));
  // A. Première installation
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  let p = await open();
  console.log('A. installation :', JSON.stringify(await state(p)));
  await p.screenshot({ path: `${OUT}/firstrun.png`, clip: { x: 0, y: 0, width: 300, height: 420 } });
  // B. Cocher Abacapress : pastille + bandeau, le bouton ne compte pas l'agence
  await p.check('.agency-box[value="abacapress"]'); await p.waitForTimeout(400);
  console.log('B. cochée :', JSON.stringify(await state(p)), '| pastille :', await p.locator('li.agency[data-id="abacapress"] .perm-pill').count());
  // C. Recherche : Abacapress n'est pas envoyée
  const jobs = await p.evaluate(async () => {
    let sent = null;
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (m) => { if (m && m.type === 'sweep') { sent = m.jobs.map((j) => j.id); return { ok: true }; } return orig(m); };
    window.close = () => {};
    document.getElementById('q').value = 'test';
    document.getElementById('form').requestSubmit();
    await new Promise((r) => setTimeout(r, 600));
    return sent;
  });
  console.log('C. onglets envoyés :', jobs && jobs.length, 'abacapress inclus :', jobs && jobs.includes('abacapress'));
  // D. Seule Abacapress cochée
  await p.click('[data-sel=none]'); await p.check('.agency-box[value="abacapress"]'); await p.waitForTimeout(400);
  await p.fill('#q', 'test'); await p.press('#q', 'Enter'); await p.waitForTimeout(300);
  console.log('D. seule à autoriser :', await p.textContent('#msg'));
  await p.close();
  // E. Utilisateur existant qui n'a jamais touché à ses cases
  await sw.evaluate(async () => { await chrome.storage.local.clear(); await chrome.storage.local.set({ lang: 'fr', seenAgencies: AGENCIES.map((a) => a.id), shippedFoldersDone: false }); });
  p = await open();
  console.log('E. existant :', JSON.stringify(await state(p)));
  await p.close();
  console.log('erreurs :', JSON.stringify(errs));
  await ctx.close();
})();
