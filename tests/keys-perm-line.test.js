// Clavier dans la liste (↑ / ↓, ← / →) et ligne « à autoriser » qu'on peut masquer.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 360, height: 800 });
  const open = async () => { await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li'); await p.evaluate(() => document.documentElement.classList.add('panel')); await p.waitForTimeout(300); };
  await open();
  const focused = () => p.evaluate(() => { const a = document.activeElement; return a.matches('.folder-box') ? 'dossier:' + a.closest('li.group').dataset.folder : a.value || a.id; });
  await p.focus('li.group[data-folder="tp-actu"] .folder-box');
  await p.keyboard.press('ArrowDown'); check('↓ : première agence du dossier', (await focused()) === 'reuters', await focused());
  await p.keyboard.press('ArrowDown'); check('↓ : la suivante', (await focused()) === 'afp', await focused());
  await p.keyboard.press('ArrowUp'); check('↑ : la précédente', (await focused()) === 'reuters', await focused());
  await p.keyboard.press('ArrowLeft'); check('← depuis une agence : son dossier', (await focused()) === 'dossier:tp-actu', await focused());
  await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(300);
  check('← sur un dossier : replié', await p.evaluate(() => document.querySelector('li.group[data-folder="tp-actu"]').classList.contains('collapsed')));
  await p.keyboard.press('ArrowDown'); check('↓ saute les agences d’un dossier replié', (await focused()) === 'dossier:tp-reportage', await focused());
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
  check('→ : déplié', await p.evaluate(() => !document.querySelector('li.group[data-folder="tp-actu"]').classList.contains('collapsed')));
  await p.keyboard.press('End'); check('Fin : dernière case visible', (await focused()) === 'dossier:tp-moteurs', await focused());

  // Ligne des autorisations
  const line = () => p.evaluate(() => ({ shown: !document.getElementById('permBanner').hidden, text: document.getElementById('permText').textContent, oldBanner: !!document.querySelector('.perm-banner') }));
  await p.check('.agency-box[value="abacapress"]'); await p.waitForTimeout(400);
  let l = await line(); check('une agence à autoriser : le bandeau, avec sa croix', l.shown && /Abacapress/.test(l.text) && !l.oldBanner && true, JSON.stringify(l));
  await p.screenshot({ path: `${OUT}/perm-line.png`, clip: { x: 0, y: 0, width: 360, height: 300 } });
  await p.click('#permHide'); await p.waitForTimeout(500);
  check('× : masquée', !(await line()).shown);
  await open(); check('rouverte : toujours masquée', !(await line()).shown);
  await p.check('.agency-box[value="bloomberg"]'); await p.waitForTimeout(400);
  l = await line(); check('une autre agence à autoriser : la ligne revient', l.shown && /2 agences/.test(l.text), JSON.stringify(l));
  await p.click('#permHide'); await p.waitForTimeout(500);
  await p.evaluate(() => { chrome.runtime.sendMessage = async () => ({ ok: true }); });
  await p.fill('#q', 'test'); await p.press('#q', 'Enter'); await p.waitForTimeout(500);
  l = await line(); check('recherche qui les saute : la ligne les nomme', l.shown && /Non cherchées.*Abacapress.*Bloomberg/.test(l.text), JSON.stringify(l));
  check('pas d’autre message sous le bouton', await p.evaluate(() => msg.textContent === ''));
  await p.screenshot({ path: `${OUT}/perm-line-skipped.png`, clip: { x: 0, y: 0, width: 360, height: 300 } });
  await p.uncheck('.agency-box[value="abacapress"]'); await p.uncheck('.agency-box[value="bloomberg"]'); await p.waitForTimeout(400);
  check('plus rien à autoriser : ligne cachée', !(await line()).shown);
  check('champ des mots-clés nommé', await p.evaluate(() => document.getElementById('q').getAttribute('aria-label')) === 'Mots-clés à chercher, ou code de partage');
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
