// Chiffrement du carnet (v2 Argon2id, lecture v1 PBKDF2) : évalué dans la page carnet.html (WebCrypto n'est dispo que là, en contexte sécurisé).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
(async () => {
  const lib = fs.readFileSync(path.join(EXT, 'vendor', 'hash-wasm', 'argon2.umd.min.js'));
  const pinned = fs.readFileSync(path.join(__dirname, '..', 'tools', 'argon2', 'argon2.umd.min.sha256'), 'utf8').split(/\s+/)[0];
  check('vendor : hash-wasm (argon2) identique au SHA-256 épinglé dans tools/argon2', crypto.createHash('sha256').update(lib).digest('hex') === pinned);
  check('vendor : LICENSE (MIT) et VERSION', /MIT License/.test(fs.readFileSync(path.join(EXT, 'vendor', 'hash-wasm', 'LICENSE'), 'utf8')) && /^hash-wasm 4\.13\.0/.test(fs.readFileSync(path.join(EXT, 'vendor', 'hash-wasm', 'VERSION'), 'utf8')));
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
  check('enveloppe inconnue', (await errOf({ v: 2 })) === 'bad-envelope' && (await errOf({ v: 3 })) === 'bad-envelope');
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
    const e = await sealCarnet({ n: 'secret-fiche' }, 'phrase', 600000);
    const t = performance.now(); await openCarnet(e, 'phrase'); const ms = Math.round(performance.now() - t);
    return { iterations: e.kdf.iterations, ms, plain: JSON.stringify(e).includes('secret-fiche'), shape: [e.v, e.kdf.name, e.kdf.hash, e.cipher.name, atob(e.kdf.salt).length, atob(e.cipher.iv).length] };
  });
  check('v1 (lecture des anciens carnets) : PBKDF2 lu', it.iterations >= 600000 && JSON.stringify(it.shape) === '[1,"PBKDF2","SHA-256","AES-GCM",16,12]', JSON.stringify(it));
  check('rien en clair', !it.plain);

  // --- v2 : Argon2id (hash-wasm), écrit par défaut ---
  const v2 = await p.evaluate(async () => {
    const e = await sealCarnet({ n: 'secret-fiche' }, 'phrase longue');
    const ms = [];
    for (let i = 0; i < 3; i++) { const t = performance.now(); await openCarnet(e, 'phrase longue'); ms.push(Math.round(performance.now() - t)); }
    let wrong; try { await openCarnet(e, 'autre phrase'); wrong = 'ok'; } catch (x) { wrong = x.message; }
    return { e, ms, wrong, rt: JSON.stringify(await openCarnet(e, 'phrase longue')), salt: atob(e.kdf.salt).length, iv: atob(e.cipher.iv).length };
  });
  check('v2 : forme { v: 2, kdf: Argon2id m=65536 t=3 p=1, sel 16 octets }', v2.e.v === 2 && v2.e.kdf.name === 'Argon2id' && v2.e.kdf.m === 65536 && v2.e.kdf.t === 3 && v2.e.kdf.p === 1 && v2.salt === 16 && v2.iv === 12 && v2.e.cipher.name === 'AES-GCM' && !('iterations' in v2.e.kdf), JSON.stringify(v2.e.kdf));
  check('v2 : aller-retour', v2.rt === '{"n":"secret-fiche"}', v2.rt);
  check('v2 : mauvaise phrase', v2.wrong === 'bad-passphrase', v2.wrong);
  check('v2 : rien en clair', !JSON.stringify(v2.e).includes('secret-fiche'));
  console.log('openCarnet v2 (Argon2id 64 Mio, t=3, p=1) :', v2.ms.join(', '), 'ms');
  check('v2 : déverrouillage en moins de 1,5 s', Math.max(...v2.ms) < 1500, v2.ms.join());
  const t1 = Date.now();
  check('v2 : m au-delà de 131072 refusé sans calcul', (await errOf({ ...v2.e, kdf: { ...v2.e.kdf, m: 131073 } })) === 'bad-envelope' && Date.now() - t1 < 1000);
  check('v2 : t au-delà de 4 refusé sans calcul', (await errOf({ ...v2.e, kdf: { ...v2.e.kdf, t: 5 } })) === 'bad-envelope');
  check('v2 : p au-delà de 1 refusé sans calcul', (await errOf({ ...v2.e, kdf: { ...v2.e.kdf, p: 2 } })) === 'bad-envelope');
  check('v1 : plus de 2 000 000 itérations refusées sans calcul', (await errOf({ ...good, kdf: { ...good.kdf, iterations: 2000001 } })) === 'bad-envelope');
  check('plafonds atteints exactement : enveloppe acceptée (la clé seule échoue)', (await errOf({ ...good, kdf: { ...good.kdf, iterations: 1001 } })) === 'bad-passphrase');
  check('v2 : t = 0 et m sous 8·p refusés', (await errOf({ ...v2.e, kdf: { ...v2.e.kdf, t: 0 } })) === 'bad-envelope' && (await errOf({ ...v2.e, kdf: { ...v2.e.kdf, m: 7 } })) === 'bad-envelope');
  check('v2 : nom de dérivation inconnu refusé', (await errOf({ ...v2.e, kdf: { ...v2.e.kdf, name: 'PBKDF2' } })) === 'bad-envelope');
  check('v2 : réglages non entiers refusés', (await errOf({ ...v2.e, kdf: { ...v2.e.kdf, m: '65536' } })) === 'bad-envelope');
  check('v2 : copie propre (cleanCarnetEnvelope) garde les réglages', await p.evaluate((e) => { const c = cleanCarnetEnvelope({ ...e, extra: 1, kdf: { ...e.kdf, junk: 2 } }); return c && c.v === 2 && JSON.stringify(Object.keys(c.kdf)) === '["name","m","t","p","salt"]' && !('extra' in c); }, v2.e));
  const kdfErr = await p.evaluate(async (e) => { const o = hashwasm.argon2id; hashwasm.argon2id = async () => { throw new RangeError('WebAssembly.Memory'); }; try { await openCarnet(e, 'phrase longue'); return 'ok'; } catch (x) { return x.message; } finally { hashwasm.argon2id = o; } }, v2.e);
  check('v2 : échec du calcul de la clé (mémoire) : kdf-failed, pas « abîmé », message à part', kdfErr === 'kdf-failed' && await p.evaluate(() => errText(new Error('kdf-failed'), 'unlock') === t('carnet.err.kdf') && !/abîm|illisible/.test(t('carnet.err.kdf'))), kdfErr);
  check('vendor : WebAssembly autorisé par la CSP (wasm-unsafe-eval seulement)', await p.evaluate(() => chrome.runtime.getManifest().content_security_policy.extension_pages === "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; connect-src 'none'"));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
