// Fiche : la rangée d'onglets sert à lire (nom, Contacts, Réseaux, Notes) ; « Modifier » (crayon) et le partage d'un clic
// avec son chevron sont dans la colonne d'actions du corps. Nom de 14 caractères entier à 1072 px ; Tab : un seul arrêt
// pour la liste (fiche courante), sortie en un Tab ; Tab dans le menu du chevron → la commande suivante ; bord gris du
// bouton d'annulation ; Effacer et Remplacer de même forme ; « Annuler » partout.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1072, height: 800 } });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetUnit: 'km' })));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey'));
  const errs = [];
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    await Carnet.save({ firstName: 'Martine', lastName: 'Dupont', email: 'martine@example.org', notes: 'Sport.', places: [{ city: 'Colmar', country: 'FR', lat: 48.08, lon: 7.36 }] });
    await Carnet.save({ firstName: 'Bruno', lastName: 'Keller', email: 'bruno@example.org', places: [{ city: 'Mulhouse', country: 'FR', lat: 47.75, lon: 7.34 }] });
    await Carnet.save({ firstName: 'Zoé', lastName: 'Zimmer', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.84 }] });
    people = Carnet.list(); openBook();
    origin = { lat: 48.58, lon: 7.75, label: 'Strasbourg', country: 'FR' }; render();
  });
  await p.waitForSelector('body:not(.locked)', T);
  await p.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' });
  const idOf = Object.fromEntries(await p.evaluate(() => people.map((q) => [`${q.firstName} ${q.lastName}`, q.id])));
  const card = (name) => `#people li[data-id="${idOf[name]}"]`;
  const cards = () => p.evaluate(() => [...document.querySelectorAll('#people > li.card')].map((li) => li.querySelector('.name').textContent));

  // 1072 px : colonne de 267 à 330 px, nom ordinaire entier, onglets en icônes.
  const m = await p.evaluate(() => {
    const li = [...document.querySelectorAll('#people > li.card')].find((x) => x.querySelector('.name').textContent === 'Martine Dupont');
    const name = li.querySelector('.who .name'), edit = li.querySelector('.edit');
    return { list: Math.round(document.getElementById('people').getBoundingClientRect().width), cut: name.scrollWidth > name.clientWidth, len: name.textContent.length,
      labels: getComputedStyle(li.querySelector('.tab-label')).position, fits: li.scrollWidth <= li.clientWidth,
      editAria: edit.getAttribute('aria-label'), editTitle: edit.title, pencil: getComputedStyle(edit.querySelector('svg')).display !== 'none' };
  });
  check('1072 px : liste de 267 à 330 px', m.list >= 260 && m.list <= 330, JSON.stringify(m));
  check('1072 px : « Martine Dupont » (14 caractères) entier, onglets en icônes, rien ne déborde', m.len === 14 && !m.cut && m.labels === 'absolute' && m.fits, JSON.stringify(m));
  check('1072 px : « Modifier » en crayon, nom accessible et infobulle', m.pencil && m.editAria === 'Modifier la fiche de Martine Dupont' && m.editTitle === 'Modifier', JSON.stringify(m));
  check('« Itinéraire » dans la rangée de la distance ; partager et Modifier sous le lieu ; boutons discrets', await p.evaluate((s) => { const li = document.querySelector(s), acts = li.querySelector('.card-main > .card-acts'); return !!acts && !!li.querySelector('.card-main > .card-top > .card-body + .card-go > .dist + a.route.pix-quiet') && [...acts.children].map((x) => ['route', 'share-split', 'edit'].find((c) => x.classList.contains(c))).join() === 'share-split,edit' && [...acts.querySelectorAll('a, button')].every((b) => b.classList.contains('pix-quiet')) && !li.querySelector('.card-head').querySelector('.edit, .share, .share-more'); }, card('Martine Dupont')));
  // Chevron : 24 px de large au moins, séparé du partage par un filet visible.
  const caret = await p.evaluate((s) => { const sh = document.querySelector(s + ' .share'), mo = document.querySelector(s + ' .share-more'); const cs = getComputedStyle(mo); return { w: mo.getBoundingClientRect().width, h: mo.getBoundingClientRect().height, div: cs.borderLeftStyle !== 'none' && parseFloat(cs.borderLeftWidth) >= 1 && cs.borderLeftColor !== 'rgba(0, 0, 0, 0)', apart: mo.getBoundingClientRect().left >= sh.getBoundingClientRect().right - 1 }; }, card('Martine Dupont'));
  check('chevron : 24 px de large au moins, filet visible du côté du partage', caret.w >= 24 && caret.h >= 24 && caret.div && caret.apart, JSON.stringify(caret));

  // Partage d'un clic : toujours en clair, depuis la colonne d'actions.
  await p.evaluate(() => { navigator.clipboard.writeText = async (v) => { window.clip = v; }; window.clip = ''; });
  await p.click(`${card('Martine Dupont')} .share`);
  await p.waitForFunction(() => document.getElementById('bookMsg').textContent.length > 0, null, T);
  check('un clic sur « Partager » : code en clair copié, aucune fenêtre', await p.evaluate(() => /^TabulaPix-carnet:1:/.test(window.clip) && ![...document.querySelectorAll('dialog')].some((d) => d.open)));

  // Tab : un seul arrêt pour la liste.
  const order = await cards();
  const reach = () => p.evaluate(() => [...document.querySelectorAll('#people > li.card')].map((li) => [...li.querySelectorAll('a[href], button, input, [tabindex]')].filter((el) => el.tabIndex >= 0).length));
  const r0 = await reach();
  check('Tab : seule la première fiche a des commandes atteignables, les autres à tabindex -1', r0[0] > 0 && r0.slice(1).every((n) => n === 0), JSON.stringify(r0));
  await p.focus('#addMore'); // dernière commande avant la liste (le chevron de « + Ajouter une fiche »)
  await p.keyboard.press('Tab');
  const at = () => p.evaluate(() => ({ card: document.activeElement.closest('li.card')?.querySelector('.name').textContent || null, cls: document.activeElement.className, id: document.activeElement.id }));
  const e1 = await at();
  check('Tab entre dans la liste sur la première fiche (onglet choisi)', e1.card === order[0] && /\btab\b/.test(e1.cls), JSON.stringify(e1));
  // Flèche bas : la fiche suivante devient la fiche courante.
  await p.keyboard.press('ArrowDown');
  const r1 = await reach();
  check('flèche bas : la fiche suivante devient atteignable, la précédente passe à -1', r1[1] > 0 && r1[0] === 0 && r1[2] === 0, JSON.stringify(r1));
  // Tab passe les commandes de la fiche courante puis sort de la liste.
  const seen = [];
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press('Tab');
    const x = await at();
    seen.push(x.card ? `${x.card}:${x.cls}` : `out:${x.id || x.cls}`);
    if (!x.card) break;
  }
  check('Tab : les commandes de la fiche courante, puis hors de la liste (aucune autre fiche)', seen.slice(0, -1).every((s) => s.startsWith(order[1] + ':')) && seen.at(-1).startsWith('out:') && seen.some((s) => /share-more/.test(s)) && seen.some((s) => /\bedit\b/.test(s)), JSON.stringify(seen));
  // Maj+Tab depuis la suite revient dans la fiche courante (la dernière sous le focus).
  await p.keyboard.press('Shift+Tab');
  const back = await at();
  check('Maj+Tab : retour dans la dernière fiche sous le focus', back.card === order[1], JSON.stringify(back));
  // Clic dans une autre fiche : elle devient la fiche courante (focusin).
  await p.click(`${card(order[2])} [role="tab"].who`);
  const r2 = await reach();
  check('focus dans une autre fiche : ses commandes rendues, les autres à -1', r2[2] > 0 && r2[0] === 0 && r2[1] === 0, JSON.stringify(r2));
  // Rendu nouveau : la fiche courante reste celle-là.
  await p.evaluate(() => render());
  const r3 = await reach();
  check('nouveau rendu : la fiche courante garde ses commandes', r3[2] > 0 && r3[0] === 0 && r3[1] === 0, JSON.stringify(r3));

  // Tab dans le menu du chevron : la commande d'après le chevron ; Maj+Tab : le chevron.
  await p.click(`${card('Martine Dupont')} .share-more`);
  await p.waitForSelector('#shareMenu:not([hidden])', T);
  await p.keyboard.press('Tab');
  const t1 = await p.evaluate((s) => ({ menu: document.getElementById('shareMenu').hidden, edit: document.activeElement === document.querySelector(s + ' .edit'), tag: document.activeElement.tagName }), card('Martine Dupont'));
  check('Tab dans le menu : menu fermé, focus sur « Modifier » (la commande suivante), jamais sur la page', t1.menu && t1.edit && t1.tag !== 'BODY', JSON.stringify(t1));
  await p.click(`${card('Martine Dupont')} .share-more`);
  await p.waitForSelector('#shareMenu:not([hidden])', T);
  await p.keyboard.press('Shift+Tab');
  check('Maj+Tab dans le menu : menu fermé, focus au chevron', await p.evaluate((s) => document.getElementById('shareMenu').hidden && document.activeElement === document.querySelector(s + ' .share-more'), card('Martine Dupont')));
  // Chevron de « Sélectionner » : Tab va à la suite, pas à BODY.
  await p.click('#selBtn');
  await p.click(`${card('Bruno Keller')} .pick-hit`);
  check('mode Sélectionner : pas de partage sur la fiche, « Modifier » reste dans la colonne', await p.evaluate((s) => !document.querySelector(s + ' .share-split') && !!document.querySelector(s + ' .card-acts .edit'), card('Bruno Keller')));
  await p.click('#selShareMore'); await p.waitForSelector('#shareMenu:not([hidden])', T);
  await p.keyboard.press('Tab');
  check('Tab dans le menu de la sélection : le focus suit, pas sur BODY', await p.evaluate(() => document.getElementById('shareMenu').hidden && document.activeElement !== document.body && document.activeElement.id !== 'selShareMore'));
  await p.click('#selBtn');

  // Bouton d'annulation : bord gris (mélange à 45 %), pas l'encre pleine.
  const undo = await p.evaluate(() => {
    let b = document.querySelector('#people .undo-row .cd-btn');
    if (!b) { startUndo(people[0], 0); render(); b = document.querySelector('#people .undo-row .cd-btn'); }
    const probe = document.createElement('i'); probe.style.color = 'color-mix(in srgb, var(--ink) 45%, var(--card))'; document.body.append(probe);
    const want = getComputedStyle(probe).color, ink = getComputedStyle(b).color; probe.remove();
    const got = getComputedStyle(b).borderTopColor;
    stopUndo(); render();
    return { got, want, ink };
  });
  check('bouton d’annulation du carnet : bord gris à 45 %, pas l’encre', undo.got === undo.want && undo.got !== undo.ink, JSON.stringify(undo));

  // Effacer et Remplacer : même largeur, même forme (une ligne en grand, empilés en petit), même ordre.
  const shapes = () => p.evaluate(async () => {
    const look = (sel) => { const bs = [...document.querySelectorAll(sel)].filter((b) => b.offsetParent); const r = bs.map((b) => b.getBoundingClientRect()); return { n: bs.length, row: new Set(r.map((x) => Math.round(x.top))).size === 1, stacked: new Set(r.map((x) => Math.round(x.left))).size === 1 && r.every((x) => Math.abs(x.width - r[0].width) < 1), kinds: bs.map((b) => b.className.split(' ')[0]).join() }; };
    document.getElementById('importDialog').showModal(); renderReplace({ lost: [], reverted: [people[0]], brought: 7, total: 9 }); showStep('confirm');
    const rep = look('#imConfirm .acts button'), wr = document.getElementById('importDialog').getBoundingClientRect().width;
    const backText = document.getElementById('imBack').textContent;
    document.getElementById('importDialog').close();
    await askErase(); // l'avertissement du poste d'admin est lu avant l'ouverture
    const er = look('#erForm .acts button'), we = document.getElementById('eraseDialog').getBoundingClientRect().width;
    document.getElementById('eraseDialog').close();
    return { rep, er, wr, we, backText };
  });
  await p.setViewportSize({ width: 1280, height: 800 });
  const big = await shapes();
  check('grand écran : Effacer et Remplacer de même largeur, boutons sur une ligne, même ordre', big.wr === big.we && big.rep.row && big.er.row && big.rep.kinds === big.er.kinds && big.rep.kinds === 'secondary,danger,secondary', JSON.stringify(big));
  check('Remplacer : « Annuler » (plus « Retour »)', big.backText === 'Annuler', big.backText);
  await p.setViewportSize({ width: 420, height: 800 });
  const small = await shapes();
  check('petit écran : Effacer et Remplacer empilés sur toute la largeur, même ordre', small.wr === small.we && small.rep.stacked && small.er.stacked && small.rep.kinds === small.er.kinds, JSON.stringify(small));
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await p.evaluate(async () => { await loadLang(); applyI18n(); render(); });
  await p.setViewportSize({ width: 1280, height: 800 });
  const en = await shapes();
  check('EN : “Cancel”, and the three buttons on one line in both dialogs', en.backText === 'Cancel' && en.rep.row && en.er.row, JSON.stringify(en));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
