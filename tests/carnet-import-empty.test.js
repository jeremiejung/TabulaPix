// Import d'un fichier du carnet (« Importer… » de la page du carnet) quand le carnet personnel est vide : « Ajouter »
// seul, sans « Remplacer » ni sa phrase d'aide ; avec une fiche personnelle, le choix revient. Données fictives.
const { PNG, launch, check } = require('./helpers');
const fs = require('fs'), path = require('path');
const [EXT, OUT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue', FP = 'phrase du fichier longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForFunction(() => typeof Carnet !== 'undefined');
  const ev = (fn, arg) => p.evaluate(fn, arg);
  await ev((pass) => Carnet.create(pass), PASS);
  const P = (o) => ({ id: 'x', firstName: '', lastName: 'Z', email: '', phone: '', city: '', country: '', lat: null, lon: null, notes: '', created: 1, modified: 1, ...o });
  const env = await ev(async ([people, fp]) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people }, fp, 1000)) }),
    [[P({ id: 'a1', firstName: 'Lou', lastName: 'Exemple' }), P({ id: 'a2', firstName: 'Sam', lastName: 'Fictif' })], FP]);
  const file = path.join(OUT, 'carnet-import-empty.json');
  fs.writeFileSync(file, JSON.stringify(env));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // verrouillé : ouvert par la page
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });

  const preview = async () => {
    await p.setInputFiles('#importFile', file);
    await p.waitForSelector('#importDialog[open]', T);
    await p.fill('#imPass', FP); await p.click('#imGo');
    await p.waitForSelector('#imPreview:not([hidden])', T);
    return p.evaluate(() => ({ add: !document.getElementById('imAdd').hidden, replace: !document.getElementById('imReplace').hidden,
      help: !document.getElementById('imAddHelp').hidden && document.getElementById('imAddHelp').textContent, focus: document.activeElement.id,
      text: document.getElementById('imPreview').innerText }));
  };

  // Carnet vide : « Ajouter » seul.
  let v = await preview();
  check('carnet vide : « Ajouter » seul, ni « Remplacer » ni phrase d’aide, « Ajouter » sous le focus', v.add && !v.replace && !v.help && v.focus === 'imAdd' && !/Remplacer/.test(v.text), JSON.stringify(v));
  await p.evaluate(() => askReplace());
  check('carnet vide : « Remplacer » ne s’ouvre pas même appelé', await p.isHidden('#imConfirm'));
  await p.click('#imAdd');
  await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
  const names = await ev(() => Carnet.list().map((x) => x.lastName).sort().join());
  check('carnet vide : « Ajouter » importe les fiches', names === 'Exemple,Fictif', names);

  // Une fiche personnelle : « Ajouter » et « Remplacer » reviennent, avec la phrase d'aide.
  await ev(() => Carnet.save({ firstName: 'Noa', lastName: 'Imaginaire' }));
  v = await preview();
  check('carnet avec des fiches : « Ajouter » et « Remplacer », phrase d’aide', v.add && v.replace && /Remplacer/.test(v.help || ''), JSON.stringify(v));
  await p.click('#imCancel');
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
