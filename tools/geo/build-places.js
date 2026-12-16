// Génère extension/data/places.js à partir de GeoNames « cities500 » (lieux de plus de 500 habitants, CC BY 4.0).
// Usage : cd tools/geo && node build-places.js   (aucune dépendance npm ; curl sert au téléchargement)
//
// Source : https://download.geonames.org/export/dump/cities500.zip, téléchargé une fois dans tools/geo/.cache/
// (dossier ignoré par git). Le fichier attendu est épinglé par son SHA-256 dans tools/geo/cities500.sha256 :
// si le fichier en cache ou téléchargé a un autre hash, le script s'arrête. GeoNames régénère ce fichier chaque
// jour ; pour passer à une version plus récente, voir le message d'erreur (mettre à jour le hash, relancer,
// relire le diff de places.js et les tests carnet-geo).
//
// Format de sortie : une ligne par lieu, "nom|noms alternatifs séparés par ;|pays ISO2|lat×1000|lon×1000|base36(round(3·ln(pop)))",
// triée par population décroissante (quartiers PPLX en bloc final). Décodage : extension/carnet-geo.js.
// Noms alternatifs : les exonymes FR/EN de exonyms.js, plus le nom ASCII de GeoNames (asciiname) quand sa forme
// normalisée diffère de celle du nom (ex. « Łódź » → « Lodz », « Tromsø » → « Tromso »). La colonne
// alternatenames de GeoNames (énorme, multilingue) n'est pas reprise.
// Les lieux historiques ou abandonnés (codes PPLH, PPLQ, PPLW, PPLCH) sont écartés. Les quartiers (PPLX) viennent
// en bloc final, après tous les autres lieux ; un quartier homonyme d'un autre du même pays à moins de ~1 km est retiré.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const exonyms = require('./exonyms');

const SOURCE_URL = 'https://download.geonames.org/export/dump/cities500.zip';
const CACHE = path.join(__dirname, '.cache');
const ZIP = path.join(CACHE, 'cities500.zip');
const HASH_FILE = path.join(__dirname, 'cities500.sha256');
const DROPPED_CODES = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLCH']);

const expected = fs.readFileSync(HASH_FILE, 'utf8').trim().split(/\s+/)[0].toLowerCase();
if (!fs.existsSync(ZIP)) {
  fs.mkdirSync(CACHE, { recursive: true });
  console.log('Téléchargement de', SOURCE_URL);
  // Téléchargé à côté puis renommé : un téléchargement interrompu ne laisse pas de zip tronqué dans le cache.
  const part = ZIP + '.part';
  execFileSync('curl', ['-fsSL', '-o', part, SOURCE_URL], { stdio: 'inherit' });
  fs.renameSync(part, ZIP);
}
const zip = fs.readFileSync(ZIP);
const actual = crypto.createHash('sha256').update(zip).digest('hex');
if (actual !== expected) {
  console.error(
    `Le fichier ${path.relative(process.cwd(), ZIP)} n'a pas le SHA-256 attendu.\n` +
    `  attendu : ${expected} (tools/geo/cities500.sha256)\n  trouvé  : ${actual}\n` +
    'GeoNames régénère cities500.zip chaque jour. Pour adopter ce nouveau fichier :\n' +
    `  1. remplacez le hash dans tools/geo/cities500.sha256 par ${actual} ;\n` +
    '  2. relancez node build-places.js ;\n' +
    '  3. relisez le diff de extension/data/places.js et lancez node tests/run.js carnet-geo.\n' +
    'Pour télécharger à nouveau (fichier en cache abîmé ou trop ancien), supprimez tools/geo/.cache/cities500.zip puis relancez.\n' +
    'Le fichier épinglé ne peut pas être téléchargé une seconde fois : GeoNames ne garde que la version du jour.');
  process.exit(1);
}

// Lecteur zip minimal : une seule entrée, cities500.txt, compressée en deflate.
function unzipEntry(buf, wanted) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('zip illisible');
  let p = buf.readUInt32LE(eocd + 16);
  const count = buf.readUInt16LE(eocd + 10);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (name === wanted) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error(`méthode de compression zip ${method} non prise en charge (seules 0 et 8 le sont)`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(wanted + ' absent du zip');
}

// Mêmes règles que normalizePlace dans extension/carnet-geo.js.
const normalize = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[-'’‘`]/g, ' ').replace(/\s+/g, ' ').trim();
// entiers en millièmes de degré (3 décimales, ~110 m).
const trim = (n) => String(Math.round(n * 1000));
const clean = (s) => String(s).replace(/[|;\n\r]/g, ' ').trim();

// Colonnes GeoNames : geonameid, name, asciiname, alternatenames, latitude, longitude, feature class, feature code,
// country code, cc2, admin1-4, population, elevation, dem, timezone, modification date.
const cities = [];
const dropped = {};
for (const line of unzipEntry(zip, 'cities500.txt').toString('utf8').split('\n')) {
  const f = line.split('\t');
  if (f.length < 19) continue;
  if (DROPPED_CODES.has(f[7])) { dropped[f[7]] = (dropped[f[7]] || 0) + 1; continue; }
  cities.push({ name: clean(f[1]), ascii: clean(f[2]), lat: Number(f[4]), lon: Number(f[5]), country: f[8], population: Number(f[14]) || 0, pplx: f[7] === 'PPLX', pplc: f[7] === 'PPLC' });
}

// Quartiers (PPLX) : un même nom dans le même pays à moins de ~1 km d'un autre quartier gardé est un doublon ;
// seul le plus peuplé reste.
const km = (a, b) => { const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return 6371 * Math.hypot(x, y); };
const keptPplx = new Map();
let pplxDupes = 0;
for (const c of [...cities].filter((c) => c.pplx).sort((a, b) => b.population - a.population)) {
  const k = c.name + '|' + c.country, kept = keptPplx.get(k) || [];
  if (kept.some((o) => km(o, c) < 1)) { c.dupe = true; pplxDupes++; continue; }
  kept.push(c); keptPplx.set(k, kept);
}
for (let i = cities.length - 1; i >= 0; i--) if (cities[i].dupe) cities.splice(i, 1);

const best = new Map();
for (const c of cities) { const k = c.name + '|' + c.country; if (!(best.get(k) >= c.population)) best.set(k, c.population); }
const usedKeys = new Set();
let asciiAlts = 0;
const rows = cities
  .map((c) => {
    const name = c.name;
    const alts = new Set();
    const add = (s) => { s = clean(s); if (s && s !== name) alts.add(s); };
    const key = name + '|' + c.country;
    // Les exonymes vont au lieu le plus peuplé qui porte ce nom dans ce pays.
    if (exonyms[key] && !usedKeys.has(key) && c.population === best.get(key)) { usedKeys.add(key); exonyms[key].split(';').forEach(add); }
    if (c.ascii && c.ascii !== name && normalize(c.ascii) !== normalize(name)) { add(c.ascii); asciiAlts++; }
    return { name, alts: [...alts].join(';'), cc: c.country, lat: trim(c.lat), lon: trim(c.lon), pop: c.population, pplx: c.pplx };
  })
  // Les quartiers (PPLX) forment un bloc final : la recherche, qui lit dans l'ordre, propose d'abord les vrais lieux
  // (« paris » : Paris FR puis les Paris des autres pays, puis les arrondissements). Chaque bloc est trié par population.
  .sort((a, b) => (a.pplx - b.pplx) || (b.pop - a.pop));

// La population ne sert qu'à trier : 2 chiffres significatifs suffisent.
// code = round(3 * ln(pop)) en base 36 ; décodé par exp(code / 3). Le fichier est déjà trié, le code ne sert qu'à l'ordre grossier.
const round3 = (n) => Math.round(3 * Math.log(Math.max(1, n))).toString(36);
const unmatched = Object.keys(exonyms).filter((k) => !usedKeys.has(k));
if (unmatched.length) { console.error('Clés d’exonymes sans lieu correspondant :', unmatched.join(', ')); process.exit(1); }
const lines = rows.map((r) => [r.name, r.alts, r.cc, r.lat, r.lon, round3(r.pop)].join('|'));
const out =
  '// Lieux embarqués : GeoNames cities500 (CC BY 4.0). Fichier généré par tools/geo/build-places.js, ne pas modifier à la main.\n' +
  '// Une ligne par lieu : nom|noms alternatifs séparés par ;|pays ISO2|lat|lon|3*ln(population) en base 36, lat et lon en millièmes de degré.\n' +
  '// Trié par population décroissante, les quartiers (GeoNames PPLX) en bloc final, eux aussi par population décroissante.\n' +
  'const PLACES = ' + '`' + lines.join('\n').replace(/[`\\$]/g, '') + '`;\n';
const target = path.join(__dirname, '..', '..', 'extension', 'data', 'places.js');
fs.writeFileSync(target, out);
console.log(rows.length, 'lieux,', Buffer.byteLength(out), 'octets ;', asciiAlts, 'noms ASCII ajoutés ; écartés :', JSON.stringify(dropped), '; quartiers en double retirés :', pplxDupes, '; quartiers en fin de fichier :', rows.filter((r) => r.pplx).length);

// Point d'un pays entier (lieu « tout le pays » du carnet) : sa capitale (GeoNames PPLC ; s'il y en a plusieurs, la
// plus peuplée), à défaut son lieu le plus peuplé hors quartiers (PPLX). Quelques pays sont fixés à la main
// (COUNTRY_OVERRIDES) quand le choix automatique tromperait. Écrit dans extension/data/countries.js :
// PLACE_COUNTRIES[ISO2] = [lat, lon, capitale ? 1 : 0], lat et lon en millièmes de degré, comme places.js.
// - GQ : GeoNames donne pour capitale Ciudad de la Paz (2 000 habitants, encore en chantier) ; Malabo reste le siège du pouvoir.
// - PS : sans capitale PPLC ; Gaza serait choisie (la plus peuplée) ; Ramallah, siège de l'administration, sert de ville principale.
// - IL (Jérusalem, plus peuplée) et EH (Laâyoune) : le choix automatique convient ; ils sont notés « ville principale »
//   (pas de capitale PPLC dans GeoNames), ce que le carnet dit tel quel.
const COUNTRY_OVERRIDES = { GQ: { name: 'Malabo', capital: true }, PS: { name: 'Ramallah', capital: false } };
const capitals = new Map();
for (const c of cities) {
  if (!c.country || c.pplx) continue;
  const cur = capitals.get(c.country);
  const better = !cur || (c.pplc && !cur.pplc) || (c.pplc === cur.pplc && c.population > cur.population);
  if (better) capitals.set(c.country, c);
}
for (const [cc, o] of Object.entries(COUNTRY_OVERRIDES)) {
  const hit = cities.filter((c) => c.country === cc && c.name === o.name && !c.pplx).sort((a, b) => b.population - a.population)[0];
  if (!hit) { console.error(`Pays ${cc} : lieu ${o.name} introuvable (COUNTRY_OVERRIDES)`); process.exit(1); }
  capitals.set(cc, { ...hit, pplc: o.capital });
}
const countryLines = [...capitals.keys()].sort().map((cc) => { const c = capitals.get(cc); return `  ${cc}: [${trim(c.lat)}, ${trim(c.lon)}, ${c.pplc ? 1 : 0}]`; });
const countriesOut =
  '// Point de chaque pays pour un lieu « tout le pays » : sa capitale (GeoNames PPLC), à défaut sa ville principale.\n' +
  '// GeoNames cities500 (CC BY 4.0). Fichier généré par tools/geo/build-places.js, ne pas modifier à la main.\n' +
  '// PLACE_COUNTRIES[ISO2] = [lat, lon, capitale ? 1 : 0], lat et lon en millièmes de degré.\n' +
  'const PLACE_COUNTRIES = {\n' + countryLines.join(',\n') + '\n};\n';
fs.writeFileSync(path.join(__dirname, '..', '..', 'extension', 'data', 'countries.js'), countriesOut);
console.log(capitals.size, 'pays ;', [...capitals.values()].filter((c) => c.pplc).length, 'avec une capitale');
