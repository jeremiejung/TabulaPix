// Défilement du carnet. Côte à côte (≥ 860 px), la page elle-même ne défile pas : la liste défile dans sa colonne
// et la carte prend la hauteur qui reste (les noms des fiches, cachés en position absolue, ne débordent plus de la
// colonne pour allonger la page). Sous 860 px, la page défile normalement, sans espace vide après la fin.
const { PNG, launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1366, height: 768 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => { await Carnet.create('phrase de test assez longue'); openBook();
    for (let i = 0; i < 14; i++) await Carnet.save({ firstName: 'P', lastName: 'Nom' + i, city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.84 });
    people = Carnet.list(); render(); });
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 14, null, T);

  for (const w of [1280, 1440]) {
    await p.setViewportSize({ width: w, height: 768 }); await p.waitForTimeout(200);
    await p.mouse.move(150, 500);
    for (let i = 0; i < 25; i++) await p.mouse.wheel(0, 400);
    await p.waitForTimeout(300);
    const m = await p.evaluate(() => { const s = document.querySelector('.side'), map = document.getElementById('map').getBoundingClientRect();
      return { sh: document.scrollingElement.scrollHeight, ih: innerHeight, y: scrollY, end: Math.abs(s.scrollTop + s.clientHeight - s.scrollHeight) < 2, mapBottom: Math.round(map.bottom) }; });
    check(`${w} px : la liste défile jusqu’au bout dans sa colonne, la page ne défile pas`, m.end && m.y === 0 && m.sh <= m.ih, JSON.stringify(m));
    check(`${w} px : la carte va jusqu’en bas de la fenêtre`, m.mapBottom > m.ih - 80 && m.mapBottom <= m.ih, JSON.stringify(m));
  }

  await p.setViewportSize({ width: 600, height: 768 }); await p.waitForTimeout(300);
  await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(200);
  const n = await p.evaluate(() => { const side = document.querySelector('.side'), last = [...side.children].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').pop();
    return { sh: document.scrollingElement.scrollHeight, bottom: Math.round(last.getBoundingClientRect().bottom + scrollY), pad: parseFloat(getComputedStyle(side).paddingBottom), y: scrollY }; });
  check('600 px : la page défile, rien après le dernier élément que la marge du bas', n.y > 0 && n.sh - n.bottom <= n.pad + 1, JSON.stringify(n));

  check('aucune erreur de page', !errs.length, errs.join(' | '));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
