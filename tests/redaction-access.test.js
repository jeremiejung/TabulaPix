// Poste d'admin : avertissement de perte avant d'effacer ou de remplacer le carnet personnel (Options, page du carnet,
// configuration d'usine, import), « Sauvegarder mes droits d'admin d'abord » vers redaction.html#equipe, bouton
// « Administrer la rédaction » des Options, « Devenir admin… » sur un ordinateur relié, et entrée au clic droit sur
// l'icône dès que la configuration de la rédaction est activée.
const { launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);

const ENV = { v: 2, kdf: { name: 'Argon2id', m: 65536, t: 3, p: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' }, cipher: { name: 'AES-GCM', iv: 'AAAAAAAAAAAAAAAA' }, data: 'AAAAAAAAAAAAAAAAAAAAAA==' };
const ADMIN = { newsroom: { id: 'nr-exemple', name: 'Exemple' }, keys: [], myPub: 'x', lastPublished: 1, lastPublishedAt: 1, bookChanges: { added: 2, changed: 1, removed: 0 } };
const KEY = 'Vos droits d\'admin seront aussi effacés : sans sauvegarde, vous ne pourrez plus partager la configuration.';
const THREE = KEY + ' 3 fiches de la rédaction pas encore partagées seront perdues.';

(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate((env) => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, redactionEnabled: true, carnet: env })), ENV);
  const errs = [];
  const open = async (page) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`chrome-extension://${id}/${page}`);
    return p;
  };
  const setAdmin = (a) => sw.evaluate((a) => (a ? chrome.storage.local.set({ redactionAdmin: a }) : chrome.storage.local.remove('redactionAdmin')), a);
  const menu = (mid) => sw.evaluate((m) => chrome.contextMenus.update(m, {}).then(() => true, () => false), mid);
  const until = async (fn, want) => { for (let i = 0; i < 80; i++) { if (await fn() === want) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };
  // Texte et bouton de l'avertissement dans la boîte `box`, lus dès que la boîte paraît (l'avertissement est déjà là) ;
  // described : la boîte `dlg` le cite dans aria-describedby (lu avec elle).
  const loss = async (p, box, dlg = box) => {
    await p.waitForSelector(box, { state: 'visible' });
    return p.evaluate(([s, d]) => {
      const el = document.querySelector(s + ' .redaction-loss');
      const by = (document.querySelector(d).getAttribute('aria-describedby') || '').split(/\s+/);
      return { seen: Boolean(el && el.checkVisibility()), text: el ? el.querySelector('p')?.textContent || '' : '', button: el ? el.querySelector('button')?.textContent || '' : '',
        described: Boolean(el && el.id && by.includes(el.id)) };
    }, [box, dlg]);
  };
  const warned = (l, text) => l.seen && l.text === text && l.button === "Sauvegarder mes droits d'admin d'abord" && l.described;

  // --- Les quatre confirmations, sans puis avec redactionAdmin ---
  const pop = await open('popup.html');
  await pop.waitForSelector('#list li');
  await pop.click('#settings'); await pop.waitForTimeout(400);
  const erase = async () => { await pop.click('#carnetErase'); const l = await loss(pop, '#carnetEraseConfirm'); await pop.click('#carnetEraseCancel'); return l; };
  const factory = async () => { await pop.click('#factoryBtn'); const l = await loss(pop, '#factoryConfirm'); await pop.click('#factoryCancel'); return l; };
  const importStep = async () => {
    await pop.evaluate(async () => {
      const f = await buildConfigExport([...EXPORT_PARTS, CARNET_PART]);
      f.carnet.envelope = { ...f.carnet.envelope, data: 'BBBBBBBBBBBBBBBBBBBBBB==' };
      await showImportConfirm(parseConfigImport(f));
    });
    await pop.click('input[name="importMode"][value="replace"]');
    await pop.check('#importCarnetPart');
    await pop.click('#importOk');
    const l = await loss(pop, '#importCarnetStep', '#importConfirm');
    l.step = await pop.isVisible('#importCarnetStep');
    await pop.click('#importCarnetBack'); await pop.click('#importCancel');
    return l;
  };
  const car = await open('carnet.html');
  await car.waitForSelector('#lockErase:not([hidden])');
  const carnetErase = async () => { await car.click('#lockErase'); const l = await loss(car, '#eraseDialog'); await car.click('#eraseCancel'); return l; };

  check('sans rédaction : Options, pas d’avertissement', !(await erase()).seen);
  check('sans rédaction : configuration d’usine, pas d’avertissement', !(await factory()).seen);
  const i0 = await importStep();
  check('sans rédaction : import qui remplace, pas d’avertissement', i0.step && !i0.seen, JSON.stringify(i0));
  check('sans rédaction : page du carnet, pas d’avertissement', !(await carnetErase()).seen);
  check('sans rédaction : « Je publie… », en lien', (await pop.textContent('#redactionAdminOpen')).trim() === 'Je partage la configuration de ma rédaction…'
    && await pop.evaluate(() => document.getElementById('redactionAdminOpen').classList.contains('link')));
  check('sans rédaction, option cochée : au menu, le carnet et « Administrer la rédaction »', await until(() => menu('open-carnet'), true) && await until(() => menu('open-redaction-admin'), true));

  // --- Ordinateur relié (iconographe), sans clé : « Devenir admin… », discret, sans délier ---
  await sw.evaluate(() => chrome.storage.local.set({ redactionTrust: { newsroomId: 'nr-exemple', name: 'Exemple', keys: [], revoked: [], lastVersion: 1, lastSeenVersion: 1, publishedAt: Date.parse('2026-12-28T10:00:00Z'), mode: 'linked' } }));
  await pop.waitForFunction(() => document.getElementById('redactionAdminOpen').textContent.trim() === 'Devenir admin…', null, { timeout: 5000 }).catch(() => {});
  const become = await pop.evaluate(() => { const b = document.getElementById('redactionAdminOpen'); return { text: b.textContent.trim(), link: b.classList.contains('link'), shown: b.checkVisibility(), unlink: document.getElementById('redactionUnlink').checkVisibility() }; });
  check('relié, sans clé : lien discret « Devenir admin… » visible, « Délier » reste à côté', become.text === 'Devenir admin…' && become.link && become.shown && become.unlink, JSON.stringify(become));
  const [tabB] = await Promise.all([ctx.waitForEvent('page'), pop.click('#redactionAdminOpen')]);
  check('« Devenir admin… » : ouvre la page Rédaction, sans délier', tabB.url().includes('/redaction.html') && Boolean(await sw.evaluate(() => chrome.storage.local.get('redactionTrust').then((d) => d.redactionTrust))), tabB.url());
  await tabB.close();
  check('relié, sans clé : « Administrer la rédaction » au menu de l’icône', await menu('open-redaction-admin'));
  await sw.evaluate(() => chrome.storage.local.remove('redactionTrust'));

  await setAdmin(ADMIN);
  await pop.waitForTimeout(300);
  for (const [label, fn] of [['Options', erase], ['configuration d’usine', factory], ['import qui remplace', importStep], ['page du carnet', carnetErase]]) {
    const l = await fn();
    check(`avec rédaction : ${label}, la ligne (3 fiches) et le bouton`, warned(l, THREE), JSON.stringify(l));
  }
  await setAdmin({ ...ADMIN, bookChanges: { added: 0, changed: 0, removed: 0 } });
  const none = await erase();
  check('sans changement en attente : la première phrase seule', warned(none, KEY), JSON.stringify(none));
  await setAdmin({ ...ADMIN, bookChanges: { added: 1, changed: 0, removed: 0 } });
  const one = await erase();
  check('une seule fiche : au singulier', one.text === KEY + ' Une fiche de la rédaction pas encore partagée sera perdue.', one.text);
  // Clé sauvegardée : l'avertissement le dit, avec la date (redactionAdmin.backupAt).
  await setAdmin({ ...ADMIN, bookChanges: { added: 0, changed: 0, removed: 0 }, backupAt: Date.parse('2026-12-20T10:00:00Z') });
  const saved = await erase();
  check('droits d’admin sauvegardés : « Ils ont été sauvegardés le 20 déc. » (la forme de date commune)', saved.text === `Vos droits d'admin seront aussi effacés. Ils ont été sauvegardés le 20 déc.${(new Date().getFullYear() === 2026 ? '' : ' 2026.')}`, saved.text);

  // --- « Sauvegarder mes droits d'admin d'abord » : redaction.html#sauvegarde (Équipe, la sauvegarde ouverte), l'onglet déjà ouvert repris ---
  const pages = () => ctx.pages().filter((x) => x.url().includes('/redaction.html'));
  await pop.click('#carnetErase'); await loss(pop, '#carnetEraseConfirm');
  const [tab] = await Promise.all([ctx.waitForEvent('page'), pop.click('#carnetEraseConfirm .redaction-loss button')]);
  await tab.waitForLoadState();
  check('sauvegarder d’abord : ouvre redaction.html#sauvegarde (Équipe, la sauvegarde ouverte), rien d’effacé', /\/redaction\.html#(sauvegarde|equipe)$/.test(tab.url())
    && await sw.evaluate(async () => 'carnet' in await chrome.storage.local.get(null)), tab.url());
  await tab.evaluate(() => { history.replaceState(null, '', '#partage'); window.__meme = true; });
  await pop.click('#carnetEraseConfirm .redaction-loss button'); await pop.waitForTimeout(500);
  check('sauvegarder d’abord : onglet repris sur #sauvegarde, sans rechargement', pages().length === 1 && /#(sauvegarde|equipe)$/.test(tab.url())
    && await tab.evaluate(() => window.__meme === true), pages().map((x) => x.url()).join(' '));

  // --- Options : « Administrer la rédaction » ---
  check('avec rédaction : bouton secondaire « Administrer la rédaction »', (await pop.textContent('#redactionAdminOpen')).trim() === 'Administrer la rédaction'
    && await pop.evaluate(() => document.getElementById('redactionAdminOpen').className === 'secondary'), await pop.textContent('#redactionAdminOpen'));
  await pop.click('#redactionAdminOpen'); await pop.waitForTimeout(500);
  check('« Administrer la rédaction » : l’onglet Rédaction déjà ouvert est repris', pages().length === 1, String(pages().length));
  await tab.close();
  const [tab2] = await Promise.all([ctx.waitForEvent('page'), pop.click('#redactionAdminOpen')]);
  check('« Administrer la rédaction » : ouvre redaction.html', tab2.url().includes('/redaction.html'), tab2.url());
  await tab2.close();

  // --- Menu du clic droit sur l'icône ---
  check('menu : les deux entrées', await until(() => menu('open-redaction-admin'), true) && await menu('open-carnet'));
  const [tab3] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }), sw.evaluate(() => chrome.contextMenus.onClicked.dispatch({ menuItemId: 'open-redaction-admin' }, {}))]);
  check('menu : « Administrer la rédaction » ouvre la page', tab3.url().includes('/redaction.html'), tab3.url());
  await tab3.close();
  await sw.evaluate(() => chrome.storage.local.set({ carnetEnabled: false }));
  check('menu : carnet désactivé, l’administration reste', await until(() => menu('open-carnet'), false) && await menu('open-redaction-admin'));
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: false }));
  check('menu : option décochée, plus d’entrée', await until(() => menu('open-redaction-admin'), false));
  await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));
  check('menu : option recochée, l’entrée revient', await until(() => menu('open-redaction-admin'), true));
  await setAdmin(null);
  check('menu : plus de rédaction, option cochée : l’entrée reste (devenir admin, ou partager)', await until(() => menu('open-redaction-admin'), true));
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
