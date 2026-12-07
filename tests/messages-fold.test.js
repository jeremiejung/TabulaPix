// Messages sous le bouton : déroulement, 15 s, repli ; texte de copie raccourci.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 700 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.evaluate(() => document.documentElement.classList.add('panel'));
  // faire passer le temps plus vite : 15 s → 1,5 s pour le test
  await p.evaluate(() => { navigator.clipboard.writeText = async () => {}; }); // presse-papiers simulé
  const st = () => p.evaluate(() => ({ txt: msg.textContent, err: msg.classList.contains('err'), anim: msg.className }));
  await p.hover('#list li.group[data-folder="tp-actu"] > .group-head');
  await p.click('#list li.group[data-folder="tp-actu"] > .group-head .row-share');
  await p.waitForTimeout(80);
  const a = await st(); check('copie : message court, déroulé', a.txt.includes('copié. Votre destinataire') && a.anim.includes('unfold'), JSON.stringify(a));
  await p.screenshot({ path: `${OUT}/msg-copie.png`, clip: { x: 0, y: 0, width: 400, height: 260 } });
  await p.fill('#q', ''); await p.press('#q', 'Enter'); await p.waitForTimeout(80);
  { const b = await st(); check('erreur : rouge, déroulée', b.err && b.anim.includes('unfold'), JSON.stringify(b)); }
  await p.waitForTimeout(15600);
  { const c = await st(); check('erreur : toujours là après 15 s (rien n’a été corrigé)', c.err && c.txt.includes('mot-clé'), JSON.stringify(c)); }
  await p.type('#q', 'e'); await p.waitForTimeout(400);
  { const c = await st(); check('on tape un mot-clé : l’erreur s’en va', c.txt === '', JSON.stringify(c)); }
  // « Cochez au moins une agence » : s'en va dès qu'une agence est cochée.
  await p.click('[data-sel=none]'); await p.press('#q', 'Enter'); await p.waitForTimeout(150);
  { const c = await st(); check('aucune agence : erreur', c.err && c.txt.includes('agence'), JSON.stringify(c)); }
  await p.check('.agency-box[value="afp"]'); await p.waitForTimeout(400);
  { const c = await st(); check('une agence cochée : l’erreur s’en va', c.txt === '', JSON.stringify(c)); }
  // Une information (copie) se replie toujours après 15 s.
  await p.hover('#list li.group[data-folder="tp-actu"] > .group-head');
  await p.click('#list li.group[data-folder="tp-actu"] > .group-head .row-share');
  await p.waitForTimeout(15800);
  { const c = await st(); check('information : repliée après 15 s', c.txt === '', JSON.stringify(c)); }
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
