// Interface du carnet : création, fiches, recherche de lieu, carte, suppression annulable,
// clavier, point précis, phrase changée, verrou, et la page sans fonds de carte.
// Les tuiles sont toujours interceptées (le réseau de test bloque OSM).
// L'autorisation facultative de tile.openstreetmap.org est accordée d'office dans une copie de test
// de l'extension (une demande ne peut pas être acceptée sans interface) : ce test décrit le carnet
// avec la carte qui marche ; sans l'autorisation, voir carnet-referer.test.js.
const { check, PNG, launch } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path');
const [SRC, OUT = os.tmpdir()] = process.argv.slice(2);
const EXT = fs.mkdtempSync(path.join(OUT, 'ext-ui-'));
fs.cpSync(SRC, EXT, { recursive: true });
{ const m = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')); m.host_permissions = ['https://tile.openstreetmap.org/*']; fs.writeFileSync(path.join(EXT, 'manifest.json'), JSON.stringify(m, null, 2)); }
const PASS = 'phrase de test assez longue';
const PASS2 = 'autre phrase secrète longue';

async function open(tiles) {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetUnit: 'km', undoSeconds: 15 })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => (tiles ? route.fulfill({ contentType: 'image/png', body: PNG }) : route.abort()));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  return { ctx, p, errs };
}
const T = { timeout: 15000 };
const ids = (p) => p.$$eval('#people li[data-id]', (ls) => ls.map((l) => l.dataset.id));
const listed = (p) => p.evaluate(() => Carnet.list());

// Choisit la proposition de lieu dont le texte contient `text` dans la liste `list`.
async function pick(p, input, list, query, text) {
  await p.fill(input, query);
  const opt = p.locator(`${list} [role=option]`, { hasText: text }).first();
  await opt.waitFor(T);
  await opt.click();
}
async function addPerson(p, f) {
  await p.click('#addBtn');
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfFirst', f.first); await p.fill('#pfLast', f.last);
  if (f.email) await p.fill('#pfEmail', f.email);
  if (f.phone) await p.fill('#pfPhone', f.phone);
  if (f.city) await pick(p, '#pfCity', '#pfCityList', f.city, f.country);
  const n = (await ids(p)).length;
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  await p.waitForFunction((n) => document.querySelectorAll('#people li[data-id]').length === n + 1, n, T);
}

(async () => {
  const { ctx, p, errs } = await open(true);

  // --- premier usage ---
  await p.waitForSelector('#lockView:not([hidden])', T);
  const help = await p.textContent('#lockView');
  check('premier usage : créer une phrase', /Créer/.test(help) && (await p.isVisible('#pass2')), help);
  check('aucune récupération possible, dit clairement', /aucune récupération/i.test(help), help);
  check('création : un exemple de phrase, et quand elle sera redemandée', /par exemple/.test(help) && /après 1 heure sans activité et quand l'onglet est fermé/.test(help), help);
  check('le carnet est caché', !(await p.isVisible('#bookView')));
  await p.fill('#pass1', ''); await p.fill('#pass2', '');
  await p.click('#lockGo');
  check('phrase vide refusée', /12/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  await p.fill('#pass1', 'onze caract'); await p.fill('#pass2', 'onze caract');
  await p.click('#lockGo');
  await p.waitForTimeout(300);
  check('phrase de 11 caractères refusée avec un message', /12/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  check('rien de créé', (await p.evaluate(() => Carnet.exists())) === false);
  await p.fill('#pass1', PASS); await p.fill('#pass2', PASS + 'x');
  await p.click('#lockGo');
  check('confirmation différente refusée', (await p.textContent('#lockMsg')).length > 0 && (await p.evaluate(() => Carnet.exists())) === false);
  await p.fill('#pass2', PASS);
  await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  check('carnet créé et ouvert', await p.evaluate(() => Carnet.isUnlocked()));
  check('liste vide au départ', (await ids(p)).length === 0);

  // --- ajouter ---
  await addPerson(p, { first: 'Martin', last: 'Durand', email: 'martin@example.org', phone: '03 89 00 00 00', city: 'Colmar', country: 'France' });
  const martin = (await listed(p)).find((x) => x.lastName === 'Durand');
  check('fiche enregistrée avec la ville et sa position', martin && martin.city === 'Colmar' && martin.country === 'FR' && Math.abs(martin.lat - 48.08) < 0.1, JSON.stringify(martin));
  check('Martin Durand, Colmar dans #people', /Martin Durand/.test(await p.textContent('#people')) && /Colmar/.test(await p.textContent('#people')));
  check('un marqueur sur la carte', (await p.$$('#map .leaflet-marker-pane .pin')).length === 1);
  await addPerson(p, { first: 'Claire', last: 'Petit', city: 'Lyon', country: 'France' });
  const claire = (await listed(p)).find((x) => x.lastName === 'Petit');
  check('deux marqueurs', (await p.$$('#map .leaflet-marker-pane .pin')).length === 2);

  // Enregistrement refusé : message, formulaire gardé ouvert
  await p.click(`#people li[data-id="${claire.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.evaluate(() => { const o = Carnet.save; Carnet.save = () => { Carnet.save = o; return Promise.reject(new Error('bad-passphrase')); }; });
  await p.fill('#pfNotes', 'reportage');
  await p.click('#pfSave');
  await p.waitForFunction(() => document.querySelector('#formMsg').textContent.length > 0, null, T);
  check('échec d’enregistrement signalé, formulaire ouvert', await p.isVisible('#personForm'), await p.textContent('#formMsg'));
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  check('second essai enregistré', (await listed(p)).find((x) => x.id === claire.id).notes === 'reportage');

  // --- chercher un lieu ---
  await pick(p, '#where', '#placeList', 'Strasbourg', 'France');
  await p.waitForFunction(() => /km/.test(document.querySelector('#people').textContent), null, T);
  const order = await ids(p);
  check('Colmar avant Lyon depuis Strasbourg', order[0] === martin.id && order[1] === claire.id, order.join());
  const rowM = await p.textContent(`#people li[data-id="${martin.id}"]`);
  check('distance en km affichée', /\d+\s*km/.test(rowM), rowM);
  check('lieu de recherche annoncé', /Strasbourg/.test(await p.textContent('#origin')));
  const fit = await p.evaluate(() => { const b = map.getBounds(); return { origin: b.contains([48.58, 7.75]), colmar: b.contains([48.08, 7.36]), lyon: b.contains([45.76, 4.84]), z: map.getZoom() }; });
  check('carte cadrée sur Strasbourg et les fiches les plus proches', fit.origin && fit.colmar && fit.lyon && fit.z > 4, JSON.stringify(fit));
  // liste ↔ carte : survoler une ligne met ses marqueurs en avant, et l'inverse
  await p.hover(`#people li[data-id="${martin.id}"] .who`);
  check('survol d’une ligne : son marqueur mis en avant', await p.evaluate((id) => document.querySelector(`#map .pin[data-id="${id}"]`).classList.contains('hot'), martin.id));
  await p.mouse.move(5, 790);
  check('fin du survol : plus de mise en avant', await p.evaluate(() => !document.querySelector('#map .pin.hot, #people li.hot')));
  await p.hover(`#map .pin[data-id="${claire.id}"]`);
  check('survol d’un marqueur : sa ligne mise en avant', await p.evaluate((id) => document.querySelector(`#people li[data-id="${id}"]`).classList.contains('hot'), claire.id));
  await p.mouse.move(5, 790);

  // --- filtrer ---
  await p.fill('#where', 'Durand');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 1, null, T);
  check('filtre : seule la fiche Durand', (await ids(p)).join() === martin.id);
  await p.fill('#where', 'reportage');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 1, null, T);
  check('filtre : mot des notes', (await ids(p)).join() === claire.id);
  await p.fill('#where', '');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 2, null, T);

  // --- copier ---
  await p.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async (s) => { window.__copied.push(s); }; });
  await p.click(`#people li[data-id="${martin.id}"] [role="tab"][id$="-t-contacts"]`); // onglet « Contacts » de la fiche
  const copyBtn = p.locator(`#people li[data-id="${martin.id}"] .copy-phone`);
  check('bouton « Copier le téléphone »', /Copier le téléphone/.test(await copyBtn.textContent()) || /Copier le téléphone/.test(await copyBtn.getAttribute('aria-label')));
  await copyBtn.click();
  await p.waitForTimeout(200);
  check('téléphone copié (format international)', (await p.evaluate(() => window.__copied)).join() === '+33 3 89 00 00 00', JSON.stringify(await p.evaluate(() => window.__copied)));
  check('copie annoncée', /copié/i.test(await p.textContent('#bookMsg')), await p.textContent('#bookMsg'));
  check('liens mailto et tel (E.164), en texte', (await p.textContent(`#people li[data-id="${martin.id}"] a[href="mailto:martin@example.org"]`)) === 'martin@example.org' && !!(await p.$(`#people li[data-id="${martin.id}"] a[href="tel:+33389000000"]`)));
  const copyMail = p.locator(`#people li[data-id="${martin.id}"] .copy-email`);
  check('bouton copier l’e-mail : nom accessible', (await copyMail.getAttribute('aria-label')) === "Copier l'e-mail de Martin Durand", await copyMail.getAttribute('aria-label'));
  await copyMail.click(); await p.waitForTimeout(200);
  check('email copié', (await p.evaluate(() => window.__copied)).pop() === 'martin@example.org', JSON.stringify(await p.evaluate(() => window.__copied)));
  check('ligne calme : plus de pastilles Écrire / Appeler / Copier', (await p.$$(`#people li[data-id="${martin.id}"] .mini:not(.route):not(.edit):not(.share):not(.share-more)`)).length === 0);

  // --- supprimer et annuler ---
  await p.click(`#people li[data-id="${martin.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.click('#pfDelete');
  await p.waitForSelector('#people .undo-row', T);
  const flash = () => p.evaluate(() => { const li = document.querySelector('#people .undo-row'), s = getComputedStyle(li); return { on: li.classList.contains('flash-del'), name: s.animationName, n: s.animationIterationCount }; });
  const f1 = await flash();
  check('trace de la fiche supprimée : un seul flash rouge qui s’estompe', f1.on && f1.name === 'flash-del' && f1.n === '1', JSON.stringify(f1));
  const ub = await p.evaluate(() => { const b = document.querySelector('#people .undo-row .cd-btn'), s = getComputedStyle(b); return { h: b.getBoundingClientRect().height, r: parseFloat(s.borderTopLeftRadius), arrow: !!b.querySelector('svg.cd-arrow'), text: b.textContent, w: s.fontWeight, pad: s.paddingLeft }; });
  check('bouton d’annulation : celui de la fenêtre (pastille de 24 px, ↶, « Annuler·10 », 600, 9 px)', ub.h === 24 && ub.r >= 12 && ub.arrow && /^Annuler·\d+$/.test(ub.text) && ub.w === '600' && ub.pad === '9px', JSON.stringify(ub));
  check('ligne supprimée', !(await ids(p)).includes(martin.id) && (await listed(p)).length === 1);
  check('délai réglé (15 s) affiché', /15/.test(await p.textContent('#people .undo-row')), await p.textContent('#people .undo-row'));
  await p.click('#people .undo-row button');
  await p.waitForFunction((id) => !!document.querySelector(`#people li[data-id="${id}"]`), martin.id, T);
  check('Annuler rétablit la fiche', (await listed(p)).some((x) => x.id === martin.id) && !(await p.$('#people .undo-row')) && !(await p.$('#people .flash-del')));

  // --- chercher ici ---
  await p.evaluate(() => map.setView([45.76, 4.84], 8, { animate: false }));
  await p.waitForTimeout(300);
  const box = await p.locator('#map').boundingBox();
  await p.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40); // à côté du marqueur de Lyon
  await p.waitForSelector('#searchHere', T);
  check('« Chercher ici » dans la bulle', await p.isVisible('.leaflet-popup #searchHere'));
  await p.click('#searchHere');
  await p.waitForFunction((id) => document.querySelector('#people li[data-id]')?.dataset.id === id, claire.id, T);
  check('liste triée depuis le point (Lyon d’abord)', (await ids(p))[0] === claire.id);

  // --- clavier ---
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  let reachedWhere = false;
  for (let i = 0; i < 16 && !reachedWhere; i++) { await p.keyboard.press('Tab'); reachedWhere = await p.evaluate(() => document.activeElement?.id === 'where'); }
  check('Tab atteint #where', reachedWhere);
  let inList = false;
  for (let i = 0; i < 5 && !inList; i++) { await p.keyboard.press('Tab'); inList = await p.evaluate(() => !!document.activeElement?.closest('#people li[data-id]')); }
  check('puis la liste', inList);
  const names = await p.$$eval('#people li[data-id] h3.card-name', (bs) => bs.map((b) => b.textContent));
  check('titres h3 « Prénom Nom, Ville »', names.includes('Martin Durand, Colmar') && names.includes('Claire Petit, Lyon'), JSON.stringify(names));
  await p.focus('#where');
  await p.fill('#where', 'Strasb');
  await p.waitForSelector('#placeList [role=option]', T);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  await p.waitForFunction((id) => document.querySelector('#people li[data-id]')?.dataset.id === id, martin.id, T);
  check('lieu choisi au clavier', /Strasbourg/.test(await p.textContent('#origin')));

  // --- petit écran : la liste d'abord, puis la carte (repliable), carte près des lieux dans le formulaire ---
  await p.setViewportSize({ width: 600, height: 900 }); await p.waitForTimeout(300);
  const nar = await p.evaluate(() => ({ mapTop: document.getElementById('map').getBoundingClientRect().top, listBottom: document.getElementById('people').getBoundingClientRect().bottom, headTop: document.querySelector('.list-head').getBoundingClientRect().top, whereTop: document.getElementById('where').getBoundingClientRect().top, h: document.getElementById('map').offsetHeight, btn: document.getElementById('mapToggle').offsetParent !== null, handle: getComputedStyle(document.getElementById('colResize')).display }));
  check('600 px : recherche, nombre et actions, la liste, puis la carte (hauteur fixe, son bouton), sans poignée', nar.whereTop < nar.headTop && nar.listBottom <= nar.mapTop && nar.h >= 220 && nar.h <= 420 && nar.btn && nar.handle === 'none', JSON.stringify(nar));
  await p.click('#mapToggle');
  check('« Masquer la carte » : carte masquée, bouton « Afficher la carte »', !(await p.isVisible('#map')) && (await p.textContent('#mapToggle')) === 'Afficher la carte' && (await p.getAttribute('#mapToggle', 'aria-expanded')) === 'false');
  await p.click(`#people li[data-id="${claire.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  check('600 px, formulaire : la carte sous les lieux, visible', await p.evaluate(() => document.getElementById('pfMapSlot').contains(document.getElementById('map'))) && await p.isVisible('#map'));
  await p.click('#pfCancel'); await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  check('600 px, retour à la liste : la carte revient, toujours masquée', await p.evaluate(() => document.getElementById('bookView').contains(document.getElementById('mapCol')) && !document.getElementById('pfMapSlot').contains(document.getElementById('map'))) && !(await p.isVisible('#map')));
  // Carte repliée : un clic sur une fiche la déplie, la ramène dans la vue et montre la fiche.
  await p.click(`#people li[data-id="${claire.id}"] .panel-places`);
  await p.waitForTimeout(700);
  const shown = await p.evaluate(() => { const r = document.getElementById('map').getBoundingClientRect(), b = map.getBounds(); return { vis: r.height > 0, inView: r.top < innerHeight && r.bottom > 0, btn: document.getElementById('mapToggle').textContent, lyon: b.contains([45.76, 4.84]), origin: b.contains([48.58, 7.75]) }; });
  check('carte repliée, clic sur une fiche : la carte se déplie, dans la vue, sur Lyon et le départ (Strasbourg)', shown.vis && shown.inView && shown.btn === 'Masquer la carte' && shown.lyon && shown.origin, JSON.stringify(shown));
  // Largeur d'une colonne latérale : la carte commence repliée.
  await p.setViewportSize({ width: 360, height: 800 }); await p.reload(); await p.waitForSelector('body:not(.locked)', T);
  const side = await p.evaluate(() => ({ off: !document.getElementById('map').getClientRects().length, btn: document.getElementById('mapToggle').textContent, after: document.getElementById('listPane').compareDocumentPosition(document.getElementById('mapCol')) & Node.DOCUMENT_POSITION_FOLLOWING }));
  check('360 px (colonne latérale) : carte repliée d’office, sous la liste', side.off && side.btn === 'Afficher la carte' && side.after, JSON.stringify(side));
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);

  // --- point précis ---
  await p.click(`#people li[data-id="${martin.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.waitForSelector('#map .pin.editing', T);
  const before = (await listed(p)).find((x) => x.id === martin.id);
  await p.waitForTimeout(400); // la carte a fini de se placer
  const pb = await p.locator('#map .pin.editing').boundingBox();
  await p.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(pb.x + pb.width / 2 + i * 8, pb.y + pb.height / 2 + i * 5);
  await p.mouse.up();
  await p.waitForFunction(() => /À la main/.test(document.querySelector('#pfPoint').textContent), null, T);
  check('point déplacé annoncé', /À la main/.test(await p.textContent('#pfPoint')), await p.textContent('#pfPoint'));
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const after = (await listed(p)).find((x) => x.id === martin.id);
  check('point déplacé : lat et lon changent, la ville reste', after.lat !== before.lat && after.lon !== before.lon && after.city === 'Colmar', JSON.stringify([before, after]));
  await p.click(`#people li[data-id="${martin.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  check('point à la main gardé à la réouverture, sans coordonnées', /À la main/.test(await p.textContent('#pfPoint')) && !/\d,\d{4}/.test(await p.textContent('#pfPoint')), await p.textContent('#pfPoint'));
  await p.click('#pfPoint .reset-point');
  const reset = await p.evaluate(() => ({ note: document.getElementById('pfPoint').textContent, lat: mainSlot.lat, manual: mainSlot.manual }));
  check('« Revenir à la ville » : le point revient sur Colmar', /Ville/.test(reset.note) && !/Revenir/.test(reset.note) && !reset.manual && Math.abs(reset.lat - 48.08) < 0.05, JSON.stringify(reset));
  await p.click('#pfCancel');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const fmtC = (v) => v.toLocaleString('fr', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const moved = { lat: fmtC(after.lat), lon: fmtC(after.lon) };

  // --- changer la phrase ---
  await p.click('#setBtn'); await p.click('#changePass');
  await p.waitForSelector('#passDialog[open]', T);
  check('demande l’ancienne et la nouvelle', (await p.isVisible('#cpOld')) && (await p.isVisible('#cpNew')));
  await p.fill('#cpOld', PASS); await p.fill('#cpNew', 'court'); await p.fill('#cpNew2', 'court');
  await p.click('#cpGo');
  check('nouvelle phrase trop courte refusée', /12/.test(await p.textContent('#cpMsg')), await p.textContent('#cpMsg'));
  await p.fill('#cpOld', 'mauvaise phrase ici'); await p.fill('#cpNew', PASS2); await p.fill('#cpNew2', PASS2);
  await p.click('#cpGo');
  await p.waitForFunction(() => /incorrecte/.test(document.querySelector('#cpMsg').textContent), null, T);
  check('ancienne phrase fausse : message, dialogue ouvert', /Phrase secrète incorrecte/.test(await p.textContent('#cpMsg')) && (await p.isVisible('#passDialog')), await p.textContent('#cpMsg'));
  await p.fill('#cpOld', PASS);
  await p.click('#cpGo');
  await p.waitForSelector('#passDialog:not([open])', { state: 'attached', ...T });
  await p.keyboard.press('Escape'); // ferme les Réglages
  await p.fill('#where', 'Durandxyz');
  await p.waitForFunction(() => /Durandxyz/.test(document.querySelector('#empty').textContent), null, T);
  await p.click('#lockNow');
  await p.waitForSelector('#lockView:not([hidden])', T);
  const bodyText = await p.evaluate(() => document.body.textContent);
  check('verrouillé : ni nom, ni ville, ni coordonnées dans la page', !/Durand|Martin|Colmar|Petit|Lyon/.test(bodyText) && !bodyText.includes(moved.lat) && !bodyText.includes(moved.lon) && !bodyText.includes(String(after.lat)), bodyText.replace(/\s+/g, ' ').slice(0, 400));
  const view = await p.evaluate(() => ({ z: map.getZoom(), c: map.getCenter() }));
  check('verrouillé : la carte revient à la vue de départ', view.z === 4 && Math.abs(view.c.lat - 50) < 0.01 && Math.abs(view.c.lng - 10) < 0.01, JSON.stringify(view));
  check('verrouillé : liste retirée du DOM', (await p.$$('#people > *')).length === 0 && (await p.$$('#map .pin')).length === 0);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForFunction(() => /incorrecte/.test(document.querySelector('#lockMsg').textContent), null, T);
  check('ancienne phrase refusée', !(await p.evaluate(() => Carnet.isUnlocked())));
  await p.fill('#pass1', PASS2); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  check('seule la nouvelle déverrouille', (await ids(p)).length === 2);

  // --- fermeture de l'onglet (pagehide) ---
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('pagehide verrouille et vide la liste', !(await p.evaluate(() => Carnet.isUnlocked())) && (await p.$$('#people > *')).length === 0);
  await p.fill('#pass1', PASS2); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });

  // --- verrou automatique pendant une modification ---
  await p.click(`#people li[data-id="${claire.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.evaluate(() => { Carnet.LOCK_MS = 300; Carnet.touch(); });
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou auto : rien de la fiche ouverte dans la page', !/Petit|Lyon|Claire|reportage/.test(await p.evaluate(() => document.body.textContent)));
  check('verrou auto : écran de verrou, formulaire fermé, liste vidée', !(await p.isVisible('#personForm')) && (await p.$$('#people > *')).length === 0 && (await p.inputValue('#pfNotes')) === '');
  await p.evaluate(() => { Carnet.LOCK_MS = 15 * 60 * 1000; });
  check('mention OSM et GeoNames', /OpenStreetMap/.test(await p.textContent('body')) && /GeoNames/.test(await p.textContent('body')));
  check('pas de message de fond de carte quand les tuiles arrivent', (await p.textContent('#mapStatus')).trim() === '');
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();

  // --- sans tuiles ---
  const B = await open(false);
  await B.p.waitForSelector('#lockView:not([hidden])', T);
  await B.p.evaluate(async () => {
    await Carnet.create('phrase de test assez longue');
    await Carnet.save({ firstName: 'Martin', lastName: 'Durand', city: 'Colmar', country: 'FR', lat: 48.08, lon: 7.36 });
    await Carnet.save({ firstName: 'Claire', lastName: 'Petit', city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.84 });
    await Carnet.save({ lastName: '<img src=x onerror=window.__x=1>', city: '<b>ville</b>', email: 'a@b.c?cc=x@y.z' });
    Carnet.lock();
  });
  await B.p.reload();
  await B.p.waitForSelector('#lockView:not([hidden])', T);
  await B.p.fill('#pass1', PASS); await B.p.click('#lockGo');
  await B.p.waitForSelector('#bookView', { state: 'visible', ...T });
  await B.p.waitForFunction(() => /Carte indisponible/.test(document.querySelector('#mapStatus').textContent), null, T);
  check('sans tuiles : « Carte indisponible »', /Carte indisponible/.test(await B.p.textContent('#mapStatus')), await B.p.textContent('#mapStatus'));
  check('sans tuiles : la liste marche', (await ids(B.p)).length === 3);
  await B.p.waitForTimeout(300);
  check('nom en HTML affiché comme texte', /<img src=x onerror=window.__x=1>/.test(await B.p.textContent('#people')) && !(await B.p.$('#people img, #people b')) && (await B.p.evaluate(() => window.__x)) === undefined);
  check('mailto : adresse encodée', !!(await B.p.$('#people a[href="mailto:a@b.c%3Fcc%3Dx@y.z"]')));
  await pick(B.p, '#where', '#placeList', 'Strasbourg', 'France');
  await B.p.waitForFunction(() => /km/.test(document.querySelector('#people').textContent), null, T);
  const o2 = await B.p.$$eval('#people li[data-id] h3.card-name', (bs) => bs.map((b) => b.textContent));
  check('sans tuiles : le tri par distance marche', o2[0] === 'Martin Durand, Colmar', JSON.stringify(o2));
  console.log('erreurs', JSON.stringify(B.errs));
  await B.ctx.close();
})().finally(() => fs.rmSync(EXT, { recursive: true, force: true })); // copie de test retirée
