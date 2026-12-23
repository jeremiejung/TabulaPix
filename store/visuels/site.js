// Refait les captures du site : node store/visuels/site.js
// - la fenêtre (docs/assets/popup-{fr,en}[-dark].png) : même état que les visuels du Store (sélection
//   Forfait / Plan, Actualité ouvert, les autres dossiers repliés), coupée sous le dernier dossier ;
// - le carnet de photographes (docs/assets/carnet-{fr,en}[-dark].webp) : les fiches fictives des visuels
//   du Store, départ « Strasbourg », une fiche survolée (trait et distance), la liste et une partie de la carte ;
//   et sa version téléphone (carnet-{fr,en}-mobile[-dark].webp) : la colonne de la liste seule, à taille réelle.
// --carnet : refait seulement les captures du carnet.
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const { PEOPLE, osmTiles } = require('./capture.js'); // fiches fictives, tuiles OpenStreetMap gardées sur le disque
const CARNET_W = 580, CARNET_H = 540; // la colonne de la liste et une partie de la carte (taille dans la page)
const ONLY_CARNET = process.argv.includes('--carnet');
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
// Vue de la carte et fiche survolée : Strasbourg et Colmar, l'une au-dessus de l'autre (la carte est étroite)
const VIEW = [48.27, 7.56, 9], HOVER = 1;
// WebP (qualité 0,85), encodé par Chromium lui-même : un tiers du poids d'un PNG, avec les tuiles
async function webp(page, file, clip) {
  const png = await page.screenshot({ clip });
  const data = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    cv.getContext('2d').drawImage(img, 0, 0); return cv.toDataURL('image/webp', 0.85).split(',')[1];
  }, png.toString('base64'));
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
}
(async () => {
  for (const lang of ['fr', 'en']) for (const dark of [false, true]) {
    const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const id = sw.url().split('/')[2];
    const S = sels(lang);
    await sw.evaluate(async ([lang, S]) => {
      await chrome.storage.local.clear();
      await chrome.storage.local.set({ lang, checkedAgencies: S[0].agencies, selections: S, lastQuery: lang === 'fr' ? 'Estonie frontière' : 'Estonia border', tabGroupsOffer: 'done', carnetEnabled: true }); // bouton « Photographes » visible dans l'en-tête
    }, [lang, S]);
    if (!ONLY_CARNET) {
      const p = await ctx.newPage();
      await p.setViewportSize({ width: 360, height: 900 });
      await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
      await p.evaluate(async () => { const st = await chrome.storage.local.get('agencyFolders'); await chrome.storage.local.set({ agencyFolders: (st.agencyFolders || []).map((x) => ({ ...x, collapsed: x.id !== 'tp-actu' })) }); });
      await p.reload(); await p.waitForSelector('#list li'); await p.waitForTimeout(500);
      await p.fill('#q', lang === 'fr' ? 'Estonie frontière' : 'Estonia border');
      await p.evaluate(() => { document.activeElement.blur(); document.getElementById('pin').setAttribute('aria-pressed', 'false'); }); // ouverte en onglet : montrée comme la fenêtre await p.mouse.move(0, 890); await p.waitForTimeout(400);
      const bottom = await p.evaluate(() => Math.ceil(document.querySelector('.add-btn').getBoundingClientRect().top) - 4);
      await p.screenshot({ path: path.join(ROOT, 'docs/assets', `popup-${lang}${dark ? '-dark' : ''}.png`), clip: { x: 0, y: 0, width: 360, height: bottom } });
    }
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
    // la carte cadrée sur les deux villes ; la fiche survolée sans faire défiler la liste
    await c.evaluate(([lat, lon, z]) => map.setView([lat, lon], z, { animate: false }), VIEW);
    const card = await c.evaluate((n) => { const r = document.querySelector(`#people li:nth-child(${n})`).getBoundingClientRect(); return { x: r.left + r.width * 0.75, y: r.bottom - 14 }; }, HOVER);
    await c.mouse.move(card.x, card.y); await c.waitForLoadState('networkidle'); await c.waitForTimeout(1500);
    const name = `carnet-${lang}${dark ? '-dark' : ''}`;
    await webp(c, path.join(ROOT, 'docs/assets', `${name}.webp`), { x: 0, y: 0, width: CARNET_W, height: CARNET_H });
    // téléphone : la colonne de la liste seule, sous l'en-tête (son bord droit est le filet de la colonne),
    // dans une fenêtre plus haute pour montrer trois fiches entières
    await c.setViewportSize({ width: 860, height: CARNET_H + 160 }); await c.waitForTimeout(500);
    const side = await c.evaluate(() => { const r = document.querySelector('#where').getBoundingClientRect(), s = document.querySelector('.side').getBoundingClientRect(); return { x: 0, y: Math.floor(r.top) - 12, width: Math.floor(s.right) - 1 }; });
    const last = await c.evaluate(() => Math.ceil(document.querySelector('#people li:nth-child(3)').getBoundingClientRect().bottom) + 8);
    await webp(c, path.join(ROOT, 'docs/assets', `${name.replace(/(-dark)?$/, '-mobile$1')}.webp`), { ...side, height: last - side.y });
    await ctx.close();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Captures du site refaites dans docs/assets/popup-*.png et carnet-*.webp');
})();
