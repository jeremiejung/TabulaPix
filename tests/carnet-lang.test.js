// Langue changée dans les Options pendant que le carnet est ouvert : l'onglet suit sans se recharger (titre de la page,
// écran du verrou, liste), et une fenêtre occupée par une écriture ne se ferme pas avec Échap.
const { check, launch, routeTiles } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue';
const T = { timeout: 20000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1100, height: 800 } });
  await routeTiles(ctx);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const c = await ctx.newPage(); c.on('pageerror', (e) => errs.push(e.message));
  await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.evaluate(() => { window.__same = true; }); // disparaît si la page se recharge
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await c.waitForFunction(() => document.getElementById('lockTitle').textContent === 'Create the address book', null, T);
  check('verrou : titre en anglais sans rechargement', await c.evaluate(() => window.__same === true && document.title === 'Photographers'));
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', T);
  await c.evaluate(() => Carnet.save({ lastName: 'Durand', places: [] }).then(() => { people = Carnet.list(); render(); }));
  check('liste en anglais', /1 entry/.test(await c.textContent('#listTitle')), await c.textContent('#listTitle'));
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr' }));
  await c.waitForFunction(() => /1 fiche/.test(document.getElementById('listTitle').textContent), null, T);
  check('retour au français : liste et titre suivent', await c.evaluate(() => window.__same === true && document.title === 'Photographes'));

  // Fenêtre occupée (écriture en cours) : Échap ne la ferme pas ; libérée, Échap la ferme.
  const dlg = await c.evaluate(() => { const d = document.getElementById('vcardDialog'); d.showModal(); busyDialog(d, true); return d.open; });
  await c.keyboard.press('Escape'); await c.waitForTimeout(150);
  check('fenêtre occupée : Échap sans effet', dlg && await c.evaluate(() => document.getElementById('vcardDialog').open));
  await c.evaluate(() => busyDialog(document.getElementById('vcardDialog'), false));
  await c.keyboard.press('Escape');
  await c.waitForFunction(() => !document.getElementById('vcardDialog').open, null, T);
  check('fenêtre libérée : Échap la ferme', await c.evaluate(() => !document.getElementById('vcardDialog').open));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
