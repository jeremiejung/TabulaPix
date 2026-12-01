"use strict";
/*
 * Détection automatique : à partir de l'adresse d'une page de résultats et
 * des mots-clés cherchés, retrouve où sont les mots-clés (en clair, ou
 * emballés en hexadécimal, base64, gzip, encodage URL…) et en déduit
 * l'adresse avec {q}, {q:slug} ou {payload}, le modèle et les étapes d'encodage.
 * Tout se fait localement, sans réseau.
 */

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const textDecoder = new TextDecoder("utf-8", { fatal: true });

// Différentes façons dont un site écrit les mots-clés en clair dans une adresse.
function plainForms(q) {
  const enc = encodeURIComponent(q);
  return [...new Set([
    enc, enc.replace(/%20/g, "+"), q.replace(/ /g, "+"), q.replace(/ /g, "%20"), q
  ])].sort((a, b) => b.length - a.length);
}

function hexToBytes(h) {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}

// base64ToBytes et gunzipBytes (décompression bornée à 1 Mo) : shared.js.

const printable = (s) => !/[\u0000-\u0008\u000E-\u001F]/.test(s);

// Cherche, en défaisant les encodages un à un, une forme qui contient les
// mots-clés. Renvoie { text, steps } (steps : dans l'ordre du décodage) ou null.
async function unwrap(value, q, steps = [], depth = 0) {
  if (depth > 6) return null;
  if (typeof value !== "string") {
    if (value[0] === 0x1f && value[1] === 0x8b) {
      try { return await unwrap(await gunzipBytes(value), q, steps.concat("gzip"), depth + 1); } catch (_) { return null; }
    }
    let text;
    try { text = textDecoder.decode(value); } catch (_) { return null; }
    return printable(text) ? unwrap(text, q, steps, depth + 1) : null;
  }
  const s = value;
  if (steps.length && s.toLowerCase().includes(q.toLowerCase())) {
    // Encore encodé pour une URL (ex. %7B%22…) : on décode une fois de plus
    // si c'est réversible à l'identique, pour un modèle lisible.
    if (/%[0-9a-f]{2}/i.test(s)) {
      try {
        const d = decodeURIComponent(s);
        if (encodeURIComponent(d) === s && d.toLowerCase().includes(q.toLowerCase())) return { text: d, steps: steps.concat("uri") };
      } catch (_) { /* on garde la forme encodée */ }
    }
    return { text: s, steps };
  }
  if (/%[0-9a-f]{2}/i.test(s)) {
    let d = null;
    try { d = decodeURIComponent(s); } catch (_) { /* pas de l'encodage URL */ }
    if (d && d !== s) { const r = await unwrap(d, q, steps.concat("uri"), depth + 1); if (r) return r; }
  }
  if (s.length >= 8 && s.length % 2 === 0 && /^[0-9a-f]+$/i.test(s)) {
    const r = await unwrap(hexToBytes(s), q, steps.concat("hex"), depth + 1);
    if (r) return r;
  }
  if (s.length >= 12 && s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s)) {
    let b = null;
    try { b = base64ToBytes(s); } catch (_) { /* pas du base64 */ }
    if (b) { const r = await unwrap(b, q, steps.concat("base64"), depth + 1); if (r) return r; }
  }
  return null;
}

/*
 * Résultat : { url, payload?, encode?, summary, warnings[] } ou { error }.
 */
async function detectSearchUrl(pageUrl, keywords) {
  const url = String(pageUrl || "").trim();
  const q = String(keywords || "").trim();
  if (!q) return { error: t("det.noKeywords") };
  let parsed;
  try { parsed = new URL(url); } catch (_) { return { error: t("det.badUrl") }; }
  if (parsed.protocol !== "https:") return { error: t("det.https") };
  const warnings = [];
  if (/\{[^}]*\}/.test(url)) return { error: t("det.braces") };

  // Les mots-clés ne sont cherchés qu'après le nom du site (jamais dans le
  // domaine : « photos » sur photos.example.net).
  const origin = parsed.origin;
  const rest = url.startsWith(origin) ? url.slice(origin.length) : url.slice(url.indexOf(parsed.host) + parsed.host.length);
  const base = url.slice(0, url.length - rest.length);

  // 1. Mots-clés en clair dans l'adresse. S'ils y sont plusieurs fois (« /news/search?
  // section=news&q=news »), seule la valeur du paramètre de recherche devient {q} :
  // un paramètre au nom connu (q, query, search…), sinon le seul paramètre qui les contient.
  const SEARCH_KEYS = ["q", "query", "search", "searchterm", "searchtext", "keywords", "keyword", "text", "phrase", "term", "terms", "qt", "k", "kw", "s", "words"];
  for (const form of plainForms(q)) {
    const re = new RegExp(escapeRe(form), "gi");
    let n = (rest.match(re) || []).length;
    if (n) {
      let out = base + rest.replace(re, "{q}");
      if (n > 1) {
        const params = [...rest.matchAll(new RegExp("([?&;])([^=&#;]+)=(" + escapeRe(form) + ")(?=[&#;]|$)", "gi"))];
        const pick = params.find((m) => SEARCH_KEYS.includes(m[2].toLowerCase())) || (params.length === 1 ? params[0] : null);
        if (pick) {
          const at = pick.index + pick[1].length + pick[2].length + 1; // début de la valeur
          out = base + rest.slice(0, at) + "{q}" + rest.slice(at + pick[3].length);
          n = 1;
        }
      }
      if (/q=[^&#]*_\d/.test(out) || /search=\d{6,}/.test(out)) {
        warnings.push(t("det.warn.savedSearch"));
      } else if (/[?&=/]\d{10,}(?=[&#/]|$)/.test(out)) {
        warnings.push(t("det.warn.session"));
      }
      return { url: out, summary: n > 1 ? t("det.plain.many", { n }) : t("det.plain.one"), warnings };
    }
  }

  // 1 bis. Mots séparés par des tirets (« estonie-frontière »), si plusieurs mots.
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    const re = new RegExp(words.map((w) => escapeRe(encodeURIComponent(w))).join("-"), "gi");
    const n = (rest.match(re) || []).length;
    if (n) {
      return {
        url: base + rest.replace(re, "{q:slug}"),
        summary: t("det.slug"),
        warnings
      };
    }
  }

  // 2. Mots-clés emballés dans un morceau de l'adresse.
  const pieces = new Set();
  // Morceaux candidats : ceux entre / ? & = #, et aussi la fin d'un segment à partir
  // de chaque « / » ou du premier « = », pour garder entier un base64 qui contient
  // des « / » ou finit par « = » (« …/H4sI…tyDsC4/CyX…AAA== »).
  const add = (part) => {
    if (part.length < 8) return;
    pieces.add(part);
    if (/^0x/i.test(part)) pieces.add(part.slice(2));
  };
  for (const part of rest.split(/[\/?&=#]/)) add(part);
  for (const seg of rest.split(/[?&#]/)) {
    const eq = seg.indexOf("=");
    if (eq > 0) add(seg.slice(eq + 1));
    for (let i = seg.indexOf("/"); i >= 0; i = seg.indexOf("/", i + 1)) add(seg.slice(i + 1));
  }
  for (const piece of [...pieces].sort((a, b) => b.length - a.length)) {
    const found = await unwrap(piece, q);
    if (!found) continue;
    const payload = found.text.replace(new RegExp(escapeRe(q), "gi"), "{q}");
    const encode = found.steps.slice().reverse();
    if (found.steps.includes("hex") && /[a-f]/.test(piece) && !/[A-F]/.test(piece)) {
      warnings.push(t("det.warn.hexCase"));
    }
    return {
      url: base + rest.replace(piece, "{payload}"),
      payload,
      encode,
      summary: t("det.wrapped", { steps: encode.join(" → ") }),
      warnings
    };
  }

  // 3. Rien trouvé.
  return { notFound: true, error: t("det.notFound") };
}
