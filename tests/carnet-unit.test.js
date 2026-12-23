// Unité des distances (carnetUnit) : « auto » selon la région du navigateur, réglée dans les Réglages du carnet ou les
// Options, les fiches suivent aussitôt ; valeur inconnue : « auto ».
const { check, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { locale: 'fr-FR', viewport: { width: 1280, height: 800 }, args: ['--lang=fr-FR'] });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  await ctx.route('https://tiles.example.org/**', (r) => r.abort());
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetUnit: 'furlong' })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey'));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  const r = await p.evaluate(() => ['fr-FR', 'en-US', 'en-GB', 'my', 'en', 'de', ''].map((l) => carnetUnitFor('auto', l)).join() + ' ' + [carnetUnitFor('nm', 'en-US'), carnetUnit('furlong'), carnetUnit(undefined)].join());
  check('auto : km pour fr-FR, miles pour en-US, en-GB, my ; choix gardé ; inconnu : auto', r === 'km,mi,mi,mi,mi,km,km nm,auto,auto', r);

  await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    await Carnet.save({ lastName: 'Loin', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] });
    await Carnet.save({ lastName: 'Près', places: [{ city: 'Ici', country: 'FR', lat: 45.19, lon: 5.0 }] });
    people = Carnet.list(); openBook(); setOrigin({ lat: 45.19, lon: 5.0, label: 'Repère' });
  });
  await p.waitForSelector('body:not(.locked)', T);
  const kms = () => p.$$eval('#people .km', (l) => l.map((e) => e.textContent.replace(/\s/g, ' ')).join('|'));
  const checked = () => p.evaluate(() => document.getElementById('carnetUnit')?.value);
  check('valeur enregistrée inconnue : auto (km en fr-FR)', (await kms()) === 'moins de 1 km|65 km' && (await checked()) === 'auto', `${await kms()} ${await checked()}`);
  await p.click('#setBtn'); await p.selectOption('#carnetUnit', 'mi'); await p.waitForTimeout(200);
  check('Réglages : miles, les fiches suivent aussitôt, « ✓ Enregistré »', (await kms()) === 'moins de 1 mi|40 mi' && (await p.textContent('#carnetUnitSaved')) === '✓ Enregistré', await kms());
  check('miles enregistrés', (await sw.evaluate(() => chrome.storage.local.get('carnetUnit'))).carnetUnit === 'mi');

  const o = await ctx.newPage(); o.on('pageerror', (e) => errs.push(e.message));
  await o.goto(`chrome-extension://${id}/popup.html`); await o.waitForSelector('#list li', T); await o.click('#settings'); await o.waitForSelector('#carnetUnit', T); await o.waitForTimeout(300);
  check('Options : le choix fait dans le carnet', (await o.inputValue('#carnetUnit')) === 'mi');
  await o.selectOption('#carnetUnit', 'nm'); await p.waitForTimeout(300);
  check('Options : milles marins, « ✓ Enregistré », pris par le carnet ouvert (sa liste suit)', (await kms()) === 'moins de 1 NM|35 NM' && (await checked()) === 'nm' && (await o.textContent('#carnetUnitSaved')) === '✓ Enregistré', `${await kms()} ${await checked()}`);
  // Serveur de cartes changé dans le carnet : les Options suivent ; dans les Options : le carnet suit.
  await p.click('#carnetAdvanced summary'); await p.fill('#carnetTiles', 'https://tiles.example.org/{z}/{x}/{y}.png'); await p.press('#carnetTiles', 'Enter'); await p.waitForTimeout(300);
  check('Réglages du carnet : serveur enregistré, « ✓ Enregistré », les Options le montrent', (await p.textContent('#carnetTilesSaved')) === '✓ Enregistré' && (await o.inputValue('#carnetTiles')) === 'https://tiles.example.org/{z}/{x}/{y}.png');
  await o.evaluate(() => { document.getElementById('carnetAdvanced').open = true; }); await o.fill('#carnetTiles', ''); await o.press('#carnetTiles', 'Enter'); await o.waitForTimeout(300);
  check('Options : serveur vidé, le carnet suit', (await p.inputValue('#carnetTiles')) === '' && !('carnetTiles' in await sw.evaluate(() => chrome.storage.local.get('carnetTiles'))));
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})();
