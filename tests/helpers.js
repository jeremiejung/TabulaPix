// Outils communs aux tests : une seule place pour lancer Chromium avec l'extension, écrire une vérification,
// servir les tuiles de carte et attendre un état au lieu d'une durée fixe.
const { chromium } = require('playwright');

// Ligne lue par tests/run.js : « OK … » ou « ÉCHEC … » (un ÉCHEC fait échouer le fichier).
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
// Image PNG d'un pixel : tuile de carte factice.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// Profil neuf, extension chargée ; rend le contexte, le service worker et l'identifiant de l'extension.
// `opts` passe à launchPersistentContext (viewport, deviceScaleFactor, acceptDownloads…) ; `opts.args` s'ajoute aux drapeaux.
async function launch(EXT, opts = {}) {
  const { args = [], ...rest } = opts;
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, ...rest, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, ...args] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  return { ctx, sw, id };
}

// Tuiles OpenStreetMap servies par une image fixe (aucune requête réelle).
const routeTiles = (ctx) => ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));

// Attend que `pred(valeur)` soit vrai pour une clé de chrome.storage (lue toutes les 25 ms) ; rend la valeur.
async function waitStorage(sw, key, pred, { area = 'local', timeout = 10000 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await sw.evaluate(([k, a]) => chrome.storage[a].get(k).then((d) => d[k]), [key, area]);
    if (pred(v)) return v;
    if (Date.now() > end) throw new Error(`waitStorage ${area}.${key} : délai dépassé`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

module.exports = { check, PNG, launch, routeTiles, waitStorage };
