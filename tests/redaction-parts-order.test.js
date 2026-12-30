// Les parties d'une configuration, dans un seul ordre partout : Agences, Dossiers, Sélections, Fiches (carnet), Réglages
// en dernier (export, import, dialogue de la rédaction). Et les lignes du dialogue ne répètent pas leur libellé :
// « Fiches de la rédaction — 2 fiches, dans votre carnet de photographes », « Agences — 3 ajoutées ou modifiées ».
const { launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`);
  await p.waitForSelector('#list li');

  const order = ['agencies', 'folders', 'selections', 'carnet', 'settings'];
  const r = await p.evaluate(() => {
    const config = { contains: ['settings', 'agencies', 'folders', 'selections'], settings: { language: 'fr', options: {} }, agencies: [], folders: [], selections: [] };
    const own = [{ id: 'custom-aaaa', builtin: false, name: 'A', url: 'https://a.example.org/?q={q}' }, { id: 'custom-bbbb', builtin: false, name: 'B', url: 'https://b.example.org/?q={q}' },
      { id: 'custom-cccc', builtin: false, name: 'C', url: 'https://c.example.org/?q={q}' }];
    return {
      dialog: redactionPartsOf({ config, carnet: { v: 3 } }, {}),
      exportParts: EXPORT_PARTS,
      carnetN: redactionCountText('carnet', null, null, { entries: 2 }),
      carnetOne: redactionCountText('carnet', null, null, { entries: 1 }),
      carnetUnknown: redactionCountText('carnet', null, null),
      agencies: redactionCountText('agencies', null, own),
      agenciesTeam: redactionCountText('agencies', null, own, { team: true }),
      builtinTeam: redactionCountText('agencies', null, [{ id: 'afp', builtin: true }], { team: true }),
      builtinAdmin: redactionCountText('agencies', null, [{ id: 'afp', builtin: true }]),
    };
  });
  check('dialogue de la rédaction : Agences, Dossiers, Sélections, Fiches, puis Réglages', JSON.stringify(r.dialog) === JSON.stringify(order), JSON.stringify(r.dialog));
  check('parties d’un fichier : Réglages en dernier', JSON.stringify(r.exportParts) === JSON.stringify(['agencies', 'folders', 'selections', 'settings']), JSON.stringify(r.exportParts));
  check('Fiches : « 2 fiches, dans votre carnet de photographes », « 1 fiche, … », sans compte : « dans votre carnet de photographes »',
    r.carnetN === '2 fiches, dans votre carnet de photographes' && r.carnetOne === '1 fiche, dans votre carnet de photographes' && r.carnetUnknown === 'dans votre carnet de photographes', JSON.stringify(r));
  check('Agences : « 3 ajoutées ou modifiées » (le libellé n’est pas répété), des deux côtés', r.agencies === '3 ajoutées ou modifiées' && r.agenciesTeam === '3 ajoutées ou modifiées', JSON.stringify(r));
  check('Agences fournies seules : « ordre et cases de la rédaction » chez l’équipe, « aucune ajoutée ni modifiée » chez l’admin',
    r.builtinTeam === 'ordre et cases de la rédaction' && r.builtinAdmin === 'aucune ajoutée ni modifiée', JSON.stringify(r));

  // Export : les cases dans le même ordre (le carnet, s'il existe, avant les Réglages).
  await p.click('#settings');
  await p.waitForSelector('#settingsView:not([hidden])');
  await p.click('#exportBtn');
  await p.waitForSelector('#exportBox:not([hidden])');
  const boxes = await p.$$eval('#exportBox .export-parts input', (bs) => bs.map((b) => b.value));
  check('export : Agences, Dossiers, Sélections, Carnet, Réglages', JSON.stringify(boxes) === JSON.stringify(order), JSON.stringify(boxes));
  check('export : cases d’au moins 24 px', await p.evaluate(() => [...document.querySelectorAll('#exportBox .import-part')].filter((r) => r.checkVisibility()).every((r) => r.getBoundingClientRect().height >= 24)));

  // Même nombre de lignes de traduction en français et en anglais.
  const keys = await p.evaluate(() => [Object.keys(I18N.fr).length, Object.keys(I18N.en).length, Object.keys(I18N.fr).filter((k) => !(k in I18N.en))]);
  check('traductions : autant de textes en français qu’en anglais', keys[0] === keys[1] && !keys[2].length, JSON.stringify(keys));

  check('aucune erreur de page', !errs.length, errs.join(' | '));
  await ctx.close();
})();
