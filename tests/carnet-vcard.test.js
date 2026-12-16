// Import de contacts vCard (.vcf) dans le carnet : lecture locale de plusieurs fichiers (2.1, 3.0, 4.0),
// encodages (quoted-printable, CHARSET, BOM, CRLF), aperçu (à ajouter, déjà présentes, ville introuvable,
// sans nom), « Ajouter » et « Annuler », lieux et coordonnées, GEO prioritaire, verrou, limites.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const T = { timeout: 20000 };

// --- Fichiers vCard ---
const crlf = (s) => s.replace(/\r?\n/g, '\r\n');
// 3.0, BOM et CRLF : une adresse à Tallinn, une fiche avec GEO (et propriété groupée), une fiche avec FN seul.
const v30 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(crlf(`BEGIN:VCARD
VERSION:3.0
n:Tamm;Kadri;;;
FN:Kadri Tamm
EMAIL;TYPE=INTERNET:kadri@ex.ee
TEL;TYPE=WORK:+372 600 0000
TEL;TYPE=CELL:+372 5555 1234
ORG:Studio Nord;Desk
TITLE:Photographe
ADR;TYPE=WORK:;;Narva mnt 5;Tallinn;;10117;Estonia
NOTE:Disponible le week-end\\, sauf août\\nAppeler avant.
X-UNKNOWN;FOO=bar:ignoré
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:Moreau;Lucie;;;
item1.EMAIL;type=INTERNET:lucie@ex.fr
item1.X-ABLabel:_$!<Other>!$_
GEO:48.8566;2.3522
ADR:;;;Lyon;;;France
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Jean-Pierre de La Tour
END:VCARD
`), 'utf8')]);
// 2.1 façon Outlook : QUOTED-PRINTABLE en UTF-8, coupures douces, ligne repliée, PHOTO ignorée.
const v21 = Buffer.from(crlf(`BEGIN:VCARD
VERSION:2.1
N;LANGUAGE=fr;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Dupr=C3=A9;H=C3=A9l=C3=A8ne
FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:H=C3=A9l=C3=A8ne Dupr=C3=A9
TITLE:Photographe
  de presse
TEL;WORK;VOICE:+33 4 77 00 00 00
TEL;CELL;VOICE:+33 6 12 34 56 78
ADR;WORK;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;;12 rue de la R=C3=A9publique;Saint-=C3=89tienne;;42000;Fr=
ance
NOTE;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Ligne un, d=C3=A9j=C3=A0=0D=0ALigne =
deux
EMAIL;PREF;INTERNET:helene@example.fr
PHOTO;TYPE=JPEG;ENCODING=BASE64:
    /9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQ
    CgwSExIQEw8QEBD/yQALCAABAAEBAREA

END:VCARD
`), 'utf8');
// 2.1 en WINDOWS-1252 (octets bruts, sans quoted-printable).
const v1252 = Buffer.from(crlf(`BEGIN:VCARD
VERSION:2.1
N;CHARSET=WINDOWS-1252:Lefèvre;Anaïs
TEL;HOME:01 23 45 67 89
ADR;HOME;CHARSET=WINDOWS-1252:;;;Besançon;;;France
END:VCARD
`), 'latin1');
// 4.0 : GEO:geo: prioritaire sur la ville, PREF=1, téléphone en URI.
const v40 = Buffer.from(`BEGIN:VCARD
VERSION:4.0
N:Rossi;Marco;;;
EMAIL;TYPE=work:marco.work@ex.it
EMAIL;PREF=1:marco@ex.it
TEL;VALUE=uri;TYPE="voice,home":tel:+39-06-1234
GEO:geo:41.9028,12.4964
ADR:;;;Roma;;;Italy
PHOTO:data:image/png;base64,iVBORw0KGgo=
END:VCARD
`, 'utf8');
// Divers (LF seul) : doublons, ville introuvable, sans nom, nom piégé, ville sans pays.
const vMisc = Buffer.from(`BEGIN:VCARD
VERSION:3.0
N:Petit;Marc;;;
EMAIL:MARC@EX.ORG
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:roux;PAUL;;;
TEL:06 11 22 33 44
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:Nowhere;Nina;;;
ADR:;;;Zyxwvuville;;;France
END:VCARD
BEGIN:VCARD
VERSION:3.0
EMAIL:anon@ex.org
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:<img src=x onerror="window.__xss=1">;Bob;;;
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:Sans;Pays;;;
ADR:;;;Tartu;;;
END:VCARD
`, 'utf8');
const files = [
  { name: 'contacts-30.vcf', mimeType: 'text/vcard', buffer: v30 },
  { name: 'outlook-21.vcf', mimeType: 'text/x-vcard', buffer: v21 },
  { name: 'ancien-1252.vcf', mimeType: 'text/x-vcard', buffer: v1252 },
  { name: 'contact-40.vcf', mimeType: 'text/vcard', buffer: v40 },
  { name: 'divers.vcf', mimeType: 'text/vcard', buffer: vMisc },
];

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, undoSeconds: 15 })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const stored = async () => JSON.stringify(await sw.evaluate(() => chrome.storage.local.get('carnet')));
  const unlockUi = async () => {
    await p.fill('#pass1', PASS); await p.click('#lockGo');
    await p.waitForSelector('#bookView', { state: 'visible', ...T });
  };

  await ev((pass) => Carnet.create(pass), PASS);
  await ev(async () => {
    await Carnet.save({ firstName: 'Marc', lastName: 'Petit', email: 'marc@ex.org' });
    await Carnet.save({ firstName: 'Paul', lastName: 'Roux', phone: '06 11 22 33 44' });
  });
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await unlockUi();
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 2, null, T);

  check('bouton « Importer des contacts (.vcf)… » à côté de « Importer… »', (await p.textContent('#vcardBtn')).trim() === 'Importer des contacts (.vcf)…'
    && (await ev(() => document.querySelector('#importBtn').parentElement === document.querySelector('#vcardBtn').parentElement)));
  check('champ fichier : .vcf, plusieurs fichiers', (await p.getAttribute('#vcardFile', 'accept')) === '.vcf,text/vcard,text/x-vcard' && (await ev(() => document.querySelector('#vcardFile').multiple)));

  // --- aperçu puis Annuler ---
  const before = await stored();
  await p.setInputFiles('#vcardFile', files);
  await p.waitForSelector('#vcardDialog[open]', T);
  const pv = await p.textContent('#vcSummary');
  check('aperçu : à ajouter : 9, cinq noms puis « et 4 autres »', /à ajouter : 9/.test(pv) && /et 4 autres/.test(pv) && /Kadri Tamm/.test(pv), pv);
  check('aperçu : déjà présentes : 2 (même nom et email ; même nom, sans email, même téléphone)', /déjà présentes : 2/.test(pv), pv);
  check('aperçu : ville introuvable : 1 (Nina Nowhere)', /ville introuvable : 1 \(Nina Nowhere\)/.test(pv), pv);
  check('aperçu : ignorées (sans nom) : 1', /ignorées \(sans nom\) : 1/.test(pv), pv);
  check('aperçu : « Ajouter » a le focus, pas de « Remplacer »', (await ev(() => document.activeElement.id)) === 'vcAdd' && /primary/.test(await p.getAttribute('#vcAdd', 'class'))
    && !(await ev(() => [...document.querySelectorAll('#vcardDialog button')].some((b) => /Remplacer/.test(b.textContent)))));
  check('aperçu : « Ajouter » décrit par le résumé', (await p.getAttribute('#vcAdd', 'aria-describedby')) === 'vcSummary');
  check('aperçu : rien n’est écrit', (await stored()) === before);
  await p.click('#vcCancel');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  check('Annuler : carnet identique octet pour octet', (await stored()) === before);
  check('Annuler : toujours 2 fiches', (await ev(() => Carnet.list())).length === 2);

  // --- échec d'écriture : rien n'est écrit, la fenêtre reste ouverte ---
  await p.setInputFiles('#vcardFile', files);
  await p.waitForSelector('#vcardDialog[open]', T);
  await ev(() => { window.__seal = sealCarnet; window.sealCarnet = () => Promise.reject(new Error('boom')); });
  await p.click('#vcAdd');
  await p.waitForFunction(() => document.querySelector('#vcMsg').textContent.length > 0, null, T);
  check('échec : message, fenêtre ouverte, carnet identique octet pour octet', (await p.isVisible('#vcardDialog')) && (await stored()) === before, await p.textContent('#vcMsg'));
  await ev(() => { window.sealCarnet = window.__seal; });

  // --- Ajouter ---
  await p.click('#vcAdd');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 11, null, T);
  check('Ajouter : message de résultat', /9/.test(await p.textContent('#bookMsg')), await p.textContent('#bookMsg'));
  const list = await ev(() => Carnet.list());
  const by = (ln) => list.find((x) => x.lastName === ln);
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.01;
  const tamm = by('Tamm');
  check('Tallinn : ville, pays EE, coordonnées', tamm && tamm.city === 'Tallinn' && tamm.country === 'EE' && near(tamm.lat, 59.437) && near(tamm.lon, 24.754), JSON.stringify(tamm));
  check('3.0 : email, mobile préféré', tamm && tamm.firstName === 'Kadri' && tamm.email === 'kadri@ex.ee' && tamm.phone === '+372 5555 1234', JSON.stringify(tamm));
  check('notes : ORG et TITLE puis la note (échappements 3.0)', tamm && tamm.notes === 'Studio Nord, Desk — Photographe\nDisponible le week-end, sauf août\nAppeler avant.', JSON.stringify(tamm && tamm.notes));
  const lucie = by('Moreau');
  check('GEO prioritaire sur la ville (Lyon)', lucie && lucie.lat === 48.8566 && lucie.lon === 2.3522 && lucie.city === 'Lyon' && lucie.country === 'FR', JSON.stringify(lucie));
  check('propriété groupée item1.EMAIL', lucie && lucie.email === 'lucie@ex.fr', JSON.stringify(lucie));
  const tour = by('Tour');
  check('FN seul : dernier mot = nom', tour && tour.firstName === 'Jean-Pierre de La', JSON.stringify(tour));
  const helene = by('Dupré');
  check('2.1 quoted-printable UTF-8 : Hélène Dupré', helene && helene.firstName === 'Hélène', JSON.stringify(helene));
  check('Saint-Étienne : ville, pays FR, coordonnées (coupure douce)', helene && helene.city === 'Saint-Étienne' && helene.country === 'FR' && near(helene.lat, 45.434) && near(helene.lon, 4.39), JSON.stringify(helene));
  check('2.1 : mobile (CELL) préféré, email PREF', helene && helene.phone === '+33 6 12 34 56 78' && helene.email === 'helene@example.fr', JSON.stringify(helene));
  check('2.1 : ligne repliée, note sur deux lignes, PHOTO ignorée', helene && helene.notes === 'Photographe de presse\nLigne un, déjà\nLigne deux', JSON.stringify(helene && helene.notes));
  const anais = by('Lefèvre');
  check('2.1 WINDOWS-1252 : Anaïs Lefèvre, Besançon', anais && anais.firstName === 'Anaïs' && anais.city === 'Besançon' && anais.country === 'FR' && near(anais.lat, 47.249), JSON.stringify(anais));
  const rossi = by('Rossi');
  check('4.0 : PREF=1, GEO:geo: prioritaire, téléphone écrit tel quel', rossi && rossi.email === 'marco@ex.it' && rossi.lat === 41.9028 && rossi.lon === 12.4964 && rossi.phone === '+39-06-1234' && rossi.country === 'IT', JSON.stringify(rossi));
  const nina = by('Nowhere');
  check('ville introuvable : ville gardée, pas de point', nina && nina.city === 'Zyxwvuville' && nina.lat === null && nina.lon === null && nina.country === 'FR', JSON.stringify(nina));
  const pays = by('Sans');
  check('ville sans pays : nom exact, pays déduit (Tartu, EE)', pays && pays.country === 'EE' && near(pays.lat, 58.381), JSON.stringify(pays));
  check('aucune trace de la PHOTO', !JSON.stringify(list).includes('/9j/') && !JSON.stringify(list).includes('iVBOR'));
  check('doublons non fusionnés : Marc Petit et Paul Roux une seule fois, inchangés', list.filter((x) => x.lastName.toLowerCase() === 'petit').length === 1 && list.filter((x) => x.lastName.toLowerCase() === 'roux').length === 1 && by('Petit').email === 'marc@ex.org');
  const added = list.filter((x) => !['Petit', 'Roux'].includes(x.lastName));
  check('nouvelles fiches : id, created, modified neufs et distincts', added.length === 9 && new Set(added.map((x) => x.id)).size === 9 && added.every((x) => /^p-/.test(x.id) && typeof x.created === 'number' && x.modified === x.created), JSON.stringify(added.map((x) => [x.id, x.created, x.modified])));
  check('nom piégé : rendu comme texte', (await ev(() => window.__xss)) === undefined && (await ev(() => !document.querySelector('#people img'))) && /<img/.test(await p.textContent('#people')));
  await ev(() => Carnet.lock());
  await ev((pass) => Carnet.unlock(pass), PASS);
  check('scellé avec la phrase de l’utilisateur', (await ev(() => Carnet.list())).length === 11);
  check('fiches jamais en clair dans le stockage', !/Tamm|Dupr|Rossi/.test(await stored()));
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await unlockUi();

  // --- importer deux fois : tout est déjà présent ---
  await p.setInputFiles('#vcardFile', [files[0]]);
  await p.waitForSelector('#vcardDialog[open]', T);
  check('réimport : déjà présentes : 2 (fiches sans email ni téléphone : ajoutées de nouveau)', /déjà présentes : 2/.test(await p.textContent('#vcSummary')), await p.textContent('#vcSummary'));
  await p.click('#vcCancel');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });

  // --- verrou pendant l'aperçu ---
  await p.setInputFiles('#vcardFile', files);
  await p.waitForSelector('#vcardDialog[open]', T);
  const beforeLock = await stored();
  await ev(() => Carnet.lock());
  await p.click('#vcAdd', { force: true, noWaitAfter: true }).catch(() => {});
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou pendant l’aperçu : fenêtre fermée, message', !(await p.isVisible('#vcardDialog')) && /verrouill/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  check('verrou pendant l’aperçu : rien n’est écrit', (await stored()) === beforeLock);
  check('verrou : rien du fichier ne reste dans la fenêtre', (await p.textContent('#vcSummary')) === '');
  check('Carnet.addMany verrouillé : locked', (await ev(() => Carnet.addMany([{ lastName: 'X' }]).then(() => 'ok', (e) => e.message))) === 'locked');
  await unlockUi();

  // --- limites ---
  const beforeCap = await stored();
  await p.setInputFiles('#vcardFile', [files[0], { name: 'enorme.vcf', mimeType: 'text/vcard', buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 0x41) }]);
  await p.waitForFunction(() => /5 Mo/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('fichier de plus de 5 Mo : message, rien d’importé', /enorme\.vcf/.test(await p.textContent('#bookMsg')) && !(await p.isVisible('#vcardDialog')) && (await stored()) === beforeCap, await p.textContent('#bookMsg'));
  const many = Buffer.from('BEGIN:VCARD\nVERSION:3.0\nN:X;Y\nEND:VCARD\n'.repeat(5001));
  await p.setInputFiles('#vcardFile', [{ name: 'beaucoup.vcf', mimeType: 'text/vcard', buffer: many }]);
  await p.waitForFunction(() => /5\s000/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('plus de 5 000 contacts : message, rien d’importé', !(await p.isVisible('#vcardDialog')) && (await stored()) === beforeCap, await p.textContent('#bookMsg'));
  await p.setInputFiles('#vcardFile', [{ name: 'vide.vcf', mimeType: 'text/vcard', buffer: Buffer.from('rien ici') }]);
  await p.waitForFunction(() => /Aucun contact/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('fichier sans vCard : message clair', !(await p.isVisible('#vcardDialog')) && (await stored()) === beforeCap);

  // --- N sans nom de famille : FN donne prénom et nom, sans doublon du prénom ---
  const fnOnly = await ev(() => contactsFromVcards([new TextEncoder().encode('BEGIN:VCARD\nVERSION:3.0\nN:;Kadri;;;\nFN:Kadri Tamm\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nN:;Solo;;;\nFN:Solo\nEND:VCARD\n')]).people.map((x) => [x.firstName, x.lastName]));
  check('N sans nom, FN complet : prénom et nom de FN', JSON.stringify(fnOnly) === JSON.stringify([['Kadri', 'Tamm'], ['', 'Solo']]), JSON.stringify(fnOnly));

  // --- anglais ---
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await unlockUi();
  check('EN : “Import contacts (.vcf)…”', (await p.textContent('#vcardBtn')).trim() === 'Import contacts (.vcf)…', await p.textContent('#vcardBtn'));
  await p.setInputFiles('#vcardFile', [files[4]]);
  await p.waitForSelector('#vcardDialog[open]', T);
  const en = await p.textContent('#vcSummary');
  check('EN : preview lines', /to add: 3/.test(en) && /already present: 2/.test(en) && /city not found: 1/.test(en) && /skipped \(no name\): 1/.test(en), en);
  await p.click('#vcCancel');

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close().catch(() => {});
  process.exit(failed ? 1 : 0);
})();
