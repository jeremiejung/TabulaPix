// Distances à vol d'oiseau : pas d'icône, l'infobulle et le texte accessible ; survol ou focus d'une fiche (ou de son
// marqueur) → un seul trait en tirets du départ à son lieu le plus proche, la distance en étiquette en son milieu ;
// aucun sans départ.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };
const SHOT = process.env.CARNET_SHOT;

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOT ? 2 : 1 });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetUnit: 'km' })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey'));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  const ids = await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    const a = await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }, { city: 'Grenoble', country: 'FR', lat: 45.19, lon: 5.72 }] });
    const c = await Carnet.save({ lastName: 'Keita', places: [{ city: '', country: 'ML', lat: 12.65, lon: -8, whole: true }] });
    const n = await Carnet.save({ lastName: 'Sanspoint', places: [] });
    people = Carnet.list(); openBook(); render();
    return { a: a.id, c: c.id, n: n.id };
  });
  await p.waitForSelector('body:not(.locked)', T);
  const card = (pid) => `#people li[data-id="${pid}"]`;
  // Les traits présents sur la carte : leurs deux extrémités.
  const lines = () => p.evaluate(() => { const out = []; map.eachLayer((l) => { if (l instanceof L.Polyline && l.options.className === 'crow-line') out.push(l.getLatLngs().map((q) => [q.lat, q.lng])); }); return out; });
  const away = () => p.mouse.move(1270, 790);
  const is = (l, to) => JSON.stringify(l) === JSON.stringify([[[45.19, 5.0], to]]);

  const label = () => p.evaluate(() => { const el = document.querySelector('#map .crow-km span'); return el ? el.textContent : null; });
  check('aucune icône d’oiseau', (await p.$$('#people .bird, #people .dist svg')).length === 0);
  await p.hover(`${card(ids.a)} .card-main`);
  check('sans départ : aucun trait au survol', (await lines()).length === 0);
  await away();

  await p.evaluate(() => setOrigin({ lat: 45.19, lon: 5.0, label: 'Repère' }));
  const r = await p.evaluate((x) => {
    const li = document.querySelector(`#people li[data-id="${x}"]`), d = document.getElementById(li.querySelector('.who').getAttribute('aria-describedby'));
    return { title: d.title, svg: !!li.querySelector('.dist svg, .bird'), text: d.textContent, km: li.querySelector('.km').textContent };
  }, ids.a);
  check('avec un départ : pas d’oiseau, infobulle « Distance à vol d’oiseau (en ligne droite) »', !r.svg && r.title === 'Distance à vol d\'oiseau (en ligne droite)', JSON.stringify(r));
  check('texte accessible de la distance : « à vol d’oiseau »', /km à vol d'oiseau$/.test(r.text), r.text);
  check('toujours aucune icône d’oiseau', (await p.$$('#people .bird')).length === 0);

  await p.hover(`${card(ids.a)} .card-main`);
  let l = await lines();
  check('survol d’une fiche : un seul trait, du départ au lieu le plus proche', is(l, [45.19, 5.72]), JSON.stringify(l));
  const lab = await p.evaluate(() => { const el = document.querySelector('#map .crow-km span'), s = getComputedStyle(el), b = el.getBoundingClientRect(), path = document.querySelector('#map path.crow-line').getBoundingClientRect(); return { text: el.textContent, radius: s.borderRadius, arrow: getComputedStyle(el, '::before').content, cx: b.x + b.width / 2, cy: b.y + b.height / 2, px: path.x + path.width / 2, py: path.y + path.height / 2 }; });
  check('étiquette au milieu du trait : la distance de la fiche, coins droits, sans flèche', lab.text === r.km && lab.radius === '0px' && (lab.arrow === 'none' || lab.arrow === 'normal') && Math.abs(lab.cx - lab.px) < 3 && Math.abs(lab.cy - lab.py) < 3, JSON.stringify(lab));
  const look = await p.evaluate(() => { const el = document.querySelector('#map path.crow-line'), s = getComputedStyle(el); const d = document.createElement('i'); d.style.color = 'var(--pix)'; document.body.append(d); const red = getComputedStyle(d).color; d.remove(); return { red, stroke: s.stroke, dash: el.getAttribute('stroke-dasharray'), w: el.getAttribute('stroke-width'), inert: !el.classList.contains('leaflet-interactive') }; });
  check('trait : tirets, rouge des pixels, 2 px, inerte', look.stroke === look.red && look.dash === '6 6' && look.w === '2' && look.inert, JSON.stringify(look));
  const cas = await p.evaluate(() => { const c = document.querySelector('#map path.crow-case'), l = document.querySelector('#map path.crow-line'); return c && { stroke: getComputedStyle(c).stroke, w: c.getAttribute('stroke-width'), dash: c.getAttribute('stroke-dasharray'), under: !!(c.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING), d: c.getAttribute('d') === l.getAttribute('d'), inert: !c.classList.contains('leaflet-interactive') }; });
  check('liseré blanc de 4 px sous le tireté, même tracé, inerte', cas && cas.stroke === 'rgb(255, 255, 255)' && cas.w === '4' && !cas.dash && cas.under && cas.d && cas.inert, JSON.stringify(cas));
  if (SHOT) { // capture : cadrage sur le trait, sans les fausses tuiles
    await p.evaluate(() => { map.setView([45.19, 5.36], 10, { animate: false }); document.querySelector('#map .leaflet-tile-pane').hidden = true; });
    await p.screenshot({ path: SHOT });
    await p.evaluate(() => { document.querySelector('#map .leaflet-tile-pane').hidden = false; });
  }
  await p.hover(`${card(ids.c)} .card-main`);
  l = await lines();
  check('autre fiche (pays entier) : un seul trait, vers la capitale', is(l, [12.65, -8]), JSON.stringify(l));
  check('pays entier : étiquette approchée « ≈ … km », une seule', /^≈ [\d\s\u202f]+ km$/.test(await label()) && (await p.$$('#map .crow-km span')).length === 1, await label());
  await away();
  check('fin du survol : plus de trait ni d’étiquette', (await lines()).length === 0 && (await label()) === null);
  await p.evaluate((x) => { applyUnit('mi'); highlight(x, true); }, ids.a);
  check('étiquette dans l’unité choisie (miles)', / mi$/.test(await label()), await label());
  await p.evaluate((x) => { highlight(x, false); applyUnit('km'); }, ids.a);
  check('fin de la mise en avant : étiquette retirée avec le trait', (await label()) === null && (await lines()).length === 0);
  await p.focus(`${card(ids.a)} .who`);
  check('focus dans une fiche : le trait', (await lines()).length === 1);
  await p.focus('#where');
  check('focus sorti : plus de trait', (await lines()).length === 0);
  await p.evaluate(() => map.setView([45.3, 5.3], 8, { animate: false }));
  await p.hover(`#map .pin[data-id="${ids.a}"] >> nth=0`);
  l = await lines();
  check('survol d’un marqueur : le trait vers le lieu le plus proche', is(l, [45.19, 5.72]), JSON.stringify(l));
  await away();
  for (const [nom, act] of [['départ effacé', () => setOrigin(null)], ['fiche ouverte', () => openForm(null)], ['verrou', () => { Carnet.lock(); onLocked(); }]]) {
    await p.evaluate(() => { if (editing) closeForm(false); setOrigin({ lat: 45.19, lon: 5.0, label: 'Repère' }); });
    await p.evaluate((x) => highlight(x, true), ids.a);
    const before = (await lines()).length;
    await p.evaluate(act);
    check(`${nom} : plus de trait`, before === 1 && (await lines()).length === 0, before);
  }
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})();
