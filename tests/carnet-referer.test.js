// Carnet : Referer de TabulaPix sur les tuiles OpenStreetMap (OSM refuse, 403 « No referer sent »,
// les requêtes sans Referer ; une page chrome-extension:// n'en envoie pas).
// - manifeste : declarativeNetRequestWithHostAccess, tile.openstreetmap.org en autorisation facultative ;
// - règle dynamique posée à l'installation, remplacée sans doublon ;
// - sur le réseau : un serveur https local répond pour tile.openstreetmap.org (--host-resolver-rules)
//   et lit l'en-tête Referer reçu. Avec l'autorisation (copie de test de l'extension où elle est
//   accordée d'office), les tuiles de carnet.html portent Referer: https://tabulapix.com/ ; celles
//   d'une page web ordinaire, jamais ; un autre serveur de tuiles, jamais. Sans l'autorisation
//   (extension livrée), la règle n'agit pas ;
//   Le serveur local répond comme OSM : sans Referer, 403 avec une image (pas d'erreur de tuile) ;
// - Options : la demande part du clic sur la case (ou de « Autoriser » sous la case), un refus laisse
//   le carnet activé avec une phrase ; décocher rend l'accès ;
// - page du carnet : « Autoriser la carte » et une ligne d'état dès l'ouverture sans
//   l'autorisation ; accordée, tuiles visibles redemandées une fois hors cache ;
// - configuration d'usine : l'autorisation est retirée ; releaseUnusedOrigins ne la retire pas.
const { chromium } = require('playwright');
const https = require('https'), fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const [EXT, OUT = os.tmpdir()] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const TILES = 'https://tile.openstreetmap.org/*';
const REF = 'https://tabulapix.com/';

// Copie de l'extension où l'autorisation facultative est accordée d'office (host_permissions) :
// une demande d'autorisation ne peut pas être acceptée dans Chromium sans interface. Pour les tests seulement.
function grantedCopy() {
  const dir = fs.mkdtempSync(path.join(OUT, 'ext-tiles-'));
  fs.cpSync(EXT, dir, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  // www.example.org aussi : comme un site d'agence autorisé par l'utilisateur. Sans cela,
  // declarativeNetRequestWithHostAccess ne toucherait déjà pas à cette page (pas d'accès à l'initiateur) ;
  // avec, seul initiatorDomains l'en protège, et c'est ce que le test vérifie.
  m.host_permissions = [TILES, 'https://www.example.org/*'];
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(m, null, 2));
  return dir;
}

// Serveur https local : tuiles, page web ordinaire (/page), et relevé des Referer reçus.
function startServer() {
  const dir = fs.mkdtempSync(path.join(OUT, 'tls-'));
  const r = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'), '-days', '2', '-subj', '/CN=tile.openstreetmap.org'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('openssl requis pour ce test : ' + (r.stderr || r.error));
  const seen = [];
  const srv = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (req, res) => {
    seen.push({ host: req.headers.host, url: req.url, referer: req.headers.referer || null });
    if (req.url.startsWith('/page')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<img src="https://tile.openstreetmap.org/web/1/1/1.png">'); }
    // Comme OpenStreetMap : sans Referer, 403 avec une image (« Access blocked ») et X-Blocked.
    if (req.headers.host === 'tile.openstreetmap.org' && !req.headers.referer) { res.writeHead(403, { 'content-type': 'image/png', 'x-blocked': 'No referer sent.' }); return res.end(PNG); }
    res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, seen, port: srv.address().port })));
}

async function launch(ext, port) {
  const args = [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`];
  if (port) args.push(`--host-resolver-rules=MAP tile.openstreetmap.org 127.0.0.1:${port}, MAP www.example.org 127.0.0.1:${port}, MAP tiles.example.org 127.0.0.1:${port}`, '--no-proxy-server', '--ignore-certificate-errors');
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, ignoreHTTPSErrors: true, viewport: { width: 1100, height: 800 }, args });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  return { ctx, sw, id: sw.url().split('/')[2] };
}
const waitRule = (sw) => sw.evaluate(async () => { for (let i = 0; i < 50; i++) { const r = await chrome.declarativeNetRequest.getDynamicRules(); if (r.length) return r; await new Promise((ok) => setTimeout(ok, 100)); } return []; });

(async () => {
  const errs = [];
  const watch = (pg) => pg.on('pageerror', (e) => errs.push(e.message));

  // --- manifeste livré ---
  const man = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
  check('manifeste : declarativeNetRequestWithHostAccess demandé', man.permissions.includes('declarativeNetRequestWithHostAccess'), man.permissions.join());
  check('manifeste : ni declarativeNetRequest seul ni Feedback', !man.permissions.includes('declarativeNetRequest') && !man.permissions.includes('declarativeNetRequestFeedback'));
  check('manifeste : tile.openstreetmap.org en autorisation facultative seulement', (man.optional_host_permissions || []).includes(TILES) && !(man.host_permissions || []).includes(TILES));

  const { srv, seen, port } = await startServer();
  const fromExt = () => seen.filter((s) => s.host === 'tile.openstreetmap.org' && !s.url.startsWith('/web/'));

  // --- extension livrée (autorisation non accordée) ---
  {
    const { ctx, sw, id } = await launch(EXT, port);
    const rules = await waitRule(sw);
    const r = rules[0] || {};
    check('règle posée à l’installation, une seule', rules.length === 1, JSON.stringify(rules));
    check('règle : numéro fixe, tuiles OSM, pages de l’extension, images',
      r.id === 1 && JSON.stringify(r.condition.requestDomains) === '["tile.openstreetmap.org"]' && JSON.stringify(r.condition.initiatorDomains) === JSON.stringify([id]) && JSON.stringify(r.condition.resourceTypes) === '["image"]', JSON.stringify(r));
    check('règle : Referer https://tabulapix.com/, rien d’autre', r.action && r.action.type === 'modifyHeaders' && JSON.stringify(r.action.requestHeaders) === JSON.stringify([{ header: 'Referer', operation: 'set', value: REF }]) && !r.action.responseHeaders, JSON.stringify(r.action));
    const again = await sw.evaluate(async () => {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [1], addRules: [{ id: 1, priority: 1, condition: { requestDomains: ['x.example'] }, action: { type: 'block' } }] });
      await installCarnetRefererRule(); await installCarnetRefererRule();
      return chrome.declarativeNetRequest.getDynamicRules();
    });
    check('règle : reposée par-dessus l’ancienne, sans doublon', again.length === 1 && again[0].condition.requestDomains[0] === 'tile.openstreetmap.org' && again[0].action.type === 'modifyHeaders', JSON.stringify(again));
    // Le gestionnaire des écouteurs (installation, démarrage, autorisation accordée) remet la règle effacée.
    const back = await sw.evaluate(async () => {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [1] });
      const gone = (await chrome.declarativeNetRequest.getDynamicRules()).length === 0;
      await installRefererRule();
      return { gone, rules: await chrome.declarativeNetRequest.getDynamicRules() };
    });
    check('règle effacée puis remise par le gestionnaire des écouteurs', back.gone && back.rules.length === 1 && back.rules[0].action.requestHeaders[0].value === 'https://tabulapix.com/', JSON.stringify(back));
    // Branchement dans background.js : installation, démarrage, autorisation accordée.
    const bg = fs.readFileSync(path.join(EXT, 'background.js'), 'utf8');
    check('background.js : installRefererRule branché sur onInstalled, onStartup et onAdded (tuiles)',
      /chrome\.runtime\.onInstalled\.addListener\(installRefererRule\)/.test(bg) && /chrome\.runtime\.onStartup\.addListener\(installRefererRule\)/.test(bg)
      && /chrome\.permissions\.onAdded\.addListener\(\(p\) => \{ if \(\(p\.origins \|\| \[\]\)\.includes\(CARNET_TILES_ORIGIN\)\) installRefererRule\(\); \}\)/.test(bg));
    check('autorisation des tuiles non accordée d’office', !(await sw.evaluate((o) => chrome.permissions.contains({ origins: [o] }), TILES)));

    await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
    const c = await ctx.newPage(); watch(c);
    await c.goto(`chrome-extension://${id}/carnet.html`);
    await c.waitForSelector('#map .leaflet-tile-loaded', { timeout: 10000 }).catch(() => {});
    await c.waitForTimeout(500);
    const noPerm = fromExt();
    check('sans l’autorisation : tuiles demandées sans Referer (la règle n’agit pas), 403 comme OSM', noPerm.length > 0 && noPerm.every((s) => s.referer === null), JSON.stringify(noPerm.slice(0, 3)));
    // Le 403 d'OSM porte une image : elle se charge (pas de tileerror). Bouton et ligne d'état dès l'ouverture.
    const st = await c.evaluate(() => ({ loaded: document.querySelectorAll('#map .leaflet-tile-loaded').length, btn: document.getElementById('tilesAllow').hidden ? '' : document.getElementById('tilesAllow').textContent, status: document.getElementById('mapStatus').textContent }));
    check('403 avec image (tuiles « chargées ») : « Autoriser la carte » et la ligne d’état quand même', st.loaded > 0 && st.btn === 'Autoriser la carte' && st.status === "Sans votre autorisation, OpenStreetMap refuse d'afficher la carte.", JSON.stringify(st));
    await c.close();

    const b = await ctx.newPage(); watch(b);
    // Les écouteurs onAdded / onRemoved de la page sont gardés, pour les déclencher comme Chrome
    // (une autorisation ne peut être ni accordée ni retirée pour de vrai ici).
    await b.addInitScript(() => {
      window.__permL = { added: [], removed: [] };
      const keep = (ev, k) => { const orig = ev.addListener.bind(ev); ev.addListener = (fn) => { window.__permL[k].push(fn); return orig(fn); }; };
      keep(chrome.permissions.onAdded, 'added'); keep(chrome.permissions.onRemoved, 'removed');
    });
    await b.goto(`chrome-extension://${id}/carnet.html`);
    await b.waitForFunction(() => !document.getElementById('tilesAllow').hidden, null, { timeout: 10000 }).catch(() => {});
    // Carnet créé et ouvert (la carte est cachée tant qu'il est verrouillé).
    await b.waitForSelector('#lockView:not([hidden])', { timeout: 10000 });
    await b.fill('#pass1', 'phrase de test assez longue'); await b.fill('#pass2', 'phrase de test assez longue');
    await b.click('#lockGo');
    await b.waitForSelector('#bookView', { state: 'visible', timeout: 15000 });
    check('carnet ouvert : le bouton est visible', await b.isVisible('#tilesAllow'));
    check('page : écouteurs onAdded et onRemoved posés', await b.evaluate(() => window.__permL.added.length === 1 && window.__permL.removed.length === 1));
    // Clic : la demande part du clic (geste) ; accordée (simulée), Chrome déclenche aussi onAdded :
    // les deux chemins arrivent ensemble. Bouton et ligne d'état partent, et les tuiles visibles sont
    // redemandées une seule fois avec un paramètre (pas de 403 repris du cache), puis l'adresse
    // normale revient pour les suivantes.
    await b.evaluate(() => {
      window.__req = []; window.__tp = 0;
      const set = tiles.setUrl.bind(tiles); tiles.setUrl = (u, n) => { if (/\?tp=/.test(u)) window.__tp++; return set(u, n); };
      chrome.permissions.contains = async () => true;
      chrome.permissions.request = async (x) => {
        window.__req.push({ x, active: navigator.userActivation.isActive });
        for (const fn of window.__permL.added) fn({ origins: [x.origins[0]], permissions: [] });
        return true;
      };
    });
    seen.length = 0;
    await b.click('#tilesAllow'); await b.waitForTimeout(1200);
    const after = await b.evaluate(() => ({ req: window.__req, hidden: document.getElementById('tilesAllow').hidden, status: document.getElementById('mapStatus').textContent, url: tiles._url, tp: window.__tp }));
    const fresh = fromExt();
    check('accordée par les deux chemins à la fois (réponse et onAdded) : un seul cycle ?tp=', after.tp === 1 && new Set(fresh.map((x) => x.url.split('?tp=')[1])).size === 1, JSON.stringify({ tp: after.tp, urls: fresh.map((x) => x.url).slice(0, 4) }));
    check('bouton : demande tile.openstreetmap.org depuis le clic, puis bouton et ligne d’état partent', after.req.length === 1 && after.req[0].x.origins[0] === 'https://tile.openstreetmap.org/*' && after.req[0].active && after.hidden && after.status === '', JSON.stringify(after));
    check('accordée : tuiles visibles redemandées une fois hors cache (?tp=), adresse normale ensuite', fresh.length > 0 && fresh.every((x) => /\?tp=/.test(x.url)) && after.url === 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', JSON.stringify({ fresh: fresh.slice(0, 2), url: after.url }));
    // onRemoved (autorisation retirée ailleurs) : bouton et ligne d'état reviennent ; onAdded : ils repartent.
    await b.evaluate(() => { chrome.permissions.contains = async () => false; for (const fn of window.__permL.removed) fn({ origins: ['https://tile.openstreetmap.org/*'], permissions: [] }); });
    await b.waitForTimeout(300);
    const rem = await b.evaluate(() => ({ btn: !document.getElementById('tilesAllow').hidden, status: document.getElementById('mapStatus').textContent }));
    check('onRemoved : bouton et ligne d’état reviennent', rem.btn && rem.status === "Sans votre autorisation, OpenStreetMap refuse d'afficher la carte.", JSON.stringify(rem));
    // onAdded et un second appel du gestionnaire au même moment ; la pose de la règle est retenue puis
    // relâchée d'un coup, pour que les deux appels reprennent ensemble (le pire cas) : un seul cycle ?tp=.
    await b.evaluate(() => {
      window.__tp = 0; chrome.permissions.contains = async () => true;
      let open; const gate = new Promise((ok) => { open = ok; });
      installCarnetRefererRule = () => gate; // règle déjà posée : seule l'attente compte ici
      for (const fn of window.__permL.added) fn({ origins: ['https://tile.openstreetmap.org/*'], permissions: [] });
      onTilesGranted();
      setTimeout(open, 50);
    });
    await b.waitForTimeout(900);
    const add = await b.evaluate(() => ({ btn: !document.getElementById('tilesAllow').hidden, status: document.getElementById('mapStatus').textContent, tp: window.__tp }));
    check('onAdded (avec un second appel simultané) : bouton et ligne d’état repartent, tuiles redemandées une seule fois', !add.btn && add.status === '' && add.tp === 1, JSON.stringify(add));
    await b.evaluate(() => { for (const fn of window.__permL.added) fn({ origins: ['https://example.net/*'], permissions: [] }); });
    await b.waitForTimeout(300);
    check('onAdded pour un autre site : rien ne change', await b.evaluate(() => window.__tp === 1));
    // Autre serveur de tuiles en échec : pas de bouton.
    await sw.evaluate(() => chrome.storage.local.set({ carnetTiles: 'https://tiles.example.org/{z}/{x}/{y}.png' }));
    await ctx.route('https://tiles.example.org/**', (route) => route.abort());
    const o = await ctx.newPage(); watch(o);
    await o.goto(`chrome-extension://${id}/carnet.html`);
    await o.waitForFunction(() => document.getElementById('mapStatus').textContent, null, { timeout: 10000 }).catch(() => {});
    await o.waitForTimeout(300);
    check('autre serveur de tuiles en échec : pas de bouton', await o.evaluate(() => document.getElementById('tilesAllow').hidden && !!document.getElementById('mapStatus').textContent));
    await o.close(); await b.close();
    await sw.evaluate(() => chrome.storage.local.remove('carnetTiles'));

    // --- Options : la case demande l'autorisation, depuis le clic ---
    await sw.evaluate(() => chrome.storage.local.remove('carnetEnabled'));
    const p = await ctx.newPage(); watch(p);
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.click('#settings'); await p.waitForTimeout(300);
    // Sans réponse simulée : la vraie demande reste ouverte (Chromium sans interface n'y répond pas),
    // le carnet est déjà activé et aucune phrase n'apparaît pendant la demande.
    await p.check('#carnetOn'); await p.waitForTimeout(400);
    const pending = await p.evaluate(async () => ({ on: (await chrome.storage.local.get('carnetEnabled')).carnetEnabled, note: document.getElementById('carnetPermNote').hidden, asking: carnetAsking }));
    check('Options, vraie demande : en attente, carnet activé, pas de phrase pendant la demande', pending.on === true && pending.note && pending.asking, JSON.stringify(pending));
    await p.reload(); await p.waitForSelector('#list li'); await p.click('#settings'); await p.waitForTimeout(300);
    check('Options : carnet activé sans l’autorisation : la phrase est là', await p.evaluate(() => !document.getElementById('carnetPermNote').hidden && /La carte vient d'OpenStreetMap : Chrome vous demandera de l'autoriser\. Sans elle, la liste et les distances marchent quand même\./.test(document.getElementById('carnetPermNote').textContent) && document.getElementById('carnetPermAsk').classList.contains('secondary') && document.getElementById('carnetPermAsk').textContent === 'Autoriser la carte'));
    // « Autoriser » dans la phrase : la demande part de son propre clic ; accordée, la phrase part.
    await p.evaluate(() => { window.__ask = []; window.__realContains = chrome.permissions.contains; chrome.permissions.request = async (x) => { window.__ask.push({ x, active: navigator.userActivation.isActive }); chrome.permissions.contains = async () => true; return true; }; });
    await p.click('#carnetPermAsk'); await p.waitForTimeout(400);
    const ask = await p.evaluate(() => ({ ask: window.__ask, note: document.getElementById('carnetPermNote').hidden }));
    check('Options : « Autoriser » sous la case demande l’accès depuis son clic, puis la phrase part', ask.ask.length === 1 && ask.ask[0].x.origins[0] === TILES && ask.ask[0].active && ask.note, JSON.stringify(ask));
    await p.evaluate(() => { chrome.permissions.contains = window.__realContains; });
    await p.uncheck('#carnetOn'); await p.waitForTimeout(300);
    const spy = (answer) => p.evaluate((a) => { window.__req = []; window.__rm = []; chrome.permissions.request = async (x) => { window.__req.push({ x, active: navigator.userActivation.isActive }); return a; }; chrome.permissions.remove = async (x) => { window.__rm.push(x); return true; }; }, answer);
    await spy(false);
    await p.check('#carnetOn'); await p.waitForTimeout(400);
    const refused = await p.evaluate(async () => ({ req: window.__req, on: (await chrome.storage.local.get('carnetEnabled')).carnetEnabled, note: document.getElementById('carnetPermNote').hidden ? '' : document.getElementById('carnetPermNote').textContent }));
    check('Options : cocher demande tile.openstreetmap.org depuis le clic', refused.req.length === 1 && refused.req[0].x.origins[0] === TILES && refused.req[0].active, JSON.stringify(refused.req));
    check('Options : refusée, le carnet est activé quand même, avec la phrase', refused.on === true && /Chrome vous demandera de l’autoriser\. Sans elle, la liste et les distances marchent quand même/.test(refused.note.replace(/'/g, '’')), JSON.stringify(refused));
    await p.uncheck('#carnetOn'); await p.waitForTimeout(300);
    const unt = await p.evaluate(() => ({ req: window.__req.length, rm: window.__rm.length, note: document.getElementById('carnetPermNote').hidden }));
    const rmd = await p.evaluate(() => window.__rm);
    check('Options : décocher rend l’accès au serveur de tuiles, sans rien demander, phrase cachée', unt.req === 1 && unt.rm === 1 && rmd[0].origins[0] === 'https://tile.openstreetmap.org/*' && unt.note, JSON.stringify({ unt, rmd }));
    await p.evaluate(() => { chrome.permissions.contains = async () => true; });
    await spy(true);
    await p.check('#carnetOn'); await p.waitForTimeout(400);
    check('Options : accordée, pas de phrase', await p.evaluate(() => window.__req.length === 1 && document.getElementById('carnetPermNote').hidden));
    await p.uncheck('#carnetOn'); await p.waitForTimeout(300);
    // Décoché pendant la demande, puis accordée : l'accès est rendu une fois la réponse arrivée.
    await p.evaluate(() => { window.__rm = []; let ok; window.__answer = () => ok(true); chrome.permissions.request = () => new Promise((r) => { ok = r; }); });
    await p.check('#carnetOn'); await p.waitForTimeout(200);
    await p.uncheck('#carnetOn'); await p.waitForTimeout(200);
    const rmBefore = await p.evaluate(() => window.__rm.length);
    await p.evaluate(() => window.__answer()); await p.waitForTimeout(300);
    const late = await p.evaluate(() => window.__rm.map((x) => x.origins[0]));
    check('Options : décoché pendant la demande, accordée ensuite : l’accès est rendu', rmBefore === 1 && late.length === 2 && late.every((o) => o === 'https://tile.openstreetmap.org/*'), JSON.stringify({ rmBefore, late }));
    // Autre serveur de tuiles dans les Options : rien à demander.
    await sw.evaluate(() => chrome.storage.local.set({ carnetTiles: 'https://tiles.example.org/{z}/{x}/{y}.png' }));
    await p.reload(); await p.waitForSelector('#list li'); await p.click('#settings'); await p.waitForTimeout(300);
    await spy(false);
    await p.check('#carnetOn'); await p.waitForTimeout(300);
    check('Options : autre serveur de tuiles, aucune demande', await p.evaluate(() => window.__req.length === 0));
    await p.close();
    await sw.evaluate(() => chrome.storage.local.remove('carnetTiles'));

    // --- le ménage des autorisations de sites ne touche pas au serveur de tuiles ; l'usine le retire ---
    const f = await ctx.newPage(); watch(f);
    await f.goto(`chrome-extension://${id}/popup.html`); await f.waitForSelector('#list li');
    const kept = await f.evaluate(async (o) => { chrome.permissions.getAll = async () => ({ origins: [o, 'https://photos.example.net/*'], permissions: [] }); return optionalOriginsGranted(); }, TILES);
    check('ménage des sites : le serveur de tuiles n’en fait pas partie', JSON.stringify(kept) === '["https://photos.example.net/*"]', JSON.stringify(kept));
    // releaseUnusedOrigins (à chaque ouverture de la popup) : seul le site inutilisé est retiré.
    const rel = await f.evaluate(async (o) => {
      await chrome.storage.local.set({ customAgencies: [{ id: 'custom-fill01', name: 'Remplie', url: 'https://fill.example.net/search', fill: { input: '#q', submit: '#go' } }] });
      const rm = [], realGetAll = chrome.permissions.getAll, realRemove = chrome.permissions.remove;
      chrome.permissions.getAll = async () => ({ origins: [o, 'https://fill.example.net/*', 'https://unused.example.com/*'], permissions: [] });
      chrome.permissions.remove = async (x) => { rm.push(...x.origins); return true; };
      await releaseUnusedOrigins();
      chrome.permissions.getAll = realGetAll; chrome.permissions.remove = realRemove;
      await chrome.storage.local.remove('customAgencies');
      return rm;
    }, TILES);
    check('releaseUnusedOrigins : retire seulement le site inutilisé (ni les tuiles, ni l’agence qui remplit)', JSON.stringify(rel) === '["https://unused.example.com/*"]', JSON.stringify(rel));
    const removed = [];
    await f.exposeFunction('__rec', (x) => removed.push(x));
    await f.evaluate(() => { chrome.permissions.remove = async (x) => { await window.__rec(x); return true; }; chrome.permissions.contains = async () => true; chrome.permissions.getAll = async () => ({ origins: ['https://tile.openstreetmap.org/*'], permissions: [] }); });
    await f.click('#settings'); await f.waitForTimeout(300);
    await f.click('#factoryBtn'); await f.waitForTimeout(300);
    const items = await f.evaluate(() => [...document.querySelectorAll('#factoryList li')].map((l) => l.textContent));
    check('usine : annoncé avec le carnet (accès à tile.openstreetmap.org nommé), pas compté avec les sites', items.some((x) => /carnet de photographes.*l'accès à tile\.openstreetmap\.org/.test(x)) && !items.some((x) => /autorisations de sites/.test(x)), JSON.stringify(items));
    if (await f.isVisible('#factoryWord')) await f.fill('#factoryWord', 'EFFACER');
    await Promise.all([f.waitForEvent('load').catch(() => {}), f.click('#factoryOk')]);
    await f.waitForTimeout(300);
    check('usine : l’autorisation du serveur de tuiles est retirée', removed.some((x) => (x.origins || []).includes(TILES)), JSON.stringify(removed));
    await ctx.close();
  }

  // --- démarrage du navigateur : règle effacée, puis remise au lancement suivant du même profil ---
  {
    const prof = fs.mkdtempSync(path.join(OUT, 'profile-'));
    const go = async () => {
      const ctx = await chromium.launchPersistentContext(prof, { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
      let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
      return { ctx, sw };
    };
    let { ctx, sw } = await go();
    await waitRule(sw);
    const gone = await sw.evaluate(async () => { await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [1] }); return (await chrome.declarativeNetRequest.getDynamicRules()).length; });
    await ctx.close();
    ({ ctx, sw } = await go());
    const again = await waitRule(sw);
    check('nouveau lancement du navigateur : la règle effacée est remise', gone === 0 && again.length === 1 && again[0].action.requestHeaders[0].value === REF, JSON.stringify({ gone, again }));
    await ctx.close();
    fs.rmSync(prof, { recursive: true, force: true });
  }

  // --- copie de test, autorisation accordée : l'en-tête sur le réseau ---
  {
    seen.length = 0;
    const { ctx, sw, id } = await launch(grantedCopy(), port);
    await waitRule(sw);
    check('copie de test : autorisations accordées (tuiles, et un site web comme un site d’agence)', await sw.evaluate((o) => chrome.permissions.contains({ origins: [o, 'https://www.example.org/*'] }), TILES));
    await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
    const c = await ctx.newPage(); watch(c);
    await c.goto(`chrome-extension://${id}/carnet.html`);
    await c.waitForSelector('#map .leaflet-tile-loaded', { timeout: 10000 }).catch(() => {});
    const ext = fromExt();
    check('réseau : tuiles de carnet.html avec Referer: https://tabulapix.com/', ext.length > 0 && ext.every((s) => s.referer === REF), JSON.stringify(ext.slice(0, 3)));
    check('autorisation accordée, tuiles chargées : pas de bouton', await c.evaluate(() => document.getElementById('tilesAllow').hidden));
    const web = async (tag) => {
      seen.length = 0;
      const w = await ctx.newPage();
      await w.goto(`https://www.example.org/page?${tag}`); await w.waitForTimeout(800); await w.close();
      return seen.filter((s) => s.url.startsWith('/web/'));
    };
    const plain = await web('a');
    check('réseau : une page web ordinaire n’a jamais le Referer de TabulaPix', plain.length === 1 && plain[0].referer !== REF, JSON.stringify(plain));
    // Témoin : sans initiatorDomains, la même page le recevrait (le relevé voit bien l'effet de la règle).
    await sw.evaluate((ref) => chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [1], addRules: [{ id: 1, priority: 1, condition: { requestDomains: ['tile.openstreetmap.org'], resourceTypes: ['image'] }, action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Referer', operation: 'set', value: ref }] } }] }), REF);
    const ctrl = await web('b');
    check('témoin : sans initiatorDomains, la page web l’aurait reçu', ctrl.length === 1 && ctrl[0].referer === REF, JSON.stringify(ctrl));
    await sw.evaluate(() => installCarnetRefererRule());
    const back = await web('c');
    check('règle reposée : la page web ne le reçoit plus', back.length === 1 && back[0].referer !== REF, JSON.stringify(back));
    // Autre serveur de tuiles choisi dans les Options : aucune règle.
    seen.length = 0;
    await sw.evaluate(() => chrome.storage.local.set({ carnetTiles: 'https://tiles.example.org/{z}/{x}/{y}.png' }));
    await c.waitForTimeout(1500);
    const other = seen.filter((s) => s.host === 'tiles.example.org');
    check('réseau : autre serveur de tuiles, pas de Referer ajouté', other.length > 0 && other.every((s) => s.referer !== REF), JSON.stringify(other.slice(0, 3)));
    await ctx.close();
  }
  srv.close();
  console.log('erreurs', JSON.stringify(errs));
})().catch((e) => { console.log('ÉCHEC', e.message); process.exit(1); });
