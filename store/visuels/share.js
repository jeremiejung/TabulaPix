// Captures « Dossiers et partage » du site (docs/assets/share-{fr,en}[-dark].png) :
// node store/visuels/share.js — un code reçu d'un collègue collé dans le champ des mots-clés,
// TabulaPix montre ce qu'il contient et propose de l'ajouter. Coupé sous la proposition.
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabulapix-share-'));
const EXT = path.join(tmp, 'ext');
fs.cpSync(path.join(ROOT, 'extension'), EXT, { recursive: true });
const m = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
m.host_permissions = ['https://*/*']; // copie de travail : pas de bandeau « Autoriser »
fs.writeFileSync(path.join(EXT, 'manifest.json'), JSON.stringify(m));
// L'agence fictive des vidéos : son code est fabriqué par l'extension, puis l'agence est retirée
// de la liste pour que TabulaPix propose de l'ajouter. Aucune vraie agence ni adresse.
const FAKE = (lang) => ({ id: 'custom-exemple01', name: lang === 'fr' ? 'Photothèque Exemple' : 'Example Photos', url: 'https://photos.exemple.fr/recherche?q={q}' });
(async () => {
  for (const lang of ['fr', 'en']) for (const dark of [false, true]) {
    const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const id = sw.url().split('/')[2];
    await sw.evaluate(async (lang) => { await chrome.storage.local.clear(); await chrome.storage.local.set({ lang, tabGroupsOffer: 'done' }); }, lang);
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 360, height: 900 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li'); await p.waitForTimeout(400);
    await p.evaluate((a) => chrome.storage.local.set({ customAgencies: [a] }), FAKE(lang));
    await p.reload(); await p.waitForSelector('#list li'); await p.waitForTimeout(300);
    const code = await p.evaluate(async () => (await buildShareCode({ agencyIds: ['custom-exemple01'] })).code);
    await p.evaluate(() => chrome.storage.local.set({ customAgencies: [] }));
    await p.reload(); await p.waitForSelector('#list li'); await p.waitForTimeout(300);
    await p.click('#q'); await p.keyboard.insertText(code);
    if (lang === 'fr' && !dark) fs.writeFileSync(path.join(tmp, '..', 'tabulapix-share-code.txt'), code); // pour la bulle du site
    await p.waitForSelector('#importConfirm:not([hidden])'); await p.waitForTimeout(500);
    await p.evaluate(() => document.activeElement.blur()); await p.mouse.move(0, 890); await p.waitForTimeout(300);
    const bottom = await p.evaluate(() => Math.ceil(document.getElementById('importConfirm').getBoundingClientRect().bottom) + 14);
    await p.screenshot({ path: path.join(ROOT, 'docs/assets', `share-${lang}${dark ? '-dark' : ''}.png`), clip: { x: 0, y: 0, width: 360, height: bottom } });
    await ctx.close();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Captures du partage faites dans docs/assets/share-*.png');
})();
