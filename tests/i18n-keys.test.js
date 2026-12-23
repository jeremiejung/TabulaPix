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
