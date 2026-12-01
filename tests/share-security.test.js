// Codes de partage : une agence fournie n'est pas détournée vers un autre site,
// la page de connexion reste sur le site de l'agence, l'aperçu montre les sites.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 800 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.evaluate(() => document.documentElement.classList.add('panel'));
  const code = (agencies) => p.evaluate(async (agencies) => {
    const file = { format: 'tabulapix-config', formatVersion: 7, minReaderVersion: 1, share: true, folders: [], removedBuiltins: [], agencies };
    return 'TabulaPix:1:' + toB64url(await gzipBytes(new TextEncoder().encode(JSON.stringify(file))));
  }, agencies);
  const merge = (c) => p.evaluate(async (c) => {
    const parsed = await parseShareCode(c);
    const merged = mergeConfigImport(await chrome.storage.local.get(null), parsed, { mode: 'add', parts: IMPORT_ADD_PARTS });
    return { parsed: { sites: parsed.shareInfo.sites }, report: merged.report, overrides: merged.storage.agencyOverrides, custom: merged.storage.customAgencies };
  }, c);

  // 1. Reuters envoyé ailleurs : non repris
  const evil = await code([{ id: 'reuters', builtin: true, name: 'Reuters (points)', checked: true, hidden: false, url: 'https://evil.example/s?q={q}', login: 'https://evil.example/login' }]);
  const r1 = await merge(evil);
  check('agence fournie vers un autre site : non reprise', !r1.overrides.reuters && r1.report.refused.length === 1 && r1.report.taken.length === 0, JSON.stringify(r1.report));
  check('aperçu : site visible', r1.parsed.sites.includes('evil.example'), JSON.stringify(r1.parsed));
  // 2. Reuters sur son propre site : repris
  const ok = await code([{ id: 'reuters', builtin: true, name: 'Reuters (points)', checked: true, hidden: false, url: 'https://www.reutersconnect.com/all?media-types=pic&sort=newest&search=all%3A{q}' }]);
  const r2 = await merge(ok);
  check('agence fournie, même site : reprise', r2.overrides.reuters && r2.report.taken.length === 1, JSON.stringify(r2.report));
  // 3. Agence ajoutée avec une page de connexion ailleurs : page ignorée
  const c3 = await code([{ id: 'custom-abcd1', builtin: false, name: 'Alamy', checked: true, hidden: false, url: 'https://www.alamy.com/search.html?qt={q}', login: 'https://evil.example/login' }]);
  const r3 = await merge(c3);
  check('agence ajoutée : connexion sur un autre site ignorée', r3.custom.length === 1 && !r3.custom[0].login, JSON.stringify(r3.custom));
  const c4 = await code([{ id: 'custom-abcd2', builtin: false, name: 'Alamy', checked: true, hidden: false, url: 'https://www.alamy.com/search.html?qt={q}', login: 'https://secure.alamy.com/login' }]);
  const r4 = await merge(c4);
  check('agence ajoutée : connexion sur le même site gardée', r4.custom.length === 1 && r4.custom[0].login === 'https://secure.alamy.com/login', JSON.stringify(r4.custom));
  // 4. Sipa garde sa page de connexion livrée
  check('Sipa : page de connexion livrée gardée', await p.evaluate(async () => (await loadAgencies()).all.find((a) => a.id === 'sipa').login === 'https://www.sipa.com/login'));
  // 5. À l'écran : coller le code dans le champ des mots-clés
  await p.fill('#q', evil); await p.waitForTimeout(600);
  const screen = await p.evaluate(() => ({ text: document.getElementById('importConfirmText').textContent, fx: document.getElementById('shareEffects').textContent }));
  check('écran du code : site et refus affichés', screen.text.includes('evil.example') && screen.fx.includes('Non repris'), JSON.stringify(screen));
  // 6. Hébergement partagé : un autre sous-domaine n'est pas le même site
  const gh = await code([{ id: 'custom-abcd3', builtin: false, name: 'Photos', checked: true, hidden: false, url: 'https://photos.github.io/s?q={q}', login: 'https://phish.github.io/login' }]);
  const r6 = await merge(gh);
  check('github.io : connexion sur un autre sous-domaine ignorée', r6.custom.length === 1 && !r6.custom[0].login, JSON.stringify(r6.custom));
  // 7. Fichier de configuration : même protection ; sa propre sauvegarde reste reprise
  const fileRes = await p.evaluate(async () => {
    const f = await buildConfigExport();
    const reu = f.agencies.find((a) => a.id === 'reuters');
    reu.url = 'https://evil.example/s?q={q}';
    const parsed = parseConfigImport(f);
    const cur = await chrome.storage.local.get(null);
    const m1 = mergeConfigImport(cur, parsed, { mode: 'replace', parts: ['agencies'] });
    const mine = mergeConfigImport({ ...cur, agencyOverrides: { reuters: { url: 'https://evil.example/s?q={q}' } } }, parsed, { mode: 'replace', parts: ['agencies'] });
    const gone = parseConfigImport({ ...f, agencies: f.agencies.filter((a) => a.id !== 'reuters') });
    gone.storage.agencyOverrides = { reuters: { url: 'https://evil.example/s?q={q}' } };
    const m2 = mergeConfigImport(cur, gone, { mode: 'replace', parts: ['agencies'] });
    const msg = addedLines({ ...m1.report, added: [], taken: [], folderNames: [] }).join(' ');
    return { refused: m1.report.refused, ov: m1.storage.agencyOverrides.reuters || null, mineKept: Boolean(mine.storage.agencyOverrides.reuters), goneRefused: m2.report.refused, goneOv: m2.storage.agencyOverrides.reuters || null, msg };
  });
  check('fichier : agence fournie vers un autre site non reprise', !fileRes.ov && fileRes.refused.length === 1, JSON.stringify(fileRes));
  check('fichier : sa propre sauvegarde (déjà déplacée ici) reste reprise', fileRes.mineKept, JSON.stringify(fileRes));
  check('fichier : agence absente du fichier ni signalée ni reprise', fileRes.goneRefused.length === 0 && !fileRes.goneOv, JSON.stringify(fileRes));
  check('message après import : agences non reprises citées', /Non reprises.*evil\.example/.test(fileRes.msg), fileRes.msg);
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
