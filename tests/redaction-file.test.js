// Accès au fichier de rédaction (redaction-file.js), évalué dans popup.html. Deux pages : une avec la doublure en
// mémoire (installée par addInitScript), une avec le vrai module. Les fenêtres d'autorisation n'existant pas en mode
// sans écran, le vrai module est exercé avec des descripteurs du stockage privé de l'origine (OPFS), qui sont de vrais
// FileSystemFileHandle, et avec de faux sélecteurs et de fausses autorisations.
const { launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);

const DOUBLE = () => {
  const calls = [];
  globalThis.__calls = calls;
  globalThis.__redactionFileDouble = {
    api: true,
    supported() { calls.push(['supported']); return this.api; },
    async pick() { calls.push(['pick']); return { name: 'doublure.tabulapix' }; },
    async state() { calls.push(['state']); return 'prompt'; },
    async read(o) { calls.push(['read', o]); return { ok: true, text: 'texte de la doublure', name: 'doublure.tabulapix', modified: 1 }; },
    async pickText() { calls.push(['pickText']); return 'texte importé'; },
    async saveAs(t, n) { calls.push(['saveAs', t, n]); return true; },
    async write(t, o) { calls.push(['write', t, o]); return { ok: true }; },
    async readWritten(o) { calls.push(['readWritten', o]); return { ok: false, reason: 'missing' }; },
    async forget(w) { calls.push(['forget', w]); },
  };
};

(async () => {
  const { ctx, sw, id } = await launch(EXT, { acceptDownloads: true });
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'fr' }));
  const errs = [];
  const open = async (init) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    if (init) await p.addInitScript(init);
    await p.goto(`chrome-extension://${id}/popup.html`);
    return p;
  };

  // --- Avec la doublure ---
  const d = await open(DOUBLE);
  const r = await d.evaluate(() => RedactionFile.read({ ask: false }));
  check('délégation', r.ok && r.text === 'texte de la doublure', JSON.stringify(r));

  const all = await d.evaluate(async () => {
    __calls.length = 0;
    const out = [RedactionFile.supported(), await RedactionFile.pick(), await RedactionFile.state(), await RedactionFile.pickText(),
      await RedactionFile.saveAs('t', 'n'), await RedactionFile.write('t2', { ask: true }), await RedactionFile.readWritten({ ask: false })];
    await RedactionFile.forget('write');
    return { out, calls: __calls };
  });
  check('délégation de chaque méthode, mêmes arguments',
    JSON.stringify(all.calls) === JSON.stringify([['supported'], ['pick'], ['state'], ['pickText'], ['saveAs', 't', 'n'], ['write', 't2', { ask: true }], ['readWritten', { ask: false }], ['forget', 'write']])
    && all.out[0] === true && all.out[1].name === 'doublure.tabulapix' && all.out[2] === 'prompt' && all.out[3] === 'texte importé' && all.out[6].reason === 'missing', JSON.stringify(all));

  const no = await d.evaluate(async () => {
    __redactionFileDouble.api = false; __calls.length = 0;
    const supported = RedactionFile.supported();
    const text = supported ? null : await RedactionFile.pickText();
    return { supported, text, calls: __calls.map((c) => c[0]) };
  });
  check('sans API : supported() faux, repli sur pickText', no.supported === false && no.text === 'texte importé' && no.calls.includes('pickText'), JSON.stringify(no));

  // --- Vrai module ---
  const p = await open();
  const v = await p.evaluate(async () => ({
    supported: RedactionFile.supported(), state: await RedactionFile.state(),
    read: await RedactionFile.read({ ask: false }), written: await RedactionFile.readWritten({ ask: false }),
    write: await RedactionFile.write('x', { ask: false }),
  }));
  check('vrai module sans descripteur', v.supported === true && v.state === 'none' && v.read.ok === false && v.read.reason === 'none'
    && v.written.reason === 'none' && v.write.reason === 'none', JSON.stringify(v));

  // Choix et lecture ; le descripteur reste après rechargement de la page ; fichier disparu ; oubli.
  const picked = await p.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const h = await root.getFileHandle('redac.tabulapix', { create: true });
    const w = await h.createWritable(); await w.write('contenu lu'); await w.close();
    window.showOpenFilePicker = async () => [h];
    return RedactionFile.pick();
  });
  await p.reload();
  const kept = await p.evaluate(async () => {
    const out = { state: await RedactionFile.state(), read: await RedactionFile.read({ ask: false }) };
    await (await navigator.storage.getDirectory()).removeEntry('redac.tabulapix');
    out.gone = await RedactionFile.read({ ask: false });
    await RedactionFile.forget('read');
    out.after = await RedactionFile.state();
    return out;
  });
  check('choisir puis lire, descripteur gardé après rechargement', picked && picked.name === 'redac.tabulapix' && kept.state === 'granted'
    && kept.read.ok && kept.read.text === 'contenu lu' && kept.read.name === 'redac.tabulapix' && kept.read.modified > 0, JSON.stringify([picked, kept]));
  check('fichier disparu : missing', kept.gone.ok === false && kept.gone.reason === 'missing', JSON.stringify(kept.gone));
  check('oubli : none', kept.after === 'none', kept.after);

  // Publication : enregistrer sous, réécrire, relire.
  const pub = await p.evaluate(async () => {
    const h = await (await navigator.storage.getDirectory()).getFileHandle('publie.tabulapix', { create: true });
    window.showSaveFilePicker = async (o) => { window.__suggested = o.suggestedName; return h; };
    const out = { saved: await RedactionFile.saveAs('version 1', 'redac.tabulapix'), suggested: window.__suggested };
    out.v1 = await RedactionFile.readWritten({ ask: false });
    out.write = await RedactionFile.write('v2', { ask: false });
    out.v2 = await RedactionFile.readWritten({ ask: false });
    out.readKey = await RedactionFile.state(); // la clé « read » n'est pas touchée
    await RedactionFile.forget('write');
    out.after = await RedactionFile.write('v3', { ask: false });
    return out;
  });
  check('saveAs, write, readWritten', pub.saved === true && pub.suggested === 'redac.tabulapix' && pub.v1.text === 'version 1'
    && pub.write.ok === true && pub.v2.text === 'v2' && pub.readKey === 'none' && pub.after.reason === 'none', JSON.stringify(pub));

  // Premier partage : le dossier choisi d'abord (pickSave, showDirectoryPicker), le fichier y est créé vide puis écrit ;
  // autorisation d'écrire demandée à part (askWrite). Un fichier non vide de ce nom n'est jamais touché : rendu tel quel
  // ({ exists }) ; un autre nom se crée dans le même dossier (saveIn).
  const early = await p.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('partage', { create: true });
    window.showDirectoryPicker = async (o) => { window.__dirOpts = o; return dir; };
    const out = { picked: await RedactionFile.pickSave('redac.tabulapix'), opts: window.__dirOpts };
    out.before = await RedactionFile.readWritten({ ask: false });
    out.ask = await RedactionFile.askWrite();
    out.write = await RedactionFile.write('signé', { ask: false });
    out.after = await RedactionFile.readWritten({ ask: false });
    // Le même nom, maintenant écrit : pas touché, son texte rendu.
    out.exists = await RedactionFile.pickSave('redac.tabulapix');
    out.intact = await (await (await dir.getFileHandle('redac.tabulapix')).getFile()).text();
    out.other = await RedactionFile.saveIn('redac-2.tabulapix');
    out.otherWritten = await RedactionFile.write('ailleurs', { ask: false });
    out.otherText = await (await (await dir.getFileHandle('redac-2.tabulapix')).getFile()).text();
    window.showDirectoryPicker = async () => { throw new DOMException('annulé', 'AbortError'); };
    out.cancel = await RedactionFile.pickSave('x');
    const keep = window.showDirectoryPicker; delete window.showDirectoryPicker;
    out.noApi = await RedactionFile.pickSave('x');
    window.showDirectoryPicker = keep;
    await RedactionFile.forget('write');
    out.askNone = await RedactionFile.askWrite();
    return out;
  });
  check('pickSave : dossier choisi, fichier créé vide puis write ; annulé : null ; sans API : download ; askWrite',
    early.picked === 'picked' && early.opts && early.opts.mode === 'readwrite' && early.before.ok && early.before.text === '' && early.ask.ok
    && early.write.ok && early.after.text === 'signé' && early.cancel === null && early.noApi === 'download' && early.askNone.reason === 'none', JSON.stringify(early));
  check('pickSave : un fichier existant du même nom n’est jamais touché (rendu tel quel) ; saveIn crée un autre nom dans le même dossier',
    early.exists && early.exists.exists && early.exists.exists.text === 'signé' && early.intact === 'signé' && early.other === 'picked' && early.otherWritten.ok && early.otherText === 'ailleurs', JSON.stringify(early));

  // Fichier déjà publié choisi par le sélecteur d'ouverture (pickWrite) : gardé comme « write », contenu intact.
  const opened = await p.evaluate(async () => {
    const h = await (await navigator.storage.getDirectory()).getFileHandle('existant.tabulapix', { create: true });
    const out0 = await h.createWritable(); await out0.write('version 5'); await out0.close();
    const keepOpen = window.showOpenFilePicker;
    window.showOpenFilePicker = async () => [h];
    const out = { picked: await RedactionFile.pickWrite(), read: await RedactionFile.readWritten({ ask: false }), readKey: await RedactionFile.state() };
    out.write = await RedactionFile.write('version 6', { ask: true });
    out.after = (await (await h.getFile()).text());
    window.showOpenFilePicker = async () => { throw new DOMException('annulé', 'AbortError'); };
    out.cancel = await RedactionFile.pickWrite();
    window.showOpenFilePicker = keepOpen;
    await RedactionFile.forget('write');
    return out;
  });
  check('pickWrite : fichier existant gardé comme fichier publié, intact, puis réécrit ; annulé : null ; clé « read » non touchée',
    opened.picked && opened.picked.name === 'existant.tabulapix' && opened.read.text === 'version 5' && opened.readKey === 'none'
    && opened.write.ok && opened.after === 'version 6' && opened.cancel === null, JSON.stringify(opened));

  // Autorisations : rien n'est demandé sans ask ; refus et erreurs DOM convertis.
  const perm = await p.evaluate(async () => {
    const proto = FileSystemHandle.prototype;
    const h = await (await navigator.storage.getDirectory()).getFileHandle('droits.tabulapix', { create: true });
    window.showOpenFilePicker = async () => [h];
    window.showSaveFilePicker = async () => h;
    await RedactionFile.pick();
    await RedactionFile.saveAs('a', 'a');
    let asked = [], answer = 'granted';
    proto.queryPermission = async () => 'prompt';
    proto.requestPermission = async (o) => { asked.push(o.mode); return answer; };
    const out = { state: await RedactionFile.state(), quiet: await RedactionFile.read({ ask: false }), quietWrite: await RedactionFile.write('b', { ask: false }) };
    out.quietAsked = asked.length;
    out.askWrite = await RedactionFile.askWrite();
    out.askWriteMode = asked.pop();
    out.read = await RedactionFile.read({ ask: true });
    out.write = await RedactionFile.write('b', { ask: true });
    out.asked = asked;
    answer = 'denied';
    out.refused = await RedactionFile.read({ ask: true });
    proto.requestPermission = async () => { throw new DOMException('sans geste', 'SecurityError'); };
    out.noGesture = await RedactionFile.read({ ask: true });
    proto.queryPermission = async () => 'granted';
    h.constructor.prototype.getFile = async () => { throw new DOMException('refus', 'NotAllowedError'); };
    out.notAllowed = await RedactionFile.read({ ask: false });
    return out;
  });
  check('askWrite : demande en écriture', perm.askWrite.ok && perm.askWriteMode === 'readwrite', JSON.stringify(perm));
  check('sans ask : denied et aucune demande', perm.state === 'prompt' && perm.quiet.reason === 'denied' && perm.quietWrite.reason === 'denied' && perm.quietAsked === 0, JSON.stringify(perm));
  check('avec ask : demande en lecture puis en écriture', perm.read.ok && perm.write.ok && JSON.stringify(perm.asked.slice(0, 2)) === '["read","readwrite"]', JSON.stringify(perm));
  check('refus et exceptions DOM : denied', [perm.refused, perm.noGesture, perm.notAllowed].every((x) => x.ok === false && x.reason === 'denied'), JSON.stringify(perm));

  // Annulation des sélecteurs.
  const cancel = await p.evaluate(async () => {
    window.showOpenFilePicker = window.showSaveFilePicker = async () => { throw new DOMException('annulé', 'AbortError'); };
    return { pick: await RedactionFile.pick(), saved: await RedactionFile.saveAs('a', 'a') };
  });
  check('annulation : null et false', cancel.pick === null && cancel.saved === false, JSON.stringify(cancel));

  // Repli <input type="file">.
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => { window.__text = RedactionFile.pickText(); })]);
  await chooser.setFiles({ name: 'r.tabulapix', mimeType: 'application/json', buffer: Buffer.from('importé à la main') });
  const text = await p.evaluate(() => window.__text);
  check('pickText : texte du fichier choisi', text === 'importé à la main', text);
  const none = await p.evaluate(() => {
    const click = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { this.dispatchEvent(new Event('cancel')); };
    return RedactionFile.pickText().finally(() => { HTMLInputElement.prototype.click = click; });
  });
  check('pickText annulé : null', none === null, none);

  // Sans showSaveFilePicker : téléchargement.
  const [dl, saved] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => {
    window.showSaveFilePicker = undefined;
    return RedactionFile.saveAs('à déposer', 'redac.tabulapix');
  })]);
  const body = require('fs').readFileSync(await dl.path(), 'utf8');
  check('saveAs sans API : téléchargement', saved === true && dl.suggestedFilename() === 'redac.tabulapix' && body === 'à déposer', dl.suggestedFilename() + ' ' + body);

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})().catch((e) => { console.log(e); process.exit(1); });
