// Agence ajoutée à la main qui est aussi une agence fournie : rattachée à celle-ci
// (réglages en modification, « Rétablir l'original »), à l'arrivée de l'agence fournie
// et, une fois, pour celles mises de côté par la 3.11.4.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const QW = { id: 'custom-qwant0001', name: 'Qwant Image 🇫🇷', url: 'https://www.qwant.com/?client=x&t=images&q={q}' };
  const NF = { id: 'custom-netflix01', name: 'Netflix', url: 'https://media.netflix.com/fr/search?term={q}' };
  const GP = { id: 'custom-greenpe01', name: 'Greenpeace', url: 'https://media.greenpeace.org/CS.aspx?VP3=DamView', fill: { input: '#a4\\.1\\.6\\.11\\.2\\.2\\:MainAutoComp', submit: 'a[aria-label="Search button"]' } };
  const MINE = { id: 'custom-mine0001', name: 'Ma photothèque', url: 'https://photos.example.net/s?q={q}' };
  const base = { lang: 'fr', tabGroupsOffer: 'done', shippedFoldersDone: true,
    agencyFolders: [{ id: 'tp-actu', name: 'Actualité', color: 'blue' }, { id: 'f-presse', name: 'Service Presse', color: 'red' }, { id: 'f-mot', name: 'Moteurs', color: 'gray' }],
    selections: [{ id: 's1', name: 'Matin', agencies: ['afp', QW.id, NF.id] }] };
  const run = (extra) => p.evaluate(async (extra) => { LANG = 'fr'; await chrome.storage.local.clear(); await chrome.storage.local.set(extra); await applyNewAgencyDefaults(); return { st: await chrome.storage.local.get(null), all: (await loadAgencies()).all }; }, extra);

  // A. Mise à jour 3.11.3 → maintenant : les agences fournies arrivent, l'utilisateur a les siennes.
  const newIds = await p.evaluate(() => AGENCIES.filter((a) => ['tp-presse', 'tp-moteurs'].includes(a.folder) || a.id === 'connected-archives').map((a) => a.id));
  const seen = (await p.evaluate(() => AGENCIES.map((a) => a.id))).filter((x) => !newIds.includes(x));
  let { st, all } = await run({ ...base, seenAgencies: seen, customAgencies: [QW, NF, GP, MINE], checkedAgencies: ['afp', QW.id, GP.id],
    agencyOrder: ['afp', NF.id, QW.id, GP.id, MINE.id], agencyFolderOf: { [NF.id]: 'f-presse', [GP.id]: 'f-presse', [QW.id]: 'f-mot' }, hiddenAgencies: [NF.id] });
  check('A. agences ajoutées rattachées, la sienne gardée', st.customAgencies.map((c) => c.id).join() === MINE.id, JSON.stringify(st.customAgencies.map((c) => c.id)));
  check('A. pas mises de côté', !['qwant-images', 'netflix', 'greenpeace'].some((x) => st.removedAgencies.includes(x)), JSON.stringify(st.removedAgencies));
  const qw = all.find((a) => a.id === 'qwant-images'), nf = all.find((a) => a.id === 'netflix'), gp = all.find((a) => a.id === 'greenpeace');
  check('A. Qwant : ses réglages (nom, adresse), modifiée', qw && qw.name === QW.name && qw.url === QW.url && qw.modified, JSON.stringify(qw));
  check('A. Netflix identique : agence fournie telle quelle', nf && !nf.modified && !st.agencyOverrides.netflix, JSON.stringify(st.agencyOverrides.netflix));
  check('A. Greenpeace : son repérage gardé', gp && gp.modified && gp.fill.submit === GP.fill.submit, JSON.stringify(gp && gp.fill));
  check('A. cases, ordre, dossier, masquage, sélection suivent', st.checkedAgencies.includes('qwant-images') && st.checkedAgencies.includes('greenpeace') && !st.checkedAgencies.includes(QW.id)
    && st.agencyOrder.slice(0, 4).join() === 'afp,netflix,qwant-images,greenpeace' && st.agencyFolderOf.netflix === 'f-presse' && st.agencyFolderOf['qwant-images'] === 'f-mot'
    && st.hiddenAgencies.includes('netflix') && st.selections[0].agencies.join() === 'afp,qwant-images,netflix', JSON.stringify({ c: st.checkedAgencies, o: st.agencyOrder.slice(0, 6), f: st.agencyFolderOf, h: st.hiddenAgencies, s: st.selections }));
  check('A. pas de pastille Nouveau ni Mise à jour sur les siennes', !st.newAgencies.qwant && !st.newAgencies['qwant-images'] && !st.newAgencies.netflix && st.newAgencies['bing-images'] > 0
    && await p.evaluate(([qw, s]) => pendingUpdate(qw, s) === null, [qw, st.overrideSeen]) && st.overrideSeen['qwant-images'], JSON.stringify(st.newAgencies));
  check('A. bouton Rétablir l’original (agence fournie modifiée)', await p.evaluate(() => ORIGINAL_BY_ID.has('qwant-images')));
  check('A. Bing (pas de version à lui) : livrée, rangée dans le dossier livré', all.some((a) => a.id === 'bing-images'));

  // B. Utilisateur déjà en 3.11.4 : agences fournies mises de côté à cause des siennes.
  ({ st, all } = await run({ ...base, seenAgencies: await p.evaluate(() => AGENCIES.map((a) => a.id)), seenFolders: await p.evaluate(() => FOLDERS.map((f) => f.id)),
    customAgencies: [QW, NF], removedAgencies: ['qwant-images', 'netflix', 'afp-forum'], checkedAgencies: [QW.id], agencyOrder: [QW.id, NF.id, 'afp'] }));
  check('B. rattachées une fois à l’ouverture', !st.customAgencies.length && st.removedAgencies.join() === 'afp-forum' && st.checkedAgencies.join() === 'qwant-images' && st.agencyOrder.slice(0, 3).join() === 'qwant-images,netflix,afp' && st.twinsAdopted === true,
    JSON.stringify({ c: st.customAgencies, r: st.removedAgencies, k: st.checkedAgencies }));
  // … et pas recommencé : supprimer puis rajouter à la main reste son choix.
  ({ st } = await run({ ...base, twinsAdopted: true, seenAgencies: await p.evaluate(() => AGENCIES.map((a) => a.id)), seenFolders: await p.evaluate(() => FOLDERS.map((f) => f.id)),
    customAgencies: [QW], removedAgencies: ['qwant-images'] }));
  check('B. une seule fois', st.customAgencies.length === 1 && st.removedAgencies.includes('qwant-images'));

  // C. « Rétablir l'original » sur une agence rattachée : réglages livrés.
  await run({ ...base, seenAgencies: seen, customAgencies: [QW] });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  const restored = await p.evaluate(async () => { const a = (await loadAgencies()).all.find((x) => x.id === 'qwant-images'); showEditor(a); await new Promise((r) => setTimeout(r, 300)); const vis = !document.getElementById('resetAgency').hidden; document.getElementById('resetAgency').click(); await new Promise((r) => setTimeout(r, 600)); const b = (await loadAgencies()).all.find((x) => x.id === 'qwant-images'); return { vis, name: b.name, url: b.url, modified: !!b.modified }; });
  check('C. Rétablir l’original : nom et adresse livrés', restored.vis && restored.name === 'Qwant Images (FR)' && !restored.modified, JSON.stringify(restored));
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
