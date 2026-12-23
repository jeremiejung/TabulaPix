// Copie le module argon2 de hash-wasm (MIT) dans extension/vendor/hash-wasm/ : la version navigateur
// (dist/argon2.umd.min.js, global `hashwasm`, WebAssembly embarqué), sa licence et son numéro de version.
// Hors extension, jamais livré. Usage : cd tools/argon2 && npm ci --ignore-scripts && node vendor-argon2.js
// La version est épinglée dans package.json ; le SHA-256 du fichier copié dans argon2.umd.min.sha256.
// Nouvelle version : changer package.json, npm install --ignore-scripts, relancer avec --update-hash,
// relire le diff, puis lancer node tests/run.js carnet-crypto.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PKG = path.join(__dirname, 'node_modules', 'hash-wasm');
const OUT = path.resolve(__dirname, '../../extension/vendor/hash-wasm');
const HASH = path.join(__dirname, 'argon2.umd.min.sha256');

const want = require('./package.json').devDependencies['hash-wasm'];
const have = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8')).version;
if (have !== want) { console.error(`hash-wasm ${have} installé, ${want} attendu : npm ci --ignore-scripts`); process.exit(1); }

const src = fs.readFileSync(path.join(PKG, 'dist', 'argon2.umd.min.js'));
const sum = crypto.createHash('sha256').update(src).digest('hex');
const line = `${sum}  argon2.umd.min.js (hash-wasm ${have})\n`;
if (process.argv.includes('--update-hash')) fs.writeFileSync(HASH, line);
const pinned = fs.existsSync(HASH) ? fs.readFileSync(HASH, 'utf8').split(/\s+/)[0] : '';
if (pinned !== sum) { console.error(`SHA-256 ${sum} différent de celui épinglé (${pinned || 'aucun'}). Vérifiez, puis --update-hash.`); process.exit(1); }

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'argon2.umd.min.js'), src);
const mit = fs.readFileSync(path.join(PKG, 'LICENSE'), 'utf8').trim();
fs.writeFileSync(path.join(OUT, 'LICENSE'), `hash-wasm ${have} — https://github.com/Daninet/hash-wasm\n\n${mit}\n`);
fs.writeFileSync(path.join(OUT, 'VERSION'), `hash-wasm ${have}\ndist/argon2.umd.min.js\nsha256 ${sum}\n`);
console.log(`hash-wasm ${have} copié dans ${path.relative(process.cwd(), OUT)} (${src.length} octets, sha256 ${sum})`);
