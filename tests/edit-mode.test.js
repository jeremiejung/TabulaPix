const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  for (const [w, panel] of [[300, false], [400, true]]) {
    await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewportSize({ width: w, height: 800 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.evaluate((panel) => document.documentElement.classList.toggle('panel', panel), panel);
    await p.click('#organize'); await p.waitForTimeout(300);
    await p.mouse.move(w - 2, 790); await p.waitForTimeout(150);
    const visible = await p.evaluate(() => [...document.querySelectorAll('#list .tool, #list .group-head .icon-btn:not(.toggle):not(.swatch)')].filter((b) => b.offsetParent).length);
    await p.screenshot({ path: `${OUT}/org-${w}-rest.png`, clip: { x: 0, y: 130, width: w, height: 330 } });
    const shown = '#list li.agency:not(.is-hidden)', hidden = '#list li.agency.is-hidden';
    const eye = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel + ' .eye-toggle'); const r = e.getBoundingClientRect(); return r.width ? Math.round(r.x) + ':' + (e.querySelector('use, svg')?.outerHTML.includes('eyeOff') ? 'barré' : 'icône') : 'caché'; }, sel);
    const r = { 'boutons visibles au repos': visible, 'œil masquée': await eye(hidden) };
    await p.hover(shown); await p.waitForTimeout(150); r['œil affichée survol'] = await eye(shown);
    await p.screenshot({ path: `${OUT}/org-${w}-hover.png`, clip: { x: 0, y: 130, width: w, height: 330 } });
    // icônes : l'œil d'une affichée et d'une masquée ne doivent pas être identiques
    r['icônes différentes'] = await p.evaluate(() => { const a = document.querySelector('#list li.agency:not(.is-hidden) .eye-toggle').innerHTML; const b = document.querySelector('#list li.agency.is-hidden .eye-toggle').innerHTML; return a !== b; });
    r['infobulles'] = await p.evaluate(() => [document.querySelector('#list li.agency:not(.is-hidden) .eye-toggle').title.slice(0, 22), document.querySelector('#list li.agency.is-hidden .eye-toggle').title.slice(0, 22)]);
    await p.mouse.move(w - 2, 790);
    await p.focus('#list li.agency:not(.is-hidden) .agency-box');
    const stops = [];
    for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); stops.push(await p.evaluate(() => { const e = document.activeElement; return e.classList.contains('aname-input') ? 'nom' : e.classList.contains('fdel') ? 'corbeille' : e.classList.contains('eye-toggle') ? 'œil' : e.classList.contains('agency-box') ? 'case' : 'crayon'; })); }
    r.tab = stops.join(' → ');
    // dossier : outils au focus clavier
    await p.focus('#list .group-head .fname-input'); await p.keyboard.press('Tab');
    r['dossier Tab'] = await p.evaluate(() => (document.activeElement.getAttribute('aria-label') || '').slice(0, 20));
    console.log((panel ? 'colonne ' : 'popup ') + w, JSON.stringify(r));
    await p.close();
  }
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
