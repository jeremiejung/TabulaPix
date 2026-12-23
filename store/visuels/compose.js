const { chromium } = require('playwright');
const path = require('path');
// Mise en page des visuels du Chrome Web Store à partir des captures (raw/), en 1280×800, 1400×560 et 440×280,
// et des images d'aperçu du site (docs/assets/og-*.png, 1200×630). Même style que le site : Libre Franklin, filets.
const DIR = process.argv[3], OUT = process.argv[2];
const T = {
  fr: {
    s1: ['Une recherche, toutes vos agences photo', 'Vous tapez vos mots-clés une fois, TabulaPix ouvre chaque agence dans son onglet, avec vos propres comptes.', 'Vos abonnements aux agences restent nécessaires.'],
    s2: ['Des dossiers et des sélections', 'Rangez les agences dans des dossiers de couleur. Enregistrez les cases cochées sous un nom pour les retrouver d’un clic.', 'Mode Modifier : glisser pour ranger, œil pour masquer.'],
    s3: ['Ajouter une agence', 'Collez l’adresse d’une page de résultats et les mots-clés que vous y avez cherchés. TabulaPix propose l’adresse de recherche ; vous vérifiez avant d’ajouter.', 'Exemple avec un site fictif.'],
    s4: ['Quand l’adresse ne contient pas la recherche', 'Montrez une fois le champ de recherche du site, puis son bouton. Ensuite, TabulaPix y tape vos mots-clés.', 'Chrome demande l’autorisation pour ce site, une fois.'],
    s5: ['Un carnet de photographes', 'Retrouvez les photographes les plus proches d’un lieu, sur une carte. Les fiches sont chiffrées sur votre ordinateur.', 'Facultatif, désactivé par défaut. Fonds de carte ©\u00a0OpenStreetMap. Fiches fictives.'],
    tag: 'Une recherche, toutes vos agences photo', og: 'Vous tapez vos mots-clés une fois, TabulaPix ouvre chaque agence dans son onglet, avec vos propres comptes.', sub: 'Extension pour Chrome, gratuite et open source',
  },
  en: {
    s1: ['One search, all your picture agencies', 'You type your keywords once, TabulaPix opens each agency in its own tab, with your own accounts.', 'You still need your agency subscriptions.'],
    s2: ['Folders and selections', 'Sort agencies into coloured folders. Save the ticked boxes under a name to get them back in one click.', 'Edit mode: drag to reorder, eye to hide.'],
    s3: ['Adding an agency', 'Paste the address of a results page and the keywords you searched there. TabulaPix suggests the search address; you check it before adding.', 'Example with a made-up site.'],
    s4: ['When the address doesn’t hold the search', 'Show the site’s search field once, then its button. From then on, TabulaPix types your keywords there.', 'Chrome asks for permission for that site, once.'],
    s5: ['A photographer address book', 'Find the photographers nearest to a place, on a map. Entries are encrypted on your computer.', 'Optional, off by default. Map tiles ©\u00a0OpenStreetMap. Made-up entries.'],
    tag: 'One search, all your picture agencies', og: 'You type your keywords once, TabulaPix opens each agency in its own tab, with your own accounts.', sub: 'Chrome extension, free and open source',
  },
};
const css = `@font-face{font-family:Franklin;src:url(franklin.woff2) format('woff2');font-weight:100 900}
*{box-sizing:border-box;margin:0}html,body{width:100%;height:100%}
body{background:#f6f5f1;color:#141414;font-family:Franklin,system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden}
.brand{display:flex;align-items:center;gap:12px;font-weight:850;font-size:24px;letter-spacing:-.03em}
.brand img{width:32px;height:32px}
h1{font-weight:850;letter-spacing:-.03em;line-height:1;text-wrap:balance}
p.lede{color:#3d3d3d;font-size:21px;line-height:1.5;text-wrap:pretty}
p.note{color:#5f5f5f;font-size:15px;line-height:1.4;font-style:italic}
.shot{background:#fff;border:1px solid #cfcdc6;overflow:hidden}
.shot img{display:block}`;
const brand = '<div class="brand"><img src="icon-32.svg" alt="">TabulaPix</div>'; // logos aux tailles dessinées au pixel : nets
// fit : capture plus haute que la page (fenêtre entière) ramenée à 704 px de haut, en gardant ses proportions
function side(lang, k, img, w, h, o = {}) {
  const [t, l, n] = T[lang][k];
  return `<style>${css}
  .wrap{display:grid;grid-template-columns:1fr ${w}px;gap:${o.gap || 80}px;height:800px;padding:0 88px;align-items:center}
  .text{display:flex;flex-direction:column;gap:28px;align-self:stretch;padding:72px 0}
  .text .main{margin:auto 0;display:flex;flex-direction:column;gap:22px}
  h1{font-size:${o.h1 || 52}px;max-width:12ch}
  .shot{justify-self:end}.shot img{width:auto;height:auto;max-width:${w}px;max-height:704px}
  .shot{padding:0}
  </style><div class="wrap"><div class="text">${brand}<div class="main"><h1>${t}</h1><p class="lede">${l}</p></div><p class="note">${n}</p></div>
  <div class="shot"><img src="raw/${img}-${lang}.png" width="${w}" height="${h}"></div></div>`;
}
function wide(lang) {
  const [t, l, n] = T[lang].s4;
  return `<style>${css}
  .wrap{padding:72px 88px 0;display:flex;flex-direction:column;height:800px}
  .head{display:grid;grid-template-columns:1fr 1fr;gap:72px;margin-top:44px;align-items:end}
  h1{font-size:46px}
  .browser{margin-top:52px;border:1px solid #cfcdc6;border-bottom:0;overflow:hidden;background:#fff}
  .bar{height:40px;background:#e3e2dd;display:flex;align-items:center;gap:8px;padding:0 16px}
  .bar i{width:11px;height:11px;border-radius:50%;background:#c4c5c1}
  .bar span{margin-left:14px;background:#f6f5f1;border-radius:6px;padding:4px 12px;font-size:13px;color:#44474d;width:360px}
  .note{margin-top:10px}
  </style><div class="wrap">${brand}<div class="head"><h1>${t}</h1><div><p class="lede">${l}</p><p class="note">${n}</p></div></div>
  <div class="browser"><div class="bar"><i></i><i></i><i></i><span>photos.example.net</span></div><img src="raw/pick-${lang}.png" width="1104" height="331" style="display:block;width:1104px;height:331px;object-fit:cover;object-position:top left"></div></div>`;
}
function banner(lang) {
  return `<style>${css}
  .wrap{display:grid;grid-template-columns:1fr 360px;gap:80px;height:560px;padding:0 110px 0 100px;align-items:center;overflow:hidden}
  .brand{font-size:30px;gap:16px}.brand img{width:48px;height:48px;content:url(icon-48.svg)}
  h1{font-size:50px;margin:30px 0 18px;max-width:14ch}
  .shot{align-self:start;margin-top:56px}
  </style><div class="wrap"><div>${brand}<h1>${T[lang].tag}</h1><p class="lede">${T[lang].sub}</p></div>
  <div class="shot"><img src="raw/main-${lang}.png" width="360"></div></div>`;
}
function tile(lang) {
  return `<style>${css}
  .wrap{height:280px;padding:36px 36px;display:flex;flex-direction:column;justify-content:space-between}
  .brand{font-size:26px;gap:14px}.brand img{width:48px;height:48px;content:url(icon-48.svg)}
  h1{font-size:30px;line-height:1.12;max-width:13ch}
  </style><div class="wrap">${brand}<h1>${T[lang].tag}</h1></div>`;
}
function og(lang) {
  return `<style>${css}
  .wrap{display:grid;grid-template-columns:1fr 300px;gap:64px;height:630px;padding:0 84px;overflow:hidden}
  .text{padding-top:46px}.mast{display:flex;align-items:center;border-top:6px solid #141414;border-bottom:1px solid #141414;padding:12px 0}
  h1{font-size:68px;line-height:.98;margin:44px 0 26px;max-width:11ch}
  p.lede{border-top:1px solid #141414;padding-top:14px;font-weight:650;color:#141414;max-width:30ch}
  .shot{align-self:start;margin-top:64px}
  </style><div class="wrap"><div class="text"><div class="mast">${brand}</div><h1>${T[lang].tag}</h1><p class="lede">${T[lang].og}</p></div>
  <div class="shot"><img src="raw/main-${lang}.png" width="300"></div></div>`;
}
(async () => {
  const b = await chromium.launch();
  const jobs = [];
  for (const lang of ['fr', 'en']) {
    jobs.push([`capture-1-${lang}`, 1280, 800, side(lang, 's1', 'main', 420, 0)]);
    jobs.push([`capture-2-${lang}`, 1280, 800, side(lang, 's2', 'edit', 420, 0)]);
    jobs.push([`capture-3-${lang}`, 1280, 800, side(lang, 's3', 'editor', 420, 0)]);
    jobs.push([`capture-4-${lang}`, 1280, 800, wide(lang)]);
    jobs.push([`capture-5-${lang}`, 1280, 800, side(lang, 's5', 'carnet', 680, 0, { gap: 64, h1: 46 })]);
    jobs.push([`banniere-1400x560-${lang}`, 1400, 560, banner(lang)]);
    jobs.push([`tuile-440x280-${lang}`, 440, 280, tile(lang)]);
    jobs.push([`../../docs/assets/og-${lang}`, 1200, 630, og(lang)]);
  }
  for (const [name, w, h, html] of jobs) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const file = path.join(DIR, `_${path.basename(name)}.html`);
    require('fs').writeFileSync(file, '<!doctype html><meta charset=utf-8>' + html.replace(/height="0"/g, ''));
    await p.goto('file://' + file); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(OUT, `${name}.png`) });
    await p.close();
  }
  await b.close();
})();
