// Guide quitté en cours, puis repris (redaction.html). « Quitter le guide » ne le termine plus : l'écran et ce qui a été
// tapé restent (redactionAdmin.guide.paused, rien de secret) ; la page en rubriques offre « Reprendre le guide » sous la
// ligne d'édition, au-dessus des Premiers pas. Reprise vérifiée : même onglet, nouvel onglet, après Verrouiller, après le
// carnet fermé ailleurs ; chemin « nouvel admin » (Votre nom, Votre code, Ensuite). Une fois Terminer cliqué, plus rien.
// Le fichier passe par la doublure de redaction-file.js (addInitScript), comme dans redaction-guide.test.js.
const { launch, check, waitStorage } = require('./helpers');
const [EXT] = process.argv.slice(2);
const SHOTS = process.env.FIX_SHOTS || '';

const DOUBLE = () => {
  const calls = [];
  globalThis.__calls = calls;
  globalThis.__inPlace = null;
  globalThis.__redactionFileDouble = {
    supported() { return true; },
    async pick() { return { name: 'redaction.tabulapix' }; },
    async state() { return 'granted'; },
    async read() { return { ok: false, reason: 'none' }; },
    async pickText() { calls.push(['pickText']); return null; },
    async saveAs() { return true; },
    async pickSave(name) { calls.push(['pickSave', name]); globalThis.__inPlace = ''; return 'picked'; },
    async pickWrite() { return null; },
    async askWrite() { return { ok: true }; },
    async write(text) { calls.push(['write', text]); globalThis.__inPlace = text; return { ok: true }; },
    async readWritten() { return typeof globalThis.__inPlace === 'string' ? { ok: true, text: globalThis.__inPlace, name: 'Config photo.tabulapix', modified: 1 } : { ok: false, reason: 'none' }; },
    async forget(w) { if (w === 'write') globalThis.__inPlace = null; },
  };
  globalThis.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { globalThis.__copied.push(t); } }, configurable: true });
};

const PERSO = 'phrase du carnet personnel assez longue';

(async () => {
  const errs = [];
  const watch = (p) => p.on('pageerror', (e) => errs.push(e.message));
  const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.checkVisibility()); }, sel);
  const focused = (p) => p.evaluate(() => document.activeElement && document.activeElement.id);
  const at = (p, step) => p.waitForFunction((s) => !document.getElementById('guide').hidden && [...document.querySelectorAll('#guide .g-screen')].some((x) => !x.hidden && x.dataset.step === s), step, { timeout: 30000 });
  const ready = (p) => p.waitForFunction(() => document.body.dataset.ready === '1');
  const setup = async (lang = 'fr') => {
    const L = await launch(EXT, { viewport: { width: 1100, height: 900 } });
    await L.sw.evaluate((lg) => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: lg, tabGroupsOffer: 'done', redactionEnabled: true, carnetEnabled: true,
      carnetLockMinutes: 240 })), lang);
    L.store = (k) => L.sw.evaluate((key) => chrome.storage.local.get(key).then((d) => d[key]), k);
    const cp = await L.ctx.newPage();
    watch(cp);
    await cp.goto(`chrome-extension://${L.id}/carnet.html`);
    await cp.waitForFunction(() => typeof Carnet !== 'undefined');
    await cp.evaluate((pass) => Carnet.create(pass), PERSO);
    L.cp = cp;
    L.open = async () => {
      const p = await L.ctx.newPage();
      watch(p);
      await p.addInitScript(DOUBLE);
      await p.goto(`chrome-extension://${L.id}/redaction.html`);
      await ready(p);
      return p;
    };
    return L;
  };
  const quit = async (p) => {
    await p.click('#guideQuit');
    await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  };

  // ===== Nouvelle rédaction =====
  const A = await setup();
  let p = await A.open();
  await at(p, 'welcome');
  await p.click('#choiceNew');
  await at(p, 'name');
  await p.fill('#nrName', 'Service photo — Exemple');
  await p.fill('#nrLabel', 'Camille Martin');
  await p.click('#createGo');
  await at(p, 'content');
  await p.click('#gContentGo');
  await at(p, 'file');
  await p.fill('#gPlace', 'Lecteur P: › Photo');
  await quit(p);
  const paused = await A.store('redactionAdmin');
  check('Quitter (écran Fichier) : l’état du guide est gardé, en pause (step file), l’emplacement tapé enregistré',
    paused.guide && paused.guide.step === 'file' && paused.guide.paused === true && !paused.guide.done && paused.teamPlace === 'Lecteur P: › Photo', JSON.stringify(paused.guide));
  check('Quitter : rien de secret dans redactionAdmin.guide', Object.keys(paused.guide).every((k) => ['step', 'paused', 'path', 'bookLater', 'draft'].includes(k)), JSON.stringify(paused.guide));
  check('Quitter : la page en rubriques, « Reprendre le guide » sous la ligne d’édition, au-dessus des Premiers pas',
    await visible(p, '#guideResume') && (await p.textContent('#guideResume')) === 'Reprendre le guide' && await visible(p, '#firstSteps')
    && await p.evaluate(() => { const r = document.getElementById('guideResumeLine'), s = document.getElementById('firstSteps'), e = document.getElementById('edition');
      return Boolean(r.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING) && Boolean(e.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING); }));
  check('Quitter : le focus va au bouton Partager (comme avant)', await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'publishBtn', null, { timeout: 15000 }).then(() => true, () => false));
  check('« Reprendre le guide » : un lien discret, pas un bouton à pixels', await p.evaluate(() => { const b = document.getElementById('guideResume'); return b.classList.contains('link') && !b.classList.contains('pix-go'); }));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/resume-fr-after-quit.png`, fullPage: true });

  // Même onglet : reprise à l'écran Fichier, l'emplacement retrouvé.
  await p.click('#guideResume');
  await at(p, 'file');
  check('Reprendre : de retour à l’écran Fichier, l’emplacement tapé retrouvé, le focus dans le champ, plus de pause',
    (await p.inputValue('#gPlace')) === 'Lecteur P: › Photo' && (await focused(p)) === 'gPlace' && !(await A.store('redactionAdmin')).guide.paused
    && !(await visible(p, '#adminView')));

  // Nouvel onglet.
  await quit(p);
  const p2 = await A.open();
  await p2.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  check('nouvel onglet : la page en rubriques, « Reprendre le guide » proposé', await visible(p2, '#guideResume') && !(await visible(p2, '#guide')));
  await p2.click('#guideResume');
  await at(p2, 'file');
  check('nouvel onglet, Reprendre : l’écran Fichier', (await p2.inputValue('#gPlace')) === 'Lecteur P: › Photo');
  await at(p, 'file'); // l'autre onglet suit
  check('l’autre onglet ouvert suit (storage.onChanged) : il revient au guide aussi', await visible(p, '#gFile'));
  await p2.close();

  // Verrouiller, puis déverrouiller.
  await quit(p);
  await p.click('#lockNow');
  await p.waitForSelector('#lockView:not([hidden])', { timeout: 30000 });
  await p.fill('#unlockPass', PERSO);
  await p.click('#unlockGo');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  check('après Verrouiller puis Déverrouiller : « Reprendre le guide » est toujours là', await visible(p, '#guideResume'));

  // Carnet fermé (verrouillé) depuis le carnet lui-même.
  await A.cp.evaluate(() => Carnet.unlock !== undefined && Carnet.lock());
  await p.waitForSelector('#lockView:not([hidden])', { timeout: 30000 });
  await p.fill('#unlockPass', PERSO);
  await p.click('#unlockGo');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  check('après le carnet fermé ailleurs : « Reprendre le guide » est toujours là', await visible(p, '#guideResume'));

  // Quitté à l'écran Rédaction (clé créée) : les noms tapés et pas encore validés sont retrouvés.
  await p.click('#guideResume');
  await at(p, 'file');
  await p.click('#gFileBack');
  await at(p, 'content');
  await p.click('#gContentBack');
  await at(p, 'name');
  await p.fill('#nrName', 'Service photo — Exemple corrigé');
  await quit(p);
  check('Quitter à l’écran Rédaction : le nom tapé est gardé dans l’état du guide (draft), pas encore appliqué',
    (await A.store('redactionAdmin')).guide.draft && (await A.store('redactionAdmin')).guide.draft.name === 'Service photo — Exemple corrigé'
    && (await A.store('redactionAdmin')).newsroom.name === 'Service photo — Exemple');
  await p.reload();
  await ready(p);
  await p.click('#guideResume');
  await at(p, 'name');
  check('Reprendre à l’écran Rédaction : le nom tapé retrouvé', (await p.inputValue('#nrName')) === 'Service photo — Exemple corrigé' && (await p.inputValue('#nrLabel')) === 'Camille Martin');
  await p.click('#createGo');
  await at(p, 'content');
  check('Suivant : le nom appliqué, le brouillon effacé', (await A.store('redactionAdmin')).newsroom.name === 'Service photo — Exemple corrigé' && !(await A.store('redactionAdmin')).guide.draft);

  // Terminer : le guide ne revient plus.
  await p.click('#gContentGo');
  await at(p, 'file');
  await p.click('#gPublish');
  await waitStorage(A.sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 30000 });
  await at(p, 'team');
  await p.click('#gFinish');
  await p.waitForSelector('#adminView:not([hidden])', { timeout: 30000 });
  check('Terminer : plus de « Reprendre le guide », guide.done', !(await visible(p, '#guideResume')) && (await A.store('redactionAdmin')).guide.done === true);
  await p.reload();
  await ready(p);
  await p.waitForSelector('#adminView:not([hidden])');
  check('rechargement après Terminer : toujours rien', !(await visible(p, '#guideResume')) && !(await visible(p, '#guide')));

  // Quitté puis partagé depuis la page : la reprise mène à Équipe (le guide suit la rédaction).
  const B = await setup('en');
  let b = await B.open();
  await at(b, 'welcome');
  await b.click('#choiceNew');
  await at(b, 'name');
  await b.fill('#nrName', 'Photo desk — Example');
  await b.fill('#nrLabel', 'Sam Martin');
  await b.click('#createGo');
  await at(b, 'content');
  await quit(b);
  check('EN : « Resume the guide »', (await b.textContent('#guideResume')) === 'Resume the guide');
  if (SHOTS) await b.screenshot({ path: `${SHOTS}/resume-en-after-quit.png`, fullPage: true });
  await b.click('#publishBtn');
  await b.waitForSelector('#publishGo:not([hidden])', { timeout: 30000 });
  await b.click('#publishGo');
  await waitStorage(B.sw, 'redactionAdmin', (v) => v.lastPublished === 1, { timeout: 30000 });
  await b.waitForSelector('#guideResume', { state: 'visible', timeout: 30000 }).catch(() => {});
  check('partagé depuis la page, guide en pause : « Reprendre le guide » reste (il reste l’équipe à inviter)', await visible(b, '#guideResume'));
  await b.click('#guideResume');
  await at(b, 'team');
  check('Reprendre après un partage : l’écran Équipe', await visible(b, '#gTeam'));

  // ===== Nouvel admin =====
  const D = await setup();
  let q = await D.open();
  await at(q, 'welcome');
  await q.click('#choiceJoin');
  await at(q, 'name');
  await q.fill('#nrLabel', 'Zoé Laurentin');
  await q.click('#createGo');
  await at(q, 'code');
  await q.click('#gCodeGo');
  await at(q, 'wait');
  await quit(q);
  const dp = await D.store('redactionAdmin');
  check('nouvel admin, Quitter à « Ensuite » : en pause, chemin noté (join)', dp.guide.paused === true && dp.guide.step === 'wait' && dp.guide.path === 'join', JSON.stringify(dp.guide));
  check('nouvel admin : la page d’attente (code, Choisir le fichier), « Reprendre le guide » dessous, pas de Premiers pas',
    await visible(q, '#edJoin') && await visible(q, '#guideResume') && !(await visible(q, '#firstSteps')));
  if (SHOTS) await q.screenshot({ path: `${SHOTS}/resume-fr-join-after-quit.png`, fullPage: true });
  await q.reload();
  await ready(q);
  await q.waitForSelector('#adminView:not([hidden])');
  await q.click('#guideResume');
  await at(q, 'wait');
  check('nouvel admin, Reprendre : l’écran « En attente d’ajout »', (await q.textContent('#gWait .g-title')) === "En attente d'ajout");

  console.log('erreurs', JSON.stringify(errs));
  await A.ctx.close();
  await B.ctx.close();
  await D.ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
