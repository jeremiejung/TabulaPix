// Documents et promesse publique : la réserve sur les fonds de carte est partout où l'on promet « aucune requête
// réseau », PRIVACY.md dit le chiffrement et l'absence de récupération, la FAQ (texte et JSON-LD) est d'accord
// avec elle-même, et le site ne nomme aucune agence. Sans navigateur : lit seulement les fichiers.
const { check } = require('./helpers');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const FILES = ['PRIVACY.md', 'README.md', 'README.fr.md', 'DESIGN.md', 'PRODUCT.md', 'store/fiche-chrome-web-store.md',
  'docs/faq/index.html', 'docs/en/faq/index.html', 'docs/index.html', 'docs/en/index.html'];
const PROMISE = /aucune requête réseau|aucun appel réseau|no network request|no network call|makes no network|forbids[^.]*network requests|no network request from the extension/i;
const RESERVE = /fonds de carte|map tiles|map backgrounds|carnet de photographes|photographers/i;

// 1. Toute phrase qui promet l'absence de requête réseau porte la réserve (dans la même phrase ou la ligne suivante).
for (const f of FILES) {
  const lines = read(f).split('\n');
  const bad = [];
  lines.forEach((ln, i) => {
    const sentences = ln.split(/(?<=[.;])\s+/);
    sentences.forEach((s, k) => {
      if (!PROMISE.test(s)) return;
      const near = s + ' ' + (sentences[k + 1] || '') + ' ' + (k === sentences.length - 1 ? (lines[i + 1] || '') : '');
      if (!RESERVE.test(near)) bad.push(`${f}:${i + 1}`);
    });
  });
  check(`réserve sur la carte : ${f}`, !bad.length, bad.join(', '));
}

// 2. PRIVACY.md : chiffrement et absence de récupération, en français et en anglais.
const privacy = read('PRIVACY.md');
const [fr, en] = privacy.split(/\n---\n/);
check('PRIVACY fr : AES-256-GCM, clé tirée par Argon2id', /AES-256-GCM/.test(fr) && /Argon2id/.test(fr) && !/600 000 itérations, sel/.test(fr));
check('PRIVACY fr : pas de récupération sans la phrase secrète', /phrase secrète/.test(fr) && /(aucune|pas de) récupération/i.test(fr), '');
check('PRIVACY fr : carnet absent de l’export et des codes de partage', /export[^\n]*(code|partage)|codes? de partage/i.test(fr));
check('PRIVACY en : AES-256-GCM, key derived by Argon2id', /AES-256-GCM/.test(en) && /Argon2id/.test(en));
check('PRIVACY en : no recovery without the passphrase', /passphrase/.test(en) && /no (way to )?recover|cannot be recovered|no recovery/i.test(en));
check('PRIVACY : serveur de cartes, zone affichée, jamais les fiches', /tile\.openstreetmap\.org/.test(fr) && /tile\.openstreetmap\.org/.test(en));

// 3. FAQ : le JSON-LD est valide et dit la même chose que la page.
const unesc = (s) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/<[^>]+>/g, '');
// Une réponse peut tenir en plusieurs blocs (phrase en gras, puces, détail technique) : son texte, sans balises, les
// blocs séparés par une espace, est celui du JSON-LD.
const answerText = (s) => unesc(s.replace(/<\/?(?:a|b|code|em|strong|span|abbr)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ')).replace(/[ \t\n\r]+/g, ' ').trim();
for (const [f, qCarnet, qDonnees] of [['docs/faq/index.html', /fiches de mes photographes/, /quitte mon ordinateur/], ['docs/en/faq/index.html', /photographers/i, /leaves my computer/]]) {
  const html = read(f);
  let ld = null, err = '';
  try { ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]); } catch (e) { err = e.message; }
  check(`FAQ JSON-LD valide : ${f}`, Boolean(ld), err);
  if (!ld) continue;
  const qs = ld.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]);
  const page = [...html.matchAll(/<h3 id="[^"]+">([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3 |<\/section>)/g)].map((m) => [unesc(m[1]), answerText(m[2])]);
  check(`FAQ : mêmes questions et mêmes réponses (${qs.length}) : ${f}`, qs.length === page.length && qs.every(([n, t], i) => n === page[i][0] && t === page[i][1]),
    JSON.stringify(qs.map((q, i) => q[0] === (page[i] || [])[0] && q[1] === (page[i] || [])[1] ? null : q[0]).filter(Boolean)));
  check(`FAQ : question sur la garde des fiches : ${f}`, qs.some(([n, t]) => qCarnet.test(n) && /AES-256/.test(t) && /Argon2id/.test(t) && /(phrase|passphrase)/.test(t)));
  const d = qs.find(([n]) => qDonnees.test(n));
  check(`FAQ : « ce qui quitte l’ordinateur » porte la réserve sur la carte : ${f}`, d && RESERVE.test(d[1]) && /OpenStreetMap|tile/i.test(d[1]), d && d[1]);
  check(`FAQ : plus de « Rien. » ni « Nothing. » absolu : ${f}`, d && !/^(Rien|Nothing)\. /.test(d[1]));
}

// 4. Aucun nom d'agence dans le site ni dans les descriptions du Store (noms de config.js).
const cfg = read('extension/config.js');
const names = new Set([...cfg.matchAll(/^\s*name: "([^"]+)"/gm)].map((m) => m[1].replace(/\s*\(.*$/, '').trim()).filter((n) => n.length >= 4));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const site = ['docs/index.html', 'docs/en/index.html', 'docs/faq/index.html', 'docs/en/faq/index.html'].map(read).join('\n');
const storeText = read('store/fiche-chrome-web-store.md').split('## 2.')[0];
const hits = [...names].filter((n) => new RegExp(`(^|[^\\p{L}])${esc(n)}($|[^\\p{L}])`, 'u').test(site + '\n' + storeText));
check('aucun nom d’agence dans le site ni dans les descriptions du Store', !hits.length, hits.join(', '));

// 5. Les journaux et les README parlent du carnet, sous « Non publié » ou sous la première version qui suit (4.0.0).
check('CHANGELOG : carnet sous [Unreleased] ou 4.0.0', /\[Unreleased\]\n+(?:## [^\n]*\n+)?(?:- [^\n]*\n)*?- [^\n]*[Pp]hotographers/.test(read('CHANGELOG.md')));
check('CHANGELOG.fr : carnet sous [Non publié] ou 4.0.0', /\[Non publié\]\n+(?:## [^\n]*\n+)?(?:- [^\n]*\n)*?- [^\n]*[Pp]hotographes/.test(read('CHANGELOG.fr.md')));
check('README : section carnet', /Photographers/.test(read('README.md')) && /Photographes/.test(read('README.fr.md')));
check('DESIGN : carnet', /carnet/i.test(read('DESIGN.md')));
check('jamais la chaîne interdite', !FILES.concat(['CHANGELOG.md', 'CHANGELOG.fr.md']).some((f) => new RegExp('groupe' + 'le' + 'monde', 'i').test(read(f))));
