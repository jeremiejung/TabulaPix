// Export par les Options d'un carnet qui contient les fiches de la rédaction, délai « À la fermeture de l'onglet » (aucune
// clé de session) : « Garder la phrase secrète du carnet » demande la phrase actuelle du carnet, qui l'ouvre pour en
// retirer les fiches de la rédaction ; « Exporter d'abord » (configuration d'usine) fait de même. Une phrase fausse se
// dit « Phrase secrète incorrecte », jamais « carnet verrouillé » ; le fichier s'ouvre avec la phrase du carnet et ne
// contient que les fiches personnelles.
const { check, PNG, launch } = require('./helpers');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase du carnet assez longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 900, height: 900 }, acceptDownloads: true });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetLockMinutes: 0,
    redactionEnabled: true, redactionTrust: { newsroomId: 'nr-test', name: 'Service photo — Exemple', keys: [], revoked: [], lastVersion: 1, mode: 'linked' } })));
  const errs = [];
  const watch = (pg) => pg.on('pageerror', (e) => errs.push(e.message));
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));
  const sessionKey = () => sw.evaluate(() => chrome.storage.session.get('carnetSessionKey').then((d) => d.carnetSessionKey));

  // Carnet personnel (une fiche), puis la partie Carnet de la rédaction appliquée (une fiche de la rédaction).
  const c = await ctx.newPage(); watch(c);
  await c.goto(`chrome-extension://${id}/carnet.html`);
  await c.waitForFunction(() => typeof Carnet !== 'undefined');
  const applied = await c.evaluate(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein' });
    const key = redactionNewReadKey();
    const envelope = await redactionSealBook({ people: [{ id: 'R1', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' }] }, key);
    const r = await Carnet.applyRedaction({ newsroomId: 'nr-test', version: 1, envelope }, key);
    return { ok: r.ok, list: Carnet.list().map((x) => x.lastName + (x.redaction ? ' (rédaction)' : '')).sort() };
  }, PASS);
  check('préparation : une fiche personnelle et une fiche de la rédaction, carnet marqué redaction, aucune clé de session (fermeture de l’onglet)',
    applied.ok && JSON.stringify(applied.list) === JSON.stringify(['Vasseur (rédaction)', 'Zylberstein']) && (await all()).carnet.redaction === true && (await sessionKey()) === undefined,
    JSON.stringify(applied));

  const p = await ctx.newPage(); watch(p);
  const openSettings = async () => { await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li', T); await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])', T); };
  const opens = (env) => c.evaluate(async ([e, pass]) => { try { const d = await openCarnet(e, pass); return { people: d.people.map((x) => x.lastName), meta: 'meta' in d, sources: d.people.map((x) => x.source || '') }; } catch (x) { return { err: x.message }; } }, [env, PASS]);

  // --- Exporter, carnet coché, « Garder la phrase secrète du carnet » ---
  await openSettings();
  await p.click('#exportBtn');
  await p.waitForSelector('#exportBox:not([hidden])', T);
  await p.click('#exportOk');
  await p.waitForSelector('#exportDialog[open]', T);
  check('garder la phrase, sans clé de session, fiches de la rédaction : la phrase actuelle du carnet est demandée (focus dedans)', await p.isChecked('#exMode-keep')
    && await p.isVisible('#exCurrent') && !(await p.isVisible('#exPass')) && await p.evaluate(() => document.activeElement.id === 'exCurrent'));
  await p.click('#exGo');
  check('phrase actuelle vide : dit, la fenêtre reste ouverte', /Saisissez la phrase secrète actuelle du carnet/.test(await p.textContent('#exMsg')) && await p.evaluate(() => document.getElementById('exportDialog').open));
  await p.fill('#exCurrent', 'pas la bonne phrase du tout');
  await p.click('#exGo');
  await p.waitForFunction(() => document.getElementById('exMsg').textContent !== '' && !/Saisissez/.test(document.getElementById('exMsg').textContent), null, T);
  check('phrase fausse : « Phrase secrète incorrecte », jamais « carnet verrouillé » ; rien n’est téléchargé', /incorrecte/i.test(await p.textContent('#exMsg'))
    && !/verrouill|Ouvrez d'abord/i.test(await p.textContent('#exMsg')) && await p.evaluate(() => document.getElementById('exportDialog').open), await p.textContent('#exMsg'));
  await p.fill('#exCurrent', PASS);
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  const file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const o1 = await opens(file.carnet.envelope);
  check('export : le carnet du fichier s’ouvre avec la phrase du carnet, sans la fiche de la rédaction ni métadonnées', JSON.stringify(o1.people) === '["Zylberstein"]' && o1.meta === false
    && !JSON.stringify(file).includes(PASS) && !JSON.stringify(file).includes('Vasseur'), JSON.stringify(o1));
  check('export : « Configuration exportée », le carnet enregistré inchangé (toujours avec la fiche de la rédaction)', /Configuration exportée/.test(await p.textContent('#backupMsg'))
    && (await all()).carnet.redaction === true && (await sessionKey()) === undefined, await p.textContent('#backupMsg'));

  // --- « Exporter d'abord » (configuration d'usine) : la même fenêtre, puis le message sous la configuration d'usine ---
  await p.click('#factoryBtn');
  await p.waitForSelector('#factoryExport:visible', T);
  await p.click('#factoryExport');
  await p.waitForSelector('#exportDialog[open]', T);
  check('« Exporter d’abord » : la phrase actuelle du carnet est demandée (pas de « carnet verrouillé » sans fichier)', await p.isVisible('#exCurrent') && await p.isChecked('#exMode-keep'));
  await p.fill('#exCurrent', PASS);
  const [dl2] = await Promise.all([p.waitForEvent('download', T), p.click('#exGo')]);
  const file2 = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
  const o2 = await opens(file2.carnet.envelope);
  await p.waitForFunction(() => /Configuration exportée/.test(document.getElementById('factoryMsg').textContent), null, T);
  check('« Exporter d’abord » : tout le fichier (agences comprises), carnet sans la fiche de la rédaction, message sous la configuration d’usine',
    JSON.stringify(o2.people) === '["Zylberstein"]' && Array.isArray(file2.agencies) && file2.agencies.length > 0 && file2.contains.includes('carnet'), JSON.stringify(o2));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack || e); process.exit(1); });
