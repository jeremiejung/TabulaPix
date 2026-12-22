// Dossier d'agences de la fenêtre : il s'ouvre et se referme en hauteur progressive (fenêtre et colonne latérale),
// sauf si l'animation est réduite.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  // Hauteurs du dossier, image par image, pendant 320 ms après le clic sur son titre.
  const sample = (p) => p.evaluate(() => new Promise((done) => {
    const group = document.querySelector('#list li.group:not(.root)'), seen = [];
    const t0 = performance.now();
    const step = () => { seen.push(Math.round(group.getBoundingClientRect().height)); if (performance.now() - t0 < 320) requestAnimationFrame(step); else done({ seen, same: group.isConnected }); };
    group.querySelector('.folder-name').click();
    step();
  }));
  const between = (s) => { const a = s.seen[0], b = s.seen[s.seen.length - 1], lo = Math.min(a, b), hi = Math.max(a, b); return new Set(s.seen.filter((h) => h > lo + 2 && h < hi - 2)).size; };
  for (const [label, url] of [['fenêtre', 'popup.html'], ['colonne latérale', 'popup.html?panel=1']]) {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewportSize({ width: 380, height: 700 });
    await p.goto(`chrome-extension://${id}/${url}`); await p.waitForSelector('#list li.group:not(.root)');
    if (url.includes('panel')) await p.evaluate(() => document.documentElement.classList.add('panel'));
    await p.waitForTimeout(400);
    for (let i = 0; i < 2; i++) {
      const closed = await p.evaluate(() => document.querySelector('#list li.group:not(.root)').classList.contains('collapsed'));
      const s = await sample(p);
      check(`${label} : ${closed ? 'ouverture' : 'fermeture'} progressive, liste non redessinée`, s.same && between(s) >= 3 && s.seen[0] !== s.seen[s.seen.length - 1], JSON.stringify(s));
      await p.waitForTimeout(200);
    }
    await p.emulateMedia({ reducedMotion: 'reduce' });
    const s = await sample(p);
    check(`${label} : animation réduite, aucune hauteur intermédiaire`, between(s) === 0, JSON.stringify(s));
    await p.close();
  }
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
