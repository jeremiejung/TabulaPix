// Agences « ascii » (Warner Bros. Discovery) : leur site refuse les accents dans l'adresse
// (403) ; les mots-clés y partent sans accents ni caractères typographiques. Les autres
// agences gardent les accents (encodés).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const r = await p.evaluate(async () => {
    const options = await loadOptions(), all = (await loadAgencies(options)).all;
    const wbd = all.find((a) => a.id === 'wbd'), afp = all.find((a) => !a.ascii && !a.payload && !a.fill && /[?&=]\{q\}/.test(a.url));
    return {
      wbd: await buildUrl(wbd, 'Mélanaia  Trump’s « cœur » Müller', options),
      afp: await buildUrl(afp, 'mélanaia', options),
      edited: await buildUrl({ ...wbd, name: 'WBD perso' }, 'café', options),
      plain: asciiQuery('Ça déjà vu — naïve'),
    };
  });
  const q = new URL(r.wbd).searchParams.get('search_api_fulltext');
  check('Warner : accents et typographie retirés', q === 'Melanaia Trump\'s " coeur " Muller', q);
  check('Warner : adresse sans octet non ASCII encodé', !/%[89A-F][0-9A-F]/i.test(r.wbd), r.wbd);
  check('autre agence : accents gardés (encodés)', r.afp.includes('m%C3%A9lanaia'), r.afp);
  check('agence Warner modifiée : toujours sans accents', r.edited.includes('search_api_fulltext=cafe&'), r.edited);
  check('tirets et symboles hors ASCII : espace', r.plain === 'Ca deja vu naive', r.plain);
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
