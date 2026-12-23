// Refait les captures du site : node store/visuels/site.js
// - la fenêtre (docs/assets/popup-{fr,en}[-dark].png) : même état que les visuels du Store (sélection
//   Forfait / Plan, Actualité ouvert, les autres dossiers repliés), coupée sous le dernier dossier ;
// - le carnet de photographes (docs/assets/carnet-{fr,en}[-dark].png) : les fiches fictives des visuels
//   du Store, départ « Strasbourg », une fiche survolée (trait et distance), la liste et une partie de la carte.
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const { PEOPLE, osmTiles } = require('./capture.js'); // fiches fictives, tuiles OpenStreetMap gardées sur le disque
const CARNET_W = 640, CARNET_H = 540; // la colonne de la liste et une partie de la carte (taille dans la page)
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
    // carnet : activé, créé, rempli ; la page garde sa mise en page à deux colonnes (860 px au moins),
    // puis le corps est ramené à CARNET_W pour ne montrer qu'une partie de la carte, attribution comprise
    await osmTiles(ctx);
    await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: true, carnetUnit: 'km' }));
    const c = await ctx.newPage();
    await c.setViewportSize({ width: 860, height: CARNET_H });
    await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])');
    await c.fill('#pass1', 'captures du site, carnet fictif'); await c.fill('#pass2', 'captures du site, carnet fictif');
    await c.click('#lockGo'); await c.waitForSelector('body:not(.locked)', { timeout: 30000 });
    await c.evaluate(async (list) => { for (const p of list) await Carnet.save(p); people = Carnet.list(); render(); }, PEOPLE(lang));
    await c.evaluate((w) => { document.body.style.width = `${w}px`; window.dispatchEvent(new Event('resize')); }, CARNET_W);
    await c.waitForTimeout(300);
    await c.fill('#where', 'Strasbourg'); await c.waitForSelector('#placeList:not([hidden]) li'); await c.click('#placeList li');
    await c.waitForSelector('#origin:not([hidden])'); await c.evaluate(() => document.activeElement.blur()); await c.waitForTimeout(500);
    // carte rapprochée d'un cran sur Strasbourg et Karlsruhe (le trait se lit à côté de sa distance) ; la fiche
    // survolée sans faire défiler la liste (les premières fiches restent en haut)
    await c.evaluate(() => map.setView([48.6, 7.9], map.getZoom() + 1, { animate: false }));
    const card = await c.evaluate(() => { const r = document.querySelector('#people li:nth-child(3)').getBoundingClientRect(); return { x: r.left + r.width * 0.75, y: r.bottom - 14 }; });
    await c.mouse.move(card.x, card.y); await c.waitForLoadState('networkidle'); await c.waitForTimeout(1500);
    await c.screenshot({ path: path.join(ROOT, 'docs/assets', `carnet-${lang}${dark ? '-dark' : ''}.png`), clip: { x: 0, y: 0, width: CARNET_W, height: CARNET_H } });
    await ctx.close();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  // Carnet : les tuiles en font des fichiers lourds (1 Mo) ; ramenés à 256 couleurs (Pillow), si Python l'a.
  const carnets = ['fr', 'en'].flatMap((l) => ['', '-dark'].map((d) => path.join(ROOT, 'docs/assets', `carnet-${l}${d}.png`)));
  try {
    require('child_process').execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nfor f in sys.argv[1:]: Image.open(f).convert("RGB").quantize(256, method=Image.Quantize.FASTOCTREE).save(f, optimize=True)', ...carnets], { stdio: 'inherit' });
  } catch { console.log('Pillow absent : captures du carnet laissées en couleurs pleines (plus lourdes)'); }
  console.log('Captures du site refaites dans docs/assets/popup-*.png et carnet-*.png');
})();
