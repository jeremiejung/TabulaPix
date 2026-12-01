const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewportSize({ width: 400, height: 900 });
  const load = async () => { await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li'); await p.evaluate(() => { document.documentElement.classList.add('panel'); window.__req = []; const r = chrome.permissions.request.bind(chrome.permissions); chrome.permissions.request = async (x) => { window.__req.push(x); return false; }; }); await p.waitForTimeout(300); };
  await load();
  // Code du dossier People (4 agences qui remplissent un champ), reçu par quelqu'un qui n'a plus ce dossier
  const code = await p.evaluate(async () => {
    await chrome.storage.local.set({ checkedAgencies: (await chrome.storage.local.get('checkedAgencies')).checkedAgencies.concat(['bestimage', 'starface']) });
    return (await buildShareCode({ folderId: 'tp-people' })).code;
  });
  await p.evaluate(async () => { const st = await chrome.storage.local.get(null); await chrome.storage.local.set({ agencyFolders: st.agencyFolders.filter((f) => f.id !== 'tp-people'), removedAgencies: ['bestimage', 'starface'], checkedAgencies: st.checkedAgencies.filter((x) => x !== 'bestimage' && x !== 'starface') }); });
  await load();
  await p.evaluate((c) => { const q = document.getElementById('q'); q.value = c; q.dispatchEvent(new Event('input')); }, code); await p.waitForTimeout(800);
  await p.click('#importOk'); await p.waitForTimeout(1200);
  const r = await p.evaluate(() => ({
    demandesChrome: window.__req,
    cochées: ['bestimage', 'starface'].map((x) => document.querySelector(`.agency-box[value="${x}"]`)?.checked),
    pastilles: [...document.querySelectorAll('li.agency .perm-pill')].map((x) => x.closest('li').dataset.id),
    bandeau: document.getElementById('permBanner').hidden ? 'caché' : document.getElementById('permText').textContent,
    bouton: document.getElementById('goCount').textContent,
    msg: document.getElementById('msg').textContent,
  }));
  console.log('import :', JSON.stringify(r));
  await p.screenshot({ path: `${OUT}/import-perm.png`, clip: { x: 0, y: 0, width: 400, height: 560 } });
  // Compteur : position au repos et au survol
  const head = '#list li.group[data-folder="tp-actu"] > .group-head';
  await p.mouse.move(398, 890);
  const xRest = await p.evaluate((h) => Math.round(document.querySelector(h + ' .count').getBoundingClientRect().right), head);
  await p.hover(head); await p.waitForTimeout(150);
  const xHover = await p.evaluate((h) => [Math.round(document.querySelector(h + ' .count').getBoundingClientRect().right), getComputedStyle(document.querySelector(h + ' .row-share')).display], head);
  const gripLeft = await p.evaluate((h) => Math.round(document.querySelector(h + ' .grip').getBoundingClientRect().left), head);
  console.log('compteur : droite au repos', xRest, '| au survol', JSON.stringify(xHover), '| poignée à', gripLeft);
  // Clavier : depuis la case du dossier, Tab atteint l'avion
  await p.mouse.move(398, 890); await p.focus(head + ' .folder-box'); await p.keyboard.press('Tab'); await p.waitForTimeout(100);
  console.log('Tab depuis la case du dossier :', await p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.className));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
