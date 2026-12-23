// Bandeau du carnet : aucune largeur de 300 à 1400 px ne fait déborder la page ni le bandeau, en français comme en
// anglais ; « Réglages » et « Verrouiller » passent en icônes (infobulle, nom accessible) quand la place manque.
const { check, launch, routeTiles } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  await routeTiles(ctx);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => { await Carnet.create('phrase de test assez longue'); await Carnet.save({ lastName: 'Durand', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] }); people = Carnet.list(); openBook(); });
  await p.waitForSelector('body:not(.locked)', T);
  for (const lang of ['fr', 'en']) {
    await sw.evaluate((l) => chrome.storage.local.set({ lang: l }), lang);
    await p.waitForFunction((l) => document.getElementById('lockNow').title === (l === 'fr' ? 'Verrouiller' : 'Lock'), lang, T); // textes de la langue en place
    const bad = [];
    for (let w = 300; w <= 1400; w += 10) {
      await p.setViewportSize({ width: w, height: 700 });
      const r = await p.evaluate(() => {
        const de = document.documentElement, mast = document.querySelector('.mast'), lock = document.getElementById('lockNow');
        const inside = [...mast.querySelectorAll('button, h1')].every((e) => e.getBoundingClientRect().right <= mast.getBoundingClientRect().right + 0.5);
        return { page: de.scrollWidth <= de.clientWidth, mast: mast.scrollWidth <= mast.clientWidth && inside, oneLine: mast.getBoundingClientRect().height < 56, name: lock.textContent.trim() !== '' || !!lock.title, lbl: getComputedStyle(lock.querySelector('.btn-lbl')).display !== 'none' };
      });
      if (!r.page || !r.mast || !r.oneLine || !r.name) bad.push(w + ':' + JSON.stringify(r));
      if (w === 360) check(`${lang} 360 px : « Verrouiller » en icône, avec son infobulle`, !r.lbl && !!(await p.getAttribute('#lockNow', 'title')));
      if (w === 1200) check(`${lang} 1200 px : « Verrouiller » écrit en entier`, r.lbl);
    }
    check(`${lang} : aucun débordement de 300 à 1400 px (scrollWidth ≤ clientWidth), bandeau sur une ligne`, !bad.length, bad.slice(0, 6).join(' '));
  }
  const acc = await p.evaluate(() => { const b = document.getElementById('lockNow'); return b.title === 'Lock' && b.querySelector('svg').getAttribute('aria-hidden') === 'true'; });
  check('EN : infobulle « Lock », icône cachée aux lecteurs d’écran', acc);
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})();
