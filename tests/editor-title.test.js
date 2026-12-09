// Titre de l'éditeur d'agence : le nom de l'agence modifiée se lit en entier (le titre
// passe à la ligne au lieu d'être coupé par « … »), en popup comme dans une colonne étroite.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  for (const [w, panel, zoom] of [[360, false, 1], [240, true, 1]]) {
    const p = await ctx.newPage(); await p.setViewportSize({ width: w, height: 600 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.evaluate(([panel, zoom]) => { document.documentElement.classList.toggle('panel', panel); document.documentElement.style.zoom = zoom; }, [panel, zoom]);
    await p.evaluate(async () => showEditor((await loadAgencies()).all.find((a) => a.id === 'reuters-standard')));
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const h = document.getElementById('editorTitle'), b = document.getElementById('edBack'), hr = h.getBoundingClientRect(), br = b.getBoundingClientRect();
      return { text: h.textContent, cut: h.scrollWidth > h.clientWidth + 1, lines: Math.round(hr.height / parseFloat(getComputedStyle(h).lineHeight || 20)), overlap: hr.right > br.left + 1 && hr.bottom > br.top, page: document.documentElement.scrollWidth <= innerWidth }; });
    check(`${w}px${panel ? ' colonne' : ''}${zoom > 1 ? ' zoom 200 %' : ''} : nom de l'agence en entier, sans chevauchement`, r.text.includes('Reuters (standard)') && !r.cut && !r.overlap && r.page, JSON.stringify(r));
    if (OUT) await p.screenshot({ path: `${OUT}/editeur-titre-${w}${panel ? '-colonne' : ''}${zoom > 1 ? '-zoom' : ''}.png`, clip: { x: 0, y: 0, width: w, height: 110 } });
    await p.close();
  }
  await ctx.close();
})();
