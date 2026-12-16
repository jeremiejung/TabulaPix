"use strict";
/*
 * Import de contacts vCard (.vcf) dans le carnet (page carnet.html, chargé après carnet-share.js).
 * Les fichiers sont lus sur cet ordinateur (File.arrayBuffer), jamais envoyés. vCard 2.1, 3.0 et 4.0 :
 * lignes repliées, quoted-printable (coupures douces comprises), base64, CHARSET, BOM, CRLF ou LF.
 * Seuls nom, prénom, email, téléphone, adresse (ville, pays), GEO, ORG, TITLE et NOTE sont lus ;
 * PHOTO, LOGO, SOUND, KEY et le reste sont ignorés. Aperçu, puis « Ajouter » ou « Annuler » ;
 * les contacts lus ne vivent que dans `vcard`, effacé à la fermeture de la fenêtre (et donc au verrou).
 */

const VCARD_MAX_BYTES = 5 * 1024 * 1024; // par fichier
const VCARD_MAX_CARDS = 5000;            // par import
const VCARD_NOTES_MAX = 2000;
const VCARD_FIELD_MAX = 200;
const VCARD_WANTED = new Set(["version", "n", "fn", "org", "title", "email", "tel", "adr", "geo", "note"]);
let vcard = null; // { people, pv, noName } pendant un import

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
    else out[n++] = s.charCodeAt(i) & 255;
  }
  return out.subarray(0, n);
}

const headOf = (line) => { const i = line.indexOf(":"); return i < 0 ? line : line.slice(0, i); };
// Lignes logiques : une ligne qui commence par une espace ou une tabulation prolonge la précédente ;
// en quoted-printable, un « = » en fin de ligne (coupure douce) la prolonge aussi.
function logicalLines(bin) {
  const raw = bin.split(/\r\n|\r|\n/);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (out.length && (line[0] === " " || line[0] === "\t")) out[out.length - 1] += line.slice(1);
    else out.push(line);
    let cur = out[out.length - 1];
    if (cur.endsWith("=") && /quoted-printable/i.test(headOf(cur))) {
      while (cur.endsWith("=") && i + 1 < raw.length) cur = cur.slice(0, -1) + raw[++i];
      out[out.length - 1] = cur;
    }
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

// Fiches brutes (listes de propriétés utiles) de tous les fichiers ; plus de VCARD_MAX_CARDS : too-many.
// BEGIN/END imbriqués (AGENT en 2.1) : seules les propriétés de la carte extérieure comptent.
function readCards(bufs) {
  const cards = [];
  const push = (c) => { cards.push(c); if (cards.length > VCARD_MAX_CARDS) throw new Error("too-many"); };
  for (const buf of bufs) {
    let depth = 0, cur = null;
    for (const line of logicalLines(fileBinary(buf))) {
      if (!line.trim()) continue;
      const pr = parseLine(line);
      if (!pr) continue;
      const isCard = pr.value.trim().toLowerCase() === "vcard";
      if (pr.name === "begin" && isCard) { if (depth++ === 0) cur = []; continue; }
      if (pr.name === "end" && isCard) {
        if (depth > 0 && --depth === 0) { push(cur); cur = null; }
        continue;
      }
      if (depth === 1 && VCARD_WANTED.has(pr.name)) cur.push(pr);
    }
    if (cur && cur.length) push(cur); // carte non terminée en fin de fichier : gardée
  }
  return cards;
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

// Pays (nom français ou anglais, ou code ISO) et noms exacts des lieux, préparés une fois par import
// à partir de l'index de carnet-geo.js (construit d'un coup s'il ne l'est pas encore).
function placeResolver() {
  searchPlaces("a", 1);
  const exact = new Map(), countries = new Map(), codes = new Set(), cache = new Map();
  for (const e of placesIndex) {
    codes.add(e.place.country);
    for (const n of new Set(e.names)) {
      let l = exact.get(n);
      if (!l) exact.set(n, (l = []));
      l.push(e.place); // ordre de l'index : population décroissante, quartiers à la fin
    }
  }
  for (const code of codes) {
    countries.set(code.toLowerCase(), code);
    for (const lang of ["fr", "en"]) {
      const n = countryName(code, lang);
      if (n && n !== code) countries.set(normalizePlace(n), code);
    }
  }
  for (const [k, c] of [["usa", "US"], ["uk", "GB"]]) if (codes.has(c)) countries.set(k, c);
  return {
    country(text) { return countries.get(normalizePlace(text || "")) || ""; },
    // Avec un pays : nom exact dans ce pays, sinon premier résultat de la recherche dans ce pays.
    // Sans pays : nom exact seulement, le lieu le plus peuplé.
    place(city, cc) {
      const key = normalizePlace(city) + "|" + cc;
      if (cache.has(key)) return cache.get(key);
      const same = exact.get(normalizePlace(city)) || [];
      const found = cc ? (same.find((p) => p.country === cc) || searchPlaces(city, 500).find((p) => p.country === cc) || null) : (same[0] || null);
      cache.set(key, found);
      return found;
    },
  };
}

/* ---------- Carte → fiche ---------- */

function cardToPerson(props, places) {
  const ver = props.find((p) => p.name === "version");
  const v21 = Boolean(ver && /^\s*2/.test(ver.value));
  const all = (name) => props.filter((p) => p.name === name);
  const one = (name) => all(name)[0] || null;
  const text = (p) => (p ? unesc(valueText(p), v21).trim() : "");
  // Valeur structurée : composantes séparées par « ; », listes par « , » (3.0 et 4.0) jointes par une espace.
  const parts = (p) => splitEsc(valueText(p), ";").map((c) => (v21 ? [c] : splitEsc(c, ",")).map((x) => unesc(x, v21).trim()).filter(Boolean).join(" "));

  let lastName = "", firstName = "";
  const n = one("n");
  if (n) { const c = parts(n); lastName = c[0] || ""; firstName = c[1] || ""; }
  if (!lastName) {
    const words = text(one("fn")).split(/\s+/).filter(Boolean);
    if (words.length) { lastName = words.pop(); firstName = words.join(" "); } // FN entier : pas de prénom en double
  }
  const orgP = one("org");
  const org = orgP ? parts(orgP).filter(Boolean).join(", ") : "";
  if (!lastName) lastName = org;
  if (!lastName) return null;

  const emailP = pick(all("email").filter((p) => text(p)), prefRank);
  const email = text(emailP).replace(/^mailto:/i, "");
  const mobile = (p) => p.params.type.some((x) => x === "cell" || x === "mobile" || x === "iphone");
  const telP = pick(all("tel").filter((p) => text(p)), (p) => (mobile(p) ? 0 : 1000) + prefRank(p));
  const phone = text(telP).replace(/^tel:/i, "");

  const adrP = pick(all("adr"), (p) => ((parts(p)[3] || "") ? 0 : 1000) + prefRank(p));
  const adr = adrP ? parts(adrP) : [];
  const city = clip(adr[3] || "");
  let country = places.country(adr[6] || "");
  let lat = null, lon = null;
  if (city) {
    const pl = places.place(city, country);
    if (pl) { lat = pl.lat; lon = pl.lon; if (!country) country = pl.country; }
  }
  const geoP = one("geo");
  const geo = geoP ? parseGeo(valueText(geoP)) : null;
  if (geo) { lat = geo.lat; lon = geo.lon; } // GEO l'emporte sur le point de la ville

  const head = [org, text(one("title"))].filter(Boolean).join(" — ");
  const note = all("note").map(text).filter(Boolean).join("\n");
  const notes = clip([head, note].filter(Boolean).join("\n"), VCARD_NOTES_MAX);
  return { firstName: clip(firstName), lastName: clip(lastName), email: clip(email), phone: clip(phone), city, country, lat, lon, notes };
}

// Contacts de tous les fichiers (tableaux d'octets). { people, noName, cards } ; too-many au-delà de la limite.
function contactsFromVcards(bufs) {
  const cards = readCards(bufs);
  const people = [];
  let noName = 0;
  if (cards.length) {
    const places = placeResolver();
    for (const c of cards) {
      const p = cardToPerson(c, places);
      if (p) people.push(p); else noName++;
    }
  }
  return { people, noName, cards: cards.length };
}

/* ---------- Interface ---------- */

function renderVcardPreview() {
  const { pv, noName } = vcard, ul = $("vcSummary");
  ul.textContent = "";
  const line = (key, n, names, cls) => {
    const li = document.createElement("li");
    if (cls) li.className = cls;
    li.textContent = n === null ? t(key) : t(key, { n }) + (names && names.length ? ` (${namesText(names)})` : "");
    ul.append(li);
  };
  const noCity = pv.added.filter((p) => p.city && p.lat === null);
  line("carnet.share.sumAdd", pv.added.length, pv.added);
  line("carnet.share.sumSame", pv.duplicates.length);
  line("carnet.vcard.sumNoCity", noCity.length, noCity);
  line("carnet.vcard.sumNoName", noName);
  if (noCity.length) line("carnet.vcard.noCityHelp", null, null, "note");
}

async function onVcardFiles() {
  const input = $("vcardFile"), list = [...(input.files || [])];
  input.value = "";
  if (!list.length) return;
  const big = list.find((f) => f.size > VCARD_MAX_BYTES);
  if (big) { say(t("carnet.vcard.err.tooBig", { file: big.name }), "err"); return; }
  if (!Carnet.isUnlocked()) return onLocked();
  let res;
  try { res = contactsFromVcards(await Promise.all(list.map((f) => f.arrayBuffer()))); } catch (err) {
    say(t(err && err.message === "too-many" ? "carnet.vcard.err.tooMany" : "carnet.vcard.err.read"), "err");
    return;
  }
  if (!res.cards) { say(t("carnet.vcard.err.none"), "err"); return; }
  if (!Carnet.isUnlocked()) return onLocked();
  let pv;
  try { pv = await Carnet.previewContacts(res.people); } catch (err) {
    if (err && err.message === "locked") return onLocked();
    say(errText(err, "import"), "err");
    return;
  }
  if (!Carnet.isUnlocked()) return onLocked();
  vcard = { people: res.people, pv, noName: res.noName };
  $("vcFiles").textContent = t("carnet.vcard.files", { files: list.map((f) => f.name).join(", ") });
  $("vcMsg").textContent = "";
  renderVcardPreview();
  $("vcAdd").disabled = !pv.added.length;
  $("vcardDialog").showModal();
  (pv.added.length ? $("vcAdd") : $("vcCancel")).focus();
}

async function applyVcard() {
  if (!vcard) return;
  const btn = $("vcAdd"), msg = $("vcMsg");
  btn.disabled = true; msg.textContent = "";
  let res;
  try { res = await writeOp(Carnet.addMany(vcard.people)); } catch (err) {
    if (err && err.message === "locked") { closeShare(); return onLocked(); }
    if (lockedByOther(err)) return;
    msg.textContent = errText(err, "import"); // la fenêtre reste ouverte : rien n'a été modifié
    return;
  } finally { btn.disabled = false; }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.importedLocked")); // onLocked ferme la fenêtre
  people = Carnet.list();
  $("vcardDialog").close();
  render();
  $("vcardBtn").focus();
  say(t(plural("carnet.vcard.done", res.added.length), { n: res.added.length }), "ok");
}

function wireVcard() {
  $("vcardBtn").addEventListener("click", () => $("vcardFile").click());
  $("vcardFile").addEventListener("change", onVcardFiles);
  $("vcAdd").addEventListener("click", applyVcard);
  $("vcCancel").addEventListener("click", () => $("vcardDialog").close());
  $("vcardDialog").addEventListener("close", () => { // les contacts lus ne restent pas
    vcard = null;
    $("vcSummary").textContent = "";
    $("vcFiles").textContent = "";
    $("vcMsg").textContent = "";
  });
}
wireVcard();
