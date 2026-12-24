// Largeur de la liste du carnet : poignée entre la liste et la carte (séparateur vertical au clavier, glisser à la
// souris, double-clic : largeur d'origine), bornes 300 px et 60 % de la fenêtre, retenue (carnetListWidth), la carte
// suit (invalidateSize), cachée sous 860 px ; libellés des onglets fiche par fiche, là où la rangée les tient.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };
const SHOTS = process.env.CARNET_SHOTS;

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetLockMinutes: 240 })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', email: 'ana@example.org', phone: '+33 6 12 34 56 78', notes: 'Portraits', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] });
    await Carnet.save({ lastName: 'Keita', places: [{ city: 'Nantes', country: 'FR', lat: 47.22, lon: -1.55 }] });
    people = Carnet.list(); openBook(); setOrigin({ lat: 45.19, lon: 5.72, label: 'Grenoble' });
  });
  await p.waitForSelector('body:not(.locked)', T);
  const width = () => p.evaluate(() => Math.round(document.getElementById('listCol').getBoundingClientRect().width));
  const aria = () => p.evaluate(() => { const h = document.getElementById('colResize'); return { role: h.getAttribute('role'), o: h.getAttribute('aria-orientation'), now: +h.getAttribute('aria-valuenow'), min: +h.getAttribute('aria-valuemin'), max: +h.getAttribute('aria-valuemax'), label: h.getAttribute('aria-label'), tab: h.tabIndex }; });
  // Fiche par fiche (nom → { libellés montrés, pixels du nom coupés }).
  const cards = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#people > li.card')].map((li) => {
    const n = li.querySelector('.name'), words = [...li.querySelectorAll('.tab-label')].map((x) => getComputedStyle(x).position !== 'absolute');
    return [n.textContent, { words: words.every(Boolean), icons: !words.some(Boolean), cut: n.scrollWidth - n.clientWidth, text: [...li.querySelectorAll('[role="tab"]:not(.who)')].map((t) => t.textContent).join() }];
  })));
  const w0 = await width();
  const a0 = await aria();
  check('poignée : séparateur vertical nommé, focalisable, valeurs', a0.role === 'separator' && a0.o === 'vertical' && a0.tab === 0 && a0.label === 'Largeur de la liste' && a0.now === w0 && a0.min === 300 && a0.max === 768, JSON.stringify(a0) + ' ' + w0);
  await p.evaluate(() => { window.sizes = 0; const o = map.invalidateSize.bind(map); map.invalidateSize = (...x) => { window.sizes++; return o(...x); }; });
  await p.focus('#colResize');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  const w1 = await width();
  check('Flèche droite : +20 px, aria-valuenow suit, la carte est recalculée', w1 === w0 + 20 && (await aria()).now === w1 && await p.evaluate(() => window.sizes > 0), `${w0} → ${w1}`);
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
  check('Flèche gauche (×2) : −40 px', (await width()) === w0 - 20, await width());
  await p.keyboard.press('Home');
  check('Début : 300 px', (await width()) === 300, await width());
  await p.keyboard.press('End');
  check('Fin : 60 % de la fenêtre (768 px)', (await width()) === 768, await width());
  // Souris : glisser la poignée vers la gauche.
  const box = await p.locator('#colResize').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + 200);
  await p.mouse.down(); await p.mouse.move(box.x + box.width / 2 - 248, box.y + 200, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(300);
  const w2 = await width();
  check('souris : la poignée se glisse (≈ 520 px)', Math.abs(w2 - 520) <= 2, w2);
  check('liste élargie : libellés des onglets en texte', Object.values(await cards()).every((c) => c.words), JSON.stringify(await cards()));
  const mapW = await p.evaluate(() => [map.getSize().x, document.getElementById('map').clientWidth]);
  check('la carte occupe le reste (taille Leaflet à jour)', Math.abs(mapW[0] - mapW[1]) <= 1, JSON.stringify(mapW));
  if (SHOTS) {
    await p.hover('#people li.card >> nth=0');
    await p.evaluate(() => document.querySelector('#map .leaflet-tile-pane').hidden = true);
    await p.screenshot({ path: SHOTS + '/v11-wide-column.png' });
    await p.evaluate(() => document.querySelector('#map .leaflet-tile-pane').hidden = false);
  }
  await p.waitForTimeout(300);
  check('largeur retenue dans chrome.storage.local (carnetListWidth)', (await sw.evaluate(() => chrome.storage.local.get('carnetListWidth'))).carnetListWidth === w2);
  // Rechargement : même largeur (clé de session : le carnet se rouvre).
  await p.reload(); await p.waitForSelector('body:not(.locked)', T); await p.waitForTimeout(300);
  check('après rechargement : même largeur', (await width()) === w2, await width());
  await p.focus('#colResize'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(200);
  await p.reload(); await p.waitForSelector('body:not(.locked)', T); await p.waitForTimeout(300);
  check('flèche puis rechargement : la nouvelle largeur reste', (await width()) === w2 - 20, await width());
  await p.dblclick('#colResize'); await p.waitForTimeout(300);
  check('double-clic : largeur d’origine, réglage effacé', (await width()) === w0 && !('carnetListWidth' in await sw.evaluate(() => chrome.storage.local.get('carnetListWidth'))), await width());
  // Fenêtre plus étroite : 60 % au plus ; sous 860 px, la poignée disparaît (liste et carte empilées).
  await p.focus('#colResize'); await p.keyboard.press('End');
  await p.setViewportSize({ width: 1000, height: 800 }); await p.waitForTimeout(300);
  check('fenêtre rétrécie : la liste reste sous 60 %', (await width()) === 600, await width());
  await p.setViewportSize({ width: 800, height: 800 }); await p.waitForTimeout(300);
  check('sous 860 px : poignée cachée, liste pleine largeur', await p.isHidden('#colResize') && (await width()) > 700, await width());
  // Libellés des onglets (l'icône reste devant le mot) : à 380 px, le nom court les montre, le nom long reste en icônes, pas plus coupé qu'avec elles.
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);
  const settle = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))); // mesure faite (ResizeObserver puis image)
  const SHORT = 'Lou Kerbrat', LONG = 'Marie-Christine Delacroix-Martin';
  await p.evaluate(async () => {
    for (const [firstName, lastName] of [['Lou', 'Kerbrat'], ['Marie-Christine', 'Delacroix-Martin']]) await Carnet.save({ firstName, lastName, notes: 'x', places: [] });
    people = Carnet.list(); render();
  });
  await p.focus('#colResize'); await p.keyboard.press('Home'); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowRight'); await settle();
  const at380 = await cards();
  check('380 px : nom court avec ses mots et ses icônes, nom entier', (await width()) === 380 && at380[SHORT].words && at380[SHORT].cut <= 0 && at380[SHORT].text === 'Contacts,Réseaux,Notes', JSON.stringify(at380));
  const bare = await p.evaluate((n) => { const li = [...document.querySelectorAll('#people > li.card')].find((x) => x.querySelector('.name').textContent === n); li.classList.remove('tabs-labels'); const el = li.querySelector('.name'); return el.scrollWidth - el.clientWidth; }, LONG);
  check('380 px : nom long en icônes, pas plus coupé', at380[LONG].icons && at380[LONG].cut === bare, JSON.stringify([at380[LONG], bare]));
  await p.keyboard.press('Home'); await settle();
  const at300 = await cards();
  check('colonne rétrécie (300 px) : le nom court repasse en icônes', at300[SHORT].icons && at300[SHORT].cut <= 0, JSON.stringify(at300));
  await p.keyboard.press('End'); await settle();
  const at768 = await cards();
  check('colonne élargie : les deux ont leurs mots, noms entiers', [SHORT, LONG].every((n) => at768[n].words && at768[n].cut <= 0), JSON.stringify(at768));
  await p.keyboard.press('Home'); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowRight'); await settle();
  await p.fill('#where', 'kerbrat'); await settle();
  await p.focus('#colResize'); await p.keyboard.press('End'); await settle();
  await p.fill('#where', ''); await settle();
  check('fiche filtrée puis revenue : remesurée à la largeur du moment', (await cards())[LONG].words);
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})();
