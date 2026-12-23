// Copie libphonenumber-js (MIT) dans extension/vendor/libphonenumber/ : le paquet « min » pour navigateur
// (bundle/libphonenumber-min.js, global `libphonenumber`), sa licence et son numéro de version.
// Hors extension, jamais livré. Usage : cd tools/phone && npm ci --ignore-scripts && node vendor-phone.js
// La version est épinglée dans package.json ; le SHA-256 du fichier copié dans libphonenumber-min.sha256.
// Nouvelle version : changer package.json, npm install --ignore-scripts, relancer avec --update-hash,
// relire le diff, puis lancer node tests/run.js carnet-phone.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PKG = path.join(__dirname, 'node_modules', 'libphonenumber-js');
const OUT = path.resolve(__dirname, '../../extension/vendor/libphonenumber');
const HASH = path.join(__dirname, 'libphonenumber-min.sha256');

const want = require('./package.json').devDependencies['libphonenumber-js'];
const have = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8')).version;
if (have !== want) { console.error(`libphonenumber-js ${have} installé, ${want} attendu : npm ci --ignore-scripts`); process.exit(1); }

const src = fs.readFileSync(path.join(PKG, 'bundle', 'libphonenumber-min.js'));
const sum = crypto.createHash('sha256').update(src).digest('hex');
const line = `${sum}  libphonenumber-min.js (libphonenumber-js ${have})\n`;
if (process.argv.includes('--update-hash')) fs.writeFileSync(HASH, line);
const pinned = fs.existsSync(HASH) ? fs.readFileSync(HASH, 'utf8').split(/\s+/)[0] : '';
if (pinned !== sum) { console.error(`SHA-256 ${sum} différent de celui épinglé (${pinned || 'aucun'}). Vérifiez, puis --update-hash.`); process.exit(1); }

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'libphonenumber-min.js'), src);
const mit = fs.readFileSync(path.join(PKG, 'LICENSE'), 'utf8').trim();
const apache = fs.readFileSync(path.join(PKG, 'LICENSE.Apache'), 'utf8').trim();
fs.writeFileSync(path.join(OUT, 'LICENSE'), `libphonenumber-js ${have} — https://gitlab.com/catamphetamine/libphonenumber-js\n\n${mit}\n\n`
  + `-----\n\nThe phone number metadata comes from Google's libphonenumber (https://github.com/google/libphonenumber),\nlicensed under the Apache License 2.0, reproduced below as shipped with libphonenumber-js (LICENSE.Apache).\n\n${apache}\n`);
fs.writeFileSync(path.join(OUT, 'VERSION'), `libphonenumber-js ${have}\nbundle/libphonenumber-min.js\nsha256 ${sum}\n`);
console.log(`libphonenumber-js ${have} copié dans ${path.relative(process.cwd(), OUT)} (${src.length} octets, sha256 ${sum})`);
