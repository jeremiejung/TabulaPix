// Ouverture des onglets : www / sans www, « Essayer » dans son propre onglet, validation du formulaire.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  // Faux site (aucune requête réelle)
  await ctx.route('https://site.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>site</title><p>page</p>' }));
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const errs = [];
  // 1. Jumeau www / sans www
  const twin = await sw.evaluate(() => ({ a: twinHost('example.com'), b: twinHost('www.example.com'), c: twinHost('photo.example.com'), d: sameOrTwinHost('www.example.com', 'example.com'), e: sameOrTwinHost('photo.example.com', 'example.com'), f: fillOriginPatterns('example.co.uk') }));
  check('www : jumeaux reconnus', twin.a === 'www.example.com' && twin.b === 'example.com' && twin.c === null && twin.d && !twin.e, JSON.stringify(twin));
  check('www : deux origines demandées', twin.f.length === 2 && twin.f[1] === 'https://www.example.co.uk/*', JSON.stringify(twin.f));
  // 2. « Essayer » n'emmène pas un onglet ouvert sur le même site
  const mine = await ctx.newPage(); await mine.goto('https://site.test/lightbox');
  const res = await sw.evaluate(() => tryAgency({ url: 'https://site.test/search?q=chat', q: 'chat' }));
  await new Promise((r) => setTimeout(r, 800));
  const urls = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url));
  check('Essayer : mon onglet reste sur sa page', mine.url() === 'https://site.test/lightbox' && res.ok, mine.url());
  check('Essayer : un nouvel onglet pour l’essai', urls.some((u) => u.startsWith('https://site.test/search')), JSON.stringify(urls));
  // 3. Saisie : bouton repéré introuvable → vrai bouton de validation ; formulaire invalide → échec
  const fillSrc = await sw.evaluate(() => fillAndSubmit.toString());
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('https://site.test/form');
  await p.setContent('<form id=f onsubmit="event.preventDefault(); window.__sent = document.getElementById(\'kw\').value"><input id=kw><button type=submit>Go</button></form>');
  const r1 = await p.evaluate(`(${fillSrc})("estonie", { input: "#kw", submit: "#ancien-bouton", delay: 0 })`);
  check('bouton repéré disparu : vrai bouton cliqué', r1 === true && (await p.evaluate(() => window.__sent)) === 'estonie');
  await p.setContent('<form onsubmit="event.preventDefault(); window.__sent2 = 1"><input id=kw><input required name=autre></form>');
  const r2 = await p.evaluate(`(${fillSrc})("estonie", { input: "#kw", delay: 0 })`);
  check('formulaire invalide : échec signalé (pas de faux succès)', r2 === false && !(await p.evaluate(() => window.__sent2)));
  // 4. « Pas de bouton » : jamais un autre bouton de la page (Entrée à la place)
  await p.setContent('<header><button onclick="window.__logout=1">Déconnexion</button></header><div><input id=kw onkeydown="if(event.key===\'Enter\')window.__enter=1"></div>');
  const r3 = await p.evaluate(`(${fillSrc})("cannes", { input: "#kw", delay: 0 })`);
  check('« Pas de bouton » : la déconnexion n’est pas cliquée, Entrée à la place', r3 === true && !(await p.evaluate(() => window.__logout)) && (await p.evaluate(() => window.__enter)));
  await p.setContent('<header><button onclick="window.__logout=1">Déconnexion</button></header><div><input id=kw></div>');
  await p.evaluate(`(${fillSrc})("cannes", { input: "#kw", submit: "#ancien", delay: 0 })`);
  check('bouton repéré disparu, champ hors formulaire : aucun autre bouton cliqué', !(await p.evaluate(() => window.__logout)));
  // 5. Saisie en attente : expirée, ou en attente du début de la navigation
  const pend = await sw.evaluate(async () => {
    await updatePending((pp) => { pp[999001] = { q: 'x', id: 'a', host: 'site.test', fill: { input: '#kw' }, attempts: 0, at: Date.now() - 11 * 60 * 1000 }; pp[999002] = { q: 'x', id: 'a', host: 'site.test', fill: { input: '#kw' }, attempts: 0, at: Date.now(), waitLoading: true }; });
    await runPendingFill(999001, { url: 'https://site.test/' });
    await runPendingFill(999002, { url: 'https://site.test/' });
    const after = await getPending();
    // Connexion lente (3 min) : la saisie attend toujours
    await updatePending((pp) => { pp[999003] = { q: 'x', id: 'a', host: 'site.test', fill: { input: '#kw' }, attempts: 0, at: Date.now() - 3 * 60 * 1000 }; });
    await runPendingFill(999003, { url: 'https://login.test/' });
    const slow = Boolean((await getPending())[999003]);
    // Onglet réutilisé : seule la navigation demandée libère la saisie
    await updatePending((pp) => { pp[999004] = { q: 'x', id: 'a', host: 'site.test', fill: { input: '#kw' }, attempts: 0, at: Date.now(), waitLoading: true, waitUrl: 'https://site.test/search?q=1' }; });
    await navigationStarted(999004, ['https://site.test/autre']);
    const old = Boolean((await getPending())[999004].waitLoading);
    await navigationStarted(999004, [undefined, 'https://site.test/search?q=1#top']);
    const freed = !(await getPending())[999004].waitLoading;
    // Navigation lancée (Chrome l'a prise en compte) puis redirigée ailleurs par le site : la saisie part
    await updatePending((pp) => { pp[999005] = { q: 'x', id: 'a', host: 'site.test', fill: { input: '#kw' }, attempts: 0, at: Date.now(), waitLoading: true, waitUrl: 'https://site.test/', armed: true }; });
    await runPendingFill(999005, { url: 'https://site.test/nouveautes' });
    const r5 = (await getPending())[999005]; const redirected = !r5 || r5.attempts === 1; // la saisie est partie (ici sans vraie page : nouvel essai noté)
    await updatePending((pp) => { delete pp[999002]; delete pp[999003]; delete pp[999004]; delete pp[999005]; });
    return { expiree: !after[999001], attendLaNavigation: Boolean(after[999002] && after[999002].waitLoading), slow, old, freed, redirected };
  });
  check('saisie en attente : oubliée après 10 minutes', pend.expiree, JSON.stringify(pend));
  check('connexion de 3 minutes : la saisie attend toujours', pend.slow, JSON.stringify(pend));
  check('onglet réutilisé : la navigation d’avant ne libère pas la saisie', pend.old && pend.freed, JSON.stringify(pend));
  check('onglet réutilisé : page redirigée par le site, la saisie part quand même', pend.redirected, JSON.stringify(pend));
  const s3 = await sw.evaluate(() => [sameSiteHost('a.s3.amazonaws.com', 'b.s3.amazonaws.com'), sameSiteHost('a.s3.eu-west-1.amazonaws.com', 'b.s3.eu-west-1.amazonaws.com'), sameSiteHost('www.sipa.com', 'login.sipa.com')]);
  check('Amazon S3 : chaque compartiment est un site à part', !s3[0] && !s3[1] && s3[2], JSON.stringify(s3));
  check('onglet réutilisé : la fin de la page d’avant ne consomme pas la saisie', pend.attendLaNavigation, JSON.stringify(pend));
  // 6. Signatures : page de connexion = accueil ; pas de relance surprise pendant la navigation sur le site
  const sig = await sw.evaluate(async () => {
    const a = (await loadAgencies(await loadOptions())).all.find((x) => x.id === 'signatures');
    const search = a.url.replace('{q}', 'paris');
    await updateOwners((o) => { o[999100] = { id: 'signatures', hosts: ['recherche.signatures-photographies.com'], at: Date.now(), login: { search, page: a.login, title: null, state: 'signin', since: Date.now() } }; return true; });
    let threw = false;
    try { await watchLogin(999100, { url: 'https://recherche.signatures-photographies.com/recherche' }); } catch (_) { threw = true; }
    const st = (await chrome.storage.session.get(OWNERS))[OWNERS];
    const o = Object.values(st || {}).length ? (st[999100] || null) : null;
    await updateOwners((all) => { delete all[999100]; return true; });
    return { login: a.login, fill: Boolean(a.fill), state: o && o.login ? o.login.state : null, threw };
  });
  check('Signatures : connexion et champ rempli depuis l’accueil', sig.login === 'https://recherche.signatures-photographies.com/' && sig.fill, JSON.stringify(sig));
  check('Signatures : naviguer sur le site ne relance pas la recherche', !sig.threw && sig.state !== 'done', JSON.stringify(sig));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
