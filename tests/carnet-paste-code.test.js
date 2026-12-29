// « Sauvegarde et partage » des Réglages du carnet, comme celui des Options : [Exporter…] [Importer…] à parts égales
// (Importer… reconnaît aussi les .vcf), puis « Coller un code de partage ». Code de fiches → aperçu de
// l'import ; code d'agences → avis et « Ouvrir les agences » (code gardé en session, colonne ou fenêtre ouverte, qui le
// reprend comme s'il avait été collé dans sa recherche) ; autre texte → erreur.
const { PNG, launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => { await Carnet.create('phrase de test assez longue'); openBook(); await Carnet.save({ firstName: 'Ana', lastName: 'Lima', city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.84 }); people = Carnet.list(); render(); });
  await p.click('#setBtn'); await p.waitForSelector('#setPanel[open]', T);

  const lay = await p.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), e = r('exportBtn'), i = r('importBtn'), f = r('pasteCode');
    return { sameRow: Math.abs(e.top - i.top) < 1, equal: Math.abs(e.width - i.width) < 1, fieldFull: Math.abs(f.left - e.left) < 1 && Math.abs(f.right - i.right) < 1,
      vcard: Boolean(document.getElementById('vcardBtn')), label: document.querySelector('label[for="pasteCode"]').textContent, help: Boolean(document.querySelector('#setBackupT ~ .help')) || /propre phrase/.test(document.getElementById('setPanel').textContent) }; });
  check('[Exporter…] [Importer…] à parts égales sur une ligne', lay.sameRow && lay.equal, JSON.stringify(lay));
  check('plus de bouton .vcf à part ; le champ en pleine largeur', !lay.vcard && lay.fieldFull, JSON.stringify(lay));
  check('« Coller un code de partage » ; plus de ligne d’aide « Le fichier est chiffré par sa propre phrase secrète. »', lay.label === 'Coller un code de partage' && lay.help === false, JSON.stringify(lay));

  // Autre texte : erreur dans le style de la fenêtre (rien pendant la frappe, dit à Entrée).
  await p.fill('#pasteCode', 'bonjour');
  check('pendant la frappe : rien', (await p.textContent('#pasteMsg')) === '');
  await p.press('#pasteCode', 'Enter');
  await p.waitForFunction(() => document.getElementById('pasteMsg').textContent, null, T);
  check('texte quelconque : « Ce n’est pas un code de partage TabulaPix : recopiez-le en entier. » (erreur)', await p.evaluate(() => { const m = document.getElementById('pasteMsg'); return m.textContent === 'Ce n\'est pas un code de partage TabulaPix : recopiez-le en entier.' && m.classList.contains('err'); }), await p.textContent('#pasteMsg'));
  await p.fill('#pasteCode', 'TabulaPix-carnet:1:AAAA');
  await p.waitForFunction(() => /abîmé/.test(document.getElementById('pasteMsg').textContent), null, T);
  check('code de fiches tronqué : « incomplet ou abîmé », champ vidé', (await p.inputValue('#pasteCode')) === '');

  // Code de fiches → aperçu de l'import (Ajouter seulement), panneau refermé.
  const code = await p.evaluate(async () => (await buildCarnetCode(Carnet.list().map((x) => x.id), null)).code);
  await p.fill('#pasteCode', code);
  await p.waitForSelector('#importDialog[open] #imPreview:not([hidden])', T);
  check('code de fiches : aperçu de l’import, Réglages refermés, sans « Remplacer »', !(await p.evaluate(() => document.getElementById('setPanel').open)) && !(await p.isVisible('#imReplace')));
  await p.click('#imCancel');

  // Code d'agences → avis, lien, code en session ; la colonne est ouverte dans le clic.
  const agency = await p.evaluate(async () => (await buildShareCode({ agencyIds: [AGENCIES[0].id] })).code);

  // Champ de recherche du carnet : le même avis et le même lien, dans l'en-tête de la liste (même traitement).
  await p.fill('#where', agency);
  await p.waitForSelector('#bookAgencies:not([hidden])', T);
  check('recherche du carnet : « Ce code contient des agences. Ouvrir les agences » dans l’en-tête, champ vidé', (await p.textContent('#bookAgencies')).replace(/\s+/g, ' ').trim() === 'Ce code contient des agences. Ouvrir les agences'
    && await p.evaluate(() => document.getElementById('listTop').contains(document.getElementById('bookAgencies'))) && (await p.inputValue('#where')) === '');
  // Vraie colonne : elle s'ouvre, reprend le code, et le mode retenu (fenêtre) ne change pas : ce n'est pas un choix de l'utilisateur.
  await sw.evaluate(() => chrome.storage.local.set({ preferredMode: 'popup' }));
  await p.click('#bookAgenciesOpen');
  await waitStorage(sw, 'agencyPendingCode', (v) => v === undefined, { area: 'session' });
  const sp = await sw.evaluate(async () => { let n = 0; for (let i = 0; i < 100 && (n = (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length) !== 1; i++) await new Promise((r) => setTimeout(r, 50)); return { n, mode: (await chrome.storage.local.get('preferredMode')).preferredMode }; });
  check('« Ouvrir les agences » : la colonne s’ouvre et reprend le code, le mode retenu reste « fenêtre »', sp.n === 1 && sp.mode === 'popup', JSON.stringify(sp));
  await p.evaluate(async () => { const w = await chrome.windows.getCurrent(); await chrome.sidePanel.close({ windowId: w.id }); });
  await sw.evaluate(async () => { for (let i = 0; i < 40 && (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length; i++) await new Promise((r) => setTimeout(r, 50)); });

  await p.click('#setBtn'); await p.waitForSelector('#setPanel[open]', T);
  await p.evaluate(() => { window.__sp = []; const open = (o) => { window.__sp.push(o); return Promise.resolve(); }; try { chrome.sidePanel.open = open; } catch (_) {} if (chrome.sidePanel.open !== open) Object.defineProperty(chrome.sidePanel, 'open', { value: open, configurable: true }); });
  await p.fill('#pasteCode', agency);
  await p.waitForSelector('#pasteAgencies:not([hidden])', T);
  check('code d’agences : « Ce code contient des agences. Ouvrir les agences »', (await p.textContent('#pasteAgencies')).replace(/\s+/g, ' ').trim() === 'Ce code contient des agences. Ouvrir les agences' && (await p.inputValue('#pasteCode')) === '');
  await p.click('#pasteAgenciesOpen');
  const pend = await waitStorage(sw, 'agencyPendingCode', (v) => v && v.code, { area: 'session' });
  check('« Ouvrir les agences » : code gardé en session, colonne demandée pour cette fenêtre', pend.code === agency && Date.now() - pend.at < 60000 && (await p.evaluate(() => window.__sp.length === 1 && typeof window.__sp[0].windowId === 'number')), JSON.stringify(await p.evaluate(() => window.__sp)));
  await sw.evaluate(() => chrome.storage.session.remove('agencyPendingCode'));

  // Colonne refusée : la fenêtre s'ouvre dans un onglet, reprend le code et montre l'import du code de partage.
  await p.evaluate(() => { const open = () => Promise.reject(new Error('non')); try { chrome.sidePanel.open = open; } catch (_) {} if (chrome.sidePanel.open !== open) Object.defineProperty(chrome.sidePanel, 'open', { value: open, configurable: true }); });
  await p.fill('#pasteCode', agency);
  await p.waitForSelector('#pasteAgencies:not([hidden])', T);
  const [tab] = await Promise.all([ctx.waitForEvent('page', T), p.click('#pasteAgenciesOpen')]);
  tab.on('pageerror', (e) => errs.push(e.message));
  await tab.waitForSelector('#importConfirm:not([hidden])', T);
  check('colonne refusée : la fenêtre dans un onglet, aperçu de l’import du code (comme collé dans sa recherche)', /popup\.html/.test(tab.url()) && await tab.evaluate(() => document.getElementById('editorView').classList.contains('share-code')));
  check('code repris une seule fois (clé retirée)', (await sw.evaluate(() => chrome.storage.session.get('agencyPendingCode'))).agencyPendingCode === undefined);

  // Fenêtre déjà ouverte : le code arrivé ensuite est repris aussi ; trop vieux, il est oublié.
  const q = await ctx.newPage(); q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(`chrome-extension://${id}/popup.html`); await q.waitForSelector('#list li', T);
  await sw.evaluate((c) => chrome.storage.session.set({ agencyPendingCode: { code: c, at: Date.now() - 11 * 60 * 1000 } }), agency);
  await waitStorage(sw, 'agencyPendingCode', (v) => v === undefined, { area: 'session' });
  check('code trop vieux : oublié, aucun écran d’import', await q.evaluate(() => document.getElementById('editorView').hidden));
  await sw.evaluate((c) => chrome.storage.session.set({ agencyPendingCode: { code: c, at: Date.now() } }), agency);
  await q.waitForSelector('#importConfirm:not([hidden])', T);
  check('fenêtre déjà ouverte : le code est repris (l’écran d’import est ouvert)', await q.isVisible('#importConfirm'));

  // EN
  await p.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await p.reload(); await p.waitForSelector('body:not(.locked)', T);
  await p.click('#setBtn'); await p.waitForSelector('#setPanel[open]', T);
  const en = await p.evaluate(() => [Boolean(document.querySelector('#setBackupT ~ .help')) || /own passphrase/.test(document.getElementById('setPanel').textContent), document.querySelector('label[for="pasteCode"]').textContent]);
  check('EN : no backup help line, “Paste a share code”', en[0] === false && en[1] === 'Paste a share code', JSON.stringify(en));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
