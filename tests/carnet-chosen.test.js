// Fiche choisie : un clic (ou Entrée sur l'onglet du nom) la choisit — fond soulevé et trait d'encre, aria-current,
// marqueurs rouges et trait du départ qui restent après le survol ; le survol d'une autre fiche la remplace un instant ;
// un second clic, un clic sur une autre fiche, un clic sur la carte, Échap ou un filtre qui la cache la relâchent.
// Corps de la fiche : le lieu d'abord, à droite la distance et « Itinéraire », partage et « Modifier » dessous (pix-quiet).
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetUnit: 'km' })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey'));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  const ids = await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    const a = await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] });
    const b = await Carnet.save({ firstName: 'Bruno', lastName: 'Keita', places: [{ city: 'Grenoble', country: 'FR', lat: 45.19, lon: 5.72 }] });
    people = Carnet.list(); openBook(); render();
    setOrigin({ lat: 45.5, lon: 5.0, label: 'Repère' });
    map.setView([45.5, 5.2], 8, { animate: false });
    return { a: a.id, b: b.id };
  });
  await p.waitForSelector('body:not(.locked)', T);
  const card = (pid) => `#people li[data-id="${pid}"]`;
  const away = () => p.mouse.move(1270, 790);
  const state = () => p.evaluate(() => {
    const ends = []; map.eachLayer((l) => { if (l instanceof L.Polyline && l.options.className === 'crow-line') ends.push(l.getLatLngs()[1].lat); });
    return { chosen: [...document.querySelectorAll('#people li.chosen')].map((li) => li.dataset.id), current: [...document.querySelectorAll('#people li[aria-current="true"]')].map((li) => li.dataset.id),
      hot: [...new Set([...document.querySelectorAll('#map .pin.hot')].map((el) => el.dataset.id))], ends, label: document.querySelector('#map .crow-km span')?.textContent || null };
  });

  // Corps : le lieu ; sur sa rangée à droite, la distance en gras puis « Itinéraire » ; les autres actions dessous, discrètes.
  const body = await p.evaluate((s) => {
    const li = document.querySelector(s), box = (q) => li.querySelector(q).getBoundingClientRect();
    const place = li.querySelector('.panel-places .place'), km = li.querySelector('.km');
    const share = li.querySelector('.share'), cs = getComputedStyle(share);
    return { order: [...li.querySelector('.card-main').children].map((x) => x.className), sameRow: Math.abs(box('.place').top - box('.card-go').top) < 6, route: !!li.querySelector('.card-go > .dist + a.route') && box('.route').left >= box('.dist').right && Math.abs(box('.route').top + box('.route').bottom - box('.dist').top - box('.dist').bottom) < 8, right: box('.card-go').right > box('.place').right,
      bold: Number(getComputedStyle(km).fontWeight) >= 650, placeW: Number(getComputedStyle(place).fontWeight), below: box('.card-acts').top >= box('.place').bottom - 1,
      bg: cs.backgroundColor, border: cs.borderTopColor, h: box('.share').height, caretW: box('.share-more').width };
  }, card(ids.a));
  check('corps : lieu puis actions ; distance en gras puis « Itinéraire » sur la rangée du lieu, à droite', body.order.join('|') === 'card-top|card-acts' && body.sameRow && body.route && body.right && body.bold && body.placeW >= 600 && body.below, JSON.stringify(body));
  check('actions discrètes au repos : fond et bord transparents, cibles de 24 px', body.bg === 'rgba(0, 0, 0, 0)' && body.border === 'rgba(0, 0, 0, 0)' && body.h >= 24 && body.caretW >= 24, JSON.stringify(body));
  await p.hover(`${card(ids.a)} .edit`);
  const hov = await p.evaluate((s) => { const cs = getComputedStyle(document.querySelector(s + ' .edit')); return { bg: cs.backgroundColor, border: cs.borderTopColor }; }, card(ids.a));
  check('survol d’une action : le bord et le fond d’un bouton', hov.bg !== 'rgba(0, 0, 0, 0)' && hov.border !== 'rgba(0, 0, 0, 0)', JSON.stringify(hov));
  await away();

  // Clic : choisie, et ce qui suit le survol reste après.
  check('au départ : aucune fiche choisie', (await state()).chosen.length === 0);
  await p.click(`${card(ids.a)} .card-body`);
  await away(); await p.waitForTimeout(50);
  let s = await state();
  check('clic : fiche choisie (aria-current), marqueur rouge et trait restent après le survol', s.chosen.join() === ids.a && s.current.join() === ids.a && s.hot.join() === ids.a && s.ends.join() === '45.76' && !!s.label, JSON.stringify(s));
  // Fiche « soulevée » (mode clair) : fond plus clair qu'une fiche normale, nom au moins aussi contrasté.
  await p.emulateMedia({ colorScheme: 'light' });
  const lift = await p.evaluate((pids) => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const lum = (css) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = css; cv.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map((v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b; };
    return pids.map((q) => { const li = document.querySelector(`#people li[data-id="${q}"]`);
      const name = lum(getComputedStyle(li.querySelector('.tab.who .name')).color), head = lum(getComputedStyle(li.querySelector('.card-head')).backgroundColor);
      return { body: lum(getComputedStyle(li).backgroundColor), name: (Math.max(name, head) + .05) / (Math.min(name, head) + .05) }; });
  }, [ids.a, ids.b]);
  check('fiche choisie : plus claire qu’une fiche normale, nom au moins aussi contrasté', lift[0].body > lift[1].body && lift[0].name >= lift[1].name, JSON.stringify(lift));
  // Survol d'une autre fiche : elle prend la main un instant ; fin du survol : la fiche choisie revient.
  await p.hover(`${card(ids.b)} .card-body`);
  s = await state();
  check('survol d’une autre fiche : ses marqueurs et son trait, la fiche choisie reste soulevée', s.hot.join() === ids.b && s.ends.join() === '45.19' && s.chosen.join() === ids.a, JSON.stringify(s));
  await away(); await p.waitForTimeout(50);
  s = await state();
  check('fin du survol : la fiche choisie revient (marqueur, trait)', s.hot.join() === ids.a && s.ends.join() === '45.76', JSON.stringify(s));
  // Second clic : relâchée.
  await p.click(`${card(ids.a)} .card-body`); await away(); await p.waitForTimeout(50);
  s = await state();
  check('second clic : plus de fiche choisie, ni marqueur rouge ni trait', !s.chosen.length && !s.current.length && !s.hot.length && !s.ends.length, JSON.stringify(s));
  // Clic sur une autre fiche : elle prend la place.
  await p.click(`${card(ids.a)} .card-body`); await p.click(`${card(ids.b)} .card-body`); await away(); await p.waitForTimeout(50);
  s = await state();
  check('clic sur une autre fiche : elle est choisie à la place', s.chosen.join() === ids.b && s.hot.join() === ids.b, JSON.stringify(s));
  // Échap.
  await p.keyboard.press('Escape');
  check('Échap : plus de fiche choisie', !(await state()).chosen.length);
  // Clavier : Entrée sur l'onglet du nom.
  await p.focus(`${card(ids.a)} [role="tab"].who`); await p.keyboard.press('Enter');
  await p.focus('#where'); await p.waitForTimeout(50);
  s = await state();
  check('Entrée sur l’onglet du nom : fiche choisie, qui reste quand le focus part', s.chosen.join() === ids.a && s.hot.join() === ids.a && s.ends.join() === '45.76', JSON.stringify(s));
  // Menu de partage ouvert : Échap ferme le menu, la fiche reste choisie.
  await p.click(`${card(ids.a)} .share-more`); await p.waitForSelector('#shareMenu:not([hidden])', T);
  await p.keyboard.press('Escape');
  check('Échap dans le menu de partage : le menu se ferme, la fiche reste choisie', (await p.isHidden('#shareMenu')) && (await state()).chosen.join() === ids.a);
  // Modification ouverte puis refermée : le choix tient.
  await p.click(`${card(ids.a)} .edit`); await p.waitForSelector('#personForm:not([hidden])', T);
  await p.click('#pfCancel'); await p.waitForSelector('#personForm', { state: 'hidden', ...T }); await away(); await p.waitForTimeout(50);
  s = await state();
  check('modification ouverte puis annulée : la fiche reste choisie, marqueur et trait reviennent', s.chosen.join() === ids.a && s.hot.join() === ids.a && s.ends.join() === '45.76', JSON.stringify(s));
  // Clic sur un endroit vide de la carte.
  await p.mouse.click(900, 700); await p.waitForTimeout(100);
  s = await state();
  check('clic sur la carte : plus de fiche choisie', !s.chosen.length && !s.hot.length && !s.ends.length, JSON.stringify(s));
  await p.evaluate(() => map.closePopup());
  // Clic sur un marqueur : la fiche est choisie (et montrée).
  await p.click(`#map .pin[data-id="${ids.b}"]`); await away(); await p.waitForTimeout(50);
  s = await state();
  check('clic sur un marqueur : sa fiche choisie', s.chosen.join() === ids.b && s.hot.join() === ids.b, JSON.stringify(s));
  // Filtre qui cache la fiche choisie : plus de choix, même quand elle revient.
  await p.fill('#where', 'Zylb'); await p.waitForTimeout(400);
  s = await state();
  check('filtre qui cache la fiche choisie : plus de fiche choisie', !s.chosen.length && !s.hot.length, JSON.stringify(s));
  await p.fill('#where', ''); await p.waitForTimeout(400);
  check('filtre retiré : la fiche revient sans être choisie', !(await state()).chosen.length && (await p.$$('#people li.card')).length === 2);
  // Fiche choisie supprimée : plus de choix.
  await p.click(`${card(ids.a)} .card-body`); await away();
  await p.evaluate(async (x) => { await Carnet.remove(x); people = Carnet.list(); render(); }, ids.a);
  s = await state();
  check('fiche choisie supprimée : plus de fiche choisie, ni trait', !s.chosen.length && !s.ends.length, JSON.stringify(s));
  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
