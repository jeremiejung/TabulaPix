// « Importer… » seul : il reconnaît au contenu un export du carnet ou des contacts .vcf (plusieurs à la fois), refuse
// un fichier inconnu ou un mélange export + vCards ; dépôt de fichiers sur la page (voile sans clignotement, glisser
// de texte ignoré, rien pendant une fenêtre) ; carnet vide en guide ; chevron de « + Ajouter une fiche ».
const { PNG, launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 20000 };
const card = (s) => `BEGIN:VCARD\r\nVERSION:3.0\r\n${s.replace(/\n/g, '\r\n')}\r\nEND:VCARD\r\n`;
const vcf = (name, body) => ({ name, mimeType: 'text/vcard', buffer: Buffer.from(body) });

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 900 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => { await Carnet.create('phrase de test assez longue'); openBook(); });
  const ev = (f, a) => p.evaluate(f, a);
  const msg = () => p.textContent('#bookMsg');

  // --- Carnet vide : le guide ---
  const g = await ev(() => { const e = document.getElementById('empty'); return { shown: !e.hidden, guide: e.classList.contains('guide'), headings: e.querySelectorAll('h3').length, role: e.getAttribute('role'), label: e.getAttribute('aria-label'), buttons: e.querySelectorAll('button').length, sel: document.getElementById('selBtn').getClientRects().length,
    go: e.querySelector('button.primary')?.textContent, drop: e.querySelector('.guide-drop')?.textContent,
    help: [...e.querySelectorAll('.guide-help li')].map((li) => li.textContent), dashed: getComputedStyle(e).borderTopStyle }; });
  check('carnet vide : « Importer des contacts… », « ou déposez vos fichiers .vcf ici », région nommée', g.shown && g.guide && g.role === 'region' && g.label === 'Importer des contacts' && g.go === 'Importer des contacts…'
    && g.drop === 'ou déposez vos fichiers .vcf ici' && g.dashed === 'dashed', JSON.stringify(g));
  check('carnet vide : ni titre ni second « + Ajouter une fiche », « Sélectionner » caché', g.headings === 0 && g.buttons === 1 && g.sel === 0, JSON.stringify(g));
  check('carnet vide : trois aides (Contacts Mac, Google Contacts, Outlook)', g.help.length === 3 && /^Contacts \(Mac\).*Fichier › Exporter › Exporter une vCard/.test(g.help[0]) && /^Google Contacts : Exporter › vCard/.test(g.help[1]) && /^Outlook/.test(g.help[2]), JSON.stringify(g.help));
  const picked = await ev(() => new Promise((res) => { const f = document.getElementById('importFile'); const on = (e) => { e.preventDefault(); f.removeEventListener('click', on); res(true); }; f.addEventListener('click', on); document.querySelector('#empty button.primary').click(); setTimeout(() => res(false), 500); }));
  check('« Importer des contacts… » du guide ouvre le sélecteur de « Importer… »', picked);
  await ev(() => { document.getElementById('where').value = 'zzz'; render(); });
  check('carnet vide filtré : toujours le guide (aucune fiche du tout)', await ev(() => document.getElementById('empty').classList.contains('guide')));
  await ev(() => { document.getElementById('where').value = ''; render(); });

  // Une fiche ajoutée : « Sélectionner » revient (et reste sous un filtre sans résultat) ; retirée, il repart ; « Annuler » le ramène.
  const sel = () => p.isVisible('#selBtn');
  await ev(async () => { await Carnet.save({ lastName: 'Seule' }); people = Carnet.list(); render(); });
  const one = await sel();
  await ev(() => { document.getElementById('where').value = 'zzz'; render(); });
  check('une fiche : « Sélectionner » visible, même sous un filtre sans résultat', one && await sel() && await ev(() => !document.getElementById('empty').hasAttribute('role')));
  await ev(() => { document.getElementById('where').value = ''; render(); });
  await ev(async () => { for (const q of Carnet.list()) await Carnet.remove(q.id); people = Carnet.list(); render(); });
  check('plus de fiche : « Sélectionner » de nouveau caché', !(await sel()));

  // --- « Importer… » : des .vcf, plusieurs à la fois ---
  await p.setInputFiles('#importFile', [vcf('a.vcf', card('N:Alpha;Ana')), vcf('b.vcf', card('N:Beta;Bo') + card('N:Gamma;Gil'))]);
  await p.waitForSelector('#vcardDialog[open]', T);
  check('deux .vcf d’un coup : l’aperçu des contacts, les deux fichiers lus ensemble', /à ajouter : 3/.test(await p.textContent('#vcSummary')) && /a\.vcf, b\.vcf/.test(await p.textContent('#vcFiles')), await p.textContent('#vcSummary'));
  await p.click('#vcAdd');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  check('ajout : trois fiches, « Sélectionner » visible après l’import', (await ev(() => Carnet.list().length)) === 3 && await sel());
  // Reconnu au contenu : un .txt qui contient des vCards.
  await p.setInputFiles('#importFile', [{ name: 'export.txt', mimeType: 'text/plain', buffer: Buffer.from('\ufeff' + card('N:Delta;Dan')) }]);
  await p.waitForSelector('#vcardDialog[open]', T);
  check('fichier .txt commençant par BEGIN:VCARD : reconnu comme contacts', /à ajouter : 1/.test(await p.textContent('#vcSummary')));
  await p.click('#vcCancel');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });

  // --- « Importer… » : un export du carnet → la fenêtre habituelle ---
  const exp = await ev(async () => JSON.stringify(await Carnet.exportSealed('phrase du fichier assez longue', null)));
  await p.setInputFiles('#importFile', [{ name: 'tabulapix-carnet.json', mimeType: 'application/json', buffer: Buffer.from(exp) }]);
  await p.waitForSelector('#importDialog[open]', T);
  check('export du carnet : la fenêtre « Importer un carnet » (phrase du fichier)', !(await p.isHidden('#imAsk')) && /tabulapix-carnet\.json/.test(await p.textContent('#imFileName')));
  await p.click('#imAskCancel');
  await p.waitForSelector('#importDialog', { state: 'hidden', ...T });
  // Même export sous un autre nom, sans extension : reconnu au contenu.
  await p.setInputFiles('#importFile', [{ name: 'sauvegarde', mimeType: 'application/octet-stream', buffer: Buffer.from(exp) }]);
  await p.waitForSelector('#importDialog[open]', T);
  check('export sans extension : reconnu au contenu', !(await p.isHidden('#imAsk')) && /sauvegarde/.test(await p.textContent('#imFileName')), await p.textContent('#imFileName'));
  await p.click('#imAskCancel');
  await p.waitForSelector('#importDialog', { state: 'hidden', ...T });

  // --- refus ---
  const before = await ev(() => Carnet.list().length);
  await p.setInputFiles('#importFile', [{ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) }]);
  await p.waitForFunction(() => /photo\.jpg/.test(document.getElementById('bookMsg').textContent), null, T);
  check('fichier inconnu : « … n’est ni un contact .vcf ni un export TabulaPix », en erreur', (await msg()) === '« photo.jpg » n\'est ni un contact .vcf ni un export TabulaPix : rien n\'a été importé.'
    && await ev(() => document.getElementById('bookMsg').classList.contains('err')), await msg());
  await p.setInputFiles('#importFile', [{ name: 'carnet.json', mimeType: 'application/json', buffer: Buffer.from(exp) }, vcf('c.vcf', card('N:Eps;Eli'))]);
  await p.waitForFunction(() => /séparément/.test(document.getElementById('bookMsg').textContent), null, T);
  check('export et .vcf ensemble : importer séparément, rien d’ouvert', !(await p.isVisible('#importDialog')) && !(await p.isVisible('#vcardDialog')), await msg());
  await p.setInputFiles('#importFile', [{ name: 'un.json', mimeType: 'application/json', buffer: Buffer.from(exp) }, { name: 'deux.json', mimeType: 'application/json', buffer: Buffer.from(exp) }]);
  await p.waitForFunction(() => /un par un/.test(document.getElementById('bookMsg').textContent), null, T);
  check('deux exports : un par un', (await ev(() => Carnet.list().length)) === before);

  // --- Dépôt sur la page ---
  const drag = (type, files, text, target = 'listPane') => ev(([type, files, text, target]) => {
    const dt = new DataTransfer();
    for (const f of files || []) dt.items.add(new File([f.body], f.name, { type: f.type }));
    if (text) dt.setData('text/plain', text);
    const e = new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true });
    document.getElementById(target).dispatchEvent(e);
    return { prevented: e.defaultPrevented, veil: !document.getElementById('dropVeil').hidden };
  }, [type, files, text, target]);
  const f1 = [{ name: 'depot.vcf', type: 'text/vcard', body: card('N:Zeta;Zoé') }];
  const e1 = await drag('dragenter', f1, null, 'listPane');
  const e2 = await drag('dragenter', f1, null, 'people'); // entrée dans un enfant
  const l1 = await drag('dragleave', f1, null, 'listPane'); // sortie du parent : le voile reste
  const veil = await ev(() => { const v = document.getElementById('dropVeil'), cs = getComputedStyle(v); return { text: v.textContent, pos: cs.position, border: cs.borderTopStyle }; });
  check('glisser de fichiers : le voile en tirets « Déposez vos contacts .vcf ou un export TabulaPix »', e1.veil && e1.prevented && veil.text === 'Déposez vos contacts .vcf ou un export TabulaPix' && veil.pos === 'fixed' && veil.border === 'dashed', JSON.stringify({ e1, veil }));
  check('entrée dans un enfant puis sortie du parent : le voile ne clignote pas', e2.veil && l1.veil);
  const l2 = await drag('dragleave', f1, null, 'people');
  check('sortie du dernier élément : le voile disparaît', !l2.veil);
  const tx = await drag('dragenter', null, 'du texte');
  const txo = await drag('dragover', null, 'du texte');
  check('glisser de texte : ignoré (ni voile ni refus du navigateur)', !tx.veil && !tx.prevented && !txo.prevented, JSON.stringify({ tx, txo }));
  await drag('dragenter', f1);
  const d = await drag('drop', f1);
  check('dépôt : le voile disparaît', !d.veil && d.prevented);
  await p.waitForSelector('#vcardDialog[open]', T);
  check('dépôt d’un .vcf : l’aperçu des contacts', /à ajouter : 1 \(Zoé Zeta\)/.test(await p.textContent('#vcSummary')), await p.textContent('#vcSummary'));
  const blocked = await drag('dragenter', f1, null, 'vcardDialog');
  check('fenêtre ouverte : pas de voile', !blocked.veil);
  await p.click('#vcCancel');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  await p.click('#addBtn'); await p.waitForSelector('#personForm:not([hidden])', T);
  const inForm = await drag('dragenter', f1, null, 'personForm');
  check('formulaire ouvert : pas de voile', !inForm.veil);
  await p.click('#pfCancel');
  await ev(() => Carnet.lock()); await p.waitForSelector('#lockView:not([hidden])', T);
  const locked = await drag('dragenter', f1, null, 'lockView');
  check('carnet verrouillé : pas de voile', !locked.veil);
  await p.fill('#pass1', 'phrase de test assez longue'); await p.click('#lockGo');
  await p.waitForSelector('body:not(.locked)', T);

  // --- Chevron de « + Ajouter une fiche » ---
  const pill = await ev(() => { const a = document.getElementById('addBtn').getBoundingClientRect(), m = document.getElementById('addMore'), r = m.getBoundingClientRect();
    return { h: [a.height, r.height], w: r.width, dashed: getComputedStyle(m).borderTopStyle, joined: Math.abs(a.right - 1 - r.left) < 1.5, popup: m.getAttribute('aria-haspopup'), exp: m.getAttribute('aria-expanded'), label: m.getAttribute('aria-label') }; });
  check('pastille en deux : même hauteur, chevron d’au moins 24 px, en tirets, collé', pill.h[0] === pill.h[1] && pill.w >= 24 && pill.dashed === 'dashed' && pill.joined && pill.popup === 'menu' && pill.exp === 'false' && pill.label === 'Autres façons d\'ajouter', JSON.stringify(pill));
  await p.click('#addMore');
  const menu = await ev(() => ({ open: !document.getElementById('addMenu').hidden, exp: document.getElementById('addMore').getAttribute('aria-expanded'), focus: document.activeElement.id, items: [...document.querySelectorAll('#addMenu [role="menuitem"]')].map((b) => b.textContent) }));
  check('chevron : menu ouvert, « Importer des contacts… », « Coller un code de partage… », focus sur le premier', menu.open && menu.exp === 'true' && menu.focus === 'amImport' && menu.items.join('|') === 'Importer des contacts…|Coller un code de partage…', JSON.stringify(menu));
  await p.keyboard.press('ArrowDown');
  check('↓ : « Coller un code de partage… »', (await ev(() => document.activeElement.id)) === 'amPaste');
  await p.keyboard.press('ArrowDown');
  check('↓ en bas : retour au premier', (await ev(() => document.activeElement.id)) === 'amImport');
  await p.keyboard.press('Escape');
  check('Échap : menu fermé, focus au chevron', (await ev(() => [document.getElementById('addMenu').hidden, document.activeElement.id, document.getElementById('addMore').getAttribute('aria-expanded')].join())) === 'true,addMore,false');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Tab');
  check('Tab : menu fermé, le focus passe à la suite', (await ev(() => [document.getElementById('addMenu').hidden, document.activeElement.id !== 'addMore' && document.activeElement !== document.body].join())) === 'true,true');
  await p.click('#addMore');
  const pickedMenu = await ev(() => new Promise((res) => { const f = document.getElementById('importFile'); const on = (e) => { e.preventDefault(); f.removeEventListener('click', on); res(true); }; f.addEventListener('click', on); document.getElementById('amImport').click(); setTimeout(() => res(false), 500); }));
  check('« Importer des contacts… » : le sélecteur de « Importer… »', pickedMenu && (await ev(() => document.getElementById('addMenu').hidden)));
  await p.click('#addMore');
  await p.click('#amPaste');
  await p.waitForSelector('#setPanel[open]', T);
  check('« Coller un code de partage… » : les Réglages ouverts, le focus dans le champ du code', (await ev(() => document.activeElement.id)) === 'pasteCode');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('setPanel').open, null, T);
  check('carnet non vide : plus de guide', await ev(() => document.getElementById('empty').hidden));

  // --- EN ---
  await sw.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await p.reload(); await p.waitForSelector('body:not(.locked)', T);
  const en = await ev(() => ({ drop: document.getElementById('dropVeil').textContent, more: document.getElementById('addMore').getAttribute('aria-label'), items: [...document.querySelectorAll('#addMenu [role="menuitem"]')].map((b) => b.textContent) }));
  check('EN : drop veil, caret label, menu items', en.drop === 'Drop your .vcf contacts or a TabulaPix export' && en.more === 'Other ways to add' && en.items.join('|') === 'Import contacts…|Paste a share code…', JSON.stringify(en));
  await p.setInputFiles('#importFile', [{ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff]) }]);
  await p.waitForFunction(() => /photo\.jpg/.test(document.getElementById('bookMsg').textContent), null, T);
  check('EN : unknown file message', (await msg()) === '“photo.jpg” is neither a .vcf contact nor a TabulaPix export: nothing was imported.', await msg());
  await ev(async () => { for (const q of Carnet.list()) await Carnet.remove(q.id); people = Carnet.list(); render(); });
  const gen = await ev(() => ({ title: document.getElementById('empty').getAttribute('aria-label'), n: document.querySelectorAll('#empty h3, #empty button.secondary').length, sel: document.getElementById('selBtn').hidden, go: document.querySelector('#empty .primary')?.textContent }));
  check('EN : empty guide', gen.title === 'Import contacts' && gen.n === 0 && gen.sel && gen.go === 'Import contacts…', JSON.stringify(gen));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
