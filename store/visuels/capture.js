const { chromium } = require('playwright');
// Captures de l'interface réelle pour les visuels du Chrome Web Store.
// Lancé par make.js (extension copiée avec l'accès aux sites, pour le repérage et sans bandeau « Autoriser »).
const [EXT, OUT] = process.argv.slice(2);
const SITE = `<!doctype html><meta charset=utf-8><title>Photothèque</title>
<style>body{margin:0;font:16px/1.4 system-ui,sans-serif;background:#f4f3ef;color:#1d2433}header{background:#2b3a55;color:#fff;padding:28px 40px 70px;font-weight:700;font-size:22px}
form{display:flex;gap:12px;padding:28px 40px;background:#fff;border-bottom:1px solid #e2e0da}input{flex:0 0 480px;font:inherit;padding:11px 14px;border:1px solid #c9c6bf;border-radius:4px}
button{font:inherit;background:#2b3a55;color:#fff;border:0;border-radius:4px;padding:0 20px}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;padding:28px 40px}.g div{aspect-ratio:4/3;border-radius:6px;background:linear-gradient(135deg,#cfc9bd,#a9a397)}</style>
<header>LANG_TITLE</header><form onsubmit="return false"><input placeholder="LANG_PH"><button>LANG_BTN</button></form><div class=g><div></div><div></div><div></div><div></div><div></div><div></div><div></div><div></div></div>`;
const sels = (lang) => lang === 'fr'
  ? [{ id: 's-f', name: 'Forfait', agencies: ['reuters', 'afp', 'sipa', 'rea', 'agencesonline', 'bestimage', 'alamy'] }, { id: 's-p', name: 'Portrait', agencies: ['sipa', 'bestimage', 'starface', 'divergence'] }, { id: 's-e', name: 'Économie', agencies: ['reuters', 'bloomberg', 'afp', 'rea'] }]
  : [{ id: 's-f', name: 'Plan', agencies: ['reuters', 'afp', 'sipa', 'rea', 'agencesonline', 'bestimage', 'alamy'] }, { id: 's-p', name: 'Portrait', agencies: ['sipa', 'bestimage', 'starface', 'divergence'] }, { id: 's-e', name: 'Business', agencies: ['reuters', 'bloomberg', 'afp', 'rea'] }];
// Carnet de photographes : fiches fictives (noms inventés, adresses example.org, numéros réservés à la fiction).
const PEOPLE = (lang) => [
  ['Camille', 'Verdier', 'camille.verdier@example.org', '06 39 98 00 12', [['Colmar', 'FR', 48.0794, 7.3585]]],
  ['Alex', 'Rouvière', 'alex.rouviere@example.org', '06 39 98 00 27', [[lang === 'fr' ? 'Fribourg-en-Brisgau' : 'Freiburg', 'DE', 47.999, 7.8421]]],
  ['Karim', 'Bensaïd', 'karim.bensaid@example.org', '', [['Karlsruhe', 'DE', 49.0069, 8.4037]]],
  ['Théo', 'Castagné', 'theo.castagne@example.org', '06 39 98 00 53', [['Mulhouse', 'FR', 47.7508, 7.3359]]],
  ['Inès', 'Marchetti', 'ines.marchetti@example.org', '06 39 98 00 45', [['Stuttgart', 'DE', 48.7758, 9.1829]]],
  ['Sacha', 'Lindgren', 'sacha.lindgren@example.org', '', [[lang === 'fr' ? 'Bâle' : 'Basel', 'CH', 47.5596, 7.5886]]],
  ['Noémie', 'Aubertin', 'noemie.aubertin@example.org', '06 39 98 00 68', [['Nancy', 'FR', 48.6921, 6.1844], ['Metz', 'FR', 49.1193, 6.1757]]],
  ['Lou', 'Kerbrat', 'lou.kerbrat@example.org', '06 39 98 00 91', [['Lyon', 'FR', 45.764, 4.8357]]],
].map(([firstName, lastName, email, phone, pl]) => ({ firstName, lastName, email, phone, places: pl.map(([city, country, lat, lon]) => ({ city, country, lat, lon })) }));
// Tuiles OpenStreetMap : gardées sur le disque d'un lancement à l'autre (TABULAPIX_TILES), demandées une fois sinon,
// avec le Referer que pose la règle de l'extension et un User-Agent qui dit qui demande.
const TILES = process.env.TABULAPIX_TILES || require('path').join(require('os').tmpdir(), 'tabulapix-tiles');
async function osmTiles(ctx) {
  const fs = require('fs'), path = require('path'), run = require('util').promisify(require('child_process').execFile);
  fs.mkdirSync(TILES, { recursive: true });
  await ctx.route('https://tile.openstreetmap.org/**', async (r) => {
    const m = new URL(r.request().url()).pathname.match(/^\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (!m) return r.abort();
    const file = path.join(TILES, `${m[1]}-${m[2]}-${m[3]}.png`);
    if (!fs.existsSync(file)) {
      // curl : passe par le proxy du système, comme un navigateur
      try { await run('curl', ['-sfo', file + '.part', '-H', 'Referer: https://tabulapix.com/', '-A', 'TabulaPix-store-screenshots', `https://tile.openstreetmap.org/${m[1]}/${m[2]}/${m[3]}.png`]); } catch { return r.abort(); }
      fs.renameSync(file + '.part', file);
    }
    return r.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(file) });
  });
}
module.exports = { PEOPLE, osmTiles }; // repris par site.js (captures du carnet pour le site)
if (require.main === module) (async () => {
  for (const lang of ['fr', 'en']) {
    const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
    await ctx.route('https://photos.example.net/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: SITE.replace('LANG_TITLE', lang === 'fr' ? 'Photothèque exemple' : 'Example photo library').replace('LANG_PH', lang === 'fr' ? 'Rechercher des images…' : 'Search images…').replace('LANG_BTN', lang === 'fr' ? 'Rechercher' : 'Search') }));
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const id = sw.url().split('/')[2];
    const S = sels(lang);
    await sw.evaluate(async ([lang, S]) => {
      await chrome.storage.local.clear();
      const folders = (await chrome.storage.local.get('agencyFolders')).agencyFolders;
      await chrome.storage.local.set({ lang, checkedAgencies: S[0].agencies, selections: S, selectionOrigin: ['reuters'], lastQuery: lang === 'fr' ? 'Estonie frontière' : 'Estonia border', tabGroupsOffer: 'done', carnetEnabled: true });
    }, [lang, S]);
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 360, height: 760 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    // dossiers : Actualité ouvert, les autres repliés
    await p.evaluate(async () => { const st = await chrome.storage.local.get('agencyFolders'); const f = (st.agencyFolders || []).map((x) => ({ ...x, collapsed: x.id !== 'tp-actu' })); await chrome.storage.local.set({ agencyFolders: f }); });
    await p.reload(); await p.waitForSelector('#list li'); await p.waitForTimeout(500);
    await p.evaluate(() => document.getElementById('pin').setAttribute('aria-pressed', 'false')); // ouverte en onglet : montrée comme la fenêtre
    await p.fill('#q', lang === 'fr' ? 'Estonie frontière' : 'Estonia border');
    await p.evaluate(() => document.activeElement.blur()); await p.mouse.move(0, 700); await p.waitForTimeout(300);
    const h = await p.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
    await p.screenshot({ path: `${OUT}/main-${lang}.png`, clip: { x: 0, y: 0, width: 360, height: await p.evaluate(() => Math.ceil(document.querySelector('.add-btn').getBoundingClientRect().bottom) + 16) } });
    // mode Modifier
    await p.click('#organize'); await p.waitForTimeout(400); await p.mouse.move(0, 700);
    await p.screenshot({ path: `${OUT}/edit-${lang}.png`, clip: { x: 0, y: 0, width: 360, height: 600 } });
    await p.click('#organize'); await p.waitForTimeout(300);
    // éditeur : détection
    await p.evaluate(() => showEditor()); await p.waitForTimeout(300);
    await p.fill('#detUrl', lang === 'fr' ? 'https://photos.example.net/recherche?motcle=estonie%20fronti%C3%A8re&tri=date' : 'https://photos.example.net/search?text=estonia%20border&sort=date');
    await p.fill('#detQ', lang === 'fr' ? 'estonie frontière' : 'estonia border');
    await p.click('#detectBtn'); await p.waitForTimeout(600);
    await p.fill('#newName', lang === 'fr' ? 'Photothèque exemple' : 'Example photo library').catch(() => {});
    await p.evaluate(() => document.activeElement.blur()); await p.mouse.move(0, 700); await p.waitForTimeout(3000);
    const h2 = await p.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
    await p.screenshot({ path: `${OUT}/editor-${lang}.png`, clip: { x: 0, y: 0, width: 360, height: await p.evaluate(() => Math.ceil([...document.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().bottom).reduce((a, b) => Math.max(a, b), 0)) + 16) } });
    // repérage du champ sur un site
    await sw.evaluate((name) => startPick({ id: 'custom-exmpl', name, url: 'https://photos.example.net/' }), lang === 'fr' ? 'Photothèque exemple' : 'Example photo library');
    let site; for (let i = 0; i < 40 && !site; i++) { site = ctx.pages().find((x) => x.url().startsWith('https://photos.example.net')); if (!site) await new Promise((r) => setTimeout(r, 200)); }
    await site.setViewportSize({ width: 1100, height: 470 }); await site.waitForTimeout(1500);
    await site.hover('input'); await site.waitForTimeout(400);
    await site.screenshot({ path: `${OUT}/pick-${lang}.png`, clip: { x: 0, y: 0, width: 1100, height: 330 } });
    // carnet : créé, rempli de fiches fictives, départ « Strasbourg », une fiche survolée (Stuttgart : trait et distance sur la carte)
    await osmTiles(ctx);
    await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: true, carnetUnit: 'km' }));
    const c = await ctx.newPage();
    await c.setViewportSize({ width: 860, height: 860 }); // 860 px au moins : la carte reste à côté de la liste
    await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])');
    await c.fill('#pass1', 'visuels du store, carnet fictif'); await c.fill('#pass2', 'visuels du store, carnet fictif');
    await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', { timeout: 30000 });
    await c.evaluate(async (list) => { for (const p of list) await Carnet.save(p); people = Carnet.list(); render(); }, PEOPLE(lang));
    await c.fill('#where', 'Strasbourg'); await c.waitForSelector('#placeList:not([hidden]) li'); await c.click('#placeList li');
    await c.waitForSelector('#origin:not([hidden])'); await c.evaluate(() => document.activeElement.blur()); await c.waitForTimeout(500);
    await c.hover('#people li:nth-child(5)'); await c.waitForLoadState('networkidle'); await c.waitForTimeout(1500);
    await c.screenshot({ path: `${OUT}/carnet-${lang}.png` });
    await ctx.close();
  }
})();
