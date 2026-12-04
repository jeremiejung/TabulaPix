// Import en mode Ajouter : les sélections du fichier, sur option (non cochée d'emblée).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const ids = await p.evaluate(() => AGENCIES.slice(0, 3).map((a) => a.id));
  // Fichier : une agence ajoutée (même id qu'une des vôtres), trois sélections
  const r = await p.evaluate(async ([a, b, c]) => {
    const f = await buildConfigExport();
    f.agencies.push({ id: 'custom-abcd', name: 'Photos Test', url: 'https://photos-test.example/s?q={q}' });
    f.selections = [
      { id: 's-1', name: 'Matin', agencies: [a, 'custom-abcd'] },
      { id: 's-2', name: 'Sport', agencies: [b] },
    ];
    const parsed = parseConfigImport(f);
    const cur = { ...(await chrome.storage.local.get(null)),
      customAgencies: [{ id: 'custom-abcd', name: 'Autre', url: 'https://autre.example/s?q={q}' }],
      selections: [{ id: 's-1', name: 'sport', agencies: [c] }] };
    const without = mergeConfigImport(cur, parsed, { mode: 'add', parts: IMPORT_ADD_DEFAULT });
    const withSel = mergeConfigImport(cur, parsed, { mode: 'add', parts: ['agencies', 'folders', 'selections'] });
    // Sans la partie « Agences », une sélection faite seulement de l'agence du fichier n'a rien chez vous
    const f2 = { ...f, selections: [{ id: 's-4', name: 'Test seul', agencies: ['custom-abcd'] }] };
    const alone = mergeConfigImport(cur, parseConfigImport(f2), { mode: 'add', parts: ['selections'] }).report;
    const p2 = parseConfigImport(f2);
    const fxAlone = importEffects(cur, p2, { mode: 'add', parts: ['selections'] }).selections;
    const fxWith = importEffects(cur, p2, { mode: 'add', parts: ['agencies', 'selections'] }).selections;
    const st = withSel.storage, rep = withSel.report;
    const added = st.customAgencies.find((x) => x.name === 'Photos Test');
    const matin = st.selections.find((s) => s.name === 'Matin');
    return {
      untouched: JSON.stringify(without.storage.selections) === JSON.stringify(cur.selections),
      names: st.selections.map((s) => s.name), rep: { n: rep.selectionNames, present: rep.selectionsPresent, skipped: rep.selectionsSkipped },
      matinOk: Boolean(matin && added && matin.id !== 's-1' && matin.agencies.includes(a) && matin.agencies.includes(added.id) && !matin.agencies.includes('custom-abcd')),
      mineKept: st.selections[0].name === 'sport' && st.selections[0].agencies[0] === c,
      fx: importEffects(cur, parsed, { mode: 'add' }).selections,
      msg: addedLines(rep).join(' '), alone: { n: alone.selectionNames.length, skipped: alone.selectionsSkipped }, fxAlone, fxWith,
    };
  }, ids);
  check('Ajouter sans l’option : vos sélections inchangées', r.untouched, JSON.stringify(r));
  check('Ajouter avec l’option : seule la sélection manquante est ajoutée', JSON.stringify(r.names) === '["sport","Matin"]' && r.rep.present === 1, JSON.stringify(r));
  check('sélection ajoutée : nouvel id, agence ajoutée renumérotée suivie, pas la vôtre', r.matinOk, JSON.stringify(r));
  check('votre sélection du même nom gardée telle quelle', r.mineKept, JSON.stringify(r));
  check('aperçu : 1 à ajouter, 1 déjà là', r.fx.added.length === 1 && r.fx.present === 1 && r.fx.skipped.length === 0, JSON.stringify(r.fx));
  check('sélection sans aucune de vos agences : non ajoutée, comptée', r.alone.n === 0 && r.alone.skipped === 1, JSON.stringify(r.alone));
  check('aperçu sans « Agences » : sélection ignorée, nommée', r.fxAlone.added.length === 0 && r.fxAlone.skipped.join() === 'Test seul', JSON.stringify(r.fxAlone));
  check('aperçu avec « Agences » : l’agence qui arrive la rend utile', r.fxWith.added.join() === 'Test seul' && r.fxWith.skipped.length === 0, JSON.stringify(r.fxWith));
  check('bilan : sélections ajoutées citées', /Sélections ajoutées : 1 \(Matin\)/.test(r.msg), r.msg);
  // Boîte d'import : la case « Sélections » existe en Ajouter, non cochée
  await p.click('#settings'); await p.waitForTimeout(300);
  const file = await p.evaluate(async () => { const f = await buildConfigExport(); f.selections = [{ id: 's-9', name: 'Neuve', agencies: [AGENCIES[0].id] }]; return f; });
  await p.evaluate((f) => showImportConfirm(parseConfigImport(f)), file);
  await p.waitForSelector('#importConfirm:not([hidden])');
  const box = '#importParts input[value="selections"]';
  const ui = async () => p.evaluate((b) => { const x = document.querySelector(b); return { checked: x.checked, disabled: x.disabled, label: x.closest('.import-part').querySelector('strong').textContent, parts: importChoice.parts }; }, box);
  const u1 = await ui();
  check('Ajouter : « Sélections » proposée, non cochée', u1.label === 'Sélections' && !u1.checked && !u1.disabled && !u1.parts.includes('selections'), JSON.stringify(u1));
  await p.click(box);
  const u2 = await ui();
  check('Ajouter : cochée, elle est prise', u2.checked && u2.parts.includes('selections'), JSON.stringify(u2));
  await p.click('input[name="importMode"][value="replace"]');
  const u3 = await ui();
  check('Remplacer : même libellé, cochée par défaut', u3.label === 'Sélections' && u3.checked, JSON.stringify(u3));
  await p.click(box); await p.click('input[name="importMode"][value="add"]');
  const u4 = await ui();
  check('chaque mode garde son choix', u4.checked && u4.parts.includes('selections'), JSON.stringify(u4));
  await p.click('#importOk'); await p.waitForTimeout(500);
  const after = await p.evaluate(async () => ({ sels: (await chrome.storage.local.get('selections')).selections || [], msg: backupMsg.textContent }));
  check('bilan de l’import : disparaît après un moment (comme les autres messages)', await p.evaluate(() => Boolean(backupMsg._msgTimer)));
  check('import fait : la sélection est là et le bilan le dit', after.sels.some((s) => s.name === 'Neuve') && after.msg.includes('Neuve'), JSON.stringify(after));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
