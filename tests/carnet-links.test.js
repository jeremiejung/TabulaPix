// Site web et liens d'une fiche : adresses acceptées (https, hôte nu) et refusées (javascript:, data:, http:,
// illisibles, trop longues), noms affichés selon le site, liens en texte avec rel="noopener noreferrer",
// rien de chargé avant le clic, filtre, vCard (URL, X-SOCIALPROFILE), export et import, aucun balisage interprété.
const { PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
const PASS = 'phrase de test assez longue';
const FP = 'phrase du fichier longue';
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 1280, height: 800 } });
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', carnetEnabled: true })));
  await ctx.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  const web = []; // toute autre requête du réseau : aucune ne doit partir vers les liens
  await ctx.route((u) => !/tile\.openstreetmap\.org/.test(u.href) && /^https?:/.test(u.protocol), (route) => { web.push(route.request().url()); route.abort(); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.goto(`chrome-extension://${id}/carnet.html`);
  await p.waitForSelector('#lockView:not([hidden])', T);
  const ev = (fn, arg) => p.evaluate(fn, arg);

  // --- adresses ---
  const cu = await ev(() => Object.fromEntries([
    'https://www.site.fr/portfolio', 'instagram.com/xyz', 'www.site.fr', '  HTTPS://Ex.org/a  ', '//ex.org/b',
    'javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,<b>x</b>', 'http://site.fr', 'ftp://site.fr',
    'pas une adresse', 'localhost', 'https://instagram.com@evil.example/', 'https://' + 'a'.repeat(300) + '.fr', '',
  ].map((s) => [s, cleanUrl(s)])));
  const v = (s) => JSON.stringify(cu[s]);
  check('https gardé', cu['https://www.site.fr/portfolio'].url === 'https://www.site.fr/portfolio', v('https://www.site.fr/portfolio'));
  check('hôte nu « instagram.com/xyz » : https:// ajouté', cu['instagram.com/xyz'].url === 'https://instagram.com/xyz', v('instagram.com/xyz'));
  check('hôte nu « www.site.fr » : https:// ajouté', cu['www.site.fr'].url === 'https://www.site.fr/', v('www.site.fr'));
  check('majuscules et espaces autour', cu['  HTTPS://Ex.org/a  '].url === 'https://ex.org/a' && cu['//ex.org/b'].url === 'https://ex.org/b', v('  HTTPS://Ex.org/a  '));
  check('javascript: refusé', cu['javascript:alert(1)'].error === 'invalid' && cu['JavaScript:alert(1)'].error === 'invalid');
  check('data: refusé', cu['data:text/html,<b>x</b>'].error === 'invalid');
  check('http: refusé avec le message https', cu['http://site.fr'].error === 'https', v('http://site.fr'));
  check('autre schéma, texte, hôte sans point, identifiants : refusés', ['ftp://site.fr', 'pas une adresse', 'localhost', 'https://instagram.com@evil.example/'].every((s) => cu[s].error === 'invalid'));
  check('plus de 300 caractères : refusé', cu['https://' + 'a'.repeat(300) + '.fr'].error === 'long');
  check('vide : rien', cu[''].url === '' && !cu[''].error);

  // --- noms affichés ---
  const labels = await ev(() => [
    'https://instagram.com/xyz', 'https://www.instagram.com/xyz/', 'https://www.linkedin.com/in/jane-doe', 'https://bsky.app/profile/jane.bsky.social',
    'https://x.com/jane', 'https://twitter.com/jane', 'https://www.facebook.com/jane.doe', 'https://www.threads.net/@jane',
    'https://www.youtube.com/@jane', 'https://vimeo.com/jane', 'https://www.behance.net/jane', 'https://www.flickr.com/photos/jane',
    'https://www.tiktok.com/@jane', 'https://mastodon.social/@jane', 'https://www.site.fr/', 'https://instagram.com/p/abc', 'https://photo.example.org/a/b',
    'https://piaille.fr/@jane', 'https://social.example.org/@jane', 'https://medium.com/@jane', 'https://www.instagram.com/@foo',
  ].map((u) => linkLabel(u).text));
  const want = ['Instagram · @xyz', 'Instagram · @xyz', 'LinkedIn · jane-doe', 'Bluesky · @jane.bsky.social', 'X · @jane', 'X · @jane', 'Facebook · jane.doe',
    'Threads · @jane', 'YouTube · @jane', 'Vimeo · jane', 'Behance · jane', 'Flickr · jane', 'TikTok · @jane', 'Mastodon · @jane@mastodon.social',
    'site.fr', 'Instagram', 'photo.example.org',
    'Mastodon · @jane@piaille.fr', 'social.example.org · @jane', 'Medium · @jane', 'Instagram · @foo'];
  check('noms tirés du nom d’hôte, avec le profil', JSON.stringify(labels) === JSON.stringify(want), JSON.stringify(labels.map((l, i) => (l === want[i] ? null : l))));
  // Texte montré à côté du pictogramme : le profil seul (« in/nom » pour LinkedIn), sinon le nom d'hôte.
  const shorts = await ev(() => ['https://instagram.com/xyz', 'https://www.linkedin.com/in/jane-doe', 'https://www.linkedin.com/company/acme', 'https://x.com/jane',
    'https://mastodon.social/@jane', 'https://instagram.com/p/abc', 'https://www.site.fr/', 'https://social.example.org/@jane', 'pas une adresse'].map((u) => linkLabel(u).short));
  const wantShort = ['@xyz', 'in/jane-doe', 'company/acme', '@jane', '@jane@mastodon.social', 'instagram.com', 'site.fr', 'social.example.org · @jane', 'pas une adresse'];
  check('texte court : sans le nom du réseau', JSON.stringify(shorts) === JSON.stringify(wantShort), JSON.stringify(shorts));

  // --- normalize ---
  await ev((pass) => Carnet.create(pass), PASS);
  const n = await ev(() => Carnet.normalize({ lastName: 'N', website: 'javascript:alert(1)', links: ['a.fr', 'http://b.fr', 'c.fr', 'a.fr', 'd.fr', 'e.fr', 'f.fr', 'g.fr', 'data:x'] }));
  check('normalize : site refusé écarté, liens valables, sans doublon, 5 au plus', n.website === '' && JSON.stringify(n.links) === JSON.stringify(['https://a.fr/', 'https://c.fr/', 'https://d.fr/', 'https://e.fr/', 'https://f.fr/']), JSON.stringify(n));
  const n2 = await ev(() => Carnet.normalize({ lastName: 'N', website: 'site.fr', links: 'pas une liste' }));
  check('normalize : site gardé, liens absents → liste vide', n2.website === 'https://site.fr/' && JSON.stringify(n2.links) === '[]', JSON.stringify(n2));
  check('normalize : ancienne fiche sans ces champs', (await ev(() => { const x = Carnet.normalize({ lastName: 'Old' }); return x.website === '' && Array.isArray(x.links) && !x.links.length; })));

  // --- formulaire ---
  await sw.evaluate(() => chrome.storage.session.remove('carnetSessionKey')); // sans la clé de session (verrouillé)
  await p.reload();
  await p.waitForSelector('#lockView:not([hidden])', T);
  await p.fill('#pass1', PASS); await p.click('#lockGo');
  await p.waitForSelector('#bookView', { state: 'visible', ...T });
  await p.click('#addBtn');
  await p.waitForSelector('#personForm:not([hidden])', T);
  await p.fill('#pfFirst', 'Jane'); await p.fill('#pfLast', 'Doe');
  await p.fill('#pfWebsite', 'http://www.site.fr');
  await p.click('#pfSave');
  await p.waitForFunction(() => document.querySelector('#formMsg').textContent.length > 0, null, T);
  check('http : refusé avec « https uniquement », formulaire ouvert', /https uniquement/.test(await p.textContent('#formMsg')) && await p.isVisible('#personForm') && (await ev(() => document.activeElement.id)) === 'pfWebsite', await p.textContent('#formMsg'));
  await p.fill('#pfWebsite', 'www.site.fr');
  await p.fill('#pfLinks', 'instagram.com/xyz\njavascript:alert(1)');
  await p.click('#pfSave');
  await p.waitForFunction(() => /Lien 2/.test(document.querySelector('#formMsg').textContent), null, T);
  check('javascript: dans un lien : refusé, avec son numéro', /Lien 2 : adresse web non reconnue/.test(await p.textContent('#formMsg')), await p.textContent('#formMsg'));
  await p.fill('#pfLinks', 'instagram.com/xyz\n\nhttps://mastodon.social/@jane\n');
  await p.click('#pfSave');
  await p.waitForSelector('#personForm', { state: 'hidden', ...T });
  const jane = (await ev(() => Carnet.list())).find((x) => x.lastName === 'Doe');
  check('enregistré : site et liens en https', jane.website === 'https://www.site.fr/' && JSON.stringify(jane.links) === JSON.stringify(['https://instagram.com/xyz', 'https://mastodon.social/@jane']), JSON.stringify(jane));
  const as = await p.$$eval(`#people li[data-id="${jane.id}"] .links a`, (l) => l.map((a) => ({ text: a.textContent, href: a.getAttribute('href'), target: a.target, rel: a.rel, aria: a.getAttribute('aria-label'), title: a.title, kids: a.children.length })));
  check('ligne : liens : le pictogramme puis le profil, sans le nom du réseau', as.map((a) => a.text).join(' | ') === 'site.fr | @xyz | @jane@mastodon.social' && as.every((a) => a.kids === 1), JSON.stringify(as));
  check('ligne : target _blank, rel noopener noreferrer', as.every((a) => a.target === '_blank' && a.rel === 'noopener noreferrer'), JSON.stringify(as));
  check('ligne : nom accessible avec la personne', as[1].aria === 'Instagram : @xyz, de Jane Doe (s’ouvre dans un onglet)'.replace('’', "'") && as[1].title === 'Instagram : @xyz' && as[0].title === 'site.fr', JSON.stringify(as));
  check('aucune requête vers les liens avant un clic', web.length === 0, web.join());
  // Tous les liens montrés (plus de « +n liens »), chacun avec le pictogramme de son réseau ; même encre que « Contacts ».
  const sel = `#people li[data-id="${jane.id}"] .links`;
  await p.click(`#people li[data-id="${jane.id}"] [role="tab"][id$="-t-social"]`); // onglet « Réseaux »
  const vis = () => p.$$eval(`${sel} a`, (l) => l.filter((a) => a.offsetParent).map((a) => ({ t: a.textContent, brand: !!a.querySelector('svg.brand-icon'), svg: !!a.querySelector('svg[aria-hidden="true"]'), name: a.getAttribute('aria-label') })));
  const shown = await vis();
  check('trois liens, tous montrés, sans « +n liens »', shown.length === 3 && !(await p.$(`${sel} .more`)), JSON.stringify(shown));
  check('pictogrammes : Mastodon reconnu, chaque lien a une icône cachée aux lecteurs d’écran, nom accessible gardé', shown.every((x) => x.svg && /Jane Doe/.test(x.name)) && shown.some((x) => x.brand && /^Mastodon : @jane@mastodon\.social,/.test(x.name) && !/Mastodon/.test(x.t)), JSON.stringify(shown));
  const look = await p.$eval(`${sel} a`, (a) => ({ deco: getComputedStyle(a).textDecorationLine, color: getComputedStyle(a).color, weight: getComputedStyle(a).fontWeight, ink: getComputedStyle(document.body).color }));
  check('liens : encre et soulignement, comme l’e-mail de « Contacts »', look.deco === 'underline' && look.color === look.ink && look.weight === '400', JSON.stringify(look));
  await p.click(`#people li[data-id="${jane.id}"] .edit`);
  await p.waitForSelector('#personForm:not([hidden])', T);
  check('réouverture : site et liens dans le formulaire', (await p.inputValue('#pfWebsite')) === 'https://www.site.fr/' && (await p.inputValue('#pfLinks')) === 'https://instagram.com/xyz\nhttps://mastodon.social/@jane');
  await p.fill('#pfLinks', ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => x + '.fr').join('\n'));
  await p.click('#pfSave');
  await p.waitForFunction(() => /5 liens au plus/.test(document.querySelector('#formMsg').textContent), null, T);
  check('6 liens : refusé avec un message, le formulaire reste, rien n’est enregistré', /5 liens au plus/.test(await p.textContent('#formMsg')) && await p.isVisible('#personForm')
    && (await ev((i) => Carnet.list().find((x) => x.id === i).links.length, jane.id)) === 2);
  await p.click('#pfCancel');

  // --- filtre par le site ou le profil ---
  await ev(() => Carnet.save({ lastName: 'Autre' }));
  await ev(() => { people = Carnet.list(); render(); });
  await p.fill('#where', 'xyz');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 1, null, T);
  check('filtre : le profil d’un lien', (await p.$$eval('#people li[data-id]', (l) => l.map((x) => x.dataset.id))).join() === jane.id);
  await p.fill('#where', 'mastodon.social');
  await p.waitForFunction(() => document.querySelectorAll('#people li[data-id]').length === 1, null, T);
  check('filtre : le nom d’hôte d’un lien', (await p.$$eval('#people li[data-id]', (l) => l.map((x) => x.dataset.id))).join() === jane.id);
  await p.fill('#where', '');
  await p.keyboard.press('Escape');

  // --- balisage jamais interprété ---
  const x = await ev(() => Carnet.save({ lastName: '<b>Gras</b>', website: 'https://ex.org/@<img/src=x/onerror=window.__y=1>', links: ['https://ex.org/"><img/src=x/onerror=window.__y=2>'] }));
  await ev(() => { people = Carnet.list(); render(); });
  await p.waitForTimeout(200);
  const xa = await p.$$eval(`#people li[data-id="${x.id}"] .links a`, (l) => l.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('aria-label')]));
  check('lien avec du balisage : nom d’hôte en texte, adresse encodée', xa.length === 2 && xa.every(([t, h]) => t === 'ex.org' && !/[<>"]/.test(h)), JSON.stringify(xa));
  check('nom avec du balisage dans le nom accessible : texte', xa[0][2].includes('<b>Gras</b>') && !(await p.$('#people b')) && !(await p.$('#people img')));
  check('aucun script lancé', (await ev(() => window.__y)) === undefined);

  // --- vCard ---
  const vc = await ev(() => contactsFromVcards([new TextEncoder().encode([
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Web;W', 'URL;TYPE=WORK:www.studio.fr', 'URL:http://old.example.org', 'URL:pas une adresse', 'URL:ftp://files.example.org', 'URL:https://portfolio.example.org/w',
    'X-SOCIALPROFILE;TYPE=instagram:https://instagram.com/wweb', 'X-SOCIALPROFILE;TYPE=twitter:http://twitter.com/wweb', 'X-SOCIALPROFILE;TYPE=x-apple:wweb',
    'IMPP;X-SERVICE-TYPE=Skype:skype:wweb', 'IMPP:https://matrix.to/#/@wweb:matrix.org', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:4.0', 'N:Quatre;Q', 'SOCIALPROFILE;SERVICE-TYPE=Mastodon:https://mastodon.social/@q', 'END:VCARD', '',
  ].join('\r\n'))]));
  const w = vc.people[0];
  check('vCard : URL → site, autres URL et profils → liens', w.website === 'https://www.studio.fr/' && JSON.stringify(w.links) === JSON.stringify(['https://portfolio.example.org/w', 'https://instagram.com/wweb', 'https://matrix.to/#/@wweb:matrix.org']), JSON.stringify(w));
  check('vCard : SOCIALPROFILE (4.0) → lien', JSON.stringify(vc.people[1].links) === JSON.stringify(['https://mastodon.social/@q']), JSON.stringify(vc.people[1]));
  check('vCard : seules les adresses http sont comptées (2) ; les autres refusées sont écartées sans bruit', vc.urlsDropped === 2, vc.urlsDropped);
  const added = await ev((list) => Carnet.addMany(list), vc.people);
  check('vCard : ajouté avec site et liens', added.added[0].website === 'https://www.studio.fr/' && added.added[0].links.length === 3);

  // --- export et import ---
  const orig = await ev(() => Carnet.list());
  const file = await ev((fp) => Carnet.exportSealed(fp), FP);
  await ev(([f, fp]) => Carnet.applyImport(f, fp, 'replace'), [file, FP]);
  check('aller-retour : site et liens suivent', JSON.stringify(await ev(() => Carnet.list())) === JSON.stringify(orig));
  const upd = { ...orig.find((y) => y.lastName === 'Doe'), links: ['https://instagram.com/xyz'], modified: Date.now() + 5000 };
  const updFile = await ev(async ([fp, y]) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: [y] }, fp, 1000)) }), [FP, upd]);
  const pv = await ev(([f, fp]) => Carnet.previewImport(f, fp), [updFile, FP]);
  check('« Ajouter » : des liens différents comptent comme une mise à jour', pv.updated.length === 1 && pv.updated[0].links.length === 1, JSON.stringify(pv));
  const bad = { ...upd, website: 'javascript:alert(1)', links: ['data:text/html,x', 'http://a.fr'] };
  const badFile = await ev(async ([fp, y]) => ({ kind: 'tabulapix-carnet', ...(await sealCarnet({ people: [y] }, fp, 1000)) }), [FP, bad]);
  const pv2 = await ev(([f, fp]) => Carnet.previewImport(f, fp), [badFile, FP]);
  check('import : adresses refusées écartées par normalize', pv2.updated[0].website === '' && pv2.updated[0].links.length === 0, JSON.stringify(pv2.updated[0]));

  console.log('erreurs', JSON.stringify(errs));
  check('aucune erreur de page', errs.length === 0);
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
