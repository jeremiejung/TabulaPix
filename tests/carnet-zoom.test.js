// Cadrage d'une fiche choisie et zoom sur un photographe.
// - Fiche choisie : trait d'encre de 2 px (bord découpé en escalier), teinte plus forte, pixels rouges allumés, textes à 4,5:1.
// - Avec un départ, un clic sur la fiche (ou sur son marqueur) cadre le départ et le lieu de la distance (pays entier :
//   sa capitale), jamais plus près que la vue de ville (zoom 10).
// - Double-clic sur la fiche ou sur un marqueur : zoom 12 sur le lieu (celui du marqueur, sinon le plus proche du départ),
//   la fiche reste choisie ; sur un marqueur, pas le zoom de la carte. Infobulle du marqueur : « Double-clic pour zoomer ».
// - Aller-retour : un nouveau double-clic (ou Entrée) sur la même fiche, carte inchangée depuis le zoom, revient au cadrage
//   du départ et du lieu, avec le trait ; si la carte a bougé entre-temps, il zoome de nouveau.
// - Clavier : Entrée sur l'onglet du nom d'une fiche choisie zoome ; Échap relâche.
// - Mouvement réduit : la carte saute (aucune animation de zoom ni de glissement).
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
    const a = await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', places: [{ city: 'Paris', country: 'FR', lat: 48.86, lon: 2.35 }, { city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] });
    const b = await Carnet.save({ firstName: 'Bruno', lastName: 'Keita', places: [{ city: 'Grenoble', country: 'FR', lat: 45.19, lon: 5.72 }] });
    const c = await Carnet.save({ firstName: 'Carla', lastName: 'Ozola', places: [{ city: '', country: 'LV', lat: 56.95, lon: 24.11, whole: true }] });
    people = Carnet.list(); openBook(); render();
    setOrigin({ lat: 43.3, lon: 5.37, label: 'Marseille' });
    return { a: a.id, b: b.id, c: c.id };
  });
  await p.waitForSelector('body:not(.locked)', T);
  const card = (pid) => `#people li[data-id="${pid}"]`;
  const away = () => p.mouse.move(1270, 790);
  const far = async () => { await p.waitForFunction(() => !map._animatingZoom); await p.evaluate(() => map.setView([60, 30], 4, { animate: false })); };
  const settle = () => p.waitForTimeout(700);
  // Vue : le zoom, et si les points donnés sont dans la carte, à 20 px au moins du bord.
  const view = (pts) => p.evaluate((pts) => {
    const s = map.getSize();
    const inside = pts.map(([lat, lon]) => { const q = map.latLngToContainerPoint([lat, lon]); return q.x >= 20 && q.y >= 20 && q.x <= s.x - 20 && q.y <= s.y - 20; });
    return { z: map.getZoom(), inside, chosen: [...document.querySelectorAll('#people li.chosen')].map((li) => li.dataset.id) };
  }, pts);
  const ORIGIN = [43.3, 5.37], LYON = [45.76, 4.83], GRENOBLE = [45.19, 5.72], RIGA = [56.95, 24.11];

  // Style de la fiche choisie : trait d'encre de 2 px, pixels rouges allumés, survol distinct.
  await p.click(`${card(ids.b)} .card-body`); await away(); await settle();
  const st = await p.evaluate(([x, y]) => {
    const li = document.querySelector(`#people li[data-id="${x}"]`), other = document.querySelector(`#people li[data-id="${y}"]`);
    const after = getComputedStyle(li, '::after'), oa = getComputedStyle(other, '::after');
    const ink = getComputedStyle(document.body).color;
    return { bw: after.borderTopWidth, bc: after.borderTopColor, ink, clip: after.clipPath, otherContent: oa.content,
      corner: getComputedStyle(li.querySelector('.card-head')).backgroundImage.includes(getComputedStyle(document.documentElement).getPropertyValue('--pix').trim()) || /168, 48, 44|200, 70, 63/.test(getComputedStyle(li.querySelector('.card-head')).backgroundImage),
      bg: [getComputedStyle(li).backgroundColor, getComputedStyle(other).backgroundColor] };
  }, [ids.b, ids.a]);
  check('fiche choisie : trait d’encre de 2 px découpé en escalier, aucune autre fiche cernée', st.bw === '2px' && st.bc === st.ink && st.clip.startsWith('polygon') && (st.otherContent === 'none' || st.otherContent === 'normal'), JSON.stringify(st));
  check('fiche choisie : les deux pixels rouges allumés au coin', st.corner, JSON.stringify(st));
  await p.hover(`${card(ids.a)} .card-body`);
  const hov = await p.evaluate((x) => { const li = document.querySelector(`#people li[data-id="${x}"]`); return { after: getComputedStyle(li, '::after').borderTopWidth, chosen: li.classList.contains('chosen') }; }, ids.a);
  check('survol d’une autre fiche : pas de trait (distinct du choix)', hov.after !== '2px' && !hov.chosen, JSON.stringify(hov));
  await away();
  await p.keyboard.press('Escape');

  // Avec un départ : clic sur la fiche → départ et lieu le plus proche (Lyon, pas Paris) dans le cadre.
  await far();
  await p.click(`${card(ids.a)} .card-body`); await away(); await settle();
  let v = await view([ORIGIN, LYON]);
  check('clic, départ choisi : le départ et le lieu de la distance dans le cadre, zoom ≤ 10', v.inside.every(Boolean) && v.z <= 10 && v.z >= 6 && v.chosen.join() === ids.a, JSON.stringify(v));
  const lbl = await p.evaluate(() => { const r = document.querySelector('#map .crow-km span').getBoundingClientRect(), m = document.getElementById('map').getBoundingClientRect(); return r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom; });
  check('l’étiquette de distance est dans la carte', lbl);
  // Lieu très proche du départ : pas plus près que la vue de ville.
  await p.evaluate(() => setOrigin({ lat: 45.2, lon: 5.73, label: 'Grenoble' }));
  await p.keyboard.press('Escape'); await far();
  await p.click(`${card(ids.b)} .card-body`); await away(); await settle();
  v = await view([[45.2, 5.73], GRENOBLE]);
  check('lieu à 1 km du départ : zoom 10 au plus (la vue de ville)', v.z === 10 && v.inside.every(Boolean), JSON.stringify(v));
  await p.evaluate(() => setOrigin({ lat: 43.3, lon: 5.37, label: 'Marseille' }));
  // Pays entier : sa capitale (le point de la distance) et le départ.
  await p.keyboard.press('Escape'); await far();
  await p.click(`${card(ids.c)} .card-body`); await away(); await settle();
  v = await view([ORIGIN, RIGA]);
  check('pays entier : sa capitale et le départ dans le cadre', v.inside.every(Boolean) && v.z <= 5, JSON.stringify(v));
  // Clic sur un marqueur : la fiche choisie, même cadrage.
  await p.keyboard.press('Escape');
  await p.evaluate(() => map.setView([45.2, 5.7], 9, { animate: false }));
  await p.click(`#map .pin[data-id="${ids.b}"]`); await away(); await settle();
  v = await view([ORIGIN, GRENOBLE]);
  check('clic sur un marqueur : sa fiche choisie, le départ et le lieu dans le cadre', v.chosen.join() === ids.b && v.inside.every(Boolean), JSON.stringify(v));

  // Double-clic sur la fiche : zoom 12 sur le lieu le plus proche, la fiche reste choisie (fiche non choisie au départ).
  await p.keyboard.press('Escape'); await far();
  await p.dblclick(`${card(ids.a)} .card-body`); await away(); await settle();
  let c = await p.evaluate(() => ({ z: map.getZoom(), c: map.getCenter(), chosen: [...document.querySelectorAll('#people li.chosen')].map((li) => li.dataset.id), sel: String(getSelection()) }));
  check('double-clic sur une fiche : zoom 12 sur Lyon, la fiche choisie', c.z === 12 && Math.abs(c.c.lat - 45.76) < 0.02 && Math.abs(c.c.lng - 4.83) < 0.02 && c.chosen.join() === ids.a, JSON.stringify(c));
  check('double-clic sur une fiche : aucun mot sélectionné', c.sel === '', JSON.stringify(c));
  // Aller-retour : second double-clic, carte inchangée → retour au cadrage du départ et de Lyon, la fiche choisie.
  await p.dblclick(`${card(ids.a)} .card-body`); await away(); await settle();
  v = await view([ORIGIN, LYON]);
  check('second double-clic, carte inchangée : retour au départ et au lieu (zoom ≤ 10), la fiche choisie', v.inside.every(Boolean) && v.z <= 10 && v.chosen.join() === ids.a, JSON.stringify(v));
  await p.dblclick(`${card(ids.a)} .card-body`); await away(); await settle();
  check('troisième double-clic : de nouveau le zoom 12', (await p.evaluate(() => map.getZoom())) === 12);
  // Carte déplacée après le zoom : le double-clic zoome de nouveau au lieu de reculer.
  await p.evaluate(() => map.panBy([120, 0], { animate: false }));
  await p.dblclick(`${card(ids.a)} .card-body`); await away(); await settle();
  c = await p.evaluate(() => ({ z: map.getZoom(), c: map.getCenter() }));
  check('carte déplacée après le zoom : le double-clic zoome de nouveau sur Lyon', c.z === 12 && Math.abs(c.c.lat - 45.76) < 0.02 && Math.abs(c.c.lng - 4.83) < 0.02, JSON.stringify(c));
  // Fiche déjà choisie : le double-clic la laisse choisie.
  await far();
  await p.dblclick(`${card(ids.a)} .card-body`); await away(); await settle();
  c = await p.evaluate(() => ({ z: map.getZoom(), chosen: [...document.querySelectorAll('#people li.chosen')].map((li) => li.dataset.id) }));
  check('double-clic sur une fiche déjà choisie : zoom 12, la fiche reste choisie', c.z === 12 && c.chosen.join() === ids.a, JSON.stringify(c));
  // Double-clic sur un bouton de la fiche : pas de zoom.
  await far();
  await p.dblclick(`${card(ids.a)} .edit`); await p.waitForSelector('#personForm:not([hidden])', T);
  check('double-clic sur « Modifier » : le formulaire, pas de zoom sur la fiche', (await p.evaluate(() => map.getZoom())) < 12);
  await p.click('#pfCancel'); await p.waitForSelector('#personForm', { state: 'hidden', ...T });

  // Double-clic sur un marqueur : zoom 12 sur son lieu (Paris, pas le plus proche), fiche choisie, pas le zoom de la carte.
  await p.keyboard.press('Escape');
  await p.evaluate(() => { map.setView([47, 4], 6, { animate: false }); window.__mapDbl = 0; map.on('dblclick', () => window.__mapDbl++); });
  const title = await p.getAttribute(`#map .pin[data-id="${ids.a}"]`, 'title');
  check('infobulle du marqueur : le nom, le lieu et « Double-clic pour zoomer »', /Ana Zylberstein, Paris/.test(title) && /Double-clic pour zoomer/.test(title), title);
  const paris = await p.evaluate((x) => { const el = [...document.querySelectorAll(`#map .pin[data-id="${x}"]`)].find((e) => /Paris/.test(e.getAttribute('aria-label'))); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ids.a);
  await p.mouse.dblclick(paris.x, paris.y); await away(); await settle();
  c = await p.evaluate(() => ({ z: map.getZoom(), c: map.getCenter(), dbl: window.__mapDbl, chosen: [...document.querySelectorAll('#people li.chosen')].map((li) => li.dataset.id) }));
  check('double-clic sur un marqueur : zoom 12 sur son lieu (Paris), la fiche choisie', c.z === 12 && Math.abs(c.c.lat - 48.86) < 0.02 && Math.abs(c.c.lng - 2.35) < 0.02 && c.chosen.join() === ids.a, JSON.stringify(c));
  check('double-clic sur un marqueur : pas le zoom de la carte', c.dbl === 0, JSON.stringify(c));
  // Second double-clic sur le même marqueur : retour au cadrage (départ et lieu le plus proche), pas le zoom de la carte.
  const paris2 = await p.evaluate((x) => { const el = [...document.querySelectorAll(`#map .pin[data-id="${x}"]`)].find((e) => /Paris/.test(e.getAttribute('aria-label'))); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ids.a);
  await p.mouse.dblclick(paris2.x, paris2.y); await away(); await settle();
  v = await view([ORIGIN, LYON]);
  c = await p.evaluate(() => ({ dbl: window.__mapDbl }));
  check('second double-clic sur le marqueur : retour au départ et au lieu, pas le zoom de la carte', v.inside.every(Boolean) && v.z <= 10 && c.dbl === 0, JSON.stringify([v, c]));
  // Ailleurs sur la carte, le double-clic garde le zoom de la carte.
  await p.evaluate(() => map.setView([47, 4], 6, { animate: false }));
  await p.mouse.dblclick(1000, 300); await settle();
  check('double-clic sur un endroit vide : le zoom de la carte (7)', (await p.evaluate(() => map.getZoom())) === 7);
  await p.evaluate(() => map.closePopup());

  // Clavier : Entrée sur l'onglet du nom d'une fiche choisie zoome ; Échap relâche.
  await p.focus(`${card(ids.b)} [role="tab"].who`); await p.keyboard.press('Enter'); await settle();
  c = await p.evaluate(() => ({ z: map.getZoom(), chosen: [...document.querySelectorAll('#people li.chosen')].map((li) => li.dataset.id) }));
  check('Entrée sur une fiche non choisie : choisie, cadrée (zoom ≤ 10)', c.chosen.join() === ids.b && c.z <= 10, JSON.stringify(c));
  await p.keyboard.press('Enter'); await settle();
  c = await p.evaluate(() => ({ z: map.getZoom(), c: map.getCenter(), chosen: [...document.querySelectorAll('#people li.chosen')].map((li) => li.dataset.id) }));
  check('Entrée sur la fiche choisie : zoom 12 sur son lieu, toujours choisie', c.z === 12 && Math.abs(c.c.lat - 45.19) < 0.02 && c.chosen.join() === ids.b, JSON.stringify(c));
  await p.keyboard.press('Enter'); await settle();
  v = await view([ORIGIN, GRENOBLE]);
  check('Entrée une nouvelle fois : retour au départ et au lieu, toujours choisie', v.inside.every(Boolean) && v.z <= 10 && v.chosen.join() === ids.b, JSON.stringify(v));
  await p.keyboard.press('Escape');
  check('Échap : plus de fiche choisie', !(await p.$$('#people li.chosen')).length);
  // Un clic simple sur une fiche choisie la relâche toujours.
  await p.click(`${card(ids.b)} .card-body`); await p.waitForTimeout(50);
  await p.click(`${card(ids.b)} .card-body`); await p.waitForTimeout(50);
  check('clic simple sur la fiche choisie : relâchée', !(await p.$$('#people li.chosen')).length);

  // Mouvement réduit : ni animation de zoom ni glissement, la vue est posée aussitôt.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await away(); await far();
  const rm = await p.evaluate(([a, b]) => {
    let anim = 0; const on = () => anim++;
    map.on('zoomanim', on);
    const li = document.querySelector(`#people li[data-id="${a}"] .card-body`);
    li.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    const z1 = map.getZoom(), moving = !!(map._panAnim && map._panAnim._inProgress);
    const pin = document.querySelector(`#people li[data-id="${b}"] .card-body`);
    pin.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
    const z2 = map.getZoom(), moving2 = !!(map._panAnim && map._panAnim._inProgress);
    map.off('zoomanim', on);
    return { anim, z1, z2, moving, moving2 };
  }, [ids.a, ids.b]);
  check('mouvement réduit : la vue posée aussitôt, sans animation (clic puis double-clic)', rm.anim === 0 && !rm.moving && !rm.moving2 && rm.z1 <= 10 && rm.z1 > 4 && rm.z2 === 12, JSON.stringify(rm));

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
