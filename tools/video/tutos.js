// Tutoriels en sections, dans un faux navigateur : node tools/video/tutos.js setup|organize|daily|promo fr|en sortie.mp4
const st = require('./stage.js');
const fs = require('fs'), path = require('path');
const [video, lang, outFile] = process.argv.slice(2);
const T = {
  fr: { sim: 'Site simulé', results: '48 photos pour', home: 'Nouvel onglet', newTab: 'Nouvel onglet', permTitle: 'TabulaPix demande des autorisations', permSites: 'Lire et modifier vos données sur : {sites}', permGroups: 'Gérer vos groupes d’onglets', allow: 'Autoriser', deny: 'Refuser', user: 'Identifiant', pass: 'Mot de passe', signin: 'Se connecter', searchBtn: 'Rechercher', pick1: 'Cliquez sur le champ de recherche du site.', pick2: 'Cliquez maintenant sur le bouton de recherche.' },
  en: { sim: 'Simulated site', results: '48 photos for', home: 'New tab', newTab: 'New tab', permTitle: 'TabulaPix is asking for permissions', permSites: 'Read and change your data on: {sites}', permGroups: 'Manage your tab groups', allow: 'Allow', deny: 'Deny', user: 'Username', pass: 'Password', signin: 'Sign in', searchBtn: 'Search', pick1: 'Click the site’s search field.', pick2: 'Now click the search button.' },
}[lang];
const L = (o) => o[lang];
const KW = L({ fr: 'Estonie frontière', en: 'Estonia border' });
const sleep = st.sleep;
const chapter = async (S, n, h) => { await st.untip(S); st.section(S, h); }; // étape : nom dans la barre de progression du montage
const say = (fr, en) => { const c = L({ fr, en }); return { k: '', h: c[0], t: c[1] }; }; // bulles sans intitulé
const tipWait = async (S, sel, c, o) => { await st.tip(S, sel, c, o); await sleep(st.read(c)); };
const boxOf = (pred) => `() => { const ids = new Set(ALL.filter(${pred}).map((a) => a.id)); return [...document.querySelectorAll('li.agency input.agency-box:not(:disabled)')].find((b) => ids.has(b.value) && b.getClientRects().length); }`;
const rowNamed = (S, tag, name) => st.mark(S, tag, eval(`() => [...document.querySelectorAll('li.agency')].find((li) => li.textContent.includes(${JSON.stringify(name)}) || (li.querySelector('input.aname-input') || {}).value === ${JSON.stringify(name)})`));
const openAdd = async (S) => { await st.click(S, '.add-btn'); await sleep(700); await S.p.evaluate(() => { resetEditor(); ed.detUrl.value = ''; ed.detQ.value = ''; }); await sleep(300); };
const copyUrl = async (S, c) => { await st.tip(S, '#fb-url', c, { place: 'below' }); await st.click(S, '#fb-url'); await S.p.evaluate(() => window.__fb.selUrl(true)); await sleep(st.read(c) - 1200); await S.p.evaluate(() => window.__fb.selUrl(false)); };

const SETUP = async (S) => {
  // 1. Ouvrir et autoriser
  await chapter(S, 1, L({ fr: 'Ouvrir et autoriser', en: 'Open and allow' }), L({ fr: 'La petite fenêtre, la colonne latérale, puis les sites qui demandent votre accord.', en: 'The small window, the side panel, then the sites that need your OK.' }));
  let c = say(['Cliquez sur l’icône TabulaPix', 'Il s’ouvre d’abord dans une petite fenêtre, sous l’icône.'], ['Click the TabulaPix icon', 'It first opens in a small window, under the icon.']);
  await st.tip(S, '#fb-ext', c, { place: 'left' }); await st.click(S, '#fb-ext'); await sleep(1500); // la petite fenêtre s'ouvre : on enchaîne
  c = say(['Gardez-le dans une colonne', 'Le bouton colonne le garde ouvert à côté de vos onglets. TabulaPix s’en souvient : l’icône rouvrira la colonne.'], ['Keep it in a column', 'The column button keeps it open next to your tabs. TabulaPix remembers: the icon will reopen the column.']);
  await tipWait(S, '#pin', c, { place: 'left' }); await st.click(S, '#pin'); await st.untip(S); await sleep(1200);
  const fill = await st.mark(S, 'fill', eval(boxOf('(a) => needsSiteAccess(a)')));
  c = say(['Certaines agences demandent votre accord', 'Pour elles, TabulaPix tape vos mots-clés dans le champ de leur site. Cochez-en une…'], ['Some agencies need your OK', 'For these, TabulaPix types your keywords into their site’s field. Tick one…']);
  await tipWait(S, fill, c); await st.click(S, fill); await st.untip(S); await sleep(400);
  c = say(['… puis « Autoriser »', 'Chrome demande votre accord, une fois par site.'], ['… then “Allow”', 'Chrome asks for your OK, once per site.']);
  await tipWait(S, '#permBanner', c); await st.click(S, '#permBtn'); await sleep(400);
  c = say(['Acceptez', 'TabulaPix ne touche qu’aux sites autorisés, et seulement pour y chercher.'], ['Accept', 'TabulaPix only touches the sites you allow, and only to search there.']);
  await tipWait(S, '#fb-perm', c, { place: 'left' }); await st.click(S, '#fb-perm .ok'); await st.untip(S); await sleep(500);
  await st.click(S, '#settings'); await sleep(500);
  c = say(['Des onglets rangés en groupes', 'Facultatif : un groupe par dossier. Chrome demande son accord la première fois.'], ['Tabs sorted into groups', 'Optional: one group per folder. Chrome asks for its OK the first time.']);
  await tipWait(S, '#tabGroupsOn', c); await st.click(S, '#tabGroupsOn'); await sleep(700); await st.click(S, '#fb-perm .ok'); await sleep(500);
  await st.untip(S); await st.click(S, '#back'); await sleep(400);

  // 2. Pixpalace et Sirius
  await chapter(S, 2, L({ fr: 'Régler Pixpalace et Sirius', en: 'Set up Pixpalace and Sirius' }), L({ fr: 'Leur adresse dépend de votre rédaction : à régler une fois.', en: 'Their address depends on your newsroom: set it once.' }));
  const px = 'li.agency[data-id="pixpalace"]', sr = 'li.agency[data-id="sirius"]';
  c = say(['Pixpalace : l’espace de votre rédaction', 'Son adresse vous est propre, par exemple exemple.pixpalace.com.'], ['Pixpalace: your newsroom’s space', 'Its address is your own, for example exemple.pixpalace.com.']);
  await tipWait(S, px, c);
  await st.untip(S); await st.click(S, '#settings'); await sleep(600);
  await st.zoom(S, true);
  c = say(['Options › Sous-domaine Pixpalace', 'Tapez la partie avant « .pixpalace.com », puis Entrée.'], ['Settings › Pixpalace subdomain', 'Type the part before “.pixpalace.com”, then Enter.']);
  await st.tip(S, '#opt-pixpalaceSubdomain', c); await st.click(S, '#opt-pixpalaceSubdomain'); await S.p.keyboard.press('Control+A'); await S.p.keyboard.type('exemple', { delay: 90 }); await S.p.keyboard.press('Enter'); await sleep(Math.max(1200, st.read(c) - 2300));
  c = say(['Sirius, si votre rédaction l’utilise', 'Même principe, avec la partie avant « .sirius.press ».'], ['Sirius, if your newsroom uses it', 'Same idea, with the part before “.sirius.press”.']);
  await st.tip(S, '#opt-siriusSubdomain', c); await st.click(S, '#opt-siriusSubdomain'); await S.p.keyboard.press('Control+A'); await S.p.keyboard.type('exemple', { delay: 90 }); await S.p.keyboard.press('Enter'); await sleep(Math.max(1200, st.read(c) - 2300));
  await st.untip(S); await st.zoom(S, false); await st.click(S, '#back'); await sleep(500);
  c = say(['Sirius est masqué au départ', 'En mode « Modifier », l’œil le fait apparaître dans la liste.'], ['Sirius is hidden at first', 'In “Edit” mode, the eye shows it in the list.']);
  await st.click(S, '#organize'); await sleep(600);
  await st.point(S, sr); await st.tip(S, `${sr} .eye-toggle`, c); await sleep(st.read(c) - 1200); await st.click(S, `${sr} .eye-toggle`); await sleep(700);
  await st.untip(S); await st.click(S, '#organize'); await sleep(700);
  c = say(['Le voilà dans la liste', 'Cochez-le quand vous voulez y chercher.'], ['There it is in the list', 'Tick it when you want to search there.']);
  await tipWait(S, sr, c); await st.untip(S);

  // 3. Ajouter une agence
  await chapter(S, 3, L({ fr: 'Ajouter une agence', en: 'Add an agency' }), L({ fr: 'Avec l’adresse d’une recherche faite sur son site.', en: 'With the address of a search made on its site.' }));
  const URL1 = 'https://photos.exemple.fr/recherche?q=estonie';
  await S.p.evaluate(([t, u, q]) => window.__fb.openFake({ title: t, url: u, q }), [N1, URL1, 'estonie']); await sleep(600);
  c = say(['Cherchez sur son site', 'Faites une recherche normale sur le site de l’agence.'], ['Search on its site', 'Run an ordinary search on the agency’s website.']);
  await tipWait(S, '.fb-site .fb-sbox', c, { place: 'below' });
  c = say(['Copiez l’adresse des résultats', 'Ici, vos mots-clés se lisent dans l’adresse.'], ['Copy the results address', 'Here, your keywords show in the address.']);
  await copyUrl(S, c);
  c = say(['« Ajouter une agence »', 'Le bouton est toujours en bas de la liste.'], ['“Add an agency”', 'The button is always at the bottom of the list.']);
  await st.tip(S, '.add-btn', c); await sleep(st.read(c) - 1600); await openAdd(S);
  await st.zoom(S, true);
  c = say(['Collez l’adresse et vos mots-clés', 'Puis « Détecter ».'], ['Paste the address and your keywords', 'Then “Detect”.']);
  await st.tip(S, '#detUrl', c); await st.click(S, '#detUrl'); await S.p.keyboard.insertText(URL1); await sleep(400);
  await st.type(S, '#detQ', 'estonie'); await st.click(S, '#detectBtn'); await sleep(700);
  c = say(['Détectée !', 'Les mots-clés sont trouvés dans l’adresse : l’agence est prête.'], ['Detected!', 'The keywords were found in the address: the agency is ready.']);
  await tipWait(S, '#step2Msg', c);
  await st.click(S, '#newName'); await S.p.keyboard.press('Control+A'); await S.p.keyboard.type(N1, { delay: 60 }); await sleep(300);
  c = say(['Rangez-la dans un dossier', 'Ou laissez « Aucun » : vous pourrez la déplacer plus tard.'], ['Put it in a folder', 'Or leave “None”: you can move it later.']);
  await st.tip(S, '#newFolder', c); await sleep(900); await st.choose(S, '#newFolder', 'tp-archives'); await sleep(st.read(c) - 2600);
  await st.click(S, '#agencySubmit'); await st.untip(S); await sleep(800); await st.zoom(S, false);
  // sans mots-clés dans l'adresse
  const URL2 = 'https://archives.exemple.org/catalogue';
  await S.p.evaluate(([t, u, q]) => window.__fb.openFake({ title: t, url: u, q }), [N2, URL2, KW.toLowerCase()]); await sleep(600);
  c = say(['Et si l’adresse ne contient pas les mots-clés ?', 'Certains sites cachent la recherche : l’adresse ne change pas.'], ['What if the address has no keywords?', 'Some sites hide the search: the address does not change.']);
  await tipWait(S, '#fb-url', c, { place: 'below' });
  await st.untip(S); await openAdd(S); await st.click(S, '#detUrl'); await S.p.keyboard.insertText(URL2); await sleep(300); await st.type(S, '#detQ', KW.toLowerCase()); await st.click(S, '#detectBtn'); await sleep(700);
  c = say(['TabulaPix tapera dans le champ du site', 'Montrez-lui ce champ une fois : « Repérer le champ sur le site ».'], ['TabulaPix will type into the site’s field', 'Show it that field once: “Locate the field on the site”.']);
  await st.click(S, '#newName'); await S.p.keyboard.press('Control+A'); await S.p.keyboard.type(N2, { delay: 60 }); await sleep(300);
  await tipWait(S, '#pickBtn', c); await st.click(S, '#pickBtn'); await sleep(600); await st.click(S, '#fb-perm .ok'); await st.untip(S); await sleep(700);
  await S.p.evaluate(([t, m]) => window.__fb.pickShow(t, m), [`TabulaPix — ${N2}`, T.pick1]); await sleep(900);
  c = say(['Le bandeau cache le champ ?', 'Faites-le glisser plus bas : il se déplace.'], ['The banner hides the field?', 'Drag it lower: it moves.']);
  await st.tip(S, '.fb-pick', c, { place: 'below', hl: false }); await sleep(st.read(c) - 1800);
  await st.point(S, '.fb-pick'); await st.untip(S);
  await S.p.evaluate(() => { window.__fb.pickMove(470); const c = document.getElementById('fb-cur'); c.style.top = (parseFloat(c.style.top) + 458) + 'px'; }); await sleep(1100);
  c = say(['Cliquez sur le champ, puis sur le bouton', 'Le bandeau vous guide, sur le site de l’agence.'], ['Click the field, then the button', 'The banner guides you, on the agency’s site.']);
  await st.tip(S, '.fb-site .fb-sbox', c, { place: 'below', hl: false });
  await st.point(S, '.fb-site .fb-sbox'); await S.p.evaluate(() => window.__fb.pickBox('.fb-site .fb-sbox')); await sleep(500); await st.click(S, '.fb-site .fb-sbox');
  await S.p.evaluate((m) => window.__fb.pickMsg(m), T.pick2);
  await st.point(S, '.fb-site .fb-sbtn'); await S.p.evaluate(() => window.__fb.pickBox('.fb-site .fb-sbtn')); await sleep(500); await st.click(S, '.fb-site .fb-sbtn');
  await S.p.evaluate(() => window.__fb.pickHide());
  await S.p.evaluate(() => chrome.storage.session.set({ pickResult: { draftId: draft.id, input: 'input[name="q"]', submit: 'button[type="submit"]' } })); await sleep(900);
  c = say(['Repérés !', 'Le champ et le bouton sont notés : ajoutez l’agence.'], ['Located!', 'The field and the button are saved: add the agency.']);
  await tipWait(S, '#chkField', c);
  await st.click(S, '#agencySubmit'); await st.untip(S); await sleep(800);

  await st.title(S, L({ fr: { k: '', h: 'Vos agences sont prêtes', t: 'La suite : ranger votre liste.' }, en: { k: '', h: 'Your agencies are ready', t: 'Next: tidy your list.' } }));
};

const N1 = L({ fr: 'Photothèque Exemple', en: 'Example Photos' }), N2 = L({ fr: 'Archives Exemple', en: 'Example Archives' });
const ORGANIZE = async (S) => {
  await S.p.evaluate(() => { document.documentElement.classList.remove('fb-closed'); document.getElementById('fb-ext').classList.add('on'); const pin = document.getElementById('pin'); pin.setAttribute('aria-pressed', 'true'); pin.title = pin.ariaLabel = t('main.unpin.title'); }); // dans la colonne : bouton colonne enfoncé
  let c;
  // 1. Ajouter un dossier
  await chapter(S, 1, L({ fr: 'Ajouter un dossier', en: 'Add a folder' }), L({ fr: 'Pour ranger vos agences à votre façon.', en: 'To sort your agencies your way.' }));
  c = say(['« Modifier »', 'Le mode pour ranger la liste : dossiers, ordre, noms.'], ['“Edit”', 'The mode for tidying the list: folders, order, names.']);
  await st.tip(S, '#organize', c); await st.click(S, '#organize'); await sleep(st.read(c) - 1200);
  await st.zoom(S, true);
  c = say(['Nommez-le, puis « Créer »', 'Tout en bas de la liste.'], ['Name it, then “Create”', 'At the very bottom of the list.']);
  const NF = L({ fr: 'Mes agences', en: 'My agencies' });
  await st.tip(S, 'li.new-folder input', c); await st.type(S, 'li.new-folder input', NF); await S.p.keyboard.press('Enter'); await sleep(st.read(c) - 2500);
  c = say(['Glissez-y une agence', 'Saisissez-la par sa poignée, lâchez-la sur le titre du dossier.'], ['Drag an agency into it', 'Grab it by its handle, drop it on the folder’s title.']);
  const ag1 = await rowNamed(S, 'ag1', N2);
  const nfh = await st.mark(S, 'nfh', eval(`() => [...document.querySelectorAll('li.group')].find((g) => (g.querySelector('.fname-input') || {}).value === ${JSON.stringify(NF)})?.querySelector('.group-head')`));
  await st.tip(S, `${ag1} .grip`, c); await sleep(1800);
  await st.untip(S); await st.drag(S, `${ag1} .grip`, nfh); await sleep(500);
  c = say(['Rangée !', 'Vous pouvez aussi choisir le dossier dans les réglages de l’agence (le crayon).'], ['Filed!', 'You can also pick the folder in the agency’s settings (the pencil).']);
  await tipWait(S, `${ag1}`, c); await st.untip(S); await st.zoom(S, false);

  // 4. Modifier, masquer, supprimer
  await chapter(S, 2, L({ fr: 'Modifier, masquer, supprimer', en: 'Edit, hide, delete' }), L({ fr: 'Agences et dossiers, toujours en mode « Modifier ».', en: 'Agencies and folders, still in “Edit” mode.' }));
  const ag = await rowNamed(S, 'ag', N2);
  await st.zoom(S, true);
  await st.point(S, ag);
  c = say(['Le crayon : ses réglages', 'Nom, adresse, dossier, page de connexion…'], ['The pencil: its settings', 'Name, address, folder, sign-in page…']);
  await tipWait(S, `${ag} button.tool:not(.fdel):not(.eye-toggle)`, c);
  c = say(['L’œil : la masquer', 'Elle disparaît de la liste sans être supprimée.'], ['The eye: hide it', 'It leaves the list without being deleted.']);
  const agE = await st.mark(S, 'agE', () => [...document.querySelectorAll('li.agency')].find((li) => li.querySelector('.eye-toggle') && li.getClientRects().length && !li.querySelector('input.agency-box:disabled') && /Bloomberg/.test(li.textContent + ((li.querySelector('input.aname-input') || {}).value || '')))); await st.point(S, agE);
  await st.tip(S, `${agE} .eye-toggle`, c); await st.click(S, `${agE} .eye-toggle`); await sleep(st.read(c) - 1000); await st.click(S, `${agE} .eye-toggle`); await sleep(400); await st.point(S, ag);
  c = say(['La corbeille : la supprimer', 'Un compte à rebours laisse le temps d’annuler.'], ['The bin: delete it', 'A countdown gives you time to undo.']);
  await st.tip(S, `${ag} .fdel`, c); await sleep(900); await st.click(S, `${ag} .fdel`); await sleep(300);
  await S.p.evaluate(() => { const c = document.getElementById('fb-cur'); c.style.left = '620px'; c.style.top = '420px'; }); await S.p.mouse.move(620, 420, { steps: 5 }); // la souris quitte le bouton : le décompte tourne
  await st.tip(S, '.undo-row .cd-btn', c); await sleep(Math.max(3200, st.read(c) - 1200)); await st.click(S, '.undo-row .cd-btn'); await sleep(700);
  const fh = await st.mark(S, 'fh', eval(`() => [...document.querySelectorAll('li.group')].find((g) => (g.querySelector('.fname-input') || {}).value === ${JSON.stringify(NF)})?.querySelector('.group-head')`));
  c = say(['Un dossier : son nom, sa couleur', 'Cliquez sur son nom pour le changer, sur sa pastille pour la couleur.'], ['A folder: its name, its colour', 'Click its name to change it, its dot for the colour.']);
  await st.tip(S, `${fh} .fname-input`, c); await st.click(S, `${fh} .fname-input`); await S.p.keyboard.press('Control+A'); await S.p.keyboard.type(L({ fr: 'Archives perso', en: 'My archives' }), { delay: 80 }); await S.p.keyboard.press('Enter'); await sleep(500);
  await st.click(S, `${fh} .swatch`); await sleep(500);
  const sw2 = await st.mark(S, 'sw2', () => document.querySelectorAll('.palette:not([hidden]) button')[3]);
  await st.click(S, sw2); await sleep(600);
  c = say(['Masquer ou supprimer un dossier', 'Masqué, il disparaît avec ses agences ; supprimé, ses agences restent dans la liste.'], ['Hide or delete a folder', 'Hidden, it goes away with its agencies; deleted, its agencies stay in the list.']);
  await st.point(S, fh); await tipWait(S, fh, c); await st.untip(S); await st.zoom(S, false);

  // 5. Sélections
  await chapter(S, 3, L({ fr: 'Les sélections', en: 'Selections' }), L({ fr: 'Vos combinaisons d’agences, rappelées d’un clic.', en: 'Your agency combinations, one click away.' }));
  await st.click(S, '#organize'); await sleep(500);
  await st.zoom(S, true);
  const NS = L({ fr: 'Actu chaude', en: 'Hot news' });
  c = say(['Enregistrez les cases cochées', '« + Sélection », un nom, Entrée.'], ['Save the ticked boxes', '“+ Selection”, a name, Enter.']);
  await st.tip(S, 'button.sel-pill.add', c); await st.click(S, 'button.sel-pill.add'); await S.p.keyboard.type(NS, { delay: 85 }); await S.p.keyboard.press('Enter'); await sleep(st.read(c) - 2200);
  await st.click(S, '#organize'); await sleep(600);
  c = say(['Modifier une sélection', 'Ouvrez-la, puis cochez ou décochez dans la liste : elle se met à jour.'], ['Edit a selection', 'Open it, then tick or untick in the list: it updates.']);
  await st.tip(S, '.sel-row .sel-open', c); await st.click(S, '.sel-row .sel-open'); await sleep(700);
  const b1 = await st.mark(S, 'b1', eval(boxOf('() => true')));
  await st.click(S, b1); await sleep(500);
  const b2 = await st.mark(S, 'b2', () => [...document.querySelectorAll('li.agency input.agency-box:not(:disabled):not(:checked)')].filter((b) => b.getClientRects().length)[1]);
  await st.click(S, b2); await sleep(500);
  await st.tip(S, '#selStrip', c, { place: 'left' }); await sleep(st.read(c) - 1500); await st.click(S, '#selStripClose'); await sleep(400);
  await st.untip(S); await st.click(S, '#organize'); await sleep(500); await st.zoom(S, false);
  await st.title(S, L({ fr: { k: '', h: 'Tapez vos mots-clés, puis Entrée', t: 'La suite : « Au quotidien ».' }, en: { k: '', h: 'Type your keywords, then Enter', t: 'Next: “Every day”.' } }), 3600);
};

const DAILY = async (S) => {
  await S.p.evaluate(() => { document.documentElement.classList.remove('fb-closed'); document.getElementById('fb-ext').classList.add('on'); const pin = document.getElementById('pin'); pin.setAttribute('aria-pressed', 'true'); pin.title = pin.ariaLabel = t('main.unpin.title'); }); // dans la colonne : bouton colonne enfoncé
  // 1. Choisir
  await chapter(S, 1, L({ fr: 'Choisir les agences', en: 'Choose the agencies' }), L({ fr: 'Case par case, ou d’un clic avec une sélection.', en: 'Box by box, or in one click with a selection.' }));
  const tick = await st.mark(S, 'tick', eval(boxOf('(a) => !needsSiteAccess(a)')));
  let c = say(['Cochez, décochez', 'Le bouton annonce le nombre d’onglets qui vont s’ouvrir.'], ['Tick, untick', 'The button shows how many tabs will open.']);
  await st.tip(S, tick, c); await st.click(S, tick); await sleep(600); await st.click(S, tick); await sleep(st.read(c) - 2400);
  c = say(['Le compte des onglets', 'Le bouton suit vos cases : autant d’onglets que d’agences cochées.'], ['The tab count', 'The button follows your boxes: one tab per ticked agency.']);
  await tipWait(S, '#go', c);
  const NS = L({ fr: 'Actu chaude', en: 'Hot news' });
  await st.click(S, '[data-sel="none"]'); await sleep(500);
  const pill = await st.mark(S, 'pill', eval(`() => [...document.querySelectorAll('.sel-pill')].find((b) => b.textContent.trim() === ${JSON.stringify(NS)})`));
  c = say(['Ou d’un clic : une sélection', 'Elle coche d’un coup les agences que vous y avez enregistrées.'], ['Or in one click: a selection', 'It ticks at once the agencies you saved in it.']);
  await st.tip(S, pill, c); await st.click(S, pill); await sleep(st.read(c) - 900);
  // 2. Rechercher
  await chapter(S, 2, L({ fr: 'Lancer la recherche', en: 'Run the search' }), L({ fr: 'Les onglets s’ouvrent, rangés par dossier.', en: 'The tabs open, sorted by folder.' }));
  c = say(['Tapez, puis Entrée', 'Un onglet par agence, déjà sur la page de résultats.'], ['Type, then Enter', 'One tab per agency, already on its results page.']);
  await st.tip(S, '#q', c); await st.type(S, '#q', KW); await S.p.keyboard.press('Enter'); await sleep(2400);
  c = say(['Un groupe par dossier', 'Avec la couleur du dossier dans TabulaPix.'], ['One group per folder', 'With the folder’s colour in TabulaPix.']);
  await tipWait(S, '.fb-grp', c, { place: 'below' });
  const tabSel = async (i) => `.fb-tab[data-tab="${await S.p.evaluate((i) => document.querySelectorAll('.fb-tab')[i].dataset.tab, i)}"]`;
  c = say(['Passez d’une agence à l’autre', 'Chaque onglet montre déjà les photos.'], ['Go from one agency to the next', 'Each tab already shows the photos.']);
  const t2 = await tabSel(2); await st.tip(S, t2, c, { place: 'below' }); await st.click(S, t2); await sleep(1100);
  const t4 = await tabSel(4); await st.click(S, t4); await sleep(1300);
  c = say(['Fini avec une agence ?', 'La croix devant son nom ferme son onglet et la décoche.'], ['Done with an agency?', 'The cross before its name closes its tab and unticks it.']);
  const xrow = await st.mark(S, 'xrow', () => [...document.querySelectorAll('li.agency')].filter((li) => li.querySelector(':scope > .tab-close') && li.getClientRects().length)[2]);
  await st.tip(S, `${xrow} > .tab-close`, c); await sleep(st.read(c) - 1600); await st.click(S, `${xrow} > .tab-close`); await sleep(500); await st.tip(S, `${xrow} input.agency-box`, c); await sleep(1300);
  // 3. Partager
  await chapter(S, 3, L({ fr: 'Partager des agences', en: 'Share agencies' }), L({ fr: 'Une agence ou tout un dossier, avec un collègue.', en: 'An agency or a whole folder, with a colleague.' }));
  await S.p.evaluate(() => window.__fb.activate(window.__fb.tabs[0].id));
  const own = await rowNamed(S, 'own', L({ fr: 'Photothèque Exemple', en: 'Example Photos' }));
  await st.point(S, own);
  c = say(['Le code d’une agence', 'Survolez une agence ajoutée : l’avion en papier copie son code.'], ['An agency’s code', 'Hover an added agency: the paper plane copies its code.']);
  await st.tip(S, `${own} .row-share`, c); await sleep(st.read(c) - 1200); await st.click(S, `${own} .row-share`); await sleep(500);
  const MSG = L({ fr: 'Messagerie (simulée)', en: 'Messaging (simulated)' }), SIM = L({ fr: 'Exemple de message', en: 'Example message' });
  const codeA = await S.p.evaluate(async () => (await buildShareCode({ agencyIds: ['custom-exemple01'] })).code);
  await S.p.evaluate(([t, it, sim]) => window.__fb.chat(t, it, sim), [MSG, [{ label: L({ fr: 'Agence « Photothèque Exemple »', en: 'Agency “Example Photos”' }), code: codeA.slice(0, 90) + '…' }], SIM]);
  c = say(['Envoyez-le à votre collègue', 'Dans un message, un mail… Le code contient l’agence, pas vos recherches.'], ['Send it to your colleague', 'In a message, an e-mail… The code holds the agency, not your searches.']);
  await tipWait(S, '.fb-chat', c, { place: 'below', hl: false });
  const fs = 'li.group[data-folder="f-mesag"] > .group-head .row-share';
  await st.point(S, 'li.group[data-folder="f-mesag"] > .group-head', { dx: 0.4 }); // survol : le bouton d'envoi apparaît
  c = say(['Le code d’un dossier', 'Toutes les agences du dossier en un seul code.'], ['A folder’s code', 'All the folder’s agencies in one code.']);
  await st.tip(S, fs, c); await sleep(st.read(c) - 1200); await st.click(S, fs); await sleep(500);
  const codeF = await S.p.evaluate(async () => (await buildShareCode({ folderId: 'f-mesag' })).code);
  await S.p.evaluate(([t, it, sim]) => window.__fb.chat(t, it, sim), [MSG, [{ label: L({ fr: 'Agence « Photothèque Exemple »', en: 'Agency “Example Photos”' }), code: codeA.slice(0, 90) + '…' }, { label: L({ fr: 'Dossier « Mes agences »', en: 'Folder “My agencies”' }), code: codeF.slice(0, 90) + '…' }], SIM]);
  await sleep(1600);
  const RCV = 'TabulaPix:1:H4sIAAAAAAAAE0WQsU4DMQyGX-XkOdcTU1GkLp0ZEEOXawdf4mssklxwkgKq-j68By-G0haYLNv__1n-zzAvErCAhoJT9Zj4ozdLnPkI6r7bkWReIuhHBYHjC6El-Rs-KMgOhUAXqdQ83pJk0ONBAR4pGqbWnYEtaDA1lyX04T0KzllO63UCBVNlXziCntFnUhAxEGjY8uR5Ke77661S7nbsPXWWumcUzqDAODKvZH9PO7aW_iFVPGhwpaSsh2G6s6ih-pzIMHrORHmVGm41y5AJxbihfc7egz4Dx1RbONc6ls9Emz3cZHs4gIJcp8BNMdVSljiiMPYeJ_KbPTxhNCSdx07IOBLjqMsckqdmvlwOCoTCciK7vQVwje3yAxpdsBKVAQAA';
  await S.p.evaluate(([t, it, sim]) => window.__fb.chat(t, it, sim), [MSG, [{ label: L({ fr: 'Reçu de votre collègue : agence « Bibliothèques Ville de Paris »', en: 'From your colleague: agency “Bibliothèques Ville de Paris”' }), code: RCV.slice(0, 90) + '…' }], SIM]);
  c = say(['Un collègue vous envoie un code ?', 'Copiez-le depuis son message…'], ['A colleague sends you a code?', 'Copy it from their message…']);
  await tipWait(S, '.fb-chat', c, { place: 'below', hl: false });
  c = say(['… et collez-le dans le champ des mots-clés', 'TabulaPix montre ce que contient le code et propose d’ajouter ce qui vous manque.'], ['… and paste it into the keyword field', 'TabulaPix shows what the code holds and offers to add what you lack.']);
  await st.tip(S, '#q', c); await st.click(S, '#q'); await S.p.keyboard.press('Control+A'); await S.p.keyboard.insertText(RCV); await sleep(1500);
  await S.p.evaluate(() => window.__fb.chat(null));
  await st.tip(S, '#importConfirm', c, { hl: false }); await sleep(st.read(c) - 1500);
  c = say(['« Ajouter »', 'L’agence rejoint votre liste, déjà cochée.'], ['“Add”', 'The agency joins your list, already ticked.']);
  await st.tip(S, '#importOk', c); await sleep(900); await st.click(S, '#importOk'); await sleep(900);
  if (await S.p.evaluate(() => document.getElementById('fb-perm').classList.contains('on'))) { await st.click(S, '#fb-perm .ok'); await sleep(700); }
  if (await S.p.evaluate(() => !editorView.hidden)) { await S.p.evaluate(() => document.getElementById('edBack').click()); await sleep(600); }
  if (await S.p.evaluate(() => { const b = document.getElementById('permBanner'); return b && !b.hidden && b.getClientRects().length > 0; })) {
    c = say(['Elle remplit le champ de son site', 'Autorisez-la une fois, comme à la mise en route.'], ['It fills its site’s field', 'Allow it once, as during setup.']);
    await tipWait(S, '#permBanner', c); await st.click(S, '#permBtn'); await sleep(600);
    if (await S.p.evaluate(() => document.getElementById('fb-perm').classList.contains('on'))) { await st.click(S, '#fb-perm .ok'); await sleep(700); }
  }
  const bvp = await rowNamed(S, 'bvp', 'Bibliothèques Ville de Paris');
  c = say(['La voilà dans votre liste', 'Cochée, prête pour votre prochaine recherche.'], ['There it is in your list', 'Ticked, ready for your next search.']);
  await tipWait(S, bvp, c, { place: 'left' }); await st.untip(S);
  await st.click(S, '#settings'); await sleep(600);
  c = say(['Ou toute votre configuration', '« Exporter » crée un fichier de sauvegarde ; votre collègue l’ouvre avec « Importer… ».'], ['Or your whole setup', '“Export” creates a backup file; your colleague opens it with “Import…”.']);
  await st.tip(S, '#exportBtn', c); await st.click(S, '#exportBtn');
  await S.p.evaluate(() => { const b = document.body, r = document.getElementById('exportBox').getBoundingClientRect(); if (r.bottom > 690) b.scrollTo({ top: b.scrollTop + r.bottom - 690, behavior: 'smooth' }); }); // la fenêtre d'export entière à l'image
  await sleep(900); await st.tip(S, '#importBtn', c); await sleep(st.read(c) - 1400);
  await st.untip(S); await st.click(S, '#back'); await sleep(400);
  await st.title(S, L({ fr: { k: '', h: 'Bonnes recherches !', t: 'Plus d’aide sur tabulapix.com.' }, en: { k: '', h: 'Happy searching!', t: 'More help at tabulapix.com.' } }), 3200);
};

const PREP_ORG = (lang) => chrome.storage.local.set({
  tabGroups: { enabled: true, collapsed: false },
  customAgencies: [
    { id: 'custom-exemple01', name: lang === 'fr' ? 'Photothèque Exemple' : 'Example Photos', url: 'https://photos.exemple.fr/recherche?q={q}' },
    { id: 'custom-exemple02', name: lang === 'fr' ? 'Archives Exemple' : 'Example Archives', url: 'https://archives.exemple.org/catalogue', fill: { input: 'input[name="q"]', submit: 'button[type="submit"]' } },
  ],
});
// Vidéo de présentation (Chrome Web Store) : ~30 s, sans sections, le résultat avant tout.
const PROMO = async (S) => {
  await S.p.evaluate(() => { document.documentElement.classList.remove('fb-closed'); document.getElementById('fb-ext').classList.add('on'); });
  await st.title(S, L({ fr: { k: 'TabulaPix', h: 'Une recherche, toutes vos agences photo', t: 'Une extension pour Chrome.' }, en: { k: 'TabulaPix', h: 'One search, all your photo agencies', t: 'An extension for Chrome.' } }), 3400);
  const say1 = (fr, en) => { const c = L({ fr, en }); return { k: '', h: c[0], t: c[1] }; };
  const NS = L({ fr: 'Forfait', en: 'Plan' });
  const pill = await st.mark(S, 'pill', eval(`() => [...document.querySelectorAll('.sel-pill')].find((b) => b.textContent.trim() === ${JSON.stringify(NS)})`));
  let c = say1(['Choisissez vos agences', 'Une à une, ou d’un clic avec une sélection.'], ['Pick your agencies', 'One by one, or in one click with a selection.']);
  await st.zoom(S, true); // zoom léger sur la sélection et le champ des mots-clés
  await st.tip(S, pill, c); await st.click(S, pill); await sleep(1900);
  c = say1(['Tapez vos mots-clés une seule fois', 'Puis Entrée.'], ['Type your keywords once', 'Then Enter.']);
  await st.tip(S, '#q', c); await st.type(S, '#q', KW); await sleep(300); await st.zoom(S, false); await S.p.keyboard.press('Enter'); await st.untip(S); await sleep(2600);
  c = say1(['Chaque agence s’ouvre sur ses résultats', 'Rangées en groupes, un par dossier.'], ['Each agency opens on its results', 'Sorted into groups, one per folder.']);
  await st.tip(S, '.fb-grp', c, { place: 'below' }); await sleep(3000);
  const tabSel = async (i) => `.fb-tab[data-tab="${await S.p.evaluate((i) => document.querySelectorAll('.fb-tab')[i].dataset.tab, i)}"]`;
  c = say1(['Passez de l’une à l’autre', 'Les photos sont déjà là.'], ['Go from one to the next', 'The photos are already there.']);
  const n = await S.p.evaluate(() => document.querySelectorAll('.fb-tab').length);
  const t1 = await tabSel(Math.min(2, n - 1)); await st.tip(S, t1, c, { place: 'below' }); await st.click(S, t1); await sleep(900);
  for (const i of [5, 8]) { if (i < n) { await st.click(S, await tabSel(i)); await sleep(900); } }
  await sleep(600); await st.untip(S);
  // Titre final : il reste à l'écran jusqu'à la fin (dernière image tenue 3,5 s au montage).
  const end = L({ fr: { k: 'TabulaPix', h: 'Une recherche, toutes vos agences', t: 'Gratuit et open source · tabulapix.com' }, en: { k: 'TabulaPix', h: 'One search, all your agencies', t: 'Free and open source · tabulapix.com' } });
  await S.p.evaluate((c) => { const t = document.getElementById('fb-title'); t.querySelector('.k').textContent = c.k; t.querySelector('.h').textContent = c.h; t.querySelector('.t').textContent = c.t; t.classList.add('on'); }, end);
  await sleep(1200); S.tail = 3.5;
};

const PREP_PROMO = (lang) => {
  const plain = (f) => AGENCIES.filter((a) => a.folder === f && !needsSiteAccess(a) && !a.defaultHidden);
  const ids = plain('tp-actu').slice(0, 4).concat(plain('tp-reportage').slice(0, 3), plain('tp-stock').slice(0, 3)).map((a) => a.id);
  return chrome.storage.local.set({
    selections: [{ id: 's-veille', name: lang === 'fr' ? 'Forfait' : 'Plan', agencies: ids }],
    tabGroups: { enabled: true, collapsed: false },
  });
};

const PREP_DAILY = (lang) => {
  const plain = (f) => AGENCIES.filter((a) => a.folder === f && !needsSiteAccess(a) && !a.defaultHidden);
  const ids = plain('tp-actu').slice(1, 5).map((a) => a.id).concat(plain('tp-reportage').slice(0, 2).map((a) => a.id));
  const own = { id: 'custom-exemple01', name: lang === 'fr' ? 'Photothèque Exemple' : 'Example Photos', url: 'https://photos.exemple.fr/recherche?q={q}' };
  return chrome.storage.local.get('checkedAgencies').then(() => chrome.storage.local.set({
    selections: [{ id: 's-actu', name: lang === 'fr' ? 'Actu chaude' : 'Hot news', agencies: ids }],
    tabGroups: { enabled: true, collapsed: false },
    customAgencies: [own],
  }));
};

T.dark = process.env.DARK === '1'; // DARK=1 : version sombre (extension et navigateur en thème sombre)
T.phone = process.env.PHONE === '1'; // PHONE=1 : prise téléphone (4:5), bulles adaptées au cadrage serré
(async () => {
  const prep = video === 'daily' ? `(${PREP_DAILY.toString()})(${JSON.stringify(lang)})` : video === 'organize' ? `(${PREP_ORG.toString()})(${JSON.stringify(lang)})` : video === 'promo' ? `(${PREP_PROMO.toString()})(${JSON.stringify(lang)})` : null;
  const S = await st.launch({ lang, T, out: __dirname + `/out-${video}-${lang}${T.dark ? '-dark' : ''}${T.phone ? '-phone' : ''}`, storage: { undoSeconds: 10 }, prep });
  await S.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `chrome-extension://${S.id}` }).catch(() => {});
  await S.p.evaluate(() => {
    prefillFromActiveTab = async () => null; // tournage : pas de reprise de l'onglet actif
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...a) => (m && m.type === 'pick' ? Promise.resolve({ ok: true }) : send(m, ...a)); // repérage simulé sur le faux site
    document.documentElement.classList.add('fb-closed'); document.getElementById('fb-ext').classList.remove('on');
  });
  if (video === 'organize') { // état laissé par la vidéo 1/2 : Photothèque Exemple rangée dans Archives
    await S.p.evaluate(async () => { const d = await chrome.storage.local.get({ agencyFolderOf: {} }); d.agencyFolderOf['custom-exemple01'] = 'tp-archives'; await chrome.storage.local.set(d); });
    await sleep(800);
  }
  if (video !== 'setup') await S.p.evaluate(() => window.__fbGrantedSet.add('tabGroups')); // groupes déjà autorisés à la mise en route
  if (video === 'daily') { // dossier « Mes agences » ajouté aux dossiers fournis (créés à l'ouverture)
    await S.p.evaluate(async (lang) => {
      const d = await chrome.storage.local.get({ agencyFolders: [], agencyFolderOf: {} });
      d.agencyFolders.push({ id: 'f-mesag', name: lang === 'fr' ? 'Mes agences' : 'My agencies', color: 'violet' });
      d.agencyFolderOf['custom-exemple01'] = 'f-mesag';
      await chrome.storage.local.set(d);
    }, lang);
    await sleep(800);
  }
  await sleep(500);
  await S.start();
  await ({ setup: SETUP, organize: ORGANIZE, daily: DAILY, promo: PROMO })[video](S);
  await S.stop();
  if (S.sections.length) await st.bars(S, T.dark, T.phone);
  const { ctx, sw, p, ...keep } = S; fs.writeFileSync(path.join(S.out, 'state.json'), JSON.stringify(keep)); // pour remonter sans refilmer
  if (T.phone) st.renderPhone(S, outFile); else st.render(S, outFile);
  console.log(outFile, S.frames.length, 'images');
  await S.ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
