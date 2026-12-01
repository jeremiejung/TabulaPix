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
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
