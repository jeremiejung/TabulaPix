// Correctifs de l'audit : détection d'adresse, textes à variables, message remplacé, erreur d'en-tête.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const det = (u, q) => p.evaluate(([u, q]) => detectSearchUrl(u, q).then((r) => r.url), [u, q]);
  check('détection : seul le paramètre de recherche devient {q}', (await det('https://site.com/news/search?section=news&q=news', 'news')) === 'https://site.com/news/search?section=news&q={q}');
  check('détection : un seul paramètre contenant les mots', (await det('https://site.com/news/find?section=all&motcle=news', 'news')) === 'https://site.com/news/find?section=all&motcle={q}');
  check('détection : cas simple inchangé', (await det('https://www.reuters.com/site-search/?query=paris&section=all', 'paris')) === 'https://www.reuters.com/site-search/?query={q}&section=all');
  check('détection : mots dans le chemin', (await det('https://site.com/search/estonie%20fronti%C3%A8re', 'estonie frontière')) === 'https://site.com/search/{q}');
  check('t() : une valeur « {agencies} » n’est pas remplacée', await p.evaluate(() => t('sel.saved', { name: '{agencies}', agencies: '4 agences' }).includes('« {agencies} »')));
  // message remplacé : pas replié par l'ancien minuteur
  await p.click('#settings'); await p.waitForTimeout(300);
  await p.evaluate(() => { flash('Configuration exportée', backupMsg, 'ok'); setTimeout(() => { backupMsg.textContent = 'Bilan import'; }, 500); });
  await p.waitForTimeout(15400);
  check('message remplacé : pas replié par l’ancien minuteur', await p.evaluate(() => backupMsg.textContent === 'Bilan import' && !backupMsg.className.includes('folding')));
  // erreur d'en-tête : repliée après 15 s
  await p.evaluate(() => flash(t('main.panelError'), headMsg, 'err'));
  await p.waitForTimeout(15600);
  check('erreur d’en-tête : repliée', await p.evaluate(() => headMsg.textContent === ''));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
