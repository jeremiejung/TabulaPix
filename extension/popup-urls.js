"use strict";
// TabulaPix — fenêtre (popup ou colonne). Adresses de recherche, ordre des agences, icônes.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Construction des URL ---------- */

const utf8 = (s) => new TextEncoder().encode(s);
// gzip et base64 : gzipBytes, bytesToBase64 (shared.js)

const toHex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();

async function applySteps(text, steps) {
  let value = text; // string ou Uint8Array
  for (const step of steps || []) {
    const asBytes = typeof value === "string" ? utf8(value) : value;
    const asText = typeof value === "string" ? value : new TextDecoder().decode(value);
    switch (step) {
      case "uri": value = encodeURIComponent(asText); break;
      case "hex": value = toHex(asBytes); break;
      case "gzip": value = await gzipBytes(asBytes); break;
      case "base64": value = bytesToBase64(asBytes); break;
      default: throw new Error(t("spec.step", { step }));
    }
  }
  return typeof value === "string" ? value : bytesToBase64(value);
}

// Mots-clés sans accents ni caractères spéciaux (agences « ascii ») : accents retirés,
// ligatures et ponctuation typographique remplacées, tout autre caractère non ASCII
// remplacé par une espace.
function asciiQuery(q) {
  const map = { "œ": "oe", "Œ": "OE", "æ": "ae", "Æ": "AE", "ß": "ss", "’": "'", "‘": "'", "«": '"', "»": '"', "“": '"', "”": '"' };
  return q.normalize("NFD").replace(/\p{M}/gu, "").replace(/[œŒæÆß’‘«»“”]/g, (c) => map[c])
    .replace(/[^\x20-\x7e]/g, " ").replace(/\s+/g, " ").trim();
}

async function buildUrl(agency, q, options) {
  if (agency.ascii) q = asciiQuery(q);
  // {q:slug} : mots séparés par des tirets (ex. « estonie-frontière »).
  const slug = q.split(/\s+/).filter(Boolean).map(encodeURIComponent).join("-");
  let url = applyOptions(agency.url, options).split("{q:slug}").join(slug).split("{q}").join(encodeURIComponent(q));
  if (url.includes("{payload}")) {
    const jsonSafe = JSON.stringify(q).slice(1, -1); // échappe " et \
    const payload = (agency.payload || "").split("{q}").join(jsonSafe);
    url = url.split("{payload}").join(await applySteps(payload, agency.encode));
  }
  return url;
}

/* ---------- Interface ---------- */

const ORDER_KEY = "agencyOrder";
let ALL = AGENCIES; // intégrées + personnalisées (complété au chargement)
let AGENCY_BY_ID = new Map(ALL.map((a) => [a.id, a]));
let currentFolderOf = {}; // dossier de chaque agence (pour les groupes d'onglets)
let keptChecked = []; // coches des agences d'un dossier masqué (absentes de la liste)
let fullOrder = []; // ordre de toutes les agences, masquées comprises

// Ordre choisi par l'utilisateur ; une agence ajoutée depuis dans config.js
// se place juste après celle qui la précède dans config.js (sinon en tête),
// les agences retirées sont ignorées.
function orderedAgencies(order) {
  const seen = new Set();
  const out = [];
  for (const id of order) {
    const a = AGENCY_BY_ID.get(id);
    if (a && !seen.has(id)) { out.push(a); seen.add(id); }
  }
  ALL.forEach((a, i) => {
    if (seen.has(a.id)) return;
    const prev = i > 0 ? out.indexOf(ALL[i - 1]) : -1;
    out.splice(prev + 1, 0, a);
    seen.add(a.id);
  });
  return out;
}

/* ---------- Icônes (SVG dessinés, même trait partout) ---------- */
const ICONS = {
  undo: '<path d="M5.5 3.5 2.5 6.5l3 3"/><path d="M2.8 6.5h6.7a3.5 3.5 0 0 1 0 7H7"/>', // annuler : dessinée ici, identique sur tous les systèmes
  chevron: '<path d="M4 6l4 4 4-4"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="6" cy="3.5" r="1.1"/><circle cx="10" cy="3.5" r="1.1"/><circle cx="6" cy="8" r="1.1"/><circle cx="10" cy="8" r="1.1"/><circle cx="6" cy="12.5" r="1.1"/><circle cx="10" cy="12.5" r="1.1"/></g>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5"/>',
  plus: '<path d="M8 3.5v9M3.5 8h9"/>',
  check: '<path d="M3.5 8.5l3 3 6-7"/>',
  warn: '<path d="M8 2.5l6 11H2z"/><path d="M8 6.5v3.2M8 11.6v.1"/>',
  dot: '<circle cx="8" cy="8" r="4.5"/>',
  pencil: '<path d="M10.5 2.8l2.7 2.7L6 12.7l-3.3.6.6-3.3z"/><path d="M9 4.3l2.7 2.7"/>',
  eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  login: '<path d="M9.5 2.5h3.5v11H9.5"/><path d="M2.5 8h7.5M7 5l3 3-3 3"/>',
  share: '<path d="M14.2 1.8 1.8 6.9l5 2.3 2.3 5z"/><path d="M14.2 1.8 6.8 9.2"/>', // avion en papier : envoyer
  boxOn: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 8.2l2 2 4-4.5"/>', // Tout cocher
  boxOff: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/>', // Tout décocher
  eyeOff: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><path d="M2.5 13.5l11-11"/>',
};
function icon(name) {
  const tpl = document.createElement("template");
  tpl.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
  return tpl.content.firstChild;
}
