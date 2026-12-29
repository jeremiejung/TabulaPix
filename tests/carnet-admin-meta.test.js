// Secrets de l'admin dans le carnet personnel (évalué dans carnet.html) : meta.admin (clé privée, clé de lecture,
// carnet de la rédaction) vit dans les données chiffrées du carnet, suit le changement de phrase et un import
// « Remplacer », et n'entre dans aucun export, sauvegarde ou partage. Jamais en clair. Données fictives.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase du carnet assez longue', PASS2 = 'nouvelle phrase du carnet assez longue';
const BOOK_NAMES = ['Quillevere', 'Vasseur'];

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetLockMinutes: 240 })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const errOf = (fn, arg) => p.evaluate(async ([src, a]) => { try { await (0, eval)(src)(a); return 'ok'; } catch (x) { return x.message; } }, [fn.toString(), arg]);
  const local = () => sw.evaluate(() => chrome.storage.local.get(null));

  // Secrets fictifs de l'admin : une vraie clé Ed25519 (pkcs8 en base64), une clé de lecture, un carnet de rédaction.
  const ADMIN = await ev(async () => {
    const { priv } = await redactionGenerateKey();
    return {
      priv: bytesToBase64(priv),
      readKey: toB64url(redactionNewReadKey()),
      book: { people: [
        { id: 'R1', rev: 1, firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org', phone: '+33639980010' },
        { id: 'R2', rev: 2, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' },
      ] },
      bookPublished: { version: 3, at: 1767000000000 },
    };
  });
  const secrets = [ADMIN.priv, ADMIN.readKey, ...BOOK_NAMES, 'ana.q@example.org', '639980011'];
  const leaks = (text) => secrets.filter((s) => text.includes(s));

  await ev(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe@example.org' });
  }, PASS);

  // Aller-retour.
  check('carnet sans admin : adminGet rend null', (await ev(() => Carnet.adminGet())) === null);
  await ev((a) => Carnet.adminSet(a), ADMIN);
  const got = await ev(() => Carnet.adminGet());
  check('adminSet/adminGet aller-retour', JSON.stringify(got) === JSON.stringify(ADMIN), JSON.stringify(got));
  check('adminGet rend une copie (la modifier ne change rien)', await ev(async () => { const a = await Carnet.adminGet(); a.book.people.length = 0; return (await Carnet.adminGet()).book.people.length === 2; }));
  check('adminSet : forme refusée (sans clé privée)', (await errOf(() => Carnet.adminSet({ readKey: 'x', book: { people: [] } }))) === 'bad-admin');
  check('adminSet : clé de lecture abîmée refusée', (await errOf(() => Carnet.adminSet({ priv: 'x'.repeat(64), readKey: 'court', book: { people: [] } }))) === 'bad-admin');
  check('adminSet : sans clé de lecture (adjoint qui ne l’a pas apprise) accepté, puis la vraie remise', await ev(async (a) => {
    const { readKey: _r, ...noRead } = a;
    await Carnet.adminSet(noRead);
    const mid = await Carnet.adminGet();
    await Carnet.adminSet(a);
    return mid.readKey === undefined && (await Carnet.adminGet()).readKey === a.readKey;
  }, ADMIN));
  check('les fiches personnelles ne changent pas', JSON.stringify((await ev(() => Carnet.list())).map((x) => x.lastName)) === '["Laurentin"]');
  check('l’enveloppe enregistrée porte la marque (export à re-sceller)', (await local()).carnet.redaction === true);

  // Verrouillé : locked ; après déverrouillage, toujours là.
  await ev(() => Carnet.lock());
  check('verrouillé : adminGet donne « locked »', (await errOf(() => Carnet.adminGet())) === 'locked');
  check('verrouillé : adminSet donne « locked »', (await errOf((a) => Carnet.adminSet(a), ADMIN)) === 'locked');
  await ev((pass) => Carnet.unlock(pass), PASS);
  check('après déverrouillage : adminGet rend la même chose', JSON.stringify(await ev(() => Carnet.adminGet())) === JSON.stringify(ADMIN));

  // Changement de phrase : tout est rechiffré, rien n'est perdu.
  await ev(([a, b]) => Carnet.changePassphrase(a, b), [PASS, PASS2]);
  check('changement de phrase : adminGet rend la même chose (carnet ouvert)', JSON.stringify(await ev(() => Carnet.adminGet())) === JSON.stringify(ADMIN));
  await ev(() => Carnet.lock());
  check('changement de phrase : l’ancienne phrase n’ouvre plus', (await errOf((pass) => Carnet.unlock(pass), PASS)) !== 'ok');
  await ev((pass) => Carnet.unlock(pass), PASS2);
  check('changement de phrase : avec la nouvelle phrase, adminGet rend la même chose', JSON.stringify(await ev(() => Carnet.adminGet())) === JSON.stringify(ADMIN));

  // Exports sans admin : exportKeep, exportSealed, buildConfigExport, codes de partage (en clair et chiffré).
  const ex = await ev(async (pass) => {
    const keep = await Carnet.exportKeep(), sealed = await Carnet.exportSealed('phrase du fichier exporté');
    const cfg = await buildConfigExport(['settings', 'carnet']);
    const ids = Carnet.list().map((x) => x.id);
    const plain = await buildCarnetCode(ids, null), coded = await buildCarnetCode(ids, 'phrase du code de partage');
    const payloadOf = async (code) => JSON.parse(new TextDecoder().decode(await gunzipBytes(fromB64url(code.split(':')[2]))));
    const dPlain = { obj: await payloadOf(plain.code) }, dCoded = { obj: await payloadOf(coded.code) };
    return {
      keep: JSON.stringify(await openCarnet(keep, pass)),
      sealed: JSON.stringify(await openCarnet(sealed, 'phrase du fichier exporté')),
      cfg: JSON.stringify(await openCarnet(cfg.carnet.envelope, pass)),
      cfgFlag: 'redaction' in cfg.carnet.envelope,
      plain: JSON.stringify(dPlain.obj),
      coded: JSON.stringify(await openCarnet(dCoded.obj, 'phrase du code de partage')),
    };
  }, PASS2);
  check('exports sans admin : exportKeep déchiffré', leaks(ex.keep).length === 0 && !ex.keep.includes('"admin"') && ex.keep.includes('Laurentin'), ex.keep);
  check('exports sans admin : exportSealed déchiffré', leaks(ex.sealed).length === 0 && !ex.sealed.includes('"admin"') && ex.sealed.includes('Laurentin'), ex.sealed);
  check('exports sans admin : enveloppe de buildConfigExport déchiffrée', leaks(ex.cfg).length === 0 && !ex.cfg.includes('"meta"') && ex.cfg.includes('Laurentin') && !ex.cfgFlag, ex.cfg);
  check('exports sans admin : code de partage en clair', leaks(ex.plain).length === 0 && ex.plain.includes('Laurentin'), ex.plain);
  check('exports sans admin : code de partage chiffré', leaks(ex.coded).length === 0 && !ex.coded.includes('"admin"') && ex.coded.includes('Laurentin'), ex.coded);

  // Remplacer garde meta.admin (et meta.redaction, voir carnet-redaction-store).
  const file = await ev(() => Carnet.exportSealed('phrase du fichier remplaçant'));
  await ev((f) => Carnet.applyImport(f, 'phrase du fichier remplaçant', 'replace'), file);
  check('remplacer garde : adminGet rend la même chose', JSON.stringify(await ev(() => Carnet.adminGet())) === JSON.stringify(ADMIN));
  await ev(() => Carnet.lock()); await ev((pass) => Carnet.unlock(pass), PASS2);
  check('remplacer garde : toujours là après verrou', JSON.stringify(await ev(() => Carnet.adminGet())) === JSON.stringify(ADMIN));

  // Jamais en clair : ni dans chrome.storage.local, ni dans chrome.storage.session.
  const all = JSON.stringify(await local()), sess = JSON.stringify(await sw.evaluate(() => chrome.storage.session.get(null)));
  check('jamais en clair : chrome.storage.local sans clé privée, clé de lecture ni fiche du carnet de la rédaction', leaks(all).length === 0, leaks(all).join());
  check('jamais en clair : chrome.storage.session non plus', leaks(sess).length === 0, leaks(sess).join());

  // adminSet(null) : les secrets sont retirés, la marque aussi (rien d'autre de la rédaction).
  await ev(() => Carnet.adminSet(null));
  check('adminSet(null) : adminGet rend null', (await ev(() => Carnet.adminGet())) === null);
  check('adminSet(null) : l’enveloppe ne porte plus la marque', (await local()).carnet.redaction === undefined);

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack || e); process.exit(1); });
