"use strict";
/*
 * Outils partagés par la popup et le script d'arrière-plan :
 * lecture des options et insertion dans les adresses ({opt:id}).
 */

const OPTIONS_KEY = "options";
const CARNET_KEY = "carnet"; // enveloppe chiffrée du carnet de photographes
const CARNET_ON_KEY = "carnetEnabled";
const CARNET_TILES_KEY = "carnetTiles"; // adresse des fonds de carte choisie dans les Options (absente : la valeur par défaut)
// Délai du verrou d'inactivité du carnet, en minutes (0 : seulement à la fermeture de l'onglet). Absent ou inconnu : 60.
const CARNET_LOCK_KEY = "carnetLockMinutes";
const CARNET_LOCK_CHOICES = [15, 60, 240, 0];
const CARNET_LOCK_DEFAULT = 60;
const carnetLockMinutes = (v) => (CARNET_LOCK_CHOICES.includes(v) ? v : CARNET_LOCK_DEFAULT);
// Unité des distances du carnet. Absente ou inconnue : « auto », les miles pour un navigateur réglé sur une région
// qui les emploie (États-Unis, Royaume-Uni, Liberia, Birmanie), les kilomètres sinon.
const CARNET_UNIT_KEY = "carnetUnit";
const CARNET_UNIT_CHOICES = ["auto", "km", "mi", "nm"];
const carnetUnit = (v) => (CARNET_UNIT_CHOICES.includes(v) ? v : "auto");
function carnetUnitFor(v, lang) { // unité à afficher : "km", "mi" ou "nm"
  if (carnetUnit(v) !== "auto") return v;
  try { return ["US", "GB", "LR", "MM"].includes(new Intl.Locale(lang).maximize().region) ? "mi" : "km"; } catch (_) { return "km"; }
}
const CARNET_TILES_DEFAULT = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
// Adresse de fonds de carte acceptée : en https, avec {z}, {x} et {y}, et seulement les repères
// connus de Leaflet entre accolades. Renvoie le code d'erreur ("https", "invalid", "placeholder",
// "xyz"), ou "".
const CARNET_TILES_PLACEHOLDERS = ["{s}", "{r}", "{z}", "{x}", "{y}", "{-y}"];
function carnetTilesError(url) {
  if (!/^https:\/\//i.test(url)) return "https";
  if (/\s/.test(url) || !/^https:\/\/[^/?#]/i.test(url)) return "invalid";
  try { if (!new URL(url.replace(/\{[^}]*\}/g, "0")).hostname) return "invalid"; } catch (_) { return "invalid"; }
  const marks = url.match(/\{[^}]*\}/g) || [];
  if (marks.some((m) => !CARNET_TILES_PLACEHOLDERS.includes(m)) || /[{}]/.test(url.replace(/\{[^}]*\}/g, ""))) return "placeholder";
  return url.includes("{z}") && url.includes("{x}") && /\{-?y\}/.test(url) ? "" : "xyz"; // {-y} : numérotation TMS
}
// Adresse des fonds de carte à utiliser : celle des Options si elle est valable, sinon la valeur par défaut.
const carnetTileUrl = (v) => (typeof v === "string" && v && !carnetTilesError(v) ? v : CARNET_TILES_DEFAULT);
// Serveur de tuiles par défaut (OpenStreetMap) : sa règle d'usage demande un Referer qui
// identifie l'application. Une page chrome-extension:// n'en envoie aucun (réponse 403
// « No referer sent ») : une règle declarativeNetRequest ajoute celui du site de TabulaPix,
// sur les seules requêtes d'images faites par les pages de l'extension vers ce serveur.
// Elle n'agit qu'avec l'autorisation facultative CARNET_TILES_ORIGIN, demandée en activant le carnet.
const CARNET_TILES_HOST = "tile.openstreetmap.org";
const CARNET_TILES_ORIGIN = "https://" + CARNET_TILES_HOST + "/*";
const CARNET_REFERER = "https://tabulapix.com/";
const CARNET_REFERER_RULE_ID = 1; // seule règle dynamique de l'extension
function carnetRefererRule(extId) {
  return {
    id: CARNET_REFERER_RULE_ID,
    priority: 1,
    condition: { requestDomains: [CARNET_TILES_HOST], initiatorDomains: [extId], resourceTypes: ["image"] },
    action: { type: "modifyHeaders", requestHeaders: [{ header: "Referer", operation: "set", value: CARNET_REFERER }] },
  };
}
// Pose (ou remet) la règle : remplace toute règle précédente de même numéro.
async function installCarnetRefererRule() {
  if (!chrome.declarativeNetRequest) return;
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [CARNET_REFERER_RULE_ID], addRules: [carnetRefererRule(chrome.runtime.id)] });
}
// Ouvre une page de l'extension (le carnet, la page Rédaction) : son onglet s'il est déjà ouvert (onglet et fenêtre
// mis devant), sinon un nouvel onglet. Pour la fenêtre (bouton, lien, Options) et l'arrière-plan (menu de l'icône,
// raccourci). Lève en cas d'échec.
const openCarnetTab = () => openExtensionTab("carnet.html");
// page peut finir par « #rubrique » : l'onglet déjà ouvert y est mené (même document, sans rechargement).
async function openExtensionTab(page) {
  const [path, hash] = page.split("#");
  const url = chrome.runtime.getURL(path);
  let [tab] = await chrome.tabs.query({ url }).catch(() => []);
  if (!tab && chrome.runtime.getContexts) {
    const all = await chrome.runtime.getContexts({ contextTypes: ["TAB"] }).catch(() => []);
    const c = all.find((x) => String(x.documentUrl || "").split("#")[0] === url);
    if (c && c.tabId >= 0) tab = await chrome.tabs.get(c.tabId).catch(() => undefined);
  }
  if (tab) {
    await chrome.tabs.update(tab.id, hash ? { active: true, url: `${url}#${hash}` } : { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: chrome.runtime.getURL(page) });
  }
}

/* ---------- Ordinateur d'admin de la rédaction ---------- */

const REDACTION_ADMIN_KEY = "redactionAdmin", REDACTION_ENABLED_KEY = "redactionEnabled";
// Changement de chrome.storage.local où la rédaction de ce poste apparaît (clé créée, restaurée) ou disparaît : la
// page Rédaction, l'encart des Options et le menu de l'icône suivent.
const redactionAdminCame = (changes) => { const a = changes[REDACTION_ADMIN_KEY]; return Boolean(a) && Boolean(a.oldValue) !== Boolean(a.newValue); };
// Effacer ou remplacer le carnet personnel d'un poste d'admin efface aussi la clé de rédaction et le carnet de la
// rédaction, gardés dedans. Chaque confirmation (Options, page du carnet, configuration d'usine, import) le dit dans
// `box` (.redaction-loss, vide et masquée sinon), avec de quoi sauvegarder la clé d'abord. Rien n'est bloqué.
async function showRedactionLoss(box) {
  const { [REDACTION_ADMIN_KEY]: admin } = await chrome.storage.local.get(REDACTION_ADMIN_KEY);
  box.hidden = !admin;
  if (!admin) { box.replaceChildren(); return; }
  const c = admin.bookChanges || {}; // fiches ajoutées, modifiées ou retirées, pas encore publiées
  const n = (c.added || 0) + (c.changed || 0) + (c.removed || 0);
  const text = document.createElement("p");
  // La clé : sauvegardée (et quand), ou rien pour publier encore ; puis les fiches pas encore publiées, s'il y en a.
  const saved = Number(admin.backupAt) > 0 ? new Date(admin.backupAt) : null;
  const key = saved ? t("redaction.loss.keySaved", { date: formatDay(saved) }) : t("redaction.loss.key");
  text.textContent = n ? key + " " + tn("redaction.loss.book", n, { n }) : key;
  const backup = document.createElement("button");
  backup.type = "button";
  backup.className = "secondary";
  backup.dataset.i18n = "redaction.loss.backup";
  backup.textContent = t("redaction.loss.backup");
  backup.addEventListener("click", () => openExtensionTab("redaction.html#sauvegarde").catch((e) => console.error("Page Rédaction :", e))); // Équipe, la sauvegarde ouverte
  box.replaceChildren(text, backup);
}
const OPTION_BY_ID = new Map(OPTIONS.map((o) => [o.id, o]));

// Valeur effective d'une option : celle de l'utilisateur si elle est valide,
// sinon la valeur par défaut.
function optionValue(id, values) {
  const def = OPTION_BY_ID.get(id);
  if (!def) return "";
  const raw = String((values && values[id]) ?? "").trim();
  if (raw === "") return def.default;
  return new RegExp(def.pattern).test(raw) ? raw : def.default;
}

// Texte sans ses accents latins (diacritiques combinants U+0300-U+036F) : noms comparés, lieux du carnet.
const foldMarks = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Mots-clés sans accents ni caractères spéciaux (agences « ascii ») : accents retirés,
// ligatures et ponctuation typographique remplacées, tout autre caractère non ASCII
// remplacé par une espace.
function asciiQuery(q) {
  const map = { "œ": "oe", "Œ": "OE", "æ": "ae", "Æ": "AE", "ß": "ss", "’": "'", "‘": "'", "«": '"', "»": '"', "“": '"', "”": '"' };
  return q.normalize("NFD").replace(/\p{M}/gu, "").replace(/[œŒæÆß’‘«»“”]/g, (c) => map[c])
    .replace(/[^\x20-\x7e]/g, " ").replace(/\s+/g, " ").trim();
}

// Remplace les {opt:id} d'une adresse.
function applyOptions(url, values) {
  return url.replace(/\{opt:([A-Za-z0-9_]+)\}/g, (_, id) => encodeURIComponent(optionValue(id, values)));
}

async function loadOptions() {
  const data = await chrome.storage.local.get({ [OPTIONS_KEY]: {} });
  return data[OPTIONS_KEY] || {};
}

/* ---------- Agences personnalisées, modifiées et masquées ---------- */

const CUSTOM_KEY = "customAgencies";
const OVERRIDES_KEY = "agencyOverrides";
const HIDDEN_KEY = "hiddenAgencies";
const REMOVED_KEY = "removedAgencies"; // agences fournies supprimées par l'utilisateur
const MAX_CUSTOM = 30;
const ENCODE_STEPS = ["uri", "hex", "gzip", "base64"];

// Lit une liste d'étapes d'encodage (« uri, gzip, base64 » ou tableau).
function parseEncode(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(/[\s,;>→]+/);
  const steps = list.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  if (steps.length > 8 || steps.some((x) => !ENCODE_STEPS.includes(x))) return null;
  return steps;
}

// Vérifie une adresse de recherche (+ modèle et encodage facultatifs).
// Renvoie { spec } si tout va bien, sinon { error } (message pour l'utilisateur).
function checkSpec(raw, { allowOptions = false } = {}) {
  const url = String(raw.url || "").trim();
  const payload = String(raw.payload || "");
  const encode = parseEncode(raw.encode);
  if (!url || url.length > 2000) return { error: t("spec.url") };
  if (payload.length > 2000) return { error: t("spec.payloadLong") };
  if (!encode) return { error: t("spec.encode", { steps: ENCODE_STEPS.join(", ") }) };
  for (const [, inner] of url.matchAll(/\{([^}]*)\}/g)) {
    if (inner === "q" || inner === "q:slug" || inner === "payload") continue;
    const opt = inner.match(/^opt:([A-Za-z0-9_]+)$/);
    if (opt && allowOptions && OPTION_BY_ID.has(opt[1])) continue;
    return { error: t("spec.marker", { marker: inner }) };
  }
  if (url.includes("{payload}") && !payload) return { error: t("spec.payloadMissing") };
  let u;
  try { u = new URL(url.replace(/\{[^}]*\}/g, "x")); } catch (_) { return { error: t("spec.invalid") }; }
  if (u.protocol !== "https:" || !u.hostname) return { error: t("spec.https") };
  const spec = { url };
  if (url.includes("{payload}")) { spec.payload = payload; spec.encode = encode; }
  if (raw.ascii === true) spec.ascii = true; // mots-clés sans accents ni caractères spéciaux
  return { spec };
}

// Champ et bouton repérés sur un site (sélecteurs CSS) : copie propre, ou null.
function cleanFill(f) {
  if (!f || typeof f !== "object") return null;
  const input = String(f.input || "").trim();
  const submit = String(f.submit || "").trim();
  if (!input || input.length > 500 || submit.length > 500) return null;
  const out = submit ? { input, submit } : { input };
  // Délai propre à certains sites lents (ex. Bloomberg), borné à 10 s.
  if (Number.isFinite(f.delay) && f.delay >= 0 && f.delay <= 10000) out.delay = f.delay;
  return out;
}

// Hébergements partagés : chaque sous-domaine y appartient à quelqu'un d'autre
// (« photos.github.io » et « phish.github.io » ne sont pas le même site).
const SHARED_HOSTING = ["github.io", "gitlab.io", "bitbucket.io", "blogspot.com", "wordpress.com", "wixsite.com", "squarespace.com",
  "netlify.app", "vercel.app", "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "appspot.com", "herokuapp.com",
  "azurewebsites.net", "cloudfront.net", "onrender.com", "glitch.me", "ngrok.io", "ngrok-free.app", "myshopify.com"];
// Site d'un nom de domaine (approché, sans la liste publique des suffixes) :
// « www.sipa.com » et « login.sipa.com » → « sipa.com » ; « shop.example.co.uk » → « example.co.uk » ;
// « photos.github.io » → lui-même.
function siteOfHost(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  // Amazon (S3 et autres) : « a.s3.amazonaws.com », « b.s3.eu-west-1.amazonaws.com »…
  // chaque nom complet est un site à part.
  if (h.endsWith(".amazonaws.com")) return h;
  const shared = SHARED_HOSTING.find((s) => h === s || h.endsWith("." + s));
  const parts = h.split(".");
  if (shared) return parts.slice(-(shared.split(".").length + 1)).join(".");
  if (parts.length <= 2) return parts.join(".");
  const short2 = parts[parts.length - 1].length === 2 && /^(co|com|org|net|gov|ac|edu|ne|or|go)$/.test(parts[parts.length - 2]);
  return parts.slice(short2 ? -3 : -2).join(".");
}
const sameSiteHost = (a, b) => Boolean(a && b) && siteOfHost(a) === siteOfHost(b);

// Page de connexion d'une agence : adresse https complète, ou null. Avec siteHost
// (le site de l'agence), elle doit être sur ce même site : un code de partage ou
// un fichier ne peut pas faire ouvrir une page de connexion ailleurs.
// Avec options (agence fournie seulement), elle peut contenir des {opt:id} : elle
// est vérifiée une fois les options appliquées, et rendue telle quelle (modèle).
function cleanLogin(v, siteHost, options) {
  const raw = String(v || "").trim();
  const template = Boolean(options) && /\{opt:[A-Za-z0-9_]+\}/.test(raw);
  const url = template ? applyOptions(raw, options) : raw;
  if (!url || raw.length > 2000 || /[{}]/.test(url)) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || !u.hostname) return null;
    if (siteHost && !sameSiteHost(u.hostname, siteHost)) return null;
    return template ? raw : u.href;
  } catch (_) { return null; }
}
// Page de connexion à ouvrir pour une agence (options appliquées), ou null.
function loginPage(agency, options) {
  const login = agency && cleanLogin(agency.login, null, agency.custom ? null : options || {});
  return login ? cleanLogin(applyOptions(login, options || {})) : null;
}

// Agence ajoutée par l'utilisateur : copie propre, ou null.
function cleanCustomAgency(a) {
  if (!a || typeof a !== "object") return null;
  const id = String(a.id || "");
  const name = String(a.name || "").trim();
  if (!/^custom-[a-z0-9]{4,20}$/.test(id) || !name || name.length > 40) return null;
  const fill = a.fill ? cleanFill(a.fill) : null;
  if (a.fill && !fill) return null;
  const { spec } = checkSpec(a);
  if (!spec) return null;
  const login = cleanLogin(a.login, hostOf(spec.url, {})); // invalide ou sur un autre site : simplement ignorée
  return { id, name, ...spec, ...(fill ? { fill } : {}), ...(login ? { login } : {}), custom: true };
}

// Origine (pour l'autorisation Chrome) d'une agence à remplissage.
const originPattern = (host) => `https://${host}/*`;
// Le même site avec ou sans « www. » : beaucoup de sites redirigent de l'un à l'autre.
// Seulement « www.site.com » ↔ « site.com » (pas « photo.site.com »).
function twinHost(host) {
  const h = String(host || "");
  if (h.startsWith("www.")) return h.slice(4);
  return siteOfHost(h) === h && h.includes(".") ? "www." + h : null;
}
const sameOrTwinHost = (a, b) => Boolean(a && b) && (a === b || a === twinHost(b));
// Origines à demander pour un site : lui et, s'il existe, son jumeau (www / sans www).
// Agence qui doit agir dans les pages de son site (remplir le champ, ou ouvrir la recherche
// dans l'article affiché, comme Sirius) : l'autorisation de Chrome pour ce site est demandée.
const needsSiteAccess = (a) => Boolean(a && (a.fill || a.article));
const fillOriginPatterns = (host) => [host, twinHost(host)].filter(Boolean).map(originPattern);

// Nom de domaine d'une adresse (marqueurs neutralisés, options appliquées).
function hostOf(url, options) {
  try { return new URL(applyOptions(url, options).replace(/\{(q|q:slug|payload)\}/g, "x")).hostname; }
  catch (_) { return null; }
}

// Agence intégrée + modification de l'utilisateur, traitée comme une agence
// ajoutée : autre adresse, autre site, passage en « remplir le champ »
// (override.fill = repères) ou en « adresse de recherche » (override.fill = false).
// Le délai propre au site (Bloomberg) n'est gardé que sur le même site, comme
// la page de connexion livrée et la détection de la page « sans session ».
// override.login : autre page de connexion, ou false = aucune.
// override.ascii : true = mots-clés sans accents, false = avec (contre l'agence fournie).
function applyOverride(agency, override, options) {
  if (!override || typeof override !== "object") return agency;
  const { spec } = checkSpec(override, { allowOptions: true });
  if (!spec) return agency;
  const sameHost = hostOf(spec.url, options) === hostOf(agency.url, options);
  const picked = override.fill && typeof override.fill === "object" ? cleanFill(override.fill) : null;
  // Agence qui remplit un champ, déplacée sur un autre site sans nouveau repérage : ignorée.
  if (agency.fill && override.fill !== false && !picked && !sameHost) return agency;
  const out = { ...agency, url: spec.url, modified: true };
  const name = String(override.name || "").trim();
  if (name && name.length <= 40) out.name = name; // agence fournie renommée
  delete out.payload; delete out.encode;
  if (spec.payload !== undefined) { out.payload = spec.payload; out.encode = spec.encode; }
  if (!sameHost) { delete out.login; delete out.loggedOutTitle; delete out.article; } // l'article d'un autre site n'a pas de sens
  const login = cleanLogin(override.login, hostOf(spec.url, options), options); // sur le site de l'agence seulement
  if (override.login === false) { delete out.login; delete out.loggedOutTitle; }
  else if (login && (login !== agency.login || !sameHost)) { out.login = login; delete out.loggedOutTitle; }
  if (override.ascii === false) delete out.ascii; else if (override.ascii === true) out.ascii = true;
  if (override.fill === false) delete out.fill;
  else if (picked) {
    delete picked.delay;
    const delay = agency.fill && sameHost ? agency.fill.delay : undefined;
    out.fill = delay !== undefined ? { ...picked, delay } : picked;
  }
  return out;
}

// Toutes les agences effectives (intégrées éventuellement modifiées +
// personnalisées valides) et la liste des masquées.
async function loadAgencies(options) {
  const data = await chrome.storage.local.get({ [CUSTOM_KEY]: [], [OVERRIDES_KEY]: {}, [HIDDEN_KEY]: [], [REMOVED_KEY]: [] });
  if (!options) options = await loadOptions();
  const overrides = data[OVERRIDES_KEY] && typeof data[OVERRIDES_KEY] === "object" ? data[OVERRIDES_KEY] : {};
  const removed = new Set(Array.isArray(data[REMOVED_KEY]) ? data[REMOVED_KEY] : []);
  const builtin = AGENCIES.filter((a) => !removed.has(a.id)).map((a) => applyOverride(a, overrides[a.id], options));
  const custom = (Array.isArray(data[CUSTOM_KEY]) ? data[CUSTOM_KEY] : [])
    .map(cleanCustomAgency).filter(Boolean).slice(0, MAX_CUSTOM);
  return {
    all: builtin.concat(custom),
    custom,
    overrides,
    removed,
    hidden: new Set(Array.isArray(data[HIDDEN_KEY]) ? data[HIDDEN_KEY] : [])
  };
}

// Agences fournies « masquées par défaut » (defaultHidden) : masquées la
// première fois qu'elles apparaissent (installation ou mise à jour), puis le
// choix de l'utilisateur est respecté. SEEN_KEY retient les agences déjà vues.
const SEEN_KEY = "seenAgencies";
const FOLDERS_DONE_KEY = "shippedFoldersDone"; // rangement proposé déjà appliqué (ou écarté)
// Dossiers livrés déjà connus de l'utilisateur. Un dossier ajouté à FOLDERS par une
// version plus récente est créé à la mise à jour, avec ses nouvelles agences (ou elles
// vont dans un dossier du même nom qu'il a déjà) ; jamais un dossier qu'il a supprimé.
const SEEN_FOLDERS_KEY = "seenFolders";
const LEGACY_FOLDERS = ["tp-actu", "tp-reportage", "tp-agregateurs", "tp-people", "tp-stock", "tp-archives"]; // livrés jusqu'à la 3.11.3
const NEW_KEY = "newAgencies"; // { id: ouvertures restantes } : pastille « Nouveau »
// Agences fournies modifiées : version de TabulaPix où l'utilisateur a enregistré (ou
// gardé) sa version. Une agence fournie porte « revised » quand sa recherche change :
// si sa version modifiée est plus ancienne, une pastille « Mise à jour » le signale.
const OVERRIDE_SEEN_KEY = "overrideSeen";
const versionLess = (a, b) => {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0; }
  return false;
};
// Version livrée plus récente que la version modifiée de l'utilisateur, ou null.
function pendingUpdate(a, seen) {
  const original = a && a.modified ? AGENCIES.find((x) => x.id === a.id) : null;
  if (!original || !original.revised) return null;
  const mine = seen && seen[a.id];
  return mine && !versionLess(mine, original.revised) ? null : original.revised;
}
async function markOverrideSeen(id, keep = true) {
  const { [OVERRIDE_SEEN_KEY]: seen = {} } = await chrome.storage.local.get(OVERRIDE_SEEN_KEY);
  if (keep) seen[id] = chrome.runtime.getManifest().version; else delete seen[id];
  await chrome.storage.local.set({ [OVERRIDE_SEEN_KEY]: seen });
}
const NEW_OPENS = 5;
const UNDO_DELAY_KEY = "undoSeconds"; // délai des annulations (Tout, Aucune, suppressions), en secondes
const UNDO_DELAYS = [5, 10, 15, 20], UNDO_DEFAULT = 10;
const undoDelay = (v) => (UNDO_DELAYS.includes(v) ? v : UNDO_DEFAULT);
const TAB_GROUPS_KEY = "tabGroups"; // { enabled, collapsed } : onglets regroupés par dossier (désactivé par défaut)
const TAB_GROUPS_PERMISSION = { permissions: ["tabGroups"] }; // facultative : demandée en cochant l'option
const SELECTIONS_KEY = "selections"; // [ { id, name, agencies: [ids] } ] : sélections enregistrées, dans l'ordre affiché
const SEL_ORIGIN_KEY = "selectionOrigin"; // cases d'avant la sélection appliquée (un re-clic y revient), ou absent
const MAX_SELECTIONS = 50;
const TG_OFFER_KEY = "tabGroupsOffer"; // proposition des groupes d'onglets : { shown, pending } ou "done"
// Cochées par défaut jusqu'à la 3.7.1, décochées ensuite (autorisation de site).
const PREVIOUSLY_DEFAULT_CHECKED = ["abacapress", "bloomberg", "pixpalace"];
// Agence ajoutée à la main qui est aussi une agence fournie (même adresse, même site
// et même nom, ou même marque et même nom) : elle est rattachée à l'agence fournie.
// Ses réglages deviennent une modification de celle-ci (« Rétablir l'original »,
// mises à jour signalées), sous l'identifiant de l'agence fournie partout où elle
// apparaît (cases, ordre, dossier, masquage, sélections). Se fait à l'arrivée d'une
// nouvelle agence fournie et, une fois, pour celles mises de côté avant la 3.11.5.
const ADOPTED_KEY = "twinsAdopted";
function overrideFromCustom(a, c, options) {
  const same = (x, y) => JSON.stringify(x === undefined ? null : x) === JSON.stringify(y === undefined ? null : y);
  const ov = {};
  if (c.url !== a.url || !same(c.payload, a.payload) || !same(c.encode, a.encode)) {
    ov.url = c.url;
    if (c.payload !== undefined) { ov.payload = c.payload; ov.encode = c.encode; }
  }
  if (c.fill && !same(c.fill, a.fill && { input: a.fill.input, ...(a.fill.submit ? { submit: a.fill.submit } : {}) })) ov.fill = c.fill;
  else if (!c.fill && a.fill) ov.fill = false;
  if (c.name !== a.name) ov.name = c.name;
  if (c.ascii && !a.ascii) ov.ascii = true; // sans accents chez lui : gardé (l'inverse : l'agence fournie sait mieux)
  const shipped = loginPage(a, options);
  // Sans page de connexion chez lui : celle de l'agence fournie s'ajoute (rien à retirer).
  if (c.login && c.login !== a.login && c.login !== shipped) ov.login = c.login;
  if (!Object.keys(ov).length) return {};
  if (ov.url === undefined) { ov.url = a.url; if (a.payload !== undefined) { ov.payload = a.payload; ov.encode = a.encode; } }
  const applied = applyOverride(a, ov, options);
  // Réglages que l'agence fournie ne peut pas prendre (adresse refusée…) : pas de rattachement.
  if (!applied.modified || applied.url !== ov.url || (ov.fill && !applied.fill) || (ov.fill === false && applied.fill)) return null;
  return ov;
}
async function adoptTwins() {
  const keys = { [CUSTOM_KEY]: [], [OVERRIDES_KEY]: {}, [REMOVED_KEY]: [], [SEEN_KEY]: [], [HIDDEN_KEY]: [], [FOLDER_OF_KEY]: {},
    [STORAGE_KEYS.order]: [], [SELECTIONS_KEY]: [], [SEL_ORIGIN_KEY]: null, [NEW_KEY]: {}, [OVERRIDE_SEEN_KEY]: {}, [ADOPTED_KEY]: false };
  const d = await chrome.storage.local.get({ ...keys, [STORAGE_KEYS.checked]: null });
  const adopted = new Set();
  let custom = (Array.isArray(d[CUSTOM_KEY]) ? d[CUSTOM_KEY] : []).filter((x) => x && typeof x.url === "string");
  const seen = new Set(Array.isArray(d[SEEN_KEY]) ? d[SEEN_KEY] : []);
  const removed = new Set(Array.isArray(d[REMOVED_KEY]) ? d[REMOVED_KEY] : []);
  const update = {};
  if (!d[ADOPTED_KEY]) update[ADOPTED_KEY] = true;
  if (!custom.length || !seen.size) { if (Object.keys(update).length) await chrome.storage.local.set(update); return adopted; }
  const options = await loadOptions();
  const map = new Map(); // id de l'agence ajoutée → id de l'agence fournie
  const overrides = { ...(d[OVERRIDES_KEY] || {}) };
  for (const a of AGENCIES) {
    if (seen.has(a.id) && !(removed.has(a.id) && !d[ADOPTED_KEY])) continue;
    const c = custom.find((x) => !map.has(x.id) && sameAgencySite(a, x, options)) || custom.find((x) => !map.has(x.id) && sameAgencyBrand(a, x, options));
    if (!c) continue;
    const ov = overrideFromCustom(a, cleanCustomAgency(c) || c, options);
    if (!ov) continue;
    map.set(c.id, a.id); adopted.add(a.id);
    if (Object.keys(ov).length) overrides[a.id] = ov; else delete overrides[a.id];
  }
  if (!map.size) { if (Object.keys(update).length) await chrome.storage.local.set(update); return adopted; }
  const to = (id) => map.get(id) || id;
  const swap = (list) => { // l'agence fournie prend la place de l'agence ajoutée, sans doublon
    if (!Array.isArray(list)) return list;
    const out = [];
    for (const id of list.filter((x) => !adopted.has(x)).map(to)) if (!out.includes(id)) out.push(id);
    return out;
  };
  const folderOf = {};
  for (const [id, f] of Object.entries(d[FOLDER_OF_KEY] || {})) if (!adopted.has(id)) folderOf[to(id)] = f;
  const newMarks = {};
  for (const [id, n] of Object.entries(d[NEW_KEY] || {})) if (!map.has(id)) newMarks[id] = n;
  const seenOv = { ...(d[OVERRIDE_SEEN_KEY] || {}) };
  for (const id of adopted) { if (overrides[id]) seenOv[id] = chrome.runtime.getManifest().version; else delete seenOv[id]; }
  Object.assign(update, {
    [CUSTOM_KEY]: custom.filter((x) => !map.has(x.id)),
    [OVERRIDES_KEY]: overrides,
    [REMOVED_KEY]: [...removed].filter((id) => !adopted.has(id)),
    [HIDDEN_KEY]: swap(d[HIDDEN_KEY]),
    [FOLDER_OF_KEY]: folderOf,
    [STORAGE_KEYS.order]: swap(d[STORAGE_KEYS.order]),
    [SELECTIONS_KEY]: (Array.isArray(d[SELECTIONS_KEY]) ? d[SELECTIONS_KEY] : []).map((s) => s && Array.isArray(s.agencies) ? { ...s, agencies: swap(s.agencies) } : s),
    [NEW_KEY]: newMarks,
    [OVERRIDE_SEEN_KEY]: seenOv,
  });
  if (Array.isArray(d[STORAGE_KEYS.checked])) update[STORAGE_KEYS.checked] = swap(d[STORAGE_KEYS.checked]);
  if (Array.isArray(d[SEL_ORIGIN_KEY])) update[SEL_ORIGIN_KEY] = swap(d[SEL_ORIGIN_KEY]);
  await chrome.storage.local.set(update);
  // Onglets déjà ouverts pour l'agence ajoutée : désormais ceux de l'agence fournie.
  try {
    const { agencyTabs: owners } = await chrome.storage.session.get({ agencyTabs: null });
    if (owners && typeof owners === "object") {
      let changed = false;
      for (const o of Object.values(owners)) if (o && map.has(o.id)) { o.id = map.get(o.id); changed = true; }
      if (changed) await chrome.storage.session.set({ agencyTabs: owners });
    }
  } catch (_) { /* stockage de session indisponible ici */ }
  return adopted;
}

async function applyNewAgencyDefaults() {
  // Utilisateur existant qui n'a jamais changé ses cases : rien n'est enregistré
  // et la liste suit les cases par défaut. On enregistre celles d'avant, pour
  // qu'un changement des valeurs par défaut ne décoche rien chez lui.
  const adopted = await adoptTwins();
  const prior = await chrome.storage.local.get([STORAGE_KEYS.checked, SEEN_KEY]);
  if (Array.isArray(prior[SEEN_KEY]) && prior[SEEN_KEY].length && !Array.isArray(prior[STORAGE_KEYS.checked])) {
    const seenIds = new Set(prior[SEEN_KEY]);
    const before = AGENCIES.filter((a) => seenIds.has(a.id) && (a.defaultChecked !== false || PREVIOUSLY_DEFAULT_CHECKED.includes(a.id)));
    await chrome.storage.local.set({ [STORAGE_KEYS.checked]: before.map((a) => a.id) });
  }
  const data = await chrome.storage.local.get({ [SEEN_KEY]: [], [HIDDEN_KEY]: [], [REMOVED_KEY]: [], [CUSTOM_KEY]: [],
    [FOLDERS_KEY]: [], [FOLDER_OF_KEY]: {}, [STORAGE_KEYS.order]: [], [FOLDERS_DONE_KEY]: false, [NEW_KEY]: {}, [SEEN_FOLDERS_KEY]: null });
  const seen = new Set(Array.isArray(data[SEEN_KEY]) ? data[SEEN_KEY] : []);
  const fresh = AGENCIES.filter((a) => !seen.has(a.id));
  const knownFolders = Array.isArray(data[SEEN_FOLDERS_KEY]) ? data[SEEN_FOLDERS_KEY] : LEGACY_FOLDERS;
  if (!fresh.length && data[FOLDERS_DONE_KEY] && FOLDERS.every((f) => knownFolders.includes(f.id))) return;
  const hidden = new Set(Array.isArray(data[HIDDEN_KEY]) ? data[HIDDEN_KEY] : []);
  for (const a of fresh) if (a.defaultHidden && !adopted.has(a.id)) hidden.add(a.id);
  // Agence livrée que l'utilisateur avait déjà ajoutée lui-même (même adresse,
  // paramètres compris, ou même site et même nom) : on garde la sienne, et la
  // livrée est mise de côté comme une agence supprimée (« Restaurer » dans les options).
  const removed = new Set(Array.isArray(data[REMOVED_KEY]) ? data[REMOVED_KEY] : []);
  const custom = (Array.isArray(data[CUSTOM_KEY]) ? data[CUSTOM_KEY] : []).filter((c) => c && typeof c.url === "string");
  const twinOf = new Map(); // agence livrée → agence ajoutée qui la remplace
  if (seen.size && custom.length) { // pas à la première installation : rien d'ajouté à la main
    const options = await loadOptions();
    for (const a of fresh) {
      const twin = custom.find((c) => sameAgencySite(a, c, options)) || custom.find((c) => sameAgencyBrand(a, c, options));
      if (twin) { removed.add(a.id); twinOf.set(a.id, twin.id); }
    }
  }
  const update = { [SEEN_KEY]: AGENCIES.map((a) => a.id), [HIDDEN_KEY]: [...hidden], [REMOVED_KEY]: [...removed] };
  // Première installation : les cases par défaut sont enregistrées tout de suite,
  // sinon la reprise ci-dessus (« jamais changé ses cases ») s'appliquerait à
  // l'ouverture suivante et recocherait les agences d'avant.
  if (!seen.size && !Array.isArray(prior[STORAGE_KEYS.checked])) {
    update[STORAGE_KEYS.checked] = AGENCIES.filter((a) => a.defaultChecked !== false).map((a) => a.id);
  }
  // Chez un utilisateur existant, les nouvelles agences vont en fin de liste,
  // regroupées (et non intercalées entre les siennes, qui gardent leur place).
  const stored = Array.isArray(data[STORAGE_KEYS.order]) ? data[STORAGE_KEYS.order] : [];
  if (seen.size && fresh.length) {
    // (Agence rattachée à celle de l'utilisateur : elle garde la place de la sienne.)
    const freshIds = new Set(fresh.filter((a) => !adopted.has(a.id)).map((a) => a.id));
    // Jamais réordonné : sa liste suivait l'ordre livré — celui de la 3.4.1 s'il
    // arrive d'avant les dossiers livrés, sinon celui de config.js (sans les nouvelles).
    const shipped = AGENCIES.map((a) => a.id).filter((id) => !freshIds.has(id));
    const base = stored.length ? stored
      : data[FOLDERS_DONE_KEY] ? shipped
      : LEGACY_ORDER.concat(shipped.filter((id) => !LEGACY_ORDER.includes(id)));
    const kept = base.filter((id) => !freshIds.has(id));
    update[STORAGE_KEYS.order] = kept.concat([...adopted].filter((id) => !kept.includes(id)), [...freshIds]);
  }

  // Dossiers livrés (FOLDERS, config.js).
  let folders = Array.isArray(data[FOLDERS_KEY]) ? data[FOLDERS_KEY] : [];
  const folderOf = data[FOLDER_OF_KEY] && typeof data[FOLDER_OF_KEY] === "object" ? { ...data[FOLDER_OF_KEY] } : {};
  const place = (a) => { // l'agence (ou celle qui la remplace) dans son dossier livré
    if (!a.folder || !folders.some((f) => f.id === a.folder)) return;
    const id = twinOf.get(a.id) || a.id;
    if (!folderOf[id]) folderOf[id] = a.folder;
  };
  if (!data[FOLDERS_DONE_KEY]) {
    // Une seule fois (installation, ou première ouverture de cette version).
    if (!folders.length) {
      // Aucun dossier créé : on propose le rangement livré. Cases, masquage,
      // noms et ordre relatif restent ceux de l'utilisateur ; ses agences
      // ajoutées restent hors dossier (sauf celles qui remplacent une livrée).
      const lang = typeof LANG === "string" ? LANG : "fr";
      // Première installation : un dossier sans agence cochée arrive replié (la liste
      // montre d'abord ce qui sert) ; ensuite, chacun reste comme l'utilisateur l'a laissé.
      const ticked = (id) => AGENCIES.some((a) => a.folder === id && a.defaultChecked !== false);
      folders = FOLDERS.map((f) => ({ id: f.id, name: f.name[lang] || f.name.fr, color: f.color, ...(!seen.size && !ticked(f.id) ? { collapsed: true } : {}) }));
      for (const a of AGENCIES) place(a);
      update[FOLDERS_KEY] = folders;
    } else if (seen.size && !stored.length && !update[STORAGE_KEYS.order]) {
      // Il a ses dossiers mais n'a jamais réordonné : on fige l'ordre d'avant
      // (le nouvel ordre de config.js ne doit pas mélanger sa liste).
      update[STORAGE_KEYS.order] = LEGACY_ORDER.filter((id) => AGENCIES.some((a) => a.id === id));
    }
    update[FOLDERS_DONE_KEY] = true;
  } else {
    // Dossier livré arrivé avec cette version (jamais vu, donc jamais supprimé par
    // l'utilisateur) : créé avec ses nouvelles agences, à sa place dans l'ordre livré ;
    // s'il a déjà un dossier du même nom, ses nouvelles agences y vont.
    const lang = typeof LANG === "string" ? LANG : "fr";
    // Nom comparé sans casse, accents ni pluriels : « Service Presse » = « Services presse ».
    const norm = (s) => foldMarks(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => w.replace(/s$/, "")).join(" ");
    const sameName = new Map(); // dossier livré → dossier de l'utilisateur du même nom
    for (const f of FOLDERS) {
      if (knownFolders.includes(f.id) || folders.some((x) => x.id === f.id)) continue;
      if (!fresh.some((a) => a.folder === f.id)) continue;
      const names = Object.values(f.name).map(norm);
      const mine = folders.find((x) => names.includes(norm(x.name)));
      if (mine) { sameName.set(f.id, mine.id); continue; }
      const before = FOLDERS.slice(0, FOLDERS.indexOf(f)).map((x) => x.id).reverse().find((id) => folders.some((x) => x.id === id));
      const at = before ? folders.findIndex((x) => x.id === before) + 1 : folders.length;
      folders = folders.slice(0, at).concat({ id: f.id, name: f.name[lang] || f.name.fr, color: f.color }, folders.slice(at));
      update[FOLDERS_KEY] = folders;
    }
    // Mises à jour suivantes : une nouvelle agence livrée va dans son dossier
    // s'il existe encore chez l'utilisateur (même renommé) ; sinon, hors dossier.
    for (const a of fresh) {
      if (removed.has(a.id) && !twinOf.has(a.id)) continue;
      if (sameName.has(a.folder)) { const id = twinOf.get(a.id) || a.id; if (!folderOf[id]) folderOf[id] = sameName.get(a.folder); }
      else place(a);
    }
  }
  update[SEEN_FOLDERS_KEY] = FOLDERS.map((f) => f.id);
  if (!data[FOLDERS_DONE_KEY] || fresh.length) update[FOLDER_OF_KEY] = folderOf;
  // Pastille « Nouveau » sur les agences arrivées avec une mise à jour (pas à
  // la première installation, où tout est nouveau), pour quelques ouvertures.
  const arrived = seen.size ? fresh.filter((a) => !removed.has(a.id) && !adopted.has(a.id)) : [];
  if (arrived.length) {
    const marks = data[NEW_KEY] && typeof data[NEW_KEY] === "object" ? { ...data[NEW_KEY] } : {};
    for (const a of arrived) marks[a.id] = NEW_OPENS;
    update[NEW_KEY] = marks;
  }
  await chrome.storage.local.set(update);
}

// Adresse ramenée à l'essentiel pour comparer deux agences : « www. » ignoré,
// paramètres triés, la valeur qui contient les mots-clés remplacée par « * »
// (getty…/image?family=editorial&phrase={q} ≠ getty…/image?family=creative&phrase={q}).
function siteOf(url, options) {
  try {
    const u = new URL(applyOptions(url, options).replace(/\{(q|q:slug|payload)\}/g, "tpkw"));
    const norm = (params) => [...params].map(([k, v]) => `${k.toLowerCase()}=${v.includes("tpkw") ? "*" : v}`).sort().join("&");
    const hash = u.hash.replace(/tpkw/g, "*");
    return {
      host: u.hostname.toLowerCase().replace(/^www\./, ""),
      key: [u.pathname.replace(/tpkw/g, "*").replace(/\/+$/, "").toLowerCase(), norm(u.searchParams), hash].join("|")
    };
  } catch (_) { return null; }
}
// Même agence ? Même site, et même adresse (paramètres compris) ou même nom.
// Dans le doute, non : un doublon visible vaut mieux qu'une agence mise de côté à tort.
// Plus souple, pour une agence livrée par une mise à jour : même marque (« google.fr » et
// « google.com », « imgdata.baidu.com » et « image.baidu.com ») et même nom, sans casse,
// accents, pluriels, drapeaux ni précision entre parenthèses (« Qwant Image 🇫🇷 » = « Qwant Images (FR) »).
function sameAgencyBrand(builtin, custom, options) {
  const brand = (url) => { const h = hostOf(url, options); return h ? siteOfHost(h).split(".")[0] : null; };
  const name = (s) => foldMarks(String(s || "").replace(/\([^)]*\)/g, " ")).toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean).map((w) => w.replace(/s$/, "")).join(" ");
  const b = brand(builtin.url);
  return Boolean(b) && b === brand(custom.url) && Boolean(name(builtin.name)) && name(builtin.name) === name(custom.name);
}
function sameAgencySite(builtin, custom, options) {
  const a = siteOf(builtin.url, options), b = siteOf(custom.url, options);
  if (!a || !b || a.host !== b.host) return false;
  return a.key === b.key || String(builtin.name).trim().toLowerCase() === String(custom.name || "").trim().toLowerCase();
}

/* ---------- Fichier de configuration (export / import) ---------- */
/*
 * Format JSON versionné, pour sauvegarder la configuration hors de
 * l'extension ou la partager entre collègues :
 *   { format: "tabulapix-config", formatVersion, minReaderVersion,
 *     exportedAt, app, settings: { language, options, tabGroups?, undoSeconds? },
 *     folders: [ { id, name, color?, collapsed?, hidden? } ], // dossiers d'agences
 *     selections: [ { id, name, agencies: [ids], hidden? } ], // sélections enregistrées (format 6 ; hidden : format 7)
 *     agencies: [ … dans l'ordre de la liste … ],
 *     removedBuiltins: [ … agences fournies supprimées … ] }
 * Chaque agence : { id, builtin, name, checked, hidden, folder? } et, si
 * elle est ajoutée ou modifiée, url / payload / encode / fill / login
 * (page de connexion ; false = celle de l'agence fournie retirée).
 * La dernière recherche n'est jamais exportée.
 *
 * Compatibilité entre versions :
 * - une version ne fait qu'AJOUTER des champs facultatifs, jamais changer le
 *   sens d'un champ existant (formatVersion augmente) ; une version plus
 *   ancienne lit donc un fichier plus récent en ignorant ce qu'elle ne
 *   connaît pas, et une version plus récente lit les anciens fichiers en
 *   donnant leur valeur par défaut aux champs absents ;
 * - seul un changement incompatible (à éviter) augmenterait
 *   minReaderVersion : un lecteur plus ancien refuse alors le fichier ;
 * - les dossiers sont conservés tels quels même par une version qui ne les
 *   affiche pas encore, pour ne rien perdre lors des échanges.
 * L'état coché d'un dossier n'est pas enregistré : il se déduit de ses
 * agences (toutes cochées, aucune, ou certaines = à moitié coché).
 *
 * Export partiel (format 8) : contains liste les parties du fichier
 * (EXPORT_PARTS). Une partie absente n'est jamais importée : sans
 * « agencies », les agences ne sont que celles fournies, réduites à
 * { id, builtin, folder? } pour ranger les dossiers et relire les
 * sélections. Un fichier partiel exige un lecteur qui comprend contains
 * (minReaderVersion 2) ; un fichier complet reste lisible par tous.
 *
 * Carnet de photographes (format 9, facultatif) : file.carnet = { envelope, enabled, tiles,
 * lockMinutes, unit },
 * l'enveloppe chiffrée telle qu'elle est enregistrée (jamais les fiches en clair ni la phrase
 * secrète), avec l'activation et le serveur de cartes ; "carnet" figure alors dans contains.
 * Un lecteur plus ancien l'ignore. Les codes de partage ne le portent jamais.
 */
const CONFIG_FORMAT = "tabulapix-config";
const CONFIG_FORMAT_VERSION = 9; // version du format écrit par cette extension (2 : dossiers repliés ; 3 : dossiers masqués ; 4 : page de connexion ; 5 : groupes d'onglets ; 6 : sélections ; 7 : sélections masquées ; 8 : contenu choisi, contains ; 9 : carnet chiffré)
const CONFIG_READER_VERSION = 2; // plus haut minReaderVersion que cette extension sait lire (2 : fichier partiel, contains)
// Parties d'un fichier, dans l'ordre affiché partout (export, import, rédaction) : Agences, Dossiers, Sélections, puis le
// carnet (fiches) s'il y est, et les Réglages, personnels, en dernier (PART_ORDER).
const EXPORT_PARTS = ["agencies", "folders", "selections", "settings"];
const PART_ORDER = ["agencies", "folders", "selections", "carnet", "settings"];
const byPartOrder = (a, b) => PART_ORDER.indexOf(a) - PART_ORDER.indexOf(b);
const EXPORT_PARTS_KEY = "exportParts"; // dernier choix fait à l'export
const CARNET_PART = "carnet"; // partie facultative : le carnet de photographes, chiffré (seulement s'il existe)
const CONFIG_MAX_BYTES = 1024 * 1024; // code de partage
const CONFIG_FILE_MAX_BYTES = 10 * 1024 * 1024; // fichier de configuration : chrome.storage.local tient 10 Mo en tout
// Fichier choisi (configuration, carnet) : { data } (JSON lu), ou { error: "size" | "json" }. Taille vérifiée avant
// la lecture : un fichier énorme ne fige pas la page.
async function readJsonFile(file) {
  if (file.size > CONFIG_FILE_MAX_BYTES) return { error: "size" };
  try { return { data: JSON.parse(await file.text()) }; } catch (_) { return { error: "json" }; }
}
// Liste de noms raccourcie : les `max` premiers, séparés par des virgules, puis tail(nombre restant) s'il en reste
// (chaque liste garde sa façon de dire la suite).
const shortList = (names, max, tail) => names.slice(0, max).join(", ") + (names.length > max ? tail(names.length - max) : "");
// Noms cités dans un aperçu ou un bilan (fenêtre et carnet) : une seule règle, trois noms puis « et n autres ».
const NAMES_SHOWN = 3;
const nameList = (names) => shortList(names, NAMES_SHOWN, (rest) => " " + tn("names.more", rest, { n: rest }));
// Date d'un jour, la même partout (fenêtre, carnet, page Rédaction) : « 29 déc. », « Dec 29 » ; l'année s'ajoute quand
// ce n'est pas l'année en cours : « 3 janv. 2026 », « Jan 3, 2026 ». "" si la valeur n'est pas une date.
function formatDay(v, now = Date.now()) {
  const d = new Date(v);
  if (v == null || v === "" || isNaN(d)) return "";
  const opts = { day: "numeric", month: "short" };
  if (d.getFullYear() !== new Date(now).getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString(LANG === "fr" ? "fr-FR" : "en-US", opts);
}
// Nom daté d'un fichier exporté : « tabulapix-config-AAAA-MM-JJ.json », « tabulapix-carnet-… ».
const datedName = (kind) => `tabulapix-${kind}-${new Date().toISOString().slice(0, 10)}.json`;
// Téléchargement d'un texte (aucun envoi nulle part).
function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
// Copie dans le presse-papiers : vrai si c'est fait. timeout (ms) : sans réponse dans ce délai, compté comme un refus.
async function copyText(text, { timeout = 0 } = {}) {
  try {
    const write = navigator.clipboard.writeText(text);
    await (timeout ? Promise.race([write, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), timeout))]) : write);
    return true;
  } catch (_) { return false; }
}
const CARNET_ENVELOPE_MAX_B64 = 8 * 1024 * 1024; // données chiffrées d'un carnet importé (base64) : au-delà, l'écriture échouerait
const CONFIG_FORMAT_VERSION_BASE = 8; // format écrit sans carnet : lisible tel quel par les versions publiées

// Enveloppe du carnet : vérifie sa forme seulement, sans la déchiffrer (version, dérivation, chiffrement,
// longueurs du sel et du vecteur, plafonds de la dérivation). v1 : PBKDF2-SHA-256, 2 000 000 itérations au plus ;
// v2 : Argon2id, mémoire m (Kio) de 8 à 131 072, passes t de 1 à 4, une seule voie (p = 1). Plafonds proches de ce
// qu'écrit TabulaPix (65 536 / 3 / 1) : un fichier ou un code reçu ne peut pas imposer un calcul démesuré. Renvoie { salt, iv, data } en octets, ou lève
// Error("bad-envelope"). Sert à la page du carnet (avant de déchiffrer) et à l'import de configuration.
function carnetEnvelopeParts(env) {
  const bad = () => new Error("bad-envelope");
  if (!env || typeof env !== "object" || (env.v !== 1 && env.v !== 2)) throw bad();
  const { kdf, cipher } = env;
  if (!kdf || !cipher || typeof kdf !== "object" || typeof cipher !== "object" || cipher.name !== "AES-GCM") throw bad();
  const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  if (env.v === 1 && (kdf.name !== "PBKDF2" || kdf.hash !== "SHA-256" || !int(kdf.iterations, 1, 2000000))) throw bad();
  if (env.v === 2 && (kdf.name !== "Argon2id" || !int(kdf.p, 1, 1) || !int(kdf.t, 1, 4) || !int(kdf.m, 8 * kdf.p, 131072))) throw bad();
  if (typeof env.data !== "string" || env.data.length > CARNET_ENVELOPE_MAX_B64) throw bad(); // avant atob : trop gros pour le stockage
  const salt = base64ToBytes(kdf.salt), iv = base64ToBytes(cipher.iv), data = base64ToBytes(env.data);
  if (salt.length !== 16 || iv.length !== 12 || data.length < 16) throw bad();
  return { salt, iv, data };
}
// Serveur de cartes autre que celui par défaut : son nom d'hôte (pour le dire), sinon "".
function carnetTilesHost(url) {
  if (typeof url !== "string" || !url || url === CARNET_TILES_DEFAULT) return "";
  try { return new URL(url.replace(/\{[^}]*\}/g, "a")).hostname; } catch (_) { return ""; }
}
// Copie propre d'une enveloppe valable (seulement ses champs connus), ou null.
function cleanCarnetEnvelope(env) {
  try { carnetEnvelopeParts(env); } catch (_) { return null; }
  const kdf = env.v === 1 ? { name: "PBKDF2", hash: "SHA-256", iterations: env.kdf.iterations, salt: env.kdf.salt }
    : { name: "Argon2id", m: env.kdf.m, t: env.kdf.t, p: env.kdf.p, salt: env.kdf.salt };
  return { v: env.v, kdf, cipher: { name: "AES-GCM", iv: env.cipher.iv }, data: env.data };
}
// Carnet de la rédaction : ses fiches (source "redaction"), la clé de lecture (meta.redaction) et, chez l'admin, les
// secrets de la rédaction (meta.admin : clé privée, clé de lecture, carnet de la rédaction) vivent dans les données
// chiffrées du carnet, mais ne partent jamais dans un export ou une sauvegarde. Le carnet qui en contient porte
// `redaction: true` dans son enveloppe enregistrée (rien d'autre n'est dit en clair) : l'export sait alors qu'il doit
// la déchiffrer pour les retirer.
const CARNET_REDACTION_SOURCE = "redaction";
// Contenu déchiffré du carnet → ce qui peut en sortir : les fiches personnelles seules, sans métadonnées (ni
// meta.redaction ni meta.admin).
function carnetPersonalOnly(data) {
  const people = data && Array.isArray(data.people) ? data.people : [];
  return { people: people.filter((p) => !(p && p.source === CARNET_REDACTION_SOURCE)) };
}
// Clé de la session du carnet ouvert (chrome.storage.session, écrite par carnet-store.js), si elle est encore valable
// et tirée de cette enveloppe (même sel, mêmes réglages d'Argon2id) : une CryptoKey AES-GCM pour `usages`, sinon null
// (carnet verrouillé, délai « à la fermeture de l'onglet » sans clé de session, autre carnet).
async function carnetSessionCryptoKey(env, usages = ["decrypt"]) {
  let st;
  try { st = (await chrome.storage.session.get("carnetSessionKey")).carnetSessionKey; } catch (_) { return null; }
  if (!st || !(st.exp > Date.now()) || !env || env.v !== 2 || !env.kdf) return null;
  if (env.kdf.salt !== st.salt || env.kdf.m !== st.m || env.kdf.t !== st.t || env.kdf.p !== st.p) return null;
  let raw;
  try { raw = base64ToBytes(st.k); } catch (_) { return null; }
  try { return raw.length === 32 ? await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, usages) : null; } catch (_) { return null; } finally { raw.fill(0); }
}
// Enveloppe enregistrée → enveloppe exportable, qui s'ouvre toujours avec la phrase du carnet (même sel, même clé,
// iv neuf). Sans fiches de la rédaction : telle quelle. Sinon déchiffrée en mémoire avec la clé de la session du carnet
// ouvert et re-scellée sans elles. Sans clé de session : Error("carnet-locked"), rien n'est exporté (l'appelant demande
// alors la phrase du carnet, popup-backup.js) ; clé qui n'ouvre pas l'enveloppe : Error("carnet-unreadable").
async function carnetExportEnvelope(env) {
  if (!env || env.redaction !== true) return env;
  const key = await carnetSessionCryptoKey(env, ["encrypt", "decrypt"]);
  if (!key) throw new Error("carnet-locked");
  const { iv, data } = carnetEnvelopeParts(env);
  let plain;
  try { plain = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data))); } catch (_) { throw new Error("carnet-unreadable"); }
  const iv2 = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv2 }, key, new TextEncoder().encode(JSON.stringify(carnetPersonalOnly(plain)))));
  return { v: 2, kdf: { name: "Argon2id", m: env.kdf.m, t: env.kdf.t, p: env.kdf.p, salt: env.kdf.salt }, cipher: { name: "AES-GCM", iv: bytesToBase64(iv2) }, data: bytesToBase64(cipher) };
}
// Fichier exporté depuis la page du carnet (kind "tabulapix-carnet") : importable aussi par les Options, comme un
// fichier de configuration qui ne contiendrait que le carnet. L'enveloppe est gardée telle quelle : elle s'ouvre avec
// la phrase de ce fichier. Le serveur de cartes d'ici ne change pas (tiles: undefined), le carnet est activé.
const CARNET_FILE_KIND = "tabulapix-carnet";
const CARNET_PLAIN_KIND = "tabulapix-carnet-plain"; // fiches d'un code en clair, en mémoire seulement (jamais lu d'un fichier)
function parseCarnetFileImport(file) {
  const envelope = cleanCarnetEnvelope(file);
  if (!envelope) return { error: "backup.carnet.fileBad" };
  const r = parseConfigImport({ format: CONFIG_FORMAT, formatVersion: CONFIG_FORMAT_VERSION, minReaderVersion: 2, contains: [CARNET_PART], agencies: [], folders: [], carnet: { envelope, enabled: true } });
  if (r.error || !r.carnet) return { error: "backup.carnet.fileBad" };
  return { ...r, carnet: { ...r.carnet, tiles: undefined }, carnetFile: true };
}
// Effacement définitif (carnet, configuration d'usine avec un carnet) : un mot à taper d'abord, « EFFACER » ou
// "ERASE" selon la langue de l'interface, sans tenir compte de la casse ni des espaces autour.
const eraseWordMatches = (v) => String(v || "").trim().toLowerCase() === t("erase.word").toLowerCase();
// Prépare le champ (vide, consigne dans la langue du moment) ; le bouton reste grisé tant que le mot ne correspond pas.
function armEraseWord(label, input, button) {
  label.textContent = t("erase.word.label", { word: t("erase.word") });
  label.dataset.eraseWord = "1"; // retraduit par applyI18n (changement de langue), avec le mot attendu
  input.value = "";
  button.disabled = true;
  if (!input.dataset.wired) {
    input.dataset.wired = "1";
    input.addEventListener("input", () => { button.disabled = !eraseWordMatches(input.value); });
  }
}
const FOLDERS_KEY = "agencyFolders";     // [ { id, name, color?, collapsed?, hidden? } ]
const FOLDER_OF_KEY = "agencyFolderOf";  // { idAgence: idDossier }
const STORAGE_KEYS = {
  checked: "checkedAgencies", order: "agencyOrder", query: "lastQuery", seen: "seenAgencies"
};

// Dossiers : liste propre (id court, nom de 60 caractères au plus, replié ou non).
// Couleurs proposées pour les dossiers (noms stables, enregistrés tels quels).
const FOLDER_COLORS = ["blue", "teal", "green", "amber", "orange", "red", "pink", "violet", "gray"];

function cleanFolders(list) {
  const out = [], ids = new Set();
  for (const f of Array.isArray(list) ? list.slice(0, 100) : []) {
    if (!f || typeof f !== "object") continue;
    const id = String(f.id || "");
    const name = String(f.name || "").trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(id) || ids.has(id) || !name || name.length > 60) continue;
    ids.add(id);
    const folder = { id, name };
    if (FOLDER_COLORS.includes(f.color)) folder.color = f.color;
    if (f.collapsed === true) folder.collapsed = true;
    if (f.hidden === true) folder.hidden = true;
    out.push(folder);
  }
  return out;
}

// Sélections : liste propre (id court, nom de 40 caractères au plus, unique, au moins
// une agence). known : agences qui existent (les autres sont retirées), facultatif.
function cleanSelections(list, known) {
  const out = [], ids = new Set(), names = new Set();
  for (const s of Array.isArray(list) ? list.slice(0, MAX_SELECTIONS) : []) {
    if (!s || typeof s !== "object") continue;
    const id = String(s.id || "");
    const name = String(s.name || "").trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(id) || ids.has(id) || !name || name.length > 40 || names.has(name.toLowerCase())) continue;
    const agencies = [...new Set((Array.isArray(s.agencies) ? s.agencies : []).map(String))]
      .filter((a) => a && a.length <= 60 && (!known || known.has(a))).slice(0, 200);
    if (!agencies.length) continue;
    ids.add(id);
    names.add(name.toLowerCase());
    out.push(s.hidden === true ? { id, name, agencies, hidden: true } : { id, name, agencies });
  }
  return out;
}
const newSelectionId = () => "s-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// parts : EXPORT_PARTS, et CARNET_PART pour le carnet chiffré (pris seulement s'il existe et que son enveloppe est saine).
// carnetEnvelope : une autre enveloppe du carnet (re-scellée avec une autre phrase), à la place de celle enregistrée.
async function buildConfigExport(parts = [...EXPORT_PARTS, CARNET_PART], { carnetEnvelope = null } = {}) {
  const want = new Set(EXPORT_PARTS.filter((p) => parts.includes(p)));
  const data = await chrome.storage.local.get({
    [CARNET_KEY]: null, [CARNET_ON_KEY]: false, [CARNET_TILES_KEY]: null, [CARNET_LOCK_KEY]: null, [CARNET_UNIT_KEY]: null,
    [STORAGE_KEYS.checked]: null, [STORAGE_KEYS.order]: [], [CUSTOM_KEY]: [], [OVERRIDES_KEY]: {},
    [HIDDEN_KEY]: [], [REMOVED_KEY]: [], [OPTIONS_KEY]: {}, [LANG_KEY]: "auto",
    [FOLDERS_KEY]: [], [FOLDER_OF_KEY]: {}, [TAB_GROUPS_KEY]: {}, [SELECTIONS_KEY]: [], [UNDO_DELAY_KEY]: UNDO_DEFAULT
  });
  const folders = cleanFolders(data[FOLDERS_KEY]);
  const folderIds = new Set(folders.map((f) => f.id));
  const folderOf = data[FOLDER_OF_KEY] && typeof data[FOLDER_OF_KEY] === "object" ? data[FOLDER_OF_KEY] : {};
  const removed = new Set(Array.isArray(data[REMOVED_KEY]) ? data[REMOVED_KEY] : []);
  const custom = (Array.isArray(data[CUSTOM_KEY]) ? data[CUSTOM_KEY] : []).map(cleanCustomAgency).filter(Boolean);
  const checked = new Set(Array.isArray(data[STORAGE_KEYS.checked])
    ? data[STORAGE_KEYS.checked] : AGENCIES.filter((a) => a.defaultChecked !== false).map((a) => a.id));
  const hidden = new Set(Array.isArray(data[HIDDEN_KEY]) ? data[HIDDEN_KEY] : []);
  const overrides = data[OVERRIDES_KEY] && typeof data[OVERRIDES_KEY] === "object" ? data[OVERRIDES_KEY] : {};

  // Ordre : celui de l'utilisateur, puis les agences qu'il ne contient pas.
  const all = AGENCIES.filter((a) => !removed.has(a.id)).map((a) => ({ a, builtin: true }))
    .concat(custom.map((a) => ({ a, builtin: false })));
  const byId = new Map(all.map((x) => [x.a.id, x]));
  const order = [];
  for (const id of Array.isArray(data[STORAGE_KEYS.order]) ? data[STORAGE_KEYS.order] : []) if (byId.has(id) && !order.includes(id)) order.push(id);
  for (const x of all) if (!order.includes(x.a.id)) order.push(x.a.id);

  // Sans « agences » : les agences fournies seulement, sans leurs réglages ni
  // leurs cases (de quoi ranger les dossiers et relire les sélections).
  const bare = want.has("folders") || want.has("selections"); // utiles seulement pour ranger ou relire
  const agencies = order.filter((id) => want.has("agencies") || (bare && byId.get(id).builtin)).map((id) => {
    const { a, builtin } = byId.get(id);
    const entry = want.has("agencies") ? { id, builtin, name: a.name, checked: checked.has(id), hidden: hidden.has(id) } : { id, builtin };
    if (want.has("folders") && folderIds.has(folderOf[id])) entry.folder = folderOf[id];
    if (!want.has("agencies")) return entry;
    const src = builtin ? overrides[id] : a;
    if (builtin && src && typeof src === "object") {
      for (const k of ["name", "url", "payload", "encode", "fill", "login", "ascii"]) if (src[k] !== undefined) entry[k] = src[k];
    } else if (!builtin) {
      for (const k of ["url", "payload", "encode", "fill", "login", "ascii"]) if (a[k] !== undefined) entry[k] = a[k];
    }
    return entry;
  });
  const kept = new Set(agencies.map((e) => e.id));
  const file = {
    format: CONFIG_FORMAT,
    formatVersion: CONFIG_FORMAT_VERSION,
    minReaderVersion: want.size === EXPORT_PARTS.length ? 1 : 2, // complet : lisible par toutes les versions
    contains: [...want],
    exportedAt: new Date().toISOString(),
    app: { name: "TabulaPix", version: chrome.runtime.getManifest().version }
  };
  if (want.has("settings")) file.settings = { language: data[LANG_KEY], options: data[OPTIONS_KEY] || {}, tabGroups: await exportedTabGroups(data[TAB_GROUPS_KEY]), undoSeconds: undoDelay(data[UNDO_DELAY_KEY]) };
  file.folders = want.has("folders") ? folders : [];
  file.agencies = agencies;
  if (want.has("selections")) file.selections = cleanSelections(data[SELECTIONS_KEY], kept);
  file.removedBuiltins = want.has("agencies") ? AGENCIES.filter((a) => removed.has(a.id)).map((a) => a.id) : [];
  // Carnet : l'enveloppe chiffrée (telle qu'enregistrée, ou re-scellée), jamais les fiches en clair ni la phrase secrète,
  // ni les fiches de la rédaction (carnetExportEnvelope ; carnet verrouillé qui en contient : Error("carnet-locked")).
  const envelope = parts.includes(CARNET_PART) ? cleanCarnetEnvelope(carnetEnvelope || await carnetExportEnvelope(data[CARNET_KEY])) : null;
  if (envelope) {
    file.contains.push(CARNET_PART);
    file.carnet = { envelope, enabled: data[CARNET_ON_KEY] === true, ...(typeof data[CARNET_TILES_KEY] === "string" && data[CARNET_TILES_KEY] ? { tiles: data[CARNET_TILES_KEY] } : {}), lockMinutes: carnetLockMinutes(data[CARNET_LOCK_KEY]), unit: carnetUnit(data[CARNET_UNIT_KEY]) };
  }
  // Format 9 seulement avec le carnet : sans lui, le fichier reste au format 8 des versions publiées.
  file.formatVersion = file.carnet ? CONFIG_FORMAT_VERSION : CONFIG_FORMAT_VERSION_BASE;
  return file;
}

// Vérifie un fichier importé (il peut venir d'un collègue : rien n'est pris
// tel quel) et le traduit en valeurs à enregistrer.
// Renvoie { storage, summary, hosts } ou { error }.
// Fichier venu d'ailleurs : toute valeur piégée qui ferait échouer la lecture (objet à la
// place d'un texte…) donne « fichier non reconnu », jamais une erreur non gérée.
function parseConfigImport(file) {
  try { return readConfigImport(file); } catch (_) { return { error: "backup.err.format" }; }
}
function readConfigImport(file) {
  if (!file || typeof file !== "object" || file.format !== CONFIG_FORMAT || !Array.isArray(file.agencies)) {
    return { error: "backup.err.format" };
  }
  // Versions : un fichier plus récent est lu en ignorant ce qui est inconnu,
  // sauf s'il exige un lecteur plus récent (minReaderVersion).
  const formatVersion = file.formatVersion === undefined ? 1 : file.formatVersion;
  if (!Number.isInteger(formatVersion) || formatVersion < 1) return { error: "backup.err.format" };
  const minReader = file.minReaderVersion === undefined ? 1 : file.minReaderVersion;
  if (!Number.isInteger(minReader) || minReader < 1) return { error: "backup.err.format" };
  if (minReader > CONFIG_READER_VERSION) return { error: "backup.err.newer" };
  const newer = formatVersion > CONFIG_FORMAT_VERSION;
  // Fichier partiel (format 8) : seules les parties listées sont importables.
  const contains = Array.isArray(file.contains) ? EXPORT_PARTS.filter((p) => file.contains.includes(p)) : null;

  // Réglages
  const settings = file.settings && typeof file.settings === "object" ? file.settings : {};
  const options = {};
  const rawOptions = settings.options && typeof settings.options === "object" ? settings.options : {};
  for (const o of OPTIONS) {
    const v = String(rawOptions[o.id] ?? "").trim();
    if (v && new RegExp(o.pattern).test(v)) options[o.id] = v;
  }
  const lang = ["auto", ...LANGS].includes(settings.language) ? settings.language : "auto";
  // Groupes d'onglets (format 5) : absent d'un fichier plus ancien.
  const tg = settings.tabGroups && typeof settings.tabGroups === "object" ? settings.tabGroups : null;
  const tabGroups = tg ? { enabled: tg.enabled === true, collapsed: tg.collapsed === true } : null;
  // Délai d'annulation : absent d'un fichier plus ancien, ou valeur inconnue → ignoré.
  const undoSeconds = UNDO_DELAYS.includes(settings.undoSeconds) ? settings.undoSeconds : null;

  // Agences
  const builtinById = new Map(AGENCIES.map((a) => [a.id, a]));
  const removed = new Set((Array.isArray(file.removedBuiltins) ? file.removedBuiltins : []).filter((id) => builtinById.has(id)));
  const order = [], checked = [], hidden = [], custom = [], overrides = {}, seen = new Set(removed);
  const folders = cleanFolders(file.folders);
  const folderIds = new Set(folders.map((f) => f.id));
  const folderOf = {};
  let skipped = 0, unknown = 0;
  const renamed = new Map(); // id d'agence ajoutée dans le fichier → id gardé ici
  for (const e of file.agencies.slice(0, 200)) {
    if (!e || typeof e !== "object") { skipped++; continue; }
    if (e.builtin === true) {
      const original = builtinById.get(e.id);
      if (!original) { unknown++; continue; } // agence fournie par une autre version
      if (removed.has(e.id) || order.includes(e.id)) { skipped++; continue; }
      seen.add(e.id);
      const hasOverride = ["name", "url", "payload", "encode", "fill", "login", "ascii"].some((k) => e[k] !== undefined)
        && (e.name !== original.name || e.url !== undefined || e.fill !== undefined || e.login !== undefined || (typeof e.ascii === "boolean" && e.ascii !== Boolean(original.ascii)));
      if (hasOverride) {
        const ov = { url: e.url !== undefined ? e.url : original.url };
        if (e.payload !== undefined) { ov.payload = e.payload; ov.encode = e.encode; }
        else if (e.url === undefined && original.payload !== undefined) { ov.payload = original.payload; ov.encode = original.encode; }
        if (e.fill === false && original.fill) ov.fill = false; // passée en « adresse de recherche »
        else if (e.fill && typeof e.fill === "object") { const f = cleanFill(e.fill); if (f) { delete f.delay; ov.fill = f; } }
        const name = String(e.name || "").trim();
        if (name && name !== original.name && name.length <= 40) ov.name = name;
        if (e.login === false && original.login) ov.login = false; // page de connexion livrée retirée
        else { const login = cleanLogin(e.login, null, {}); if (login && login !== original.login) ov.login = login; }
        if (typeof e.ascii === "boolean" && e.ascii !== Boolean(original.ascii)) ov.ascii = e.ascii; // sans accents : seulement l'écart
        const applied = applyOverride(original, ov, options);
        if (applied.modified) {
          const { spec } = checkSpec({ ...ov, ascii: undefined }, { allowOptions: true });
          overrides[e.id] = { ...spec, ...(ov.fill !== undefined ? { fill: ov.fill } : {}), ...(ov.name ? { name: ov.name } : {}), ...(ov.login !== undefined ? { login: ov.login } : {}), ...(ov.ascii !== undefined ? { ascii: ov.ascii } : {}) };
        }
      }
    } else {
      if (custom.length >= MAX_CUSTOM) { skipped++; continue; }
      let id = String(e.id || "");
      const taken = order.includes(id); // id déjà pris par une agence plus haut dans le fichier
      if (!/^custom-[a-z0-9]{4,20}$/.test(id) || taken) {
        id = "custom-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      }
      const agency = cleanCustomAgency({ ...e, id });
      if (!agency) { skipped++; continue; }
      const { custom: _c, ...stored } = agency;
      custom.push(stored);
      if (e.id !== id && !taken && !renamed.has(String(e.id))) renamed.set(String(e.id), id); // les sélections suivent l'agence renommée
      e.id = id;
    }
    order.push(e.id);
    if (e.checked === true) checked.push(e.id);
    if (e.hidden === true) hidden.push(e.id);
    if (folderIds.has(e.folder)) folderOf[e.id] = e.folder;
  }

  // Aucune agence utilisable : on ne remplace pas la configuration par du vide.
  if (!order.length && (!contains || contains.includes("agencies"))) return { error: "backup.err.empty" };

  // Sites dont il faudra accorder l'autorisation : agences qui remplissent un
  // champ (ajoutées, ou fournies déplacées sur un autre site ; Chrome ne
  // redemande rien pour les sites déjà autorisés par le manifeste).
  const fillHosts = custom.filter((a) => a.fill).map((a) => hostOf(a.url, {}))
    .concat(Object.values(overrides).filter((ov) => ov.fill && typeof ov.fill === "object").map((ov) => hostOf(ov.url, options)));
  const hosts = [...new Set(fillHosts.filter(Boolean))];
  // Sélections (format 6) : absentes d'un fichier plus ancien.
  const selections = Array.isArray(file.selections)
    ? cleanSelections(file.selections.map((s) => (s && typeof s === "object" && Array.isArray(s.agencies)
      ? { ...s, agencies: s.agencies.map((id) => renamed.get(String(id)) || id) } : s)), new Set(order))
    : null;
  // Carnet chiffré (format 9) : forme vérifiée sans déchiffrer ; abîmé, il est écarté et dit, le reste s'importe.
  // Trop volumineux pour le stockage de Chrome (CARNET_ENVELOPE_MAX_B64) : dit à part (« trop volumineux »).
  let carnet = null, carnetBad = false, carnetBig = false;
  if (file.carnet !== undefined) {
    const c = file.carnet && typeof file.carnet === "object" ? file.carnet : {};
    const envelope = cleanCarnetEnvelope(c.envelope);
    const data = c.envelope && typeof c.envelope === "object" ? c.envelope.data : null;
    if (!envelope && typeof data === "string" && data.length > CARNET_ENVELOPE_MAX_B64) carnetBig = true;
    else if (!envelope) carnetBad = true;
    else carnet = { envelope, enabled: c.enabled === true, tiles: typeof c.tiles === "string" && c.tiles && !carnetTilesError(c.tiles) ? c.tiles : null,
      lockMinutes: CARNET_LOCK_CHOICES.includes(c.lockMinutes) ? c.lockMinutes : null, unit: CARNET_UNIT_CHOICES.includes(c.unit) ? c.unit : null }; // null : absent ou inconnu, le réglage d'ici reste
  }
  return {
    carnet,
    storage: {
      [STORAGE_KEYS.checked]: checked, [STORAGE_KEYS.order]: order, [HIDDEN_KEY]: hidden,
      [REMOVED_KEY]: [...removed], [CUSTOM_KEY]: custom, [OVERRIDES_KEY]: overrides,
      [OPTIONS_KEY]: options, [LANG_KEY]: lang, [STORAGE_KEYS.seen]: [...seen],
      [FOLDERS_KEY]: folders, [FOLDER_OF_KEY]: folderOf, ...(tabGroups ? { [TAB_GROUPS_KEY]: tabGroups } : {}),
      ...(undoSeconds ? { [UNDO_DELAY_KEY]: undoSeconds } : {}),
      ...(selections ? { [SELECTIONS_KEY]: selections } : {})
    },
    // Retirées « pour de vrai » : sans compter les doublons d'une agence ajoutée du fichier.
    contains,
    summary: { agencies: order.length, custom: custom.length, folders: folders.length, removed: AGENCIES.filter((a) => removed.has(a.id) && !custom.some((c) => sameAgencySite(a, c, options))).length, modified: Object.keys(overrides).length, checked: checked.length, hidden: hidden.length, skipped, unknown, newer, carnetBad, carnetBig },
    hosts
  };
}

// Option « groupes d'onglets » telle qu'elle s'applique : sans l'autorisation
// de Chrome, elle est sans effet, donc exportée désactivée.
async function exportedTabGroups(pref) {
  const p = pref && typeof pref === "object" ? pref : {};
  let granted = false;
  try { granted = await chrome.permissions.contains(TAB_GROUPS_PERMISSION); } catch (_) { /* rien */ }
  return { enabled: p.enabled === true && granted, collapsed: p.collapsed === true };
}

/* ---------- Import choisi : quoi, et comment ---------- */
/*
 * L'utilisateur choisit ce qu'il importe (parts) et comment (mode) :
 *   parts : agencies (agences ajoutées, modifications et suppressions des
 *           agences fournies, ordre, cases cochées et agences masquées),
 *           selections (sélections enregistrées), folders (dossiers, couleurs,
 *           rangement), settings (langue, options, groupes d'onglets) ;
 *           une partie absente du fichier (contains) n'est jamais prise ;
 *   mode  : "replace" — chaque partie choisie remplace la sienne, le reste
 *           ne change pas ; "add" — seul ce qui manque est ajouté (agences
 *           ajoutées, agences fournies supprimées chez l'utilisateur, dossiers),
 *           rien n'est retiré ni modifié ;
 *   settings : réglages remplacés (IMPORT_SETTINGS), tous par défaut.
 * current : valeurs actuelles (chrome.storage.local) ; parsed : résultat de
 * parseConfigImport. Renvoie { storage (valeurs à écrire), hosts (sites à
 * autoriser), report }.
 */
const IMPORT_PARTS = EXPORT_PARTS;
const IMPORT_ADD_PARTS = ["agencies", "folders", "selections"]; // parties qui ont un sens en mode « ajouter »
// Cochées d'emblée en mode « ajouter » : les sélections du fichier seulement si on le demande.
const IMPORT_ADD_DEFAULT = ["agencies", "folders"];
// Réglages qu'on peut remplacer un par un : langue, chaque option, groupes d'onglets.
const IMPORT_SETTINGS = ["language", ...OPTIONS.map((o) => "opt:" + o.id), "tabGroups", "undoSeconds"];

function mergeConfigImport(current, parsed, { mode, parts, settings = IMPORT_SETTINGS }) {
  const F = parsed.storage;
  const want = new Set((parts || []).filter((p) => (mode === "add" ? IMPORT_ADD_PARTS : IMPORT_PARTS).includes(p)
    && (!parsed.contains || parsed.contains.includes(p))));
  const arr = (v) => (Array.isArray(v) ? v : []);
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const options = obj(current[OPTIONS_KEY]);

  // État actuel
  let custom = arr(current[CUSTOM_KEY]).map(cleanCustomAgency).filter(Boolean).map(({ custom: _c, ...a }) => a);
  let overrides = obj(current[OVERRIDES_KEY]);
  let removed = arr(current[REMOVED_KEY]);
  let seen = arr(current[STORAGE_KEYS.seen]);
  let checked = Array.isArray(current[STORAGE_KEYS.checked]) ? current[STORAGE_KEYS.checked]
    : AGENCIES.filter((a) => a.defaultChecked !== false).map((a) => a.id); // jamais enregistré : cases livrées
  let hidden = arr(current[HIDDEN_KEY]);
  let folders = cleanFolders(current[FOLDERS_KEY]);
  let folderOf = { ...obj(current[FOLDER_OF_KEY]) };
  let selections = cleanSelections(current[SELECTIONS_KEY]);
  const idsOf = (rem, cus) => AGENCIES.filter((a) => !rem.includes(a.id)).map((a) => a.id).concat(cus.map((a) => a.id));
  const before = new Set(idsOf(removed, custom));
  // Ordre affiché : celui de l'utilisateur, puis les agences qu'il ne contient pas.
  const stored = arr(current[STORAGE_KEYS.order]);
  let order = stored.filter((id) => before.has(id));
  for (const id of before) if (!order.includes(id)) order.push(id);

  const out = { [FOLDERS_DONE_KEY]: true };
  const report = { mode, parts: [...want], agenciesAdded: 0, restored: 0, present: 0, dupes: 0, full: 0, foldersAdded: 0, foldersPresent: 0, filed: 0, added: [], taken: [], refused: [], folderNames: [], selectionNames: [], selectionsPresent: 0, selectionsSkipped: 0, skippedNames: [] };
  // Code de partage ou fichier : les réglages d'une agence fournie ne sont repris que
  // sur son propre site (jamais « Reuters » envoyé vers un autre site sous son nom).
  // Exception : l'utilisateur l'a déjà déplacée sur ce site-là (sa propre sauvegarde).
  const siteOfOverride = (ov) => { const { spec } = checkSpec(ov || {}, { allowOptions: true }); return spec ? hostOf(spec.url, options) : null; };
  const otherSite = (a, ov) => {
    const h = siteOfOverride(ov);
    return h && !sameSiteHost(h, hostOf(a.url, options)) ? h : null;
  };
  const mineOv = obj(current[OVERRIDES_KEY]);
  // Signalé seulement pour une agence que l'import reprendrait (listée, pas supprimée).
  const fileLists = new Set(arr(F[STORAGE_KEYS.order])), fileDrops = new Set(arr(F[REMOVED_KEY]));
  const fileOv = {};
  for (const [id, ov] of Object.entries(obj(F[OVERRIDES_KEY]))) {
    const a = AGENCIES.find((x) => x.id === id);
    if (!a) continue;
    const elsewhere = otherSite(a, ov);
    if (elsewhere && !sameSiteHost(siteOfOverride(mineOv[id]), elsewhere)) {
      if (want.has("agencies") && fileLists.has(id) && !fileDrops.has(id)) report.refused.push(`${a.name} (${elsewhere})`);
      continue;
    }
    fileOv[id] = ov;
  }
  let hosts = [];
  const fileKnows = new Set(arr(F[STORAGE_KEYS.order]));
  const fileChecked = new Set(arr(F[STORAGE_KEYS.checked]));
  const fileHidden = new Set(arr(F[HIDDEN_KEY]));
  const fileFolderOf = obj(F[FOLDER_OF_KEY]);
  const fileFolders = cleanFolders(F[FOLDERS_KEY]);

  // Dossier du fichier → dossier de l'utilisateur (même id, sinon même nom).
  const norm = (s) => String(s).trim().toLowerCase();
  const folderMap = new Map();
  const matchFolders = () => {
    for (const f of fileFolders) {
      const mine = folders.find((x) => x.id === f.id) || folders.find((x) => norm(x.name) === norm(f.name));
      if (mine) folderMap.set(f.id, mine.id);
    }
  };

  if (mode === "add") {
    matchFolders();
    if (want.has("folders")) {
      const ids = new Set(folders.map((f) => f.id));
      for (const f of fileFolders) {
        if (folderMap.has(f.id)) { report.foldersPresent++; continue; }
        if (folders.length >= MAX_FOLDERS) continue;
        const id = ids.has(f.id) ? newFolderId() : f.id;
        ids.add(id);
        folders.push({ ...f, id });
        folderMap.set(f.id, id);
        report.foldersAdded++;
        report.folderNames.push(f.name);
      }
      // Vos agences hors dossier vont dans le dossier que leur donne le fichier ;
      // celles déjà rangées restent où elles sont.
      const folderIds = new Set(folders.map((f) => f.id));
      for (const id of before) {
        if (folderIds.has(folderOf[id])) continue;
        const target = folderMap.get(fileFolderOf[id]);
        if (target) { folderOf[id] = target; report.filed++; }
      }
    }
    if (want.has("agencies")) {
      // Agences effectives de l'utilisateur, pour reconnaître celles qu'il a déjà.
      const mine = AGENCIES.filter((a) => !removed.includes(a.id)).map((a) => applyOverride(a, overrides[a.id], options)).concat(custom);
      const ids = new Set(before);
      // Agences fournies que le fichier a et que l'utilisateur a supprimées : elles
      // reviennent, avec l'état, le dossier et les réglages qu'elles ont dans le fichier.
      const fileRemoved = new Set(arr(F[REMOVED_KEY]));
      const fileOverrides = fileOv; // sans les agences fournies envoyées sur un autre site
      for (const a of AGENCIES) {
        if (!fileKnows.has(a.id) || fileRemoved.has(a.id)) continue;
        if (!removed.includes(a.id)) {
          // Code de partage : les réglages d'une agence fournie que l'utilisateur
          // n'a pas modifiée sont repris (c'est ce que le collègue voulait transmettre).
          if (parsed.share && fileOverrides[a.id] && !overrides[a.id]) {
            overrides = { ...overrides, [a.id]: fileOverrides[a.id] };
            const effective = applyOverride(a, overrides[a.id], options);
            if (needsSiteAccess(effective)) { const h = hostOf(effective.url, options); if (h) hosts.push(h); }
            report.taken.push(effective.name);
          } else report.present++;
          continue;
        }
        removed = removed.filter((id) => id !== a.id);
        if (fileOverrides[a.id]) overrides = { ...overrides, [a.id]: fileOverrides[a.id] }; // sinon, ses réglages d'origine
        const effective = applyOverride(a, overrides[a.id], options);
        mine.push(effective);
        ids.add(a.id);
        order.push(a.id);
        if (fileChecked.has(a.id)) checked = checked.concat(a.id);
        if (fileHidden.has(a.id)) hidden = hidden.concat(a.id);
        const target = folderMap.get(fileFolderOf[a.id]);
        if (target) folderOf[a.id] = target;
        if (needsSiteAccess(effective)) { const h = hostOf(effective.url, options); if (h) hosts.push(h); }
        report.restored++;
        report.added.push(effective.name);
      }
      for (const f of arr(F[CUSTOM_KEY])) {
        if (mine.some((m) => sameAgencySite(m, f, options))) { report.dupes++; report.present++; continue; }
        if (custom.length >= MAX_CUSTOM) { report.full++; continue; }
        let id = f.id;
        while (ids.has(id)) id = "custom-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        ids.add(id);
        const agency = { ...f, id };
        custom.push(agency);
        mine.push(agency);
        order.push(id);
        if (fileChecked.has(f.id)) checked = checked.concat(id);
        if (fileHidden.has(f.id)) hidden = hidden.concat(id);
        const target = folderMap.get(fileFolderOf[f.id]);
        if (target) folderOf[id] = target;
        if (agency.fill) { const h = hostOf(agency.url, {}); if (h) hosts.push(h); }
        report.agenciesAdded++;
        report.added.push(agency.name);
      }
    }
    // Sélections du fichier qui vous manquent : une sélection du même nom que l'une
    // des vôtres n'est pas touchée ; seules les agences que vous avez y entrent
    // (une agence ajoutée du fichier, même renumérotée, garde sa place).
    if (want.has("selections") && Array.isArray(F[SELECTIONS_KEY])) {
      const finalIds = new Set(idsOf(removed, custom));
      const effective = AGENCIES.filter((a) => !removed.includes(a.id)).map((a) => applyOverride(a, overrides[a.id], options)).concat(custom);
      const mapId = new Map();
      for (const f of arr(F[CUSTOM_KEY])) {
        const m = effective.find((x) => sameAgencySite(x, f, options));
        if (m) mapId.set(f.id, m.id);
      }
      const toMine = (id) => (mapId.has(id) ? mapId.get(id) : AGENCIES.some((a) => a.id === id) ? id : null);
      const names = new Set(selections.map((s) => s.name.toLowerCase()));
      const selIds = new Set(selections.map((s) => s.id));
      for (const s of cleanSelections(F[SELECTIONS_KEY])) {
        if (names.has(s.name.toLowerCase())) { report.selectionsPresent++; continue; }
        const agencies = [...new Set(s.agencies.map(toMine))].filter((id) => id && finalIds.has(id));
        if (!agencies.length || selections.length >= MAX_SELECTIONS) { report.selectionsSkipped++; report.skippedNames.push(s.name); continue; }
        let id = s.id;
        while (selIds.has(id)) id = newSelectionId();
        selIds.add(id);
        names.add(s.name.toLowerCase());
        selections.push({ ...s, id, agencies });
        report.selectionNames.push(s.name);
      }
    }
  } else {
    if (want.has("agencies")) {
      custom = arr(F[CUSTOM_KEY]);
      overrides = { ...fileOv }; // agence fournie envoyée sur un autre site : réglages d'origine
      removed = arr(F[REMOVED_KEY]);
      seen = [...new Set(seen.concat(arr(F[STORAGE_KEYS.seen])))]; // déjà vues ici ou là-bas : pas « nouvelles »
      order = arr(F[STORAGE_KEYS.order]).slice();
      out[NEW_KEY] = {}; // plus de pastille « Nouveau » sur une configuration remplacée
      hosts = parsed.hosts.slice();
    }
    const after = new Set(idsOf(removed, custom));
    for (const id of after) if (!order.includes(id)) order.push(id);
    order = order.filter((id) => after.has(id));
    const arrived = [...after].filter((id) => !before.has(id));
    // Cases cochées et agences masquées : celles du fichier pour les agences qu'il
    // connaît si « agences » est choisie (sinon, rien ne change).
    const takeFromFile = new Set(want.has("agencies") ? [...after].filter((id) => fileKnows.has(id)) : arrived);
    const pick = (mineList, fileSet) => [...after].filter((id) => (takeFromFile.has(id) ? fileSet.has(id) : mineList.includes(id)));
    checked = pick(checked, fileChecked);
    hidden = pick(hidden, fileHidden);
    // Sélections du fichier à la place des vôtres (un fichier plus ancien n'en a pas : les vôtres restent).
    if (want.has("selections") && Array.isArray(F[SELECTIONS_KEY])) {
      selections = F[SELECTIONS_KEY];
      out[SEL_ORIGIN_KEY] = null; // plus de « cases d'avant » qui ne correspondraient à rien
    }

    if (want.has("folders")) {
      const previous = folderOf;
      folders = fileFolders;
      const ids = new Set(folders.map((f) => f.id));
      folderOf = {};
      for (const id of after) {
        if (fileKnows.has(id)) { if (ids.has(fileFolderOf[id])) folderOf[id] = fileFolderOf[id]; }
        else if (ids.has(previous[id])) folderOf[id] = previous[id]; // agence que le fichier ne connaît pas : là où elle était
      }
    } else {
      matchFolders();
      for (const id of arrived) { const target = folderMap.get(fileFolderOf[id]); if (target) folderOf[id] = target; }
    }

    if (want.has("settings")) {
      const pick = new Set(settings);
      if (pick.has("language")) out[LANG_KEY] = F[LANG_KEY];
      const opts = { ...options }, fileOpts = obj(F[OPTIONS_KEY]);
      for (const o of OPTIONS) {
        if (!pick.has("opt:" + o.id)) continue;
        if (fileOpts[o.id] !== undefined) opts[o.id] = fileOpts[o.id]; else delete opts[o.id]; // absent du fichier : valeur par défaut
      }
      out[OPTIONS_KEY] = opts;
      if (pick.has("tabGroups") && F[TAB_GROUPS_KEY]) out[TAB_GROUPS_KEY] = F[TAB_GROUPS_KEY]; // fichier plus ancien : option gardée
      if (pick.has("undoSeconds") && F[UNDO_DELAY_KEY]) out[UNDO_DELAY_KEY] = F[UNDO_DELAY_KEY];
    }
    for (const id of Object.keys(folderOf)) if (!after.has(id)) delete folderOf[id];
  }

  Object.assign(out, {
    [CUSTOM_KEY]: custom, [OVERRIDES_KEY]: overrides, [REMOVED_KEY]: removed, [STORAGE_KEYS.seen]: seen,
    [STORAGE_KEYS.order]: order, [STORAGE_KEYS.checked]: [...new Set(checked)], [HIDDEN_KEY]: [...new Set(hidden)],
    [FOLDERS_KEY]: folders, [FOLDER_OF_KEY]: folderOf
  });
  // Sélections : seulement les agences qui existent après l'import.
  const finalIds = new Set(idsOf(removed, custom));
  out[SELECTIONS_KEY] = cleanSelections(selections, finalIds);
  return { storage: out, hosts: [...new Set(hosts)], report };
}

/* Effet de chaque partie, calculé avant l'import (même fusion, sans rien
   écrire), pour afficher ce qui va réellement changer chez l'utilisateur. */
// parts : parties cochées. En mode Ajouter, les sélections sont calculées avec les
// agences qui arrivent si « Agences » est cochée (elles peuvent en faire partie).
function importEffects(current, parsed, { mode, settings = IMPORT_SETTINGS, parts = [] }) {
  const base = mergeConfigImport(current, parsed, { mode: "replace", parts: [] }).storage; // configuration actuelle, mise en forme
  const nameOf = (st, id) => {
    const c = (st[CUSTOM_KEY] || []).find((a) => a.id === id);
    if (c) return c.name;
    const b = AGENCIES.find((a) => a.id === id);
    const ov = (st[OVERRIDES_KEY] || {})[id];
    return (ov && ov.name) || (b ? b.name : id);
  };
  const idsOf = (st) => AGENCIES.filter((a) => !(st[REMOVED_KEY] || []).includes(a.id)).map((a) => a.id).concat((st[CUSTOM_KEY] || []).map((a) => a.id));
  // Comparaison du contenu, pas de l'ordre des champs (Chrome les enregistre triés).
  const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canon(v[k])])) : v === undefined ? null : v);
  const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  const effects = {};
  for (const part of mode === "add" ? IMPORT_ADD_PARTS : IMPORT_PARTS) {
    const with_ = mode === "add" && part === "selections" && parts.includes("agencies") ? ["agencies", part] : [part];
    const { storage: st, report } = mergeConfigImport(current, parsed, { mode, parts: with_, settings });
    const before = new Set(idsOf(base)), after = new Set(idsOf(st));
    let e;
    if (mode === "add") {
      e = part === "agencies"
        ? { added: report.added, taken: report.taken, refused: report.refused, present: report.present, full: report.full }
        : part === "selections" ? { added: report.selectionNames, present: report.selectionsPresent, skipped: report.skippedNames }
        : { added: report.foldersAdded, present: report.foldersPresent, filed: report.filed };
    } else if (part === "agencies") {
      const ov0 = base[OVERRIDES_KEY] || {}, ov1 = st[OVERRIDES_KEY] || {};
      const on = (s, key, id) => (s[key] || []).includes(id);
      e = {
        refused: report.refused,
        boxes: [...after].filter((id) => before.has(id) && (on(base, STORAGE_KEYS.checked, id) !== on(st, STORAGE_KEYS.checked, id) || on(base, HIDDEN_KEY, id) !== on(st, HIDDEN_KEY, id))).length,
        arrive: [...after].filter((id) => !before.has(id)).map((id) => nameOf(st, id)),
        leave: [...before].filter((id) => !after.has(id)).map((id) => nameOf(base, id)),
        edited: [...after].filter((id) => before.has(id) && (AGENCIES.some((a) => a.id === id)
          ? !same(ov0[id], ov1[id])
          : !same((base[CUSTOM_KEY] || []).find((a) => a.id === id), (st[CUSTOM_KEY] || []).find((a) => a.id === id))))
          .map((id) => nameOf(base, id)) // nom actuel : c'est la version de l'utilisateur qui est remplacée
      };
    } else if (part === "selections") {
      e = { sets: same(base[SELECTIONS_KEY], st[SELECTIONS_KEY]) ? -1 : (st[SELECTIONS_KEY] || []).length };
    } else if (part === "folders") {
      const f0 = new Map(base[FOLDERS_KEY].map((f) => [f.id, f])), f1 = new Map(st[FOLDERS_KEY].map((f) => [f.id, f]));
      e = {
        created: [...f1.keys()].filter((id) => !f0.has(id)).length,
        removed: [...f0.keys()].filter((id) => !f1.has(id)).length,
        edited: [...f1.keys()].filter((id) => f0.has(id) && !same(f0.get(id), f1.get(id))).length,
        moved: [...after].filter((id) => (base[FOLDER_OF_KEY][id] || "") !== (st[FOLDER_OF_KEY][id] || "")).length
      };
    } else {
      // Réglages : valeur actuelle → valeur du fichier, pour chacun.
      const fileOpts = parsed.storage[OPTIONS_KEY] || {}, mine = current[OPTIONS_KEY] || {};
      const tg = (v) => (v && typeof v === "object" ? { enabled: v.enabled === true, collapsed: v.collapsed === true } : null);
      e = { items: [
        { id: "language", from: current[LANG_KEY] || "auto", to: parsed.storage[LANG_KEY] },
        ...OPTIONS.map((o) => ({ id: "opt:" + o.id, from: mine[o.id] || o.default, to: fileOpts[o.id] || o.default })),
        { id: "tabGroups", from: tg(current[TAB_GROUPS_KEY]) || { enabled: false, collapsed: false }, to: tg(parsed.storage[TAB_GROUPS_KEY]) },
        { id: "undoSeconds", from: undoDelay(current[UNDO_DELAY_KEY]), to: parsed.storage[UNDO_DELAY_KEY] || null }
      ].map((x) => ({ ...x, same: x.to === null || same(x.from, x.to) })) };
    }
    effects[part] = e;
  }
  return effects;
}

/* ---------- Codes de partage (copier / coller) ---------- */
/*
 * Une agence ou un dossier envoyé à un collègue par la messagerie de la
 * rédaction, sous forme d'un court texte : « TabulaPix:1:… ». C'est un petit
 * fichier de configuration (même format, mêmes vérifications à l'arrivée),
 * compressé (gzip) puis encodé en base64 « URL » (lettres, chiffres, - et _).
 * Il ne contient que l'agence ou le dossier et ses agences : jamais les
 * réglages, les autres agences ni les recherches. Aucune requête réseau.
 */
const SHARE_PREFIX = "TabulaPix";
const SHARE_VERSION = 1; // version du code ; une version plus récente est refusée poliment
// Le code peut arriver entouré de texte (message Slack…) : il s'arrête au
// premier caractère qui n'est pas du base64 « URL » (espace, ponctuation…).
const SHARE_RE = /TabulaPix:(\d+):([A-Za-z0-9_-]{8,})/;

// Code de fiches du carnet de photographes (carnet-share.js) : « TabulaPix-carnet:1:… » (en clair, lisible par qui
// le voit) ou « TabulaPix-carnet:2:… » (chiffré avec une phrase). Reconnu ici pour ne pas le chercher : dans la
// recherche de la fenêtre (renvoi au carnet), et dans le carnet (aperçu de l'import).
const CARNET_CODE_PREFIX = "TabulaPix-carnet";
const CARNET_CODE_RE = /TabulaPix-carnet:(\d+):([A-Za-z0-9_-]{8,})/;
// Début d'un code, même tronqué : reconnu partout de la même façon (un code abîmé est dit, jamais cherché).
const SHARE_HINT_RE = /TabulaPix:\d+:/;
const CARNET_CODE_HINT_RE = /TabulaPix-carnet:\d+:/;
const CARNET_PENDING_KEY = "carnetPendingCode"; // code collé dans les Options, en session, jusqu'à son aperçu dans le carnet
// { code, at } : un code de fiches en clair n'attend pas plus que le temps d'ouvrir le carnet ; plus vieux, il est oublié.
const CARNET_PENDING_MS = 10 * 60 * 1000;
// Carnet d'un fichier importé en mode « Ajouter » quand il y en a un ici : son enveloppe chiffrée, en session,
// jusqu'à ce que le carnet ouvert ait ajouté ses fiches (ou que l'aperçu soit annulé).
const CARNET_PENDING_ENV_KEY = "carnetPendingEnvelope";
// Code d'agences collé dans le carnet (« Ouvrir les agences ») : { code, at } en session, jusqu'à ce que la fenêtre ou la
// colonne le reprenne comme s'il avait été collé dans sa recherche ; plus vieux que CARNET_PENDING_MS, il est oublié.
const AGENCY_PENDING_KEY = "agencyPendingCode";
// « Ouvrir les Options » de la page Rédaction : { at, windowId } en session ; la popup ou la colonne TabulaPix de cette
// fenêtre (déjà ouverte, ou ouverte par le clic) le reprend une fois et montre les Options à « Photographes ».
const SETTINGS_PENDING_KEY = "settingsPending";
const SETTINGS_PENDING_MS = 60 * 1000;

// Réglage lu une fois puis suivi (autre fenêtre, import, configuration d'usine) : apply(valeur) à chaque fois.
function watchSetting(key, apply) {
  chrome.storage.local.get(key).then((d) => apply(d[key]));
  chrome.storage.local.onChanged.addListener((c) => { if (c[key]) apply(c[key].newValue); });
}

/* ---------- Messages qui se déroulent (fenêtre et carnet) ----------
   Un message arrive en se déroulant et part en se repliant (sans effet si le système réduit les animations). */
const MSG_MS = 15000;
function unfold(el) {
  // Un repli encore en cours est annulé : sa fin ne doit pas cacher la ligne qui revient.
  if (el._foldEnd) { el.removeEventListener("animationend", el._foldEnd); el._foldEnd = null; }
  el.classList.remove("folding", "unfold");
  void el.offsetWidth; // relance l'animation
  el.classList.add("unfold");
}
function fold(el, done) {
  if (el._foldEnd) { el.removeEventListener("animationend", el._foldEnd); el._foldEnd = null; }
  const finish = () => { el._foldEnd = null; el.classList.remove("folding", "unfold"); done(); };
  // Pas d'animation possible (élément vide, masqué, ou dans une vue cachée) : fini tout de suite.
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || el.hidden || !el.textContent || !el.getClientRects().length) return finish();
  el.classList.remove("unfold");
  el.classList.add("folding");
  el._foldEnd = (e) => { if (e.animationName === "fold") { el.removeEventListener("animationend", el._foldEnd); finish(); } };
  el.addEventListener("animationend", el._foldEnd);
}
// Ligne d'état (fenêtre et carnet) : texte et sorte (kind "err", "ok", "info" ou "" : gris ; "sr" : pour les lecteurs
// d'écran seulement ; absent : la classe ne change pas), puis il se déroule et se replie (dismissLater).
function showStatus(el, text, kind) {
  clearTimeout(el._msgTimer);
  if (kind !== undefined) el.className = "status" + (kind && kind !== "info" ? " " + kind : "");
  el.textContent = text;
  if (text && kind !== "sr") dismissLater(el, () => { el.textContent = ""; });
}
// Message bref : il se déroule, reste 15 s (un long bilan un peu plus, le temps d'être lu), puis se replie ; `done`
// le retire alors. Remplacé entre-temps, il ne fait rien.
function dismissLater(el, done) {
  clearTimeout(el._msgTimer);
  unfold(el);
  const text = el.textContent;
  el._msgTimer = setTimeout(() => { if (el.textContent === text) fold(el, () => { if (el.textContent === text) done(); }); }, Math.max(MSG_MS, text.length * 70));
}
// Erreur qui reste : jamais repliée par le temps, effacée seulement par la prochaine action de la personne (clic sur un
// bouton, un lien ou un résumé, saisie, Entrée dans un champ), avant que cette action ne parle à son tour. Pages de la
// rédaction (redaction.html) et encart de la rédaction dans les Options.
function holdError(el, text) {
  clearTimeout(el._msgTimer);
  el.className = "status err";
  el.textContent = text;
  if (!text) { delete el.dataset.held; return; }
  el.dataset.held = "1";
  unfold(el);
}
function clearHeldErrors(root = document) {
  for (const el of root.querySelectorAll("[data-held]")) { delete el.dataset.held; el.textContent = ""; }
}
let heldErrorsWatched = false;
function watchHeldErrors() {
  if (heldErrorsWatched) return;
  heldErrorsWatched = true;
  const act = (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (e.type === "click" && !t.closest("button, a, summary, label")) return;
    if (e.type === "keydown" && !(e.key === "Enter" && t.closest("input, textarea"))) return;
    clearHeldErrors();
  };
  for (const type of ["click", "input", "keydown"]) document.addEventListener(type, act, true);
}
/* ---------- Icônes (SVG dessinés, même trait partout : fenêtre et carnet) ----------
   Tracés fixes (aucune donnée) en 16 × 16, trait de la page. Les pictogrammes des réseaux (Simple Icons, 24 × 24)
   et le repère de lieu du carnet (12 × 12) restent dans carnet-icons.js et carnet.js. */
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
  close: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>', // fermer (onglet d'une agence)
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M3.5 10.5h-1v-8h8v1"/>', // copier (carnet)
  // Modifier : celle du bouton « Modifier la liste » de la fenêtre (popup.html), sur chaque fiche du carnet.
  organize: '<path d="M7 4h6.5M7 8h6.5M7 12h6.5"/><g fill="currentColor" stroke="none"><circle cx="3" cy="3" r=".9"/><circle cx="5" cy="3" r=".9"/><circle cx="3" cy="5" r=".9"/><circle cx="5" cy="5" r=".9"/><circle cx="3" cy="11" r=".9"/><circle cx="5" cy="11" r=".9"/><circle cx="3" cy="13" r=".9"/><circle cx="5" cy="13" r=".9"/></g>',
  // Onglets d'une fiche du carnet (enveloppe, maillon, note) ; le maillon sert aussi aux liens sans réseau connu.
  contacts: '<path d="M2.5 4.5h11v7h-11z"/><path d="M2.5 4.5 8 9l5.5-4.5"/>',
  link: '<path d="M7 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8"/><path d="M9 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.8-.8"/>',
  notes: '<path d="M3.5 2.5h6l3 3v8h-9z"/><path d="M9.5 2.5v3h3"/><path d="M5.5 8.5h5M5.5 11h3.5"/>',
};
function icon(name) {
  const tpl = document.createElement("template");
  tpl.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
  return tpl.content.firstChild;
}

/* ---------- Compte à rebours des annulations (fenêtre et carnet) ----------
   Montré dans le bouton (data-cd="clé") : chiffre .cd-n et jauge --cd-p qui se vide. L'état vit ici, hors de la page
   (la ligne ou le bouton peut être redessiné : paintCountdowns le repeint). En pause tant que la souris est sur la zone
   (.cd-zone, sinon le bouton) ou qu'elle a le focus clavier. Chaque page construit son propre bouton. */
const countdowns = new Map(); // clé → { left, total (ms), onEnd }
function startCountdown(key, onEnd, ms) {
  countdowns.set(key, { left: ms, total: ms, onEnd });
  paintCountdowns();
  if (!cdTimer) { cdLast = performance.now(); cdTimer = setInterval(tickCountdowns, 200); }
}
function stopCountdown(key) { countdowns.delete(key); }
const countdownActive = (key) => countdowns.has(key);
let cdTimer = null, cdLast = 0;
function tickCountdowns() {
  const now = performance.now(), dt = now - cdLast;
  cdLast = now;
  for (const [key, c] of [...countdowns]) {
    const zone = document.querySelector(`[data-cd="${key}"]`)?.closest(".cd-zone, [data-cd]");
    if (zone && zone.matches(":hover, :focus-visible, :has(:focus-visible)")) continue; // souris dessus ou focus clavier : on attend
    c.left -= dt;
    if (c.left <= 0) { countdowns.delete(key); c.onEnd(); }
  }
  paintCountdowns();
  if (!countdowns.size) { clearInterval(cdTimer); cdTimer = null; }
}
// Chiffre (secondes restantes) et jauge d'un bouton, ou de tous ceux de la page.
function paintCountdown(el) {
  const c = countdowns.get(el.dataset.cd);
  if (!c) return;
  el.style.setProperty("--cd-p", String(Math.max(0, Math.min(1, c.left / c.total)))); // jauge
  const n = el.querySelector(".cd-n");
  if (n) n.textContent = String(Math.max(1, Math.ceil(c.left / 1000)));
}
function paintCountdowns() { for (const el of document.querySelectorAll("[data-cd]")) paintCountdown(el); }
// Contenu d'un bouton en compte à rebours (fenêtre et carnet) : « ↶ 10 » ou « ↶ Annuler · 10 ». Le chiffre est posé tout
// de suite, avant que le bouton n'entre dans la page (sinon « Annuler · » resterait sans chiffre jusqu'au tic suivant).
function countdownContent(el, key, label) {
  el.textContent = "";
  el.dataset.cd = key;
  el.classList.add("cd");
  const arrow = icon("undo"); // flèche dessinée (le caractère ↶ change d'un système à l'autre)
  arrow.classList.add("cd-arrow");
  el.append(arrow);
  if (!el.classList.contains("icon")) { // bouton réduit à une icône : la flèche seule, la jauge dit le temps
    if (label) {
      const l = document.createElement("span"); l.textContent = label;
      const sep = document.createElement("span"); sep.className = "cd-sep"; sep.textContent = "·"; sep.setAttribute("aria-hidden", "true");
      el.append(l, sep);
    }
    const n = document.createElement("span");
    n.className = "cd-n";
    n.setAttribute("aria-hidden", "true");
    el.append(n);
  }
  paintCountdown(el);
}
const CARNET_CODE_MAX = 30000; // caractères d'un code créé : au-delà, le fichier (une messagerie coupe un message plus long)
// Agence qui vaut la peine d'être partagée : ajoutée, ou fournie modifiée
// (une agence fournie telle quelle, le collègue l'a déjà).
const isShareable = (a) => Boolean(a && (a.custom || a.modified));

/* Octets : compression gzip et base64, une seule fois pour toute l'extension
   (codes de partage, adresses « emballées », détection d'adresse). */
async function gzipBytes(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}
// Décompression bornée : des données piégées ne peuvent pas gonfler au-delà de 1 Mo.
async function gunzipBytes(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > CONFIG_MAX_BYTES) { reader.cancel().catch(() => {}); throw new Error("too big"); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
// Base64 de tout le projet (codes, adresses « emballées », enveloppe et clé de session du carnet). Par tranches de
// 32 Kio : rapide même pour une enveloppe de plusieurs Mo. Le décodage lève Error("bad-envelope") sur un texte invalide.
function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.slice(i, i + 0x8000));
  return btoa(bin);
}
function base64ToBytes(str) {
  if (typeof str !== "string") throw new Error("bad-envelope");
  let bin;
  try { bin = atob(str); } catch (_) { throw new Error("bad-envelope"); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// Base64 « URL » (lettres, chiffres, - et _, sans =) : pour les codes de partage.
const toB64url = (bytes) => bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => { const t = s.replace(/-/g, "+").replace(/_/g, "/"); return base64ToBytes(t + "===".slice((t.length + 3) % 4)); };

// Codes à coller (agences « TabulaPix:v:… », fiches « TabulaPix-carnet:v:… ») : JSON, gzip, puis base64 « URL ».
const encodeCode = async (prefix, v, obj) => `${prefix}:${v}:${toB64url(await gzipBytes(new TextEncoder().encode(JSON.stringify(obj))))}`;
// Texte collé → { v, obj }, { error: "newer" | "broken" }, ou null (pas un code). Toutes les vérifications d'un code
// reçu sont ici : numéro de version, longueur, décompression bornée (1 Mo), UTF-8 strict, JSON.
async function decodeCode(re, text, { max, min = 0 }) {
  const m = String(text || "").match(re);
  if (!m) return null;
  const v = Number(m[1]);
  if (v > max) return { error: "newer" };
  if (v < min || m[2].length > CONFIG_MAX_BYTES) return { error: "broken" }; // compressé, il serait bien plus court
  try { return { v, obj: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await gunzipBytes(fromB64url(m[2])))) }; } catch (_) { return { error: "broken" }; }
}

// Code d'une ou plusieurs agences (agencyIds), ou d'un dossier et de ses agences
// visibles (folderId). Renvoie { code, agencies, name } ou null (rien à partager).
async function buildShareCode({ agencyIds, folderId }) {
  const cfg = await buildConfigExport(EXPORT_PARTS); // les agences et les dossiers seulement : jamais le carnet
  let folders = [], agencies;
  if (folderId) {
    const f = cfg.folders.find((x) => x.id === folderId);
    if (!f) return null;
    folders = [{ id: f.id, name: f.name, ...(f.color ? { color: f.color } : {}) }];
    agencies = cfg.agencies.filter((a) => a.folder === folderId && !a.hidden);
  } else {
    const ids = new Set(agencyIds || []);
    agencies = cfg.agencies.filter((a) => ids.has(a.id)).map(({ folder: _f, ...a }) => a);
  }
  if (!agencies.length) return null; // dossier vide : rien à partager
  // À l'arrivée, les agences partagées sont cochées (comme une agence ajoutée à la main).
  agencies = agencies.map((a) => ({ ...a, checked: true, hidden: false }));
  const mini = { format: CONFIG_FORMAT, formatVersion: CONFIG_FORMAT_VERSION_BASE, minReaderVersion: 1, share: true, folders, agencies, removedBuiltins: [] };
  const code = await encodeCode(SHARE_PREFIX, SHARE_VERSION, mini);
  return { code, agencies: agencies.length, name: folderId ? folders[0].name : agencies[0].name };
}

// Texte collé → résultat de parseConfigImport, { error }, ou null (pas un code).
async function parseShareCode(text) {
  const d = await decodeCode(SHARE_RE, text, { max: SHARE_VERSION });
  if (!d) return null;
  if (d.error) return { error: d.error === "newer" ? "share.err.newer" : "share.err.broken" };
  const file = d.obj;
  if (!file || file.share !== true) return { error: "share.err.broken" };
  const result = parseConfigImport(file);
  if (result.error) return { error: result.error === "backup.err.newer" ? "share.err.newer" : "share.err.broken" };
  // Ce que contient le code, pour le dire avec les noms (texte affiché tel quel, jamais interprété).
  const shareInfo = {
    folder: Array.isArray(file.folders) && file.folders[0] ? String(file.folders[0].name || "").slice(0, 60) : null,
    agencies: file.agencies.map((a) => String((a && a.name) || "").slice(0, 60)).filter(Boolean).slice(0, 200),
    // Sites où partiront les recherches (adresse du code, sinon celle de l'agence fournie).
    sites: [...new Set(file.agencies.map((a) => {
      if (!a || typeof a !== "object") return null;
      const builtin = a.builtin === true ? AGENCIES.find((x) => x.id === a.id) : null;
      const url = typeof a.url === "string" ? a.url : builtin ? builtin.url : "";
      return hostOf(url, {});
    }).filter(Boolean))].slice(0, 50),
  };
  // Un code de partage ne porte jamais le carnet : ce qui s'y trouverait est ignoré.
  return { ...result, carnet: null, summary: { ...result.summary, carnetBad: false, carnetBig: false }, share: true, shareInfo };
}

// Autorisations de sites facultatives actuellement accordées (hors sites
// déclarés dans le manifeste et hors serveur de tuiles du carnet, géré à part).
async function optionalOriginsGranted() {
  const required = new Set([...(chrome.runtime.getManifest().host_permissions || []), CARNET_TILES_ORIGIN]);
  const { origins = [] } = await chrome.permissions.getAll();
  return origins.filter((o) => !required.has(o));
}

// Dossiers et rattachement des agences (id d'agence → id de dossier existant).
// Dossier livré jamais renommé (son nom est encore l'un des noms livrés) :
// affiché dans la langue de l'interface. Un nom choisi par l'utilisateur reste tel quel.
function localizeFolder(f) {
  const shipped = typeof FOLDERS !== "undefined" ? FOLDERS.find((x) => x.id === f.id) : null;
  if (!shipped || !Object.values(shipped.name).includes(f.name)) return f;
  const lang = typeof LANG === "string" ? LANG : "fr";
  return { ...f, name: shipped.name[lang] || shipped.name.fr };
}

async function loadFolders() {
  const data = await chrome.storage.local.get({ [FOLDERS_KEY]: [], [FOLDER_OF_KEY]: {} });
  const folders = cleanFolders(data[FOLDERS_KEY]).map(localizeFolder);
  const ids = new Set(folders.map((f) => f.id));
  const raw = data[FOLDER_OF_KEY] && typeof data[FOLDER_OF_KEY] === "object" ? data[FOLDER_OF_KEY] : {};
  const folderOf = {};
  for (const [agencyId, folderId] of Object.entries(raw)) if (ids.has(folderId)) folderOf[agencyId] = folderId;
  return { folders, folderOf };
}
const MAX_FOLDERS = 100;
const newFolderId = () => "f-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Hauteur animée d'un dossier (dossiers d'agences de la fenêtre à l'ouverture, fiches du carnet au changement
// d'onglet) : `change()` est appliqué, puis la boîte passe de sa hauteur d'avant à celle d'après. Durée et courbe :
// --pix-grow et --pix-ease de pix.css (celles du chevron d'un dossier). Rien si l'animation est réduite.
function animateHeight(el, change) {
  const from = el.getBoundingClientRect().height;
  change();
  if (!el.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = el.getBoundingClientRect().height;
  if (Math.abs(to - from) < 1) return;
  for (const a of el.getAnimations()) if (a.id === "pix-grow") a.cancel();
  const css = getComputedStyle(document.documentElement);
  const ms = parseFloat(css.getPropertyValue("--pix-grow")) || 180, ease = css.getPropertyValue("--pix-ease").trim() || "ease-out";
  return el.animate([{ height: from + "px", overflow: "hidden" }, { height: to + "px", overflow: "hidden" }], { duration: ms, easing: ease, id: "pix-grow" });
}

/* ---------- Réglages du carnet (Options de la fenêtre et panneau « Réglages » du carnet) ----------
   Un seul bloc, construit ici pour les deux pages (même balisage, mêmes contrôles, même « ✓ Enregistré ») :
   verrouillage automatique, unité de distance, et en réglage avancé le serveur de cartes. Chaque changement est
   écrit dans chrome.storage.local ; l'autre page (et toute autre fenêtre) suit par storage.onChanged. Des listes
   déroulantes dans les deux pages : la fenêtre (260 px) n'a que des listes pour ses choix (délai d'annulation,
   langue), et quatre boutons radio par réglage y prendraient la hauteur de la moitié de l'écran. */
// « ✓ Enregistré » à côté d'un réglage : 2,5 s, puis effacé (s'il n'a pas changé entre-temps).
function showSaved(el, text = t("opt.saved")) {
  el.textContent = text;
  setTimeout(() => { if (el.textContent === text) el.textContent = ""; }, 2500);
}
function carnetSettingsBlock() {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const i18n = (e, key) => { e.dataset.i18n = key; e.textContent = t(key); return e; };
  const label = (forId, key, savedId) => el("label", { htmlFor: forId, className: "with-status" }, i18n(el("span"), key), " ",
    el("span", { id: savedId, className: "saved", role: "status" }));
  const select = (id, values, key) => el("select", { id }, ...values.map((v) => i18n(el("option", { value: String(v) }), key(v))));
  const lock = el("div", { id: "carnetLockField", className: "field" }, label("carnetLock", "carnet.opt.lock", "carnetLockSaved"),
    select("carnetLock", CARNET_LOCK_CHOICES, (v) => "carnet.opt.lock." + v));
  const unit = el("div", { id: "carnetUnitField", className: "field" }, label("carnetUnit", "carnet.unit", "carnetUnitSaved"),
    select("carnetUnit", CARNET_UNIT_CHOICES, (v) => "carnet.unit." + v));
  const tiles = el("input", { id: "carnetTiles", maxLength: 500, autocomplete: "off", spellcheck: false });
  tiles.dataset.i18nPlaceholder = "carnet.opt.tilesPh"; tiles.placeholder = t("carnet.opt.tilesPh");
  tiles.setAttribute("aria-describedby", "carnetTilesErr carnetTilesHelp");
  const adv = el("details", { id: "carnetAdvanced", className: "advanced" }, i18n(el("summary"), "carnet.opt.advanced"),
    el("div", { id: "carnetTilesField", className: "field" }, label("carnetTiles", "carnet.opt.tiles", "carnetTilesSaved"), tiles,
      el("p", { id: "carnetTilesErr", className: "status err field-err" }), i18n(el("p", { id: "carnetTilesHelp", className: "help" }), "carnet.opt.tilesHelp")));
  return el("div", { className: "cset" }, lock, unit, adv);
}
// Remet les valeurs enregistrées dans le bloc ; fill : aussi le champ du serveur de cartes (et le réglage avancé ouvert
// s'il porte une autre adresse), en arrivant dans la page, jamais pendant la saisie.
async function refreshCarnetSettings(fill = false) {
  const d = await chrome.storage.local.get([CARNET_LOCK_KEY, CARNET_UNIT_KEY, CARNET_TILES_KEY]);
  const $c = (id) => document.getElementById(id);
  if (!$c("carnetLock")) return;
  $c("carnetLock").value = String(carnetLockMinutes(d[CARNET_LOCK_KEY]));
  $c("carnetUnit").value = carnetUnit(d[CARNET_UNIT_KEY]);
  const tiles = $c("carnetTiles"), v = typeof d[CARNET_TILES_KEY] === "string" ? d[CARNET_TILES_KEY] : "";
  if (fill || (document.activeElement !== tiles && !tiles.hasAttribute("aria-invalid"))) {
    tiles.value = v;
    $c("carnetTilesErr").textContent = "";
    tiles.removeAttribute("aria-invalid");
  }
  if (fill && v) $c("carnetAdvanced").open = true;
}
// Construit le bloc dans `slot` et le branche. Fonds de carte : en https, avec {z}, {x} et {y} ; sinon un message sous
// le champ et rien n'est enregistré ; vide : OpenStreetMap.
function mountCarnetSettings(slot) {
  slot.replaceChildren(carnetSettingsBlock());
  const $c = (id) => document.getElementById(id);
  const tiles = $c("carnetTiles"), err = $c("carnetTilesErr");
  $c("carnetLock").addEventListener("change", async (e) => {
    await chrome.storage.local.set({ [CARNET_LOCK_KEY]: Number(e.target.value) });
    showSaved($c("carnetLockSaved"));
  });
  $c("carnetUnit").addEventListener("change", async (e) => {
    await chrome.storage.local.set({ [CARNET_UNIT_KEY]: e.target.value });
    showSaved($c("carnetUnitSaved"));
  });
  tiles.addEventListener("change", async () => {
    const v = tiles.value.trim();
    tiles.value = v;
    const code = v ? carnetTilesError(v) : "";
    if (code) { err.textContent = t("carnet.opt.err." + code); tiles.setAttribute("aria-invalid", "true"); return; }
    err.textContent = "";
    tiles.removeAttribute("aria-invalid");
    const { [CARNET_TILES_KEY]: cur = "" } = await chrome.storage.local.get(CARNET_TILES_KEY);
    if (cur === v) return;
    if (v) await chrome.storage.local.set({ [CARNET_TILES_KEY]: v });
    else await chrome.storage.local.remove(CARNET_TILES_KEY);
    showSaved($c("carnetTilesSaved"));
  });
  tiles.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); tiles.blur(); } });
  tiles.addEventListener("input", () => { err.textContent = ""; tiles.removeAttribute("aria-invalid"); });
  chrome.storage.local.onChanged.addListener((c) => { if (c[CARNET_LOCK_KEY] || c[CARNET_UNIT_KEY] || c[CARNET_TILES_KEY]) refreshCarnetSettings(); });
  refreshCarnetSettings(true);
}

/* ---------- Phrase secrète d'un fichier exporté ---------- */
// Fenêtre commune au carnet (Réglages, « Exporter… », partage d'une sélection en fichier) et aux Options
// (« Exporter » avec le carnet) : garder la phrase secrète du carnet (par défaut pour un export du carnet entier),
// ou en choisir une autre, tapée deux fois. Rien de ce qui est tapé ne reste dans la page à la fermeture.
const MIN_PASS = 12; // longueur minimale d'une phrase secrète (création, changement, fichier, code)
// opts.keep : choix coché à l'ouverture (vrai : garder) ;
// opts.needCurrent : la phrase actuelle du carnet est demandée avec « une autre phrase » (Options, carnet verrouillé) ;
// opts.keepNeedsCurrent : elle l'est aussi pour « garder la phrase » (carnet qui contient les fiches de la rédaction,
//   sans clé de session : il faut l'ouvrir pour les retirer) ;
// opts.onExport({ keep, pass, current }) : produit le fichier ; rend rien (fini : la fenêtre se ferme) ou
//   { error: texte, needCurrent?: vrai, focus?: "pass" | "current" } (la fenêtre reste ouverte, l'erreur dedans) ;
// opts.onClose() : à la fermeture, quelle qu'en soit la raison (fini, Annuler, Échap, verrou).
function filePassDialog() {
  let d = document.getElementById("exportDialog");
  if (d) return d;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const i18n = (e, key) => { e.dataset.i18n = key; e.textContent = t(key); return e; };
  const pass = (id) => el("input", { id, type: "password", autocomplete: "off", spellcheck: false });
  const lbl = (forId, key) => i18n(el("label", { htmlFor: forId, className: "xp-lbl" }), key);
  const mode = (value, key) => el("label", { className: "xp-mode" }, el("input", { type: "radio", name: "exMode", id: "exMode-" + value, value }), " ", i18n(el("span"), key));
  const title = i18n(el("h2", { id: "exTitle" }), "export.pass.title");
  const modes = el("fieldset", { className: "xp-modes" }, i18n(el("legend", { className: "sr-only" }), "export.pass.title"),
    mode("keep", "export.pass.keep"), mode("other", "export.pass.other"));
  const cur = el("div", { id: "exCur", hidden: true }, lbl("exCurrent", "export.pass.current"), pass("exCurrent"));
  const fresh = el("div", { id: "exNew", hidden: true },
    lbl("exPass", "export.pass.new"), pass("exPass"),
    lbl("exPass2", "carnet.lock.confirm"), pass("exPass2"),
    i18n(el("p", { id: "exHelp", className: "xp-help" }), "export.pass.apart"));
  const go = i18n(el("button", { id: "exGo", type: "submit", className: "primary pix-go" }), "export.pass.go");
  const cancel = i18n(el("button", { id: "exCancel", type: "button", className: "secondary" }), "carnet.f.cancel");
  const form = el("form", { id: "exForm", method: "dialog", noValidate: true }, title, modes, cur, fresh,
    el("p", { id: "exMsg", className: "status err", role: "alert" }), el("div", { className: "xp-acts" }, go, cancel));
  d = el("dialog", { id: "exportDialog", className: "pix-box xp-dialog" }, form);
  d.setAttribute("aria-labelledby", "exTitle");
  document.body.append(d);
  const $x = (id) => document.getElementById(id);
  const other = () => $x("exMode-other").checked;
  const wantCurrent = () => Boolean(d.xp && d.xp.needCurrent && (other() || d.xp.keepNeedsCurrent));
  const show = () => {
    fresh.hidden = !other();
    $x("exCur").hidden = !wantCurrent();
  };
  modes.addEventListener("change", () => { $x("exMsg").textContent = ""; show(); }); // le focus reste sur le choix (flèches) ; Tab mène aux champs
  cancel.addEventListener("click", () => d.close());
  d.addEventListener("close", () => {
    form.reset(); // aucune phrase ne reste dans la page
    $x("exMsg").textContent = "";
    const done = d.xp && d.xp.onClose;
    d.xp = null;
    if (done) done();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const o = d.xp, msg = $x("exMsg");
    if (!o || go.disabled) return;
    const choice = { keep: !other() };
    const bad = (key, id) => { msg.textContent = t(key); $x(id).focus(); };
    if (wantCurrent()) {
      if (!$x("exCurrent").value) return bad("export.pass.currentMissing", "exCurrent");
      choice.current = $x("exCurrent").value;
    }
    if (!choice.keep) {
      if ($x("exPass").value.length < MIN_PASS) return bad("carnet.err.short", "exPass");
      if ($x("exPass").value !== $x("exPass2").value) return bad("carnet.err.mismatch", "exPass2");
      choice.pass = $x("exPass").value;
    }
    go.disabled = true; msg.textContent = "";
    let r;
    try { r = await o.onExport(choice); } finally { go.disabled = false; }
    if (d.xp !== o || !d.open) return; // fermée pendant l'export (verrou)
    if (r && r.error) {
      if (r.needCurrent) { o.needCurrent = true; if (r.keepNeedsCurrent) o.keepNeedsCurrent = true; show(); }
      msg.textContent = r.error;
      $x(r.focus === "current" ? "exCurrent" : r.focus === "pass" ? "exPass" : "exGo").focus();
      return;
    }
    d.close();
  });
  return d;
}
function openFilePass(opts) {
  const d = filePassDialog();
  if (d.open) d.close();
  d.xp = { ...opts };
  document.getElementById("exMode-" + (opts.keep === false ? "other" : "keep")).checked = true;
  document.getElementById("exMsg").textContent = "";
  document.getElementById("exNew").hidden = opts.keep !== false;
  const current = Boolean(opts.needCurrent && (opts.keep === false || opts.keepNeedsCurrent));
  document.getElementById("exCur").hidden = !current;
  d.showModal();
  document.getElementById(current ? "exCurrent" : opts.keep === false ? "exPass" : "exMode-keep").focus();
}
