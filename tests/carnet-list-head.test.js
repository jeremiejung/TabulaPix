// En-tête de la liste du carnet : comme celui de la fenêtre, il reste visible quand les fiches défilent (dans la colonne
// côte à côte, en haut de la page sous 860 px) ; pas de libellé « Lieu ou nom » (nom accessible et texte indicatif
// seulement) ; « Sélectionner » et « + Ajouter une fiche » sont des pastilles de la fenêtre (.sel-pill, .add en pointillés).
const { PNG, launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };
const frames = (pg) => pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // mise en page et évènements de défilement passés

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 700 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', 'phrase de test assez longue'); await p.fill('#pass2', 'phrase de test assez longue'); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await p.evaluate(async () => {
    for (let i = 0; i < 14; i++) await Carnet.save({ firstName: 'P', lastName: 'Nom' + i, city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.84 });
    people = Carnet.list(); render();
  });
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 14, null, T);

  check('aucun « Lieu ou nom » dans la page', !/Lieu ou nom/.test(await p.evaluate(() => document.body.innerText + document.documentElement.outerHTML)));
  const where = await p.evaluate(() => ({ label: !!document.querySelector('label[for="where"]'), aria: document.getElementById('where').getAttribute('aria-label'), ph: document.getElementById('where').placeholder }));
  check('champ de recherche : sans libellé visible, nom accessible et texte indicatif', !where.label && /Chercher dans le carnet/.test(where.aria) && where.ph.length > 0, JSON.stringify(where));
  const pills = await p.evaluate(() => { const a = document.getElementById('addBtn'), s = document.getElementById('selBtn'), cs = getComputedStyle(a);
    return { add: a.className, sel: s.className, border: cs.borderTopStyle, radius: parseFloat(cs.borderRadius), h: a.offsetHeight, sameRow: Math.abs(a.getBoundingClientRect().top - s.getBoundingClientRect().top) < 1 }; });
  check('« + Ajouter une fiche » : la pastille de « + Sélection » (sel-pill add, pointillés, 26 px)', /\bsel-pill\b/.test(pills.add) && /\badd\b/.test(pills.add) && pills.border === 'dashed' && pills.radius >= 13 && pills.h === 26, JSON.stringify(pills));
  check('« Sélectionner » : une pastille sur la même ligne', /\bsel-pill\b/.test(pills.sel) && pills.sameRow, JSON.stringify(pills));
  const order = await p.evaluate(() => [...document.querySelectorAll('#listTop button, #listTop input')].filter((e) => e.offsetParent).map((e) => e.id));
  check('ordre du clavier : champ, Sélectionner, Ajouter, son chevron', JSON.stringify(order) === JSON.stringify(['where', 'selBtn', 'addBtn', 'addMore']), JSON.stringify(order));

  const pos = () => p.evaluate(() => ({ where: document.getElementById('where').getBoundingClientRect().top, add: document.getElementById('addBtn').getBoundingClientRect().top, rule: getComputedStyle(document.getElementById('listTop')).boxShadow, stuck: document.getElementById('listTop').classList.contains('stuck'), firstCard: document.querySelector('#people li[data-id]').getBoundingClientRect().top, side: document.querySelector('.side').scrollTop, y: scrollY }));
  const a0 = await pos();
  await p.evaluate(() => { document.querySelector('.side').scrollTop = 500; }); await frames(p);
  const a1 = await pos();
  check('côte à côte : la liste défile dans sa colonne, l’en-tête reste en place (sans saut), filet épais dessous', a1.side > 0 && a1.where === a0.where && a1.add === a0.add && a1.firstCard < a0.firstCard, JSON.stringify({ a0, a1 }));
  check('côte à côte : au repos pas de filet ; une fois les fiches dessous, le filet et l’ombre de l’en-tête de la fenêtre (pix-sticky)', !a0.stuck && a0.rule === 'none' && a1.stuck && /0px 1px 0px.*0px 6px 10px -8px/.test(a1.rule), JSON.stringify({ r0: a0.rule, r1: a1.rule }));
  const covered = await p.evaluate(() => { const r = document.getElementById('addBtn').getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + r.height / 2)?.id; });
  check('côte à côte : l’en-tête passe devant les fiches', covered === 'addBtn', covered);

  // Mode « Sélectionner » : la barre de partage vient dans l'en-tête, qui reste collé.
  await p.click('#selBtn');
  check('Sélectionner : pastille allumée, barre de partage visible', (await p.getAttribute('#selBtn', 'aria-pressed')) === 'true' && await p.isVisible('#selBar') && await p.evaluate(() => document.getElementById('listTop').contains(document.getElementById('selBar'))));
  await p.click('#selBtn');

  // Formulaire : l'en-tête n'est plus collé (le titre du formulaire prend la place), sans compte ni pastilles.
  await p.click('#addBtn'); await p.waitForSelector('#personForm:not([hidden])', T);
  check('formulaire : compte et pastilles cachés, en-tête non collé', !(await p.isVisible('#addBtn')) && (await p.evaluate(() => getComputedStyle(document.getElementById('listTop')).position)) === 'static');
  await p.click('#pfCancel'); await p.waitForSelector('#personForm', { state: 'hidden', ...T });

  await p.setViewportSize({ width: 360, height: 700 }); await frames(p);
  const b0 = await pos();
  await p.evaluate(() => window.scrollTo(0, 600)); await frames(p);
  const b1 = await pos();
  check('360 px : la page défile, l’en-tête reste en haut de l’écran', b1.y > 0 && b1.where >= 0 && b1.where <= 16 && b1.add > b1.where && b1.add < 120 && b0.where > b1.where && b1.stuck, JSON.stringify({ b0, b1 }));
  const covered2 = await p.evaluate(() => { const r = document.getElementById('where').getBoundingClientRect(); return document.elementFromPoint(r.left + 20, r.top + r.height / 2)?.id; });
  check('360 px : le champ reste visible devant les fiches', covered2 === 'where', covered2);

  check('aucune erreur de page', !errs.length, errs.join(' | '));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC', e.message); process.exit(1); });
