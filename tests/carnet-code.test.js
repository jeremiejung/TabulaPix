// Code à coller pour des fiches du carnet (comme le code de partage des agences) : en clair ou chiffré, créé depuis
// « Partager » (une fiche, ou « Sélectionner ») ; collé dans « Lieu ou nom » d'un autre carnet → aperçu de l'import ;
// collé dans la recherche de la fenêtre → pas de recherche, renvoi au carnet ; code d'agences collé dans le carnet →
// où le coller ; code abîmé, trop de fiches : dit, jamais d'erreur.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue', CODEPASS = 'phrase du code partagé';
const T = { timeout: 15000 };
const SHOTS = process.env.CARNET_SHOTS;
const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'places', 'website', 'links', 'notes'];

async function profile() {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetUnit: 'km' })));
  return { ctx, sw, id };
}
async function openCarnet(ctx, id, errs, setup) {
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`); await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(setup, PASS);
  await p.waitForSelector('body:not(.locked)', T);
  return p;
}

(async () => {
  const errs = [];
  // Profil A : celui qui partage.
  const A = await profile();
  const a = await openCarnet(A.ctx, A.id, errs, async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Ana', lastName: 'Zylberstein', email: 'ana@example.org', phone: '+33 6 12 34 56 78', website: 'https://ana.example.org', links: ['https://www.instagram.com/ana'], notes: 'Portraits, nuit.', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] });
    await Carnet.save({ lastName: 'Keita', email: 'k@example.org', places: [{ city: 'Nantes', country: 'FR', lat: 47.22, lon: -1.55 }] });
    await Carnet.save({ lastName: 'Autre' });
    people = Carnet.list(); openBook();
  });
  const original = await a.evaluate(() => Carnet.list());
  const pick = (list, name) => JSON.stringify(FIELDS.map((k) => (list.find((x) => x.lastName === name) || {})[k]));
  const card = (name) => a.locator('#people li.card', { hasText: name });

  // Une fiche, code en clair.
  await card('Zylberstein').locator('.share').click();
  check('« Partager » : troisième choix « Code à coller »', (await a.textContent('#shCode')) === 'Code à coller' && await a.isVisible('#shCode'));
  await a.click('#shCode');
  const box = await a.evaluate(() => ({ seal: document.getElementById('shCodeSeal').checked, pass: !document.getElementById('shCodePassRow').hidden, warn: document.getElementById('shCodeWarn').hidden, focus: document.activeElement.id }));
  check('« Chiffrer avec une phrase » cochée d’office, phrase et confirmation, pas d’avertissement', box.seal && box.pass && box.warn && box.focus === 'shCodeSeal', JSON.stringify(box));
  await a.uncheck('#shCodeSeal');
  check('décochée : avertissement clair, plus de phrase', await a.isVisible('#shCodeWarn') && /Ce code n'est pas chiffré : toute personne qui le voit peut lire ces fiches\./.test(await a.textContent('#shCodeWarn')) && !(await a.isVisible('#shCodePass')));
  await a.click('#shCodeGo');
  await a.waitForSelector('#shCodeOut:not([hidden])', T);
  const plain = await a.inputValue('#shCodeText');
  check('code en clair : « TabulaPix-carnet:1: », compact, bouton « Copier »', /^TabulaPix-carnet:1:[A-Za-z0-9_-]+$/.test(plain) && plain.length < 1200 && await a.isVisible('#shCodeCopy'), plain.length + ' ' + plain.slice(0, 40));
  await a.click('#shCodeCopy');
  await a.waitForFunction(() => document.getElementById('shCodeDone').textContent.length > 0, null, T);
  check('« Copier » : dit', /Code copié|copiez-le au clavier/.test(await a.textContent('#shCodeDone')), await a.textContent('#shCodeDone'));
  await a.keyboard.press('Escape');
  await a.waitForTimeout(150);
  check('fenêtre fermée : le code ne reste pas dans la page', await a.inputValue('#shCodeText') === '', JSON.stringify(await a.evaluate(() => [document.getElementById('shareDialog').open, document.activeElement.id])));

  // Deux fiches (« Sélectionner »), code chiffré.
  await a.click('#selBtn');
  await a.check('#people input[aria-label="Sélectionner Ana Zylberstein"]');
  await a.check('#people input[aria-label="Sélectionner Keita"]');
  await a.click('#selShare'); await a.click('#shCode');
  await a.fill('#shCodePass', 'court'); await a.click('#shCodeGo');
  check('phrase trop courte : dit', /12/.test(await a.textContent('#shCodeMsg')), await a.textContent('#shCodeMsg'));
  await a.fill('#shCodePass', CODEPASS); await a.fill('#shCodePass2', CODEPASS + 'x'); await a.click('#shCodeGo');
  check('confirmation différente : dit', (await a.textContent('#shCodeMsg')).length > 0 && await a.inputValue('#shCodeText') === '');
  await a.fill('#shCodePass2', CODEPASS); await a.click('#shCodeGo');
  await a.waitForSelector('#shCodeOut:not([hidden])', T);
  const sealed = await a.inputValue('#shCodeText');
  check('code chiffré : « TabulaPix-carnet:2: », sans aucun nom en clair', /^TabulaPix-carnet:2:[A-Za-z0-9_-]+$/.test(sealed) && !/Zylberstein|Keita/.test(sealed), sealed.slice(0, 40));
  check('code créé : la phrase ne reste pas dans les champs', await a.inputValue('#shCodePass') === '' && await a.inputValue('#shCodePass2') === '');
  if (SHOTS) await a.screenshot({ path: SHOTS + '/v11-share-code.png' });
  await a.keyboard.press('Escape');
  await a.click('#selBtn');

  // Profil B : celui qui reçoit.
  const B = await profile();
  const b = await openCarnet(B.ctx, B.id, errs, async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ lastName: 'Déjà-là' });
    people = Carnet.list(); openBook();
  });
  const names = () => b.evaluate(() => Carnet.list().map((x) => x.lastName).sort().join());
  // Code en clair collé dans « Lieu ou nom » : aperçu (Ajouter), champ vidé, pas de filtre.
  await b.fill('#where', 'voici : ' + plain + ' (de Ana)');
  await b.waitForSelector('#importDialog[open] #imPreview:not([hidden])', T);
  const pv = await b.evaluate(() => ({ sum: document.getElementById('imSummary').textContent, where: document.getElementById('where').value, focus: document.activeElement.id }));
  check('code en clair collé : aperçu de l’import (Ajouter par défaut), champ vidé', /1 fiche ajoutée|Ana Zylberstein/.test(pv.sum) && pv.where === '' && pv.focus === 'imAdd', JSON.stringify(pv));
  await b.click('#imAdd'); await b.waitForTimeout(400);
  const afterPlain = await b.evaluate(() => Carnet.list());
  check('aller-retour en clair : la fiche arrive à l’identique', pick(afterPlain, 'Zylberstein') === pick(original, 'Zylberstein') && afterPlain.length === 2, pick(afterPlain, 'Zylberstein'));
  // Code chiffré : phrase demandée ; mauvaise phrase refusée ; bonne phrase → deux fiches (une déjà là : mise à jour ou identique).
  await b.fill('#where', sealed);
  await b.waitForSelector('#importDialog[open] #imAsk:not([hidden])', T);
  check('code chiffré collé : la phrase du code est demandée', (await b.textContent('#imPassLabel')) === 'Phrase secrète du code' && /chiffré/.test(await b.textContent('#imHelp')) && await b.inputValue('#where') === '');
  await b.fill('#imPass', 'mauvaise phrase du code'); await b.click('#imGo');
  await b.waitForFunction(() => document.getElementById('imMsg').textContent.length > 0, null, T);
  check('mauvaise phrase : refusée, rien d’écrit', !(await b.isVisible('#imPreview')) && (await names()) === 'Déjà-là,Zylberstein', await b.textContent('#imMsg'));
  await b.fill('#imPass', CODEPASS); await b.click('#imGo');
  await b.waitForSelector('#imPreview:not([hidden])', T);
  await b.click('#imAdd'); await b.waitForTimeout(400);
  check('aller-retour chiffré, plusieurs fiches : Keita ajoutée, Zylberstein pas en double', (await names()) === 'Déjà-là,Keita,Zylberstein', await names());

  // Codes abîmés ou piégés : un message clair, jamais d'erreur ni de fenêtre.
  for (const [nom, code] of [['tronqué', plain.slice(0, 40)], ['illisible', 'TabulaPix-carnet:1:AAAAAAAAAAAAAAAA'], ['enveloppe fausse', 'TabulaPix-carnet:2:' + plain.split(':')[2]], ['version inconnue', 'TabulaPix-carnet:9:AAAAAAAAAAAA']]) {
    await b.fill('#where', code); await b.waitForTimeout(300);
    const r = await b.evaluate(() => ({ msg: document.getElementById('bookMsg').textContent, open: document.getElementById('importDialog').open, where: document.getElementById('where').value }));
    check(`code ${nom} : dit, sans fenêtre, champ vidé`, /abîmé|plus récente/.test(r.msg) && !r.open && r.where === '', JSON.stringify(r));
  }
  const trap = await b.evaluate(async () => {
    const enc = async (o) => 'TabulaPix-carnet:1:' + toB64url(await gzipBytes(new TextEncoder().encode(JSON.stringify(o))));
    return { bad: await enc({ people: [{ lastName: 'Piège', website: 'javascript:alert(1)', places: [{ city: 'X', country: 'FR', lat: 999, lon: 0 }] }] }), notList: await enc({ people: 'x' }) };
  });
  await b.fill('#where', trap.notList); await b.waitForTimeout(300);
  check('code piégé (pas une liste) : abîmé', /abîmé/.test(await b.textContent('#bookMsg')) && !(await b.evaluate(() => document.getElementById('importDialog').open)));
  await b.fill('#where', trap.bad); await b.waitForTimeout(400);
  const trapped = await b.evaluate(() => ({ open: document.getElementById('importDialog').open, msg: document.getElementById('bookMsg').textContent }));
  if (trapped.open) { await b.click('#imAdd'); await b.waitForTimeout(400); }
  const stored = await b.evaluate(() => JSON.stringify(Carnet.list()));
  check('fiche piégée : passée par Carnet.normalize (ni adresse javascript:, ni point hors bornes)', !/javascript:/.test(stored) && !/999/.test(stored), JSON.stringify(trapped));

  // Code d'agences collé dans « Lieu ou nom » : où le coller, pas de recherche.
  await b.fill('#where', 'TabulaPix:1:H4sIAAAAAAAAA6tWSs7PS8lMz');
  await b.waitForTimeout(200);
  check('code d’agences collé dans le carnet : « collez-le dans la recherche de TabulaPix », champ vidé', /Ce code contient des agences : collez-le dans la recherche de TabulaPix \(icône de l'extension\)\./.test(await b.textContent('#bookMsg')) && await b.inputValue('#where') === '' && !(await b.evaluate(() => document.getElementById('importDialog').open)));

  // Trop de fiches pour un code : dit, avec le fichier en recours.
  await b.evaluate(async () => {
    const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
    for (let i = 0; i < 40; i++) await Carnet.save({ lastName: 'Gros' + i, notes: rnd(1500) });
    people = Carnet.list(); render();
    openShare(people.map((x) => x.id), document.getElementById('selBtn'));
  });
  await b.click('#shCode'); await b.uncheck('#shCodeSeal'); await b.click('#shCodeGo');
  await b.waitForFunction(() => document.getElementById('shCodeMsg').textContent.length > 0, null, T);
  check('trop de fiches : « Trop de fiches pour un code : utilisez le fichier chiffré. », pas de code', /Trop de fiches pour un code : utilisez le fichier/.test(await b.textContent('#shCodeMsg')) && await b.inputValue('#shCodeText') === '', await b.textContent('#shCodeMsg'));
  await b.keyboard.press('Escape');

  // Recherche de la fenêtre (profil B) : code de fiches reconnu, pas de recherche, renvoi au carnet.
  const w = await B.ctx.newPage(); w.on('pageerror', (e) => errs.push(e.message));
  await w.setViewportSize({ width: 400, height: 640 });
  await w.goto(`chrome-extension://${B.id}/popup.html`); await w.waitForSelector('#list li', T);
  const tabsBefore = (await B.ctx.pages()).length;
  await w.fill('#q', plain);
  await w.waitForSelector('#carnetCodeNote:not([hidden])', T);
  const note = await w.evaluate(() => ({ text: document.getElementById('carnetCodeText').textContent, btn: !document.getElementById('carnetCodeOpen').hidden && document.getElementById('carnetCodeOpen').textContent, q: document.getElementById('q').value, editor: !document.getElementById('editorView').hidden }));
  check('fenêtre : code de fiches collé → avis et « Ouvrir le carnet », champ vidé, pas l’écran d’ajout d’agence', note.text === 'Ce code contient des fiches de photographes : ouvrez le carnet pour les importer.' && note.btn === 'Ouvrir le carnet' && note.q === '' && !note.editor, JSON.stringify(note));
  if (SHOTS) await w.screenshot({ path: SHOTS + '/v11-popup-code.png' });
  await w.fill('#q', plain); await w.press('#q', 'Enter'); await w.waitForTimeout(800);
  const st = await B.sw.evaluate(() => chrome.storage.local.get('lastQuery'));
  check('Entrée avec le code : aucune recherche lancée (aucun onglet, rien retenu)', (await B.ctx.pages()).length === tabsBefore && !st.lastQuery, JSON.stringify(st));
  await w.click('#carnetCodeOpen'); await w.waitForTimeout(600);
  check('« Ouvrir le carnet » : l’onglet du carnet déjà ouvert est repris (pas de second onglet)', (await B.ctx.pages()).filter((x) => x.url().endsWith('/carnet.html')).length === 1 && (await B.ctx.pages()).length === tabsBefore);
  await w.fill('#q', 'Lyon');
  check('saisie suivante : l’avis s’en va', await w.isHidden('#carnetCodeNote'));
  await B.sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: false }));
  await w.fill('#q', sealed); await w.waitForSelector('#carnetCodeNote:not([hidden])', T);
  check('carnet désactivé : dire de l’activer dans les Options, sans bouton', /activez le carnet de photographes dans les Options/.test(await w.textContent('#carnetCodeText')) && await w.isHidden('#carnetCodeOpen'));

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await A.ctx.close(); await B.ctx.close();
})();
