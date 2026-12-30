// Carnet de la rédaction dans l'interface du carnet : fenêtre « Collez le code d'invitation… » quand aucune clé de
// lecture n'est là (carnet activé plus tard, clé plus en session) ou quand la rédaction a changé son code, marqueur
// « Rédaction », Modifier qui crée la version personnelle (« votre version »), mise à jour de la rédaction et
// comparaison, application au déverrouillage avec la clé gardée ou en session, liens proposés pour les doublons,
// « Retirer les fiches de la rédaction » dans les Réglages. Données fictives. Capture (CARNET_SHOTS=<dossier>) : la
// fenêtre du code.
const { check, PNG, launch, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const SHOTS = process.env.CARNET_SHOTS || '';
const PASS = 'phrase du carnet assez longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 }, ...(SHOTS ? { deviceScaleFactor: 2 } : {}) });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetLockMinutes: 240, redactionEnabled: true })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const local = () => sw.evaluate(() => chrome.storage.local.get(null));
  // Une attente n'existe que sur un poste relié (redactionTrust de la même rédaction) : la confiance est posée avec elle si
  // aucune ne l'est encore (applyRedaction refuse une attente sans confiance : poste délié).
  const setPending = (pd) => sw.evaluate((v) => chrome.storage.local.get('redactionTrust').then((d) => chrome.storage.local.set({ redactionPendingCarnet: v,
    ...(d.redactionTrust || !v || typeof v.newsroomId !== 'string' ? {} : { redactionTrust: { newsroomId: v.newsroomId, name: 'Rédaction test', keys: [], revoked: [], lastVersion: 0, mode: 'linked' } }) })), pd);
  const rowOf = (name) => p.locator('#people li[data-id]', { hasText: name });
  const unlock = async () => {
    await p.waitForSelector('#lockView:not([hidden])', T);
    await p.fill('#pass1', PASS);
    await p.click('#lockGo');
  };

  // Fiches de la rédaction (fictives), scellées en v3 avec la clé de lecture du code ; trois fiches personnelles, dont
  // deux doublons. CODE : le code d'invitation ; sessionKey() pose la clé en session, comme un code collé dans les
  // Options. CODE2 : le nouveau code après « Changer le code d'invitation » (autre clé de lecture).
  const v1 = await ev(async () => {
    const R1 = { id: 'R1', rev: 1, firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org', phone: '+33639980010', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] };
    const R2 = { id: 'R2', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' };
    const R3 = { id: 'R3', rev: 1, firstName: 'Chloé', lastName: 'Bérangier', email: 'chloe.berangier@example.org', notes: 'Sport' };
    const key = redactionNewReadKey(), key2 = redactionNewReadKey();
    const seal = (people) => redactionSealBook({ people }, key);
    const nr = { id: 'nr-test', name: 'Service photo — Exemple' }, fp = 'ABCD-EFGH-JKMN-PQRS';
    window.__codes = { CODE: redactionInviteEncode({ newsroom: nr, fp, readKey: key }), CODE2: redactionInviteEncode({ newsroom: nr, fp, readKey: key2 }),
      OTHER: redactionInviteEncode({ newsroom: { id: 'nr-autre', name: 'Autre rédaction' }, fp, readKey: key }) };
    window.__changed = await redactionSealBook({ people: [{ ...R1, rev: 2, notes: 'Nouvelle notice de la rédaction' }, { ...R2, rev: 2, notes: 'Code changé' }, R3] }, key2);
    window.__sess = { newsroomId: 'nr-test', keyId: await redactionReadKeyId(key), keyRaw: toB64url(key) };
    window.__v2 = { newsroomId: 'nr-test', version: 2, envelope: await seal([{ ...R1, rev: 2, notes: 'Nouvelle notice de la rédaction' }, R2, R3]) };
    return { newsroomId: 'nr-test', version: 1, envelope: await seal([R1, R2, R3]) };
  });
  const v2 = await ev(() => window.__v2);
  const SESS = await ev(() => window.__sess); // gardés ici : la page est rechargée
  const { CODE, CODE2, OTHER } = await ev(() => window.__codes);
  const changedEnv = await ev(() => window.__changed);
  const sessionKey = () => sw.evaluate((v) => chrome.storage.session.set({ redactionReadKey: v }), SESS);
  const sessionEntry = () => sw.evaluate(() => chrome.storage.session.get('redactionReadKey').then((x) => x.redactionReadKey));
  await ev(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe@example.org' });
    await Carnet.save({ firstName: 'Claire', lastName: 'Roussel', email: 'chloe.berangier@example.org' });
    await Carnet.save({ firstName: 'Didier', lastName: 'Moreau', phone: '06 39 98 00 11' });
    Carnet.lock();
  }, PASS);
  await setPending(v1);
  await p.reload();

  // Carnet activé plus tard, clé plus en session (Chrome fermé entre-temps) : la fenêtre du code s'ouvre au
  // déverrouillage. « Plus tard » : l'attente reste, pas redemandée avant le prochain déverrouillage.
  await unlock();
  await p.waitForSelector('#redCodeDialog[open]', T);
  check('sans clé : « Recevoir les fiches de la rédaction », « Pour recevoir les fiches, collez à nouveau le code d’invitation… », bouton « Recevoir les fiches »', (await p.textContent('#rkText')) === "Pour recevoir les fiches, collez à nouveau le code d'invitation (dans le message de l'admin)." && (await p.textContent('#rkTitle')) === 'Recevoir les fiches de la rédaction'
    && (await p.textContent('#rkGo')) === 'Recevoir les fiches' && (await p.evaluate(() => document.activeElement.id)) === 'rkCode' && !/empreinte|clé|phrase/i.test(await p.textContent('#redCodeDialog')), await p.textContent('#redCodeDialog'));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/9-carnet-code.png` });
  await p.click('#rkLater');
  await p.waitForSelector('#redCodeDialog', { state: 'hidden', ...T });
  await p.waitForTimeout(400);
  check('« Plus tard » : l’attente reste, la fenêtre ne revient pas tout de suite', (await local()).redactionPendingCarnet?.version === 1 && !(await p.isVisible('#redCodeDialog')));
  await p.click('#lockNow');
  await unlock();
  await p.waitForSelector('#redCodeDialog[open]', T);
  check('« Plus tard » : redemandé au déverrouillage suivant', await p.isVisible('#redCodeDialog') && (await local()).redactionPendingCarnet?.version === 1);
  // Code abîmé, code d'une autre rédaction : message, rien n'est appliqué, la fenêtre reste.
  await p.fill('#rkCode', CODE.slice(0, -5));
  await p.click('#rkGo');
  await p.waitForFunction(() => document.getElementById('rkMsg').textContent !== '', null, T);
  check('code abîmé : message de format, rien d’appliqué', (await p.textContent('#rkMsg')) === "Code incomplet. Recopiez-le en entier depuis le message."
    && !(await ev(() => Carnet.list())).some((x) => x.redaction), await p.textContent('#rkMsg'));
  await p.fill('#rkCode', OTHER);
  await p.click('#rkGo');
  await p.waitForFunction(() => /ne correspond pas/.test(document.getElementById('rkMsg').textContent), null, T);
  check('code d’une autre rédaction : refusé, rien d’appliqué', (await p.textContent('#rkMsg')) === "Ce code ne correspond pas aux fiches de votre rédaction. Rien n'a changé."
    && !(await ev(() => Carnet.list())).some((x) => x.redaction) && (await local()).redactionPendingCarnet?.version === 1, await p.textContent('#rkMsg'));
  // Le bon code : appliqué, la clé gardée dans le carnet chiffré (jamais en clair, rien en session).
  await p.fill('#rkCode', CODE);
  await p.click('#rkGo');
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  await p.waitForSelector('#redCodeDialog', { state: 'hidden', ...T });
  check('le bon code : appliqué (3 fiches), fenêtre fermée', (await ev(() => Carnet.list())).filter((x) => x.redaction).length === 3);
  check('le bon code : rien en session, la clé n’est pas en clair dans le stockage', (await sessionEntry()) === undefined
    && !JSON.stringify(await local()).includes(SESS.keyRaw));

  // Liens proposés : deux doublons, avec les différences.
  await p.waitForSelector('#redLinksDialog[open]', T);
  const items = p.locator('#rlList > li');
  check('liens proposés : le titre', /Ces fiches semblent déjà dans votre carnet/.test(await p.textContent('#redLinksDialog')));
  check('liens proposés : deux propositions', (await items.count()) === 2, String(await items.count()));
  const roussel = items.filter({ hasText: 'Roussel' });
  const rTxt = await roussel.textContent();
  check('liens proposés : les différences (prénom Claire / Chloé)', /Prénom/.test(rTxt) && /Claire/.test(rTxt) && /Chloé/.test(rTxt), rTxt);
  const moreau = items.filter({ hasText: 'Moreau' });
  await moreau.getByRole('button', { name: 'Ce n\'est pas la même personne' }).click();
  await p.waitForFunction(() => document.querySelectorAll('#rlList > li').length === 1, null, T);
  await roussel.getByRole('button', { name: 'Lier les deux fiches' }).click();
  await p.waitForSelector('#redLinksDialog', { state: 'hidden', ...T });
  check('ce n’est pas la même personne : deux lignes (Moreau, Vasseur)', (await rowOf('Moreau').count()) === 1 && (await rowOf('Vasseur').count()) === 1);
  check('ce n’est pas la même personne : plus reproposé', (await ev(() => Carnet.redactionMatches())).length === 0);
  check('lier : une seule ligne Roussel, « liée à la rédaction » (pas « votre version »), Bérangier masquée', (await rowOf('Roussel').count()) === 1 && (await rowOf('Bérangier').count()) === 0
    && (await rowOf('Roussel').locator('.red-mark').textContent()) === 'Liée à la rédaction'
    && /La rédaction a d'autres informations · Comparer/.test(await rowOf('Roussel').textContent()) && (await rowOf('Roussel').locator('.red-revert').count()) === 0);

  // Marqueur : sur une fiche de la rédaction, pas sur une fiche personnelle.
  check('marqueur : la fiche de la rédaction a le badge « Rédaction »', (await rowOf('Quillevere').locator('.red-mark').count()) === 1 && /Rédaction/.test(await rowOf('Quillevere').locator('.red-mark').textContent()));
  check('marqueur : une fiche personnelle non', (await rowOf('Laurentin').locator('.red-mark, .red-mine').count()) === 0);

  // Modifier puis Annuler : rien n'est créé.
  await rowOf('Vasseur').locator('.edit').click();
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.click('#pfCancel');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  await p.waitForFunction(() => !Carnet.list().some((x) => x.origin && x.origin.id === 'R2'), null, T);
  check('modifier puis annuler : la fiche de la rédaction reste, sans copie', (await rowOf('Vasseur').locator('.red-mark').count()) === 1);

  // Modifier crée la copie : une seule ligne, « votre version ».
  await rowOf('Quillevere').locator('.edit').click();
  await p.waitForSelector('#personForm:not([hidden])', T);
  check('modifier : le formulaire reprend la fiche', (await p.inputValue('#pfLast')) === 'Quillevere' && (await p.inputValue('#pfEmail')) === 'ana.q@example.org');
  await p.fill('#pfNotes', 'Mes notes');
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const q = rowOf('Quillevere');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 5, null, T);
  check('modifier crée la copie : une seule ligne pour ce photographe', (await q.count()) === 1, String(await q.count()));
  check('modifier crée la copie : la pastille « Votre version » (pas « Rédaction »)', (await q.locator('.red-mark').textContent()) === 'Votre version');
  const mine = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Quillevere');
  check('modifier crée la copie : notes enregistrées, origin R1', mine.notes === 'Mes notes' && mine.origin && mine.origin.id === 'R1' && !mine.redaction, JSON.stringify(mine));

  // Mise à jour visible : une version arrivée pendant que le carnet est ouvert s'applique (clé gardée, sans phrase).
  await setPending(v2);
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  await p.waitForFunction(() => /La rédaction a mis à jour cette fiche/.test([...document.querySelectorAll('#people li[data-id]')].find((l) => /Quillevere/.test(l.textContent))?.textContent || ''), null, T);
  check('mise à jour visible : redactionUpdates non vide, le texte est sur la fiche', (await ev(() => Carnet.redactionUpdates())).length === 1);
  await q.getByRole('button', { name: /^Comparer/ }).click();
  await p.waitForSelector('#redCompareDialog[open]', T);
  const cmp = await p.textContent('#redCompareDialog');
  check('comparer : les deux versions (notes)', /Mes notes/.test(cmp) && /Nouvelle notice de la rédaction/.test(cmp), cmp);
  await p.click('#rcKeep');
  await p.waitForSelector('#redCompareDialog', { state: 'hidden', ...T });
  await p.waitForFunction(() => !/La rédaction a mis à jour/.test(document.querySelector('#people').textContent), null, T);
  check('garder la mienne : le texte de mise à jour disparaît', (await ev(() => Carnet.redactionUpdates())).length === 0 && /Votre version/.test(await q.textContent()));
  check('garder la mienne : mes notes restent', (await ev(() => Carnet.list())).find((x) => x.lastName === 'Quillevere').notes === 'Mes notes');

  // Retour à la version de la rédaction : la copie propose « Revenir… », la fiche liée « Utiliser… ».
  const r = rowOf('Roussel');
  check('un seul verbe : la copie propose « Prendre la version de la rédaction » ; la fiche liée, qui diffère, « La rédaction a d’autres informations · Comparer »',
    (await q.locator('.red-revert button').textContent()) === 'Prendre la version de la rédaction' && (await r.locator('.red-revert').count()) === 0
    && (await r.locator('.red-update').textContent()) === "La rédaction a d'autres informations · Comparer… ×");
  check('fiche de la rédaction et fiche personnelle : rien à reprendre', (await rowOf('Vasseur').locator('.red-revert').count()) === 0 && (await rowOf('Laurentin').locator('.red-revert').count()) === 0);
  await r.getByRole('button', { name: /^Comparer avec la fiche de la rédaction/ }).click();
  await p.waitForSelector('#redCompareDialog[open]', T);
  check('fiche liée : Comparer ouvre la comparaison, « Prendre la version de la rédaction » y dit que la fiche et ses notes partent', await p.isVisible('#rcLinkedNote')
    && /Claire/.test(await p.textContent('#redCompareDialog')) && /Chloé/.test(await p.textContent('#redCompareDialog')), await p.textContent('#redCompareDialog'));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/6-carnet-prendre.png` });
  await p.keyboard.press('Escape');
  await p.waitForSelector('#redCompareDialog', { state: 'hidden', ...T });
  await q.locator('.red-revert button').click();
  await p.waitForSelector('#redRevertDialog[open]', T);
  check('copie : même verbe, « Vos modifications seront remplacées. »', (await p.textContent('#rvText')) === 'Vos modifications seront remplacées.' && (await p.textContent('#rvTitle')) === 'Prendre la version de la rédaction ?');
  await p.click('#rvCancel');
  await p.waitForSelector('#redRevertDialog', { state: 'hidden', ...T });
  check('annulé : la fiche liée reste', (await r.count()) === 1 && (await ev(() => Carnet.list())).some((x) => x.lastName === 'Roussel'));

  // Mise à jour datée (revAt), au-dessus des actions ; « Comparer » ouvre la comparaison.
  await setPending(await ev(async (sess) => {
    const key = fromB64url(sess.keyRaw);
    const revAt = new Date(2026, 2, 12, 12).getTime();
    return { newsroomId: 'nr-test', version: 20, envelope: await redactionSealBook({ people: [{ id: 'R1', rev: 3, revAt, firstName: 'Ana', lastName: 'Quillevere', notes: 'Notice du 12 mars' },
      { id: 'R2', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' }, { id: 'R3', rev: 1, firstName: 'Chloé', lastName: 'Bérangier', email: 'chloe.berangier@example.org', notes: 'Sport' }] }, key) };
  }, SESS));
  await q.locator('.red-update').waitFor(T);
  const day12 = new Date().getFullYear() === 2026 ? '12 mars' : '12 mars 2026'; // l'année s'ajoute hors de l'année en cours
  check('mise à jour datée (« 12 mars », la forme commune), avec « Comparer »', (await q.locator('.red-update').textContent()) === `La rédaction a mis à jour cette fiche le ${day12} · Comparer…`, await q.locator('.red-update').textContent());
  check('mise à jour : au-dessus des actions', await q.evaluate((li) => li.querySelector('.red-update').getBoundingClientRect().bottom <= li.querySelector('.card-acts').getBoundingClientRect().top));
  if (SHOTS) { await q.locator('.who').click(); await p.waitForTimeout(600); await p.screenshot({ path: `${SHOTS}/10-revenir.png` }); }
  await q.getByRole('button', { name: /^Comparer/ }).click();
  await p.waitForSelector('#redCompareDialog[open]', T);
  const cmpText = await p.textContent('#redCompareDialog');
  check('Comparer : la comparaison s’ouvre ; « Garder la mienne » / « Prendre celle de la rédaction », sans Annuler, une ligne sous le tableau', /Notice du 12 mars/.test(cmpText)
    && JSON.stringify(await p.$$eval('#redCompareDialog .acts button', (bs) => bs.map((b) => b.textContent))) === JSON.stringify(['Garder ma version', 'Prendre la version de la rédaction'])
    && /Seules les lignes cochées sont reprises\s; vos notes restent tant que leur ligne n'est pas cochée/.test(await p.textContent('#rcKeepNote')) && !(await p.isVisible('#rcLinkedNote')), cmpText);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/7-comparaison.png` });
  await p.keyboard.press('Escape');
  await p.waitForSelector('#redCompareDialog', { state: 'hidden', ...T });
  check('Échap ferme la comparaison sans rien choisir', (await ev(() => Carnet.redactionUpdates())).length === 1);
  // La rédaction change la fiche dans un autre onglet pendant la comparaison : elle se ferme, la révision n'est pas vue.
  const other = await ctx.newPage(); other.on('pageerror', (e) => errs.push(e.message));
  await other.goto(`chrome-extension://${id}/carnet.html`);
  await other.waitForSelector('#bookView', { state: 'visible', ...T });
  await q.getByRole('button', { name: /^Comparer/ }).click();
  await p.waitForSelector('#redCompareDialog[open]', T);
  await other.evaluate(async (sess) => {
    await Carnet.applyRedaction({ newsroomId: 'nr-test', version: 21, envelope: await redactionSealBook({ people: [
      { id: 'R1', rev: 4, revAt: new Date(2026, 2, 12, 12).getTime(), firstName: 'Ana', lastName: 'Quillevere', notes: 'Notice du 12 mars' },
      { id: 'R2', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' }, { id: 'R3', rev: 1, firstName: 'Chloé', lastName: 'Bérangier', email: 'chloe.berangier@example.org', notes: 'Sport' }] }, fromB64url(sess.keyRaw)) });
  }, SESS);
  await p.waitForSelector('#redCompareDialog', { state: 'hidden', ...T }).catch(() => {});
  check('comparaison : fiche de la rédaction changée ailleurs, la fenêtre se ferme et le dit', !(await p.isVisible('#redCompareDialog'))
    && /comparez-les de nouveau/.test(await p.textContent('#bookMsg')) && (await ev(() => Carnet.redactionUpdates())).length === 1, await p.textContent('#bookMsg'));
  await other.close();
  // Prendre la version de la rédaction garde mes notes : une case par ligne, cochée sauf les Notes ; seules les lignes
  // cochées sont reprises (ici l'adresse), la fiche reste la mienne avec ses notes.
  await setPending(await ev(async (sess) => ({ newsroomId: 'nr-test', version: 22, envelope: await redactionSealBook({ people: [
    { id: 'R1', rev: 5, revAt: new Date(2026, 2, 14, 12).getTime(), firstName: 'Ana', lastName: 'Quillevere', email: 'ana.nouvelle@example.org', notes: 'Notice du 12 mars' },
    { id: 'R2', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' }, { id: 'R3', rev: 1, firstName: 'Chloé', lastName: 'Bérangier', email: 'chloe.berangier@example.org', notes: 'Sport' }] }, fromB64url(sess.keyRaw)) }), SESS));
  await p.waitForFunction(() => /14 mars/.test(document.querySelector('#people').textContent), null, T);
  await q.getByRole('button', { name: /^Comparer/ }).click();
  await p.waitForSelector('#redCompareDialog[open]', T);
  const picks = await p.$$eval('#rcBody input[data-f]', (bs) => bs.map((b) => [b.dataset.f, b.checked]));
  check('9. comparer : une case par ligne, cochée sauf les notes', picks.some(([f]) => f === 'email') && picks.every(([f, on]) => on === (f !== 'notes')) && picks.some(([f]) => f === 'notes'), JSON.stringify(picks));
  await p.click('#rcTake');
  await p.waitForSelector('#redCompareDialog', { state: 'hidden', ...T });
  const mineNow = (await ev(() => Carnet.list())).filter((x) => x.lastName === 'Quillevere');
  check('9. prendre la version de la rédaction : la nouvelle adresse, mes notes gardées, la fiche reste la mienne', mineNow.length === 1 && !mineNow[0].redaction
    && mineNow[0].email === 'ana.nouvelle@example.org' && mineNow[0].notes === 'Mes notes' && (await ev(() => Carnet.redactionUpdates())).length === 0, JSON.stringify(mineNow));
  // Fiche de la rédaction absente du carnet (sauvegarde complète importée ailleurs) : aucun retour proposé.
  await ev(async () => {
    const x = Carnet.list().find((e) => e.lastName === 'Roussel');
    await Carnet.restore({ ...x, id: 'orphan', lastName: 'Orpheline', origin: { newsroom: 'nr-test', id: 'ABSENTE', rev: 1, kind: 'copy' } });
  });
  await p.reload();
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await rowOf('Orpheline').waitFor(T);
  check('fiche de la rédaction absente : pas de lien de retour', (await rowOf('Orpheline').locator('.red-revert, .red-update').count()) === 0 && (await rowOf('Roussel').locator('.red-update').count()) === 1);
  await ev(() => Carnet.remove('orphan'));
  await p.reload();
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await q.waitFor(T);
  // Revenir puis confirmer : la fiche de la rédaction est affichée, la copie a disparu.
  await q.locator('.red-revert button').click();
  await p.waitForSelector('#redRevertDialog[open]', T);
  check('copie : la confirmation', (await p.textContent('#rvText')) === 'Vos modifications seront remplacées.', await p.textContent('#rvText'));
  await p.click('#rvGo');
  await p.waitForSelector('#redRevertDialog', { state: 'hidden', ...T });
  const after = (await ev(() => Carnet.list())).filter((x) => x.lastName === 'Quillevere');
  check('revenir : la fiche de la rédaction, sans la copie', after.length === 1 && after[0].redaction === true && after[0].notes === 'Notice du 12 mars'
    && (await q.locator('.red-mark').count()) === 1 && (await q.locator('.red-revert, .red-update').count()) === 0, JSON.stringify(after));

  // Version arrivée pendant la modification d'une fiche : elle attend, puis s'applique à la fermeture du formulaire.
  await rowOf('Laurentin').locator('.edit').click();
  await p.waitForSelector('#personForm:not([hidden])', T);
  await setPending({ ...v2, version: 25 });
  await p.waitForTimeout(500);
  check('formulaire ouvert : la version attend', (await local()).redactionPendingCarnet?.version === 25);
  await p.click('#pfCancel');
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  check('formulaire fermé : la version en attente est appliquée', (await local()).redactionPendingCarnet === undefined && (await ev(() => Carnet.list())).some((x) => x.redaction));

  // Verrou puis déverrouillage avec une nouvelle version : appliquée avec la clé gardée, aucune fenêtre.
  await p.click('#lockNow');
  const v3 = { ...v2, version: 26 };
  await setPending(v3);
  await unlock();
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  check('déverrouillage, clé gardée : appliquée sans demander le code', !(await p.isVisible('#redCodeDialog')));

  // Code changé par l'admin : la nouvelle version (autre clé de lecture) ouvre la fenêtre « a changé son code » ;
  // l'ancien code est refusé, le nouveau l'applique.
  await setPending({ newsroomId: 'nr-test', version: 27, envelope: changedEnv });
  await p.waitForSelector('#redCodeDialog[open]', T);
  check('code changé : « Votre rédaction a changé son code d’invitation. Collez le nouveau code. »', (await p.textContent('#rkText')) === "Votre rédaction a changé son code d'invitation. Collez le nouveau code."
    && (await local()).redactionPendingCarnet?.version === 27, await p.textContent('#rkText'));
  await p.fill('#rkCode', CODE);
  await p.click('#rkGo');
  await p.waitForFunction(() => /ne correspond pas/.test(document.getElementById('rkMsg').textContent), null, T);
  check('code changé, ancien code : refusé, rien ne change', (await local()).redactionPendingCarnet?.version === 27 && (await ev(() => Carnet.list())).find((x) => x.rid === 'R2').rev === 1);
  await p.fill('#rkCode', CODE2);
  await p.click('#rkGo');
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  check('code changé, nouveau code : appliqué', (await ev(() => Carnet.list())).find((x) => x.rid === 'R2').rev === 2 && !(await p.isVisible('#redCodeDialog')));

  // Retirer : après confirmation, plus aucun badge.
  await p.click('#setBtn');
  await p.waitForSelector('#setPanel[open]', T);
  check('réglages : « Retirer les fiches de la rédaction » visible', await p.isVisible('#redRemove'));
  await p.click('#redRemove');
  await p.waitForSelector('#redRemoveDialog[open]', T);
  await p.click('#rrCancel');
  check('retirer, annulé : les fiches restent', (await ev(() => Carnet.list())).some((x) => x.redaction));
  await p.click('#redRemove');
  await p.waitForSelector('#redRemoveDialog[open]', T);
  await p.click('#rrGo');
  await p.waitForSelector('#redRemoveDialog', { state: 'hidden', ...T });
  await p.waitForFunction(() => !document.querySelector('#people .red-mark, #people .red-mine'), null, T);
  check('retirer : plus aucun badge ni « votre version »', !(await ev(() => Carnet.list())).some((x) => x.redaction || x.origin));
  check('retirer : le lien disparaît des réglages', !(await p.isVisible('#redRemove')));
  await p.keyboard.press('Escape');

  // Clé retirée avec les fiches : une nouvelle version arrivée carnet ouvert demande le code ; « Plus tard », elle attend.
  await setPending({ ...v3, version: 28 });
  await p.waitForSelector('#redCodeDialog[open]', T);
  check('fiches retirées puis nouvelle version : la fenêtre du code s’ouvre', (await p.textContent('#rkText')) === "Pour recevoir les fiches, collez à nouveau le code d'invitation (dans le message de l'admin)." && (await p.textContent('#rkTitle')) === 'Recevoir les fiches de la rédaction');
  await p.click('#rkLater');
  await p.waitForSelector('#redCodeDialog', { state: 'hidden', ...T });
  check('sans clé : l’attente reste, rien n’est appliqué', (await local()).redactionPendingCarnet?.version === 28 && !(await ev(() => Carnet.list())).some((x) => x.redaction));
  // Le code collé dans les Options entre-temps (clé en session) : appliquée au déverrouillage suivant, sans fenêtre.
  await sessionKey();
  await p.click('#lockNow');
  await unlock();
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  check('code redonné : appliquée au déverrouillage suivant, sans fenêtre', (await ev(() => Carnet.list())).some((x) => x.redaction) && !(await p.isVisible('#redCodeDialog')));

  // Lier qui échoue : message dans la fenêtre, boutons de nouveau utilisables, la proposition reste.
  await p.waitForSelector('#redLinksDialog[open]', T);
  const before = await p.locator('#rlList > li').count();
  await ev(() => { const o = Carnet.link; Carnet.link = async () => { Carnet.link = o; throw new Error('boom'); }; });
  await p.locator('#rlList > li').first().getByRole('button', { name: 'Lier les deux fiches' }).click();
  await p.waitForFunction(() => document.querySelector('#rlMsg').textContent.trim() !== '', null, T);
  const btnsOk = await p.$$eval('#rlList > li:first-child button', (bs) => bs.length === 2 && bs.every((b) => !b.disabled));
  check('lier en échec : message, boutons réactivés, proposition gardée', btnsOk && (await p.locator('#rlList > li').count()) === before && /échoué/.test(await p.textContent('#rlMsg')), await p.textContent('#rlMsg'));
  await p.click('#rlClose');
  await p.click('#selBtn');
  for (const n of ['Vasseur', 'Bérangier']) await rowOf(n).locator('.pick').check();
  await p.click('#selShare');
  await p.waitForFunction(() => /une à une/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('sélection de fiches de la rédaction seules : un message', /une à une/.test(await p.textContent('#bookMsg')), await p.textContent('#bookMsg'));

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack || e); process.exit(1); });
