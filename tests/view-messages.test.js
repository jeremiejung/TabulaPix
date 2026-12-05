// Changer de vue (recherche ↔ options ↔ ajout) : les messages de la vue quittée sont
// tenus pour lus et ne reviennent pas au retour, même si leur délai n'était pas écoulé.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  // Recherche sans mot-clé : message sous le bouton, puis aller-retour par les options.
  await p.fill('#q', ''); await p.click('#go'); await p.waitForTimeout(200);
  check('message affiché sous le bouton', (await p.evaluate(() => msg.textContent)).length > 0);
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  // Dans les options : un message temporaire, puis retour à la recherche et retour aux options.
  await p.evaluate(() => flash('Configuration exportée : essai.json', backupMsg, 'ok'));
  await p.click('#back'); await p.waitForSelector('#form:not([hidden])');
  check('retour à la recherche : le message de la recherche ne revient pas', (await p.evaluate(() => msg.textContent)) === '');
  await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
  check('retour aux options : le message des options ne revient pas', (await p.evaluate(() => backupMsg.textContent)) === '');
  // Une erreur liée à un champ reste, elle (jusqu'à la correction).
  const fieldErr = await p.evaluate(() => { const el = document.querySelector('.field-err'); return el ? el.id : null; });
  if (fieldErr) {
    await p.evaluate((i) => { const el = document.getElementById(i); el.hidden = false; el.textContent = 'erreur de champ'; }, fieldErr);
    await p.click('#back'); await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
    check('erreur liée à un champ : gardée', (await p.evaluate((i) => document.getElementById(i).textContent, fieldErr)) === 'erreur de champ');
  }
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
