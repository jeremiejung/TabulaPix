// Page de connexion avec {opt:id} (agence fournie : Pixpalace) : le sous-domaine
// réglé dans ⚙ est appliqué ; refusée dans une agence ajoutée ou sur un autre site.
const { check, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const r = await p.evaluate(async () => {
    await chrome.storage.local.set({ options: { pixpalaceSubdomain: 'redac' } });
    const opts = await loadOptions();
    const pix = (await loadAgencies(opts)).all.find((a) => a.id === 'pixpalace');
    return {
      page: loginPage(pix, opts),
      def: loginPage(pix, {}),
      custom: loginPage({ custom: true, login: 'https://{opt:pixpalaceSubdomain}.pixpalace.com/' }, opts),
      other: cleanLogin('https://{opt:pixpalaceSubdomain}.evil.com/', 'redac.pixpalace.com', opts),
      inject: cleanLogin('https://x.com/{opt:nope}{q}', null, opts),
      plain: cleanLogin('https://{opt:pixpalaceSubdomain}.pixpalace.com/'),
    };
  });
  check('sous-domaine réglé appliqué', r.page === 'https://redac.pixpalace.com/', r.page);
  check('sans réglage : www', r.def === 'https://www.pixpalace.com/', r.def);
  check('agence ajoutée : {opt} refusé', r.custom === null, r.custom);
  check('autre site refusé', r.other === null, r.other);
  check('autre marqueur refusé', r.inject === null, r.inject);
  check('sans options : refusé comme avant', r.plain === null, r.plain);
  // L'icône « Se connecter » ouvre la page résolue.
  await p.evaluate(async () => { await chrome.runtime.sendMessage({ type: 'login', id: 'pixpalace' }); });
  await p.waitForTimeout(800);
  const tabs = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.pendingUrl || t.url));
  check('onglet ouvert : https://redac.pixpalace.com/', tabs.includes('https://redac.pixpalace.com/'), JSON.stringify(tabs));
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
