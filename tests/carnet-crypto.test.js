// Chiffrement du carnet : évalué dans la page carnet.html (WebCrypto n'est dispo que là, en contexte sécurisé).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);

  const rt = await p.evaluate(async () => JSON.stringify(await openCarnet(await sealCarnet({ a: 1 }, 'phrase longue'), 'phrase longue')));
  check('aller-retour', rt === '{"a":1}', rt);

  const bad = await p.evaluate(async () => { const e = await sealCarnet({ a: 1 }, 'phrase longue', 1000); try { await openCarnet(e, 'autre'); return 'ok'; } catch (x) { return x.message; } });
  check('mauvaise phrase', bad === 'bad-passphrase', bad);

  const iv = await p.evaluate(async () => { const a = await sealCarnet({ a: 1 }, 'p', 1000), b = await sealCarnet({ a: 1 }, 'p', 1000); return [a.cipher.iv !== b.cipher.iv, a.data !== b.data, a.kdf.salt !== b.kdf.salt]; });
  check('iv neuf', iv.every(Boolean), iv);

  const errOf = (env) => p.evaluate(async (e) => { try { await openCarnet(e, 'p'); return 'ok'; } catch (x) { return x.message; } }, env);
  check('enveloppe inconnue', (await errOf({ v: 2 })) === 'bad-envelope');
  const good = await p.evaluate(() => sealCarnet({ a: 1 }, 'p', 1000));
  check('champ manquant', (await errOf({ ...good, data: undefined })) === 'bad-envelope');
  check('kdf manquant', (await errOf({ v: 1, cipher: good.cipher, data: good.data })) === 'bad-envelope');
  check('base64 invalide', (await errOf({ ...good, data: '!!!' })) === 'bad-envelope');
  check('itérations absurdes', (await errOf({ ...good, kdf: { ...good.kdf, iterations: 0 } })) === 'bad-envelope');
  const t0 = Date.now();
  check('itérations 2e9', (await errOf({ ...good, kdf: { ...good.kdf, iterations: 2e9 } })) === 'bad-envelope' && Date.now() - t0 < 2000);
  check('sel de mauvaise longueur', (await errOf({ ...good, kdf: { ...good.kdf, salt: 'AAAA' } })) === 'bad-envelope');
  check('iv de mauvaise longueur', (await errOf({ ...good, cipher: { ...good.cipher, iv: 'AAAA' } })) === 'bad-envelope');
  check('null', (await errOf(null)) === 'bad-envelope');

  const it = await p.evaluate(async () => {
    const e = await sealCarnet({ n: 'secret-fiche' }, 'phrase');
    const t = performance.now(); await openCarnet(e, 'phrase'); const ms = Math.round(performance.now() - t);
    return { iterations: e.kdf.iterations, ms, plain: JSON.stringify(e).includes('secret-fiche'), shape: [e.v, e.kdf.name, e.kdf.hash, e.cipher.name, atob(e.kdf.salt).length, atob(e.cipher.iv).length] };
  });
  check('itérations', it.iterations >= 600000, it.iterations);
  check('rien en clair', !it.plain);
  check('forme de l’enveloppe', JSON.stringify(it.shape) === '[1,"PBKDF2","SHA-256","AES-GCM",16,12]', JSON.stringify(it.shape));
  console.log('openCarnet', it.ms, 'ms à', it.iterations, 'itérations');
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
