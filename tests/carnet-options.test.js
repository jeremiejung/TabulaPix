// Carnet de photographes dans TabulaPix : désactivé par défaut (aucune tuile), case, bouton d'en-tête, lien
// de pied de liste (collé en bas de la colonne), « Ouvrir le carnet », menu de l'icône et raccourci, onglet unique, désactivation qui garde le carnet, effacement seul (Options, page
// ouverte, écran de verrou), serveur de tuiles réglable, configuration d'usine, export (carnet chiffré seulement)
// et codes de partage sans le carnet.
const { chromium } = require('playwright');
const fs = require('fs');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASS = 'phrase de test assez longue';
const T = { timeout: 15000 };
const TILE_HOSTS = ['tile.openstreetmap.org', 'tiles.example.org'];

(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1100, height: 800 }, acceptDownloads: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const CARNET_URL = `chrome-extension://${id}/carnet.html`;
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  for (const h of TILE_HOSTS) await ctx.route(`https://${h}/**`, (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const tileReqs = [];
  ctx.on('request', (r) => { const u = new URL(r.url()); if (TILE_HOSTS.includes(u.host)) tileReqs.push(u.host); });
  const errs = [];
  const watch = (pg) => pg.on('pageerror', (e) => errs.push(e.message));
  const all = () => sw.evaluate(() => chrome.storage.local.get(null));
  const carnetTabs = () => sw.evaluate((u) => chrome.tabs.query({ url: u }).then((ts) => ts.length), CARNET_URL);

  // --- désactivé par défaut : pas de bouton, et la page carnet ne charge aucune tuile ---
  const p = await ctx.newPage(); watch(p);
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  check('désactivé par défaut : bouton d’en-tête et lien de pied de liste absents', !(await p.isVisible('#carnetLink')) && !(await p.isVisible('#carnetBtn')) && await p.evaluate(() => document.getElementById('carnetFoot').hidden === true && document.getElementById('carnetBtn').hidden === true));
  check('désactivé par défaut : pas de menu sur l’icône', await sw.evaluate(() => chrome.contextMenus.update('open-carnet', {}).then(() => false, () => true)));
  const cmd = await sw.evaluate(() => chrome.commands.getAll().then((l) => l.find((c) => c.name === 'open-carnet') || null));
  check('raccourci « open-carnet » déclaré, sans touche proposée', cmd && !cmd.shortcut && /carnet de photographes|photographer address book/i.test(cmd.description), JSON.stringify(cmd));
  check('désactivé par défaut : carnetEnabled absent', !('carnetEnabled' in await all()));
  const off = await ctx.newPage(); watch(off);
  await off.goto(CARNET_URL); await off.waitForTimeout(1200);
  const offState = await off.evaluate(() => ({
    msg: (document.getElementById('offView') && !document.getElementById('offView').hidden) ? document.getElementById('offView').textContent : '',
    lock: !!document.getElementById('lockForm').offsetParent, map: !!document.querySelector('#map.leaflet-container')
  }));
  check('page désactivée : aucune tuile demandée', tileReqs.length === 0, tileReqs.join());
  check('page désactivée : l’index des lieux n’est pas préparé', await off.evaluate(() => placesIndex === null && placesWarming === false));
  check('page désactivée : message, sans verrou ni carte', /désactivé/.test(offState.msg) && /Options/.test(offState.msg) && !offState.lock && !offState.map, JSON.stringify(offState));
  await off.close();

  // --- activation ---
  await p.click('#settings'); await p.waitForTimeout(300);
  const help = await p.evaluate(() => document.getElementById('carnetOnHelp')?.textContent || '');
  check('aide : deux phrases, à quoi sert le carnet et la phrase secrète', help === "Un carnet privé pour retrouver les photographes près d'un lieu. Il est protégé par une phrase secrète que vous choisirez : si vous l'oubliez, personne ne peut le rouvrir.", help);
  const order = await p.evaluate(() => { const ids = ['carnetOn', 'carnetOnHelp', 'carnetOpen']; const els = ids.map((i) => document.getElementById(i)); return els.every((el, i) => !i || (els[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)); });
  check('Options : la case, puis l’aide, puis « Ouvrir le carnet »', order);
  check('case : « Carnet de photographes »', (await p.textContent('label.check-line:has(#carnetOn)')).trim().startsWith('Carnet de photographes'));
  check('Accès rapide : pas de ligne pour le carnet tant qu’il est désactivé', await p.evaluate(() => document.getElementById('carnetKeyText').hidden));
  await p.check('#carnetOn'); await p.waitForTimeout(300);
  check('activation : carnetEnabled vrai', (await all()).carnetEnabled === true);
  const lines = await p.evaluate(() => ({ keep: !document.getElementById('carnetKeep').hidden && document.getElementById('carnetKeep').textContent, privacy: document.getElementById('carnetPrivacy').hidden ? '' : document.getElementById('carnetPrivacy').textContent }));
  check('activation : lignes courtes « décocher » et « ce que voit OpenStreetMap »', lines.keep === "Décocher masque le carnet sans l'effacer." && lines.privacy === 'OpenStreetMap voit la région affichée, jamais vos fiches.', JSON.stringify(lines));
  check('réglage avancé : « serveur » seulement dans le pli, champ sans adresse complète', await p.evaluate(() => { const sec = [...document.querySelectorAll('#settingsView > *')]; const i = sec.findIndex((e) => e.matches('h2[data-i18n="carnet.opt.title"]')); const out = []; for (let k = i + 1; k < sec.length && !sec[k].matches('h2'); k++) if (!sec[k].matches('#carnetAdvanced') && !sec[k].hidden) out.push(sec[k].textContent); return !/serveur/i.test(out.join(' ')) && document.getElementById('carnetTiles').placeholder === 'Laisser vide : OpenStreetMap'; }));
  check('activation : une indication dit où le retrouver', (await p.textContent('#carnetWhere')) === "Vous le retrouvez aussi par le bouton Photographes en haut, en bas de la liste et par un clic droit sur l'icône de TabulaPix.", await p.textContent('#carnetWhere'));
  const keyLine = await p.evaluate(() => ({ shown: !document.getElementById('carnetKeyText').hidden, text: document.getElementById('carnetKeyText').textContent, btn: document.getElementById('shortcutBtn').textContent, own: document.getElementById('carnetKeyText').getBoundingClientRect().top > document.getElementById('shortcutText').getBoundingClientRect().bottom - 1 }));
  check('Accès rapide : raccourci du carnet « non défini », lien pour le changer', keyLine.shown && keyLine.text === 'Raccourci du carnet de photographes : non défini' && keyLine.btn === 'Changer les raccourcis' && keyLine.own, JSON.stringify(keyLine));
  await p.waitForTimeout(300);
  check('activation : « Carnet de photographes » au clic droit sur l’icône', await sw.evaluate(() => chrome.contextMenus.update('open-carnet', {}).then(() => true, () => false)));
  await p.click('#back'); await p.waitForTimeout(300);
  check('activation : le bouton « Photographes » paraît dans l’en-tête', await p.isVisible('#carnetBtn'));
  const btn = await p.evaluate(() => { const b = document.getElementById('carnetBtn'); return { title: b.title, aria: b.getAttribute('aria-label'), svg: !!b.querySelector('svg') }; });
  check('bouton : titre et nom « Photographes », icône', btn.title === 'Photographes' && btn.aria === 'Photographes' && btn.svg, JSON.stringify(btn));
  check('activation : le lien « Carnet de photographes → » paraît sous la liste, juste avant la signature', await p.isVisible('#carnetLink') && (await p.textContent('#carnetLink')) === 'Carnet de photographes →' && await p.evaluate(() => document.getElementById('carnetFoot').nextElementSibling.matches('footer.credit')));
  check('l’indication ne revient pas en rouvrant les Options', await (async () => { await p.click('#settings'); await p.waitForTimeout(200); const t = await p.textContent('#carnetWhere'); await p.click('#back'); await p.waitForTimeout(200); return t === ''; })());

  // --- en-tête : il tient avec le bouton Photographes (popup 284 px, colonne 320 px), au repos et en modification ---
  const headerState = (hp) => hp.evaluate(() => {
    const h = document.querySelector('#masthead header');
    const shown = (el) => getComputedStyle(el).display !== 'none' && el.offsetWidth > 0;
    return {
      sw: h.scrollWidth, cw: h.clientWidth,
      clipped: [...h.querySelectorAll('button')].filter((b) => shown(b) && b.scrollWidth > b.clientWidth + 0.5).map((b) => b.id),
      carnet: shown(document.getElementById('carnetBtn')), done: shown(document.querySelector('#organize .done')),
      label: shown(document.querySelector('#organize .lbl')), opts: shown(document.querySelector('#settings .lbl'))
    };
  });
  for (const on of [true, false]) for (const [mode, w] of [['popup', 284], ['colonne', 320], ['colonne', 360]]) {
    await sw.evaluate((v) => chrome.storage.local.set({ carnetEnabled: v }), on);
    const st = on ? 'carnet activé' : 'carnet désactivé';
    const hp = await ctx.newPage(); watch(hp);
    await hp.setViewportSize({ width: w, height: 600 });
    await hp.goto(`chrome-extension://${id}/popup.html`); await hp.waitForSelector('#list li');
    if (mode === 'popup') await hp.evaluate(() => document.documentElement.classList.remove('panel')); // la page ouverte en onglet se croit colonne
    await hp.waitForTimeout(200);
    const rest = await headerState(hp);
    check(`en-tête ${mode} ${w} px, ${st}, au repos : tout tient, bouton Photographes ${on ? 'visible' : 'absent'}`, rest.sw <= rest.cw && !rest.clipped.length && rest.carnet === on, JSON.stringify(rest));
    // Carnet activé : « Modifier » en icône dans le popup, « Options » en icône sous 360 px dans la colonne.
    const labels = mode === 'popup' ? !on === rest.label : rest.label && rest.opts === (!on || w >= 360);
    check(`en-tête ${mode} ${w} px, ${st} : noms des boutons comme prévu`, labels, JSON.stringify(rest));
    await hp.click('#organize'); await hp.waitForTimeout(200);
    const edit = await headerState(hp);
    check(`en-tête ${mode} ${w} px, ${st}, en modification : « Terminé » écrit, tout tient, bouton Photographes effacé`, edit.sw <= edit.cw && !edit.clipped.length && edit.done && !edit.carnet, JSON.stringify(edit));
    await hp.close();
  }
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: true }));
  await p.waitForTimeout(300);

  // --- pied de liste : collé en bas de la colonne ; dans le popup, sous la liste ---
  for (const mode of ['colonne', 'popup']) {
    const fp = await ctx.newPage(); watch(fp);
    await fp.setViewportSize({ width: mode === 'popup' ? 284 : 320, height: 500 });
    await fp.goto(`chrome-extension://${id}/popup.html`); await fp.waitForSelector('#list li');
    if (mode === 'popup') await fp.evaluate(() => document.documentElement.classList.remove('panel'));
    await fp.waitForTimeout(200);
    const f = await fp.evaluate(() => { const el = document.getElementById('carnetFoot'), r = el.getBoundingClientRect(); return { pos: getComputedStyle(el).position, bottom: Math.round(r.bottom), vh: innerHeight, long: document.documentElement.scrollHeight > innerHeight + 100 }; });
    if (mode === 'colonne') check('colonne : le lien du carnet reste collé en bas de la fenêtre', f.long && f.pos === 'sticky' && Math.abs(f.bottom - f.vh) <= 1, JSON.stringify(f));
    else check('popup : le lien du carnet reste sous la liste (pas collé)', f.long && f.pos === 'static' && f.bottom > f.vh, JSON.stringify(f));
    await fp.close();
  }

  // --- tuiles réglables ---
  await p.click('#settings'); await p.waitForTimeout(300);
  check('serveur de cartes : réglage avancé replié', await p.evaluate(() => { const d = document.getElementById('carnetAdvanced'); return !d.hidden && !d.open && /Réglage avancé/.test(d.querySelector('summary').textContent); }));
  await p.click('#carnetAdvanced summary');
  const setTiles = async (v) => { await p.fill('#carnetTiles', v); await p.press('#carnetTiles', 'Enter'); await p.waitForTimeout(250); };
  await setTiles('http://tiles.example.org/{z}/{x}/{y}.png');
  check('tuiles : http refusé, avec un message', !('carnetTiles' in await all()) && /https/.test(await p.textContent('#carnetTilesErr')), await p.textContent('#carnetTilesErr'));
  await setTiles('https://tiles.example.org/{z}/{x}.png');
  check('tuiles : sans {y} refusé, avec un message', !('carnetTiles' in await all()) && /\{y\}/.test(await p.textContent('#carnetTilesErr')), await p.textContent('#carnetTilesErr'));
  await setTiles('https://tiles.example.org');
  const noXyz = await p.textContent('#carnetTilesErr');
  check('tuiles : https sans {z} {x} {y}, le message dit ce qui manque', !('carnetTiles' in await all()) && /\{z\}/.test(noXyz) && !/https/.test(noXyz), noXyz);
  await setTiles('https://tiles.example.org/{z}/{x}/{y}/{foo}.png');
  check('tuiles : repère inconnu entre accolades refusé', !('carnetTiles' in await all()) && /accolades/.test(await p.textContent('#carnetTilesErr')), await p.textContent('#carnetTilesErr'));
  await setTiles('https://{s}.tiles.example.org/{z}/{x}/{-y}{r}.png');
  check('tuiles : {s}, {-y} et {r} acceptés', (await all()).carnetTiles === 'https://{s}.tiles.example.org/{z}/{x}/{-y}{r}.png' && !(await p.textContent('#carnetTilesErr')), await p.textContent('#carnetTilesErr'));
  await setTiles('https://tiles.example.org/{z}/{x}/{y}.png');
  check('tuiles : adresse valable enregistrée', (await all()).carnetTiles === 'https://tiles.example.org/{z}/{x}/{y}.png' && !(await p.textContent('#carnetTilesErr')));
  await p.click('#back'); await p.waitForTimeout(300);

  // --- bouton : un seul onglet carnet.html ---
  const [c] = await Promise.all([ctx.waitForEvent('page', T), p.click('#carnetLink')]);
  watch(c);
  await c.waitForLoadState(); await c.waitForSelector('#lockView:not([hidden])', T);
  check('bouton : ouvre carnet.html', c.url() === CARNET_URL, c.url());
  await c.waitForSelector('#map .leaflet-tile-loaded', T).catch(() => {});
  check('tuiles : la carte prend l’adresse des Options', tileReqs.includes('tiles.example.org') && !tileReqs.includes('tile.openstreetmap.org'), [...new Set(tileReqs)].join());
  await p.click('#settings'); await p.waitForTimeout(300);
  check('Options : « Ouvrir le carnet » sous la case', await p.isVisible('#carnetOpen') && (await p.textContent('#carnetOpen')) === 'Ouvrir le carnet');
  await p.click('#carnetOpen'); await p.waitForTimeout(800);
  await p.click('#back'); await p.waitForTimeout(300);
  check('Options : « Ouvrir le carnet » réutilise l’onglet', (await carnetTabs()) === 1, String(await carnetTabs()));
  await p.click('#carnetLink'); await p.waitForTimeout(800);
  check('lien : un second clic réutilise l’onglet', (await carnetTabs()) === 1, String(await carnetTabs()));
  await p.click('#carnetBtn'); await p.waitForTimeout(800);
  check('bouton Photographes : réutilise l’onglet', (await carnetTabs()) === 1, String(await carnetTabs()));
  // Menu de l'icône et raccourci : la même fonction, dans l'arrière-plan.
  await sw.evaluate(() => openCarnetTab()); await p.waitForTimeout(500);
  check('arrière-plan (menu, raccourci) : réutilise l’onglet', (await carnetTabs()) === 1, String(await carnetTabs()));

  // Création du carnet dans l'onglet
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  check('carnet créé', 'carnet' in await all());

  // Champ vidé : adresse par défaut, reprise par la page ouverte
  await p.click('#settings'); await p.waitForTimeout(300);
  check('tuiles : le champ montre l’adresse enregistrée', (await p.inputValue('#carnetTiles')) === 'https://tiles.example.org/{z}/{x}/{y}.png');
  tileReqs.length = 0;
  await setTiles('');
  check('tuiles : champ vide, adresse par défaut', !('carnetTiles' in await all()) && !(await p.textContent('#carnetTilesErr')));
  await c.waitForTimeout(800);
  check('tuiles : la page ouverte passe à OpenStreetMap', tileReqs.includes('tile.openstreetmap.org'), [...new Set(tileReqs)].join());

  // --- désactiver garde le carnet ; la page ouverte se verrouille et le dit ---
  await p.uncheck('#carnetOn'); await p.waitForTimeout(500);
  let st = await all();
  check('désactiver : carnetEnabled faux, carnet gardé', st.carnetEnabled === false && 'carnet' in st, JSON.stringify(Object.keys(st)));
  check('désactiver : bouton, lien et « Ouvrir le carnet » masqués', await p.evaluate(() => document.getElementById('carnetBtn').hidden && document.getElementById('carnetFoot').hidden && document.getElementById('carnetOpenLine').hidden));
  check('désactiver : plus de menu sur l’icône', await sw.evaluate(() => chrome.contextMenus.update('open-carnet', {}).then(() => false, () => true)));
  const cOff = await c.evaluate(() => ({ off: !document.getElementById('offView').hidden, lock: !document.getElementById('lockView').hidden, book: !!document.getElementById('bookView').offsetParent && getComputedStyle(document.getElementById('bookView')).visibility !== 'hidden', unlocked: Carnet.isUnlocked(), rows: document.querySelectorAll('#people li').length }));
  check('désactiver : la page ouverte se verrouille et montre le message', cOff.off && !cOff.lock && !cOff.book && !cOff.unlocked && cOff.rows === 0, JSON.stringify(cOff));
  // Réactiver : la page ouverte revient au verrou (déverrouiller)
  await Promise.all([c.waitForEvent('load', T).catch(() => {}), p.check('#carnetOn')]);
  await c.waitForSelector('#lockView:not([hidden])', T);
  check('réactiver : la page propose de déverrouiller', /verrouillé/.test(await c.textContent('#lockTitle')) && await c.isVisible('#lockErase'), await c.textContent('#lockTitle'));

  // --- effacer depuis les Options : seule la clé carnet part ---
  await sw.evaluate(() => chrome.storage.local.set({ customAgencies: [{ id: 'custom-abcd', name: 'Photothèque', url: 'https://photos.example.net/s?q={q}' }], selections: [{ id: 's-1', name: 'Forfait', agencies: ['afp'] }], carnetTiles: 'https://tiles.example.org/{z}/{x}/{y}.png' }));
  await p.click('#back'); await p.waitForTimeout(200); await p.click('#settings'); await p.waitForTimeout(300);
  const before = await all(); delete before.carnet;
  check('effacer : bouton visible (un carnet existe)', await p.isVisible('#carnetErase'));
  await p.click('#carnetErase'); await p.waitForTimeout(200);
  const conf = await p.evaluate(() => { const b = document.getElementById('carnetEraseConfirm'); return { open: !b.hidden, text: b.textContent }; });
  check('effacer (Options) : lien rouge éteint au bout de la section', await p.evaluate(() => { const b = document.getElementById('carnetErase'); return b.classList.contains('link') && b.classList.contains('erase-link'); }));
  check('effacer (Options) : [Ouvrir le carnet pour exporter] [Effacer] [Annuler], Annuler sous le focus', await p.evaluate((ids) => { const box = document.getElementById(ids[0]).closest('.replace-actions, .acts'); return [...box.querySelectorAll('button:not([hidden])')].map((b) => b.id).join() === ids.join() && document.activeElement && document.activeElement.id === ids[2]; }, ['carnetEraseOpen', 'carnetEraseOk', 'carnetEraseCancel']));
  check('effacer : confirmation (définitif, phrase, exporter)', conf.open && /définitivement|définitif/.test(conf.text) && /phrase secrète/.test(conf.text) && /export/i.test(conf.text), conf.text);
  check('effacer : bouton « Ouvrir le carnet pour exporter »', await p.isVisible('#carnetEraseOpen') && (await p.textContent('#carnetEraseOpen')) === 'Ouvrir le carnet pour exporter');
  await p.click('#carnetEraseOpen'); await p.waitForTimeout(600);
  check('effacer : « Ouvrir le carnet pour exporter » ramène à l’onglet du carnet', (await carnetTabs()) === 1);
  await p.click('#carnetEraseCancel'); await p.waitForTimeout(200);
  check('effacer : Annuler ne touche à rien', 'carnet' in await all());
  await p.click('#carnetErase'); await p.waitForTimeout(200);
  check('effacer (Options) : « Pour confirmer, tapez EFFACER : », bouton grisé avant le mot', (await p.textContent('#carnetEraseWordLabel')) === 'Pour confirmer, tapez EFFACER :' && await p.isDisabled('#carnetEraseOk'), await p.textContent('#carnetEraseWordLabel'));
  await p.fill('#carnetEraseWord', 'effac'); await p.waitForTimeout(50);
  check('effacer (Options) : mot incomplet, toujours grisé', await p.isDisabled('#carnetEraseOk'));
  await p.fill('#carnetEraseWord', '  effacer '); await p.waitForTimeout(50);
  check('effacer (Options) : mot en minuscules avec espaces accepté', !(await p.isDisabled('#carnetEraseOk')));
  await p.click('#carnetEraseOk'); await p.waitForTimeout(400);
  const afterErase = await all();
  check('effacer : la clé carnet est supprimée', !('carnet' in afterErase));
  check('effacer : aucune autre clé ne change', JSON.stringify(afterErase) === JSON.stringify(before), JSON.stringify(afterErase) + ' / ' + JSON.stringify(before));
  check('effacer : message, bouton masqué ensuite', /effacé/.test(await p.textContent('#carnetMsg')) && !(await p.isVisible('#carnetErase')), await p.textContent('#carnetMsg'));
  await c.waitForTimeout(400);
  check('effacer : la page ouverte propose de créer un carnet', /Créer/.test(await c.textContent('#lockTitle')) && !(await c.isVisible('#lockErase')), await c.textContent('#lockTitle'));

  // --- effacer depuis la page ouverte (déverrouillée) : « Exporter d'abord », puis effacement ---
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  const keep = await all(); delete keep.carnet;
  await c.click('#eraseBtn'); await c.waitForTimeout(200);
  check('effacer (carnet) : [Exporter d’abord] [Effacer] [Annuler], Annuler sous le focus', await c.evaluate((ids) => { const box = document.getElementById(ids[0]).closest('.replace-actions, .acts'); return [...box.querySelectorAll('button:not([hidden])')].map((b) => b.id).join() === ids.join() && document.activeElement && document.activeElement.id === ids[2]; }, ['eraseExport', 'eraseGo', 'eraseCancel']));
  const dlg = await c.evaluate(() => ({ open: document.getElementById('eraseDialog').open, text: document.getElementById('eraseDialog').textContent, exp: !document.getElementById('eraseExport').hidden }));
  check('page : confirmation avec « Exporter d’abord »', dlg.open && dlg.exp && /définitif/.test(dlg.text) && /phrase secrète/.test(dlg.text), JSON.stringify(dlg));
  await c.click('#eraseExport'); await c.waitForTimeout(200);
  check('page : « Exporter d’abord » ouvre l’export', await c.evaluate(() => document.getElementById('exportDialog').open && !document.getElementById('eraseDialog').open));
  await c.click('#exCancel'); await c.waitForTimeout(100);
  await c.click('#eraseBtn'); await c.waitForTimeout(200);
  check('page : bouton Effacer grisé tant que le mot n’est pas tapé', await c.isDisabled('#eraseGo') && (await c.textContent('#erWordLabel')) === 'Pour confirmer, tapez EFFACER :');
  await c.press('#erWord', 'Enter'); await c.waitForTimeout(150);
  check('page : Entrée sans le mot n’efface rien', 'carnet' in await all() && await c.evaluate(() => document.getElementById('eraseDialog').open));
  await c.fill('#erWord', 'EFFACER');
  await c.click('#eraseGo'); await c.waitForSelector('#lockView:not([hidden])', T); await c.waitForTimeout(300);
  const afterPage = await all();
  check('page : carnet effacé, rien d’autre', !('carnet' in afterPage) && JSON.stringify(afterPage) === JSON.stringify(keep), JSON.stringify(Object.keys(afterPage)));
  check('page : retour à la création, et le message', /Créer/.test(await c.textContent('#lockTitle')) && /effacé/.test(await c.textContent('#lockMsg')), await c.textContent('#lockMsg'));

  // --- phrase oubliée : effacer depuis l'écran de verrou ---
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  await c.click('#lockNow'); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.click('#lockErase'); await c.waitForTimeout(200);
  const dlg2 = await c.evaluate(() => ({ open: document.getElementById('eraseDialog').open, text: document.getElementById('eraseDialog').textContent, exp: !document.getElementById('eraseExport').hidden }));
  check('verrou : confirmation sans bouton d’export, qui dit comment exporter', dlg2.open && !dlg2.exp && /export/i.test(dlg2.text) && /phrase secrète/.test(dlg2.text), JSON.stringify(dlg2));
  check('verrou : le champ du mot revient vide à chaque ouverture', await c.evaluate(() => document.getElementById('erWord').value === '' && document.getElementById('eraseGo').disabled));
  await c.fill('#erWord', 'Effacer');
  await c.click('#eraseGo'); await c.waitForTimeout(500);
  check('verrou : carnet effacé', !('carnet' in await all()));

  // --- export de configuration : le carnet chiffré seulement ; codes de partage : jamais le carnet ---
  await c.fill('#pass1', PASS); await c.fill('#pass2', PASS); await c.click('#lockGo');
  await c.waitForSelector('body:not(.locked)', T);
  await p.click('#exportBtn'); await p.waitForTimeout(200);
  const [dl] = await Promise.all([p.waitForEvent('download', T), p.click('#exportOk')]);
  const file = fs.readFileSync(await dl.path(), 'utf8');
  const fj = JSON.parse(file), stNow = await all();
  check('export complet : le carnet chiffré (enveloppe enregistrée), rien d’autre du carnet', fj.carnet && fj.carnet.envelope.data === stNow.carnet.data && Object.keys(fj.carnet).every((k) => ['envelope', 'enabled', 'tiles'].includes(k)) && !file.includes(PASS), JSON.stringify(Object.keys(fj.carnet || {})));
  const share = await p.evaluate(async () => {
    const r = await buildShareCode({ agencyIds: ['afp', 'custom-abcd'] });
    const m = r.code.match(/^[^:]+:\d+:(.+)$/);
    return new TextDecoder().decode(await gunzipBytes(fromB64url(m[1])));
  });
  check('code de partage : aucune clé carnet', share.length > 20 && !/carnet/i.test(share), share.slice(0, 200));

  // --- configuration d'usine : le dit, et efface carnet, carnetEnabled, carnetTiles ---
  st = await all();
  check('usine : avant, les trois clés du carnet', 'carnet' in st && st.carnetEnabled === true && 'carnetTiles' in st, JSON.stringify(Object.keys(st)));
  await p.click('#factoryBtn'); await p.waitForTimeout(300);
  check('usine : [Exporter d’abord] [Tout effacer] [Annuler], Annuler sous le focus', await p.evaluate((ids) => { const box = document.getElementById(ids[0]).closest('.replace-actions, .acts'); return [...box.querySelectorAll('button:not([hidden])')].map((b) => b.id).join() === ids.join() && document.activeElement && document.activeElement.id === ids[2]; }, ['factoryExport', 'factoryOk', 'factoryCancel']));
  const fx = await p.evaluate(() => document.getElementById('factoryConfirm').textContent);
  check('usine : la boîte mentionne le carnet de photographes', /carnet de photographes/.test(fx), fx);
  check('usine avec un carnet : mot à taper, « Tout effacer » grisé avant', await p.isVisible('#factoryWord') && await p.isDisabled('#factoryOk'));
  await p.fill('#factoryWord', 'DELETE'); await p.waitForTimeout(50);
  check('usine : le mot de l’autre langue ne suffit pas', await p.isDisabled('#factoryOk'));
  await p.fill('#factoryWord', 'EFFACER');
  await Promise.all([p.waitForEvent('load').catch(() => {}), p.click('#factoryOk')]);
  await p.waitForTimeout(800);
  st = await all();
  check('usine : carnet, carnetEnabled et carnetTiles effacés', !('carnet' in st) && !('carnetEnabled' in st) && !('carnetTiles' in st), JSON.stringify(Object.keys(st)));
  check('usine : la page ouverte montre le message « désactivé »', await c.evaluate(() => !document.getElementById('offView').hidden && !Carnet.isUnlocked()));
  check('usine : bouton et lien masqués', await p.evaluate(() => document.getElementById('carnetFoot').hidden && document.getElementById('carnetBtn').hidden));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
