// Plusieurs lieux par fiche : migration à la lecture (sans écriture), limite de 5 et doublons, tri par le lieu
// le plus proche, Itinéraire vers ce lieu, un marqueur par lieu, filtre par une ville secondaire, formulaire
// (« + Ajouter un lieu », « Retirer », étiquettes distinctes), verrou qui retire tous les marqueurs,
// export et import (aller-retour, ancien fichier), texte jamais interprété comme du HTML.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const FP = 'phrase du fichier longue';
const T = { timeout: 15000 };
const TALLINN = { city: 'Tallinn', country: 'EE', lat: 59.437, lon: 24.7536 };
const TARTU = { city: 'Tartu', country: 'EE', lat: 58.3806, lon: 26.7251 };
const RIGA = { city: 'Riga', country: 'LV', lat: 56.946, lon: 24.1059 };

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetUnit: 'km', undoSeconds: 15 })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  await ctx.route('https://www.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>osm</title>' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const stored = async () => JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet')));
  const pins = () => p.$$eval('#map .leaflet-marker-pane .pin', (l) => l.length);

  // --- normalize : forme d'avant, limite, doublons, copie à plat ---
  const old = await ev(() => Carnet.normalize({ lastName: 'Kask', city: ' Tartu ', country: 'EE', lat: '58.3806', lon: 26.7251 }));
  check('ancienne fiche : places[0] construit depuis city/lat, copie à plat gardée',
    JSON.stringify(old.places) === JSON.stringify([{ city: 'Tartu', country: 'EE', lat: 58.3806, lon: 26.7251 }]) && old.city === 'Tartu' && old.lat === 58.3806, JSON.stringify(old));
  const empty = await ev(() => Carnet.normalize({ lastName: 'Sans' }));
  check('sans lieu : places vide, champs à plat vides', JSON.stringify(empty.places) === '[]' && empty.city === '' && empty.lat === null, JSON.stringify(empty));
  const emptyList = await ev(() => Carnet.normalize({ lastName: 'X', places: [], city: 'Riga', country: 'LV' }));
  check('places vide : le lieu à plat sert de lieu principal', emptyList.places.length === 1 && emptyList.places[0].city === 'Riga', JSON.stringify(emptyList));
  const many = await ev(([a, b, c]) => Carnet.normalize({
    lastName: 'Beaucoup', city: 'Ignoré', lat: 1, lon: 1,
    places: [a, { ...a, city: 'tallinn ' }, b, { city: 'Demi', lat: 10 }, c, { city: '' }, { city: 'Pärnu', country: 'EE' }, { city: 'Narva', country: 'EE' }, { city: 'Valga', country: 'EE' }],
  }), [TALLINN, TARTU, RIGA]);
  check('au plus 5 lieux', many.places.length === 5, JSON.stringify(many.places));
  check('doublon exact (ville, pays, point) retiré, l’ordre gardé', many.places.map((x) => x.city).join() === 'Tallinn,Tartu,Demi,Riga,Pärnu', many.places.map((x) => x.city).join());
  check('point à moitié : ni lat ni lon', many.places[2].lat === null && many.places[2].lon === null, JSON.stringify(many.places[2]));
  const conflict = await ev(([a, c]) => Carnet.normalize({ lastName: 'C', ...c, places: [a] }), [TALLINN, RIGA]);
  check('champs à plat et places[0] en désaccord : places[0] l’emporte', conflict.city === 'Tallinn' && conflict.country === 'EE' && conflict.lat === TALLINN.lat && conflict.places.length === 1, JSON.stringify(conflict));
  const allBad = await ev(([c]) => Carnet.normalize({ lastName: 'B', ...c, places: [{ city: '' }, { lat: 95, lon: 3 }, null] }), [RIGA]);
  check('places non vide mais sans lieu valable : les champs à plat servent', allBad.places.length === 1 && allBad.places[0].city === 'Riga' && allBad.lat === RIGA.lat, JSON.stringify(allBad));
  check('champs à plat réécrits depuis places[0]', many.city === 'Tallinn' && many.country === 'EE' && many.lat === TALLINN.lat && many.lon === TALLINN.lon, JSON.stringify(many));

  // --- migration à la lecture, sans écriture au déverrouillage ---
  await ev(async ([pass, t]) => {
    const env = await sealCarnet({ people: [{ id: 'old1', firstName: 'Mari', lastName: 'Kask', email: '', phone: '', city: t.city, country: t.country, lat: t.lat, lon: t.lon, notes: '', created: 5, modified: 6 }] }, pass);
    await chrome.storage.local.set({ carnet: env });
  }, [PASS, TARTU]);
  const before = await stored();
  await ev((pass) => Carnet.unlock(pass), PASS);
  const mig = (await ev(() => Carnet.list()))[0];
  check('déverrouillage : l’ancienne fiche a ses places', mig.places.length === 1 && mig.places[0].city === 'Tartu' && mig.city === 'Tartu' && mig.id === 'old1' && mig.created === 5 && mig.modified === 6, JSON.stringify(mig));
  check('déverrouillage : rien n’est écrit pour migrer', (await stored()) === before);
  await ev(() => Carnet.save({ lastName: 'Autre' }));
  const raw = await ev(async (pass) => (await openCarnet((await chrome.storage.local.get('carnet')).carnet, pass)).people, PASS);
  check('écriture suivante : la migration est enregistrée', Array.isArray(raw[0].places) && raw[0].places[0].city === 'Tartu', JSON.stringify(raw[0]));

  // --- distances : le lieu le plus proche ---
  const near = await ev(([a, b, c]) => sortByDistance([
    { id: 'riga', places: [c] }, { id: 'kask', places: [a, b] }, { id: 'none', places: [] }, { id: 'flat', lat: 48.5, lon: 7.7 },
  ], { lat: 58.37, lon: 26.72 }).map((x) => `${x.id}:${x.near ? x.near.city || 'flat' : '-'}:${x.km === null ? '-' : Math.round(x.km)}`), [TALLINN, TARTU, RIGA]);
  check('tri par le lieu le plus proche (Tartu avant Riga), sans point à la fin', near[0] === 'kask:Tartu:1' && near[1].startsWith('riga:Riga') && near[2].startsWith('flat') && near[3] === 'none:-:-', near.join(' '));

  // --- interface : liste, origine, marqueurs ---
  await ev(() => Carnet.erase());
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.fill('#pass2', PASS);
  await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  const kask = await ev(([a, b]) => Carnet.save({ firstName: 'Mari', lastName: 'Kask', places: [a, b] }), [TALLINN, TARTU]);
  const ozols = await ev(([c]) => Carnet.save({ firstName: 'Anna', lastName: 'Ozola', places: [c] }), [RIGA]);
  await ev(() => { people = Carnet.list(); render(); });
  check('un marqueur par lieu avec un point', (await pins()) === 3, await pins());
  const marks = await p.$$eval('#map .leaflet-marker-pane .pin', (l) => l.map((m) => m.getAttribute('aria-label') + '|' + m.title));
  check('marqueur : nom accessible avec la personne et le lieu', marks.includes('Mari Kask, Tallinn|Mari Kask, Tallinn') && marks.includes('Mari Kask, Tartu|Mari Kask, Tartu'), marks.join(' / '));
  const row = await p.textContent(`#people li[data-id="${kask.id}"]`);
  check('sans origine : lieu principal, et « aussi : Tartu »', /Tallinn · Estonie/.test(row) && /aussi : Tartu/.test(row), row);

  await p.fill('#where', 'Tartu');
  const opt = p.locator('#placeList [role=option]', { hasText: 'Estonie' }).first();
  await opt.waitFor(T); await opt.click();
  await p.waitForFunction(() => /km/.test(document.querySelector('#people').textContent), null, T);
  const order = await p.$$eval('#people li[data-id]', (ls) => ls.map((l) => l.dataset.id));
  check('origine Tartu : Kask (Tartu) avant Ozola (Riga)', order[0] === kask.id && order[1] === ozols.id, order.join());
  const head = await p.$eval(`#people li[data-id="${kask.id}"]`, (li) => ({ place: li.querySelector('.place').textContent, also: (li.querySelector('.also') || {}).textContent, km: li.querySelector('.km').textContent, aria: li.querySelector('h3.card-name').textContent }));
  check('ligne : le lieu le plus proche et sa distance', head.place === 'Tartu · Estonie' && /km/.test(head.km), JSON.stringify(head));
  check('ligne : « aussi : Tallinn »', head.also === 'aussi : Tallinn', JSON.stringify(head));
  check('nom accessible : personne, lieu montré, autres lieux', head.aria === 'Mari Kask, Tartu ; aussi : Tallinn', head.aria);
  const route = await p.$eval(`#people li[data-id="${kask.id}"] a.route`, (a) => ({ href: a.href, aria: a.getAttribute('aria-label') }));
  check('Itinéraire : vers le lieu le plus proche (Tartu)', route.href.endsWith(encodeURIComponent('58.3806,26.7251')), route.href);
  check('Itinéraire : nom accessible avec le lieu visé', /Mari Kask \(Tartu\)/.test(route.aria), route.aria);

  // filtre par une ville secondaire (sans choisir de proposition)
  await p.click('#originClear');
  await p.fill('#where', 'tartu');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 1, null, T);
  check('filtre : une ville secondaire trouve la fiche', (await p.$$eval('#people li[data-id]', (ls) => ls.map((l) => l.dataset.id))).join() === kask.id);
  await p.fill('#where', '');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 2, null, T);

  // clic sur un marqueur : la fiche est montrée dans la liste, pas ouverte en modification ; « Modifier » l'ouvre
  await p.evaluate(() => map.setView([58.5, 25.5], 6, { animate: false }));
  await p.locator('#map .leaflet-marker-pane .pin[aria-label="Mari Kask, Tartu"]').click();
  await p.waitForTimeout(200);
  check('clic sur un marqueur : pas de formulaire, la fiche sous le focus', await p.evaluate((id) => document.getElementById('personForm').hidden && document.activeElement.closest('li').dataset.id === id, kask.id));
  await p.click(`#people li[data-id="${kask.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  check('« Modifier » : formulaire de la personne', (await p.inputValue('#pfLast')) === 'Kask');
  const form = await p.evaluate(() => [...document.querySelectorAll('#pfPlaces .place-row')].map((r) => [r.querySelector('label').textContent, r.querySelector('input').value, r.querySelector('label').htmlFor === r.querySelector('input').id, r.querySelector('button').getAttribute('aria-label')]));
  check('formulaire : lieu 2 avec son étiquette, sa ville et « Retirer le lieu 2 »', JSON.stringify(form) === JSON.stringify([['Lieu 2', 'Tartu', true, 'Retirer le lieu 2']]), JSON.stringify(form));
  check('formulaire : deux points déplaçables (le principal et le lieu 2)', (await p.$$('#map .pin.editing')).length === 2 && (await p.$$('#map .pin.editing.extra')).length === 1);
  check('formulaire : les marqueurs de la fiche ouverte sont remplacés par ses points', (await pins()) === 3, await pins());
  // pendant la modification : les marqueurs des autres sont inertes, un clic sur la carte ne fait rien ;
  // « Placer sur la carte » arme un lieu, le clic suivant place son point, Échap annule.
  await p.focus('#pfPlaces .place-row input');
  await p.fill('#pfNotes', 'brouillon non enregistré');
  await p.evaluate(() => map.setView([58, 25], 6, { animate: false })); // Riga visible (le formulaire a zoomé sur Tallinn)
  const pts = () => p.evaluate(() => editing.slots.map((s) => [s.lat, s.lon, s.manual]));
  const p0 = await pts();
  const riga = p.locator('#map .leaflet-marker-pane .pin[aria-hidden="true"]').first();
  const inert = await p.evaluate(() => [...document.querySelectorAll('#map .leaflet-marker-pane .pin:not(.editing)')].every((m) => m.classList.contains('inert') && m.tabIndex < 0 && getComputedStyle(m).pointerEvents === 'none'));
  check('fiche ouverte : marqueurs des autres inertes (ni clic, ni focus)', inert);
  const rb = await riga.boundingBox();
  await p.mouse.click(rb.x + rb.width / 2, rb.y + rb.height / 2);
  await p.waitForTimeout(200);
  const during = await p.evaluate(() => ({ last: document.querySelector('#pfLast').value, notes: document.querySelector('#pfNotes').value, popup: !!document.querySelector('.leaflet-popup') }));
  check('clic sur un autre marqueur pendant la modification : rien ne change, le formulaire reste', during.last === 'Kask' && during.notes === 'brouillon non enregistré' && !during.popup && await p.isVisible('#personForm') && JSON.stringify(await pts()) === JSON.stringify(p0), JSON.stringify([during, await pts()]));
  await p.evaluate(() => map.fire('click', { latlng: L.latLng(57.5, 23.5) }));
  check('clic sur la carte sans « Placer sur la carte » : rien ne change', JSON.stringify(await pts()) === JSON.stringify(p0));
  const arm2 = p.locator('#pfPlaces .place-row .place-arm');
  check('chaque lieu a « Placer sur la carte », nommé', (await arm2.textContent()) === 'Placer sur la carte' && (await arm2.getAttribute('aria-label')) === 'Placer le lieu 2 sur la carte' && (await p.getAttribute('#pfArmLine .place-arm', 'aria-label')) === 'Placer le lieu principal sur la carte');
  await arm2.click();
  const armed = await p.evaluate(() => ({ pressed: document.querySelector('#pfPlaces .place-arm').getAttribute('aria-pressed'), cue: document.querySelector('#pfPlaces .arm-line').classList.contains('arming'), cursor: getComputedStyle(document.getElementById('map')).cursor, hint: document.getElementById('mapHint').hidden ? '' : document.getElementById('mapHint').textContent }));
  check('armé : repère sur le lieu, curseur en croix, consigne', armed.pressed === 'true' && armed.cue && armed.cursor === 'crosshair' && armed.hint === 'Cliquez sur la carte pour placer ce lieu (au clavier : Entrée sur la carte place son centre) — Échap pour annuler', JSON.stringify(armed));
  await p.keyboard.press('Escape');
  check('Échap : désarmé, le formulaire reste ouvert', await p.evaluate(() => !arming && document.getElementById('mapHint').textContent === '' && document.querySelector('#pfPlaces .place-arm').getAttribute('aria-pressed') === 'false') && await p.isVisible('#personForm'));
  await p.evaluate(() => map.fire('click', { latlng: L.latLng(57.5, 23.5) }));
  check('après Échap, un clic ne place rien', JSON.stringify(await pts()) === JSON.stringify(p0));
  await arm2.click(); await arm2.click();
  check('le même bouton annule', await p.evaluate(() => !arming));
  await p.locator('#pfArmLine .place-arm').click(); await arm2.click();
  check('un seul lieu armé à la fois', await p.evaluate(() => arming === editing.slots[1] && document.querySelector('#pfArmLine .place-arm').getAttribute('aria-pressed') === 'false'));
  await p.evaluate(() => map.fire('click', { latlng: L.latLng(56.946, 24.1059) }));
  const placed = await pts();
  check('armé puis clic : le point du lieu 2 est placé, puis désarmé', Math.abs(placed[1][0] - 56.946) < 1e-6 && placed[1][2] === true && placed[0][0] === p0[0][0] && await p.evaluate(() => !arming), JSON.stringify(placed));
  await p.focus('#pfNotes');
  // Au clavier : lieu armé, carte sous le focus, Entrée place le point au centre de la carte.
  await arm2.click();
  await p.focus('#map'); await p.keyboard.press('Enter');
  const ctr = await p.evaluate(() => { const c = map.getCenter().wrap(); const s = editing.slots[1]; return { ok: Math.abs(s.lat - c.lat) < 1e-6 && Math.abs(s.lon - c.lng) < 1e-6, armed: !!arming }; });
  check('au clavier : Entrée sur la carte place le centre, puis désarme', ctr.ok && !ctr.armed, JSON.stringify(ctr));
  // Échap avec la liste de lieux ouverte : la liste se ferme d'abord, l'Échap suivant désarme.
  await arm2.click();
  await p.fill('#pfPlaces .place-row input', 'Pär');
  await p.waitForSelector('#pfPlaces .suggest:not([hidden])', T);
  await p.keyboard.press('Escape');
  check('Échap, liste ouverte : la liste se ferme, le lieu reste armé', await p.evaluate(() => document.querySelector('#pfPlaces .suggest').hidden && !!arming));
  await p.keyboard.press('Escape');
  check('Échap suivant : désarmé, fiche ouverte', await p.evaluate(() => !arming) && await p.isVisible('#personForm'));
  // Retirer le lieu armé : désarmé.
  await arm2.click();
  await p.locator('#pfPlaces .place-row button[aria-label="Retirer le lieu 2"]').click();
  check('retirer le lieu armé : désarmé, consigne vide', await p.evaluate(() => !arming && document.getElementById('mapHint').textContent === '' && !document.getElementById('map').classList.contains('placing')));
  await p.click('#pfCancel');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });

  const tabbable = await p.$$eval('#map .leaflet-marker-pane .pin[aria-label]', (l) => l.length > 0 && l.every((m) => m.tabIndex === 0 && m.getAttribute('role') === 'button'));
  check('fiche fermée : marqueurs de nouveau boutons au clavier, avec un nom', tabbable);

  // formulaire au clavier : trois lieux (choisi, choisi, tapé), un retiré, limite de 5
  await p.click('#addBtn');
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfLast', 'Trois');
  await p.fill('#pfCity', 'Colmar');
  await p.locator('#pfCityList [role=option]', { hasText: 'France' }).first().click();
  await p.focus('#pfAddPlace'); await p.keyboard.press('Enter');
  check('« + Ajouter un lieu » : le champ du lieu 2 a le focus', await p.evaluate(() => document.activeElement === document.querySelector('#pfPlaces .place-row input')));
  await p.keyboard.type('Lyon');
  await p.waitForSelector('#pfPlaces [role=option]', T);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  await p.focus('#pfAddPlace'); await p.keyboard.press('Enter');
  await p.keyboard.type('Nantes');
  await p.keyboard.press('Escape');
  await p.focus('#pfAddPlace'); await p.keyboard.press('Enter');
  await p.focus('#pfAddPlace'); await p.keyboard.press('Enter');
  const labels = await p.$$eval('#pfPlaces .place-row label', (l) => l.map((x) => x.textContent));
  check('étiquettes distinctes', labels.join() === 'Lieu 2,Lieu 3,Lieu 4,Lieu 5', labels.join());
  check('5 lieux : « + Ajouter un lieu » caché', await p.isHidden('#pfAddPlace'));
  await p.locator('#pfPlaces .place-row button[aria-label="Retirer le lieu 5"]').click();
  await p.locator('#pfPlaces .place-row button[aria-label="Retirer le lieu 4"]').click();
  check('« Retirer » : le bouton d’ajout revient', await p.isVisible('#pfAddPlace'));
  // lieu 3 : « Placer sur la carte », puis clic sur la carte : son point est placé à la main
  await p.locator('#pfPlaces .place-row:nth-child(2) .place-arm').click();
  await p.evaluate(() => map.fire('click', { latlng: L.latLng(47.3, -1.6) }));
  check('placer sur la carte : le point du lieu 3 est placé', /À la main/.test(await p.textContent('#pfPlaces .place-row:nth-child(2) .help')), await p.textContent('#pfPlaces .place-row:nth-child(2) .help'));
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const trois = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Trois');
  check('enregistré : trois lieux, dans l’ordre, chacun avec un point', trois && trois.places.map((x) => `${x.city}:${x.country}:${x.lat !== null}`).join() === 'Colmar:FR:true,Lyon:FR:true,Nantes::true' && trois.city === 'Colmar', JSON.stringify(trois && trois.places));
  check('Nantes : point placé à la main gardé', trois && Math.abs(trois.places[2].lat - 47.3) < 1e-6, JSON.stringify(trois && trois.places[2]));
  check('marqueurs : 3 + 3 lieux', (await pins()) === 6, await pins());

  // verrou avec un formulaire ouvert : plus aucun marqueur
  await p.click(`#people li[data-id="${trois.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.click('#lockNow').catch(() => {});
  await ev(() => { if (Carnet.isUnlocked()) { Carnet.lock(); onLocked(); } });
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou : aucun marqueur, aucun point de formulaire', (await p.$$('#map .leaflet-marker-pane > *')).length === 0, (await p.$$('#map .leaflet-marker-pane > *')).length);
  check('verrou : lieux du formulaire retirés', (await p.$$('#pfPlaces > *')).length === 0);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView:not([inert])', T);

  // --- texte jamais interprété ---
  const bad = '<img src=x onerror="window.__x=1">';
  await ev((b) => Carnet.save({ lastName: 'Xss', places: [{ city: 'Ici', country: 'FR', lat: 45, lon: 5 }, { city: b, country: 'FR', lat: 46, lon: 5 }] }), bad);
  await ev(() => { people = Carnet.list(); render(); });
  await p.waitForTimeout(200);
  check('ville avec du balisage : affichée comme texte', (await p.textContent('#people')).includes(bad) && !(await p.$('#people img')) && !(await p.$('#map .leaflet-marker-pane img')));
  check('ville avec du balisage : aucun script lancé', (await ev(() => window.__x)) === undefined);

  // --- export et import ---
  const file = await ev((fp) => Carnet.exportSealed(fp), FP);
  const orig = await ev(() => Carnet.list());
  await ev(async ([f, fp]) => { await Carnet.applyImport(f, fp, 'replace'); }, [file, FP]);
  check('aller-retour : les lieux suivent', JSON.stringify(await ev(() => Carnet.list())) === JSON.stringify(orig));
  const oldFile = await ev(async ([fp, t]) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: [{ id: 'f1', lastName: 'Ancien', city: t.city, country: t.country, lat: t.lat, lon: t.lon, created: 1, modified: 1 }] }, fp, 1000)) }), [FP, RIGA]);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [oldFile, FP]);
  const anc = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Ancien');
  check('import d’un ancien fichier : migré par normalize', anc && anc.places.length === 1 && anc.places[0].city === 'Riga' && anc.city === 'Riga', JSON.stringify(anc));
  // « Ajouter » : un lieu en plus, plus récent, est une mise à jour
  const upd = { ...orig.find((x) => x.lastName === 'Kask'), modified: Date.now() + 5000 };
  upd.places = [...upd.places, RIGA];
  const updFile = await ev(async ([fp, x]) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: [x] }, fp, 1000)) }), [FP, upd]);
  const pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [updFile, FP]);
  check('« Ajouter » : un lieu de plus compte comme une mise à jour', pv.updated.length === 1 && pv.updated[0].places.length === 3, JSON.stringify(pv));
  const swapped = { ...orig.find((x) => x.lastName === 'Kask'), modified: Date.now() + 5000 };
  swapped.places = [swapped.places[1], swapped.places[0]];
  const swFile = await ev(async ([fp, x]) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: [x] }, fp, 1000)) }), [FP, swapped]);
  const pv3 = await ev(([f, fp]) => Carnet.previewImport(f, fp), [swFile, FP]);
  check('« Ajouter » : les mêmes lieux dans un autre ordre comptent comme une mise à jour', pv3.updated.length === 1 && pv3.updated[0].city === 'Tartu', JSON.stringify(pv3.updated.map((x) => x.city)));

  console.log('erreurs', JSON.stringify(errs));
  check('aucune erreur de page', errs.length === 0);
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
