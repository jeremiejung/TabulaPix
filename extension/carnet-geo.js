// Lieux embarqués (data/places.js, global PLACES), recherche et distances. Aucun réseau.
let placesIndex = null;

function normalizePlace(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[-'’‘`]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Construit l'index au premier appel. Les lignes de PLACES sont déjà triées par population décroissante
// (lat/lon en millièmes de degré, population approchée : 3*ln(pop) en base 36).
function buildPlacesIndex() {
  const lines = PLACES.split('\n');
  const index = [];
  for (let i = 0; i < lines.length; i++) {
    const f = lines[i].split('|');
    if (f.length < 6) continue;
    const names = [normalizePlace(f[0])];
    if (f[1]) for (const a of f[1].split(';')) names.push(normalizePlace(a));
    index.push({ names, place: { name: f[0], country: f[2], lat: Number(f[3]) / 1000, lon: Number(f[4]) / 1000, population: Math.round(Math.exp(parseInt(f[5], 36) / 3)) } });
  }
  return index;
}

function searchPlaces(query, limit = 8) {
  const q = normalizePlace(query || '');
  if (!q) return [];
  if (!placesIndex) placesIndex = buildPlacesIndex();
  const out = [];
  for (let i = 0; i < placesIndex.length && out.length < limit; i++) {
    const e = placesIndex[i];
    for (let j = 0; j < e.names.length; j++) {
      if (e.names[j].startsWith(q)) { out.push({ ...e.place }); break; }
    }
  }
  return out;
}

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Un point n'existe que si lat et lon sont des nombres dans leurs bornes (mêmes règles que Carnet.normalize).
const hasCoords = (p) => typeof p.lat === 'number' && typeof p.lon === 'number' && p.lat >= -90 && p.lat <= 90 && p.lon >= -180 && p.lon <= 180;

// Les fiches sans coordonnées vont à la fin (km: null), dans leur ordre d'origine.
function sortByDistance(people, from) {
  const withKm = people.map((p) => ({ ...p, km: hasCoords(p) ? distanceKm(from, p) : null }));
  const near = withKm.filter((p) => p.km !== null).sort((a, b) => a.km - b.km);
  return near.concat(withKm.filter((p) => p.km === null));
}

function countryName(code, lang) {
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(String(code).toUpperCase()) || code; } catch { return code; }
}
