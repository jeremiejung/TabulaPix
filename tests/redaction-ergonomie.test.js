// Ergonomie de la configuration de la rédaction (critique de décembre 2026) : encart des Options selon l'ordinateur
// (admin sans liaison : pas d'étapes pour se relier à sa propre rédaction ; iconographe relié : pas de « Je publie… » ;
// pas de « Enregistré » sur la case), erreurs qui restent jusqu'à la prochaine action, code reconnu qui redevient
// neutre après un fichier refusé ; mesures : bords des contrôles à 3:1 au moins (champs, boutons secondaires, cellules
// du tableau, champ de lieu du carnet) en clair et en sombre, cibles d'au moins 24 px (bandeau « Voir les
// changements » · « Plus tard », cases et en-têtes du tableau, cellules). Données fictives.
const { launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);

const DOUBLE = () => {
  globalThis.__redactionFileDouble = {
    supported() { return true; },
    async pick() { return { name: 'redaction.tabulapix' }; },
    async state() { return 'granted'; },
    async read() { return { ok: true, text: globalThis.__fileText, name: 'redaction.tabulapix', modified: 1 }; },
    async pickText() { return globalThis.__fileText ?? null; },
    async saveAs() { return true; }, async pickSave() { return 'picked'; }, async pickWrite() { return null; },
    async askWrite() { return { ok: true }; }, async write() { return { ok: true }; },
    async readWritten() { return { ok: false, reason: 'none' }; }, async forget() {},
  };
};

// Contraste du bord d'un élément avec le fond de part et d'autre (le sien, celui de son parent), au pire des deux.
// Couleurs calculées : rgb(a) ou color(srgb …) ; fonds transparents composés jusqu'au premier fond opaque.
const MEASURE = () => {
  const parse = (c) => {
    let m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
    m = /color\(srgb ([^)]+)\)/.exec(c);
    if (m) { const v = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; }
    return null;
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let base = matchMedia('(prefers-color-scheme: dark)').matches ? [18, 18, 18, 1] : [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  globalThis.edgeRatio = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const outside = bgOf(el.parentElement), inside = bgOf(el);
    const edge = parse(getComputedStyle(el).borderTopColor);
    const onOut = over(edge, outside), onIn = over(edge, inside);
    return Math.round(Math.min(ratio(onOut, outside), ratio(onIn, inside)) * 100) / 100;
  };
  globalThis.boxOf = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; };
};

const PERSO = 'phrase du carnet personnel assez longue';

(async () => {
  for (const dark of [false, true]) {
    const theme = dark ? 'sombre' : 'clair';
    const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 900 }, colorScheme: dark ? 'dark' : 'light' });
    await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true, carnetLockMinutes: 240 })));
    const errs = [];
    const watch = (p) => p.on('pageerror', (e) => errs.push(e.message));
    const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);

    // --- Carnet : champ de lieu et champs du formulaire ---
    const cp = await ctx.newPage();
    watch(cp);
    await cp.addInitScript(MEASURE);
    await cp.goto(`chrome-extension://${id}/carnet.html`);
    await cp.waitForFunction(() => typeof Carnet !== 'undefined');
    await cp.evaluate((pass) => Carnet.create(pass), PERSO);
    await cp.reload();
    await cp.waitForFunction(() => typeof Carnet !== 'undefined' && Carnet.isUnlocked(), null, { timeout: 15000 });
    await cp.waitForSelector('#where', { state: 'visible', timeout: 15000 });
    const carnet = await cp.evaluate(() => ({ where: edgeRatio('#where'), input: edgeRatio('#pfLast'), secondary: edgeRatio('#lockNow') }));
    check(`mesures (${theme}) : carnet, champ de lieu, champ du formulaire et bouton secondaire à 3:1 au moins`, Object.values(carnet).every((r) => r >= 3), JSON.stringify(carnet));

    // --- Page Rédaction : tableau du carnet de la rédaction ---
    await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true }));
    const p = await ctx.newPage();
    watch(p);
    await p.addInitScript(DOUBLE);
    await p.addInitScript(MEASURE);
    await p.goto(`chrome-extension://${id}/redaction.html`);
    await p.waitForFunction(() => document.body.dataset.ready === '1');
    await p.waitForSelector('#guide:not([hidden])', { timeout: 15000 });
    await p.click('#choiceNew');
    await p.fill('#nrName', 'Service photo — Exemple');
    await p.fill('#nrLabel', 'Camille Martin');
    await p.click('#createGo');
    await p.waitForSelector('#gContent:not([hidden])', { timeout: 30000 });
    await p.click('#guideQuit');
    await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
    await p.click('#rubs a[data-rub="carnet"]');
    const code = await p.evaluate(() => encodeCode(CARNET_CODE_PREFIX, 1, { people: [{ firstName: 'Ana', lastName: 'Quillevere', email: 'ana.q@example.org' }, { firstName: 'Lou', lastName: 'Ferrand' }] }));
    await p.fill('#codeIn', code);
    await p.click('#codeGo');
    await p.waitForFunction(() => document.querySelectorAll('#bookTable tr[data-rid]').length === 2, null, { timeout: 15000 });
    await p.mouse.click(5, 5); // aucun champ en focus (bord au repos)
    const table = await p.evaluate(() => ({ cell: edgeRatio('#bookTable tr[data-rid] [data-f="email"]'), notes: edgeRatio('#bookTable tr[data-rid] [data-f="notes"]'),
      code: edgeRatio('#codeIn'), secondary: edgeRatio('#importBtn'), filter: edgeRatio('#bookFilter') }));
    check(`mesures (${theme}) : cellules du tableau au repos, champs et boutons secondaires de la page Rédaction à 3:1 au moins`, Object.values(table).every((r) => r >= 3), JSON.stringify(table));
    const targets = await p.evaluate(() => ({ hit: boxOf('#bookTable tr[data-rid] .adm-hit'), all: boxOf('#bookTable thead .adm-hit'), sort: boxOf('#bookTable th button[data-sort="lastName"]'),
      cell: boxOf('#bookTable tr[data-rid] [data-f="firstName"]'), from: [...document.querySelectorAll('#bookTable td.adm-from')].every((td) => { const r = document.createRange(); r.selectNodeContents(td); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size === 1; }) }));
    check(`mesures (${theme}) : cases du tableau (cible), en-têtes de tri et cellules d’au moins 24 px ; provenance sur une ligne`,
      targets.hit[0] >= 24 && targets.hit[1] >= 24 && targets.all[0] >= 24 && targets.all[1] >= 24 && targets.sort[1] >= 24 && targets.cell[1] >= 24 && targets.from, JSON.stringify(targets));
    await p.close();

    // --- Options : encart de la rédaction ---
    const pop = await ctx.newPage();
    watch(pop);
    await pop.addInitScript(DOUBLE);
    await pop.addInitScript(MEASURE);
    await pop.goto(`chrome-extension://${id}/popup.html`);
    await pop.waitForSelector('#list li');
    await pop.click('#settings');
    await pop.waitForSelector('#redactionOn');
    // Ordinateur d'admin (clé créée ci-dessus), pas relié : « Administrer la rédaction » seul, sans les étapes.
    await pop.waitForSelector('#redactionAdminOpen', { state: 'visible' });
    check(`options (${theme}) : ordinateur d’admin pas relié, pas d’étapes « Code d’invitation » / « Fichier », « Administrer la rédaction » seul`,
      !(await visible(pop, '#redactionSteps')) && (await pop.textContent('#redactionAdminOpen')).trim() === 'Administrer la rédaction' && await visible(pop, '#redactionAdminOpen'));
    const popup = await pop.evaluate(() => ({ secondary: edgeRatio('#redactionAdminOpen'), search: edgeRatio('#q'), field: edgeRatio('.field select, .field input') }));
    check(`mesures (${theme}) : Options, bouton secondaire, champ de recherche et champs à 3:1 au moins`, Object.values(popup).every((r) => r >= 3), JSON.stringify(popup));
    if (dark) { console.log('erreurs', JSON.stringify(errs)); await ctx.close(); continue; }

    // Iconographe pas encore relié : les deux étapes ; une erreur reste.
    await sw.evaluate(() => chrome.storage.local.remove('redactionAdmin'));
    await pop.waitForSelector('#redactionSteps:not([hidden])');
    check('options : la case ne dit pas « Enregistré »', !(await pop.$('#redactionSaved')) && !(await pop.textContent('.redaction-on')).includes('Enregistré'));
    await pop.fill('#redactionCode', 'TabulaPix-redaction:1:abime');
    const bad = await pop.textContent('#redactionCodeState');
    await pop.waitForTimeout(16000);
    check('erreur qui reste : « Code incomplet… » toujours là après 16 s, puis effacée par la saisie suivante', bad === 'Code incomplet. Recopiez-le en entier depuis le message.'
      && (await pop.textContent('#redactionCodeState')) === bad && await visible(pop, '#redactionCodeState'), bad);
    // Code reconnu, puis fichier signé par une autre clé : refusé, le « ✓ nom » redevient neutre.
    const forged = await pop.evaluate(async () => {
      const a = await redactionGenerateKey(), b = await redactionGenerateKey();
      const newsroom = { id: 'nr-exemple', name: 'Service photo — Exemple' };
      const invite = redactionInviteEncode({ newsroom, fp: await redactionFingerprint(a.pub), readKey: redactionNewReadKey() });
      const file = JSON.stringify(await redactionSign({ newsroom, version: 1, publishedAt: '2026-12-28T10:00:00Z', keys: [{ pub: b.pub, label: 'Autre' }], config: {} }, b.priv, b.pub));
      return { invite, file };
    });
    await pop.fill('#redactionCode', forged.invite);
    check('code reconnu : « ✓ Service photo — Exemple »', (await pop.textContent('#redactionCodeState')) === '✓ Service photo — Exemple'
      && await pop.evaluate(() => document.getElementById('redactionCodeState').classList.contains('ok')));
    await pop.evaluate((t) => { globalThis.__fileText = t; }, forged.file);
    await pop.click('#redactionPick');
    await pop.waitForFunction(() => document.getElementById('redactionMsg').textContent !== '');
    const after = await pop.evaluate(() => ({ msg: document.getElementById('redactionMsg').textContent, state: document.getElementById('redactionCodeState').textContent,
      cls: document.getElementById('redactionCodeState').className }));
    check('fichier refusé avec ce code : message d’erreur, le code redevient neutre (sans ✓ ni vert)', /^Ce (code ne correspond plus|fichier vient d'une autre rédaction)/.test(after.msg)
      && after.state === 'Code de « Service photo — Exemple »' && after.cls === 'status', JSON.stringify(after));
    await pop.waitForTimeout(16000);
    check('erreur qui reste : le refus du fichier toujours là après 16 s', (await pop.textContent('#redactionMsg')) === after.msg);
    await pop.click('#redactionStepsCancel');
    check('prochaine action (Annuler) : l’erreur s’efface', (await pop.textContent('#redactionMsg')) === '');

    // Iconographe relié : « Je partage… » devient le lien discret « Devenir admin… » (sans délier) ; bandeau « Voir les
    // changements » · « Plus tard » de 24 px.
    await sw.evaluate(() => chrome.storage.local.set({ redactionEnabled: true, redactionTrust: { newsroomId: 'nr-exemple', name: 'Service photo — Exemple', keys: [], revoked: [],
      lastVersion: 1, appliedAt: 1, lastCheck: Date.now(), lastSeenVersion: 2, publishedAt: '2026-12-28T10:00:00Z', mode: 'linked' } }));
    await pop.waitForFunction(() => document.getElementById('redactionAdminOpen').textContent.trim() === 'Devenir admin…');
    check('options : ordinateur relié (iconographe), lien discret « Devenir admin… », « Délier » à côté', await visible(pop, '#redactionAdminOpen')
      && await pop.evaluate(() => document.getElementById('redactionAdminOpen').classList.contains('link')) && await visible(pop, '#redactionUnlink'));
    await pop.reload();
    await pop.waitForSelector('#redactionBanner:not([hidden])', { timeout: 10000 });
    const banner = await pop.evaluate(() => ({ see: boxOf('#redactionBannerSee'), later: boxOf('#redactionBannerLater'), text: document.getElementById('redactionBannerSee').textContent }));
    check('bandeau : « Voir les changements » et « Plus tard » d’au moins 24 px de haut', banner.text === 'Voir les changements' && banner.see[1] >= 24 && banner.later[1] >= 24, JSON.stringify(banner));
    console.log('erreurs', JSON.stringify(errs));
    await ctx.close();
  }
})().catch((e) => { console.log(e); process.exit(1); });
