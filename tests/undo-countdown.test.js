// Compte à rebours des annulations : Tout / Aucune (↶ 10 dans le bouton, un clic rétablit les
// cases d'avant) et ligne « supprimée » (↶ Annuler · 10). En pause sous la souris.
const { check, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', checkedAgencies: ['reuters', 'afp'] })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 360, height: 700 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await p.evaluate(() => document.documentElement.classList.add('panel'));
  const ticked = () => p.evaluate(() => checkedIds().sort().join());
  const none = () => p.evaluate(() => { const b = document.querySelector('[data-sel="none"]'); return { text: b.textContent, arrow: !!b.querySelector('svg.cd-arrow'), label: b.getAttribute('aria-label'), cd: b.dataset.cd || '' }; });
  const w0 = await p.evaluate(() => document.querySelector('[data-sel="none"]').getBoundingClientRect().width);
  await p.evaluate(() => document.querySelector('[data-sel="none"]').click());
  let b = await none();
  check('Aucune : tout décoché', (await ticked()) === '', await ticked());
  check('Aucune : annonce du délai réglé', (await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(document.getElementById('live').textContent))))).includes('pendant 10 secondes'), await p.evaluate(() => document.getElementById('live').textContent));
  check('Aucune devient « ↶ 10 », nommé « Annuler »', b.text === '10' && b.arrow && b.cd === 'bulk' && /Annuler/.test(b.label), JSON.stringify(b));
  check('même largeur', Math.abs((await p.evaluate(() => document.querySelector('[data-sel="none"]').getBoundingClientRect().width)) - w0) < 1);
  await p.evaluate(() => document.querySelector('[data-sel="none"]').click());
  check('re-clic : cases d’avant rétablies', (await ticked()) === 'afp,reuters', await ticked());
  check('le bouton redevient « Aucune »', (await none()).text === 'Aucune', JSON.stringify(await none()));
  // Tout puis Aucune pendant le décompte : l'annulation ramène aux cases d'origine.
  await p.evaluate(() => document.querySelector('[data-sel="all"]').click());
  await p.evaluate(() => document.querySelector('[data-sel="none"]').click());
  await p.evaluate(() => document.querySelector('[data-sel="none"]').click());
  check('Tout puis Aucune puis annuler : cases d’origine', (await ticked()) === 'afp,reuters', await ticked());
  // Une case cochée à la main : plus rien à annuler.
  await p.evaluate(() => document.querySelector('[data-sel="all"]').click());
  await p.uncheck('.agency-box[value="sipa"]');
  check('case touchée à la main : Tout redevient « Tout »', (await p.evaluate(() => document.querySelector('[data-sel="all"]').textContent)) === 'Tout');
  // Fin du décompte (accéléré) : le bouton revient.
  await p.click('[data-sel="none"]');
  await p.mouse.move(350, 690);
  await p.evaluate(() => { countdowns.get('bulk').left = 300; });
  await p.waitForTimeout(700);
  check('décompte écoulé : « Aucune » revient', (await none()).text === 'Aucune', JSON.stringify(await none()));
  // Pause sous la souris.
  await p.click('[data-sel="all"]');
  await p.evaluate(() => { countdowns.get('bulk').left = 400; });
  await p.waitForTimeout(900);
  check('souris dessus : le décompte attend', await p.evaluate(() => countdowns.has('bulk')));
  // Police système plus large (macOS) : la flèche et le chiffre débordent du bouton ; simulé en le rétrécissant.
  await p.evaluate(() => { document.querySelector('[data-sel="all"]').style.width = '24px'; });
  await p.mouse.move(350, 690); await p.hover('[data-sel="all"]'); await p.waitForTimeout(150);
  check('survol du compte à rebours : pas d’étiquette de nom par-dessus (la flèche reste visible)', !(await p.evaluate(() => document.querySelector('.sel-peek'))), await p.evaluate(() => document.querySelector('.sel-peek')?.outerHTML));
  await p.evaluate(() => { document.querySelector('[data-sel="all"]').style.width = ''; });
  await p.mouse.move(350, 690); await p.waitForTimeout(800);
  check('souris partie : il reprend et finit', !(await p.evaluate(() => countdowns.has('bulk'))));
  // Ligne « supprimée » en mode Modifier.
  await p.click('#organize'); await p.waitForTimeout(300);
  // Le chiffre est là dès que la ligne paraît (pas de « Annuler · » vide jusqu'au tic suivant).
  await p.evaluate(() => { window.firstN = null; new MutationObserver((ms, o) => { const n = document.querySelector('.undo-row .cd-n'); if (n) { window.firstN = n.textContent; o.disconnect(); } }).observe(document.body, { childList: true, subtree: true }); });
  await p.evaluate(async () => { const a = (await loadAgencies()).all.find((x) => x.id === 'ap'); await deleteAgency(a); });
  await p.waitForTimeout(400);
  check('ligne supprimée : le chiffre dès la première image', (await p.evaluate(() => window.firstN)) === '10', await p.evaluate(() => window.firstN));
  const row = await p.evaluate(() => { const b = document.querySelector('.undo-row .cd-btn'); return b && { text: b.textContent, arrow: !!b.querySelector('svg.cd-arrow'), cd: b.dataset.cd, label: b.getAttribute('aria-label') }; });
  check('annonce vocale : le délai réglé (10 s par défaut)', (await p.evaluate(() => document.getElementById('live').textContent)).includes('pendant 10 secondes'), await p.evaluate(() => document.getElementById('live').textContent));
  check('ligne supprimée : « ↶ Annuler · 10 »', row && row.text === 'Annuler·10' && row.arrow && row.cd === 'undo' && row.label === 'Annuler', JSON.stringify(row));
  await p.click('.undo-row .cd-btn'); await p.waitForTimeout(500);
  check('Annuler : l’agence revient', await p.evaluate(() => !!document.querySelector('li.agency[data-id="ap"]')));
  // Focus clavier (Tab) : le décompte attend aussi.
  await p.click('#organize'); await p.waitForTimeout(300);
  await p.focus('#q'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  const focused = await p.evaluate(() => document.activeElement.dataset.sel);
  await p.evaluate(() => { if (countdowns.has('bulk')) countdowns.get('bulk').left = 300; });
  await p.waitForTimeout(700);
  check('focus clavier sur le bouton : le décompte attend', focused && await p.evaluate(() => countdowns.has('bulk')), focused);
  // Jauge : pleine au départ, elle se vide avec le temps.
  await p.evaluate(() => { stopCountdown('bulk'); bulkUndo = null; drawSelBar(); document.querySelector('[data-sel="none"]').click(); });
  const g0 = await p.evaluate(() => Number(document.querySelector('[data-cd="bulk"]').style.getPropertyValue('--cd-p')));
  await p.evaluate(() => { countdowns.get('bulk').left = countdowns.get('bulk').total / 2; paintCountdowns(); });
  const g1 = await p.evaluate(() => Number(document.querySelector('[data-cd="bulk"]').style.getPropertyValue('--cd-p')));
  check('jauge : pleine puis à moitié', g0 > 0.95 && Math.abs(g1 - 0.5) < 0.01, g0 + ' ' + g1);
  // Ligne trop étroite (Tout / Aucune en icônes) : la flèche seule, sans chiffre, dans le bouton.
  await p.setViewportSize({ width: 240, height: 700 }); await p.evaluate(() => drawSelBar()); await p.waitForTimeout(200);
  const ic = await p.evaluate(() => { const b = document.querySelector('[data-sel="none"]'), r = b.getBoundingClientRect(), a = b.querySelector('svg.cd-arrow').getBoundingClientRect();
    return { icon: b.classList.contains('icon'), text: b.textContent, n: !!b.querySelector('.cd-n'), inside: a.left >= r.left && a.right <= r.right, w: r.width }; });
  check('bouton en icône : flèche seule, dans le bouton', ic.icon && ic.text === '' && !ic.n && ic.inside, JSON.stringify(ic));
  await p.setViewportSize({ width: 360, height: 700 });
  await p.evaluate(() => { stopCountdown('bulk'); bulkUndo = null; drawSelBar(); });
  // Délai réglable dans les options (5 / 10 / 15 / 20 s), appliqué tout de suite et gardé.
  await p.keyboard.press('Escape'); await p.evaluate(() => { stopCountdown('bulk'); bulkUndo = null; drawSelBar(); });
  check('options : 10 s par défaut', (await p.evaluate(() => document.getElementById('undoSelect').value)) === '10');
  await p.evaluate(() => { const s = document.getElementById('undoSelect'); s.value = '5'; s.dispatchEvent(new Event('change')); });
  await p.waitForTimeout(300);
  check('options : 5 s enregistré', (await sw.evaluate(() => chrome.storage.local.get('undoSeconds'))).undoSeconds === 5);
  await p.evaluate(() => document.querySelector('[data-sel="none"]').click());
  await p.evaluate(() => { const b = document.querySelector('[data-sel="none"]'); if (countdownActive('bulk')) { stopCountdown('bulk'); bulkUndo = null; drawSelBar(); } });
  await p.click('#organize'); await p.waitForTimeout(300);
  await p.evaluate(async () => { const a = (await loadAgencies()).all.find((x) => x.id === 'sipa'); await deleteAgency(a); }); await p.waitForTimeout(400);
  check('annonce vocale : suit le réglage (5 s)', (await p.evaluate(() => document.getElementById('live').textContent)).includes('pendant 5 secondes'), await p.evaluate(() => document.getElementById('live').textContent));
  await p.click('.undo-row .cd-btn'); await p.waitForTimeout(400); await p.click('#organize'); await p.waitForTimeout(300);
  await p.evaluate(() => document.querySelector('[data-sel="none"]').click());
  check('Aucune avec 5 s : « ↶ 5 »', (await none()).text === '5', JSON.stringify(await none()));
  await sw.evaluate(() => chrome.storage.local.set({ undoSeconds: 20 })); await p.waitForTimeout(300);
  check('changé ailleurs (autre fenêtre) : suivi', (await p.evaluate(() => document.getElementById('undoSelect').value)) === '20');
  await sw.evaluate(() => chrome.storage.local.set({ undoSeconds: 7 })); await p.waitForTimeout(300);
  check('valeur inconnue : 10 s', (await p.evaluate(() => [document.getElementById('undoSelect').value, undoMs].join())) === '10,10000');
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
