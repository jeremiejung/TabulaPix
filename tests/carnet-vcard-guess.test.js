// Import de contacts : une fiche sans ville dont les notes, la société ou la fonction citent une ville se la voit
// proposer dans l'aperçu (« Lieux trouvés dans les notes ou la société »), cochée ; seuls les lieux cochés sont ajoutés.
// Prudence : mots entiers en majuscule, nom exact, mots courants écartés (Nice, Orange, Mobile…), rien si l'adresse a une ville.
const { PNG, launch, check } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 20000 };
const card = (s) => `BEGIN:VCARD\r\nVERSION:3.0\r\n${s.replace(/\n/g, '\r\n')}\r\nEND:VCARD\r\n`;
const file = Buffer.from([
  card('N:Bensaïd;Lina\nEMAIL:lina@ex.fr\nNOTE:Photographe basée à Lyon\\, disponible.'),
  card('N:Durand;Paul\nEMAIL:paul@ex.fr\nORG:Studio Marseille'),
  card('N:Martin;Anne\nEMAIL:anne@ex.fr\nADR:;;;Bordeaux;;;France\nNOTE:Souvent à Lyon'),
  card('N:Petit;Jo\nEMAIL:jo@ex.fr\nNOTE:Contrat Orange et Mobile\\, tournage à nice'),
  card('N:Roux;Ema\nEMAIL:ema@ex.fr\nTITLE:Photographe\\, Toulouse'),
  card('N:Faure;Léa\nEMAIL:lea@ex.fr\nNOTE:Installée près d’Annecy'),
  card('N:Blanc;Max\nEMAIL:max@ex.fr\nNOTE:Assistant de Pierre Martin\\, voir avec Jackson'),
].join(''));

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 900 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.evaluate(async () => { await Carnet.create('phrase de test assez longue'); openBook(); });
  await p.setInputFiles('#importFile', [{ name: 'contacts.vcf', mimeType: 'text/vcard', buffer: file }]);
  await p.waitForSelector('#vcardDialog[open]', T);
  const g = await p.evaluate(() => ({ shown: !document.getElementById('vcGuess').hidden, title: document.getElementById('vcGuessT').textContent,
    lines: [...document.querySelectorAll('#vcGuessList li')].map((li) => ({ text: li.textContent, on: li.querySelector('input').checked })), all: document.getElementById('vcGuessAll').textContent }));
  check('aperçu : « Lieux trouvés dans les notes ou la société : 4 »', g.shown && g.title === 'Lieux trouvés dans les notes ou la société : 4', JSON.stringify(g));
  check('NOTE « basée à Lyon » → Lyon ; ORG « Studio Marseille » → Marseille ; TITLE « Photographe, Toulouse » → Toulouse ; « près d’Annecy » → Annecy, cochés',
    JSON.stringify(g.lines) === JSON.stringify([{ text: 'Lina Bensaïd — Lyon (France)', on: true }, { text: 'Paul Durand — Marseille (France)', on: true }, { text: 'Ema Roux — Toulouse (France)', on: true }, { text: 'Léa Faure — Annecy (France)', on: true }]), JSON.stringify(g.lines));
  check('adresse avec une ville (Bordeaux) : rien de proposé ; Orange, Mobile, « nice » en minuscule : rien ; noms de famille (Martin, Jackson) sans indice de lieu : rien', !g.lines.some((l) => /Anne Martin|Jo Petit|Max Blanc/.test(l.text)), JSON.stringify(g.lines));

  // « Tout décocher » : tout est décoché, le bouton devient « Tout cocher » ; puis on recoche tout et on décoche Toulouse.
  await p.click('#vcGuessAll');
  const off = await p.evaluate(() => ({ any: [...document.querySelectorAll('#vcGuessList input')].some((b) => b.checked), all: document.getElementById('vcGuessAll').textContent }));
  check('« Tout décocher » : rien de coché, puis « Tout cocher »', g.all === 'Tout décocher' && !off.any && off.all === 'Tout cocher', JSON.stringify({ g: g.all, off }));
  await p.click('#vcGuessAll');
  await p.locator('#vcGuessList li', { hasText: 'Toulouse' }).locator('input').uncheck();
  await p.click('#vcAdd');
  await p.waitForSelector('#vcardDialog', { state: 'hidden', ...T });
  const list = await p.evaluate(() => Carnet.list().map((x) => ({ n: x.lastName, city: x.city, cc: x.country, pt: typeof x.lat === 'number', places: (x.places || []).length })));
  const by = (n) => list.find((x) => x.n === n) || {};
  check('Ajouter : Lyon et Marseille posés (avec leur point)', by('Bensaïd').city === 'Lyon' && by('Bensaïd').pt && by('Durand').city === 'Marseille' && by('Durand').cc === 'FR', JSON.stringify(list));
  check('lieu décoché (Toulouse) : pas ajouté ; Bordeaux inchangé ; Jo sans ville', !by('Roux').city && by('Martin').city === 'Bordeaux' && !by('Petit').city && list.length === 7, JSON.stringify(list));

  // EN
  await p.evaluate(() => chrome.storage.local.set({ lang: 'en' }));
  await p.reload(); // dans le délai de verrouillage : rouvert sans la phrase secrète
  await p.waitForSelector('body:not(.locked)', T);
  await p.setInputFiles('#importFile', [{ name: 'en.vcf', mimeType: 'text/vcard', buffer: Buffer.from(card('N:Neu;Ny\nNOTE:Based in Lyon')) }]);
  await p.waitForSelector('#vcardDialog[open]', T);
  const en = await p.evaluate(() => [document.getElementById('vcGuessT').textContent, document.getElementById('vcGuessAll').textContent]);
  check('EN : “Places found in the notes or company: 1”, “Untick all”', en[0] === 'Places found in the notes or company: 1' && en[1] === 'Untick all', JSON.stringify(en));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
