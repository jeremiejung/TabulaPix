// Taper des mots-clés en bas de la liste : la liste ne remonte pas à chaque frappe
// (la marge sous l'en-tête collant ne s'applique pas au champ, qui est dans l'en-tête).
// Une case de la liste qui reçoit le focus n'est toujours pas cachée sous l'en-tête.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 360, height: 500 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  for (const panel of [false, true]) {
    await p.evaluate((panel) => { document.documentElement.classList.toggle('panel', panel); scrollTo(0, document.scrollingElement.scrollHeight); }, panel);
    await p.waitForTimeout(100);
    const y0 = await p.evaluate(() => scrollY);
    await p.focus('#q'); await p.evaluate(() => { document.getElementById('q').value = ''; });
    const ys = [];
    for (const ch of 'reuters') { await p.keyboard.type(ch); await p.waitForTimeout(40); ys.push(await p.evaluate(() => scrollY)); }
    check(`${panel ? 'colonne' : 'popup'} : la liste reste en bas pendant la frappe`, y0 > 0 && ys.every((y) => y === y0), y0 + ' → ' + ys.join(' '));
  }
  // Focus sur une case passée sous l'en-tête : elle est ramenée sous l'en-tête, pas derrière.
  const r = await p.evaluate(() => {
    const boxes = [...document.querySelectorAll('input.agency-box')].filter((b) => b.getClientRects().length);
    const b = boxes[Math.min(3, boxes.length - 1)];
    scrollTo(0, b.getBoundingClientRect().top + scrollY - 20); // la case passe derrière l'en-tête
    b.focus();
    return { top: b.getBoundingClientRect().top, head: document.getElementById('masthead').getBoundingClientRect().bottom };
  });
  check('case au focus : pas cachée sous l’en-tête', r.top >= r.head - 1, JSON.stringify(r));
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
