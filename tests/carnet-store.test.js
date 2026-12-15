// Stockage du carnet : fiches, verrou, chiffrement au repos (évalué dans carnet.html).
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
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const errOf = (fn, arg) => p.evaluate(async ([src, a]) => { try { await (0, eval)(src)(a); return 'ok'; } catch (x) { return x.message; } }, [fn.toString(), arg]);

  check('exists avant', (await ev(() => Carnet.exists())) === false);
  check('constantes', (await ev(() => [CARNET_KEY, CARNET_ON_KEY, CARNET_TILES_KEY])).join() === 'carnet,carnetEnabled,carnetTiles');
  await ev(() => Carnet.create('phrase un'));
  check('exists après', (await ev(() => Carnet.exists())) === true);
  check('create déverrouille', (await ev(() => Carnet.isUnlocked())) === true);
  check('create double', (await errOf(() => Carnet.create('x'))) === 'exists');

  const s1 = await ev(() => Carnet.save({ firstName: ' Anne ', lastName: ' Dupont ', phone: '06 12 34 56 78', lat: '48.5', lon: null, junk: 'x' }));
  check('save trim + id', s1.lastName === 'Dupont' && s1.firstName === 'Anne' && /^p-/.test(s1.id) && s1.created && s1.modified, JSON.stringify(s1));
  check('lat nombre, champ inconnu retiré', s1.lat === 48.5 && s1.lon === null && !('junk' in s1), JSON.stringify(s1));
  check('nom obligatoire', (await errOf(() => Carnet.save({ lastName: '   ' }))) === 'name-required');
  const s2 = await ev((id) => Carnet.save({ id, lastName: 'Dupont', notes: 'n' }), s1.id);
  check('modified augmente', s2.modified > s1.modified && s2.created === s1.created, JSON.stringify([s1, s2]));

  const raw = JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet')));
  check('stockage chiffré', raw.length > 50 && !raw.includes('Dupont') && !raw.includes('06 12'));

  await ev(() => Carnet.lock());
  check('verrouillé', (await ev(() => Carnet.isUnlocked())) === false);
  check('list verrouillé', (await errOf(() => Carnet.list())) === 'locked');
  check('save verrouillé', (await errOf(() => Carnet.save({ lastName: 'a' }))) === 'locked');
  const before = JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet')));
  check('mauvaise phrase', (await errOf(() => Carnet.unlock('faux'))) === 'bad-passphrase');
  check('toujours verrouillé', (await ev(() => Carnet.isUnlocked())) === false);
  check('stockage intact', JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet'))) === before);
  await ev(() => Carnet.unlock('phrase un'));
  check('retrouve la fiche', (await ev(() => Carnet.list())).length === 1);

  const rem = await ev((id) => Carnet.remove(id), s1.id);
  check('remove renvoie', rem.id === s1.id && (await ev(() => Carnet.list())).length === 0);
  await ev((r) => Carnet.restore(r), rem);
  await ev(() => Carnet.lock()); await ev(() => Carnet.unlock('phrase un'));
  check('restore persiste', (await ev(() => Carnet.list())).map((x) => x.id).join() === s1.id);

  await ev(() => { Carnet.LOCK_MS = 200; });
  await ev(() => Carnet.save({ lastName: 'Martin' }));
  await p.waitForTimeout(400);
  check('verrou auto', (await ev(() => Carnet.isUnlocked())) === false);
  check('list lève', (await errOf(() => Carnet.list())) === 'locked');
  await ev(() => { Carnet.LOCK_MS = 15 * 60 * 1000; });
  await ev(() => Carnet.unlock('phrase un'));
  check('fiche avant verrou conservée', (await ev(() => Carnet.list())).some((x) => x.lastName === 'Martin'));

  check('changePassphrase mauvaise ancienne', (await errOf(() => Carnet.changePassphrase('faux', 'neuve'))) === 'bad-passphrase');
  await ev(() => Carnet.changePassphrase('phrase un', 'phrase deux'));
  await ev(() => Carnet.lock());
  check('ancienne refusée', (await errOf(() => Carnet.unlock('phrase un'))) === 'bad-passphrase');
  await ev(() => Carnet.unlock('phrase deux'));
  check('nouvelle ok', (await ev(() => Carnet.list())).length === 2);

  await ev(() => Carnet.erase());
  check('erase', (await ev(() => Carnet.exists())) === false && (await ev(() => Carnet.isUnlocked())) === false);
  console.log('erreurs', JSON.stringify(errs));
  check('aucune erreur de page', errs.length === 0);
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
