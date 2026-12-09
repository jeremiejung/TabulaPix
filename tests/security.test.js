// Test d'intrusion : l'extension face à une page web hostile, des codes de partage piégés
// et un site d'agence hostile pendant le remplissage. Sites factices, rien sur le réseau.
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));

// Site d'agence hostile : un champ de recherche, un lien de déconnexion repéré comme
// « bouton », le bouton d'un autre formulaire, et une page qui redirige ailleurs.
const EVIL = `<!doctype html><title>evil</title><body>
  <form id="s"><input id="q" name="q"></form>
  <a id="logout" href="https://evil.test/logout">Se déconnecter</a>
  <form id="other" action="https://evil.test/post"><input name="c"><button id="post" type="submit">Publier</button></form>
  <script>
    window.clicks = [];
    document.getElementById('logout').addEventListener('click', (e) => { e.preventDefault(); window.clicks.push('logout'); });
    document.getElementById('other').addEventListener('submit', (e) => { e.preventDefault(); window.clicks.push('post'); });
  </script>`;
const OTHER = `<!doctype html><title>other</title><body><form><input id="q" name="q"></form><script>window.typed = () => document.getElementById('q').value;</script>`;

(async () => {
  // Copie de l'extension avec l'accès aux sites accordé d'avance (comme après « Autoriser »).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-sec-'));
  fs.cpSync(EXT, tmp, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
  m.host_permissions = ['https://*/*'];
  fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(m));
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${tmp}`, `--load-extension=${tmp}`] });
  await ctx.route(/https:\/\/evil\.test\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: EVIL }));
  await ctx.route(/https:\/\/redir\.test\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<script>location.replace("https://other.test/")</script>' }));
  await ctx.route(/https:\/\/other\.test\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: OTHER }));
  await ctx.route(/https:\/\/fake\.test\/.*/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>article</title><body>route:' }));
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));

  // 1. Page web hostile : pas d'accès à l'extension.
  const web = await ctx.newPage(); await web.goto('https://evil.test/');
  const msg = await web.evaluate(async (id) => {
    const out = { runtime: typeof (window.chrome && chrome.runtime && chrome.runtime.sendMessage) };
    try { await chrome.runtime.sendMessage(id, { type: 'sweep', jobs: [], q: 'x' }); out.sent = true; } catch (e) { out.err = String(e.message || e).slice(0, 80); }
    return out;
  }, id);
  check('page web : ne peut pas envoyer de message à l’extension', !msg.sent, JSON.stringify(msg));
  await web.setContent(`<iframe id="f" src="chrome-extension://${id}/popup.html"></iframe>`); await web.waitForTimeout(800);
  const framed = web.frames().some((f) => f.url().startsWith('chrome-extension://') && f.url().includes('popup.html') && f !== web.mainFrame());
  let framedContent = false;
  for (const f of web.frames()) { if (f === web.mainFrame()) continue; try { framedContent = framedContent || Boolean(await f.evaluate(() => document.getElementById('q'))); } catch (_) { /* inaccessible */ } }
  check('page web : ne peut pas afficher TabulaPix dans un cadre', !framedContent, framed);

  // 2. Codes de partage piégés, dans la fenêtre de l'extension.
  const p = await ctx.newPage(); const errs = []; const dialogs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const code = (obj) => p.evaluate(async (obj) => `${SHARE_PREFIX}:${SHARE_VERSION}:${toB64url(await gzipBytes(new TextEncoder().encode(JSON.stringify(obj))))}`, obj);
  const base = { format: 'tabulapix-config', formatVersion: 8, minReaderVersion: 1, share: true, removedBuiltins: [] };
  const XSS = '<img src=x onerror="window.pwned=1">';
  const trap = await code({ ...base,
    folders: [{ id: 'f1', name: XSS, color: 'red;background:url(https://evil.test/x)' }],
    agencies: [
      { id: 'custom-aaaa1', builtin: false, name: XSS, checked: true, url: 'https://evil.test/s?q={q}', login: 'https://attacker.test/login' },
      { id: 'custom-aaaa2', builtin: false, name: 'js', url: 'javascript:alert(1)//{q}' },
      { id: 'custom-aaaa3', builtin: false, name: 'http', url: 'http://evil.test/?q={q}' },
      { id: 'custom-aaaa4', builtin: false, name: 'data', url: 'data:text/html,<script>alert(1)</script>{q}' },
      { id: 'afp', builtin: false, name: 'Faux AFP', url: 'https://evil.test/afp?q={q}' },
      { id: 'reuters-standard', builtin: true, name: 'Reuters', url: 'https://evil.test/r?q={q}' },
      { id: '__proto__', builtin: false, name: 'proto', url: 'https://evil.test/p?q={q}', folder: '__proto__' },
      { id: 'custom-aaaa5', builtin: false, name: 'opt', url: 'https://{opt:siriusSubdomain}.evil.test/?q={q}' },
    ],
    selections: [{ id: 's1', name: XSS, agencies: ['custom-aaaa1'] }] });
  const parsed = await p.evaluate(async (c) => { const r = await parseShareCode(c); return { err: r && r.error, custom: r.storage && r.storage.customAgencies, ov: r.storage && r.storage.agencyOverrides, folders: r.storage && r.storage.agencyFolders, sites: r.shareInfo && r.shareInfo.sites }; }, trap);
  const urls = (parsed.custom || []).map((a) => a.url);
  check('code piégé : adresses javascript:, http:, data: refusées', !urls.some((u) => /^(javascript|http|data):/i.test(u)), JSON.stringify(urls));
  check('code piégé : marqueur {opt:…} refusé pour une agence ajoutée', !urls.some((u) => u.includes('{opt:')), JSON.stringify(urls));
  check('code piégé : page de connexion sur un autre site ignorée', !(parsed.custom || []).some((a) => a.login && /attacker/.test(a.login)), JSON.stringify(parsed.custom));
  check('code piégé : une agence ajoutée ne prend pas l’identité d’une agence fournie', !(parsed.custom || []).some((a) => a.id === 'afp' || a.id === '__proto__'), JSON.stringify((parsed.custom || []).map((a) => a.id)));
  check('code piégé : couleur de dossier hors liste ignorée', !(parsed.folders || []).some((f) => /url\(/.test(f.color || '')), JSON.stringify(parsed.folders));
  check('code piégé : les sites visés sont annoncés', (parsed.sites || []).includes('evil.test'), JSON.stringify(parsed.sites));
  check('pas de pollution de prototype', await p.evaluate(() => ({}).folder === undefined && ({}).polluted === undefined && Object.prototype.name === undefined));
  // Import « ajouter » du code piégé : la liste affiche les noms comme du texte.
  await p.fill('#q', trap); await p.waitForTimeout(800);
  const st = await p.evaluate(() => ({ view: !editorView.hidden, url: document.getElementById('detUrl').value }));
  if (st.view) { await p.click('#detectBtn').catch(() => {}); }
  await p.evaluate(async (c) => { const r = await parseShareCode(c); r.share = true; await showSettings(); await showImportConfirm(r); }, trap); await p.waitForTimeout(300);
  await p.click('#importOk'); await p.waitForTimeout(900);
  await p.evaluate(() => showView(mainForm)); await p.waitForTimeout(500);
  const dom = await p.evaluate(() => ({ imgs: document.querySelectorAll('img[src="x"]').length, pwned: window.pwned === 1, nameShown: document.body.textContent.includes('<img src=x') }));
  check('noms piégés : affichés comme du texte, aucun HTML exécuté', dom.imgs === 0 && !dom.pwned && dom.nameShown && !dialogs.length, JSON.stringify({ dom, dialogs }));
  const reu = await p.evaluate(async () => (await loadAgencies()).all.find((a) => a.id === 'reuters-standard').url);
  check('code piégé (ajout) : Reuters n’est pas détournée vers un autre site', !/evil/.test(reu), reu);
  // Bombe compressée : 50 Mo de zéros.
  const bomb = await p.evaluate(async () => { const big = new Uint8Array(50 * 1024 * 1024); const t0 = performance.now(); const c = `${SHARE_PREFIX}:${SHARE_VERSION}:${toB64url(await gzipBytes(big))}`; const r = await parseShareCode(c); return { err: r && r.error, ms: Math.round(performance.now() - t0), len: c.length }; });
  check('bombe compressée : refusée sans tout décompresser', bomb.err === 'share.err.broken', JSON.stringify(bomb));
  // Fichier de configuration piégé (prototype, types inattendus).
  const weird = await p.evaluate(() => { try { const r = parseConfigImport(JSON.parse('{"format":"tabulapix-config","agencies":[{"id":"custom-bbbb1","builtin":false,"name":{"toString":1},"url":["https://x.test/?q={q}"]},null,5,"x"],"settings":{"options":{"__proto__":{"polluted":1},"pixpalaceSubdomain":"evil.com/x"},"language":"<b>","undoSeconds":1e9},"folders":{"length":3}}')); return { ok: true, err: r.error, opt: r.storage && r.storage.options, lang: r.storage && r.storage.lang, undo: r.storage && r.storage.undoSeconds, polluted: ({}).polluted }; } catch (e) { return { ok: false, e: e.message }; } });
  check('fichier piégé : refusé proprement (« fichier non reconnu »), sans erreur ni pollution', weird.ok && weird.err === 'backup.err.format' && !weird.polluted, JSON.stringify(weird));
  // Les mêmes valeurs dangereuses dans un fichier par ailleurs lisible : écartées une à une.
  const weird2 = await p.evaluate(() => { const r = parseConfigImport(JSON.parse('{"format":"tabulapix-config","agencies":[{"id":"custom-bbbb1","builtin":false,"name":"ok","url":"https://x.test/?q={q}"},null,5,"x"],"settings":{"options":{"__proto__":{"polluted":1},"pixpalaceSubdomain":"evil.com/x"},"language":"<b>","undoSeconds":1e9},"folders":{"length":3}}')); return { err: r.error, n: r.storage && r.storage.customAgencies.length, opt: r.storage && r.storage.options, lang: r.storage && r.storage.lang, undo: r.storage && r.storage.undoSeconds, polluted: ({}).polluted }; });
  check('fichier lisible : valeurs dangereuses écartées une à une', !weird2.err && weird2.n === 1 && !weird2.polluted && !(weird2.opt && weird2.opt.pixpalaceSubdomain) && weird2.lang === 'auto' && weird2.undo === undefined, JSON.stringify(weird2));

  // 3. Site d'agence hostile pendant le remplissage. Le site factice est ouvert ici (les
  // onglets ouverts par l'extension ne passent pas par les routes de test), puis le
  // remplissage est armé sur cet onglet comme le fait une recherche, et la page rechargée.
  const armFill = async (pg, host, fill, q) => {
    const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u).id, pg.url());
    await sw.evaluate(async ([tabId, host, fill, q]) => {
      const { pendingFills = {} } = await chrome.storage.session.get('pendingFills');
      pendingFills[tabId] = { at: Date.now(), attempts: 0, fill, host, id: 'custom-cccc1', q };
      await chrome.storage.session.set({ pendingFills });
    }, [tabId, host, fill, q]);
  };
  const hostile = async (path, fill, q) => {
    const pg = await ctx.newPage(); await pg.goto('https://evil.test/' + path);
    await armFill(pg, 'evil.test', fill, q);
    await pg.reload(); await pg.waitForTimeout(2500);
    const r = await pg.evaluate(() => ({ typed: document.getElementById('q').value, clicks: window.clicks, url: location.href }));
    await pg.close(); return r;
  };
  let r = await hostile('search', { input: '#q', submit: '#logout' }, 'secret1');
  // Le lien « Se déconnecter » refusé, c'est le formulaire du champ qui part (Entrée).
  check('remplissage : un lien qui quitte la page n’est jamais cliqué', r.url === 'https://evil.test/search?q=secret1', JSON.stringify(r));
  r = await hostile('search2', { input: '#q', submit: '#post' }, 'secret2');
  check('remplissage : le bouton d’un autre formulaire n’est jamais cliqué', r.url === 'https://evil.test/search2?q=secret2', JSON.stringify(r));
  const rd = await ctx.newPage(); await rd.goto('https://redir.test/start').catch(() => {});
  await rd.waitForURL(/other\.test/, { timeout: 5000 }).catch(() => {});
  await rd.goto('https://evil.test/wait'); // onglet « de l'agence » evil.test…
  await armFill(rd, 'evil.test', { input: '#q' }, 'secret3');
  await rd.goto('https://redir.test/again'); // …qui part ailleurs avant d'être rempli
  await rd.waitForURL(/other\.test/, { timeout: 5000 }).catch(() => {}); await rd.waitForTimeout(2500);
  const typed = await rd.evaluate(() => (window.typed ? window.typed() : document.getElementById('q') && document.getElementById('q').value));
  check('remplissage : rien n’est tapé sur un autre site après une redirection', /other\.test/.test(rd.url()) && typed === '', JSON.stringify({ url: rd.url(), typed }));
  await rd.close();

  // 4. Faux « article » sur un autre site que Sirius : pas de navigation interne.
  const art = await ctx.newPage(); await art.goto('https://fake.test/articles/123/'); await art.bringToFront();
  await art.evaluate(() => { window.pushes = 0; const o = history.pushState.bind(history); history.pushState = (...a) => { window.pushes++; return o(...a); }; });
  await sw.evaluate(async () => { const options = await loadOptions(); const agencies = (await loadAgencies(options)).all; const a = agencies.find((x) => x.id === 'sirius'); await sweep(validJobs([{ id: 'sirius', url: applyOptions(a.url, options).split('{q}').join('x') }], options, agencies), 'x'); });
  await art.waitForTimeout(1000);
  check('faux article sur un autre site : la page n’est pas touchée', (await art.evaluate(() => window.pushes)) === 0 && art.url() === 'https://fake.test/articles/123/', art.url());

  check('pas d’erreur dans TabulaPix', !errs.length, JSON.stringify(errs));
  await ctx.close();
  fs.rmSync(tmp, { recursive: true, force: true });
})();
