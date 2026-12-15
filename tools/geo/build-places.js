// Génère extension/data/places.js à partir de all-the-cities (GeoNames cities1000).
// Usage : cd tools/geo && npm install && node build-places.js
// Format : une ligne par lieu, "nom|noms alternatifs FR/EN séparés par ;|pays ISO2|lat|lon|population".
const fs = require('fs');
const path = require('path');
const cities = require('all-the-cities');
const exonyms = require('./exonyms');

// entiers en millièmes de degré (3 décimales, ~110 m).
const trim = (n) => String(Math.round(n * 1000));
const clean = (s) => String(s).replace(/[|;\n\r]/g, ' ').trim();
const best = new Map();
for (const c of cities) { const k = String(c.name).replace(/[|;\n\r]/g, ' ').trim() + '|' + c.country; if (!(best.get(k) >= c.population)) best.set(k, c.population); }
const usedKeys = new Set();
const rows = cities
  .map((c) => {
    const name = clean(c.name);
    const alts = new Set();
    const add = (s) => { s = clean(s); if (s && s !== name) alts.add(s); };
    const key = name + '|' + c.country;
    // Les exonymes vont au lieu le plus peuplé qui porte ce nom dans ce pays.
    if (exonyms[key] && !usedKeys.has(key) && c.population === best.get(key)) { usedKeys.add(key); exonyms[key].split(';').forEach(add); }
    if (c.altName && c.altName.length > 2) c.altName.split(',').forEach(add);
    const [lon, lat] = c.loc.coordinates;
    return { name, alts: [...alts].join(';'), cc: c.country, lat: trim(lat), lon: trim(lon), pop: c.population };
  })
  .sort((a, b) => b.pop - a.pop);

// La population ne sert qu'à trier : 2 chiffres significatifs suffisent.
// code = round(3 * ln(pop)) en base 36 ; décodé par exp(code / 3). Le fichier est déjà trié, le code ne sert qu'à l'ordre grossier.
const round3 = (n) => Math.round(3 * Math.log(Math.max(1, n))).toString(36);
const unmatched = Object.keys(exonyms).filter((k) => !usedKeys.has(k));
if (unmatched.length) { console.error('Clés d’exonymes sans lieu correspondant :', unmatched.join(', ')); process.exit(1); }
const lines = rows.map((r) => [r.name, r.alts, r.cc, r.lat, r.lon, round3(r.pop)].join('|'));
const out =
  '// Lieux embarqués : GeoNames (CC BY 4.0), via all-the-cities. Fichier généré par tools/geo/build-places.js, ne pas modifier à la main.\n' +
  '// Une ligne par lieu : nom|noms alternatifs FR/EN séparés par ;|pays ISO2|lat|lon|3*ln(population) en base 36 (trié par population décroissante), lat et lon en millièmes de degré.\n' +
  'const PLACES = ' + '`' + lines.join('\n').replace(/[`\\$]/g, '') + '`;\n';
const target = path.join(__dirname, '..', '..', 'extension', 'data', 'places.js');
fs.writeFileSync(target, out);
console.log(rows.length, 'lieux,', Buffer.byteLength(out), 'octets');
