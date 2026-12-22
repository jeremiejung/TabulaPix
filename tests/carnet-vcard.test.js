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
TEL;VALUE=uri;TYPE="voice,home":tel:+39-06-6982-1234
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
const card0 = (body) => `BEGIN:VCARD\nVERSION:3.0\n${body}\nEND:VCARD\n`;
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
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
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
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await unlockUi();
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 2, null, T);

  check('bouton « Contacts (.vcf)… » à côté de « Importer… », dans le bloc « Sauvegarde et partage » des Réglages', (await p.textContent('#vcardBtn')).trim() === 'Contacts (.vcf)…'
    && (await ev(() => document.querySelector('#importBtn').parentElement === document.querySelector('#vcardBtn').parentElement && document.querySelector('#vcardBtn').closest('#setPanel .set-block').querySelector('h3').textContent === 'Sauvegarde et partage')));
  check('champ fichier : .vcf, plusieurs fichiers', (await p.getAttribute('#vcardFile', 'accept')) === '.vcf,text/vcard,text/x-vcard' && (await ev(() => document.querySelector('#vcardFile').multiple)));

  // --- aperçu puis Annuler ---
  const before = await stored();
  await p.setInputFiles('#vcardFile', files);
  await p.waitForSelector('#vcardDialog[open]', T);
  const pv = await p.textContent('#vcSummary');
  check('aperçu : à ajouter : 9, cinq noms puis « et 4 autres »', /à ajouter : 9/.test(pv) && /et 4 autres/.test(pv) && /Kadri Tamm/.test(pv), pv);
  check('aperçu : déjà présentes : 2, avec les noms (même nom et email ; même nom, sans email, même téléphone)', /déjà présentes : 2 \(Marc Petit, PAUL roux\)/.test(pv), pv);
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
  await ev(() => { window.__seal = sealCarnetWithKey; window.sealCarnetWithKey = () => Promise.reject(new Error('boom')); });
  await p.click('#vcAdd');
  await p.waitForFunction(() => document.querySelector('#vcMsg').textContent.length > 0, null, T);
  check('échec : message, fenêtre ouverte, carnet identique octet pour octet', (await p.isVisible('#vcardDialog')) && (await stored()) === before, await p.textContent('#vcMsg'));
  await ev(() => { window.sealCarnetWithKey = window.__seal; });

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
  check('4.0 : PREF=1, GEO:geo: prioritaire, téléphone sans « tel: », au format international', rossi && rossi.email === 'marco@ex.it' && rossi.lat === 41.9028 && rossi.lon === 12.4964 && rossi.phone === '+39 06 6982 1234' && rossi.country === 'IT', JSON.stringify(rossi));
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
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await unlockUi();

  // --- importer deux fois : tout est déjà présent ---
  await p.setInputFiles('#vcardFile', [files[0]]);
  await p.waitForSelector('#vcardDialog[open]', T);
  check('réimport : tout est déjà présent (sans email ni téléphone des deux côtés : même nom = doublon)', /à ajouter : 0/.test(await p.textContent('#vcSummary')) && /déjà présentes : 3/.test(await p.textContent('#vcSummary')), await p.textContent('#vcSummary'));
  check('réimport : rien à ajouter, « Ajouter » désactivé', await p.isDisabled('#vcAdd'));
  await p.click('#vcCancel');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });

  // --- pendant l'écriture : ni Annuler ni Échap ; doublons dans les fichiers ---
  const dupFile = Buffer.from(card0('N:Petit;Marc\nEMAIL:marc@ex.org') + card0('N:Dou;Ble\nEMAIL:d@ex.org') + card0('N:dou;ble\nEMAIL:D@EX.ORG'));
  await p.setInputFiles('#vcardFile', [{ name: 'double.vcf', mimeType: 'text/vcard', buffer: dupFile }]);
  await p.waitForSelector('#vcardDialog[open]', T);
  const dupTxt = await p.textContent('#vcSummary');
  check('doublon dans les fichiers : nommé et compté à part', /déjà présentes : 2 \(Marc Petit, ble dou ; dont 1 en double dans les fichiers\)/.test(dupTxt) && /à ajouter : 1 \(Ble Dou\)/.test(dupTxt), dupTxt);
  await ev(() => { window.__seal = sealCarnetWithKey; window.sealCarnetWithKey = (...a) => new Promise((res) => { window.__go = () => res(window.__seal(...a)); }); });
  await p.click('#vcAdd');
  await p.waitForFunction(() => typeof window.__go === 'function', null, T);
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape'); // une seconde fois : Chrome peut alors fermer malgré preventDefault
  check('écriture en cours : Annuler désactivé, Échap sans effet', (await p.isVisible('#vcardDialog')) && (await p.isDisabled('#vcCancel')));
  await ev(() => { window.__go(); window.sealCarnetWithKey = window.__seal; delete window.__go; });
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  check('écriture finie : 1 fiche ajoutée', (await ev(() => Carnet.list())).filter((x) => x.lastName === 'Dou').length === 1);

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
  // verrou pendant l'aperçu en préparation : « Lecture… » ne reste pas
  await unlockUi();
  await ev(() => { window.__pc = Carnet.previewContacts; Carnet.previewContacts = async () => { Carnet.lock(); throw new Error('locked'); }; });
  await p.setInputFiles('#vcardFile', [files[3]]);
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('verrou pendant la préparation : message', /verrouill/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  await ev(() => { Carnet.previewContacts = window.__pc; });
  await unlockUi();
  check('verrou pendant la préparation : « Lecture… » ne reste pas', !/Lecture/.test(await p.textContent('#bookMsg')), await p.textContent('#bookMsg'));
  await ev(() => Carnet.lock());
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
  await p.waitForFunction(() => /Aucune vCard trouvée dans ce fichier/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('fichier sans vCard : message clair', !(await p.isVisible('#vcardDialog')) && (await stored()) === beforeCap);

  // --- plusieurs fichiers sans vCard, ou certains seulement ---
  await p.setInputFiles('#vcardFile', [{ name: 'a.vcf', mimeType: 'text/vcard', buffer: Buffer.from('x') }, { name: 'b.vcf', mimeType: 'text/vcard', buffer: Buffer.from('y') }]);
  await p.waitForFunction(() => /Aucune vCard trouvée dans ces fichiers/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('plusieurs fichiers sans vCard : message au pluriel', (await stored()) === beforeCap);
  await p.setInputFiles('#vcardFile', [{ name: 'notes.vcf', mimeType: 'text/vcard', buffer: Buffer.from('rien') }, { name: 'bon.vcf', mimeType: 'text/vcard', buffer: Buffer.from('BEGIN:VCARD\nVERSION:3.0\nN:Neuf;Nils\nEND:VCARD\n') }]);
  await p.waitForSelector('#vcardDialog[open]', T);
  check('fichier sans vCard parmi d’autres : nommé dans l’aperçu', /sans vCard, ignorés : notes\.vcf/.test(await p.textContent('#vcSummary')), await p.textContent('#vcSummary'));
  await p.click('#vcCancel');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  // 15 Mo en tout
  const four = Buffer.alloc(4 * 1024 * 1024, 0x41);
  await p.setInputFiles('#vcardFile', [1, 2, 3, 4].map((k) => ({ name: `q${k}.vcf`, mimeType: 'text/vcard', buffer: four })));
  await p.waitForFunction(() => /15 Mo/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('plus de 15 Mo en tout : message, rien d’importé', !(await p.isVisible('#vcardDialog')) && (await stored()) === beforeCap, await p.textContent('#bookMsg'));

  // --- règle des doublons : même nom, et même email, ou même téléphone (9 derniers chiffres), ou ni l'un ni l'autre ---
  const dup = await ev(async () => {
    const pv = await Carnet.previewContacts([
      { firstName: 'Paul', lastName: 'Roux', email: 'paul@ex.org', phone: '+33 6 11 22 33 44' }, // local : sans email, 06 11 22 33 44
      { firstName: 'Ana', lastName: 'Diff', email: 'a1@ex.org', phone: '06 11 11 11 11' },
      { firstName: 'Ana', lastName: 'Diff', email: 'a2@ex.org', phone: '06 22 22 22 22' },
      { firstName: 'Cy', lastName: 'Tel', email: 'c1@ex.org', phone: '06 12 34 56 78' },
      { firstName: 'Cy', lastName: 'Tel', email: 'c2@ex.org', phone: '+33 (0)6 12 34 56 78' },
      { firstName: 'Bo', lastName: 'Court', phone: '12345' },
      { firstName: 'Bo', lastName: 'Court', phone: '12345' },
      { firstName: 'Si', lastName: 'Six', phone: '12 34 56' },
      { firstName: 'Si', lastName: 'Six', phone: '123456' },
    ]);
    return { added: pv.added.map((x) => x.lastName + '/' + (x.email || x.phone)), dups: pv.duplicates.map((x) => x.lastName + '/' + (x.email || x.phone)) };
  });
  check('doublon : email d’un seul côté, même téléphone (+33 6… = 06…)', dup.dups.includes('Roux/paul@ex.org'), JSON.stringify(dup));
  check('doublon : emails différents mais même téléphone', dup.dups.includes('Tel/c2@ex.org') && dup.added.includes('Tel/c1@ex.org'), JSON.stringify(dup));
  check('pas un doublon : emails et téléphones différents', dup.added.includes('Diff/a1@ex.org') && dup.added.includes('Diff/a2@ex.org'), JSON.stringify(dup));
  check('moins de 6 chiffres : pas de comparaison de téléphone', dup.added.filter((x) => x === 'Court/12345').length === 2, JSON.stringify(dup));
  check('6 à 8 chiffres : tous les chiffres comparés', dup.dups.includes('Six/123456'), JSON.stringify(dup));

  // --- verrou juste au choix des fichiers : un message le dit ---
  await ev(() => { const d = Object.getOwnPropertyDescriptor(Blob.prototype, 'size'); Object.defineProperty(File.prototype, 'size', { configurable: true, get() { delete File.prototype.size; Carnet.lock(); return d.get.call(this); } }); });
  await p.setInputFiles('#vcardFile', [files[3]]);
  await p.waitForSelector('#lockView:not([hidden])', T);
  check('vCard : verrou au choix des fichiers, message', /verrouill/.test(await p.textContent('#lockMsg')), await p.textContent('#lockMsg'));
  await unlockUi();

  // --- analyse directe (contactsFromVcards) ---
  const parse = (txt) => ev((t) => { const r = contactsFromVcards([new TextEncoder().encode(t)]); return { ...r, people: r.people.map((x) => ({ ...x })) }; }, txt);
  const card = (body, v = '3.0') => `BEGIN:VCARD\nVERSION:${v}\n${body}\nEND:VCARD\n`;
  // cartes perdues : END manquant, END avalé par une coupure douce
  let r = await parse('BEGIN:VCARD\nVERSION:3.0\nN:A;a\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nN:B;b\nBEGIN:VCARD\nVERSION:3.0\nN:C;c\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nN:D;d\nEND:VCARD\n');
  check('END:VCARD manquant : les cartes suivantes sont gardées (A, B, C, D)', r.people.map((x) => x.lastName).join() === 'A,B,C,D', JSON.stringify(r.people.map((x) => x.lastName)));
  r = await parse('BEGIN:VCARD\r\nVERSION:2.1\r\nN:E;e\r\nNOTE;ENCODING=QUOTED-PRINTABLE:fin =\r\nEND:VCARD\r\nBEGIN:VCARD\r\nVERSION:2.1\r\nN:F;f\r\nNOTE;ENCODING=QUOTED-PRINTABLE:a=\r\nTEL:01 02\r\nEND:VCARD\r\nBEGIN:VCARD\r\nVERSION:2.1\r\nN:G;g\r\nEND:VCARD\r\n');
  check('« = » final avant END:VCARD : END n’est pas avalé', r.people.map((x) => x.lastName).join() === 'E,F,G' && r.people[0].notes === 'fin' && r.people[1].phone === '01 02', JSON.stringify(r.people));
  r = await parse('BEGIN:VCARD\nVERSION:2.1\nN:Outer;O\nAGENT:\nBEGIN:VCARD\nVERSION:2.1\nN:Inner;I\nEMAIL:inner@ex.org\nEND:VCARD\nEMAIL:outer@ex.org\nEND:VCARD\n' + card('N:Next;N'));
  check('AGENT 2.1 : la carte imbriquée est ignorée, la carte extérieure continue', r.people.map((x) => x.lastName).join() === 'Outer,Next' && r.people[0].email === 'outer@ex.org', JSON.stringify(r.people));
  // vitesse : PHOTO repliée de 4 Mo, chaîne quoted-printable de 1,2 Mo
  const photoLines = []; for (let k = 0; k < 4 * 1024 * 1024 / 76; k++) photoLines.push(' ' + 'QUJD'.repeat(19));
  const bigPhoto = card('N:Photo;P\nPHOTO;ENCODING=b;TYPE=JPEG:QUJD\n' + photoLines.join('\n') + '\nEMAIL:p@ex.org');
  const t0 = await ev((t) => { const b = new TextEncoder().encode(t); const s = performance.now(); const r = contactsFromVcards([b]); return [performance.now() - s, r.people.length, r.people[0].email]; }, bigPhoto);
  check('PHOTO repliée de 4 Mo : lue en moins d’une seconde', t0[0] < 1000 && t0[1] === 1 && t0[2] === 'p@ex.org', JSON.stringify(t0));
  const qpLines = []; for (let k = 0; k < 1.2 * 1024 * 1024 / 75; k++) qpLines.push('abc=C3=A9'.repeat(8) + '=');
  const bigQp = card('N:Qp;Q\nNOTE;ENCODING=QUOTED-PRINTABLE:' + qpLines.join('\n') + 'fin\nEMAIL:q@ex.org', '2.1');
  const t1 = await ev((t) => { const b = new TextEncoder().encode(t); const s = performance.now(); const r = contactsFromVcards([b]); return [performance.now() - s, r.people.length, r.people[0].email, r.people[0].notes.length]; }, bigQp);
  check('chaîne quoted-printable de 1,2 Mo : lue en moins d’une seconde, note coupée à 2 000', t1[0] < 1000 && t1[1] === 1 && t1[2] === 'q@ex.org' && t1[3] <= 2000, JSON.stringify(t1));
  // 2 000 cartes, villes introuvables toutes différentes
  let lots = ''; for (let k = 0; k < 2000; k++) lots += card(`N:Lot${k};L\nADR:;;;Qzxville${k};;;France`);
  const t2 = await ev((t) => { const b = new TextEncoder().encode(t); const s = performance.now(); const r = contactsFromVcards([b]); return [performance.now() - s, r.people.length, r.people.filter((x) => x.lat === null).length]; }, lots);
  check('2 000 cartes aux villes introuvables : moins de 3 s', t2[0] < 3000 && t2[1] === 2000 && t2[2] === 2000, JSON.stringify(t2));
  // pays
  r = await parse(card('N:Va;V\nADR:;;;Valencia;;;España') + card('N:Co;C\nADR:;;;Córdoba;;;España') + card('N:Mu;M\nADR:;;;München;;;Deutschland') + card('N:Us;U\nADR:;;;Boston;;;U.S.A.') + card('N:Ch;C\nADR:;;;Genève;;;Suisse'));
  const cc = Object.fromEntries(r.people.map((x) => [x.lastName, x.country]));
  check('Valencia, España → ES', cc.Va === 'ES' && Math.abs(r.people[0].lat - 39.47) < 0.05, JSON.stringify(r.people[0]));
  check('Córdoba, España → ES', cc.Co === 'ES' && Math.abs(r.people[1].lat - 37.89) < 0.05, JSON.stringify(r.people[1]));
  check('noms de pays dans leur langue et variantes (Deutschland, U.S.A., Suisse)', cc.Mu === 'DE' && cc.Us === 'US' && cc.Ch === 'CH', JSON.stringify(cc));
  r = await parse(card('N:Fr1;A\nADR:;;;Lyon;;;France') + card('N:Fr2;B\nADR:;;;Lille;;;France') + card('N:Vl;V\nADR:;;;Valence;;;') + card('N:Sd;S\nADR:;;;Saint-Denis;;;') + card('N:At;A\nADR:;;;Paris;;;Atlantide'));
  const by2 = (ln) => r.people.find((x) => x.lastName === ln);
  check('Valence sans pays, fichier de fiches françaises → FR (pas Valencia ES)', by2('Vl').country === 'FR' && Math.abs(by2('Vl').lat - 44.93) < 0.05, JSON.stringify(by2('Vl')));
  check('Saint-Denis sans pays, fichier de fiches françaises → FR', by2('Sd').country === 'FR' && Math.abs(by2('Sd').lat - 48.94) < 0.05, JSON.stringify(by2('Sd')));
  check('pays illisible (Atlantide) : ville gardée, ni pays ni point', by2('At').city === 'Paris' && by2('At').country === '' && by2('At').lat === null, JSON.stringify(by2('At')));
  r = await parse(card('N:Sd;S\nADR:;;;Saint-Denis;;;'));
  check('Saint-Denis sans pays ni autre fiche : le plus peuplé', r.people[0].country === 'RE', JSON.stringify(r.people[0]));
  r = await parse(card('N:Pr;P\nGEO:10.5;20.5\nADR:;;;Paris;;;Atlantide'));
  check('pays illisible mais GEO : le point de GEO', r.people[0].lat === 10.5 && r.people[0].country === '', JSON.stringify(r.people[0]));
  // texte quoted-printable qui ressemble à une propriété (« Tel: », « http: »)
  r = await parse('BEGIN:VCARD\r\nVERSION:2.1\r\nN:Qp;Q\r\nNOTE;ENCODING=QUOTED-PRINTABLE:Appeler=\r\nTel: 06 12=\r\nhttp://ex.org\r\nEND:VCARD\r\n');
  check('QP : « Tel: » et « http: » restent dans la note', r.people[0].phone === '' && r.people[0].notes === 'AppelerTel: 06 12http://ex.org', JSON.stringify(r.people[0]));
  // noms, virgules
  r = await parse(card('N:;Prince;;;') + card('N:;;;;\nORG:Studio Sud'));
  check('N avec un prénom seul, sans FN : le prénom devient le nom ; sinon ORG', r.people[0].lastName === 'Prince' && r.people[0].firstName === '' && r.people[1].lastName === 'Studio Sud', JSON.stringify(r.people));
  r = await parse(card('N:Vir;V\nORG:Studio, Paris\nADR:;;;Saint-Jean-de-Luz, Ciboure;;;France'));
  check('virgule non échappée dans la ville (3.0) : fait partie du texte', r.people[0].city === 'Saint-Jean-de-Luz, Ciboure' && /^Studio, Paris/.test(r.people[0].notes), JSON.stringify(r.people[0]));

  // plusieurs adresses : chacune devient un lieu, la préférée d'abord, puis l'ordre du fichier ; 5 au plus
  r = await parse(card('N:Multi;M\nADR;TYPE=HOME:;;;Tartu;;;Estonia\nADR;TYPE=WORK,PREF:;;;Tallinn;;;Eesti\nADR:;;;;;;Estonia'));
  check('vCard : 2 ADR → 2 lieux, la préférée en lieu principal', r.people[0].places.map((x) => x.city + ':' + x.country + ':' + (x.lat !== null)).join() === 'Tallinn:EE:true,Tartu:EE:true' && r.people[0].city === 'Tallinn', JSON.stringify(r.people[0].places));
  r = await parse(card('N:Six;S\n' + ['Lyon', 'Lille', 'Nice', 'Brest', 'Metz', 'Caen'].map((c) => `ADR:;;;${c};;;France`).join('\n') + '\nGEO:43.1;5.9'));
  check('vCard : 5 lieux au plus, GEO sur le lieu principal', r.people[0].places.length === 5 && r.people[0].places[0].city === 'Lyon' && r.people[0].places[0].lat === 43.1 && r.people[0].lat === 43.1, JSON.stringify(r.people[0].places));

  // --- N sans nom de famille : FN donne prénom et nom, sans doublon du prénom ---
  const fnOnly = await ev(() => contactsFromVcards([new TextEncoder().encode('BEGIN:VCARD\nVERSION:3.0\nN:;Kadri;;;\nFN:Kadri Tamm\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nN:;Solo;;;\nFN:Solo\nEND:VCARD\n')]).people.map((x) => [x.firstName, x.lastName]));
  check('N sans nom, FN complet : prénom et nom de FN', JSON.stringify(fnOnly) === JSON.stringify([['Kadri', 'Tamm'], ['', 'Solo']]), JSON.stringify(fnOnly));

  // --- anglais ---
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await unlockUi();
  check('EN : “Contacts (.vcf)…” in the settings panel, “Backup and sharing”', (await p.textContent('#vcardBtn')).trim() === 'Contacts (.vcf)…' && await p.evaluate(() => document.getElementById('vcardBtn').closest('.set-block').querySelector('h3').textContent === 'Backup and sharing'));
  const enFile = Buffer.from(card0('N:Neu;Ny\nADR:;;;Qzxville;;;France') + card0('N:Petit;Marc\nEMAIL:marc@ex.org') + card0('N:Rep;Ra') + card0('N:Rep;Ra') + card0('EMAIL:x@ex.org'));
  await p.setInputFiles('#vcardFile', [{ name: 'en.vcf', mimeType: 'text/vcard', buffer: enFile }]);
  await p.waitForSelector('#vcardDialog[open]', T);
  const en = await p.textContent('#vcSummary');
  check('EN : preview lines', /to add: 2/.test(en) && /already present: 2 \(Marc Petit, Ra Rep; 1 repeated in the files\)/.test(en) && /city not found: 1 \(Ny Neu\)/.test(en) && /skipped \(no name\): 1/.test(en), en);
  await p.click('#vcAdd');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  check('EN : “Import finished”', /Import finished: 2 entries added/.test(await p.textContent('#bookMsg')), await p.textContent('#bookMsg'));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close().catch(() => {});
  process.exit(failed ? 1 : 0);
})();
