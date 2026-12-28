"use strict";
/*
 * Carnet de photographes : adresses web d'une fiche (site et liens) et téléphone. Chargé avant
 * carnet-store.js, après vendor/libphonenumber/libphonenumber-min.js (global `libphonenumber`).
 * Rien n'est demandé au réseau : les adresses sont seulement vérifiées et affichées ; un lien ne s'ouvre
 * qu'au clic de la personne.
 */

const LINK_MAX = 300;   // longueur d'une adresse
const LINKS_MAX = 5;    // liens en plus du site

// Adresse saisie → { url } (https seulement), { url: "" } si vide, ou { error } :
//  "https" : une adresse en http ; "long" : plus de LINK_MAX caractères ; "invalid" : tout le reste
//  (javascript:, data:, autre schéma, espaces, nom d'hôte sans point, identifiants dans l'adresse…).
// « instagram.com/xyz » ou « www.site.fr », sans schéma, reçoivent https://.
function cleanUrl(input) {
  const s = typeof input === "string" ? input.trim() : "";
  if (!s) return { url: "" };
  if (s.length > LINK_MAX) return { error: "long" };
  if (/\s/.test(s)) return { error: "invalid" };
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  let text = s;
  if (scheme && !scheme[1].includes(".")) { // un vrai schéma (« site.fr:8080 » n'en est pas un)
    const sc = scheme[1].toLowerCase();
    if (sc === "http") return { error: "https" };
    if (sc !== "https") return { error: "invalid" };
  } else text = "https://" + s.replace(/^\/\//, "");
  let u;
  try { u = new URL(text); } catch { return { error: "invalid" }; }
  if (u.protocol !== "https:" || u.username || u.password || !u.hostname.includes(".") || u.hostname.endsWith(".")) return { error: "invalid" };
  if (u.href.length > LINK_MAX) return { error: "long" };
  return { url: u.href };
}

// Sites connus : nom affiché et lecture du profil dans le chemin (null : pas de profil reconnu).
const seg = (path) => path.split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
const handleOk = (h) => /^[\p{L}\p{N}._-]{1,60}$/u.test(h);
const at = (h) => (h && handleOk(h) ? "@" + h : null);
const atPath = (s) => (s.length === 1 && s[0].startsWith("@") ? at(s[0].slice(1)) : null); // « /@nom »
// icon : son pictogramme (carnet-icons.js) ; les mêmes hôtes servent au nom et à l'icône.
const LINK_SITES = [
  { hosts: ["instagram.com"], icon: "instagram", name: "Instagram", handle: (s) => (s.length === 1 && !["p", "reel", "reels", "explore", "stories", "tv", "accounts"].includes(s[0]) ? at(s[0].replace(/^@/, "")) : null) },
  { hosts: ["linkedin.com"], icon: "linkedin", name: "LinkedIn", handle: (s) => ((s[0] === "in" || s[0] === "company") && s.length === 2 && handleOk(s[1]) ? s[1] : null) },
  { hosts: ["bsky.app"], icon: "bluesky", name: "Bluesky", handle: (s) => (s[0] === "profile" && s.length === 2 ? at(s[1]) : null) },
  { hosts: ["x.com", "twitter.com"], icon: "x", name: "X", handle: (s) => (s.length === 1 && !["home", "i", "intent", "share", "search", "explore", "hashtag", "settings"].includes(s[0]) ? at(s[0]) : null) },
  { hosts: ["facebook.com", "fb.com"], icon: "facebook", name: "Facebook", handle: (s) => (s.length === 1 && !["profile.php", "groups", "pages", "share", "watch", "events"].includes(s[0]) && handleOk(s[0]) ? s[0] : null) },
  { hosts: ["threads.net", "threads.com"], icon: "threads", name: "Threads", handle: (s) => (s.length === 1 && s[0].startsWith("@") ? at(s[0].slice(1)) : null) },
  { hosts: ["youtube.com", "youtu.be"], icon: "youtube", name: "YouTube", handle: (s) => (s.length === 1 && s[0].startsWith("@") ? at(s[0].slice(1)) : null) },
  { hosts: ["vimeo.com"], icon: "vimeo", name: "Vimeo", handle: (s) => (s.length === 1 && !/^\d+$/.test(s[0]) && handleOk(s[0]) ? s[0] : null) },
  { hosts: ["behance.net"], icon: "behance", name: "Behance", handle: (s) => (s.length === 1 && handleOk(s[0]) ? s[0] : null) },
  { hosts: ["flickr.com"], icon: "flickr", name: "Flickr", handle: (s) => ((s[0] === "photos" || s[0] === "people") && s.length === 2 && handleOk(s[1]) ? s[1] : null) },
  { hosts: ["tiktok.com"], icon: "tiktok", name: "TikTok", handle: atPath },
  { hosts: ["medium.com"], icon: "medium", name: "Medium", handle: atPath },
];
// Quelques serveurs Mastodon connus (liste courte, volontairement) : leur nom est remplacé par « Mastodon » (et leurs
// liens prennent l'icône de Mastodon, comme tout serveur dont le nom dit mastodon ou mstdn : carnet-icons.js).
const MASTODON_HOSTS = ["mastodon.social", "mastodon.online", "mastodon.world", "mstdn.social", "piaille.fr", "mamot.fr", "framapiaf.org"];

// Nom d'un lien : { site, handle } (handle null sans profil reconnu), text = « Instagram · @xyz » (filtre) et short,
// le texte montré à côté du pictogramme ; site : le nom du réseau (null pour un autre site).
// Ailleurs, un chemin « /@nom » donne « hôte · @nom » (« Mastodon · @nom@hôte » pour un serveur Mastodon connu) ;
// un autre site garde son nom d'hôte sans « www. ».
function linkLabel(url) {
  let u;
  try { u = new URL(url); } catch { return { site: null, handle: null, text: String(url), short: String(url) }; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
  const parts = seg(u.pathname);
  const known = LINK_SITES.find((x) => x.hosts.some((h) => host === h || host.endsWith("." + h)));
  let site, handle = null, net = false;
  if (known) { site = known.name; handle = known.handle(parts); net = true; }
  else if (parts.length === 1 && /^@[^@]+$/.test(parts[0]) && handleOk(parts[0].slice(1))) {
    if (MASTODON_HOSTS.includes(host)) { site = "Mastodon"; handle = `${parts[0]}@${host}`; net = true; } else { site = host; handle = parts[0]; }
  }
  else site = host;
  const text = handle ? `${site} · ${handle}` : site;
  // short : ce qui suit le pictogramme du réseau, sans son nom — le profil (« @xyz », « in/nom » pour LinkedIn),
  // sinon le nom d'hôte ; un autre site garde « hôte · @nom ».
  const short = !net ? text : handle ? (known && known.icon === "linkedin" ? `${parts[0]}/${handle}` : handle) : host;
  return { site: net ? site : null, handle, text, short };
}

// Site et liens d'une fiche pour l'enregistrement : adresses valables seulement (les autres sont écartées),
// sans doublon, au plus LINKS_MAX liens, et aucun lien identique au site.
function cleanLinks(website, links) {
  const w = cleanUrl(website).url || "";
  const seen = new Set(w ? [w] : []), out = [];
  for (const l of Array.isArray(links) ? links : []) {
    const u = cleanUrl(l).url;
    if (!u || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
    if (out.length === LINKS_MAX) break;
  }
  return { website: w, links: out };
}

/* ---------- Téléphone ---------- */

const PHONE_LIB = globalThis.libphonenumber || null; // vendor/libphonenumber, chargé juste avant

// Pays par défaut d'un numéro national : celui donné (lieu principal de la fiche) s'il est connu de la
// bibliothèque, sinon la langue de l'interface (fr → FR ; en : aucun, le numéro doit être international).
function phoneRegion(country) {
  const c = String(country || "").toUpperCase();
  if (PHONE_LIB && /^[A-Z]{2}$/.test(c) && PHONE_LIB.isSupportedCountry(c)) return c;
  return typeof LANG !== "undefined" && LANG === "fr" ? "FR" : "";
}

// Numéro saisi → { text, valid, e164 }. Valable : text au format international (« +33 6 12 34 56 78 »),
// e164 pour tel: (« +33612345678 »). Sinon : text tel que tapé (sans les espaces autour), valid false,
// e164 vide ; le numéro n'est jamais refusé. Vide : valid true. Sans la bibliothèque : tel quel, valid null.
function phoneInfo(raw, country) {
  const text = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
  if (!text) return { text: "", valid: true, e164: "" };
  if (!PHONE_LIB) return { text, valid: null, e164: "" };
  const region = phoneRegion(country);
  let n = null;
  try { n = PHONE_LIB.parsePhoneNumberFromString(text, region ? { defaultCountry: region } : {}); } catch { n = null; }
  if (n && n.isValid()) return { text: n.formatInternational(), valid: true, e164: n.number };
  return { text, valid: false, e164: "" };
}

// Numéro déjà enregistré : mis au format international seulement s'il l'est déjà (« + » ou « 00 » en tête),
// sans pays par défaut, donc sans dépendre de la langue ni du lieu. Tout autre numéro reste tel quel.
function phoneIntl(raw) {
  const text = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
  if (!PHONE_LIB || !/^(\+|00)/.test(text)) return text;
  let n = null;
  try { n = PHONE_LIB.parsePhoneNumberFromString(text.replace(/^00/, "+")); } catch { n = null; }
  return n && n.isValid() ? n.formatInternational() : text;
}

/* ---------- Même photographe ? ---------- */

// Deux fiches décrivent-elles la même personne ? null si non ; sinon la liste des champs qui diffèrent (vide : identiques).
// Même personne : même e-mail (sans casse ni espaces autour), ou même téléphone au format E.164 (pays par défaut : le
// lieu principal de la fiche, sinon la langue de l'interface), ou mêmes prénom et nom sans casse ni accents.
// Fonction pure, commune au carnet de l'iconographe (liens proposés) et à la fusion côté admin.
const SAME_PERSON_FIELDS = ["firstName", "lastName", "email", "phone", "places", "website", "links", "notes"];
function carnetSamePerson(a, b) {
  if (!a || !b) return null;
  const txt = (v) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
  const mail = (p) => txt(p.email).toLowerCase();
  const tel = (p) => { const t = txt(p.phone); if (!t) return ""; const i = phoneInfo(t, p.country || (Array.isArray(p.places) && p.places[0] ? p.places[0].country : "")); return i.e164 || t.replace(/[^0-9+]/g, ""); };
  const bare = (v) => txt(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const sameMail = mail(a) !== "" && mail(a) === mail(b);
  const samePhone = tel(a) !== "" && tel(a) === tel(b);
  const sameName = bare(a.lastName) !== "" && bare(a.lastName) === bare(b.lastName) && bare(a.firstName) === bare(b.firstName);
  if (!sameMail && !samePhone && !sameName) return null;
  const val = (p, k) => (k === "email" ? mail(p) : k === "phone" ? tel(p) : k === "places" || k === "links" ? JSON.stringify(Array.isArray(p[k]) ? p[k] : []) : txt(p[k]));
  return SAME_PERSON_FIELDS.filter((k) => val(a, k) !== val(b, k));
}
