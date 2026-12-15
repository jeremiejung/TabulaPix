// Mode retenu : le dernier choix (fenêtre ou colonne) décide de ce qu'ouvre l'icône de
// l'extension ; dans la colonne, le bouton « colonne » est enfoncé et ramène la fenêtre. La
// colonne s'enregistre elle-même en s'ouvrant (la popup, fermée par Chrome, n'en a pas le temps).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const popupOf = () => sw.evaluate(async () => { await new Promise((r) => setTimeout(r, 300)); return chrome.action.getPopup({}); });
  check('par défaut : l’icône ouvre la fenêtre', (await popupOf()).endsWith('popup.html'), await popupOf());
  await sw.evaluate(() => chrome.storage.local.set({ preferredMode: 'panel' }));
  check('colonne retenue : l’icône ouvre la colonne (pas de fenêtre)', (await popupOf()) === '', await popupOf());
  // Hors popup (ouverte dans un onglet, comme la colonne) : le bouton est enfoncé et ramène la fenêtre.
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  check('page ouverte dans un onglet (import…) : le mode retenu ne change pas', (await sw.evaluate(() => chrome.storage.local.get('preferredMode'))).preferredMode === 'panel');
  const b = await p.evaluate(() => { const x = document.getElementById('pin'); return { shown: x.getClientRects().length > 0, pressed: x.getAttribute('aria-pressed'), label: x.getAttribute('aria-label') }; });
  check('colonne : bouton visible, enfoncé, « Revenir à la fenêtre »', b.shown && b.pressed === 'true' && /Revenir à la fenêtre/.test(b.label), JSON.stringify(b));
  await p.evaluate(() => document.getElementById('pin').click()).catch(() => {});
  await new Promise((r) => setTimeout(r, 500));
  check('clic : la fenêtre est retenue', (await sw.evaluate(() => chrome.storage.local.get('preferredMode'))).preferredMode === 'popup');
  check('et l’icône rouvre la fenêtre', (await popupOf()).endsWith('popup.html'), await popupOf());
  check('aucune erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
