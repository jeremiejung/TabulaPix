// Fiches en dossiers : onglets « Prénom Nom » (lieux), « Contacts », « Réseaux », « Notes » (rôles ARIA, flèches),
// onglets vides grisés et sautés, « Modifier » seule entrée vers le formulaire, clic sur un marqueur sans modification.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 860 } });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  const ids = await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    const a = await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', email: 'ana@example.org', phone: '+33 6 12 34 56 78', website: 'https://ana.example.org', links: ['https://instagram.com/ana', 'https://a.example/1', 'https://b.example/2'], notes: 'Drone, anglais.', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }, { city: 'Grenoble', country: 'FR', lat: 45.19, lon: 5.72 }] });
    const b = await Carnet.save({ firstName: 'Bo', lastName: 'Sans', places: [{ city: 'Riga', country: 'LV', lat: 56.95, lon: 24.1 }] });
    people = Carnet.list(); openBook(); render();
    return { a: a.id, b: b.id };
  });
  await p.waitForSelector('body:not(.locked)', T);
  const card = (pid) => `#people li[data-id="${pid}"]`;
  const tab = (pid, t) => `${card(pid)} [role="tab"][id$="-t-${t}"]`;
  const state = (pid) => p.evaluate((sel) => {
    const li = document.querySelector(sel);
    return {
      tabs: [...li.querySelectorAll('[role="tab"]')].map((t) => ({ text: t.textContent, sel: t.getAttribute('aria-selected'), dis: t.getAttribute('aria-disabled') === 'true', ti: t.dataset.ti !== undefined ? Number(t.dataset.ti) : t.tabIndex, ctl: t.getAttribute('aria-controls') })),
      shown: [...li.querySelectorAll('[role="tabpanel"]')].filter((x) => !x.hidden).map((x) => x.id.split('-p-').pop()),
      list: li.querySelector('[role="tablist"]').getAttribute('aria-label'),
    };
  }, card(pid));

  const s0 = await state(ids.a);
  check('quatre onglets : « Ana Zylberstein », Contacts, Réseaux, Notes ; liste d’onglets nommée', s0.tabs.map((t) => t.text).join('|') === 'Ana Zylberstein|Contacts|Réseaux|Notes' && s0.list === 'Ana Zylberstein', JSON.stringify(s0));
  check('par défaut : onglet du nom choisi, panneau des lieux seul visible', s0.tabs[0].sel === 'true' && s0.tabs.slice(1).every((t) => t.sel === 'false') && JSON.stringify(s0.shown) === '["places"]', JSON.stringify(s0));
  check('tabindex itinérant dans la fiche : 0 sur l’onglet choisi, -1 ailleurs', s0.tabs.map((t) => t.ti).join() === '0,-1,-1,-1');
  check('chaque onglet commande son panneau (aria-controls / aria-labelledby)', await p.evaluate((sel) => [...document.querySelectorAll(sel + ' [role="tab"]')].every((t) => { const pn = document.getElementById(t.getAttribute('aria-controls')); return pn && pn.getAttribute('role') === 'tabpanel' && pn.getAttribute('aria-labelledby') === t.id; }), card(ids.a)));
  const places = await p.textContent(`${card(ids.a)} .panel-places`);
  check('lieux : lieu principal et « aussi : Grenoble »', /Lyon · France/.test(places) && /aussi : Grenoble/.test(places), places);
  check('onglet du nom : nom accessible « Lieux », nom et repère visibles', (await p.getAttribute(tab(ids.a, 'places'), 'aria-label')) === 'Lieux' && await p.evaluate((s) => { const b = document.querySelector(s); return b.querySelector('.name').textContent === 'Ana Zylberstein' && !!b.querySelector('svg[aria-hidden="true"]'); }, tab(ids.a, 'places')), await p.getAttribute(tab(ids.a, 'places'), 'aria-label'));
  check('titre h3 de la fiche : nom, lieu ; aussi', (await p.textContent(`${card(ids.a)} h3.card-name`)) === 'Ana Zylberstein, Lyon ; aussi : Grenoble', await p.textContent(`${card(ids.a)} h3.card-name`));
  const nameInk = await p.evaluate((s) => { const n = document.querySelector(s + ' .name'); const before = getComputedStyle(n); const r = [before.color, before.fontWeight]; return r; }, tab(ids.a, 'places'));
  check('nom à l’encre et en gras', Number(nameInk[1]) >= 700, JSON.stringify(nameInk));
  check('panneaux sans rien à atteindre : pas d’arrêt de Tab (pas de tabindex)', await p.evaluate((s) => [...document.querySelectorAll(s + ' [role="tabpanel"]')].every((x) => !x.hasAttribute('tabindex')), card(ids.a)));
  check('« Modifier » et le partage sous le lieu, dans la rangée d’actions ; rangée d’onglets pour lire seulement', await p.evaluate((s) => { const li = document.querySelector(s), acts = li.querySelector('.card-main > .card-top + .card-acts'); return !!acts && acts.contains(li.querySelector('.edit')) && acts.contains(li.querySelector('.share-split')) && !li.querySelector('.card-head .edit, .card-head .share, .card-head .share-more') && [...li.querySelector('.card-head').querySelectorAll('button')].every((b) => b.getAttribute('role') === 'tab'); }, card(ids.a)));
  check('« Modifier » : un crayon (pas l’icône « organiser »)', await p.evaluate((s) => /M10\.5 2\.8/.test(document.querySelector(s + ' .edit svg').innerHTML), card(ids.a)));

  await p.click(tab(ids.a, 'contacts'));
  const s1 = await state(ids.a);
  check('« Contacts » : son panneau seul, e-mail et téléphone avec copier, liens mailto et tel', JSON.stringify(s1.shown) === '["contacts"]' && s1.tabs[1].sel === 'true' && await p.isVisible(`${card(ids.a)} a[href="mailto:ana@example.org"]`) && await p.isVisible(`${card(ids.a)} a[href="tel:+33612345678"]`) && await p.isVisible(`${card(ids.a)} .copy-email`) && await p.isVisible(`${card(ids.a)} .copy-phone`), JSON.stringify(s1));
  check('« Contacts » ouvert : pas de formulaire', await p.evaluate(() => document.getElementById('personForm').hidden));
  await p.click(tab(ids.a, 'social'));
  const soc = await p.$$eval(`${card(ids.a)} .panel-social a`, (l) => l.map((a) => ({ t: a.textContent, v: !a.hidden })));
  check('« Réseaux » : site et liens, tous montrés', soc.length === 4 && soc.every((x) => x.v) && !(await p.$(`${card(ids.a)} .panel-social .more`)), JSON.stringify(soc));
  const ink = await p.evaluate((s) => { const c = (q) => { const a = document.querySelector(s + ' ' + q); return a && [getComputedStyle(a).color, getComputedStyle(a).fontWeight, getComputedStyle(a).textDecorationLine].join(); }; return [c('.panel-social a'), c('.panel-contacts a[href^="mailto"]')]; }, card(ids.a));
  check('liens de « Réseaux » et de « Contacts » : même couleur, même graisse, même soulignement', ink[0] && ink[0] === ink[1], JSON.stringify(ink));
  await p.click(tab(ids.a, 'notes'));
  check('« Notes » : le texte des notes', (await p.textContent(`${card(ids.a)} .panel-notes`)) === 'Drone, anglais.' && JSON.stringify((await state(ids.a)).shown) === '["notes"]');
  await p.click(tab(ids.a, 'places'));
  check('onglet du nom : retour aux lieux, sans formulaire', JSON.stringify((await state(ids.a)).shown) === '["places"]' && await p.evaluate(() => document.getElementById('personForm').hidden));

  // Onglets vides : grisés, non choisis au clic, sautés au clavier.
  const sb = await state(ids.b);
  check('fiche sans contacts, liens ni notes : trois onglets grisés (aria-disabled)', sb.tabs.slice(1).every((t) => t.dis) && !sb.tabs[0].dis, JSON.stringify(sb.tabs));
  await p.click(tab(ids.b, 'notes'), { force: true });
  check('onglet grisé : un clic ne change rien', JSON.stringify((await state(ids.b)).shown) === '["places"]');
  check('onglet grisé : estompé', await p.evaluate((sel) => Number(getComputedStyle(document.querySelector(sel)).opacity) < 0.6, tab(ids.b, 'notes')));

  // Clavier : flèches, Début, Fin.
  await p.focus(tab(ids.a, 'places'));
  await p.keyboard.press('ArrowRight');
  check('flèche droite : « Contacts » choisi et sous le focus', await p.evaluate((sel) => document.activeElement === document.querySelector(sel) && document.activeElement.getAttribute('aria-selected') === 'true', tab(ids.a, 'contacts')));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  check('flèche droite, deux fois : « Notes »', await p.evaluate((sel) => document.activeElement === document.querySelector(sel), tab(ids.a, 'notes')));
  await p.keyboard.press('ArrowRight');
  check('flèche droite au bout : retour au nom', await p.evaluate((sel) => document.activeElement === document.querySelector(sel), tab(ids.a, 'places')));
  await p.keyboard.press('ArrowLeft');
  check('flèche gauche depuis le nom : « Notes »', await p.evaluate((sel) => document.activeElement === document.querySelector(sel), tab(ids.a, 'notes')));
  // ↑ / ↓ d'une fiche à l'autre (sur l'onglet du nom), Début / Fin : première et dernière fiche.
  const order = await p.evaluate(() => [...document.querySelectorAll('#people > li.card')].map((li) => li.dataset.id));
  const onWho = (id) => p.evaluate((i) => document.activeElement.matches(`li[data-id="${i}"] [role="tab"].who`), id);
  await p.focus(tab(order[0], 'places')); await p.keyboard.press('ArrowDown');
  check('flèche bas : l’onglet du nom de la fiche suivante', await onWho(order[1]));
  await p.keyboard.press('ArrowUp');
  check('flèche haut : retour à la fiche précédente', await onWho(order[0]));
  await p.keyboard.press('ArrowUp');
  check('flèche haut sur la première : rien ne bouge', await onWho(order[0]));
  await p.keyboard.press('End');
  check('Fin : la dernière fiche', await onWho(order[order.length - 1]));
  await p.keyboard.press('Home');
  check('Début : la première fiche', await onWho(order[0]));
  const ja = order.indexOf(ids.a), down = ja < order.length - 1;
  await p.focus(tab(ids.a, 'notes')); await p.keyboard.press(down ? 'ArrowDown' : 'ArrowUp');
  check('depuis un autre onglet : la flèche va au nom de la fiche voisine', await onWho(order[down ? ja + 1 : ja - 1]));
  await p.focus(tab(ids.b, 'places')); await p.keyboard.press('ArrowRight');
  check('fiche aux onglets vides : la flèche reste sur le nom', await p.evaluate((sel) => document.activeElement === document.querySelector(sel), tab(ids.b, 'places')));

  // Onglet gardé d'un rendu à l'autre.
  await p.click(tab(ids.a, 'contacts'));
  await p.evaluate(() => render());
  check('onglet choisi gardé après un nouveau rendu', JSON.stringify((await state(ids.a)).shown) === '["contacts"]');
  await p.click(tab(ids.a, 'places'));

  // « Modifier » : seule entrée vers le formulaire.
  const edit = await p.evaluate((sel) => { const b = document.querySelector(sel + ' .edit'); return { text: b.textContent, aria: b.getAttribute('aria-label') }; }, card(ids.a));
  check('« Modifier », nommé « Modifier la fiche de Ana Zylberstein »', edit.text === 'Modifier' && edit.aria === 'Modifier la fiche de Ana Zylberstein', JSON.stringify(edit));
  await p.click(`${card(ids.a)} .panel-places`);
  check('clic dans la fiche : pas de formulaire', await p.evaluate(() => document.getElementById('personForm').hidden));
  await p.click(`${card(ids.a)} .edit`);
  check('« Modifier » ouvre le formulaire de la fiche', await p.evaluate((pid) => !document.getElementById('personForm').hidden && editing && editing.id === pid, ids.a));
  await p.click('#pfCancel');
  check('Annuler : le focus revient sur « Modifier »', await p.evaluate((sel) => document.activeElement === document.querySelector(sel + ' .edit'), card(ids.a)));

  // Marqueur cliqué sans formulaire ouvert : la fiche est montrée et choisie, jamais modifiée.
  await p.evaluate(() => map.setView([50, 14], 4, { animate: false }));
  await p.click(`#map .pin[data-id="${ids.b}"]`);
  await p.waitForTimeout(200);
  check('clic sur un marqueur : pas de formulaire, la fiche sous le focus et en avant', await p.evaluate((pid) => document.getElementById('personForm').hidden && document.activeElement.closest('li').dataset.id === pid && document.querySelector(`#people li[data-id="${pid}"]`).classList.contains('chosen'), ids.b)); // la carte cadre la fiche : le marqueur quitte la souris, la fiche reste choisie

  // Allure de dossier : une seule couleur de dossier, rangée d'onglets plus teintée, escalier au coin droit.
  const look = await p.evaluate(() => [...document.querySelectorAll('#people li.card')].map((li) => ({ fc: getComputedStyle(li).getPropertyValue('--fc').trim(), head: getComputedStyle(li.querySelector('.card-head')).backgroundImage })));
  check('dossier : même gris neutre pour chaque fiche, escalier dans la rangée d’onglets', look.length === 2 && look.every((x) => x.fc === look[0].fc && /gradient/.test(x.head)), JSON.stringify(look));
  // Colonne de 360 px avec un lieu de départ : onglets sur une ligne, e-mail entier, « Modifier » (crayon et mot),
  // distance et itinéraire ensemble, à droite.
  await p.setViewportSize({ width: 360, height: 800 });
  const narrow = await p.evaluate((sel) => {
    origin = { lat: 45.77, lon: 4.84, label: 'Lyon', country: 'FR' }; people = Carnet.list(); render();
    const li = document.querySelector(sel);
    li.querySelector('[id$="-t-contacts"]').click();
    li.getAnimations().forEach((a) => a.finish());
    const box = (s) => li.querySelector(s).getBoundingClientRect();
    const mail = li.querySelector('.contact .mail'), edit = li.querySelector('.edit');
    return {
      tops: new Set([...li.querySelectorAll('[role="tab"]')].map((t) => Math.round(t.getBoundingClientRect().bottom))).size,
      mailLines: mail.getClientRects().length, mailH: mail.getBoundingClientRect().height,
      copySame: Math.abs((box('.copy-email').top + box('.copy-email').bottom) / 2 - (box('.contact .mail').top + box('.contact .mail').bottom) / 2) < 6,
      icon: getComputedStyle(edit.querySelector('svg')).display !== 'none' && getComputedStyle(edit.querySelector('.edit-label')).display !== 'none',
      aria: edit.getAttribute('aria-label'), title: edit.title,
      actsBelow: box('.card-acts').top >= box('.card-body').bottom - 1, distRight: Math.round(box('.card-main').right - box('.card-go').right),
      routeRow: !!li.querySelector('.card-go > .dist + a.route') && box('.route').top < box('.dist').bottom && box('.route').bottom > box('.dist').top,
      aboveActs: box('.card-go').bottom <= box('.card-acts').top + 1,
      fits: li.scrollWidth <= li.clientWidth,
    };
  }, card(ids.a));
  check('360 px : onglets sur une ligne, rien ne déborde', narrow.tops === 1 && narrow.fits, JSON.stringify(narrow));
  check('360 px : e-mail sur une ligne, « copier » à sa suite', narrow.mailH < 30 && narrow.mailLines === 1 && narrow.copySame, JSON.stringify(narrow));
  check('360 px : « Modifier », crayon et mot, nom accessible et infobulle', narrow.icon && narrow.aria === 'Modifier la fiche de Ana Zylberstein' && narrow.title === 'Modifier', JSON.stringify(narrow));
  check('360 px : distance et « Itinéraire » ensemble à droite (au besoin sous le contenu), actions dessous', narrow.actsBelow && narrow.aboveActs && narrow.routeRow && narrow.distRight <= 12, JSON.stringify(narrow));
  await p.setViewportSize({ width: 800, height: 860 });
  check('liste large : « Modifier » en toutes lettres', await p.evaluate((s) => getComputedStyle(document.querySelector(s + ' .edit-label')).display !== 'none', card(ids.a)));
  await p.setViewportSize({ width: 1280, height: 860 });

  // EN
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await p.evaluate(async () => { await loadLang(); applyI18n(); render(); });
  check('EN : tabs Contacts, Social, Notes and “Edit”', (await state(ids.a)).tabs.map((t) => t.text).slice(1).join('|') === 'Contacts|Social|Notes' && (await p.textContent(`${card(ids.a)} .edit`)) === 'Edit');
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
