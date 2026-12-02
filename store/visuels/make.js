// Refait les visuels du Chrome Web Store (store/images/) et les images d'aperçu du site (docs/assets/og-*.png),
// en FR et EN : node store/visuels/make.js
// Captures de l'extension réelle (Playwright), puis mise en page avec la police du site.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabulapix-visuels-'));
const ext = path.join(tmp, 'ext'), raw = path.join(tmp, 'raw');
fs.cpSync(path.join(ROOT, 'extension'), ext, { recursive: true });
fs.mkdirSync(raw);
const m = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
m.host_permissions = ['https://*/*']; // copie de travail seulement : sites autorisés d'avance
fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(m));
fs.copyFileSync(path.join(ROOT, 'docs/assets/fonts/libre-franklin.woff2'), path.join(tmp, 'franklin.woff2'));
for (const n of ['icon-32.svg', 'icon-48.svg']) fs.copyFileSync(path.join(ROOT, 'extension/icons', n), path.join(tmp, n));
execFileSync('node', [path.join(__dirname, 'capture.js'), ext, raw], { stdio: 'inherit' });
execFileSync('node', [path.join(__dirname, 'compose.js'), path.join(ROOT, 'store/images'), tmp], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });
console.log('Visuels refaits dans store/images/ et docs/assets/og-*.png');
