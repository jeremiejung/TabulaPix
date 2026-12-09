// Réglage « Mots-clés sans accents » dans les détails techniques d'une agence : agence
// ajoutée (cochée à la main), Warner (cochée d'origine, décochable), autre agence fournie,
// export / import et code de partage.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 800 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const urlFor = (aid, q) => p.evaluate(async ([aid, q]) => { const o = await loadOptions(); const a = (await loadAgencies(o)).all.find((x) => x.id === aid); return a && buildUrl(a, q, o); }, [aid, q]);
  const st = () => sw.evaluate(() => chrome.storage.local.get(['customAgencies', 'agencyOverrides']));
  const save = async () => { await p.click('#agencySubmit'); await p.waitForTimeout(500); };

  // 1. Agence ajoutée à la main, case cochée.
  await p.evaluate(() => showEditor()); await p.waitForTimeout(300);
  await p.click('#manualLink');
  await p.fill('#newName', 'Test 403');
  await p.fill('#newUrl', 'https://photos.example.org/search?q={q}');
  check('ajout : case décochée par défaut', !(await p.isChecked('#newAscii')));
  await p.click('#advanced > summary'); await p.check('#newAscii');
  await save();
  const custom = (await st()).customAgencies.find((a) => a.name === 'Test 403');
  check('ajout : réglage enregistré', custom && custom.ascii === true, JSON.stringify(custom));
  check('ajout : mots-clés sans accents', (await urlFor(custom.id, 'mélanaia')).endsWith('q=melanaia'));

  // 2. Warner : cochée d'origine ; décochée → écart enregistré ; recochée → plus d'écart.
  await p.evaluate(async () => showEditor((await loadAgencies()).all.find((a) => a.id === "wbd"))); await p.waitForTimeout(300);
  check('Warner : cochée d’origine', await p.isChecked('#newAscii'));
  await p.click('#advanced > summary'); await p.uncheck('#newAscii'); await save();
  check('Warner décochée : écart « false » enregistré', (await st()).agencyOverrides.wbd?.ascii === false, JSON.stringify((await st()).agencyOverrides));
  check('Warner décochée : accents gardés', (await urlFor('wbd', 'mélanaia')).includes('m%C3%A9lanaia'));
  await p.evaluate(async () => showEditor((await loadAgencies()).all.find((a) => a.id === "wbd"))); await p.waitForTimeout(300);
  check('Warner rouverte : décochée', !(await p.isChecked('#newAscii')));
  await p.click('#advanced > summary'); await p.check('#newAscii'); await save();
  check('Warner recochée : plus de modification', !(await st()).agencyOverrides.wbd, JSON.stringify((await st()).agencyOverrides));

  // 3. Autre agence fournie (adresse simple) : cochée → écart « true ».
  const other = await p.evaluate(async () => (await loadAgencies()).all.find((a) => !a.custom && !a.ascii && !a.fill && !a.payload && /\{q\}/.test(a.url)).id);
  await p.evaluate(async (oid) => showEditor((await loadAgencies()).all.find((a) => a.id === oid)), other); await p.waitForTimeout(300);
  await p.click('#advanced > summary'); await p.check('#newAscii'); await save();
  check(`agence fournie (${other}) cochée : écart « true »`, (await st()).agencyOverrides[other]?.ascii === true, JSON.stringify((await st()).agencyOverrides[other]));
  check('…et ses mots-clés partent sans accents', !/%C3/.test(await urlFor(other, 'café')));

  // 4. Export puis import (Remplacer) : les réglages reviennent tels quels.
  await p.evaluate(async () => {
    const all = (await loadAgencies()).all; await showEditor(all.find((a) => a.id === "wbd"));
  }); await p.click('#advanced > summary'); await p.uncheck('#newAscii'); await save();
  const before = await st();
  const r = await p.evaluate(async () => {
    const file = JSON.parse(JSON.stringify(await buildConfigExport()));
    const parsed = parseConfigImport(file);
    return { file: file.agencies.filter((a) => a.ascii !== undefined).map((a) => [a.id, a.ascii]), custom: parsed.storage.customAgencies.map((a) => a.ascii), ov: parsed.storage.agencyOverrides };
  });
  check('export : réglages présents', r.file.length === 3, JSON.stringify(r.file));
  check('import : agence ajoutée sans accents', r.custom.includes(true), JSON.stringify(r.custom));
  check('import : Warner décochée, autre agence cochée', r.ov.wbd?.ascii === false && r.ov[other]?.ascii === true, JSON.stringify(r.ov));
  check('import : Warner sans écart quand le fichier dit comme l’original', await p.evaluate(async () => {
    const f = await buildConfigExport(); const w = f.agencies.find((a) => a.id === 'wbd');
    for (const k of Object.keys(w)) if (!['id', 'builtin', 'name', 'checked', 'hidden', 'folder'].includes(k)) delete w[k];
    w.ascii = true;
    return !parseConfigImport(f).storage.agencyOverrides.wbd;
  }));
  // 5. Code de partage de l'agence ajoutée.
  const shared = await p.evaluate(async (cid) => { const c = await buildShareCode({ agencyIds: [cid] }); const s = await parseShareCode(c.code); return s.storage.customAgencies[0]; }, custom.id);
  check('partage : réglage transmis', shared && shared.ascii === true, JSON.stringify(shared));
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
