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
const LINK_SITES = [
  { hosts: ["instagram.com"], name: "Instagram", handle: (s) => (s.length === 1 && !["p", "reel", "reels", "explore", "stories", "tv", "accounts"].includes(s[0]) ? at(s[0]) : null) },
  { hosts: ["linkedin.com"], name: "LinkedIn", handle: (s) => ((s[0] === "in" || s[0] === "company") && s.length === 2 && handleOk(s[1]) ? s[1] : null) },
  { hosts: ["bsky.app"], name: "Bluesky", handle: (s) => (s[0] === "profile" && s.length === 2 ? at(s[1]) : null) },
  { hosts: ["x.com", "twitter.com"], name: "X", handle: (s) => (s.length === 1 && !["home", "i", "intent", "share", "search", "explore", "hashtag", "settings"].includes(s[0]) ? at(s[0]) : null) },
  { hosts: ["facebook.com", "fb.com"], name: "Facebook", handle: (s) => (s.length === 1 && !["profile.php", "groups", "pages", "share", "watch", "events"].includes(s[0]) && handleOk(s[0]) ? s[0] : null) },
  { hosts: ["threads.net", "threads.com"], name: "Threads", handle: (s) => (s.length === 1 && s[0].startsWith("@") ? at(s[0].slice(1)) : null) },
  { hosts: ["youtube.com", "youtu.be"], name: "YouTube", handle: (s) => (s.length === 1 && s[0].startsWith("@") ? at(s[0].slice(1)) : null) },
  { hosts: ["vimeo.com"], name: "Vimeo", handle: (s) => (s.length === 1 && !/^\d+$/.test(s[0]) && handleOk(s[0]) ? s[0] : null) },
  { hosts: ["behance.net"], name: "Behance", handle: (s) => (s.length === 1 && handleOk(s[0]) ? s[0] : null) },
  { hosts: ["flickr.com"], name: "Flickr", handle: (s) => ((s[0] === "photos" || s[0] === "people") && s.length === 2 && handleOk(s[1]) ? s[1] : null) },
  { hosts: ["tiktok.com"], name: "TikTok", handle: (s) => (s.length === 1 && s[0].startsWith("@") ? at(s[0].slice(1)) : null) },
];

// Nom affiché d'un lien : { site, handle } (handle null sans profil reconnu), et text = « Instagram · @xyz ».
// Un serveur Mastodon se reconnaît à son chemin « /@nom » ; un autre site garde son nom d'hôte sans « www. ».
function linkLabel(url) {
  let u;
  try { u = new URL(url); } catch { return { site: String(url), handle: null, text: String(url) }; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
  const parts = seg(u.pathname);
  const known = LINK_SITES.find((x) => x.hosts.some((h) => host === h || host.endsWith("." + h)));
  let site, handle = null;
  if (known) { site = known.name; handle = known.handle(parts); }
  else if (parts.length === 1 && /^@[^@]+$/.test(parts[0]) && handleOk(parts[0].slice(1))) { site = "Mastodon"; handle = `${parts[0]}@${host}`; }
  else site = host;
  return { site, handle, text: handle ? `${site} · ${handle}` : site };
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

// Pays par défaut d'un numéro national : celui donné (lieu principal de la fiche) s'il est connu de la
// bibliothèque, sinon la langue de l'interface (fr → FR ; en : aucun, le numéro doit être international).
function phoneRegion(country) {
  const lib = globalThis.libphonenumber;
  const c = String(country || "").toUpperCase();
  if (lib && /^[A-Z]{2}$/.test(c) && lib.isSupportedCountry(c)) return c;
  return typeof LANG !== "undefined" && LANG === "fr" ? "FR" : "";
}

// Numéro saisi → { text, valid, e164 }. Valable : text au format international (« +33 6 12 34 56 78 »),
// e164 pour tel: (« +33612345678 »). Sinon : text tel que tapé (sans les espaces autour), valid false,
// e164 vide ; le numéro n'est jamais refusé. Vide : valid true. Sans la bibliothèque : tel quel, valid null.
function phoneInfo(raw, country) {
  const text = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
  if (!text) return { text: "", valid: true, e164: "" };
  const lib = globalThis.libphonenumber;
  if (!lib) return { text, valid: null, e164: "" };
  const region = phoneRegion(country);
  let n = null;
  try { n = lib.parsePhoneNumberFromString(text, region ? { defaultCountry: region } : {}); } catch { n = null; }
  if (n && n.isValid()) return { text: n.formatInternational(), valid: true, e164: n.number };
  return { text, valid: false, e164: "" };
}
