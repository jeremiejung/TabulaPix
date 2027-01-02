// Options, « Coller un code de partage » : un code d'invitation de rédaction (ou un code d'admin) collé là suit l'état de
// cet ordinateur. Ordinateur d'admin : le code de sa rédaction (« rien à faire ici »), celui d'une autre (« Ne plus
// administrer sur cet ordinateur… » d'abord, lien vers Équipe) ; admin retiré (« Recevoir dans les Options ») ; nouvel
// admin en attente ; poste relié (la même rédaction : « reçoit déjà » ; une autre : « Délier » d'abord) ; poste neuf
// (le code va dans « Configuration de la rédaction »). Code d'admin : le sien, celui d'un autre, sur un ordinateur
// d'admin ou non. Rien n'est porté ni ouvert hors du poste neuf ; le champ est toujours vidé. États posés directement
// dans chrome.storage.local (les Options ne vérifient pas les droits d'admin). Données fictives.
const { launch, check } = require('./helpers');
const path = require('path');
const [EXT] = process.argv.slice(2);
const SHOTS = process.env.FIX_SHOTS || '';

(async () => {
  const { ctx, sw, id } = await launch(EXT, { deviceScaleFactor: SHOTS ? 2 : 1 });
  const errs = [];
  const kp = await ctx.newPage(); await kp.goto(`chrome-extension://${id}/popup.html`); await kp.waitForSelector('#list li');
  const K = await kp.evaluate(async () => {
    const mk = async (nr) => { const key = await redactionGenerateKey(); return { pub: key.pub, code: redactionInviteEncode({ newsroom: nr, fp: await redactionFingerprint(key.pub), readKey: redactionNewReadKey() }) }; };
    const mine = await mk({ id: 'nr-ex', name: 'Service photo — Exemple' }), other = await mk({ id: 'nr-autre', name: 'Agence Autre' });
    const otherAdmin = await redactionGenerateKey();
    return { mine, other, myAdminCode: `TabulaPix-admin:1:${mine.pub}:Camille`, otherAdminCode: `TabulaPix-admin:1:${otherAdmin.pub}:Bruno` };
  });
  await kp.close();
  const ADMIN = { newsroom: { id: 'nr-ex', name: 'Service photo — Exemple' }, keys: [{ pub: K.mine.pub, label: 'Camille', addedAt: 1 }], myPub: K.mine.pub, lastPublished: 2, lastPublishedAt: 1 };
  const TRUST = { newsroomId: 'nr-ex', name: 'Service photo — Exemple', keys: [K.mine.pub], revoked: [], lastVersion: 2, lastSeenVersion: 2, publishedAt: '2026-12-29T10:00:00Z', mode: 'manual' };
  const text = (p, sel) => p.evaluate((s) => ((document.querySelector(s) || {}).textContent || '').replace(/[\u00a0\u202f]/g, ' '), sel);
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  // Colle `code` dans un poste à l'état `state` ; rend { msg, field, p }.
  async function paste(state, code, shotName) {
    await sw.evaluate((o) => chrome.storage.local.clear().then(() => chrome.storage.local.set(o)), { lang: 'fr', tabGroupsOffer: 'done', redactionEnabled: true, ...state });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewportSize({ width: 420, height: 900 });
    await p.goto(`chrome-extension://${id}/popup.html`);
    await p.waitForSelector('#list li');
    await p.click('#settings'); await p.waitForSelector('#settingsView:not([hidden])');
    await p.fill('#shareCodeInput', code); await p.waitForTimeout(600);
    const msg = await text(p, '#backupMsg');
    if (SHOTS && shotName) {
      const box = await p.evaluate(() => { const a = document.querySelector('.share-paste').getBoundingClientRect(), b = document.getElementById('backupMsg').getBoundingClientRect(); return { x: 0, y: a.top + scrollY - 8, width: innerWidth, height: b.bottom - a.top + 16 }; });
      await p.screenshot({ path: path.join(SHOTS, shotName + '.png'), clip: box, fullPage: true }).catch(() => {});
    }
    return { msg, field: await p.inputValue('#shareCodeInput'), p };
  }
  const untouched = async (p, expectTrust) => {
    const t = await sw.evaluate(() => chrome.storage.local.get('redactionTrust').then((d) => d.redactionTrust || null));
    const same = expectTrust ? Boolean(t) && t.newsroomId === expectTrust.newsroomId && t.lastVersion === expectTrust.lastVersion : t === null;
    return (await p.inputValue('#redactionCode')) === '' && same;
  };

  // --- Ordinateur d'admin ---
  const before = ctx.pages().length + 1; // les Options ouvertes par paste()
  let r = await paste({ redactionAdmin: ADMIN }, K.mine.code, 'owner-paste-1-admin-own');
  check('admin, code de sa rédaction : « à envoyer à l’équipe… rien à faire ici »', r.msg === "C'est le code d'invitation de « Service photo — Exemple », à envoyer à l'équipe. Cet ordinateur l'administre déjà : rien à faire ici.", r.msg);
  check('admin, code de sa rédaction : champ vidé, rien de porté ni d’ouvert', r.field === '' && await untouched(r.p, null) && !(await visible(r.p, '#redactionSteps')) && ctx.pages().length === before, String(ctx.pages().length));
  await r.p.close();
  r = await paste({ redactionAdmin: ADMIN }, K.other.code, 'owner-paste-2-admin-other');
  check('admin, code d’une autre rédaction : « Ne plus administrer sur cet ordinateur… » d’abord', r.msg === "C'est le code d'invitation d'une autre rédaction. Cet ordinateur administre « Service photo — Exemple » : pour la recevoir, choisissez d'abord « Ne plus administrer sur cet ordinateur… » dans la page Rédaction.", r.msg);
  check('admin, autre rédaction : rien de porté, la ligne reste (lien)', r.field === '' && await untouched(r.p, null) && (await r.p.$$('#backupMsg button')).length === 1);
  const [tab] = await Promise.all([ctx.waitForEvent('page'), r.p.click('#backupMsg button')]);
  await tab.waitForLoadState();
  check('le lien ouvre la page Rédaction sur Équipe', tab.url().endsWith('/redaction.html#equipe'), tab.url());
  await tab.close(); await r.p.close();
  r = await paste({ redactionAdmin: ADMIN }, 'TabulaPix-redaction:1:abimé', null);
  check('admin, code abîmé : « Code incomplet »', r.msg.startsWith('Code incomplet'), r.msg);
  await r.p.close();
  r = await paste({ redactionAdmin: ADMIN }, K.myAdminCode, 'owner-paste-3-admin-mine');
  check('admin, son propre code d’admin : à envoyer', r.msg === "C'est votre code d'admin, à envoyer à un admin de la rédaction : rien à faire ici.", r.msg);
  await r.p.close();
  r = await paste({ redactionAdmin: ADMIN }, K.otherAdminCode, 'owner-paste-4-admin-add');
  check('admin, code d’admin d’un autre : « Équipe › Ajouter un admin » (lien)', r.msg === "C'est un code d'admin : il se colle dans Équipe › Ajouter un admin." && (await r.p.$$('#backupMsg button')).length === 1, r.msg);
  await r.p.close();
  r = await paste({ redactionAdmin: { ...ADMIN, removedAt: 5 } }, K.mine.code, 'owner-paste-5-removed');
  check('admin retiré : « Recevoir dans les Options » d’abord (lien)', r.msg === "Cet ordinateur n'est plus admin de « Service photo — Exemple » : choisissez d'abord « Recevoir dans les Options » dans la page Rédaction." && await untouched(r.p, null), r.msg);
  await r.p.close();
  r = await paste({ redactionAdmin: { ...ADMIN, newsroom: { id: 'x', name: '' }, joining: true, lastPublished: 0 } }, K.mine.code, 'owner-paste-6-joining');
  check('nouvel admin en attente : la page Rédaction demandera le code', r.msg === "C'est un code d'invitation. Cet ordinateur attend d'être ajouté aux admins : la page Rédaction le demandera ensuite." && await untouched(r.p, null), r.msg);
  await r.p.close();
  r = await paste({ redactionAdmin: { ...ADMIN, removedAt: 5 } }, K.otherAdminCode, null);
  check('admin retiré, code d’admin d’un autre : « pas ici »', r.msg.startsWith("C'est un code d'admin : il se colle dans la page Rédaction de l'admin"), r.msg);
  await r.p.close();

  // --- Poste relié ---
  r = await paste({ redactionTrust: TRUST }, K.mine.code, 'owner-paste-7-linked-same');
  check('relié, même rédaction : « Cet ordinateur reçoit déjà « … » »', r.msg === 'Cet ordinateur reçoit déjà « Service photo — Exemple » : rien à faire ici.' && await untouched(r.p, TRUST), r.msg);
  await r.p.close();
  r = await paste({ redactionTrust: TRUST }, K.other.code, 'owner-paste-8-linked-other');
  check('relié, autre rédaction : « Délier » d’abord, rien de changé', r.msg === "C'est le code d'invitation de « Agence Autre ». Cet ordinateur reçoit « Service photo — Exemple » : pour recevoir « Agence Autre », choisissez d'abord « Délier » dans « Configuration de la rédaction », plus bas." && await untouched(r.p, TRUST), r.msg);
  await r.p.close();
  r = await paste({ redactionTrust: TRUST }, K.otherAdminCode, null);
  check('relié, code d’admin : « pas ici »', r.msg.startsWith("C'est un code d'admin : il se colle dans la page Rédaction de l'admin"), r.msg);
  await r.p.close();

  // --- Poste neuf ---
  r = await paste({}, K.mine.code, null);
  check('poste neuf : le code va dans « Configuration de la rédaction »', r.msg.startsWith("C'est le code d'invitation de votre rédaction") && (await r.p.inputValue('#redactionCode')) === K.mine.code && r.field === '', r.msg);
  await r.p.close();

  // --- Anglais : les mêmes cas ont leur texte ---
  r = await paste({ redactionAdmin: ADMIN, lang: 'en' }, K.other.code, null);
  check('EN : admin, autre rédaction', r.msg === 'This is the invitation code of another newsroom. This computer manages “Service photo — Exemple”: to receive the other one, first choose “Stop administering on this computer…” on the Newsroom page.', r.msg);
  await r.p.close();

  check('aucune erreur de page', !errs.length, JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log('ÉCHEC exception', e && e.stack); process.exit(1); });
