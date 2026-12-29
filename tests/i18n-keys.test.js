// Traductions : mêmes clés en français et en anglais, aucune clé que rien n'utilise, et les clés affichées en HTML
// (data-i18n-html) ne reçoivent que du texte fixe : appliquées sans variables, avec <code> pour seule balise
// (leurs « {q} » sont du texte montré tel quel). Sans navigateur : lit les fichiers.
// Une clé est « utilisée » si son nom paraît en entier entre guillemets dans le code, ou si un préfixe qui finit par
// un point y paraît seul (« "carnet.delay." + n », `opt.${id}.label`) ; « .one » / « .many » suivent leur base.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { check } = require('./helpers');
const EXT = path.resolve(__dirname, '../extension');
const src = fs.readFileSync(path.join(EXT, 'i18n.js'), 'utf8');
const box = {}; vm.createContext(box); vm.runInContext(src + ';this.I18N = I18N;', box);
const fr = Object.keys(box.I18N.fr), en = Object.keys(box.I18N.en);

check('mêmes clés en français et en anglais', fr.length === en.length && fr.every((k) => k in box.I18N.en), fr.filter((k) => !(k in box.I18N.en)).concat(en.filter((k) => !(k in box.I18N.fr))).join(', '));

const files = fs.readdirSync(EXT).filter((f) => /\.(js|html)$/.test(f));
const code = files.map((f) => {
  const s = fs.readFileSync(path.join(EXT, f), 'utf8');
  return f === 'i18n.js' ? s.slice(s.indexOf('\n};', s.indexOf('\n  en: {'))) : s; // le code de i18n.js, sans les tables
}).join('\n');
const lit = (s) => ['"' + s + '"', "'" + s + "'", '`' + s + '`'].some((x) => code.includes(x));
const used = (k) => {
  if (lit(k)) return true;
  const base = k.replace(/\.(one|many)$/, '');
  if (base !== k && lit(base)) return true;
  const segs = k.split('.');
  for (let i = segs.length - 1; i >= 1; i--) { const pre = segs.slice(0, i).join('.') + '.'; if (lit(pre) || code.includes('`' + pre + '${')) return true; }
  return false;
};
const unused = fr.filter((k) => !used(k));
check('aucune clé de traduction inutilisée', !unused.length, unused.join(', '));

const html = new Set();
for (const f of files) for (const m of fs.readFileSync(path.join(EXT, f), 'utf8').matchAll(/data-i18n-html="([^"]+)"/g)) html.add(m[1]);
const tags = [...html].filter((k) => [box.I18N.fr[k], box.I18N.en[k]].some((v) => typeof v !== 'string' || (v.match(/<[^>]*>/g) || []).some((tag) => !/^<\/?code>$/.test(tag))));
check(`clés affichées en HTML (${html.size}) : <code> pour seule balise`, html.size > 0 && !tags.length, tags.join(', '));
check('clés affichées en HTML : appliquées sans variables (aucune donnée ne passe par innerHTML)', /innerHTML = t\(el\.dataset\.i18nHtml\)/.test(src) && (src.match(/innerHTML/g) || []).length === 1);

// Typographie française, appliquée une seule fois dans t() : espace insécable avant « : ; ? ! » et dans « » ; jamais en
// anglais, jamais dans une valeur insérée (un nom saisi reste tel quel).
const tbox = { navigator: { language: 'fr-FR' } }; vm.createContext(tbox);
vm.runInContext(src + ';this.I18N = I18N; this.t = t; this.setLang = (l) => { LANG = l; };', tbox);
tbox.I18N.fr['test.typo'] = 'Code de « {name} » : prêt ? Oui ; bien !';
tbox.I18N.en['test.typo'] = 'Code for “{name}”: ready? Yes; good!';
tbox.setLang('fr');
const typo = tbox.t('test.typo', { name: 'A : B' });
check('t() en français : espaces insécables avant « : ; ? ! » et dans « »', typo === 'Code de «\u00a0A : B\u00a0»\u00a0: prêt\u00a0? Oui\u00a0; bien\u00a0!', JSON.stringify(typo));
check('t() : une valeur insérée garde ses espaces ordinaires', typo.includes('A : B'));
check('t() en français : une vraie clé reçoit aussi ses insécables', /\u00a0:/.test(tbox.t('admin.restore.title', { name: 'X' })) || /«\u00a0X\u00a0»/.test(tbox.t('admin.restore.title', { name: 'X' })), tbox.t('admin.restore.title', { name: 'X' }));
tbox.setLang('en');
check('t() en anglais : rien ne change', tbox.t('test.typo', { name: 'A' }) === 'Code for “A”: ready? Yes; good!');

// Une seule forme de date (formatDay, shared.js) : « 29 déc. », l'année quand ce n'est pas l'année en cours.
const shared = fs.readFileSync(path.join(EXT, 'shared.js'), 'utf8');
const fd = shared.slice(shared.indexOf('function formatDay('), shared.indexOf('\n}\n', shared.indexOf('function formatDay(')) + 3);
const dbox = { LANG: 'fr' }; vm.createContext(dbox); vm.runInContext(fd + ';this.formatDay = formatDay;', dbox);
const now = new Date(2026, 11, 29, 12).getTime();
const day = (y, m, d) => new Date(y, m, d, 12).getTime();
check('date, année en cours (fr) : « 29 déc. »', dbox.formatDay(day(2026, 11, 29), now) === '29 déc.', dbox.formatDay(day(2026, 11, 29), now));
check('date, autre année (fr) : « 3 janv. 2026 » vu en 2027', dbox.formatDay(day(2026, 0, 3), new Date(2027, 0, 5).getTime()) === '3 janv. 2026', dbox.formatDay(day(2026, 0, 3), new Date(2027, 0, 5).getTime()));
dbox.LANG = 'en';
check('date, année en cours (en) : « Dec 29 »', dbox.formatDay(day(2026, 11, 29), now) === 'Dec 29', dbox.formatDay(day(2026, 11, 29), now));
check('date, autre année (en) : « Jan 3, 2026 »', dbox.formatDay(day(2026, 0, 3), new Date(2027, 0, 5).getTime()) === 'Jan 3, 2026', dbox.formatDay(day(2026, 0, 3), new Date(2027, 0, 5).getTime()));
check('date : une valeur absente ou illisible donne ""', dbox.formatDay(undefined) === '' && dbox.formatDay('x') === '');
check('une seule fonction de date dans l’extension (pas de toLocaleDateString ailleurs)', files.every((f) => f === 'shared.js' || !fs.readFileSync(path.join(EXT, f), 'utf8').includes('toLocaleDateString')) && (shared.match(/toLocaleDateString/g) || []).length === 1);
