// Export : on choisit ce qu'on met dans le fichier (Options, Agences, Dossiers, Sélections),
// et l'import ne prend jamais une partie absente du fichier.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, acceptDownloads: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');

  // Une configuration : une agence ajoutée rangée dans « Actualité », une case changée,
  // une agence masquée, une sélection qui contient l'agence ajoutée, une option.
  const ids = await p.evaluate(async () => {
    const [a, b, c] = AGENCIES.slice(0, 3).map((x) => x.id);
    await chrome.storage.local.set({
      customAgencies: [{ id: 'custom-maison', name: 'Maison', url: 'https://maison.example/s?q={q}' }],
      checkedAgencies: [a, 'custom-maison'], hiddenAgencies: [b],
      selections: [{ id: 's-1', name: 'Matin', agencies: [a, 'custom-maison'] }],
      options: { pixpalaceSubdomain: 'redaction' }
    });
    await applyNewAgencyDefaults();
    const st = await chrome.storage.local.get('agencyFolderOf');
    await chrome.storage.local.set({ agencyFolderOf: { ...st.agencyFolderOf, 'custom-maison': 'tp-actu' } });
    return { a, b, c };
  });

  const r = await p.evaluate(async ({ a, b }) => {
    const full = await buildConfigExport();
    const onlyFolders = await buildConfigExport(['folders']);
    const onlySettings = await buildConfigExport(['settings']);
    const agSel = await buildConfigExport(['agencies', 'selections']);
    const sel = await buildConfigExport(['selections']);
    const pf = parseConfigImport(onlyFolders), ps = parseConfigImport(onlySettings), psel = parseConfigImport(sel);
    return {
      full: { min: full.minReaderVersion, contains: full.contains, hasSettings: Boolean(full.settings), custom: full.agencies.some((e) => e.id === 'custom-maison') },
      folders: { min: onlyFolders.minReaderVersion, contains: onlyFolders.contains, settings: 'settings' in onlyFolders, sels: 'selections' in onlyFolders,
        custom: onlyFolders.agencies.some((e) => !e.builtin), bare: onlyFolders.agencies.every((e) => !('checked' in e) && !('url' in e) && !('name' in e)),
        filed: onlyFolders.agencies.some((e) => e.folder), folderCount: onlyFolders.folders.length },
      settings: { agencies: onlySettings.agencies.length, folders: onlySettings.folders.length, error: ps.error || null, contains: ps.contains },
      agSel: { folders: agSel.folders.length, folderField: agSel.agencies.some((e) => e.folder), sels: agSel.selections.length },
      sel: { kept: psel.storage && psel.storage.selections[0].agencies, error: psel.error || null },
      parsedFoldersContains: pf.contains,
    };
  }, ids);
  check('export complet : lisible par toutes les versions, tout dedans', r.full.min === 1 && r.full.contains.join() === 'settings,agencies,folders,selections' && r.full.hasSettings && r.full.custom, JSON.stringify(r.full));
  check('export « Dossiers » seul : version 2, ni options ni sélections, agences fournies nues', r.folders.min === 2 && r.folders.contains.join() === 'folders' && !r.folders.settings && !r.folders.sels && !r.folders.custom && r.folders.bare && r.folders.filed && r.folders.folderCount > 0, JSON.stringify(r.folders));
  check('export « Options » seul : sans agence, et pourtant importable', r.settings.agencies === 0 && r.settings.folders === 0 && !r.settings.error && r.settings.contains.join() === 'settings', JSON.stringify(r.settings));
  check('export sans « Dossiers » : ni dossiers ni rangement', r.agSel.folders === 0 && !r.agSel.folderField && r.agSel.sels === 1, JSON.stringify(r.agSel));
  check('« Sélections » sans « Agences » : l’agence ajoutée ne suit pas', !r.sel.error && r.sel.kept.join() === ids.a, JSON.stringify(r.sel));

  // Import d'un fichier partiel : les parties absentes ne sont jamais prises.
  const m = await p.evaluate(async ({ a, b, c }) => {
    const cur = await chrome.storage.local.get(null);
    const onlySettings = parseConfigImport(await buildConfigExport(['settings']));
    const other = { ...cur, options: {}, selections: [], checkedAgencies: [c], hiddenAgencies: [] };
    const all = mergeConfigImport(other, onlySettings, { mode: 'replace', parts: IMPORT_PARTS }).storage;
    // « Agences » prend maintenant les cases cochées et les agences masquées
    const file = parseConfigImport(await buildConfigExport());
    const ag = mergeConfigImport(other, file, { mode: 'replace', parts: ['agencies'] }).storage;
    const selOnly = mergeConfigImport(other, file, { mode: 'replace', parts: ['selections'] }).storage;
    const fx = importEffects(other, file, { mode: 'replace' });
    return {
      settingsOnly: { opt: all.options.pixpalaceSubdomain, sels: all.selections.length, checked: all.checkedAgencies.join(), customs: all.customAgencies.length },
      agencies: { checked: ag.checkedAgencies.includes(a) && !ag.checkedAgencies.includes(c), hidden: ag.hiddenAgencies.includes(b), sels: ag.selections.length },
      selOnly: { checked: selOnly.checkedAgencies.join() === c, sels: selOnly.selections.map((s) => s.name).join() },
      fx: { boxes: fx.agencies.boxes, sets: fx.selections.sets },
    };
  }, ids);
  check('fichier « Options » seul, tout coché en Remplacer : seules les options changent', m.settingsOnly.opt === 'redaction' && m.settingsOnly.sels === 0 && m.settingsOnly.checked === ids.c && m.settingsOnly.customs === 1, JSON.stringify(m.settingsOnly));
  check('Remplacer « Agences » : cases cochées et agences masquées du fichier', m.agencies.checked && m.agencies.hidden && m.agencies.sels === 0, JSON.stringify(m.agencies));
  check('Remplacer « Sélections » : les sélections seulement, cases inchangées', m.selOnly.checked && m.selOnly.sels === 'Matin', JSON.stringify(m.selOnly));
  check('aperçu : cases sous « Agences », sélections sous « Sélections »', m.fx.boxes > 0 && m.fx.sets === 1, JSON.stringify(m.fx));

  // Fichier d'un lecteur plus ancien (sans contains) : tout reste importable, comme avant.
  const old = await p.evaluate(async () => { const f = await buildConfigExport(); delete f.contains; f.formatVersion = 7; const r = parseConfigImport(f); return { contains: r.contains, error: r.error || null }; });
  check('ancien fichier sans contains : toutes les parties', old.contains === null && !old.error, JSON.stringify(old));
  // Un lecteur version 1 refuse un fichier partiel (au lieu de le mal importer).
  check('fichier partiel : minReaderVersion 2', await p.evaluate(async () => (await buildConfigExport(['agencies'])).minReaderVersion === 2 && CONFIG_READER_VERSION >= 2));

  // Écran : « Exporter » ouvre le choix ; avertissement ; dernier choix gardé.
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  await p.click('#exportBtn');
  const ui = () => p.evaluate(() => ({ open: !exportBox.hidden, expanded: document.getElementById('exportBtn').getAttribute('aria-expanded'), on: exportBoxes().filter((b) => b.checked).map((b) => b.value).join(), ok: !document.getElementById('exportOk').disabled, labels: [...exportBox.querySelectorAll('.import-part:not([hidden]) strong')].map((s) => s.textContent).join() })); // sans carnet : pas de ligne « Carnet »
  const u1 = await ui();
  check('Exporter ouvre le choix, tout coché, quatre noms seuls', u1.open && u1.expanded === 'true' && u1.on === 'settings,agencies,folders,selections' && u1.ok && u1.labels === 'Options,Agences,Dossiers,Sélections', JSON.stringify(u1));
  for (const v of ['settings', 'agencies', 'folders', 'selections']) await p.click(`#exportBox input[value="${v}"]`);
  const u3 = await ui();
  check('rien de coché : Exporter grisé', !u3.ok, JSON.stringify(u3));
  await p.click('#exportBox input[value="folders"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportOk')]);
  const saved = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  const u4 = await ui();
  check('fichier téléchargé : Dossiers seulement ; boîte refermée ; message', saved.contains.join() === 'folders' && !u4.open && await p.evaluate(() => /exportée/.test(backupMsg.textContent)), JSON.stringify({ c: saved.contains, u4 }));
  await p.click('#exportBtn');
  const u5 = await ui();
  check('dernier choix gardé à la réouverture', u5.on === 'folders', JSON.stringify(u5));
  await p.screenshot({ path: `${OUT}/export-parts.png` });
  await p.keyboard.press('Escape');
  check('Échap referme le choix', !(await ui()).open);

  // Import de ce fichier : les parties absentes sont grisées, « absent du fichier ».
  await p.evaluate((f) => showImportConfirm(parseConfigImport(f)), saved);
  await p.waitForSelector('#importConfirm:not([hidden])');
  await p.click('input[name="importMode"][value="replace"]');
  const imp = await p.evaluate(() => [...document.querySelectorAll('#importParts .import-part')].map((r) => ({ v: r.querySelector('input').value, dis: r.querySelector('input').disabled, on: r.querySelector('input').checked, note: r.classList.contains('is-off') ? r.querySelector('.only-replace').textContent : '' })));
  const off = imp.filter((x) => x.dis).map((x) => x.v).join();
  check('import d’un fichier « Dossiers » : les trois autres grisées, « absent du fichier »', off === 'settings,agencies,selections' && imp.filter((x) => x.dis).every((x) => !x.on && x.note === 'absent du fichier') && imp.find((x) => x.v === 'folders').on, JSON.stringify(imp));
  // Fichier complet en Remplacer : le détail des options juste sous « Options », pas sous « Sélections ».
  await p.evaluate(async () => showImportConfirm(parseConfigImport(await buildConfigExport())));
  await p.click('input[name="importMode"][value="replace"]');
  const order = await p.evaluate(() => [...document.querySelectorAll('#importParts > *')].map((el) => el.id === 'importSettings' ? 'détail' : el.querySelector('input').value).join());
  check('détail des options juste sous « Options »', order === 'settings,détail,agencies,folders,selections', order);
  await p.evaluate((f) => showImportConfirm(parseConfigImport(f)), saved);
  await p.click('input[name="importMode"][value="replace"]');
  check('fichier sans options : pas de détail des réglages', await p.evaluate(() => document.getElementById('importSettings').hidden));
  // « Exporter d'abord » garde tout
  const firstAll = await p.evaluate(async () => (await buildConfigExport()).contains.length === 4);
  check('« Exporter d’abord » : export complet', firstAll);
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
