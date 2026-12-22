// Fiche et carte : survol d'une fiche → ses marqueurs au rouge des pixels (et les deux pixels rouges au coin de la fiche),
// clic sur la fiche → ses lieux sur la carte (un lieu : vue de ville ; plusieurs : cadre ; pays entier : vue de pays),
// sans jamais ouvrir le formulaire ; nom très long : la rangée d'onglets reste sur une ligne (380 px et 300 px).
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const T = { timeout: 15000 };
const LONG = 'Anne-Marie de La Tour-Montgomery';

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1400, height: 860 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  const ids = await p.evaluate(async (long) => {
    await Carnet.create('phrase de test assez longue');
    const [fn, ...ln] = long.split(' ');
    const a = await Carnet.save({ firstName: fn, lastName: ln.join(' '), email: 'amt@example.org', website: 'https://amt.example.org', notes: 'Portrait.', places: [{ city: 'Nantes', country: 'FR', lat: 47.22, lon: -1.55 }] });
    const b = await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }, { city: 'Grenoble', country: 'FR', lat: 45.19, lon: 5.72 }] });
    const c = await Carnet.save({ lastName: 'Keita', places: [{ city: '', country: 'ML', lat: 12.65, lon: -8, whole: true }] });
    people = Carnet.list(); openBook(); render();
    return { a: a.id, b: b.id, c: c.id };
  }, LONG);
  await p.waitForSelector('body:not(.locked)', T);
  const card = (pid) => `#people li[data-id="${pid}"]`;
  const pinBg = (pid) => p.evaluate((x) => [...document.querySelectorAll(`#map .pin[data-id="${x}"]`)].map((el) => getComputedStyle(el, '::before').backgroundColor), pid);
  const red = await p.evaluate(() => { const d = document.createElement('i'); d.style.color = getComputedStyle(document.documentElement).getPropertyValue('--pix'); document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });

  // Survol d'une fiche : ses marqueurs passent au rouge, carrés ; les autres non ; fin du survol : retour à l'encre.
  await p.evaluate(() => map.setView([46.5, 2], 5, { animate: false }));
  const before = await pinBg(ids.b);
  await p.hover(`${card(ids.b)} .card-main`);
  const hot = await pinBg(ids.b), other = await pinBg(ids.a);
  const shape = await p.evaluate((x) => { const s = getComputedStyle(document.querySelector(`#map .pin[data-id="${x}"]`), '::before'); return { r: s.borderRadius, w: s.width, h: s.height }; }, ids.b);
  check('survol d’une fiche : ses deux marqueurs au rouge des pixels, carrés', hot.length === 2 && hot.every((c) => c === red) && shape.r === '0px' && shape.w === shape.h, JSON.stringify({ hot, red, shape }));
  check('survol : les marqueurs des autres fiches gardent l’encre', other.every((c) => c !== red), JSON.stringify(other));
  const corner = await p.evaluate((s) => getComputedStyle(document.querySelector(s + ' .card-head')).backgroundImage, card(ids.b));
  check('survol : les deux pixels rouges au coin de la fiche (escalier et rouges)', (corner.match(/gradient/g) || []).length >= 6 && corner.includes(red), corner.slice(0, 200));
  await p.mouse.move(1390, 850); await p.waitForTimeout(100);
  check('fin du survol : marqueurs revenus à l’encre, plus de pixels rouges', JSON.stringify(await pinBg(ids.b)) === JSON.stringify(before) && !(await p.evaluate((s) => getComputedStyle(document.querySelector(s + ' .card-head')).backgroundImage, card(ids.b))).includes(red));
  // Sens inverse : survol d'un marqueur → la fiche s'allume.
  await p.hover(`#map .pin[data-id="${ids.a}"]`);
  check('survol d’un marqueur : sa fiche prend les pixels rouges', (await p.evaluate((s) => getComputedStyle(document.querySelector(s + ' .card-head')).backgroundImage, card(ids.a))).includes(red));
  await p.mouse.move(1390, 850);

  // Clic sur la fiche : la carte va à son lieu, sans formulaire.
  const view = () => p.evaluate(() => ({ lat: map.getCenter().lat, lon: map.getCenter().lng, z: map.getZoom(), form: !document.getElementById('personForm').hidden, editing: !!editing }));
  await p.evaluate(() => map.setView([50, 14], 4, { animate: false }));
  await p.click(`${card(ids.a)} .card-main`); await p.waitForTimeout(700);
  let v = await view();
  check('clic sur une fiche (un lieu) : vue de ville sur Nantes, pas de formulaire', Math.abs(v.lat - 47.22) < 0.05 && Math.abs(v.lon + 1.55) < 0.05 && v.z === 10 && !v.form && !v.editing, JSON.stringify(v));
  check('clic : ses marqueurs restent rouges un instant (pulse)', await p.evaluate((x) => document.querySelector(`#map .pin[data-id="${x}"]`).classList.contains('pulse'), ids.a));
  await p.click(`${card(ids.b)} .card-main`); await p.waitForTimeout(700);
  v = await view();
  const inView = await p.evaluate(() => { const b = map.getBounds(); return b.contains([45.76, 4.83]) && b.contains([45.19, 5.72]); });
  check('clic sur une fiche (deux lieux) : les deux dans le cadre, pas de formulaire', inView && v.z <= 10 && v.z >= 6 && !v.form, JSON.stringify(v));
  await p.click(`${card(ids.c)} .card-main`); await p.waitForTimeout(700);
  v = await view();
  check('clic sur une fiche (pays entier) : vue de pays sur le Mali', Math.abs(v.lat - 12.65) < 0.1 && v.z === 5 && !v.form, JSON.stringify(v));
  await p.focus(`${card(ids.a)} [role="tab"].who`); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  v = await view();
  check('Entrée sur l’onglet du nom : même effet que le clic', Math.abs(v.lat - 47.22) < 0.05 && !v.form, JSON.stringify(v));
  await p.evaluate(() => map.setView([50, 14], 4, { animate: false }));
  await p.click(`${card(ids.a)} [role="tab"][id$="-t-contacts"]`); await p.waitForTimeout(300);
  check('clic sur un autre onglet : la carte ne bouge pas', (await view()).z === 4);

  // Changement d'onglet : la hauteur de la fiche s'anime (animateHeight, comme un dossier d'agences qui s'ouvre).
  await p.click(`${card(ids.a)} [role="tab"][id$="-t-notes"]`);
  check('changement d’onglet : hauteur animée (pix-grow)', await p.evaluate((s) => document.querySelector(s).getAnimations().some((x) => x.id === 'pix-grow'), card(ids.a)));
  await p.waitForTimeout(250);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.click(`${card(ids.a)} [role="tab"][id$="-t-contacts"]`);
  check('animation réduite : pas d’animation de hauteur', await p.evaluate((s) => !document.querySelector(s).getAnimations().some((x) => x.id === 'pix-grow'), card(ids.a)));
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  // « Réglages » indisponible pendant la modification d'une fiche.
  await p.click(`${card(ids.a)} .edit`); await p.waitForSelector('#personForm:not([hidden])', T);
  check('fiche en modification : « Réglages » indisponible', await p.isDisabled('#setBtn'));
  await p.click('#pfCancel'); await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  check('fiche refermée : « Réglages » de nouveau disponible', !(await p.isDisabled('#setBtn')));

  // Onglets : icônes, nom accessible et infobulle ; nom long coupé d'une ellipse, en entier dans l'infobulle.
  const tabsInfo = await p.evaluate((s) => [...document.querySelectorAll(s + ' [role="tab"]:not(.who)')].map((t) => ({ txt: t.textContent, title: t.title, svg: !!t.querySelector('svg') })), card(ids.a));
  check('Contacts, Réseaux, Notes : icône, mot en nom accessible et en infobulle', tabsInfo.map((x) => x.txt).join('|') === 'Contacts|Réseaux|Notes' && tabsInfo.every((x) => x.svg && x.title === x.txt), JSON.stringify(tabsInfo));
  const row = (w) => p.evaluate(([s, long]) => {
    const head = document.querySelector(s + ' .card-head'), kids = [...head.querySelectorAll('[role="tab"], .edit')];
    const tops = kids.map((k) => Math.round(k.getBoundingClientRect().top + k.getBoundingClientRect().height / 2));
    const name = head.querySelector('.who .name'), who = head.querySelector('.who');
    const r = head.getBoundingClientRect(), edit = head.querySelector('.edit').getBoundingClientRect();
    return { oneLine: Math.max(...tops) - Math.min(...tops) <= 4, cut: name.scrollWidth > name.clientWidth, title: who.title === long, editIn: edit.right <= r.right + 1, editOne: edit.height < 30, side: document.querySelector('.side').getBoundingClientRect().width, labels: getComputedStyle(head.querySelector('.tab-label')).position };
  }, [card(ids.a), LONG]);
  const wide = await row();
  check('liste plafonnée vers 380 px (1400 px de large)', wide.side <= 381 && wide.side >= 370, JSON.stringify(wide));
  check('nom long à 380 px : une seule ligne, nom coupé, nom entier dans l’infobulle, « Modifier » sur une ligne', wide.oneLine && wide.cut && wide.title && wide.editIn && wide.editOne && wide.labels === 'absolute', JSON.stringify(wide));
  await p.setViewportSize({ width: 1000, height: 800 }); await p.waitForTimeout(150);
  const narrow = await row();
  check('nom long à 300 px : une seule ligne', narrow.side <= 301 && narrow.oneLine && narrow.editIn && narrow.editOne, JSON.stringify(narrow));
  // Sous 860 px : la liste prend la largeur, les mots reviennent à côté des icônes (requête de conteneur).
  await p.setViewportSize({ width: 820, height: 900 }); await p.waitForTimeout(150);
  const full = await row();
  check('sous 860 px, liste large : mots à côté des icônes, une ligne', full.labels === 'static' && full.oneLine, JSON.stringify(full));
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await p.click(`${card(ids.c)} .card-main`); await p.waitForTimeout(800);
  const mapTop = await p.evaluate(() => { const r = document.getElementById('map').getBoundingClientRect(); return r.top >= -1 && r.top < innerHeight; });
  check('sous 860 px : la carte revient dans la vue au clic sur une fiche', mapTop);
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
