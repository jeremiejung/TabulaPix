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

  const s1 = await ev(() => Carnet.save({ firstName: ' Anne ', lastName: ' Dupont ', phone: '06 12 34 56 78', lat: '48.5', lon: '7.75', junk: 'x' }));
  check('save trim + id', s1.lastName === 'Dupont' && s1.firstName === 'Anne' && /^p-/.test(s1.id) && s1.created && s1.modified, JSON.stringify(s1));
  check('lat nombre, champ inconnu retiré', s1.lat === 48.5 && s1.lon === 7.75 && !('junk' in s1), JSON.stringify(s1));
  const oob = await ev(async () => {
    const r = [];
    for (const [lat, lon] of [[95, 2], [45, -181], [48.5, null], [1e300, 1e300], [90, 180], [-90, -180]]) {
      const x = await Carnet.save({ lastName: 'Borne', lat, lon });
      r.push(`${x.lat},${x.lon}`);
      await Carnet.remove(x.id);
    }
    return r.join(' ');
  });
  check('coordonnées hors limites : lat et lon écartées ensemble', oob === 'null,null null,null null,null null,null 90,180 -90,-180', oob);
  check('nom obligatoire', (await errOf(() => Carnet.save({ lastName: '   ' }))) === 'name-required');
  // Fiche qui entre : longueurs plafonnées (noms et adresse 200, téléphone 50, notes 10 000) ; fiche relue : intacte.
  const caps = await ev(() => {
    const big = (n) => 'x'.repeat(n);
    const f = Carnet.normalize({ lastName: big(300), firstName: big(300), email: big(300), phone: '1'.repeat(80), notes: big(20000) });
    const k = Carnet.normalize({ lastName: big(300), notes: big(20000) }, 'keep');
    return [f.lastName.length, f.firstName.length, f.email.length, f.phone.length <= 50, f.notes.length, k.lastName.length, k.notes.length].join();
  });
  check('longueurs plafonnées à l’entrée, jamais à la relecture', caps === '200,200,200,true,10000,300,20000', caps);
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

  // --- Écritures concurrentes, verrou en vol, minuteur ---
  await ev(() => Carnet.create('p1'));
  await ev(() => Promise.all([Carnet.save({ lastName: 'Aa' }), Carnet.save({ lastName: 'Bb' })]));
  await ev(() => { Carnet.lock(); return Carnet.unlock('p1'); });
  check('deux save simultanés', (await ev(() => Carnet.list())).map((x) => x.lastName).sort().join() === 'Aa,Bb');

  const inflight = await ev(async () => {
    const pr = Carnet.save({ lastName: 'EnVol' });
    Carnet.lock();
    await pr;
    const lockedAfter = !Carnet.isUnlocked();
    await Carnet.unlock('p1');
    return [lockedAfter, Carnet.list().some((x) => x.lastName === 'EnVol')];
  });
  check('lock pendant save : fiche conservée, mémoire vide', inflight[0] && inflight[1], JSON.stringify(inflight));

  const failq = await ev(async () => {
    const r = await Promise.allSettled([Carnet.remove('inconnu'), Carnet.save({ lastName: 'Apres' })]);
    return [r[0].status, r[1].status, Carnet.list().some((x) => x.lastName === 'Apres')];
  });
  check('échec ne bloque pas la file', failq.join() === 'rejected,fulfilled,true', failq.join());

  const ws = await ev(async () => { const x = await Carnet.save({ id: '  ', lastName: 'Blanc' }); return /^p-/.test(x.id); });
  check('id blanc = sans id', ws);
  const tid = await ev(async () => { const a = await Carnet.save({ lastName: 'Trim' }); const b = await Carnet.save({ id: ' ' + a.id + ' ', lastName: 'Trim2' }); return [a.id === b.id, Carnet.list().filter((x) => x.id === a.id).length]; });
  check('id non nettoyé retrouvé', tid.join() === 'true,1', tid.join());
  const rs = await ev(async () => { await Carnet.restore({ id: 'p-x', lastName: ' R ', junk: 1, created: 5, modified: 9 }); return Carnet.list().find((x) => x.id === 'p-x'); });
  check('restore normalisé', rs.lastName === 'R' && !('junk' in rs) && rs.lat === null && rs.created === 5 && rs.modified === 9, JSON.stringify(rs));

  const er = await ev(async () => {
    const pr = Carnet.save({ lastName: 'Fantome' });
    const pe = Carnet.erase();
    await Promise.allSettled([pr, pe]);
    return [await Carnet.exists(), Carnet.isUnlocked()];
  });
  check('erase pendant save : rien ressuscité', er.join() === 'false,false', er.join());

  await ev(() => Carnet.create('p1'));
  await ev(() => { Carnet.LOCK_MS = 300; Carnet.touch(); });
  await p.waitForTimeout(200); await ev(() => Carnet.touch());
  await p.waitForTimeout(200);
  check('touch réarme le minuteur', (await ev(() => Carnet.isUnlocked())) === true);
  await p.waitForTimeout(600);
  check('puis verrou auto', (await ev(() => Carnet.isUnlocked())) === false);
  await ev(() => { Carnet.LOCK_MS = 15 * 60 * 1000; });

  // Mise en veille : le minuteur est suspendu, mais l'horloge avance ; checkIdle verrouille.
  const sleep = await ev(async () => {
    await Carnet.unlock('p1');
    const real = Date.now, at = (min) => { Date.now = () => real() + min * 60 * 1000; };
    try {
      at(1); Carnet.checkIdle(); const awake = Carnet.isUnlocked();
      at(16); Carnet.checkIdle(); return [awake, Carnet.isUnlocked()];
    } finally { Date.now = real; }
  });
  check('checkIdle : 1 minute sans action, ouvert ; 16 minutes (veille), verrouillé', sleep.join() === 'true,false', sleep.join());
  await ev(() => Carnet.unlock('p1'));
  const b1 = JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet')));
  check('mauvaise ancienne phrase', (await errOf(() => Carnet.changePassphrase('faux', 'z'))) === 'bad-passphrase');
  check('stockage identique', JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet'))) === b1);
  const cp = await ev(async () => {
    await Promise.all([Carnet.changePassphrase('p1', 'p2'), Carnet.save({ lastName: 'ApresCP' })]);
    Carnet.lock(); await Carnet.unlock('p2');
    return Carnet.list().some((x) => x.lastName === 'ApresCP');
  });
  check('save après changePassphrase utilise la nouvelle phrase', cp);
  await sw.evaluate(() => chrome.storage.local.clear());
  check('people non tableau refusé', (await (async () => {
    const env = await ev(() => sealCarnet({ people: 'x' }, 'p', 1000));
    await sw.evaluate((e) => chrome.storage.local.set({ carnet: e }), env);
    return errOf(() => Carnet.unlock('p'));
  })()) === 'bad-envelope');
  // --- migration v1 (PBKDF2) → v2 (Argon2id) : une fois, au premier déverrouillage réussi, par la file ---
  await sw.evaluate(() => chrome.storage.local.clear());
  const v1 = await ev(() => sealCarnet({ people: [{ id: 'p-1', lastName: 'Ancien', firstName: '', created: 1, modified: 1, phone: '0612345678' }, { id: 'p-bad', firstName: 'SansNom' }], extra: 'gardé' }, 'phrase v1', 1000));
  await sw.evaluate((e) => chrome.storage.local.set({ carnet: e }), v1);
  check('v1 : mauvaise phrase refusée, rien de réécrit', (await errOf(() => Carnet.unlock('autre'))) === 'bad-passphrase' && (await sw.evaluate(() => chrome.storage.local.get('carnet'))).carnet.v === 1);
  await ev(() => Carnet.unlock('phrase v1'));
  await p.waitForTimeout(1500);
  const mig = await sw.evaluate(() => chrome.storage.local.get('carnet'));
  check('v1 → v2 : re-scellé en Argon2id après le déverrouillage', mig.carnet.v === 2 && mig.carnet.kdf.name === 'Argon2id' && mig.carnet.data !== v1.data, JSON.stringify(mig.carnet.kdf));
  check('v1 → v2 : la page reste ouverte, fiches intactes', await ev(() => Carnet.isUnlocked() && Carnet.list()[0].lastName === 'Ancien'));
  const resealed = await ev(async (e) => openCarnet(e, 'phrase v1'), mig.carnet);
  check('v1 → v2 : contenu re-scellé tel quel (fiche illisible, numéro et champ inconnu gardés)', JSON.stringify(resealed) === JSON.stringify({ people: [{ id: 'p-1', lastName: 'Ancien', firstName: '', created: 1, modified: 1, phone: '0612345678' }, { id: 'p-bad', firstName: 'SansNom' }], extra: 'gardé' }), JSON.stringify(resealed));
  const again = await ev(async () => { Carnet.lock(); await Carnet.unlock('phrase v1'); return Carnet.list()[0].lastName; });
  await p.waitForTimeout(800);
  check('v2 : la même phrase l’ouvre, pas de nouvelle écriture', again === 'Ancien' && (await sw.evaluate(() => chrome.storage.local.get('carnet'))).carnet.data === mig.carnet.data);
  check('v2 : une écriture ordinaire reste en v2', await ev(async () => { await Carnet.save({ lastName: 'Nouveau' }); return (await chrome.storage.local.get('carnet')).carnet.v === 2; }));
  console.log('erreurs', JSON.stringify(errs));
  check('aucune erreur de page', errs.length === 0);
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
