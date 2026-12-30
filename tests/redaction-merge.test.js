// Fichier de rédaction : différences et fusion à trois points des agences, dossiers et sélections. Fonctions pures,
// évaluées dans popup.html. Agences et adresses fictives (example.org).
const { launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`);

  const r = await p.evaluate(() => {
    const out = {};
    const ag = (id, url, extra = {}) => ({ id, builtin: false, name: 'Agence ' + id, checked: true, hidden: false, url: `https://${url}.example.org/search?q={q}`, ...extra });
    const M = (local, base, next, part, take = []) => redactionMerge(local, base, next, part, { take: new Set(take) });
    const brief = (res) => ({ ids: res.result.map((x) => x.id), urls: res.result.map((x) => x.url), checked: res.result.map((x) => x.checked), conflicts: res.conflicts.map((c) => [c.id, c.kind]) });

    out.parts = REDACTION_PARTS;

    // ajout
    {
      const A = ag('a', 'one'), B = ag('b', 'two', { checked: false });
      out.ajout = brief(M([A], [A], [A, B], 'agencies'));
    }
    // modif non touchée
    {
      const b = ag('a', 'url1'), l = ag('a', 'url1'), n = ag('a', 'url2');
      out.nonTouchee = brief(M([l], [b], [n], 'agencies'));
    }
    // modif touchée
    {
      const b = ag('a', 'url1'), l = ag('a', 'url3'), n = ag('a', 'url2');
      out.touchee = brief(M([l], [b], [n], 'agencies'));
      out.toucheeTake = brief(M([l], [b], [n], 'agencies', ['a']));
      const c = M([l], [b], [n], 'agencies').conflicts[0];
      out.conflictShape = c && [c.local.url, c.theirs.url];
    }
    // retrait non touché / touché
    {
      const A = ag('a', 'one'), B = ag('b', 'two');
      out.retrait = brief(M([A, B], [A, B], [A], 'agencies'));
      out.retraitTouche = brief(M([A, ag('b', 'mine')], [A, B], [A], 'agencies'));
      out.retraitToucheTake = brief(M([A, ag('b', 'mine')], [A, B], [A], 'agencies', ['b']));
    }
    // case cochée
    {
      const b = ag('a', 'url1', { checked: true }), l = ag('a', 'url1', { checked: false }), n = ag('a', 'url2', { checked: true });
      out.coche = brief(M([l], [b], [n], 'agencies'));
    }
    // même site, première liaison
    {
      const mine = { id: 'c-1', builtin: false, name: 'Photothèque Exemple', checked: false, hidden: false, url: 'https://photos.example.org/search?q={q}' };
      const theirs = { id: 'r-9', builtin: false, name: 'Photothèque Exemple', checked: true, hidden: false, url: 'https://photos.example.org/search?q={q}' };
      const res = M([ag('x', 'other'), mine], null, [theirs], 'agencies');
      out.memeSite = { ...brief(res), renamed: res.renamed, site: sameAgencySite(mine, theirs, {}) };
      // première liaison, même id : non touché, suit la rédaction, garde sa case
      // agence fournie de la rédaction (sans adresse dans le fichier) déjà ajoutée par l'iconographe
      const B0 = AGENCIES[0];
      const copy = { id: 'c-2', builtin: false, name: B0.name, checked: true, hidden: false, url: B0.url };
      const rb = M([copy], null, [{ id: B0.id, builtin: true, name: B0.name, checked: true, hidden: false }], 'agencies');
      out.memeSiteFournie = { ids: rb.result.map((x) => x.id), renamed: rb.renamed, b0: B0.id };
      out.premiere = brief(M([ag('a', 'url1', { checked: false })], null, [ag('a', 'url2')], 'agencies'));
      out.premiereTake = brief(M([ag('a', 'url1', { checked: false })], null, [ag('a', 'url2')], 'agencies', ['a']));
      // agence fournie jamais touchée ici : suit la rédaction sans conflit ; touchée ici (nom) : conflit
      const S = AGENCIES[1];
      const shipped = { id: S.id, builtin: true, checked: true, hidden: false, ...(S.folder ? { folder: S.folder } : {}) };
      const team = { ...shipped, name: 'Nom de la rédaction' };
      out.premiereFournie = brief(M([shipped], null, [team], 'agencies'));
      out.premiereFournieTouchee = brief(M([{ ...shipped, name: 'Mon nom' }], null, [team], 'agencies'));
      // dossier fourni, nom dans l'autre langue : pas un conflit ; dossier renommé ici : conflit
      const F0 = FOLDERS[0];
      out.premiereDossier = brief(M([{ id: F0.id, name: F0.name.en, color: F0.color }], null, [{ id: F0.id, name: 'Actu du jour', color: F0.color }], 'folders'));
      out.premiereDossierTouche = brief(M([{ id: F0.id, name: 'Mon actu', color: F0.color }], null, [{ id: F0.id, name: 'Actu du jour', color: F0.color }], 'folders'));
    }
    // masquer/replier reste personnel
    {
      const f = (id, name, extra = {}) => ({ id, name, ...extra });
      const d = M([f('f1', 'Sport', { collapsed: true, hidden: true })], [f('f1', 'Sport')], [f('f1', 'Sports', { collapsed: false })], 'folders');
      const a = M([ag('a', 'url1', { hidden: true })], [ag('a', 'url1')], [ag('a', 'url2', { hidden: false }), ag('n', 'new', { hidden: true })], 'agencies');
      out.perso2 = { folder: d.result[0], dConf: d.conflicts.length, ag: a.result.map((x) => [x.id, x.hidden, x.url.includes('url2') || x.id === 'n']), aConf: a.conflicts.length };
    }
    // même site après la liaison
    {
      const A = ag('a', 'one');
      const mine = { id: 'c-1', builtin: false, name: 'Photothèque Exemple', checked: false, hidden: true, url: 'https://photos.example.org/search?q={q}' };
      const theirs = { id: 'r-9', builtin: false, name: 'Photothèque Exemple', checked: true, hidden: false, url: 'https://photos.example.org/search?q={q}', login: 'https://photos.example.org/login' };
      const res = M([A, mine], [A], [A, theirs], 'agencies');
      out.memeSiteApres = { ...brief(res), renamed: res.renamed, hidden: res.result[1] && res.result[1].hidden, login: res.result[1] && res.result[1].login };
      const rt = M([A, mine], [A], [A, theirs], 'agencies', ['r-9']);
      out.memeSiteApresTake = { ...brief(rt), renamed: rt.renamed, hidden: rt.result[1] && rt.result[1].hidden, login: rt.result[1] && rt.result[1].login };
      const same = { ...theirs, login: undefined };
      const rs = M([A, mine], [A], [A, same], 'agencies');
      out.memeSiteApresSame = { ...brief(rs), renamed: rs.renamed, hidden: rs.result[1] && rs.result[1].hidden };
      const rn = M([A, { ...mine, name: 'Mon nom à moi' }], null, [A, { ...theirs, login: undefined }], 'agencies');
      out.memeSitePremiereNom = { ...brief(rn), renamed: rn.renamed, name: rn.result[1] && rn.result[1].name, local: rn.conflicts[0] && rn.conflicts[0].local.name };
    }
    // ajout personnel
    {
      const A = ag('a', 'one'), P = ag('p', 'perso', { checked: false });
      const res = M([A, P], [A], [A], 'agencies');
      out.perso = { ...brief(res), same: JSON.stringify(res.result[1]) === JSON.stringify(P) };
    }
    // ordre : l'ajout se place après son voisin précédent dans next
    {
      const A = ag('a', 'one'), B = ag('b', 'two'), C = ag('c', 'three');
      out.ordre = brief(M([C, A], [A, C], [A, B, C], 'agencies')).ids;
    }
    // dossiers et sélections
    {
      const f = (id, name, extra = {}) => ({ id, name, ...extra });
      out.dossierNonTouche = brief(M([f('f1', 'Sport')], [f('f1', 'Sport')], [f('f1', 'Sports')], 'folders'));
      const d = M([f('f1', 'Mes sports')], [f('f1', 'Sport')], [f('f1', 'Sports')], 'folders');
      out.dossierTouche = { ...brief(d), name: d.result[0].name };
      const s = (id, name, agencies) => ({ id, name, agencies });
      const s1 = M([s('s1', 'Matin', ['b', 'a'])], [s('s1', 'Matin', ['a', 'b'])], [s('s1', 'Le matin', ['a', 'b'])], 'selections');
      out.selNonTouchee = { ...brief(s1), name: s1.result[0].name };
      const s2 = M([s('s1', 'Mon matin', ['a', 'b'])], [s('s1', 'Matin', ['a', 'b'])], [s('s1', 'Le matin', ['a', 'b'])], 'selections');
      out.selTouchee = { ...brief(s2), name: s2.result[0].name };
    }
    // diff : exemple du bandeau (+3, −1, 2 modifiées)
    {
      const base = [ag('a', 'a'), ag('b', 'b'), ag('c', 'c'), ag('d', 'd')];
      const next = [ag('a', 'a2'), ag('b', 'b', { checked: false }), ag('c', 'c', { name: 'Autre nom' }), ag('e', 'e'), ag('f', 'f'), ag('g', 'g')];
      const d = redactionDiff(base, next, 'agencies');
      out.diff = [d.added.length, d.removed.length, d.changed.length, d.removed[0].id, d.changed.map((x) => x.id).join()];
      const d0 = redactionDiff(null, next, 'agencies');
      out.diffFirst = [d0.added.length, d0.removed.length, d0.changed.length];
    }
    // réglages
    {
      const base = { language: 'fr', options: { a: 1 }, undoSeconds: 5 };
      const next = { language: 'en', options: { a: 1 }, undoSeconds: 8 };
      out.settingsDiff = redactionDiff(base, next, 'settings').changed;
      out.settingsFirst = redactionDiff(null, next, 'settings').changed.length;
      out.settingsMerge = redactionMerge({ language: 'fr', options: { b: 2 }, tabGroups: { x: 1 } }, base, { language: 'en', undoSeconds: 8 }, 'settings', { take: new Set() });
    }
    return out;
  });

  const J = JSON.stringify;
  check('parties', J(r.parts) === '["agencies","folders","selections","settings"]', J(r.parts));
  check('ajout : ajoutée avec son checked', J(r.ajout.ids) === '["a","b"]' && J(r.ajout.checked) === '[true,false]' && !r.ajout.conflicts.length, J(r.ajout));
  check('modif non touchée : suit la rédaction', J(r.nonTouchee.urls) === J(['https://url2.example.org/search?q={q}']) && !r.nonTouchee.conflicts.length, J(r.nonTouchee));
  check('modif touchée : garde la sienne, 1 conflit changed', J(r.touchee.urls) === J(['https://url3.example.org/search?q={q}']) && J(r.touchee.conflicts) === '[["a","changed"]]', J(r.touchee));
  check('modif touchée : conflit avec local et theirs', r.conflictShape && r.conflictShape[0].includes('url3') && r.conflictShape[1].includes('url2'), J(r.conflictShape));
  check('modif touchée, reprise (take)', J(r.toucheeTake.urls) === J(['https://url2.example.org/search?q={q}']) && !r.toucheeTake.conflicts.length, J(r.toucheeTake));
  check('retrait non touché : retiré', J(r.retrait.ids) === '["a"]' && !r.retrait.conflicts.length, J(r.retrait));
  check('retrait touché : gardé, 1 conflit removed', J(r.retraitTouche.ids) === '["a","b"]' && J(r.retraitTouche.conflicts) === '[["b","removed"]]', J(r.retraitTouche));
  check('retrait touché, repris (take) : retiré', J(r.retraitToucheTake.ids) === '["a"]' && !r.retraitToucheTake.conflicts.length, J(r.retraitToucheTake));
  check('case cochée : suit next, garde checked:false, sans conflit', r.coche.urls[0].includes('url2') && r.coche.checked[0] === false && !r.coche.conflicts.length, J(r.coche));
  check('même site : une seule agence, id de la rédaction', r.memeSite.site && J(r.memeSite.ids) === '["x","r-9"]' && J(r.memeSite.renamed) === '{"c-1":"r-9"}' && r.memeSite.checked[1] === false && !r.memeSite.conflicts.length, J(r.memeSite));
  check('même site : agence fournie sans adresse dans le fichier', J(r.memeSiteFournie.ids) === J([r.memeSiteFournie.b0]) && r.memeSiteFournie.renamed['c-2'] === r.memeSiteFournie.b0, J(r.memeSiteFournie));
  check('première liaison, même id, agence touchée ici : la sienne reste, avec un conflit (relier ne remplace rien en silence)', r.premiere.urls[0].includes('url1') && r.premiere.checked[0] === false && JSON.stringify(r.premiere.conflicts) === '[["a","changed"]]', J(r.premiere));
  check('première liaison, conflit repris (take) : version de la rédaction, case gardée', r.premiereTake.urls[0].includes('url2') && r.premiereTake.checked[0] === false && !r.premiereTake.conflicts.length, J(r.premiereTake));
  check('première liaison, agence fournie jamais touchée : suit la rédaction sans conflit', !r.premiereFournie.conflicts.length, J(r.premiereFournie));
  check('première liaison, agence fournie renommée ici : conflit', J(r.premiereFournieTouchee.conflicts).includes('changed'), J(r.premiereFournieTouchee));
  check('première liaison, dossier fourni (autre langue) : pas de conflit ; renommé ici : conflit', !r.premiereDossier.conflicts.length && r.premiereDossierTouche.conflicts.length === 1, J([r.premiereDossier, r.premiereDossierTouche]));
  check('masquer/replier reste personnel', r.perso2.folder.name === 'Sports' && r.perso2.folder.collapsed === true && r.perso2.folder.hidden === true && !r.perso2.dConf && J(r.perso2.ag) === '[["a",true,true],["n",true,true]]' && !r.perso2.aConf, J(r.perso2));
  check('même site après la liaison, champs différents : la version locale reste sous l’id de la rédaction, conflit changed', J(r.memeSiteApres.ids) === '["a","r-9"]' && J(r.memeSiteApres.renamed) === '{"c-1":"r-9"}' && r.memeSiteApres.checked[1] === false && r.memeSiteApres.hidden === true && r.memeSiteApres.login === undefined && J(r.memeSiteApres.conflicts) === '[["r-9","changed"]]', J(r.memeSiteApres));
  check('même site après la liaison, conflit repris (take) : version de la rédaction, état personnel gardé', J(r.memeSiteApresTake.ids) === '["a","r-9"]' && J(r.memeSiteApresTake.renamed) === '{"c-1":"r-9"}' && r.memeSiteApresTake.checked[1] === false && r.memeSiteApresTake.hidden === true && r.memeSiteApresTake.login === 'https://photos.example.org/login' && !r.memeSiteApresTake.conflicts.length, J(r.memeSiteApresTake));
  check('même site après la liaison, mêmes champs : aucun conflit', J(r.memeSiteApresSame.ids) === '["a","r-9"]' && J(r.memeSiteApresSame.renamed) === '{"c-1":"r-9"}' && r.memeSiteApresSame.hidden === true && !r.memeSiteApresSame.conflicts.length, J(r.memeSiteApresSame));
  check('même site à la première liaison, nom différent : nom d’ici gardé, conflit', J(r.memeSitePremiereNom.ids) === '["a","r-9"]' && r.memeSitePremiereNom.name === 'Mon nom à moi' && r.memeSitePremiereNom.local === 'Mon nom à moi' && J(r.memeSitePremiereNom.conflicts) === '[["r-9","changed"]]', J(r.memeSitePremiereNom));
  check('ajout personnel : gardé tel quel', J(r.perso.ids) === '["a","p"]' && r.perso.same && !r.perso.conflicts.length, J(r.perso));
  check('ordre : ordre local, ajout après son voisin', J(r.ordre) === '["c","a","b"]', J(r.ordre));
  check('dossiers : renommage non touché appliqué', r.dossierNonTouche.conflicts.length === 0, J(r.dossierNonTouche));
  check('dossiers : renommage touché en conflit', r.dossierTouche.name === 'Mes sports' && J(r.dossierTouche.conflicts) === '[["f1","changed"]]', J(r.dossierTouche));
  check('sélections : renommage non touché appliqué (ordre des agences ignoré)', r.selNonTouchee.name === 'Le matin' && !r.selNonTouchee.conflicts.length, J(r.selNonTouchee));
  check('sélections : renommage touché en conflit', r.selTouchee.name === 'Mon matin' && J(r.selTouchee.conflicts) === '[["s1","changed"]]', J(r.selTouchee));
  check('diff : +3, −1, 2 modifiées (case cochée ignorée)', J(r.diff) === '[3,1,2,"d","a,c"]', J(r.diff));
  check('diff : première liaison, tout est ajouté', J(r.diffFirst) === '[6,0,0]', J(r.diffFirst));
  check('réglages : clés changées', J(r.settingsDiff) === '["language","undoSeconds"]' && r.settingsFirst === 3, J(r.settingsDiff));
  check('réglages : clés fournies remplacées, les autres gardées', J(r.settingsMerge.result) === J({ language: 'en', options: { b: 2 }, tabGroups: { x: 1 }, undoSeconds: 8 }) && !r.settingsMerge.conflicts.length, J(r.settingsMerge));
  check('aucune erreur de page', !errs.length, J(errs));
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
