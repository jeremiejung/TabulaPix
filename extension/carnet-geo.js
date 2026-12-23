// Lieux embarqués (data/places.js, global PLACES), recherche et distances. Aucun réseau.
let placesIndex = null;

// data/places.js (7 Mo) n'est chargé qu'au besoin : à la première frappe de la phrase secrète, au plus tard avant
// d'ouvrir le carnet. L'écran du verrou et la page « carnet désactivé » ne le chargent jamais. Toujours résolue :
// sans le fichier, la recherche de lieux ne propose rien (les pays restent).
let placesLoad = null;
const placesReady = () => typeof PLACES !== 'undefined';
function ensurePlaces() {
  if (placesReady()) return Promise.resolve();
  if (!placesLoad) {
    placesLoad = new Promise((done) => {
      const s = document.createElement('script');
      s.src = 'data/places.js';
      s.onload = done;
      s.onerror = () => { placesLoad = null; done(); };
      document.head.append(s);
    });
  }
  return placesLoad;
}

function normalizePlace(s) {
  return foldMarks(s).toLowerCase()
    .replace(/[-'’‘`]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Index compact : pour chaque lieu, ses noms normalisés réunis en un seul texte (séparés par un saut de ligne, que
// normalizePlace ne laisse jamais dans un nom) et sa ligne de PLACES ; le lieu n'est lu de sa ligne que s'il est
// proposé. Les lignes de PLACES sont déjà triées par population décroissante, les quartiers (GeoNames PPLX) en bloc
// final : la recherche, qui s'arrête à `limit`, propose donc les quartiers après les autres lieux
// (lat/lon en millièmes de degré, population approchée : 3*ln(pop) en base 36).
const NAME_SEP = '\n';
const newPlacesIndex = () => ({ keys: [], lines: [], get length() { return this.keys.length; } });
function addPlaceLine(line, index) {
  const f = line.split('|');
  if (f.length < 6) return;
  let key = normalizePlace(f[0]);
  if (f[1]) for (const a of f[1].split(';')) key += NAME_SEP + normalizePlace(a);
  index.keys.push(key);
  index.lines.push(line);
}
function placeOfLine(line) {
  const f = line.split('|');
  return { name: f[0], country: f[2], lat: Number(f[3]) / 1000, lon: Number(f[4]) / 1000, population: Math.round(Math.exp(parseInt(f[5], 36) / 3)) };
}
// Chaque lieu de l'index, en entier : { names, place } (import de contacts, qui les parcourt tous une fois).
function* placeEntries() {
  if (!placesIndex) return;
  for (let i = 0; i < placesIndex.keys.length; i++) yield { names: placesIndex.keys[i].split(NAME_SEP), place: placeOfLine(placesIndex.lines[i]) };
}

function buildPlacesIndex() {
  const lines = PLACES.split('\n');
  const index = newPlacesIndex();
  for (let i = 0; i < lines.length; i++) addPlaceLine(lines[i], index);
  return index;
}

// Prépare l'index par petits morceaux quand la page est inactive (la liste compte plus de 200 000 lieux :
// le construire d'un bloc prend près d'une demi-seconde). Une recherche faite avant la fin le construit d'un coup.
// Un seul travail à la fois ; `stop()` vrai (carnet désactivé, par exemple) l'abandonne.
let placesWarming = false;
function warmPlacesIndex(stop = () => false) {
  if (placesIndex || placesWarming || !placesReady() || typeof requestIdleCallback !== 'function') return;
  placesWarming = true;
  let lines = null, i = 0;
  const index = newPlacesIndex();
  const step = (deadline) => {
    if (placesIndex || stop()) { placesWarming = false; return; }
    if (!lines) lines = PLACES.split('\n');
    while (i < lines.length && deadline.timeRemaining() > 1) {
      for (const end = Math.min(i + 2000, lines.length); i < end; i++) addPlaceLine(lines[i], index);
    }
    if (i < lines.length) requestIdleCallback(step);
    else { placesIndex = index; placesWarming = false; }
  };
  requestIdleCallback(step);
}

// Noms exacts (forme normalisée) d'abord, puis noms qui commencent par la requête ; chaque groupe dans l'ordre
// du fichier (population décroissante, quartiers à la fin). « paris » donne Paris FR, puis les Paris d'ailleurs,
// avant les arrondissements « Paris 15 Vaugirard »… Un nom commence le texte des noms ou suit un séparateur.
function searchPlaces(query, limit = 8) {
  const q = normalizePlace(query || '');
  if (!q || !placesReady()) return [];
  if (!placesIndex) placesIndex = buildPlacesIndex();
  const { keys, lines } = placesIndex;
  const sq = NAME_SEP + q, qs = q + NAME_SEP, sqs = sq + NAME_SEP;
  const exact = [], prefix = [];
  for (let i = 0; i < keys.length && exact.length < limit; i++) {
    const k = keys[i];
    if (!k.startsWith(q) && !k.includes(sq)) continue; // aucun nom ne commence par la requête
    if (k === q || k.startsWith(qs) || k.endsWith(sq) || k.includes(sqs)) exact.push(i);
    else if (prefix.length < limit) prefix.push(i);
  }
  return exact.concat(prefix).slice(0, limit).map((i) => placeOfLine(lines[i]));
}

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Un point n'existe que si lat et lon sont des nombres dans leurs bornes (mêmes règles que Carnet.normalize).
const hasCoords = (p) => typeof p.lat === 'number' && typeof p.lon === 'number' && p.lat >= -90 && p.lat <= 90 && p.lon >= -180 && p.lon <= 180;

// Lieux d'une fiche, le principal d'abord. Une fiche sans `places` (forme d'avant) n'a que son lieu à plat.
const placesOf = (p) => (Array.isArray(p.places) && p.places.length ? p.places : [{ city: p.city || '', country: p.country || '', lat: p.lat, lon: p.lon }]);

// Lieu de la fiche le plus proche de `from` : { place, index, km }, ou null si aucun lieu n'a de point.
// À égalité, le premier dans l'ordre de la fiche (le principal d'abord).
// Départ dans le pays d'un lieu « tout le pays » : distance 0 (« dans le pays »), pas la distance à sa capitale.
function nearestPlace(p, from) {
  let best = null;
  placesOf(p).forEach((place, index) => {
    if (!hasCoords(place)) return;
    const km = place.whole && from.country && place.country === from.country ? 0 : distanceKm(from, place);
    if (!best || km < best.km) best = { place, index, km };
  });
  return best;
}

// Chaque fiche est classée par son lieu le plus proche : km (null sans point) et near (ce lieu, ou null).
// Les fiches sans coordonnées vont à la fin, dans leur ordre d'origine.
function sortByDistance(people, from) {
  const withKm = people.map((p) => { const n = nearestPlace(p, from); return { ...p, km: n ? n.km : null, near: n ? n.place : null }; });
  const near = withKm.filter((p) => p.km !== null).sort((a, b) => a.km - b.km);
  return near.concat(withKm.filter((p) => p.km === null));
}

// Autres noms d'un pays (langue du pays, abréviations, anciens noms), en plus de ses noms français et anglais :
// reconnus à l'import de contacts (.vcf), dans les propositions de lieux et dans le filtre de la liste.
const COUNTRY_ALIASES = {
  DE: ["Deutschland"], ES: ["España", "Espanya", "Espainia"], IT: ["Italia"], CH: ["Schweiz", "Suisse", "Svizzera", "Svizra"],
  AT: ["Österreich"], NL: ["Nederland", "Holland", "Hollande"], BE: ["België", "Belgique", "Belgien"], LU: ["Lëtzebuerg", "Luxemburg"],
  PL: ["Polska"], EE: ["Eesti"], LV: ["Latvija"], LT: ["Lietuva"], FI: ["Suomi"], SE: ["Sverige"], NO: ["Norge", "Noreg"],
  DK: ["Danmark"], IS: ["Ísland"], IE: ["Éire"], PT: ["Portugal"], GR: ["Ελλάδα", "Ellada", "Hellas"], CY: ["Κύπρος"],
  CZ: ["Česko", "Česká republika", "République tchèque", "Tchéquie", "Czech Republic", "Czechia"], SK: ["Slovensko"], SI: ["Slovenija"], HR: ["Hrvatska"], HU: ["Magyarország"],
  RO: ["România"], BG: ["България"], RS: ["Srbija", "Србија"], RU: ["Россия", "Rossiya"], UA: ["Україна", "Ukraina"],
  TR: ["Türkiye"], BR: ["Brasil"], MX: ["México"], JP: ["日本", "Nippon", "Nihon"], CN: ["中国"],
  KR: ["대한민국", "Corée du Sud", "South Korea"], MM: ["Birmanie", "Myanmar", "Burma"],
  US: ["US", "U.S.", "USA", "U.S.A.", "United States", "United States of America", "États-Unis", "États-Unis d'Amérique"],
  GB: ["UK", "U.K.", "Royaume-Uni", "United Kingdom", "Great Britain", "Britain", "England", "Scotland", "Wales", "Northern Ireland", "Angleterre", "Écosse", "Pays de Galles"],
};
// À préfixe égal, ces pays passent devant (« Corée » : la Corée du Sud avant la Corée du Nord).
const COUNTRY_FIRST = ["KR"];

// Pays entier (lieu « tout le pays ») : le point de sa capitale (data/countries.js : [lat, lon, capitale ? 1 : 0]),
// indicatif ; capital faux quand c'est sa ville principale faute de capitale connue. null si le pays est inconnu.
function countryPoint(cc) {
  const c = typeof PLACE_COUNTRIES !== 'undefined' ? PLACE_COUNTRIES[String(cc || '').toUpperCase()] : null;
  return c ? { lat: c[0] / 1000, lon: c[1] / 1000, capital: c[2] !== 0 } : null;
}
// Noms des pays : français, anglais et autres noms (forme normalisée), calculés une fois.
let countryNames = null;
function countryNamesIndex() {
  if (!countryNames) {
    countryNames = [];
    for (const cc of typeof PLACE_COUNTRIES !== 'undefined' ? Object.keys(PLACE_COUNTRIES) : []) {
      const all = ['fr', 'en'].map((l) => countryName(cc, l)).concat(COUNTRY_ALIASES[cc] || []);
      const names = [...new Set(all.map(normalizePlace))].filter((n) => n && n !== cc.toLowerCase());
      countryNames.push({ cc, names });
    }
    countryNames.sort((a, b) => (COUNTRY_FIRST.includes(b.cc) - COUNTRY_FIRST.includes(a.cc)) || (a.cc < b.cc ? -1 : 1));
  }
  return countryNames;
}
// Pays dont un nom est exactement la requête (exact), ou commence par elle, 3 lettres au moins (prefix) :
// { exact: [...], prefix: [...] }, chacun [{ country, lat, lon, whole: true }]. Les propositions de lieux montrent
// un pays exact en premier, et les pays « par préfixe » seulement après les villes (« Par » : Paris avant Paraguay).
function searchCountries(query) {
  const q = normalizePlace(query || '');
  const exact = [], prefix = [];
  if (!q) return { exact, prefix };
  for (const { cc, names } of countryNamesIndex()) {
    if (names.includes(q)) exact.push(cc);
    else if (q.length >= 3 && names.some((n) => n.startsWith(q))) prefix.push(cc);
  }
  const out = (cc) => ({ country: cc, ...countryPoint(cc), whole: true });
  return { exact: exact.map(out), prefix: prefix.map(out) };
}
// Le filtre de la liste trouve-t-il le pays `cc` ? La requête normalisée (3 caractères au moins) doit commencer un
// de ses noms (français, anglais, autres noms), ou un mot d'un de ces noms : « let » et « lettonie » trouvent la
// Lettonie, « etats unis » les États-Unis, mais « ali » ne trouve ni l'Italie ni le Mali.
// Noms normalisés d'un pays et leurs mots, calculés une fois par code (le filtre les relit à chaque frappe).
const countryWords = new Map();
function countryMatches(cc, nq) {
  if (!cc || !nq || nq.length < 3) return false;
  const key = String(cc);
  let names = countryWords.get(key);
  if (!names) {
    names = ['fr', 'en'].map((l) => countryName(cc, l)).concat(COUNTRY_ALIASES[key.toUpperCase()] || []).map(normalizePlace)
      .map((n) => ({ n, words: n.split(' ') }));
    countryWords.set(key, names);
  }
  return names.some(({ n, words }) => n.startsWith(nq) || words.some((w) => w.startsWith(nq)));
}

// Nom d'un pays dans une langue : un Intl.DisplayNames par langue, chaque nom calculé une fois.
const regionNames = new Map(), countryNameCache = new Map();
function countryName(code, lang) {
  const key = lang + '|' + code;
  let name = countryNameCache.get(key);
  if (name === undefined) {
    try {
      if (!regionNames.has(lang)) regionNames.set(lang, new Intl.DisplayNames([lang], { type: 'region' }));
      name = regionNames.get(lang).of(String(code).toUpperCase()) || code;
    } catch { name = code; }
    countryNameCache.set(key, name);
  }
  return name;
}
