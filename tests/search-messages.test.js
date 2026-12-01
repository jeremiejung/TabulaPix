const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 800 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.evaluate(() => { document.documentElement.classList.add('panel'); const o = chrome.runtime.sendMessage.bind(chrome.runtime); chrome.runtime.sendMessage = async (m) => (m && m.type === 'sweep' ? { ok: true } : o(m)); });
  await p.waitForTimeout(200);
  const y = () => p.evaluate(() => Math.round(document.getElementById('selBar').getBoundingClientRect().top));
  const v = () => p.evaluate(() => ({ msg: document.getElementById('msg').textContent, err: document.getElementById('msg').classList.contains('err'), offre: !document.getElementById('tgOffer').hidden, focus: document.activeElement.id, valide: document.getElementById('q').checkValidity() }));
  console.log('repos, liste y :', await y());
  // 1. champ vide
  await p.fill('#q', ''); await p.press('#q', 'Enter'); await p.waitForTimeout(400);
  console.log('1. champ vide :', JSON.stringify(await v()), 'liste y', await y());
  await p.screenshot({ path: `${OUT}/empty-q.png`, clip: { x: 0, y: 0, width: 400, height: 220 } });
  await p.keyboard.type('e'); await p.waitForTimeout(300);
  console.log('   après frappe :', JSON.stringify(await v()));
  // 2. recherche normale (plusieurs dossiers) : pas de confirmation, la proposition se déroule
  await p.fill('#q', 'estonie'); await p.press('#q', 'Enter'); await p.waitForTimeout(600);
  console.log('2. recherche :', JSON.stringify(await v()), 'liste y', await y());
  await p.keyboard.type('x'); await p.waitForTimeout(400);
  console.log('   après frappe :', JSON.stringify(await v()), 'liste y', await y());
  // 3. avec une agence à autoriser
  await p.check('.agency-box[value="abacapress"]'); await p.waitForTimeout(300);
  await p.waitForTimeout(600); await p.fill('#q', 'estonie'); await p.press('#q', 'Enter'); await p.waitForTimeout(600);
  console.log('3. agence sautée :', JSON.stringify(await v()));
  await p.screenshot({ path: `${OUT}/skipped.png`, clip: { x: 0, y: 0, width: 400, height: 240 } });
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
