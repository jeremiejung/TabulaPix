// Options, case « Configuration de la rédaction » : phrase d'aide courte (FR et EN) ; décochée, « ✓ Masqué, la liaison
// est gardée. » seulement quand une rédaction est reliée, sinon rien (pas même « Enregistré »). Données fictives.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const pop = await ctx.newPage(); const errs = []; pop.on('pageerror', (e) => errs.push(e.message));
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.waitForSelector('#list li');
  await pop.click('#settings'); await pop.waitForSelector('#settingsView:not([hidden])');
  const help = await pop.textContent('#redactionOnHelp');
  check('case décochée : « Recevoir ou publier les agences, dossiers et fiches de votre rédaction. » seul', help === 'Recevoir ou publier les agences, dossiers et fiches de votre rédaction.' && await pop.isVisible('#redactionOnHelp'), help);
  const en = await pop.evaluate(() => I18N.en['opt.redaction.help']);
  check('anglais : « Receive or publish your newsroom\'s agencies, folders and entries. »', en === "Receive or publish your newsroom's agencies, folders and entries.", en);

  // Rien de relié : décocher ne dit rien.
  const toggle = async (on) => {
    await (on ? pop.check('#redactionOn') : pop.uncheck('#redactionOn'));
    await waitStorage(sw, 'redactionEnabled', (v) => v === on);
    await pop.waitForTimeout(300); // le message suit l'écriture
    return pop.evaluate(() => ({ keep: document.getElementById('redactionKeep').textContent, line: document.querySelector('.redaction-on').textContent }));
  };
  await toggle(true);
  let r = await toggle(false);
  check('sans rédaction reliée, case décochée : aucun message (ni « Masqué… » ni « Enregistré »)', r.keep === '' && !/Enregistré/.test(r.line), JSON.stringify(r));

  // Rédaction reliée : décocher le dit.
  await sw.evaluate(() => chrome.storage.local.set({ redactionTrust: { newsroomId: 'nr-exemple', name: 'Service photo — Exemple', keys: [], revoked: [],
    lastVersion: 1, appliedAt: 1, lastCheck: Date.now(), lastSeenVersion: 1, publishedAt: '2026-12-28T10:00:00Z', mode: 'linked' } }));
  r = await toggle(true);
  check('rédaction reliée, case cochée : aucun message', r.keep === '', JSON.stringify(r));
  r = await toggle(false);
  check('rédaction reliée, case décochée : « ✓ Masqué, la liaison est gardée. »', r.keep === '✓ Masqué, la liaison est gardée.', JSON.stringify(r));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
