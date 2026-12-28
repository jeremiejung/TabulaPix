// Carnet de la rédaction dans le stockage du carnet (évalué dans carnet.html) : application de la partie Carnet,
// phrase de lecture, versions personnelles, liens, exports sans les fiches de la rédaction, jamais en clair.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase du carnet assez longue', READ = 'phrase de lecture de la rédaction';
const NAMES = ['Quillevere', 'Vasseur', 'Bérangier'];

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true, carnetLockMinutes: 240 })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const errOf = (fn, arg) => p.evaluate(async ([src, a]) => { try { await (0, eval)(src)(a); return 'ok'; } catch (x) { return x.message; } }, [fn.toString(), arg]);
  const local = () => sw.evaluate(() => chrome.storage.local.get(null));
  const pendingOf = async () => (await local()).redactionPendingCarnet;

  // Fiches de la rédaction (fictives) et fabrique d'enveloppes : un sel tiré une fois (mêmes réglages que le carnet).
  await ev(async (read) => {
    const R1 = { id: 'R1', rev: 1, firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org', phone: '+33639980010', places: [{ city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.83 }] };
    const R2 = { id: 'R2', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' };
    const R3 = { id: 'R3', rev: 1, firstName: 'Chloé', lastName: 'Bérangier', email: 'chloe.berangier@example.org', notes: 'Sport' };
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const raw = await carnetArgon2Raw(read, salt, CARNET_ARGON2);
    const key = await carnetImportKey(raw);
    window.__nr = { R1, R2, R3, keyB64: bytesToBase64(raw), seal: (people) => sealCarnetWithKey({ people }, key, salt, CARNET_ARGON2) };
  }, READ);
  const pending = (version, ids, patch = {}) => ev(async ([version, ids, patch]) => ({ newsroomId: 'nr-test', version, envelope: await window.__nr.seal(ids.map((k) => ({ ...window.__nr[k], ...(patch[k] || {}) }))) }), [version, ids, patch]);
  const setPending = (pd) => sw.evaluate((v) => chrome.storage.local.set({ redactionPendingCarnet: v }), pd);

  await ev(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Zoé', lastName: 'Laurentin', email: 'zoe@example.org' });
    await Carnet.save({ firstName: 'Claire', lastName: 'Roussel', email: '  CHLOE.BERANGIER@EXAMPLE.ORG ' });
    await Carnet.save({ firstName: 'Didier', lastName: 'Moreau', phone: '06 39 98 00 11' });
  }, PASS);
  const personal = async () => JSON.stringify((await ev(() => Carnet.list())).filter((x) => !x.redaction).map(({ origin: _o, ...x }) => x));
  const ids = Object.fromEntries((await ev(() => Carnet.list())).map((x) => [x.lastName, x.id]));
  const reds = async () => (await ev(() => Carnet.list())).filter((x) => x.redaction).map((x) => x.rid).sort().join();

  // Phrase de lecture fausse : rien ne change, l'attente reste.
  const v1 = await pending(1, ['R1', 'R2', 'R3']);
  await setPending(v1);
  const before = await personal(), envBefore = JSON.stringify((await local()).carnet);
  const bad = await ev((pd) => Carnet.applyRedaction(pd, 'pas la bonne phrase'), v1);
  check('phrase de lecture fausse : bad-pass', bad.ok === false && bad.reason === 'bad-pass', JSON.stringify(bad));
  check('phrase de lecture fausse : liste et carnet enregistré inchangés', (await personal()) === before && (await reds()) === '' && JSON.stringify((await local()).carnet) === envBefore);
  check('phrase de lecture fausse : l’attente est gardée', (await pendingOf())?.version === 1);
  const first = await ev(() => Carnet.applyRedaction()); // l'attente lue dans le stockage, sans phrase : demandée
  check('première fois sans phrase : need-pass', first.ok === false && first.reason === 'need-pass', JSON.stringify(first));

  // Application.
  const a1 = await ev((pd) => Carnet.applyRedaction(pd, 'phrase de lecture de la rédaction'), v1);
  check('application : added 3', a1.ok === true && a1.added === 3 && a1.updated === 0 && a1.removed === 0, JSON.stringify(a1));
  const l1 = await ev(() => Carnet.list());
  check('application : 3 fiches redaction:true dans list()', l1.filter((x) => x.redaction).length === 3 && l1.filter((x) => x.redaction).every((x) => x.source === 'redaction' && x.rid && x.rev === 1), JSON.stringify(l1));
  check('application : l’attente est effacée', (await pendingOf()) === undefined);
  check('application : fiches personnelles identiques', (await personal()) === before);
  check('application : doublons proposés (e-mail, téléphone)', a1.links.length === 2 && a1.links.some((m) => m.personalId === ids.Roussel && m.rid === 'R3') && a1.links.some((m) => m.personalId === ids.Moreau && m.rid === 'R2'), JSON.stringify(a1.links));
  check('fiche de la rédaction en lecture seule', (await errOf((i) => Carnet.save({ id: i, lastName: 'X' }), 'r-R1')) === 'read-only' && (await errOf((i) => Carnet.remove(i), 'r-R1')) === 'read-only');

  // Sans retaper, puis remplacement (v2 sans R2) ; un autre sel redemande la phrase.
  const mid = await personal();
  const v2 = await pending(2, ['R1', 'R3']);
  await setPending(v2);
  const a2 = await ev((pd) => Carnet.applyRedaction(pd), v2);
  check('sans retaper : même sel, appliquée sans phrase', a2.ok === true, JSON.stringify(a2));
  check('remplacement : R2 retirée', a2.removed === 1 && a2.added === 0 && (await reds()) === 'R1,R3', (await reds()) + ' ' + JSON.stringify(a2));
  check('remplacement : fiches personnelles identiques à l’octet', (await personal()) === mid);
  const other = await ev(async (read) => ({ newsroomId: 'nr-test', version: 3, envelope: await sealCarnet({ people: [window.__nr.R1] }, read) }), READ);
  const np = await ev((pd) => Carnet.applyRedaction(pd), other);
  check('sel différent : need-pass', np.ok === false && np.reason === 'need-pass', JSON.stringify(np));
  const otherRoom = await ev(async () => ({ newsroomId: 'nr-autre', version: 1, envelope: await window.__nr.seal([window.__nr.R1]) }));
  check('autre rédaction : need-pass', (await ev((pd) => Carnet.applyRedaction(pd), otherRoom)).reason === 'need-pass');

  // Version personnelle : une seule ligne, avec origin.
  const mine = await ev(() => Carnet.copyFromRedaction('R1'));
  const l2 = await ev(() => Carnet.list());
  const rows = l2.filter((x) => x.lastName === 'Quillevere');
  check('version personnelle masque : une seule ligne, avec origin', rows.length === 1 && !rows[0].redaction && rows[0].id === mine.id && JSON.stringify(rows[0].origin) === JSON.stringify({ newsroom: 'nr-test', id: 'R1', rev: 1 }) && !('source' in rows[0]), JSON.stringify(rows));
  check('version personnelle : champs repris', rows[0].email === 'ana.q@example.org' && rows[0].places[0].city === 'Lyon' && /^p-/.test(rows[0].id));
  check('copie une seconde fois : la même version', (await ev(() => Carnet.copyFromRedaction('R1'))).id === mine.id && (await ev(() => Carnet.list())).length === l2.length);
  const edited = await ev((i) => Carnet.save({ id: i, firstName: 'Ana', lastName: 'Quillevere', notes: 'à moi' }), mine.id);
  check('version personnelle modifiée : origin gardée', edited.origin && edited.origin.id === 'R1' && edited.notes === 'à moi', JSON.stringify(edited));

  // En attente au déverrouillage : verrouillé, rien ; déverrouillé, appliquée.
  const v3 = await pending(3, ['R1', 'R2', 'R3'], { R1: { rev: 2, notes: 'Nouvelle notice' } });
  await setPending(v3);
  await ev(() => Carnet.lock());
  const lk = await ev(() => Carnet.applyRedaction());
  check('en attente au déverrouillage : locked', lk.ok === false && lk.reason === 'locked' && (await pendingOf())?.version === 3, JSON.stringify(lk));
  await ev((pass) => Carnet.unlock(pass), PASS);
  const a3 = await ev(() => Carnet.applyRedaction());
  check('en attente au déverrouillage : appliquée après unlock, sans phrase', a3.ok === true && a3.updated === 1 && a3.added === 1 && (await pendingOf()) === undefined, JSON.stringify(a3));

  // Mise à jour : rev 2 > 1.
  const up = await ev(() => Carnet.redactionUpdates());
  check('mise à jour : une entrée', up.length === 1 && up[0].personalId === mine.id && up[0].rid === 'R1' && up[0].rev === 2, JSON.stringify(up));
  const keepBefore = (await ev(() => Carnet.list())).find((x) => x.id === mine.id);
  await ev((i) => Carnet.keepMine(i), mine.id);
  const keepAfter = (await ev(() => Carnet.list())).find((x) => x.id === mine.id);
  check('keepMine : plus de mise à jour, origin.rev suit', (await ev(() => Carnet.redactionUpdates())).length === 0 && keepAfter.origin.rev === 2);
  check('keepMine : rien d’autre ne change', JSON.stringify({ ...keepAfter, origin: null }) === JSON.stringify({ ...keepBefore, origin: null }));
  await ev((i) => Carnet.takeRedaction(i), mine.id);
  const back = (await ev(() => Carnet.list())).filter((x) => x.lastName === 'Quillevere');
  check('takeRedaction : la fiche de la rédaction revient, la copie est retirée', back.length === 1 && back[0].redaction === true && back[0].notes === 'Nouvelle notice', JSON.stringify(back));

  // Doublons : même e-mail (casse), même téléphone (national contre E.164), même nom sans accents.
  const same = await ev(() => [
    carnetSamePerson({ lastName: 'A', email: ' X@EXAMPLE.ORG' }, { lastName: 'B', email: 'x@example.org' }),
    carnetSamePerson({ lastName: 'A', phone: '06 39 98 00 11', country: 'FR' }, { lastName: 'B', phone: '+33639980011' }),
    carnetSamePerson({ firstName: 'Chloé', lastName: 'BÉRANGIER' }, { firstName: 'chloe', lastName: 'Berangier' }),
    carnetSamePerson({ firstName: 'Ana', lastName: 'A', email: 'a@example.org' }, { firstName: 'Ana', lastName: 'B', email: 'b@example.org' }),
  ]);
  check('carnetSamePerson : e-mail, téléphone, nom ; sinon null', Array.isArray(same[0]) && same[0].includes('lastName') && !same[0].includes('email') && Array.isArray(same[1]) && !same[1].includes('phone') && Array.isArray(same[2]) && same[3] === null, JSON.stringify(same));
  const m1 = await ev(() => Carnet.redactionMatches());
  const mR3 = m1.find((m) => m.rid === 'R3'), mR2 = m1.find((m) => m.rid === 'R2');
  check('doublons : Match avec diffs (e-mail en majuscules, téléphone saisi « 06 39 98 00 11 »)', m1.length === 2 && mR3.personalId === ids.Roussel && mR3.diffs.includes('firstName') && !mR3.diffs.includes('email') && mR2.personalId === ids.Moreau && mR2.diffs.includes('lastName') && !mR2.diffs.includes('phone'), JSON.stringify(m1));
  await ev(([pid, rid]) => Carnet.link(pid, rid), [ids.Roussel, 'R3']);
  const l3 = await ev(() => Carnet.list());
  check('link : R masquée, la fiche personnelle reste avec origin', !l3.some((x) => x.rid === 'R3') && l3.find((x) => x.id === ids.Roussel).origin.id === 'R3' && l3.find((x) => x.id === ids.Roussel).firstName === 'Claire');
  await ev(([pid, rid]) => Carnet.dismissLink(pid, rid), [ids.Moreau, 'R2']);
  const l4 = await ev(() => Carnet.list());
  check('dismissLink : plus reproposé, les deux lignes restent', (await ev(() => Carnet.redactionMatches())).length === 0 && l4.some((x) => x.rid === 'R2') && l4.some((x) => x.id === ids.Moreau));
  await ev(() => Carnet.lock()); await ev((pass) => Carnet.unlock(pass), PASS);
  check('refus et lien gardés après verrou', (await ev(() => Carnet.redactionMatches())).length === 0 && !(await ev(() => Carnet.list())).some((x) => x.rid === 'R3'));

  // Exports sans la rédaction.
  const ex = await ev(async (pass) => {
    const keep = await Carnet.exportKeep(), sealed = await Carnet.exportSealed('phrase du fichier exporté');
    const one = await Carnet.exportKeep(['r-R2']);
    const cfg = await buildConfigExport(['settings', 'carnet']);
    const dk = await openCarnet(keep, pass), ds = await openCarnet(sealed, 'phrase du fichier exporté'), d1 = await openCarnet(one, pass), dc = await openCarnet(cfg.carnet.envelope, pass);
    const stored = (await chrome.storage.local.get('carnet')).carnet;
    return { dk, ds, d1, dc, storedFlag: stored.redaction, cfgFlag: 'redaction' in cfg.carnet.envelope, keepFlag: 'redaction' in keep };
  }, PASS);
  const noRed = (d) => !d.meta && d.people.every((x) => !x.source && !x.rid && !NAMES.includes(x.lastName));
  check('exports sans rédaction : exportKeep déchiffré', noRed(ex.dk) && ex.dk.people.length === 3 && !ex.keepFlag, JSON.stringify(ex.dk));
  check('exports sans rédaction : exportSealed déchiffré', noRed(ex.ds) && ex.ds.people.length === 3, JSON.stringify(ex.ds));
  check('exports sans rédaction : buildConfigExport, enveloppe re-scellée avec la phrase du carnet', noRed(ex.dc) && ex.dc.people.length === 3 && !ex.cfgFlag && ex.storedFlag === true, JSON.stringify(ex.dc));
  check('une fiche de la rédaction choisie se partage, sans marques internes', ex.d1.people.length === 1 && ex.d1.people[0].lastName === 'Vasseur' && !ex.d1.people[0].source && !ex.d1.people[0].rid && !('rev' in ex.d1.people[0]), JSON.stringify(ex.d1));
  check('exports : la version liée garde son origine', ex.dk.people.find((x) => x.lastName === 'Roussel').origin?.id === 'R3');
  const shareIdsOut = await ev(() => { people = Carnet.list(); return [shareableIds(people.map((x) => x.id)).length, shareableIds(['r-R2']).join()]; });
  check('« tout partager » sans la rédaction ; une fiche choisie, oui', shareIdsOut[0] === 3 && shareIdsOut[1] === 'r-R2', JSON.stringify(shareIdsOut));
  await ev(() => Carnet.lock());
  check('buildConfigExport, carnet verrouillé : carnet-locked (rien ne part)', (await errOf(() => buildConfigExport(['settings', 'carnet']))) === 'carnet-locked');
  check('buildConfigExport sans le carnet : verrou sans effet', (await errOf(() => buildConfigExport(['settings', 'agencies']))) === 'ok');
  await ev((pass) => Carnet.unlock(pass), PASS);

  // Remplacer garde l'ensemble Rédaction ; Ajouter aussi, sans rapprocher une fiche de la rédaction.
  const redBefore = await reds();
  const file = await ev(() => Carnet.exportKeep());
  await ev(async ([f, pass]) => { const g = JSON.parse(JSON.stringify(f)); return Carnet.applyImport(g, pass, 'replace'); }, [file, PASS]);
  check('remplacer garde : ensemble Rédaction intact', (await reds()) === redBefore && redBefore === 'R1,R2', redBefore + ' / ' + (await reds()));
  check('remplacer garde : lien gardé (origin dans le fichier)', !(await ev(() => Carnet.list())).some((x) => x.rid === 'R3'));
  const pv = await ev(async ([f, pass]) => Carnet.previewImport(f, pass), [file, PASS]);
  check('aperçu d’import : les fiches de la rédaction ne sont ni perdues ni rapprochées', pv.removed === 0 && pv.lost.length === 0, JSON.stringify(pv));
  const vc = await ev(() => Carnet.previewContacts([{ firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' }]));
  check('contacts : comparés aux fiches personnelles seules', vc.added.length === 1 && vc.duplicates.length === 0);

  // Jamais en clair.
  const all = JSON.stringify(await local()), sess = JSON.stringify(await sw.evaluate(() => chrome.storage.session.get(null)));
  const keyB64 = await ev(() => window.__nr.keyB64);
  check('jamais en clair : aucun nom de la rédaction ni clé de lecture dans chrome.storage', NAMES.concat(['Berangier', 'ana.q@example.org', '639980011', keyB64, READ]).every((s) => !all.includes(s) && !sess.includes(s)));

  // Une fiche retirée par la rédaction : la version personnelle reste, sans lien.
  const cp = await ev(() => Carnet.copyFromRedaction('R2'));
  const v4 = await pending(4, ['R1', 'R3']);
  await ev((pd) => Carnet.applyRedaction(pd), v4);
  const kept = (await ev(() => Carnet.list())).find((x) => x.id === cp.id);
  check('fiche retirée : la version personnelle reste, sans lien', kept && !kept.origin && kept.lastName === 'Vasseur', JSON.stringify(kept));

  // Retirer les fiches de la rédaction : l'ensemble et la clé de lecture.
  await ev(() => Carnet.removeRedaction());
  const l5 = await ev(() => Carnet.list());
  check('removeRedaction : plus aucune fiche ni lien', !l5.some((x) => x.redaction || x.origin) && l5.length === 4, JSON.stringify(l5.map((x) => x.lastName)));
  check('removeRedaction : la clé de lecture est retirée', (await ev((pd) => Carnet.applyRedaction(pd), v4)).reason === 'need-pass');
  check('removeRedaction : l’enveloppe ne porte plus la marque', (await local()).carnet.redaction === undefined);

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack || e); process.exit(1); });
