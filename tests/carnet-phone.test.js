// Téléphones au format international (libphonenumber-js, copié dans extension/vendor/libphonenumber/) :
// pays par défaut (lieu principal, sinon la langue de l'interface), numéro valable mis en forme, numéro douteux
// gardé tel quel et signalé, tel: en E.164, copie du numéro mis en forme, doublons vCard, imports.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const FP = 'phrase du fichier longue';
const T = { timeout: 15000 };

(async () => {
  // fichier copié : celui épinglé dans tools/phone
  const VEN = path.join(EXT, 'vendor', 'libphonenumber');
  const lib = fs.readFileSync(path.join(VEN, 'libphonenumber-min.js'));
  const pinned = fs.readFileSync(path.join(__dirname, '..', 'tools', 'phone', 'libphonenumber-min.sha256'), 'utf8').split(/\s+/)[0];
  check('bibliothèque : SHA-256 épinglé dans tools/phone', crypto.createHash('sha256').update(lib).digest('hex') === pinned);
  const ver = require(path.join(__dirname, '..', 'tools', 'phone', 'package.json')).devDependencies['libphonenumber-js'];
  check('bibliothèque : version exacte, licence et version copiées', /^\d+\.\d+\.\d+$/.test(ver) && fs.readFileSync(path.join(VEN, 'VERSION'), 'utf8').includes(ver) && /MIT License/.test(fs.readFileSync(path.join(VEN, 'LICENSE'), 'utf8')));
  console.log('libphonenumber-js', ver, lib.length, 'octets');
  check('bibliothèque : moins de 200 Ko', lib.length < 200000, lib.length);

  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  const ev = (fn, arg) => p.evaluate(fn, arg);

  check('global libphonenumber chargé', await ev(() => typeof libphonenumber === 'object' && typeof libphonenumber.parsePhoneNumberFromString === 'function'));
  const info = await ev(() => [
    phoneInfo('06 12 34 56 78', 'FR'), phoneInfo('5123 4567', 'EE'), phoneInfo('+1 212 555 0123', ''), phoneInfo('00 44 20 7946 0958', 'FR'),
    phoneInfo('12 34', 'FR'), phoneInfo('appeler le standard', 'FR'), phoneInfo('', 'FR'),
  ]);
  check('FR : « 06 12 34 56 78 » → « +33 6 12 34 56 78 », E.164', info[0].text === '+33 6 12 34 56 78' && info[0].valid && info[0].e164 === '+33612345678', JSON.stringify(info[0]));
  check('EE : « 5123 4567 » → « +372 5123 4567 »', info[1].text === '+372 5123 4567' && info[1].e164 === '+37251234567', JSON.stringify(info[1]));
  check('international sans pays : « +1 212 555 0123 »', info[2].text === '+1 212 555 0123' && info[2].valid, JSON.stringify(info[2]));
  check('préfixe 00 : « +44 20 7946 0958 »', info[3].text === '+44 20 7946 0958', JSON.stringify(info[3]));
  check('numéro douteux : gardé tel quel, signalé', info[4].text === '12 34' && info[4].valid === false && info[4].e164 === '' && info[5].text === 'appeler le standard' && !info[5].valid, JSON.stringify([info[4], info[5]]));
  check('vide : rien à signaler', info[6].text === '' && info[6].valid === true, JSON.stringify(info[6]));

  // pays par défaut : lieu principal, sinon la langue (fr → FR, en → aucun)
  const def = await ev(() => {
    const n = (o) => Carnet.normalize({ lastName: 'X', ...o }).phone;
    const r = [n({ phone: '06 12 34 56 78' }), n({ phone: '5123 4567', places: [{ city: 'Tartu', country: 'EE', lat: 58.38, lon: 26.72 }, { city: 'Paris', country: 'FR' }] }), n({ phone: '5123 4567' })];
    const was = LANG; LANG = 'en';
    r.push(n({ phone: '06 12 34 56 78' }), n({ phone: '+33 6 12 34 56 78' }));
    LANG = was;
    return r;
  });
  check('défaut : langue fr → FR', def[0] === '+33 6 12 34 56 78', def[0]);
  check('défaut : pays du lieu principal (EE) avant la langue', def[1] === '+372 5123 4567', def[1]);
  check('défaut FR, numéro estonien national : gardé tel quel', def[2] === '5123 4567', def[2]);
  check('langue en, sans pays : numéro national gardé ; international mis en forme', def[3] === '06 12 34 56 78' && def[4] === '+33 6 12 34 56 78', JSON.stringify(def));

  // enregistrement : jamais refusé
  await ev((pass) => Carnet.create(pass), PASS);
  const s1 = await ev(() => Carnet.save({ lastName: 'Douteux', phone: ' 12 34 ' }));
  check('enregistrement d’un numéro douteux : accepté, gardé', s1.phone === '12 34', s1.phone);

  // doublons vCard : la clé des 9 derniers chiffres marche encore
  await ev(() => Carnet.save({ lastName: 'Roux', phone: '+33612345678' }));
  const roux = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Roux');
  check('« +33612345678 » enregistré « +33 6 12 34 56 78 »', roux.phone === '+33 6 12 34 56 78', roux.phone);
  const dup = await ev(() => Carnet.previewContacts([{ lastName: 'Roux', phone: '06 12 34 56 78' }]));
  check('« 06 12 34 56 78 » (FR) : « +33 6 12 34 56 78 », doublon de « +33612345678 »', dup.duplicates.length === 1 && dup.duplicates[0].phone === '+33 6 12 34 56 78' && dup.added.length === 0, JSON.stringify(dup));

  // vCard : pays du premier lieu trouvé
  const vc = await ev(() => contactsFromVcards([new TextEncoder().encode([
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Tamm;K', 'TEL;TYPE=CELL:5123 4567', 'ADR:;;;Tallinn;;;Estonia', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Loin;L', 'TEL:5123 4567', 'ADR;TYPE=PREF:;;;Paris;;;Atlantide', 'ADR:;;;Tartu;;;Eesti', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Faux;F', 'TEL:00 00', 'END:VCARD', '',
  ].join('\r\n'))]).people);
  const vn = await ev((list) => list.map((x) => Carnet.normalize(x).phone), vc);
  check('vCard : numéro national avec le pays de la carte (EE)', vn[0] === '+372 5123 4567', vn[0]);
  check('vCard : premier pays trouvé, même si le lieu principal n’en a pas', vn[1] === '+372 5123 4567', vn[1]);
  check('vCard : numéro douteux gardé', vn[2] === '00 00', vn[2]);

  // import d'un fichier : normalize met en forme
  const old = await ev(async (fp) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: [{ id: 'o1', lastName: 'Ancien', phone: '06 99 88 77 66', city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83, created: 1, modified: 1 }] }, fp, 1000)) }), FP);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'add'), [old, FP]);
  check('import d’un ancien fichier : téléphone mis en forme', (await ev(() => Carnet.list())).find((x) => x.lastName === 'Ancien').phone === '+33 6 99 88 77 66');

  // --- interface ---
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await ev(() => { window.__copied = []; navigator.clipboard.writeText = (s) => { window.__copied.push(s); return Promise.resolve(); }; });
  const anc = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Ancien');
  const telA = await p.$eval(`#people li[data-id="${anc.id}"] a[href^="tel:"]`, (a) => a.getAttribute('href'));
  check('tel: en E.164', telA === 'tel:+33699887766', telA);
  await p.click(`#people li[data-id="${anc.id}"] [role="tab"][id$="-t-contacts"]`);
  await p.click(`#people li[data-id="${anc.id}"] .copy-phone`);
  await p.waitForFunction(() => window.__copied.length === 1, null, T);
  check('« Copier le téléphone » : le numéro mis en forme', (await ev(() => window.__copied[0])) === '+33 6 99 88 77 66');
  check('numéro valable : aucune marque', !(await p.$(`#people li[data-id="${anc.id}"] .doubt`)));
  const dId = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Douteux').id;
  const mark = await p.$eval(`#people li[data-id="${dId}"] .doubt`, (e) => e.textContent).catch(() => '');
  check('numéro douteux : marque discrète sur la ligne', mark === 'numéro à vérifier', mark);
  const telD = await p.$eval(`#people li[data-id="${dId}"] a[href^="tel:"]`, (a) => a.getAttribute('href'));
  check('numéro douteux : tel: avec les chiffres tapés', telD === 'tel:1234', telD);

  // formulaire : indication, jamais de refus
  await p.click('#addBtn');
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfLast', 'Saisie');
  await p.fill('#pfPhone', '06 12');
  await p.locator('#pfPhone').blur();
  check('formulaire : « numéro à vérifier » près du champ', (await p.textContent('#pfPhoneHint')) === 'numéro à vérifier' && await p.isVisible('#pfPhoneHint'), await p.textContent('#pfPhoneHint'));
  await p.fill('#pfPhone', '06 12 34 56 79');
  await p.locator('#pfPhone').blur();
  check('formulaire : numéro valable, plus d’indication', (await p.textContent('#pfPhoneHint')) === '', await p.textContent('#pfPhoneHint'));
  await p.fill('#pfPhone', '06 12');
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  check('formulaire : numéro douteux enregistré tel quel', (await ev(() => Carnet.list())).find((x) => x.lastName === 'Saisie').phone === '06 12');
  await p.click('#addBtn');
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfLast', 'Valable');
  await p.fill('#pfPhone', '0612345679');
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  check('formulaire : numéro valable enregistré au format international', (await ev(() => Carnet.list())).find((x) => x.lastName === 'Valable').phone === '+33 6 12 34 56 79');

  // anglais
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  const markEn = await p.$eval(`#people li[data-id="${dId}"] .doubt`, (e) => e.textContent).catch(() => '');
  check('EN : “check this number”', markEn === 'check this number', markEn);

  // --- carnet non migré : les numéros nationaux ne sont relus qu'à leur entrée, quelle que soit la langue ---
  const OLD = [
    { id: 'de', lastName: 'Dex', phone: '06 12 34 56 78', city: 'Berlin', country: 'DE', lat: 52.52, lon: 13.405, created: 1, modified: 1 },
    { id: 'be', lastName: 'Bel', phone: '0470 12 34 56', created: 1, modified: 1 },
    { id: 'zz', lastName: 'Zero', phone: '0033 6 12 34 56 78', created: 1, modified: 1 },
    { id: 'pl', lastName: 'Plus', phone: '+33612345678', created: 1, modified: 1 },
    { id: 'x', lastName: 'Autre', phone: '', created: 1, modified: 1 },
  ];
  const readAs = (lang) => ev(async ([lang, pass, old]) => {
    Carnet.lock(); LANG = lang;
    if (old) await chrome.storage.local.set({ carnet: await sealCarnet({ people: old }, pass, 1000) });
    await Carnet.unlock(pass);
    return Carnet.list();
  }, [lang, PASS, null]);
  await ev(async ([pass, old]) => { Carnet.lock(); await chrome.storage.local.set({ carnet: await sealCarnet({ people: old }, pass, 1000) }); }, [PASS, OLD]);
  const fr = await readAs('fr'), en = await readAs('en');
  const ph = Object.fromEntries(fr.map((x) => [x.id, x.phone]));
  check('lecture : « 06 12 34 56 78 » (lieu en Allemagne) gardé tel quel, pas +49', ph.de === '06 12 34 56 78', ph.de);
  check('lecture : « 0470 12 34 56 » (langue fr) gardé tel quel, pas +33', ph.be === '0470 12 34 56', ph.be);
  check('lecture : numéros déjà internationaux mis en forme (00 et +)', ph.zz === '+33 6 12 34 56 78' && ph.pl === '+33 6 12 34 56 78', JSON.stringify(ph));
  check('lecture : même résultat en français et en anglais', JSON.stringify(fr) === JSON.stringify(en), JSON.stringify(en.map((x) => x.phone)));
  await ev(() => Carnet.remove('x'));
  const raw = await ev(async (pass) => (await openCarnet((await chrome.storage.local.get('carnet')).carnet, pass)).people, PASS);
  const rph = Object.fromEntries(raw.map((x) => [x.id, x.phone]));
  check('suppression d’une autre fiche : numéros nationaux intacts dans le carnet enregistré', rph.de === '06 12 34 56 78' && rph.be === '0470 12 34 56', JSON.stringify(rph));
  const gone = await ev(() => Carnet.remove('de'));
  await ev((g) => Carnet.restore(g), gone);
  check('annulation d’une suppression : numéro national gardé', (await ev(() => Carnet.list())).find((x) => x.id === 'de').phone === '06 12 34 56 78');
  await ev(() => { LANG = 'fr'; });
  const saved = await ev(() => Carnet.save({ ...Carnet.list().find((x) => x.id === 'de') }));
  check('enregistrement de CETTE fiche : lu avec le pays de son lieu (DE)', saved.phone === '+49 6123 45678', saved.phone);

  console.log('erreurs', JSON.stringify(errs));
  check('aucune erreur de page', errs.length === 0);
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
