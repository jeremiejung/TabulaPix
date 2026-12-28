// Carnet de la rédaction dans l'interface du carnet : marqueur « Rédaction », Modifier qui crée la version personnelle
// (« votre version »), mise à jour de la rédaction et comparaison, phrase de lecture au déverrouillage, liens proposés
// pour les doublons, « Retirer les fiches de la rédaction » dans les Réglages. Données fictives.
const { check, PNG, launch, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase du carnet assez longue', READ = 'phrase de lecture de la rédaction';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetLockMinutes: 240, redactionEnabled: true })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const local = () => sw.evaluate(() => chrome.storage.local.get(null));
  const setPending = (pd) => sw.evaluate((v) => chrome.storage.local.set({ redactionPendingCarnet: v }), pd);
  const rowOf = (name) => p.locator('#people li[data-id]', { hasText: name });
  const unlock = async () => {
    await p.waitForSelector('#lockView:not([hidden])', T);
    await p.fill('#pass1', PASS);
    await p.click('#lockGo');
  };

  // Fiches de la rédaction (fictives), scellées avec la phrase de lecture ; trois fiches personnelles, dont deux doublons.
  const v1 = await ev(async (read) => {
    const R1 = { id: 'R1', rev: 1, firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org', phone: '+33639980010', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] };
    const R2 = { id: 'R2', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' };
    const R3 = { id: 'R3', rev: 1, firstName: 'Chloé', lastName: 'Bérangier', email: 'chloe.berangier@example.org', notes: 'Sport' };
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await carnetImportKey(await carnetArgon2Raw(read, salt, CARNET_ARGON2));
    const seal = (people) => sealCarnetWithKey({ people }, key, salt, CARNET_ARGON2);
    window.__v2 = { newsroomId: 'nr-test', version: 2, envelope: await seal([{ ...R1, rev: 2, notes: 'Nouvelle notice de la rédaction' }, R2, R3]) };
    return { newsroomId: 'nr-test', version: 1, envelope: await seal([R1, R2, R3]) };
  }, READ);
  const v2 = await ev(() => window.__v2);
  await ev(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe@example.org' });
    await Carnet.save({ firstName: 'Claire', lastName: 'Roussel', email: 'chloe.berangier@example.org' });
    await Carnet.save({ firstName: 'Didier', lastName: 'Moreau', phone: '06 39 98 00 11' });
    Carnet.lock();
  }, PASS);
  await setPending(v1);
  await p.reload();

  // Phrase de lecture au déverrouillage : need-pass ouvre la fenêtre ; une phrase fausse le dit ; la bonne applique.
  await unlock();
  await p.waitForSelector('#redPassDialog[open]', T);
  check('phrase de lecture au déverrouillage : la fenêtre s’ouvre', /Phrase de lecture de la rédaction/.test(await p.textContent('#redPassDialog')));
  await p.fill('#rpPass', 'pas la bonne phrase');
  await p.click('#rpGo');
  await p.waitForFunction(() => document.querySelector('#rpMsg').textContent.trim() !== '', null, T);
  check('phrase de lecture fausse : message, la fenêtre reste, l’attente aussi', (await p.isVisible('#redPassDialog')) && (await local()).redactionPendingCarnet?.version === 1, await p.textContent('#rpMsg'));
  await p.fill('#rpPass', READ);
  await p.click('#rpGo');
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  await p.waitForSelector('#redPassDialog', { state: 'hidden', ...T });
  check('phrase de lecture au déverrouillage : la bonne phrase applique', (await ev(() => Carnet.list())).filter((x) => x.redaction).length === 3);

  // Liens proposés : deux doublons, avec les différences.
  await p.waitForSelector('#redLinksDialog[open]', T);
  const items = p.locator('#rlList > li');
  check('liens proposés : le titre', /Ces fiches semblent déjà dans votre carnet/.test(await p.textContent('#redLinksDialog')));
  check('liens proposés : deux propositions', (await items.count()) === 2, String(await items.count()));
  const roussel = items.filter({ hasText: 'Roussel' });
  const rTxt = await roussel.textContent();
  check('liens proposés : les différences (prénom Claire / Chloé)', /Prénom/.test(rTxt) && /Claire/.test(rTxt) && /Chloé/.test(rTxt), rTxt);
  const moreau = items.filter({ hasText: 'Moreau' });
  await moreau.getByRole('button', { name: 'Ce n\'est pas la même personne' }).click();
  await p.waitForFunction(() => document.querySelectorAll('#rlList > li').length === 1, null, T);
  await roussel.getByRole('button', { name: 'Lier' }).click();
  await p.waitForSelector('#redLinksDialog', { state: 'hidden', ...T });
  check('ce n’est pas la même personne : deux lignes (Moreau, Vasseur)', (await rowOf('Moreau').count()) === 1 && (await rowOf('Vasseur').count()) === 1);
  check('ce n’est pas la même personne : plus reproposé', (await ev(() => Carnet.redactionMatches())).length === 0);
  check('lier : une seule ligne Roussel, « votre version », Bérangier masquée', (await rowOf('Roussel').count()) === 1 && (await rowOf('Bérangier').count()) === 0 && /votre version/.test(await rowOf('Roussel').textContent()));

  // Marqueur : sur une fiche de la rédaction, pas sur une fiche personnelle.
  check('marqueur : la fiche de la rédaction a le badge « Rédaction »', (await rowOf('Quillevere').locator('.red-mark').count()) === 1 && /Rédaction/.test(await rowOf('Quillevere').locator('.red-mark').textContent()));
  check('marqueur : une fiche personnelle non', (await rowOf('Laurentin').locator('.red-mark, .red-mine').count()) === 0);

  // Modifier puis Annuler : rien n'est créé.
  await rowOf('Vasseur').locator('.edit').click();
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.click('#pfCancel');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  await p.waitForFunction(() => !Carnet.list().some((x) => x.origin && x.origin.id === 'R2'), null, T);
  check('modifier puis annuler : la fiche de la rédaction reste, sans copie', (await rowOf('Vasseur').locator('.red-mark').count()) === 1);

  // Modifier crée la copie : une seule ligne, « votre version ».
  await rowOf('Quillevere').locator('.edit').click();
  await p.waitForSelector('#personForm:not([hidden])', T);
  check('modifier : le formulaire reprend la fiche', (await p.inputValue('#pfLast')) === 'Quillevere' && (await p.inputValue('#pfEmail')) === 'ana.q@example.org');
  await p.fill('#pfNotes', 'Mes notes');
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const q = rowOf('Quillevere');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 5, null, T);
  check('modifier crée la copie : une seule ligne pour ce photographe', (await q.count()) === 1, String(await q.count()));
  check('modifier crée la copie : « votre version », sans badge', /votre version/.test(await q.textContent()) && (await q.locator('.red-mark').count()) === 0);
  const mine = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Quillevere');
  check('modifier crée la copie : notes enregistrées, origin R1', mine.notes === 'Mes notes' && mine.origin && mine.origin.id === 'R1' && !mine.redaction, JSON.stringify(mine));

  // Mise à jour visible : une version arrivée pendant que le carnet est ouvert s'applique (clé gardée, sans phrase).
  await setPending(v2);
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  await p.waitForFunction(() => /La rédaction a mis à jour cette fiche/.test([...document.querySelectorAll('#people li[data-id]')].find((l) => /Quillevere/.test(l.textContent))?.textContent || ''), null, T);
  check('mise à jour visible : redactionUpdates non vide, le texte est sur la fiche', (await ev(() => Carnet.redactionUpdates())).length === 1);
  await q.getByRole('button', { name: /^Voir/ }).click();
  await p.waitForSelector('#redCompareDialog[open]', T);
  const cmp = await p.textContent('#redCompareDialog');
  check('voir : les deux versions (notes)', /Mes notes/.test(cmp) && /Nouvelle notice de la rédaction/.test(cmp), cmp);
  await p.click('#rcKeep');
  await p.waitForSelector('#redCompareDialog', { state: 'hidden', ...T });
  await p.waitForFunction(() => !/La rédaction a mis à jour/.test(document.querySelector('#people').textContent), null, T);
  check('garder la mienne : le texte de mise à jour disparaît', (await ev(() => Carnet.redactionUpdates())).length === 0 && /votre version/.test(await q.textContent()));
  check('garder la mienne : mes notes restent', (await ev(() => Carnet.list())).find((x) => x.lastName === 'Quillevere').notes === 'Mes notes');

  // Version arrivée pendant la modification d'une fiche : elle attend, puis s'applique à la fermeture du formulaire.
  await rowOf('Laurentin').locator('.edit').click();
  await p.waitForSelector('#personForm:not([hidden])', T);
  await setPending({ ...v2, version: 3 });
  await p.waitForTimeout(500);
  check('formulaire ouvert : la version attend', (await local()).redactionPendingCarnet?.version === 3);
  await p.click('#pfCancel');
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  check('formulaire fermé : la version en attente est appliquée', true);

  // Verrou puis déverrouillage avec une nouvelle version : appliquée sans phrase, aucune fenêtre.
  await p.click('#lockNow');
  const v3 = { ...v2, version: 4 };
  await setPending(v3);
  await unlock();
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  check('déverrouillage, clé gardée : appliquée sans demander la phrase', !(await p.isVisible('#redPassDialog')));

  // Retirer : après confirmation, plus aucun badge.
  await p.click('#setBtn');
  await p.waitForSelector('#setPanel[open]', T);
  check('réglages : « Retirer les fiches de la rédaction » visible', await p.isVisible('#redRemove'));
  await p.click('#redRemove');
  await p.waitForSelector('#redRemoveDialog[open]', T);
  await p.click('#rrCancel');
  check('retirer, annulé : les fiches restent', (await ev(() => Carnet.list())).some((x) => x.redaction));
  await p.click('#redRemove');
  await p.waitForSelector('#redRemoveDialog[open]', T);
  await p.click('#rrGo');
  await p.waitForSelector('#redRemoveDialog', { state: 'hidden', ...T });
  await p.waitForFunction(() => !document.querySelector('#people .red-mark, #people .red-mine'), null, T);
  check('retirer : plus aucun badge ni « votre version »', !(await ev(() => Carnet.list())).some((x) => x.redaction || x.origin));
  check('retirer : le lien disparaît des réglages', !(await p.isVisible('#redRemove')));
  await p.keyboard.press('Escape');

  // Partager une sélection faite seulement de fiches de la rédaction : un message, pas un silence.
  await setPending(v3); // carnet ouvert : appliquée dès son arrivée ; clé retirée avec les fiches, la phrase est redemandée
  await p.waitForSelector('#redPassDialog[open]', T);
  await p.click('#rpCancel');
  await p.waitForTimeout(300);
  check('plus tard : l’attente reste, la fenêtre ne revient pas tout de suite', !(await p.isVisible('#redPassDialog')) && (await local()).redactionPendingCarnet?.version === 4);
  await p.click('#lockNow');
  await unlock();
  await p.waitForSelector('#redPassDialog[open]', T);
  check('plus tard : redemandée au déverrouillage suivant', true);
  // Échec autre qu'une phrase fausse (calcul de la clé) : dit dans la fenêtre, qui reste ouverte.
  await ev(() => { const o = Carnet.applyRedaction; Carnet.applyRedaction = async () => { Carnet.applyRedaction = o; throw new Error('kdf-failed'); }; });
  await p.fill('#rpPass', READ);
  await p.click('#rpGo');
  await p.waitForFunction(() => document.querySelector('#rpMsg').textContent.trim() !== '', null, T);
  await p.waitForTimeout(300);
  check('phrase de lecture, échec de calcul : message, la fenêtre reste, l’attente aussi', (await p.isVisible('#redPassDialog')) && /calcul de la clé/.test(await p.textContent('#rpMsg')) && (await local()).redactionPendingCarnet?.version === 4, await p.textContent('#rpMsg'));
  await p.fill('#rpPass', READ);
  await p.click('#rpGo');
  await p.waitForSelector('#redPassDialog', { state: 'hidden', ...T });

  // Lier qui échoue : message dans la fenêtre, boutons de nouveau utilisables, la proposition reste.
  await p.waitForSelector('#redLinksDialog[open]', T);
  const before = await p.locator('#rlList > li').count();
  await ev(() => { const o = Carnet.link; Carnet.link = async () => { Carnet.link = o; throw new Error('boom'); }; });
  await p.locator('#rlList > li').first().getByRole('button', { name: 'Lier' }).click();
  await p.waitForFunction(() => document.querySelector('#rlMsg').textContent.trim() !== '', null, T);
  const btnsOk = await p.$$eval('#rlList > li:first-child button', (bs) => bs.length === 2 && bs.every((b) => !b.disabled));
  check('lier en échec : message, boutons réactivés, proposition gardée', btnsOk && (await p.locator('#rlList > li').count()) === before && /échoué/.test(await p.textContent('#rlMsg')), await p.textContent('#rlMsg'));
  await p.click('#rlClose');
  await p.click('#selBtn');
  for (const n of ['Vasseur', 'Bérangier']) await rowOf(n).locator('.pick').check();
  await p.click('#selShare');
  await p.waitForFunction(() => /une à une/.test(document.querySelector('#bookMsg').textContent), null, T);
  check('sélection de fiches de la rédaction seules : un message', true);

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack || e); process.exit(1); });
