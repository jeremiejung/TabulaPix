// Carnet : un lieu peut être un pays entier (« Lettonie (tout le pays) ») : proposé dans la liste des lieux en tapant
// le nom du pays (français ou anglais), ou par « Tout le pays » une fois le pays connu ; enregistré
// { city: "", country, lat, lon, whole: true } au point de la capitale ; distance approchée (« ≈ »), pas d'itinéraire,
// marqueur creux, nom accessible ; le nom du pays filtre la liste ; vCard avec un pays seul ; anciennes fiches inchangées.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const T = { timeout: 15000 };
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 900 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetUnit: 'km' })));
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', 'phrase de test assez longue'); await p.fill('#pass2', 'phrase de test assez longue'); await p.click('#lockGo');
  await p.waitForSelector('body:not(.locked)', T);

  // Données : capitale de la Lettonie.
  const lv = await p.evaluate(() => countryPoint('LV'));
  check('countries.js : point de la Lettonie (Riga)', lv && Math.abs(lv.lat - 56.946) < 0.01 && Math.abs(lv.lon - 24.106) < 0.01, JSON.stringify(lv));

  // Formulaire : taper « Lettonie » propose d'abord « Lettonie (tout le pays) ».
  await p.click('#addBtn'); await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfLast', 'Kalnina');
  await p.fill('#pfCity', 'Lettonie');
  await p.waitForSelector('#pfCityList [role=option]', T);
  const first = await p.textContent('#pfCityList [role=option]');
  check('« Lettonie » : « Lettonie (tout le pays) » en premier', first === 'Lettonie (tout le pays)', first);
  // Un pays qui commence seulement par la frappe ne passe pas devant les villes.
  const opts = async (q) => { await p.fill('#pfCity', ''); await p.fill('#pfCity', q); await p.waitForSelector('#pfCityList [role=option]', T); return p.$$eval('#pfCityList [role=option]', (l) => l.map((x) => x.textContent)); };
  const par = await opts('Par');
  check('« Par » : Paris avant tout pays (un pays par préfixe vient après les villes)', par.findIndex((x) => /^Paris/.test(x)) >= 0 && par.findIndex((x) => /^Paris/.test(x)) < 3 && par.every((x, i) => !/tout le pays/.test(x) || i > par.findIndex((y) => /^Paris/.test(y))), JSON.stringify(par));
  const can = await opts('Can');
  check('« Can » : pas Canada en tête', !/tout le pays/.test(can[0]), JSON.stringify(can));
  check('« USA » : États-Unis (tout le pays) en tête', /^États-Unis \(tout le pays\)$/.test((await opts('USA'))[0]));
  check('« Hollande » : Pays-Bas (tout le pays) en tête', /^Pays-Bas \(tout le pays\)$/.test((await opts('Hollande'))[0]));
  check('« Birmanie » : le Myanmar en tête', /\(tout le pays\)$/.test((await opts('Birmanie'))[0]) && /Myanmar/.test((await opts('Birmanie'))[0]));
  check('« République tchèque » : Tchéquie en tête', /^Tchéquie \(tout le pays\)$/.test((await opts('République tchèque'))[0]));
  const cor = await opts('Corée');
  check('« Corée » : la Corée du Sud avant la Corée du Nord', cor.findIndex((x) => /Corée du Sud/.test(x)) >= 0 && (cor.findIndex((x) => /Corée du Nord/.test(x)) < 0 || cor.findIndex((x) => /Corée du Sud/.test(x)) < cor.findIndex((x) => /Corée du Nord/.test(x))), JSON.stringify(cor));
  await p.fill('#pfCity', ''); await p.fill('#pfCity', 'Latvia');
  await p.waitForSelector('#pfCityList [role=option]', T);
  check('nom anglais « Latvia » : la même proposition', (await p.textContent('#pfCityList [role=option]')) === 'Lettonie (tout le pays)');
  await p.click('#pfCityList [role=option]');
  const slot = await p.evaluate(() => ({ v: document.getElementById('pfCity').value, whole: mainSlot.whole, c: mainSlot.country, note: document.getElementById('pfPoint').textContent }));
  check('choisi : libellé, pays, point indicatif', slot.v === 'Lettonie (tout le pays)' && slot.whole === true && slot.c === 'LV' && slot.note === 'Point : Pays', JSON.stringify(slot));
  // Corriger le champ : la première frappe remplace tout le libellé.
  await p.focus('#pfCity'); await p.keyboard.press('End'); await p.keyboard.type('R');
  check('première frappe dans un pays entier : le libellé est remplacé', (await p.inputValue('#pfCity')) === 'R' && await p.evaluate(() => mainSlot.whole === false), await p.inputValue('#pfCity'));
  await p.keyboard.press('Escape');
  await p.fill('#pfCity', 'Lettonie'); await p.waitForSelector('#pfCityList [role=option]', T); await p.click('#pfCityList [role=option]');
  await p.click('#pfSave'); await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const saved = await p.evaluate(() => Carnet.list().find((x) => x.lastName === 'Kalnina'));
  check('enregistré : { city: "", country: "LV", lat, lon, whole: true }', saved.places.length === 1 && saved.places[0].city === '' && saved.places[0].country === 'LV' && saved.places[0].whole === true && Math.abs(saved.places[0].lat - lv.lat) < 1e-6, JSON.stringify(saved.places));
  const rowPlace = await p.textContent(`#people li[data-id="${saved.id}"] .place`);
  check('ligne : « Lettonie (tout le pays) »', rowPlace === 'Lettonie (tout le pays)', rowPlace);

  // « Tout le pays » depuis une ville dont le pays est connu.
  await p.click('#addBtn'); await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfLast', 'Tamm');
  await p.fill('#pfCity', 'Tartu');
  await p.locator('#pfCityList [role=option]', { hasText: 'Estonie' }).first().click();
  const btn = p.locator('#pfPoint .whole-country');
  check('ville choisie : « Tout le pays » proposé', (await btn.textContent()) === 'Tout le pays' && (await btn.getAttribute('aria-label')) === 'Tout le pays : Estonie');
  await btn.click();
  check('« Tout le pays » : le lieu devient « Estonie (tout le pays) »', await p.evaluate(() => document.getElementById('pfCity').value === 'Estonie (tout le pays)' && mainSlot.whole && mainSlot.country === 'EE'));
  await p.click('#pfSave'); await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const ee = await p.evaluate(() => Carnet.list().find((x) => x.lastName === 'Tamm'));
  check('enregistré : pays entier Estonie', ee.places[0].whole === true && ee.places[0].country === 'EE' && ee.places[0].city === '', JSON.stringify(ee.places));
  // Réouverture : le libellé revient.
  await p.click(`#people li[data-id="${ee.id}"] .edit`); await p.waitForSelector('#personForm:not([hidden])', T);
  check('réouverture : « Estonie (tout le pays) »', (await p.inputValue('#pfCity')) === 'Estonie (tout le pays)' && await p.evaluate(() => mainSlot.whole === true));
  await p.click('#pfCancel');

  // Une fiche avec une vraie ville, pour comparer.
  const city = await p.evaluate(async () => (await Carnet.save({ lastName: 'Ozols', places: [{ city: 'Riga', country: 'LV', lat: 56.946, lon: 24.1059 }] })).id);
  await p.evaluate(() => { people = Carnet.list(); render(); });

  // Départ Paris : distance approchée « ≈ », pas d'itinéraire, nom accessible et marqueur.
  await p.evaluate(() => setOrigin({ lat: 48.853, lon: 2.349, label: 'Paris (France)' }));
  const r = await p.evaluate(({ a, b }) => {
    const row = (id) => document.querySelector(`#people li[data-id="${id}"]`);
    return { km: row(a).querySelector('.km').textContent, route: !!row(a).querySelector('.route'), aria: row(a).querySelector('h3.card-name').textContent, km2: row(b).querySelector('.km').textContent, route2: !!row(b).querySelector('.route'),
      pin: [...document.querySelectorAll('#map .pin')].find((m) => m.dataset.id === a)?.className || '', pinLabel: [...document.querySelectorAll('#map .pin')].find((m) => m.dataset.id === a)?.getAttribute('aria-label') || '' };
  }, { a: saved.id, b: city });
  check('pays entier : distance « ≈ 1 7xx km »', /^≈ 1\s?7\d\d km$/.test(r.km.replace(/\u202f|\u00a0/g, ' ')), r.km);
  check('ville : distance exacte, sans ≈', !/≈/.test(r.km2), r.km2);
  check('pays entier : pas d’itinéraire (la ville en a un)', !r.route && r.route2, JSON.stringify(r));
  check('nom accessible : « tout le pays »', /Kalnina, Lettonie \(tout le pays\)/.test(r.aria), r.aria);
  check('marqueur distinct (carré creux) et nommé', /\bcountry\b/.test(r.pin) && /tout le pays/.test(r.pinLabel), JSON.stringify(r));
  await p.evaluate(() => setOrigin(null));

  // Le nom du pays filtre la liste (français et anglais).
  await p.fill('#where', 'Lettonie'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const f1 = await p.$$eval('#people li[data-id]', (l) => l.map((x) => x.dataset.id));
  check('« Lettonie » trouve la fiche « tout le pays » et celle de Riga', f1.includes(saved.id) && f1.includes(city), JSON.stringify(f1));
  await p.fill('#where', 'latvia'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  check('« latvia » aussi', (await p.$$eval('#people li[data-id]', (l) => l.map((x) => x.dataset.id))).includes(saved.id));
  const shown = async (q) => { await p.fill('#where', q); await p.keyboard.press('Escape'); await p.waitForTimeout(300); return p.$$eval('#people li[data-id]', (l) => l.map((x) => x.dataset.id)); };
  const it = await p.evaluate(async () => { const a = await Carnet.save({ lastName: 'Rossi', places: [{ city: 'Roma', country: 'IT', lat: 41.89, lon: 12.48 }] }); const b = await Carnet.save({ lastName: 'Keita', places: [{ city: '', country: 'ML', lat: 12.65, lon: -8, whole: true }] }); const c = await Carnet.save({ lastName: 'Smith', places: [{ city: '', country: 'US', lat: 38.9, lon: -77, whole: true }] }); people = Carnet.list(); render(); return [a.id, b.id, c.id]; });
  const ali = await shown('Ali');
  check('« Ali » : ni l’Italie ni le Mali (pays : seulement au début d’un mot)', !ali.includes(it[0]) && !ali.includes(it[1]), JSON.stringify(ali));
  const let3 = await shown('Let');
  check('« Let » : les fiches lettones (pays entier et Riga)', let3.includes(saved.id) && let3.includes(city), JSON.stringify(let3));
  const lett = await shown('Lettonie');
  check('« Lettonie » : les fiches lettones', lett.includes(saved.id) && lett.includes(city));
  check('« États » et « Etats-Unis » : la fiche des États-Unis', (await shown('États')).includes(it[2]) && (await shown('Etats-Unis')).includes(it[2]));
  check('« Ital » : la fiche d’Italie (début du nom)', (await shown('Ital')).includes(it[0]));
  await p.evaluate(async (ids) => { for (const id of ids) await Carnet.remove(id); people = Carnet.list(); render(); }, it);
  // Comme départ : « Lettonie (tout le pays) » proposé dans le champ Lieu ou nom.
  await p.fill('#where', ''); await p.fill('#where', 'Lettonie');
  await p.waitForSelector('#placeList [role=option]', T);
  check('champ Lieu ou nom : « Lettonie (tout le pays) » proposé en premier', (await p.textContent('#placeList [role=option]')) === 'Lettonie (tout le pays)');
  await p.click('#placeList [role=option]'); await p.waitForTimeout(300);
  check('départ Lettonie : tri depuis la capitale', await p.evaluate(() => /Lettonie \(tout le pays\)/.test(document.getElementById('originText').textContent)));
  const inC = await p.evaluate((id) => ({ km: document.querySelector(`#people li[data-id="${id}"] .km`).textContent, first: document.querySelector('#people li[data-id]').dataset.id }), saved.id);
  check('départ dans le pays : « dans le pays », classé en tête', inC.km === 'dans le pays' && inC.first === saved.id, JSON.stringify(inC));
  await p.click('#originClear');

  // vCard : un pays sans ville donne un pays entier.
  const vc = await p.evaluate(() => contactsFromVcards([new TextEncoder().encode(['BEGIN:VCARD', 'VERSION:3.0', 'N:Berzins;Janis', 'ADR:;;;;;;Latvia', 'END:VCARD', 'BEGIN:VCARD', 'VERSION:3.0', 'N:Nulle;Part', 'ADR:;;;;;;Atlantide', 'END:VCARD', ''].join('\r\n'))]));
  const v0 = vc.people[0], v1 = vc.people[1];
  check('vCard : pays seul → « tout le pays », point de la capitale', v0.places.length === 1 && v0.places[0].whole === true && v0.places[0].country === 'LV' && v0.places[0].city === '' && Math.abs(v0.places[0].lat - lv.lat) < 1e-6, JSON.stringify(v0.places));
  check('vCard : pays inconnu sans ville → aucun lieu', v1.places.length === 0, JSON.stringify(v1.places));

  const look = await p.evaluate(() => { const el = document.querySelector('#map .pin.country'); return el ? getComputedStyle(el, '::before').borderStyle : ''; });
  check('marqueur d’un pays entier : carré creux en tirets', look === 'dashed', look);
  check('countries.js : capitale ou ville principale (bit)', await p.evaluate(() => countryPoint('LV').capital === true && countryPoint('IL').capital === false && Math.abs(countryPoint('GQ').lat - 3.756) < 0.01));
  const dd = await p.evaluate(() => Carnet.normalize({ lastName: 'D', places: [{ country: 'LV', lat: 56.9, lon: 24.1, whole: true }, { country: 'lv', lat: 57, lon: 25, whole: true }] }, 'keep').places.length);
  check('un pays entier n’est gardé qu’une fois par fiche', dd === 1, String(dd));
  // Verrouiller pendant un placement demandé : tout est désarmé.
  await p.click(`#people li[data-id="${saved.id}"] .edit`); await p.waitForSelector('#personForm:not([hidden])', T);
  await p.click('#pfArmLine .place-arm');
  await p.evaluate(() => { Carnet.lock(); onLocked(); });
  check('verrou pendant un placement : désarmé, consigne vide', await p.evaluate(() => !arming && document.getElementById('mapHint').textContent === '' && !document.getElementById('map').classList.contains('placing')));

  // Anciennes fiches : inchangées (pas de champ whole ajouté), whole strictement booléen.
  const mig = await p.evaluate(() => {
    const old = Carnet.normalize ? Carnet.normalize({ lastName: 'Vieux', city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }, 'keep') : null;
    const fake = Carnet.normalize ? Carnet.normalize({ lastName: 'Faux', places: [{ city: 'Riga', country: 'LV', lat: 56.9, lon: 24.1, whole: 'oui' }] }, 'keep') : null;
    return { old, fake };
  });
  check('ancienne fiche : lieu inchangé, sans whole', mig.old && JSON.stringify(mig.old.places) === JSON.stringify([{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }]), JSON.stringify(mig.old && mig.old.places));
  check('whole non booléen : ignoré (une ville)', mig.fake && !('whole' in mig.fake.places[0]) && mig.fake.places[0].city === 'Riga', JSON.stringify(mig.fake && mig.fake.places));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
