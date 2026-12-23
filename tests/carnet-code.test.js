// Code à coller pour des fiches du carnet (comme le code de partage des agences) : en clair ou chiffré, créé depuis
// « Partager » (une fiche, ou « Sélectionner ») ; collé dans le champ de recherche d'un autre carnet → aperçu de l'import ;
// collé dans la recherche de la fenêtre → pas de recherche, renvoi au carnet ; code d'agences collé dans le carnet →
// où le coller ; code abîmé, trop de fiches : dit, jamais d'erreur.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase de test assez longue', CODEPASS = 'phrase du code partagé';
const T = { timeout: 15000 };
const SHOTS = process.env.CARNET_SHOTS;
const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'places', 'website', 'links', 'notes'];

async function profile() {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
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

  // Une fiche, code en clair, d'un clic (comme le partage d'une agence) ; presse-papiers relevé (rien n'est affiché).
  await a.evaluate(() => { navigator.clipboard.writeText = async (v) => { window.clip = v; }; });
  const oneClick = async (loc) => {
    await a.evaluate(() => { window.clip = ''; document.getElementById('bookMsg').textContent = ''; });
    await loc.click();
    await a.waitForFunction(() => document.getElementById('bookMsg').textContent.length > 0, null, T);
    return a.evaluate(() => ({ code: window.clip, msg: document.getElementById('bookMsg').textContent, ok: document.getElementById('bookMsg').classList.contains('ok'), dialog: [...document.querySelectorAll('dialog')].some((d) => d.open), shown: document.body.textContent.includes(window.clip) }));
  };
  const c1 = await oneClick(card('Zylberstein').locator('.share'));
  const plain = c1.code;
  check('un clic sur « Partager » : « TabulaPix-carnet:1: » dans le presse-papiers, aucune fenêtre, code jamais affiché', /^TabulaPix-carnet:1:[A-Za-z0-9_-]+$/.test(plain) && plain.length < 1200 && !c1.dialog && !c1.shown, plain.slice(0, 40));
  check('message (vert, sous la liste) : « Code copié (non chiffré) : Ana Zylberstein. »', c1.ok && c1.msg === 'Code copié (non chiffré) : Ana Zylberstein. Votre destinataire le colle dans le champ de recherche de son carnet.', c1.msg);
  check('infobulle de « Partager » : copie un code non chiffré', /non chiffré/.test(await card('Zylberstein').locator('.share').getAttribute('title')));
  // Presse-papiers refusé : dit, rien d'autre.
  await a.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('non'); }; });
  const cf = await oneClick(card('Zylberstein').locator('.share'));
  check('copie refusée : dit en rouge (« cliquez de nouveau sur « Partager » »)', !cf.ok && /Copie refusée par le navigateur : cliquez de nouveau sur « Partager »/.test(cf.msg) && !cf.dialog, cf.msg);
  // Presse-papiers qui ne répond jamais : au bout d'une seconde, comme un refus.
  await a.evaluate(() => { navigator.clipboard.writeText = () => new Promise(() => {}); });
  const t0 = Date.now(); const ch = await oneClick(card('Zylberstein').locator('.share'));
  check('presse-papiers muet : refus dit après environ 1 s', /Copie refusée/.test(ch.msg) && Date.now() - t0 < 4000, ch.msg);
  await a.evaluate(() => { navigator.clipboard.writeText = async (v) => { window.clip = v; }; });

  // Le chevron : menu « Code chiffré… », « Fichier chiffré… », « Fiche contact (.vcf)… » ; flèches, Échap.
  const more = card('Zylberstein').locator('.share-more');
  await more.click();
  const menu = await a.evaluate(() => { const m = document.getElementById('shareMenu'); return { shown: !m.hidden, items: [...m.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent).join('|'), focus: document.activeElement.id, exp: document.querySelector('#people .share-more[aria-expanded="true"]') !== null }; });
  check('chevron : menu de trois choix, focus sur le premier, aria-expanded', menu.shown && menu.items === 'Code chiffré…|Fichier chiffré…|Fiche contact (.vcf)…' && menu.focus === 'smCode' && menu.exp, JSON.stringify(menu));
  await a.keyboard.press('ArrowDown'); await a.keyboard.press('ArrowDown');
  check('flèche bas : choix suivant', await a.evaluate(() => document.activeElement.id === 'smVcf'));
  await a.keyboard.press('ArrowDown');
  check('flèche bas au bout : retour au premier', await a.evaluate(() => document.activeElement.id === 'smCode'));
  await a.keyboard.press('Escape');
  check('Échap : menu fermé, focus au chevron', await a.evaluate(() => document.getElementById('shareMenu').hidden && document.activeElement.classList.contains('share-more') && document.activeElement.getAttribute('aria-expanded') === 'false'));
  // « Code chiffré… » : phrase demandée, puis copié, fenêtre fermée.
  const copy = async () => {
    await a.evaluate(() => { window.clip = ''; });
    await a.click('#shCodeGo');
    await a.waitForFunction(() => !document.getElementById('shareDialog').open, null, T);
    return a.evaluate(() => ({ code: window.clip, msg: document.getElementById('bookMsg').textContent, shown: document.body.textContent.includes(window.clip), areas: document.querySelectorAll('#shareDialog textarea').length }));
  };
  await more.click(); await a.click('#smCode');
  const box = await a.evaluate(() => ({ title: document.getElementById('shTitle').textContent, who: document.getElementById('shWho').textContent, focus: document.activeElement.id, menu: document.getElementById('shareMenu').hidden }));
  check('« Code chiffré… » : fenêtre « Partager : code chiffré », la fiche, focus sur la phrase, menu fermé', box.title === 'Partager : code chiffré' && /Ana Zylberstein/.test(box.who) && box.focus === 'shCodePass' && box.menu, JSON.stringify(box));
  check('un seul bouton, « Copier le code », puis Annuler', (await a.textContent('#shCodeGo')) === 'Copier le code' && (await a.textContent('#shCodeCancel')) === 'Annuler' && !(await a.$('#shCodeSeal')));
  await a.keyboard.press('Escape');
  check('Échap : fenêtre fermée, focus au chevron', await a.evaluate(() => !document.getElementById('shareDialog').open && document.activeElement.classList.contains('share-more')));

  // Deux fiches (« Sélectionner ») : « Partager (2) » d'un clic, puis le chevron pour le code chiffré.
  await a.click('#selBtn');
  await a.check('#people input[aria-label="Sélectionner Ana Zylberstein"]');
  await a.check('#people input[aria-label="Sélectionner Keita"]');
  const c3 = await oneClick(a.locator('#selShare'));
  check('« Partager (2) » d’un clic : code en clair de deux fiches, « Code copié (non chiffré) : 2 fiches. »', /^TabulaPix-carnet:1:/.test(c3.code) && /^Code copié \(non chiffré\) : 2 fiches\./.test(c3.msg) && !c3.dialog, c3.msg);
  await a.click('#selShareMore'); await a.click('#smCode');
  await a.fill('#shCodePass', 'court'); await a.click('#shCodeGo');
  check('phrase trop courte : dit', /12/.test(await a.textContent('#shCodeMsg')), await a.textContent('#shCodeMsg'));
  await a.fill('#shCodePass', CODEPASS); await a.fill('#shCodePass2', CODEPASS + 'x'); await a.click('#shCodeGo');
  check('confirmation différente : dit, fenêtre ouverte', (await a.textContent('#shCodeMsg')).length > 0 && await a.evaluate(() => document.getElementById('shareDialog').open));
  await a.fill('#shCodePass2', CODEPASS);
  const c2 = await copy();
  const sealed = c2.code;
  check('code chiffré : « TabulaPix-carnet:2: » copié, sans aucun nom en clair, fenêtre fermée', /^TabulaPix-carnet:2:[A-Za-z0-9_-]+$/.test(sealed) && !/Zylberstein|Keita/.test(sealed) && !c2.shown, sealed.slice(0, 40));
  check('code chiffré : la phrase est à transmettre à part (dit)', c2.msg === 'Code chiffré copié : transmettez la phrase à part.', c2.msg);
  check('la phrase ne reste pas dans les champs', await a.inputValue('#shCodePass') === '' && await a.inputValue('#shCodePass2') === '');
  await a.click('#selBtn');

  // Profil B : celui qui reçoit.
  const B = await profile();
  const b = await openCarnet(B.ctx, B.id, errs, async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ lastName: 'Déjà-là' });
    people = Carnet.list(); openBook();
  });
  const names = () => b.evaluate(() => Carnet.list().map((x) => x.lastName).sort().join());
  // Code en clair collé dans le champ de recherche : aperçu (Ajouter), champ vidé, pas de filtre.
  await b.fill('#where', 'voici : ' + plain + ' (de Ana)');
  await b.waitForSelector('#importDialog[open] #imPreview:not([hidden])', T);
  const pv = await b.evaluate(() => ({ sum: document.getElementById('imSummary').textContent, where: document.getElementById('where').value, focus: document.activeElement.id }));
  check('code en clair collé : aperçu de l’import (Ajouter par défaut), champ vidé', /1 fiche ajoutée|Ana Zylberstein/.test(pv.sum) && pv.where === '' && pv.focus === 'imAdd', JSON.stringify(pv));
  check('import d’un code : « Ajouter » seulement, pas de « Remplacer »', await b.isHidden('#imReplace') && await b.isHidden('#imReplaceGo') && !/Remplacer/.test(await b.innerText('#imPreview')));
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
  check('code chiffré : pas de « Remplacer » non plus', await b.isHidden('#imReplace'));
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

  // Code d'agences collé dans le champ de recherche : où le coller, pas de recherche.
  await b.fill('#where', 'TabulaPix:1:H4sIAAAAAAAAA6tWSs7PS8lMz');
  await b.waitForTimeout(200);
  check('code d’agences collé dans le carnet : « collez-le dans la recherche de TabulaPix », champ vidé', /Ce code contient des agences : collez-le dans la recherche de TabulaPix \(icône de l'extension\)\./.test(await b.textContent('#bookMsg')) && await b.inputValue('#where') === '' && !(await b.evaluate(() => document.getElementById('importDialog').open)));

  // Trop de fiches pour un code : dit, avec le fichier en recours.
  await b.evaluate(async () => {
    const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
    for (let i = 0; i < 40; i++) await Carnet.save({ lastName: 'Gros' + i, notes: rnd(1500) });
    people = Carnet.list(); render();
    document.getElementById('bookMsg').textContent = '';
    shareNow(people.map((x) => x.id));
  });
  await b.waitForFunction(() => document.getElementById('bookMsg').textContent.length > 0, null, T);
  check('trop de fiches : « Trop de fiches pour un code : utilisez le fichier chiffré. »', /Trop de fiches pour un code : utilisez le fichier/.test(await b.textContent('#bookMsg')), await b.textContent('#bookMsg'));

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

  // Options : « Coller un code de partage » accepte un code de fiches.
  const o = await B.ctx.newPage(); o.on('pageerror', (e) => errs.push(e.message));
  await o.goto(`chrome-extension://${B.id}/popup.html`); await o.waitForSelector('#list li', T); await o.click('#settings'); await o.waitForTimeout(300);
  await o.fill('#shareCodeInput', plain);
  await o.waitForFunction(() => document.getElementById('backupMsg').textContent.length > 0, null, T);
  check('Options, carnet désactivé : « Activez d’abord le carnet de photographes. »', (await o.textContent('#backupMsg')) === "Activez d'abord le carnet de photographes." && !(await B.sw.evaluate(() => chrome.storage.session.get('carnetPendingCode'))).carnetPendingCode, await o.textContent('#backupMsg'));
  await B.sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: true }));
  for (const x of B.ctx.pages()) if (x.url().endsWith('/carnet.html')) await x.close();
  const [tab] = await Promise.all([B.ctx.waitForEvent('page'), o.fill('#shareCodeInput', sealed)]);
  tab.on('pageerror', (e) => errs.push(e.message));
  await tab.waitForLoadState();
  await tab.waitForSelector('body:not(.locked), #lockView:not([hidden])', T);
  if (await tab.isVisible('#lockView')) { await tab.fill('#pass1', PASS); await tab.click('#lockGo'); }
  await tab.waitForSelector('#importDialog[open] #imAsk:not([hidden])', T);
  check('Options : code chiffré → onglet du carnet, phrase du code demandée', (await tab.textContent('#imPassLabel')) === 'Phrase secrète du code');
  await tab.fill('#imPass', CODEPASS); await tab.click('#imGo'); await tab.waitForSelector('#imPreview:not([hidden])', T);
  check('Options : aperçu de l’import, sans « Remplacer »', await tab.isHidden('#imReplace') && await tab.isVisible('#imAdd'));
  check('code en attente retiré', !(await B.sw.evaluate(() => chrome.storage.session.get('carnetPendingCode'))).carnetPendingCode);
  await tab.click('#imCancel');
  // Carnet déjà ouvert : l'aperçu s'ouvre tout de suite.
  await o.fill('#shareCodeInput', plain);
  await tab.waitForSelector('#importDialog[open] #imPreview:not([hidden])', T);
  check('Options, carnet déjà ouvert : aperçu immédiat, clé retirée', await tab.isHidden('#imReplace') && !(await B.sw.evaluate(() => chrome.storage.session.get('carnetPendingCode'))).carnetPendingCode);

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await A.ctx.close(); await B.ctx.close();
})();
