// Vue Options : l'ordre des blocs (Recherche, Photographes, Sauvegarde et partage, Sites d'agences, Général),
// les champs de « Sites d'agences » et la case Sirius toujours montrés, quelle que soit la liste, le suffixe après le champ, une ligne par réglage dans « Général », et la configuration
// d'usine en lien rouge éteint, tout en bas, sans titre.
const { check, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done' })));
  const errs = [];
  const open = async (lang) => {
    if (lang) await sw.evaluate((l) => chrome.storage.local.set({ lang: l }), lang);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewportSize({ width: 284, height: 600 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    await p.evaluate(() => document.documentElement.classList.remove('panel'));
    await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])'); await p.waitForTimeout(300);
    return p;
  };
  const h2s = (p) => p.evaluate(() => [...document.querySelectorAll('#settingsView h2')].filter((h) => h.checkVisibility()).map((h) => h.textContent));
  const setStore = (o) => sw.evaluate((x) => chrome.storage.local.set(x), o);
  const shown = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);

  let p = await open();
  check('ordre des blocs (FR)', JSON.stringify(await h2s(p)) === JSON.stringify(['Recherche', 'Photographes', 'Sauvegarde et partage', "Sites d'agences", 'Général']), JSON.stringify(await h2s(p)));
  const order = await p.evaluate(() => {
    const ids = ['tabGroupsOn', 'tabGroupsCollapse', 'searchOptions', 'carnetOn', 'carnetOpen', 'carnetSet', 'carnetErase', 'exportBtn', 'shareCodeInput', 'fields', 'langSelect', 'undoSelect', 'shortcutText', 'shortcutBtn', 'factoryBtn'];
    const els = ids.map((i) => document.getElementById(i));
    return els.every((el, i) => el && (!i || (els[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)));
  });
  check('ordre des réglages : recherche, carnet, sauvegarde, sous-domaines, langue, délai, raccourcis, usine', order);
  check('plus de titres « Onglets », « Annulation », « Accès rapide », « Langue », « Configuration d’usine »', await p.evaluate(() => ![...document.querySelectorAll('#settingsView h2')].some((h) => /^(Onglets|Annulation|Accès rapide|Langue|Configuration d'usine|Agences)$/.test(h.textContent))));

  // Sites d'agences : les deux sous-domaines et la case Sirius, toujours là (Sirius est livré masqué).
  const always = async () => (await shown(p, '#opt-pixpalaceSubdomain')) && (await shown(p, '#opt-siriusSubdomain')) && (await shown(p, '#opt-siriusInArticle'));
  check('liste livrée : les deux sous-domaines et la case « article Sirius » sont montrés', await always() && await p.evaluate(() => document.getElementById('searchOptions').contains(document.getElementById('opt-siriusInArticle'))));
  for (const [sid, suffix] of [['pixpalaceSubdomain', '.pixpalace.com'], ['siriusSubdomain', '.sirius.press']]) {
    const r = await p.evaluate((i) => { const f = document.getElementById('opt-' + i), s = document.getElementById(`opt-${i}-suffix`); const fr = f.getBoundingClientRect(), sr = s.getBoundingClientRect(); return { suffix: s.textContent, after: sr.left >= fr.right - 1 && Math.abs((sr.top + sr.bottom) / 2 - (fr.top + fr.bottom) / 2) < 6, described: f.getAttribute('aria-describedby').split(' ').includes(s.id), help: Boolean(document.querySelector('#fields .help')) }; }, sid);
    check(`sous-domaine : « ${suffix} » après le champ, sur la même ligne, lu avec le champ, sans paragraphe d’aide`, r.suffix === suffix && r.after && r.described && !r.help, JSON.stringify(r));
  }
  // Quelle que soit la liste, options ouvertes ou à l'ouverture.
  await setStore({ removedAgencies: ['pixpalace'], customAgencies: [{ id: 'custom-abcd', name: 'Photothèque', url: 'https://photos.example.net/s?q={q}' }] }); await p.waitForTimeout(400);
  check('Pixpalace retirée, options ouvertes : champs et case toujours là', await always());
  await p.close();
  p = await open();
  check('sans Pixpalace ni Sirius dans la liste, à l’ouverture : champs, case et « Sites d’agences » toujours là', await always() && JSON.stringify(await h2s(p)) === JSON.stringify(['Recherche', 'Photographes', 'Sauvegarde et partage', "Sites d'agences", 'Général']), JSON.stringify(await h2s(p)));
  check('aucune aide sous « Délai pour annuler » ni « Verrouillage automatique »', await p.evaluate(() => !document.getElementById('undoHelp') && !document.getElementById('carnetLockHelp')));

  // Général : une ligne par réglage, libellé visible à gauche.
  const rows = await p.evaluate(() => ['langSelect', 'undoSelect'].map((i) => { const s = document.getElementById(i), l = s.labels[0]; const a = l.getBoundingClientRect(), b = s.getBoundingClientRect(); return { label: l.textContent, visible: l.checkVisibility() && !l.classList.contains('sr-only'), oneLine: a.right <= b.left && a.top < b.bottom && a.bottom > b.top }; }));
  check('Général : « Langue » et « Délai pour annuler » à gauche de leur liste, sur une ligne', rows[0].label === 'Langue' && rows[1].label === 'Délai pour annuler' && rows.every((r) => r.visible && r.oneLine), JSON.stringify(rows));
  const sel = await p.evaluate(() => ['langSelect', 'undoSelect'].map((i) => { const r = document.getElementById(i).getBoundingClientRect(); return { x: r.left, w: r.width }; }));
  check('Général : les deux listes ont la même largeur et le même bord gauche', Math.abs(sel[0].x - sel[1].x) < 0.5 && Math.abs(sel[0].w - sel[1].w) < 0.5, JSON.stringify(sel));
  check('Raccourcis : « TabulaPix : … » et « Modifier dans Chrome »', /^TabulaPix : /.test(await p.textContent('#shortcutText')) && (await p.textContent('#shortcutBtn')) === 'Modifier dans Chrome');

  // Configuration d'usine : un lien, le dernier élément visible de la vue, sans titre ni paragraphe.
  const fac = await p.evaluate(() => {
    const b = document.getElementById('factoryBtn');
    const visible = [...document.querySelectorAll('#settingsView button, #settingsView input, #settingsView select, #settingsView h2, #settingsView p')].filter((e) => e.checkVisibility());
    const muted = getComputedStyle(document.documentElement).getPropertyValue('--err-muted').trim();
    const probe = document.createElement('span'); probe.style.color = muted; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove();
    return { text: b.textContent, link: b.classList.contains('link') && b.classList.contains('erase-link') && !b.classList.contains('danger'), last: visible.at(-1) === b || visible.at(-1) === b.parentElement, color: getComputedStyle(b).color === want, prev: b.parentElement.previousElementSibling.tagName };
  });
  check('usine : lien rouge éteint « Rétablir la configuration d’usine… », tout en bas, sans titre', fac.text === "Rétablir la configuration d'usine…" && fac.link && fac.last && fac.color && fac.prev !== 'H2', JSON.stringify(fac));
  const height = await p.evaluate(() => document.documentElement.scrollHeight);
  check('options (carnet désactivé, popup 284 px) : moins d’un écran et trois quarts (≤ 1 020 px, Raccourcis empilés sous leur libellé)', height <= 1020, String(height));
  await p.close();

  // EN
  await setStore({ removedAgencies: [], customAgencies: [] });
  p = await open('en');
  check('order of blocks (EN)', JSON.stringify(await h2s(p)) === JSON.stringify(['Search', 'Photographers', 'Backup and sharing', 'Agency sites', 'General']), JSON.stringify(await h2s(p)));
  check('EN : factory link “Restore factory settings…”', (await p.textContent('#factoryBtn')) === 'Restore factory settings…');
  await p.close();

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
