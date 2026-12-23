// Clé de session du carnet : après le déverrouillage, la clé tirée (32 octets, jamais la phrase) et son expiration
// sont gardées dans chrome.storage.session ; recharger dans le délai rouvre le carnet sans la phrase. Verrouiller,
// l'expiration, le délai « À la fermeture de l'onglet », l'effacement et la désactivation la retirent.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue';
const T = { timeout: 20000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1100, height: 800 } });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const sess = () => sw.evaluate(() => chrome.storage.session.get('carnetSessionKey').then((d) => d.carnetSessionKey || null));
  let c = await ctx.newPage(); c.on('pageerror', (e) => errs.push(e.message));
  const url = `chrome-extension://${id}/carnet.html`;
  const opened = async () => { await c.waitForFunction(() => !document.body.classList.contains('locked') || !document.getElementById('lockView').hidden, null, T); return c.evaluate(() => !document.body.classList.contains('locked') && Carnet.isUnlocked()); };
  await c.goto(url); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await c.evaluate(() => Carnet.save({ lastName: 'Durand', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] }));
  let s = await sess();
  const all = await sw.evaluate(() => chrome.storage.local.get(null));
  check('déverrouillé : clé de 32 octets, sel et expiration dans la mémoire de session (jamais la phrase)', s && atob(s.k).length === 32 && s.exp > Date.now() && !JSON.stringify(s).includes(PASS) && s.salt === all.carnet.kdf.salt, JSON.stringify(s));
  check('rien de la clé dans le stockage local', !JSON.stringify(all).includes(s.k));
  const fs = require('fs'), path = require('path');
  check('niveau d’accès par défaut (TRUSTED_CONTEXTS) : aucun setAccessLevel dans l’extension', fs.readdirSync(EXT).filter((f) => f.endsWith('.js')).every((f) => !fs.readFileSync(path.join(EXT, f), 'utf8').includes('setAccessLevel')));

  await c.reload();
  check('rechargement dans le délai : carnet ouvert sans la phrase, fiches là', await opened() && await c.evaluate(() => document.querySelectorAll('#people li.card').length === 1));
  // Une écriture après la reprise : même clé, l'enveloppe se rouvre.
  await c.evaluate(() => Carnet.save({ lastName: 'Martin', places: [] }));
  await c.reload();
  check('écriture après reprise puis rechargement : ouvert, deux fiches', await opened() && await c.evaluate(() => document.querySelectorAll('#people li.card').length === 2));

  // Verrouiller : la clé part ; recharger redemande la phrase.
  await c.click('#lockNow');
  check('Verrouiller : clé de session effacée', (await sess()) === null);
  await c.reload();
  check('après verrou, rechargement : la phrase est demandée', !(await opened()));
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);

  // Expiration : clé gardée mais expirée → la phrase est demandée, et la clé est effacée.
  await sw.evaluate(() => chrome.storage.session.get('carnetSessionKey').then((d) => chrome.storage.session.set({ carnetSessionKey: { ...d.carnetSessionKey, exp: Date.now() - 1000 } })));
  await c.reload();
  check('clé expirée : la phrase est demandée, la clé effacée', !(await opened()) && (await sess()) === null);
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  // Verrou d'inactivité (horloge avancée) : clé effacée.
  await c.evaluate(() => { const real = Date.now; Date.now = () => real() + 61 * 60000; try { Carnet.checkIdle(); } finally { Date.now = real; } });
  await c.waitForTimeout(200);
  check('verrou d’inactivité : clé effacée', (await sess()) === null);
  await c.waitForSelector('#lockView:not([hidden])', T);
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);

  // « À la fermeture de l'onglet » : rien n'est gardé.
  await sw.evaluate(() => chrome.storage.local.set({ carnetLockMinutes: 0 })); await c.waitForTimeout(300);
  check('délai « onglet » : clé effacée', (await sess()) === null);
  await c.evaluate(() => Carnet.touch()); await c.waitForTimeout(100);
  check('délai « onglet » : toujours rien après une action', (await sess()) === null);
  await c.reload();
  check('délai « onglet » : rechargement → la phrase est demandée', !(await opened()));
  await sw.evaluate(() => chrome.storage.local.set({ carnetLockMinutes: 60 }));
  await c.fill('#pass1', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);

  // Nouvelle phrase : la nouvelle clé remplace l'ancienne et rouvre le carnet.
  const old = (await sess()).k;
  await c.evaluate(() => Carnet.changePassphrase('phrase de test assez longue', 'une autre phrase assez longue'));
  s = await sess();
  check('nouvelle phrase : nouvelle clé gardée', s && s.k !== old);
  await c.reload();
  check('nouvelle phrase, rechargement : ouvert sans phrase', await opened());

  // Fermer un onglet du carnet quand un autre reste ouvert : la clé reste ; fermer le dernier : la clé part.
  const waitSess = async (want) => { for (let i = 0; i < 100 && ((await sess()) === null) !== want; i++) await new Promise((r) => setTimeout(r, 50)); return sess(); };
  const c2 = await ctx.newPage(); c2.on('pageerror', (e) => errs.push(e.message));
  await c2.goto(url); await c2.waitForSelector('body:not(.locked)', T);
  await c2.close(); await c.waitForTimeout(400);
  check('fermer un onglet du carnet quand un autre reste ouvert : clé gardée', (await sess()) !== null);
  const keep = await ctx.newPage(); // garde le navigateur ouvert
  await c.close();
  check('fermer le dernier onglet du carnet : clé effacée (carnet verrouillé)', (await waitSess(true)) === null);
  c = keep; c.on('pageerror', (e) => errs.push(e.message));
  await c.goto(url);
  check('rouvert après la fermeture : la phrase est demandée', !(await opened()));
  await c.fill('#pass1', 'une autre phrase assez longue'); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await c.reload();
  check('puis rechargement : toujours ouvert sans la phrase', await opened());

  // Code de fiches en attente (collé dans les Options) : plus vieux que 10 minutes, il est oublié sans rien ouvrir.
  await c.evaluate(() => chrome.storage.session.set({ carnetPendingCode: { code: 'TabulaPix-carnet:1:AAAAAAAAAAAA', at: Date.now() - 11 * 60000 } }));
  await c.waitForFunction(() => chrome.storage.session.get('carnetPendingCode').then((d) => d.carnetPendingCode === undefined), null, T);
  await c.waitForTimeout(200);
  check('code en attente trop vieux : retiré, aucun aperçu ni message', await c.evaluate(() => !document.getElementById('importDialog').open && !document.getElementById('bookMsg').textContent));
  await c.evaluate(() => chrome.storage.session.set({ carnetPendingCode: { code: 'TabulaPix-carnet:1:AAAAAAAAAAAA', at: Date.now() } }));
  await c.waitForFunction(() => document.getElementById('bookMsg').textContent, null, T);
  check('code en attente récent : lu (ici illisible, donc refusé avec un message)', await c.evaluate(() => /illisible|incomplet|abîmé/i.test(document.getElementById('bookMsg').textContent)), await c.textContent('#bookMsg'));

  // Une boîte ouverte ou une fiche en modification n'est jamais remplacée : le code attend sa fermeture.
  const pendingCode = () => c.evaluate(() => chrome.storage.session.get('carnetPendingCode').then((d) => d.carnetPendingCode));
  const fresh = () => c.evaluate(() => { showStatus(document.getElementById('bookMsg'), ''); showStatus(document.getElementById('setMsg'), ''); return chrome.storage.session.set({ carnetPendingCode: { code: 'TabulaPix-carnet:1:AAAAAAAAAAAA', at: Date.now() } }); });
  const settled = () => c.evaluate(() => new Promise((r) => setTimeout(r, 300))); // laisse passer l'écoute de la session (rien ne doit arriver)
  for (const [label, open, close] of [
    ['import en cours (fenêtre d’import)', () => c.evaluate(() => { showStep('ask'); document.getElementById('importDialog').showModal(); }), () => c.click('#imAskCancel')],
    ['Réglages du carnet ouverts', async () => { await c.click('#setBtn'); await c.waitForSelector('#setPanel[open]', T); }, () => c.click('#setClose')],
    ['fiche en modification', async () => { await c.click('#addBtn'); await c.waitForSelector('#personForm:not([hidden])', T); }, () => c.click('#pfCancel')],
  ]) {
    await open();
    await fresh(); await settled();
    const kept = await pendingCode();
    const quiet = await c.evaluate(() => !document.getElementById('bookMsg').textContent && !document.getElementById('setMsg').textContent && document.querySelectorAll('dialog[open]').length <= 1);
    check(`code collé pendant : ${label} : gardé en attente, rien ne s’ouvre par-dessus`, Boolean(kept) && quiet, JSON.stringify(kept));
    await close();
    await c.waitForFunction(() => chrome.storage.session.get('carnetPendingCode').then((d) => d.carnetPendingCode === undefined), null, T);
    await c.waitForFunction(() => document.getElementById('bookMsg').textContent, null, T);
    check(`${label} refermé : le code est repris`, await c.evaluate(() => /incomplet|abîmé/i.test(document.getElementById('bookMsg').textContent)), await c.textContent('#bookMsg'));
  }

  // Désactivé dans les Options : clé effacée.
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: false })); await c.waitForTimeout(300);
  check('carnet désactivé : clé effacée', (await sess()) === null);
  const PENDING = ['carnetPendingCode', 'carnetPendingEnvelope', 'agencyPendingCode'];
  const noPending = () => sw.evaluate((keys) => (async () => { for (let i = 0; i < 100; i++) { if (!Object.keys(await chrome.storage.session.get(keys)).length) return true; await new Promise((r) => setTimeout(r, 50)); } return false; })(), PENDING);
  const setPending = () => sw.evaluate(() => chrome.storage.session.set({ carnetPendingCode: { code: 'TabulaPix-carnet:1:AAAAAAAAAAAA', at: Date.now() }, carnetPendingEnvelope: { v: 2 }, agencyPendingCode: { code: 'x', at: Date.now() } }));
  await setPending();
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: true })); await c.waitForTimeout(300);
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: false }));
  check('carnet désactivé : code, enveloppe et code d’agences en attente retirés', await noPending());
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: true })); await c.waitForTimeout(500);
  await c.waitForSelector('#lockView:not([hidden])', T);
  check('réactivé : la phrase est demandée', !(await opened()));
  await c.fill('#pass1', 'une autre phrase assez longue'); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  // Effacé : clé effacée.
  await setPending();
  await sw.evaluate(() => chrome.storage.local.remove('carnet')); await c.waitForTimeout(300);
  check('carnet effacé ailleurs : clé effacée', (await sess()) === null);
  check('carnet effacé : code, enveloppe et code d’agences en attente retirés', await noPending());
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
