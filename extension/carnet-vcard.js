"use strict";
/*
 * Import de contacts vCard (.vcf) dans le carnet (page carnet.html, chargé après carnet-share.js).
 * Les fichiers sont lus sur cet ordinateur (File.arrayBuffer), jamais envoyés. vCard 2.1, 3.0 et 4.0 :
 * lignes repliées, quoted-printable (coupures douces comprises), base64, CHARSET, BOM, CRLF ou LF.
 * Seuls nom, prénom, email, téléphone, adresses (ville, pays), GEO, ORG, TITLE, NOTE, URL et profils
 * (X-SOCIALPROFILE, SOCIALPROFILE, IMPP en https) sont lus ;
 * PHOTO, LOGO, SOUND, KEY et le reste sont ignorés. Aperçu, puis « Ajouter » ou « Annuler » ;
 * les contacts lus ne vivent que dans `vcard`, effacé à la fermeture de la fenêtre (et donc au verrou).
 */

const VCARD_MAX_BYTES = 5 * 1024 * 1024;   // par fichier
const VCARD_MAX_TOTAL = 15 * 1024 * 1024;  // pour tous les fichiers d'un import
const VCARD_MAX_CARDS = 5000;            // par import
const VCARD_NOTES_MAX = 2000;
const VCARD_FIELD_MAX = 200;
const VCARD_MAX_PLACES = 5;
const VCARD_WANTED = new Set(["version", "n", "fn", "org", "title", "email", "tel", "adr", "geo", "note", "url", "impp", "socialprofile", "x-socialprofile"]);
const VCARD_KEEP = new Set([...VCARD_WANTED, "begin", "end", "agent"]); // lignes à assembler
let vcard = null;    // { people, pv, noName, skipped } pendant un import
let vcBusy = false;  // « Ajouter » en cours : la fenêtre ne se ferme pas

/* ---------- Octets et lignes ---------- */

// Octets → chaîne « binaire » (un caractère par octet) : les lignes sont découpées avant tout décodage,
// chaque valeur est ensuite décodée selon son propre CHARSET.
function bytesToBinary(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return s;
}
function binaryToBytes(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
  return b;
}
function fileBinary(buf) {
  let bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) { // UTF-16 : repassé en UTF-8
    bytes = new TextEncoder().encode(new TextDecoder(bytes[0] === 0xff ? "utf-16le" : "utf-16be").decode(bytes));
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) bytes = bytes.subarray(3); // BOM UTF-8
  return bytesToBinary(bytes);
}
// Sans CHARSET (ou UTF-8 annoncé) : UTF-8 s'il est valable, sinon WINDOWS-1252 (anciens exports).
function decodeText(bytes, charset) {
  if (charset && !/^utf-?8$/i.test(charset)) {
    try { return new TextDecoder(charset).decode(bytes); } catch { /* étiquette inconnue : comme sans CHARSET */ }
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}
function qpDecode(s) {
  const out = new Uint8Array(s.length);
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { out[n++] = parseInt(s.substr(i + 1, 2), 16); i += 2; }
    else if (s[i] === "=" && i === s.length - 1) break; // coupure douce en fin de valeur
    else out[n++] = s.charCodeAt(i) & 255;
  }
  return out.subarray(0, n);
}

const headOf = (line) => { const i = line.indexOf(":"); return i < 0 ? line : line.slice(0, i); };
const isFold = (s) => s[0] === " " || s[0] === "\t";
// Début d'une propriété ([groupe.]NOM[;…]:) que la lecture connaît (gardée, ou ignorée mais à ne pas mêler
// au texte : PHOTO, LOGO, SOUND, KEY, X-…), écrite en capitales comme le font les logiciels : une coupure
// douce quoted-printable ne l'avale jamais (un QP valable ne finit jamais par « = » ; ce garde ne sert qu'aux
// fichiers abîmés). Un texte comme « Tel: » ou « http: » reste du texte.
const PROP_START = new RegExp("^([A-Za-z0-9-]+\\.)?(" + [...VCARD_KEEP, "photo", "logo", "sound", "key"].map((n) => n.toUpperCase()).join("|") + "|X-[A-Z0-9-]+)(;[^:]*)?:");
function propName(line) {
  let h = headOf(line);
  const sc = h.indexOf(";");
  if (sc >= 0) h = h.slice(0, sc);
  h = h.trim().toLowerCase();
  const dot = h.lastIndexOf(".");
  return dot >= 0 ? h.slice(dot + 1) : h;
}
// Lignes logiques utiles, en une passe. Une ligne qui commence par une espace ou une tabulation prolonge la
// précédente ; en quoted-printable, un « = » en fin de ligne (coupure douce) aussi, sauf devant le début d'une
// propriété ou END:VCARD. Les morceaux sont joints une seule fois ; ceux des propriétés ignorées (PHOTO, LOGO,
// SOUND, KEY…) sont sautés sans être assemblés.
function logicalLines(bin) {
  const raw = bin.split(/\r\n|\r|\n/);
  const out = [];
  let i = 0;
  while (i < raw.length) {
    const first = raw[i++];
    if (!first || isFold(first)) continue; // ligne vide, ou suite sans début
    const pieces = VCARD_KEEP.has(propName(first)) ? [first] : null;
    const qp = /quoted-printable/i.test(headOf(first));
    let last = first;
    while (i < raw.length) {
      const next = raw[i];
      if (qp && last.endsWith("=") && !PROP_START.test(next)) {
        if (pieces) { pieces[pieces.length - 1] = pieces[pieces.length - 1].slice(0, -1); pieces.push(next); }
      } else if (next && isFold(next)) {
        if (pieces) pieces.push(next.slice(1));
      } else break;
      last = next;
      i++;
    }
    if (pieces) out.push(pieces.length === 1 ? first : pieces.join(""));
  }
  return out;
}

// Découpe `s` sur `sep`, hors guillemets.
function splitQuoted(s, sep) {
  const out = [];
  let q = false, start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') q = !q;
    else if (s[i] === sep && !q) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out;
}

// [groupe.]NOM[;paramètres]:valeur. Nom et paramètres sans tenir compte de la casse.
function parseLine(line) {
  let i = 0, q = false;
  for (; i < line.length; i++) {
    if (line[i] === '"') q = !q;
    else if (line[i] === ":" && !q) break;
  }
  if (i >= line.length) return null;
  const parts = splitQuoted(line.slice(0, i), ";");
  let name = parts[0].trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  if (dot >= 0) name = name.slice(dot + 1); // item1.EMAIL
  const params = { type: [], encoding: "", charset: "", pref: null };
  for (const raw of parts.slice(1)) {
    const eq = raw.indexOf("=");
    let k, v;
    if (eq < 0) { v = raw.trim(); k = /^(quoted-printable|base64|b|8bit|7bit)$/i.test(v) ? "encoding" : "type"; } // 2.1 : TEL;CELL;PREF
    else { k = raw.slice(0, eq).trim().toLowerCase(); v = raw.slice(eq + 1).trim(); }
    v = v.replace(/^"|"$/g, "");
    if (k === "type") params.type.push(...v.toLowerCase().split(",").map((x) => x.trim()).filter(Boolean));
    else if (k === "encoding") params.encoding = v.toLowerCase();
    else if (k === "charset") params.charset = v;
    else if (k === "pref") { const n = parseInt(v, 10); if (n > 0) params.pref = n; }
  }
  return { name, params, value: line.slice(i + 1) };
}

// Fiches brutes (listes de propriétés utiles) de tous les fichiers, et leur nombre par fichier ;
// plus de VCARD_MAX_CARDS : too-many. Un BEGIN:VCARD juste après « AGENT: » vide (2.1) ouvre une carte
// imbriquée, ignorée ; tout autre BEGIN:VCARD termine la carte en cours (END manquant) et en ouvre une neuve.
function readCards(bufs) {
  const cards = [], perFile = [];
  const push = (c) => { cards.push(c); if (cards.length > VCARD_MAX_CARDS) throw new Error("too-many"); };
  for (const buf of bufs) {
    const before = cards.length;
    let depth = 0, cur = null, agent = false;
    for (const line of logicalLines(fileBinary(buf))) {
      const pr = parseLine(line);
      if (!pr) continue;
      const isCard = pr.value.trim().toLowerCase() === "vcard";
      if (pr.name === "begin" && isCard) {
        if (depth > 0 && agent) depth++;
        else { if (cur && cur.length) push(cur); cur = []; depth = 1; }
        agent = false;
        continue;
      }
      if (pr.name === "end" && isCard) {
        if (depth > 0 && --depth === 0) { push(cur); cur = null; }
        agent = false;
        continue;
      }
      agent = pr.name === "agent" && !pr.value.trim();
      if (depth === 1 && VCARD_WANTED.has(pr.name)) cur.push(pr);
    }
    if (cur && cur.length) push(cur); // carte non terminée en fin de fichier : gardée
    perFile.push(cards.length - before);
  }
  return { cards, perFile };
}

/* ---------- Valeurs ---------- */

function valueText(prop) {
  const enc = prop.params.encoding;
  let bytes;
  if (enc === "quoted-printable") bytes = qpDecode(prop.value);
  else if (enc === "b" || enc === "base64") {
    try { bytes = binaryToBytes(atob(prop.value.replace(/\s+/g, ""))); } catch { return ""; }
  } else bytes = binaryToBytes(prop.value);
  return decodeText(bytes, prop.params.charset).replace(/\r\n?/g, "\n");
}
// Découpe sur `sep` non échappé (la barre oblique inverse protège le caractère suivant).
function splitEsc(s, sep) {
  const out = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 1 < s.length) { cur += s[i] + s[i + 1]; i++; }
    else if (s[i] === sep) { out.push(cur); cur = ""; }
    else cur += s[i];
  }
  out.push(cur);
  return out;
}
// 3.0 et 4.0 : \, \; \n \\ ; 2.1 : seulement \;
const unesc = (s, v21) => (v21 ? s.replace(/\\;/g, ";") : s.replace(/\\(.)/g, (m, c) => (c === "n" || c === "N" ? "\n" : c)));
const clip = (s, n = VCARD_FIELD_MAX) => (s.length > n ? s.slice(0, n).trim() : s);
const prefRank = (p) => p.params.pref ?? (p.params.type.includes("pref") ? 1 : 101);
// Premier élément de plus petit score, l'ordre du fichier à égalité.
const pick = (list, score) => list.map((p, i) => ({ p, i, s: score(p) })).sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.p)[0] || null;

function parseGeo(s) {
  let t = s.trim(), parts;
  if (/^geo:/i.test(t)) parts = t.slice(4).split(";")[0].split(","); // 4.0 : geo:lat,lon[;u=…]
  else parts = t.split(/[;,]/);                                     // 3.0 : lat;lon
  if (parts.length < 2 || !parts[0].trim() || !parts[1].trim()) return null;
  const lat = Number(parts[0]), lon = Number(parts[1]);
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 ? { lat, lon } : null;
}

/* ---------- Lieux ---------- */

// Noms de pays dans leur langue, et variantes courantes, en plus des noms français et anglais d'Intl.
// COUNTRY_ALIASES : carnet-geo.js (aussi pour les propositions de lieux et le filtre).
const countryKey = (s) => normalizePlace(s || "").replace(/\./g, "").replace(/\s+/g, " ").trim();

// Pays et lieux, préparés une fois par import à partir de l'index de carnet-geo.js (construit d'un coup
// s'il ne l'est pas encore ; sans data/places.js chargé, aucune ville n'est reconnue).
function placeResolver() {
  if (!placesIndex && placesReady()) placesIndex = buildPlacesIndex();
  const exact = new Map(), main = new Map(), byCountry = new Map(), sorted = new Map(), cache = new Map();
  const add = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const e of placeEntries()) { // ordre de l'index : population décroissante, quartiers à la fin
    for (const n of new Set(e.names)) add(exact, n, e.place);
    add(main, e.names[0], e.place);
    add(byCountry, e.place.country, e);
  }
  const countries = new Map();
  for (const code of byCountry.keys()) {
    countries.set(code.toLowerCase(), code);
    for (const lang of ["fr", "en"]) {
      const n = countryName(code, lang);
      if (n && n !== code) countries.set(countryKey(n), code);
    }
  }
  for (const [code, names] of Object.entries(COUNTRY_ALIASES)) for (const n of names) countries.set(countryKey(n), code);
  // Premier lieu du pays (ordre de l'index) dont un nom commence par `key` : liste triée par nom, construite
  // une fois par pays, recherche dichotomique.
  function prefixIn(cc, key) {
    let s = sorted.get(cc);
    if (!s) {
      s = [];
      (byCountry.get(cc) || []).forEach((e, rank) => { for (const n of new Set(e.names)) s.push([n, rank, e.place]); });
      s.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
      sorted.set(cc, s);
    }
    let lo = 0, hi = s.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (s[m][0] < key) lo = m + 1; else hi = m; }
    let best = null;
    for (let k = lo, seen = 0; k < s.length && seen < 5000 && s[k][0].startsWith(key); k++, seen++) if (!best || s[k][1] < best[1]) best = s[k];
    return best ? best[2] : null;
  }
  return {
    country(text) { return countries.get(countryKey(text)) || ""; },
    // Pays connu : nom exact dans ce pays, sinon premier lieu du pays dont le nom commence ainsi.
    place(city, cc) {
      const key = normalizePlace(city), ck = key + "|" + cc;
      if (!cache.has(ck)) cache.set(ck, (exact.get(key) || []).find((p) => p.country === cc) || prefixIn(cc, key));
      return cache.get(ck);
    },
    // Sans pays : nom principal exact seulement (ni nom alternatif ni exonyme) ; entre plusieurs pays, celui
    // qui revient le plus dans les fiches de cet import dont le pays est connu, sinon le lieu le plus peuplé.
    placeNoCountry(city, counts) {
      const same = main.get(normalizePlace(city)) || [];
      let best = null, bestN = 0;
      for (const p of same) { const n = counts.get(p.country) || 0; if (n > bestN) { best = p; bestN = n; } }
      return best || same[0] || null;
    },
    // Ville citée dans un texte (notes, société, fonction), pour une fiche sans ville : prudemment. Un à trois mots
    // entiers qui se suivent, le premier et le dernier en majuscule (« Lyon », « Saint Étienne », « Rio de Janeiro »),
    // nom exact (principal d'abord, puis nom alternatif), ni mot courant (VCARD_CITY_STOP) ni nom de la fiche (`skip`).
    // Beaucoup de noms de famille sont aussi des villes (Martin, Jackson…) : il faut de plus un indice de lieu juste
    // avant (« à Lyon », « près de Lyon », « based in Lyon », « Studio Marseille ») ou un nom seul entre deux
    // ponctuations (« Photographe, Toulouse », une ligne « Lyon »). Entre homonymes : celui du pays `cc` s'il y en a
    // un, sinon le plus peuplé ; 5 000 habitants au moins. Le premier trouvé dans l'ordre du texte. null : rien de sûr.
    guess(text, cc, skip) {
      text = String(text || "");
      const words = [];
      for (const m of text.matchAll(/[\p{L}\p{M}][\p{L}\p{M}'’-]*/gu)) {
        const el = /^[dl]['’](?=\p{Lu})/iu.exec(m[0]); // « d'Annecy », « l'Isle » : l'élision à part
        if (el) words.push({ w: el[0], index: m.index, end: m.index + 2 }, { w: m[0].slice(2), index: m.index + 2, end: m.index + m[0].length });
        else words.push({ w: m[0], index: m.index, end: m.index + m[0].length });
      }
      const cap = (x) => /^\p{Lu}/u.test(x.w);
      const near = (x, y) => /^ *$/.test(text.slice(x.end, y.index)) && (x.end === y.index ? /['’]$/.test(x.w) : true);
      const low = (x) => normalizePlace(x.w.replace(/['’]$/, ""));
      const cue = (i) => {
        const prev = i > 0 && near(words[i - 1], words[i]) ? low(words[i - 1]) : null;
        if (!prev) return false;
        if (VCARD_CITY_CUE.has(prev) || VCARD_CITY_TRADE.has(prev)) return true;
        return (prev === "de" || prev === "d" || prev === "of") && i > 1 && near(words[i - 2], words[i - 1]) && VCARD_CITY_CUE_DE.has(low(words[i - 2]));
      };
      for (let i = 0; i < words.length; i++) {
        if (!cap(words[i])) continue;
        for (let n = Math.min(3, words.length - i); n >= 1; n--) {
          const span = words.slice(i, i + n), last = span[n - 1];
          if (!cap(last) || span.some((w, k) => k && !/^ +$/.test(text.slice(span[k - 1].end, w.index)))) continue;
          const key = normalizePlace(text.slice(span[0].index, last.end));
          if (key.replace(/ /g, "").length < 3 || VCARD_CITY_STOP.has(key) || skip.has(key)) continue;
          const list = main.get(key) || exact.get(key);
          if (!list) continue;
          const alone = /(^|[,;—–·|(/\n-]) *$/.test(text.slice(0, span[0].index)) && /^ *($|[,;.—–·|)/\n-])/.test(text.slice(last.end));
          if (!alone && !cue(i)) continue;
          const hit = (cc && list.find((p) => p.country === cc)) || list[0];
          if (hit.population >= 5000) return hit;
        }
      }
      return null;
    },
  };
}
// Mots courants qui sont aussi des noms de villes (Nice, Orange, Mobile, Reading, Bath…) ou des prénoms : jamais
// proposés comme lieu trouvé dans les notes (forme de normalizePlace : minuscules, sans accents).
const VCARD_CITY_STOP = new Set([
  "nice", "orange", "mobile", "reading", "bath", "mode", "photo", "photos", "studio", "agence", "agency", "press", "presse",
  "media", "news", "best", "hope", "march", "may", "mars", "avril", "juin", "juillet", "aout", "sport", "sports", "star",
  "eagle", "liberty", "independence", "union", "unity", "concord", "normal", "grand", "sale", "split", "bar", "commerce",
  "industry", "city", "ville", "centre", "center", "florence", "nancy", "victoria", "marie", "lorraine", "valence",
  "tours", "laval", "vienne", "angers", "cannes", "lens", "sens", "vence", "bonjour", "hello", "merci", "contact",
  "de", "la", "le", "les", "du", "des", "san", "santa", "saint", "sainte", "st", "nord", "sud", "est", "ouest",
  "north", "south", "east", "west", "new", "old", "port", "lake", "mount", "fort", "golden", "paradise", "reportage",
]);

// Indices de lieu juste avant le nom : préposition (« à Lyon », « in Lyon »), « près de », métier (« Studio Marseille »).
const VCARD_CITY_CUE = new Set(["a", "au", "aux", "en", "sur", "vers", "depuis", "dans", "in", "at", "near", "from", "around", "based", "base", "basee", "bases", "basees"]);
const VCARD_CITY_CUE_DE = new Set(["pres", "proche", "region", "originaire", "environs", "autour", "banlieue", "alentours", "outskirts", "north", "south", "east", "west", "nord", "sud", "est", "ouest"]);
const VCARD_CITY_TRADE = new Set(["studio", "photo", "photos", "agence", "agency", "atelier", "galerie", "gallery", "collectif", "collective", "press", "presse", "media", "medias", "images", "photographie", "photography"]);

// Lieux trouvés dans les notes (fiches sans ville) : [{ person, place }] pour les fiches de `list` (déjà normalisées,
// notes = « société — fonction » puis la note). Proposés dans l'aperçu, jamais ajoutés d'office.
function guessPlaces(list, resolver) {
  if (!resolver) return [];
  const out = [];
  for (const person of list) {
    const pls = placesOf(person);
    if (pls.some((pl) => pl.city)) continue; // une adresse avec une ville : rien à deviner
    const cc = (pls.find((pl) => pl.whole) || {}).country || "";
    const skip = new Set([person.firstName, person.lastName, fullName(person)].filter(Boolean).map(normalizePlace));
    const hit = resolver.guess(person.notes, cc, skip);
    if (hit) out.push({ person, place: { city: hit.name, country: hit.country, lat: hit.lat, lon: hit.lon } });
  }
  return out;
}
// Lieu trouvé et coché : il devient le lieu principal (à la place du pays entier du même pays).
function withGuessedPlace(person, place) {
  const places = [place, ...placesOf(person).filter((pl) => (pl.city || pl.country || hasCoords(pl)) && !(pl.whole && pl.country === place.country))].slice(0, VCARD_MAX_PLACES);
  return { ...person, places, city: place.city, country: place.country, lat: place.lat, lon: place.lon };
}

/* ---------- Carte → fiche ---------- */

// Champs d'une carte, sans les lieux. null : aucun nom.
function cardFields(props) {
  const ver = props.find((p) => p.name === "version");
  const v21 = Boolean(ver && /^\s*2/.test(ver.value));
  const all = (name) => props.filter((p) => p.name === name);
  const one = (name) => all(name)[0] || null;
  const text = (p) => (p ? unesc(valueText(p), v21).trim() : "");
  // Valeur structurée : composantes séparées par « ; ». Pour N seulement, les listes « , » (3.0 et 4.0) sont
  // jointes par une espace ; ailleurs (ADR, ORG), une virgule fait partie du texte.
  const comps = (p, lists) => splitEsc(valueText(p), ";").map((c) => (lists && !v21 ? splitEsc(c, ",") : [c]).map((x) => unesc(x, v21).trim()).filter(Boolean).join(" "));

  let lastName = "", firstName = "", given = "";
  const n = one("n");
  if (n) { const c = comps(n, true); lastName = c[0] || ""; given = firstName = c[1] || ""; }
  if (!lastName) {
    const words = text(one("fn")).split(/\s+/).filter(Boolean);
    if (words.length) { lastName = words.pop(); firstName = words.join(" "); } // FN entier : pas de prénom en double
  }
  if (!lastName && given) { lastName = given; firstName = ""; } // N avec un prénom seul, sans FN
  const orgP = one("org");
  const org = orgP ? comps(orgP).filter(Boolean).join(", ") : "";
  if (!lastName) lastName = org;
  if (!lastName) return null;

  const emailP = pick(all("email").filter((p) => text(p)), prefRank);
  const email = text(emailP).replace(/^mailto:/i, "");
  const mobile = (p) => p.params.type.some((x) => x === "cell" || x === "mobile" || x === "iphone");
  const telP = pick(all("tel").filter((p) => text(p)), (p) => (mobile(p) ? 0 : 1000) + prefRank(p));
  const phone = text(telP).replace(/^tel:/i, "");

  // Chaque ADR avec une ville devient un lieu (5 au plus) : préférée d'abord, puis l'ordre du fichier. Un pays
  // sans ville devient un pays entier (« tout le pays »), si ce pays est reconnu.
  const adrs = all("adr").map((p, i) => ({ p, i, c: comps(p) })).filter((x) => x.c[3] || x.c[6]).sort((a, b) => prefRank(a.p) - prefRank(b.p) || a.i - b.i)
    .map((x) => ({ city: clip(x.c[3]), countryText: x.c[6] || "" })); // 5 lieux au plus, après les filtres (contactsFromVcards)
  // Adresses web : la première URL en https devient le site, les autres et les profils des liens (5 au plus,
  // normalize s'en charge). Une adresse en http est écartée et comptée ; toute autre adresse refusée est écartée
  // sans bruit (IMPP skype:, X-SOCIALPROFILE x-apple:…).
  let urlsDropped = 0;
  const web = (p) => {
    const v = text(p);
    const r = cleanUrl(v);
    if (r.url) return r.url;
    if (/^http:/i.test(v.trim())) urlsDropped++;
    return "";
  };
  const sorted = (name) => all(name).map((p, i) => ({ p, i })).sort((a, b) => prefRank(a.p) - prefRank(b.p) || a.i - b.i).map((x) => x.p);
  const urls = sorted("url").map(web).filter(Boolean);
  const social = [...sorted("x-socialprofile"), ...sorted("socialprofile"), ...sorted("impp")].map(web).filter(Boolean);
  const geoP = one("geo");
  const head = [org, text(one("title"))].filter(Boolean).join(" — ");
  const note = all("note").map(text).filter(Boolean).join("\n");
  return {
    firstName: clip(firstName), lastName: clip(lastName), email: clip(email), phone: clip(phone),
    adrs, geo: geoP ? parseGeo(valueText(geoP)) : null,
    website: urls[0] || "", links: [...urls.slice(1), ...social], urlsDropped,
    notes: clip([head, note].filter(Boolean).join("\n"), VCARD_NOTES_MAX),
  };
}

// Contacts de tous les fichiers (tableaux d'octets) : { people, noName, cards, perFile } ; too-many au-delà
// de la limite. Chaque adresse avec une ville devient un lieu. Pays écrit mais inconnu : la ville est gardée,
// sans pays ni point (« ville introuvable »). GEO l'emporte sur le point du lieu principal (sans adresse,
// GEO seul fait un lieu sans ville).
function contactsFromVcards(bufs) {
  const { cards, perFile } = readCards(bufs);
  const people = [];
  let noName = 0, urlsDropped = 0, places = null;
  if (cards.length) {
    places = placeResolver();
    const found = [], counts = new Map();
    for (const c of cards) {
      const f = cardFields(c);
      if (!f) { noName++; continue; }
      for (const a of f.adrs) {
        a.country = a.countryText ? places.country(a.countryText) : "";
        if (a.country) counts.set(a.country, (counts.get(a.country) || 0) + 1);
      }
      found.push(f);
    }
    for (const f of found) {
      const { adrs, geo, urlsDropped: dropped, ...p } = f;
      urlsDropped += dropped;
      p.places = adrs.map((a) => {
        if (!a.city) { // pays seul : le pays entier, point de sa capitale ; pays inconnu : rien
          const pt = a.country && countryPoint(a.country);
          return pt ? { city: "", country: a.country, lat: pt.lat, lon: pt.lon, whole: true } : null;
        }
        const pl = { city: a.city, country: a.country, lat: null, lon: null };
        if (a.country || !a.countryText) {
          const hit = a.country ? places.place(a.city, a.country) : places.placeNoCountry(a.city, counts);
          if (hit) { pl.lat = hit.lat; pl.lon = hit.lon; if (!pl.country) pl.country = hit.country; }
        }
        return pl;
      }).filter(Boolean);
      // Un pays entier n'ajoute rien si une ville du même pays est déjà là (adresse sans ville en plus d'une adresse complète).
      p.places = p.places.filter((pl) => !pl.whole || !p.places.some((o) => !o.whole && o.country === pl.country)).slice(0, VCARD_MAX_PLACES);
      if (geo) {
        if (p.places.length) Object.assign(p.places[0], { lat: geo.lat, lon: geo.lon });
        else p.places.push({ city: "", country: "", lat: geo.lat, lon: geo.lon });
      }
      const main = p.places[0] || { city: "", country: "", lat: null, lon: null };
      p.phoneRegion = (p.places.find((pl) => pl.country) || {}).country || ""; // téléphone : premier pays trouvé
      Object.assign(p, { city: main.city, country: main.country, lat: main.lat, lon: main.lon });
      people.push(p);
    }
  }
  return { people, noName, urlsDropped, cards: cards.length, perFile, resolver: places };
}

/* ---------- Écriture (« Partager » : fiche contact) ---------- */

const vcEsc = (s) => s.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
// Lignes repliées à 75 octets (la suite commence par une espace).
function vcFold(line) {
  const enc = new TextEncoder();
  let out = "", size = 0;
  for (const c of line) {
    const n = enc.encode(c).length;
    if (size + n > 75) { out += "\r\n "; size = 1; }
    out += c; size += n;
  }
  return out;
}
// vCard 3.0, non chiffré : ce que « Importer un contact .vcf… » sait relire. Le site en URL, les autres liens en profils.
function vcardText(list) {
  const lines = [];
  for (const p of list) {
    const places = placesOf(p), main = places[0];
    lines.push("BEGIN:VCARD", "VERSION:3.0", `N:${vcEsc(p.lastName)};${vcEsc(p.firstName)};;;`, `FN:${vcEsc(fullName(p))}`);
    if (p.email) lines.push(`EMAIL;TYPE=INTERNET:${vcEsc(p.email)}`);
    if (p.phone) lines.push(`TEL;TYPE=CELL:${vcEsc(phoneInfo(p.phone, p.country).e164 || p.phone)}`);
    for (const pl of places) if (pl.city || pl.country) lines.push(`ADR;TYPE=WORK:;;;${vcEsc(pl.city)};;;${vcEsc(pl.country ? countryName(pl.country, LANG) : "")}`);
    // Point du lieu principal (déplacé à la main : il le reste).
    if (main && hasCoords(main) && (main.city || main.country || places.length === 1)) lines.push(`GEO:${main.lat};${main.lon}`);
    if (p.website) lines.push(`URL:${p.website}`);
    for (const url of p.links || []) lines.push(`X-SOCIALPROFILE:${url}`);
    if (p.notes) lines.push(`NOTE:${vcEsc(p.notes)}`);
    lines.push("END:VCARD");
  }
  return lines.map(vcFold).join("\r\n") + "\r\n";
}
function vcardFileName(list) {
  if (list.length > 1) return `photographes-${new Date().toISOString().slice(0, 10)}.vcf`;
  const slug = list[0].lastName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `photographe-${slug || "contact"}.vcf`;
}

/* ---------- Interface ---------- */

function renderVcardPreview() {
  const { pv, noName, skipped, urlsDropped } = vcard, ul = $("vcSummary");
  ul.textContent = "";
  const line = (text, cls) => {
    const li = document.createElement("li");
    if (cls) li.className = cls;
    li.textContent = text;
    ul.append(li);
  };
  const withNames = (key, n, names, extra) => {
    const inner = [names && names.length ? namesText(names) : "", extra || ""].filter(Boolean).join(LANG === "fr" ? " ; " : "; ");
    return t(key, { n }) + (inner ? ` (${inner})` : "");
  };
  const noCity = pv.added.filter((p) => placesOf(p).some((pl) => pl.city && pl.lat === null));
  line(withNames("carnet.share.sumAdd", pv.added.length, pv.added));
  // « à ajouter » toujours (à 0, il dit pourquoi « Ajouter » est grisé) ; les autres lignes seulement si elles comptent quelque chose.
  if (pv.duplicates.length) line(withNames("carnet.share.sumSame", pv.duplicates.length, pv.duplicates, pv.inFile ? t("carnet.vcard.dupInFile", { n: pv.inFile }) : ""));
  if (noCity.length) line(withNames("carnet.vcard.sumNoCity", noCity.length, noCity));
  if (noName) line(t("carnet.vcard.sumNoName", { n: noName }));
  if (urlsDropped) line(t("carnet.vcard.sumUrls", { n: urlsDropped }));
  if (skipped.length) line(t("carnet.vcard.skipped", { files: skipped.join(", ") }));
  if (noCity.length) line(t("carnet.vcard.noCityHelp"), "note");
  renderGuesses();
}
// Lieux trouvés dans les notes ou la société : une ligne par fiche, cochée ; seuls les lieux cochés sont ajoutés.
function renderGuesses() {
  const list = vcard.guesses, box = $("vcGuess"), ul = $("vcGuessList");
  ul.textContent = "";
  box.hidden = !list.length;
  if (!list.length) return;
  $("vcGuessT").textContent = t("carnet.vcard.guessT", { n: list.length });
  list.forEach((g) => {
    const li = document.createElement("li"), label = document.createElement("label"), cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = g.on;
    cb.addEventListener("change", () => { g.on = cb.checked; guessAllLabel(); });
    const where = g.place.country ? `${g.place.city} (${countryName(g.place.country, LANG)})` : g.place.city;
    label.append(cb, document.createTextNode(`${fullName(g.person)} — ${where}`));
    li.append(label);
    ul.append(li);
  });
  guessAllLabel();
}
const guessAllLabel = () => { $("vcGuessAll").textContent = t(vcard.guesses.some((g) => g.on) ? "carnet.vcard.guessNone" : "carnet.vcard.guessAll"); };

async function onVcardFiles(list) {
  if (!list.length) return;
  const big = list.find((f) => f.size > VCARD_MAX_BYTES);
  if (big) { say(t("carnet.vcard.err.tooBig", { file: big.name }), "err"); return; }
  if (list.reduce((n, f) => n + f.size, 0) > VCARD_MAX_TOTAL) { say(t("carnet.vcard.err.tooBigTotal"), "err"); return; }
  if (!Carnet.isUnlocked()) return onLocked(t("carnet.err.locked"));
  const working = t("carnet.share.imWorking");
  const locked = (note) => { if ($("bookMsg").textContent === working) say(""); return onLocked(note); }; // « Lecture… » ne reste pas
  say(working);
  let res;
  try {
    const bufs = await Promise.all(list.map((f) => f.arrayBuffer()));
    await ensurePlaces(); // déjà là, carnet ouvert ; par sûreté avant de reconnaître les villes
    // « Lecture… » est peint avant le travail (image suivante, puis une tâche ; délai de secours sans image)
    await new Promise((r) => { const to = setTimeout(r, 100); requestAnimationFrame(() => setTimeout(() => { clearTimeout(to); r(); }, 0)); });
    res = contactsFromVcards(bufs);
  } catch (err) {
    say(t(err && err.message === "too-many" ? "carnet.vcard.err.tooMany" : "carnet.vcard.err.read"), "err");
    return;
  }
  if (!res.cards) { say(t(list.length > 1 ? "carnet.vcard.err.noneMany" : "carnet.vcard.err.none"), "err"); return; }
  if (!Carnet.isUnlocked()) return locked();
  let pv;
  try { pv = await Carnet.previewContacts(res.people); } catch (err) {
    if (err && err.message === "locked") return locked(t("carnet.err.locked"));
    say(errText(err, "import"), "err");
    return;
  }
  if (!Carnet.isUnlocked()) return locked();
  if ($("bookMsg").textContent === working) say("");
  // Lieux devinés sur les fiches qui seront ajoutées (les doublons ne le sont pas), cochés d'office.
  const guesses = guessPlaces(pv.added, res.resolver).map((g) => ({ ...g, on: true }));
  vcard = { people: res.people, pv, guesses, noName: res.noName, urlsDropped: res.urlsDropped, skipped: list.filter((f, k) => !res.perFile[k]).map((f) => f.name) };
  $("vcFiles").textContent = t("carnet.vcard.files", { files: list.map((f) => f.name).join(", ") });
  $("vcMsg").textContent = "";
  renderVcardPreview();
  $("vcAdd").disabled = !pv.added.length;
  $("vcardDialog").showModal();
  (pv.added.length ? $("vcAdd") : $("vcCancel")).focus();
}

async function applyVcard() {
  if (!vcard || vcBusy) return;
  const btns = ["vcAdd", "vcCancel"].map($), msg = $("vcMsg");
  vcBusy = true; busyDialog($("vcardDialog"), true);
  btns.forEach((b) => { b.disabled = true; });
  msg.textContent = "";
  let res;
  // Avec des lieux cochés : les fiches de l'aperçu, ces lieux posés (addMany refait le tri des doublons).
  const chosen = new Map(vcard.guesses.filter((g) => g.on).map((g) => [g.person, g.place]));
  const list = chosen.size ? vcard.pv.added.map((p) => (chosen.has(p) ? withGuessedPlace(p, chosen.get(p)) : p)) : vcard.people;
  try { res = await writeOp(Carnet.addMany(list)); } catch (err) {
    if (isLockedErr(err)) { vcBusy = false; busyDialog($("vcardDialog"), false); return lockedOut(); }
    if (lockedByOther(err)) return;
    msg.textContent = errText(err, "import"); // la fenêtre reste ouverte : rien n'a été modifié
    return;
  } finally { vcBusy = false; busyDialog($("vcardDialog"), false); btns.forEach((b) => { b.disabled = false; }); }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.importedLocked")); // onLocked ferme la fenêtre
  people = Carnet.list();
  $("vcardDialog").close();
  render();
  refocusImport();
  say(tnFr0("carnet.vcard.done", res.added.length, { n: res.added.length }), "ok");
}

function wireVcard() {
  $("vcAdd").addEventListener("click", applyVcard);
  $("vcGuessAll").addEventListener("click", () => { // « Tout décocher », puis « Tout cocher »
    if (!vcard) return;
    const on = !vcard.guesses.some((g) => g.on);
    vcard.guesses.forEach((g) => { g.on = on; });
    $("vcGuessList").querySelectorAll("input").forEach((b) => { b.checked = on; });
    guessAllLabel();
  });
  $("vcCancel").addEventListener("click", () => { if (!vcBusy) $("vcardDialog").close(); });
  // Échap pendant l'écriture : sans effet (busyDialog, carnet.js).
  $("vcardDialog").addEventListener("close", () => { // les contacts lus ne restent pas
    vcard = null;
    $("vcSummary").textContent = "";
    $("vcGuessList").textContent = ""; $("vcGuess").hidden = true;
    $("vcFiles").textContent = "";
    $("vcMsg").textContent = "";
  });
}
wireVcard();

/* ---------- « Importer… » : un seul sélecteur, et le dépôt de fichiers sur la page ----------
   Le contenu dit ce qu'est un fichier (l'extension ne fait que départager) : « BEGIN:VCARD » → contacts, aperçu des
   vCards (tous les fichiers .vcf ensemble) ; un objet JSON → export du carnet ou fichier de configuration, l'aperçu
   chiffré habituel. Un export mêlé à des vCards n'est pas deviné : on demande de les importer séparément (rien n'est
   lu à moitié). Un fichier ni l'un ni l'autre est nommé, rien n'est importé. */
let importOpener = null; // le bouton qui a lancé l'import : le focus y revient après « Ajouter »
function pickImport(opener) {
  if (!isOpen || !Carnet.isUnlocked()) return;
  importOpener = opener || null;
  $("importFile").click();
}
function refocusImport() {
  const el = importOpener;
  importOpener = null;
  const usable = el && el.isConnected && !el.disabled && el.getClientRects().length && !el.closest("dialog:not([open]), [hidden]");
  (usable ? el : $("where")).focus();
}
const SNIFF_BYTES = 4096;
async function importKind(f) {
  let head = "";
  try { head = fileBinary(await f.slice(0, SNIFF_BYTES).arrayBuffer()).replace(/^[\s\0]+/, ""); } catch { head = ""; }
  const ext = (re) => re.test(f.name || "");
  if (head.startsWith("{")) return "json";
  if (/^BEGIN:VCARD/im.test(head)) return "vcard";
  if (ext(/\.(vcf|vcard)$/i) || /vcard/i.test(f.type || "")) return "vcard"; // .vcf sans vCard : « Aucune vCard trouvée »
  if (ext(/\.json$/i) || /json/i.test(f.type || "")) return "json";        // .json illisible : « pas un carnet »
  return "unknown";
}
async function importFiles(files, opener = importOpener) {
  const list = [...files];
  if (!list.length || !isOpen) return;
  const kinds = await Promise.all(list.map(importKind));
  const of = (k) => list.filter((f, i) => kinds[i] === k);
  const unknown = of("unknown"), json = of("json"), vcf = of("vcard");
  if (unknown.length) {
    const files = unknown.map((f) => f.name).join(", ");
    say(t(unknown.length > 1 ? "carnet.import.err.unknownMany" : "carnet.import.err.unknown", { file: files, files }), "err");
    return;
  }
  if (json.length && vcf.length) { say(t("carnet.import.err.mixed"), "err"); return; }
  if (json.length > 1) { say(t("carnet.import.err.severalExports"), "err"); return; }
  importOpener = opener || null;
  return json.length ? onImportFile(json[0]) : onVcardFiles(vcf);
}

// Dépôt : partout sur la page ouverte, sauf pendant une fenêtre ou la modification d'une fiche. Un glisser sans
// fichier (texte, lien) est laissé au navigateur. Le compteur suit les entrées et sorties des éléments enfants :
// le voile ne clignote pas. Tout glisser de fichiers est retenu (dragover) : un dépôt à côté n'ouvre jamais le
// fichier à la place du carnet.
let dragDepth = 0;
const dragHasFiles = (e) => Boolean(e.dataTransfer && [...e.dataTransfer.types].includes("Files"));
const dropAllowed = () => isOpen && Carnet.isUnlocked() && $("personForm").hidden && !document.querySelector("dialog[open]");
function dropVeil(on) {
  if (!on) dragDepth = 0;
  $("dropVeil").hidden = !on;
}
function wireDrop() {
  document.addEventListener("dragenter", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    if (!dropAllowed()) return;
    dragDepth++;
    dropVeil(true);
  });
  document.addEventListener("dragover", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = dropAllowed() ? "copy" : "none";
  });
  document.addEventListener("dragleave", (e) => {
    if (!dragHasFiles(e) || !dragDepth) return;
    if (--dragDepth <= 0) dropVeil(false);
  });
  document.addEventListener("drop", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dropVeil(false);
    if (!dropAllowed()) return;
    const el = document.activeElement;
    importFiles(e.dataTransfer.files, el && el !== document.body ? el : null);
  });
  addEventListener("blur", () => dropVeil(false));
}
wireDrop();
