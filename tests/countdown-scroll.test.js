// Fin du compte à rebours de Tout / Aucune : la liste reste là où on l'avait fait défiler
// (la barre redessinée ne ramène pas la page en haut), en fenêtre comme en colonne ; la ligne
// des sélections, dans l'en-tête, reste visible pendant qu'on fait défiler.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', checkedAgencies: ['reuters', 'afp'] })));
  for (const panel of [false, true]) {
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewportSize({ width: 360, height: 600 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    if (panel) await p.evaluate(() => document.documentElement.classList.add('panel'));
    await p.evaluate(async () => { for (const g of document.querySelectorAll('li.group.collapsed')) await setCollapsed(g, false); });
    await p.click('[data-sel="none"]'); // le bouton garde le focus, comme après un clic
    await p.mouse.move(180, 590); // la souris quitte le bouton (le décompte est en pause dessous)
    await p.evaluate(() => scrollTo(0, 700)); await p.waitForTimeout(200);
    const before = await p.evaluate(() => scrollY);
    await p.evaluate(() => { countdowns.get('bulk').left = 300; });
    await p.waitForTimeout(900);
    const after = await p.evaluate(() => scrollY);
    const barTop = await p.evaluate(() => document.getElementById('selBar').getBoundingClientRect().top);
    const label = panel ? 'colonne' : 'fenêtre';
    check(`${label} : le décompte est fini`, await p.evaluate(() => !countdownActive('bulk')));
    check(`${label} : la liste n'est pas remontée`, before > 300 && Math.abs(after - before) < 2, `${before} → ${after}`);
    check(`${label} : la ligne des sélections reste à l'écran`, barTop >= 0 && barTop < 200, String(barTop));
    check(`${label} : aucune erreur`, !errs.length, JSON.stringify(errs));
    await p.close();
  }
  await ctx.close();
})();
