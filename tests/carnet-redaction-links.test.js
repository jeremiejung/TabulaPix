// Carnet de la rédaction, suite : doublons remis à plus tard proposés de nouveau à l'ouverture (et après l'ajout d'une
// fiche personnelle), refus retenus ; phrase de la comparaison sur « Reprendre celle de la rédaction » ; attente d'une
// autre rédaction retirée sans être appliquée ; `origin` absent des fiches partagées une à une. Données fictives.
const { check, PNG, launch, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const PASS = 'phrase du carnet assez longue';
const T = { timeout: 15000 };

(async () => {
  const SHOTS = process.env.FIX_SHOTS || '';
  const shot = (pg, name) => (SHOTS ? pg.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }).catch(() => {}) : null);
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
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
  const unlock = async () => {
    await p.waitForSelector('#lockView:not([hidden])', T);
    await p.fill('#pass1', PASS);
    await p.click('#lockGo');
    await p.waitForSelector('#bookView:not([hidden])', T);
  };
  const proposals = () => p.$$eval('#rlList > li', (ls) => ls.map((l) => l.querySelector('.red-pair').textContent));

  // Enveloppes v3 scellées avec la clé de lecture du code d'invitation (CODE), collé dans la fenêtre du carnet à la
  // première application.
  const v1 = await ev(async () => {
    const R1 = { id: 'R1', rev: 1, firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org' };
    const R2 = { id: 'R2', rev: 1, firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' };
    const R3 = { id: 'R3', rev: 1, firstName: 'Chloé', lastName: 'Bérangier', email: 'chloe.berangier@example.org', notes: 'Sport' };
    const key = redactionNewReadKey();
    const seal = (people) => redactionSealBook({ people }, key);
    window.__code = redactionInviteEncode({ newsroom: { id: 'nr-test', name: 'Service photo — Exemple' }, fp: 'ABCD-EFGH-JKMN-PQRS', readKey: key });
    window.__v2 = { newsroomId: 'nr-test', version: 2, envelope: await seal([R1, R2, { ...R3, rev: 2, notes: 'Sport, montagne' }]) };
    return { newsroomId: 'nr-test', version: 1, envelope: await seal([R1, R2, R3]) };
  });
  const v2 = await ev(() => window.__v2);
  const CODE = await ev(() => window.__code);
  await ev(async (pass) => {
    await Carnet.create(pass);
    await Carnet.save({ firstName: 'Claire', lastName: 'Roussel', email: 'chloe.berangier@example.org' });
    await Carnet.save({ firstName: 'Didier', lastName: 'Moreau', phone: '06 39 98 00 11' });
    Carnet.lock();
  }, PASS);
  await setPending(v1);
  await p.reload();
  await unlock(); // aucune clé : la fenêtre du code s'ouvre, le code collé applique la version
  await p.waitForSelector('#redCodeDialog[open]', T);
  await p.fill('#rkCode', CODE);
  await p.click('#rkGo');
  await p.waitForSelector('#redLinksDialog[open]', T);
  check('première application : deux doublons proposés', (await proposals()).length === 2, JSON.stringify(await proposals()));

  // « Plus tard » : proposés de nouveau au déverrouillage suivant.
  await p.click('#rlClose');
  await p.waitForSelector('#redLinksDialog', { state: 'hidden', ...T });
  await p.click('#lockNow');
  await unlock();
  await p.waitForSelector('#redLinksDialog[open]', T);
  check('« Plus tard » : les deux doublons reviennent à l’ouverture suivante', (await proposals()).length === 2, JSON.stringify(await proposals()));

  // Refus retenu : Moreau n'est plus proposé ; Roussel, remis à plus tard, l'est encore.
  await p.locator('#rlList > li', { hasText: 'Moreau' }).getByRole('button', { name: 'Ce n\'est pas la même personne' }).click();
  await p.waitForFunction(() => document.querySelectorAll('#rlList > li').length === 1, null, T);
  await p.click('#rlClose');
  await p.waitForSelector('#redLinksDialog', { state: 'hidden', ...T });
  await p.click('#lockNow');
  await unlock();
  await p.waitForSelector('#redLinksDialog[open]', T);
  const again = await proposals();
  check('refus retenu : seul Roussel revient', again.length === 1 && /Roussel/.test(again[0]), JSON.stringify(again));
  await p.click('#rlClose');
  await p.waitForSelector('#redLinksDialog', { state: 'hidden', ...T });

  // Nouvelle fiche personnelle qui décrit une fiche de la rédaction : proposée tout de suite.
  await p.click('#addBtn');
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfFirst', 'Anna'); await p.fill('#pfLast', 'Quillevère'); await p.fill('#pfEmail', 'ana.q@example.org');
  await p.click('#pfSave');
  await p.waitForSelector('#redLinksDialog[open]', T);
  const added = await proposals();
  check('fiche personnelle ajoutée : le doublon avec la rédaction est proposé', added.some((x) => /Quillev/.test(x)), JSON.stringify(added));
  // Lier Roussel, puis une mise à jour de sa fiche : la comparaison dit ce que fait « Reprendre ».
  await p.locator('#rlList > li', { hasText: 'Roussel' }).getByRole('button', { name: 'Lier' }).click();
  await p.waitForFunction(() => !/Roussel/.test(document.getElementById('rlList').textContent), null, T);
  if (await p.isVisible('#redLinksDialog')) await p.click('#rlClose');
  await setPending(v2);
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  if (await p.isVisible('#redLinksDialog')) await p.click('#rlClose');
  const rous = p.locator('#people li[data-id]', { hasText: 'Roussel' });
  await p.waitForFunction(() => /La rédaction a mis à jour cette fiche/.test([...document.querySelectorAll('#people li[data-id]')].find((l) => /Roussel/.test(l.textContent))?.textContent || ''), null, T);
  await rous.getByRole('button', { name: /^Comparer/ }).click();
  await p.waitForSelector('#redCompareDialog[open]', T);
  check('comparaison d’une fiche liée : une seule ligne ; les lignes cochées sont reprises, les notes restent, tout coché la fiche d’ici laisse la place (dit)', await p.isVisible('#rcLinkedNote')
    && /vos notes restent tant que leur ligne n'est pas cochée\. Tout coché\s: votre fiche laisse la place/.test(await p.textContent('#rcLinkedNote')) && !(await p.isVisible('#rcKeepNote')), await p.textContent('#redCompareDialog'));
  await p.keyboard.press('Escape');
  await p.waitForSelector('#redCompareDialog', { state: 'hidden', ...T });
  check('fiche liée différente, mise à jour par la rédaction : une seule entrée, « … · Comparer », pas de « Prendre » sans raison', await rous.locator('.red-revert').count() === 0 && await rous.locator('.red-update').count() === 1);
  // Fiche liée identique à celle de la rédaction : rien à prendre, pas de lien.
  await ev(async () => {
    const mine = await Carnet.save({ firstName: 'Bruno', lastName: 'Vasseur', phone: '+33639980011' });
    await Carnet.link(mine.id, 'R2');
    people = Carnet.list(); render();
  });
  if (await p.isVisible('#redLinksDialog')) await p.click('#rlClose');
  const vass = p.locator('#people li[data-id]', { hasText: 'Vasseur' });
  await vass.locator('.red-mark').waitFor(T);
  check('fiche liée identique à celle de la rédaction : la pastille « Liée à la rédaction » (même composant que « Rédaction »), rien à prendre', (await vass.locator('.red-mark').textContent()) === 'Liée à la rédaction'
    && await vass.locator('.red-mark.pix-mark').count() === 1 && await vass.locator('.red-revert, .red-update').count() === 0);
  // Fiche liée qui diffère, sans mise à jour de la rédaction : « La rédaction a d'autres informations · Comparer ».
  await ev(async () => {
    const mine = Carnet.list().find((x) => x.lastName === 'Vasseur' && !x.redaction);
    await Carnet.save({ ...mine, phone: '+33611223344' });
    people = Carnet.list(); render();
  });
  await p.waitForFunction(() => [...document.querySelectorAll('#people li[data-id]')].some((l) => /Vasseur/.test(l.textContent) && l.querySelector('.red-update')), null, T);
  check('fiche liée différente, sans mise à jour : « La rédaction a d’autres informations · Comparer… », pas de « Prendre » nu',
    (await vass.locator('.red-update').textContent()) === "La rédaction a d'autres informations · Comparer… ×" && await vass.locator('.red-revert').count() === 0, await vass.locator('.red-update').textContent());
  // Dite une fois : fermée (×), elle ne revient pas tant que la fiche de la rédaction ne change pas.
  await vass.locator('.red-quiet').click();
  await p.waitForFunction(() => ![...document.querySelectorAll('#people li[data-id]')].some((l) => /Vasseur/.test(l.textContent) && l.querySelector('.red-update')), null, T);
  await ev(async () => { people = Carnet.list(); render(); });
  check('« La rédaction a d’autres informations » : fermée, elle ne revient pas (la fiche diffère toujours)', (await vass.locator('.red-update').count()) === 0
    && (await ev(() => Carnet.list().find((x) => x.lastName === 'Vasseur' && !x.redaction).origin.quiet)) >= 0);
  await shot(p, '09-other-closable');

  // Partage d'une fiche liée : sans origin (code en clair, code chiffré) ; la sauvegarde complète le garde.
  const rid = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Roussel').id;
  const shared = await ev(async ([rid, pass]) => {
    const plain = await buildCarnetCode([rid], null);
    const d = await decodeCode(CARNET_CODE_RE, plain.code, { max: 2 });
    const sealedOne = await Carnet.exportSealed(pass, [rid]);
    const one = await openCarnet(sealedOne, pass);
    const all = await openCarnet(await Carnet.exportSealed(pass), pass);
    return { plain: d.obj.people, one: one.people, all: all.people.filter((x) => x.lastName === 'Roussel') };
  }, [rid, 'phrase du fichier exporté assez longue']);
  check('fiche liée partagée seule : pas d’origin (code en clair et fichier chiffré)', shared.plain.length === 1 && !('origin' in shared.plain[0]) && shared.one.length === 1 && !('origin' in shared.one[0]), JSON.stringify(shared));
  check('sauvegarde complète : le lien (origin) reste', shared.all.length === 1 && shared.all[0].origin && shared.all[0].origin.id === 'R3', JSON.stringify(shared.all));

  // Attente laissée par une autre rédaction que celle du poste : retirée, jamais appliquée.
  await sw.evaluate(() => chrome.storage.local.set({ redactionTrust: { newsroomId: 'nr-autre', name: 'Autre', keys: [], revoked: [], lastVersion: 1, mode: 'linked' } }));
  const before = JSON.stringify((await ev(() => Carnet.list())).map((x) => [x.id, x.rev || 0]));
  const other = await ev((pd) => Carnet.applyRedaction(pd).then((r) => r), { ...v2, version: 3 });
  check('attente d’une autre rédaction (appel direct) : other-newsroom, rien d’appliqué', other.ok === false && other.reason === 'other-newsroom'
    && JSON.stringify((await ev(() => Carnet.list())).map((x) => [x.id, x.rev || 0])) === before, JSON.stringify(other));
  await setPending({ ...v2, version: 3 });
  await waitStorage(sw, 'redactionPendingCarnet', (v) => v === undefined, T);
  check('attente d’une autre rédaction (carnet ouvert) : retirée sans fenêtre ni changement', !(await p.isVisible('#redCodeDialog'))
    && JSON.stringify((await ev(() => Carnet.list())).map((x) => [x.id, x.rev || 0])) === before && (await local()).redactionPendingCarnet === undefined);

  check('aucune erreur de page', errs.length === 0, errs.join(' | '));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack || e); process.exit(1); });
