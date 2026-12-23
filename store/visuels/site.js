// Refait les captures de la fenêtre sur le site (docs/assets/popup-{fr,en}[-dark].png) :
// node store/visuels/site.js — même état que les visuels du Store (sélection Forfait / Plan,
// Actualité ouvert, les autres dossiers repliés), coupé sous le dernier dossier.
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabulapix-site-'));
const EXT = path.join(tmp, 'ext');
fs.cpSync(path.join(ROOT, 'extension'), EXT, { recursive: true });
const m = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
m.host_permissions = ['https://*/*']; // copie de travail : pas de bandeau « Autoriser »
fs.writeFileSync(path.join(EXT, 'manifest.json'), JSON.stringify(m));
const sels = (lang) => lang === 'fr'
  ? [{ id: 's-f', name: 'Forfait', agencies: ['reuters', 'afp', 'sipa', 'rea', 'agencesonline', 'alamy'] }, { id: 's-p', name: 'Portrait', agencies: ['sipa', 'bestimage', 'starface', 'divergence'] }, { id: 's-e', name: 'Économie', agencies: ['reuters', 'bloomberg', 'afp', 'rea'] }]
  : [{ id: 's-f', name: 'Plan', agencies: ['reuters', 'afp', 'sipa', 'rea', 'agencesonline', 'alamy'] }, { id: 's-p', name: 'Portrait', agencies: ['sipa', 'bestimage', 'starface', 'divergence'] }, { id: 's-e', name: 'Business', agencies: ['reuters', 'bloomberg', 'afp', 'rea'] }];
(async () => {
  for (const lang of ['fr', 'en']) for (const dark of [false, true]) {
    const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const id = sw.url().split('/')[2];
    const S = sels(lang);
    await sw.evaluate(async ([lang, S]) => {
      await chrome.storage.local.clear();
      await chrome.storage.local.set({ lang, checkedAgencies: S[0].agencies, selections: S, lastQuery: lang === 'fr' ? 'Estonie frontière' : 'Estonia border', tabGroupsOffer: 'done' });
    }, [lang, S]);
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 360, height: 900 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.evaluate(async () => { const st = await chrome.storage.local.get('agencyFolders'); await chrome.storage.local.set({ agencyFolders: (st.agencyFolders || []).map((x) => ({ ...x, collapsed: x.id !== 'tp-actu' })) }); });
    await p.reload(); await p.waitForSelector('#list li'); await p.waitForTimeout(500);
    await p.fill('#q', lang === 'fr' ? 'Estonie frontière' : 'Estonia border');
    await p.evaluate(() => { document.activeElement.blur(); document.getElementById('pin').setAttribute('aria-pressed', 'false'); }); // ouverte en onglet : montrée comme la fenêtre await p.mouse.move(0, 890); await p.waitForTimeout(400);
    const bottom = await p.evaluate(() => Math.ceil(document.querySelector('.add-btn').getBoundingClientRect().top) - 4);
    await p.screenshot({ path: path.join(ROOT, 'docs/assets', `popup-${lang}${dark ? '-dark' : ''}.png`), clip: { x: 0, y: 0, width: 360, height: bottom } });
    await ctx.close();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Captures du site refaites dans docs/assets/popup-*.png');
})();
