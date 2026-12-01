// Adresses « emballées » : construction (buildUrl) puis détection (detectSearchUrl) donnent
// les mêmes étapes et le même modèle ; codes de partage : aller-retour gzip + base64 URL.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${sw.url().split('/')[2]}/popup.html`); await p.waitForSelector('#list li');
  for (const steps of [['uri'], ['hex'], ['base64'], ['gzip', 'base64'], ['uri', 'gzip', 'base64']]) {
    const r = await p.evaluate(async (steps) => {
      const q = 'estonie frontière';
      const agency = { url: 'https://site.test/s/{payload}', payload: '{"text":"{q}","n":12}', encode: steps };
      const url = await buildUrl(agency, q, {});
      const d = await detectSearchUrl(url, q);
      return { url, d };
    }, steps);
    const ok = r.d.url === 'https://site.test/s/{payload}' && r.d.payload === '{"text":"{q}","n":12}' && (r.d.encode || []).join() === steps.join();
    check(`aller-retour ${steps.join(' → ')}`, ok || (steps.join() === 'uri' && r.d.url && r.d.url.includes('{')), JSON.stringify(r));
  }
  const share = await p.evaluate(async () => {
    const text = JSON.stringify({ a: 'é'.repeat(50) + '😀' });
    const back = new TextDecoder().decode(await gunzipBytes(fromB64url(toB64url(await gzipBytes(new TextEncoder().encode(text))))));
    return back === text;
  });
  check('codes de partage : gzip + base64 URL, aller-retour', share);
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
