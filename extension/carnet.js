"use strict";
/*
 * Page du carnet de photographes : verrou, liste, recherche de lieu, carte.
 * La liste est l'outil principal (clavier, lecteurs d'écran) ; la carte la complète.
 * Les fiches en clair ne vivent qu'ici, en mémoire, tant que le carnet est ouvert :
 * au verrou (bouton, inactivité, fermeture de l'onglet), la liste, les marqueurs
 * et le formulaire sont retirés de la page.
 */

const $ = (id) => document.getElementById(id);

// Crée la carte (Europe, zoom 4) avec les fonds de carte de tileUrl et l'attribution requise.
// Fonds indisponibles : une ligne discrète (#mapStatus), effacée dès qu'une tuile arrive.
function initMap(el, tileUrl) {
  tileUrlNow = tileUrl;
  const m = L.map(el, { worldCopyJump: true }).setView([50, 10], 4);
  tiles = L.tileLayer(tileUrl, { maxZoom: 19, attribution: t("carnet.attribution") }).addTo(m);
  tiles.on("tileerror", () => { if (!tilesBlocked) $("mapStatus").textContent = t("carnet.mapStatus.off"); checkTilesPermission(); });
  tiles.on("tileload", () => { if (!tilesBlocked) $("mapStatus").textContent = ""; });
  return m;
}

let map, pins, tiles;       // carte, calque des marqueurs, fonds de carte
let tileUrlNow = "";        // adresse des tuiles en cours
let tilesBlocked = false;   // fonds OpenStreetMap sans l'autorisation : bouton et ligne d'état restent affichés

// Fonds OpenStreetMap sans l'autorisation de tile.openstreetmap.org : le Referer de TabulaPix
// n'est pas envoyé et OSM répond 403 avec une image « Access blocked » (l'image se charge :
// pas de tileerror). On vérifie donc l'autorisation dès l'ouverture, et à chaque changement ;
// tileerror reste un filet. Autre serveur de tuiles : rien à demander.
async function checkTilesPermission() {
  const url = tileUrlNow;
  const missing = url === CARNET_TILES_DEFAULT && !(await chrome.permissions.contains({ origins: [CARNET_TILES_ORIGIN] }).catch(() => true));
  if (url !== tileUrlNow) return; // adresse changée pendant la vérification
  if (missing) {
    tilesBlocked = true;
    $("tilesAllow").hidden = false;
    $("mapStatus").textContent = t("carnet.mapStatus.noPerm");
  } else if (tilesBlocked) {
    tilesBlocked = false;
    $("tilesAllow").hidden = true;
    $("mapStatus").textContent = "";
  }
}
// Tuiles visibles redemandées une fois avec un paramètre en plus, pour ne pas reprendre un 403
// gardé en cache ; les tuiles suivantes (déplacement, zoom) reprennent l'adresse normale.
function reloadTilesFresh() {
  if (!tiles) return;
  const url = tileUrlNow;
  tiles.once("load", () => { if (url === tileUrlNow) tiles.setUrl(url, true); });
  tiles.setUrl(url + (url.includes("?") ? "&" : "?") + "tp=" + Date.now().toString(36));
}
// Autorisation accordée (ici ou dans les Options) : règle reposée, tuiles redemandées avec le Referer.
// Appelée deux fois pour une même autorisation (réponse de la demande et permissions.onAdded) :
// les appels simultanés partagent le même travail, et les tuiles ne sont redemandées qu'une fois.
let granting = null;
function onTilesGranted() {
  if (!granting) granting = (async () => {
    await installCarnetRefererRule().catch(() => {}); // aussi posée par l'arrière-plan ; sans risque deux fois
    const was = tilesBlocked;
    await checkTilesPermission();
    if (was && !tilesBlocked && tileUrlNow === CARNET_TILES_DEFAULT) reloadTilesFresh();
  })().finally(() => { granting = null; });
  return granting;
}
function wireTilesAllow() {
  $("tilesAllow").addEventListener("click", () => {
    // Directement depuis le clic : la demande a besoin du geste de l'utilisateur.
    chrome.permissions.request({ origins: [CARNET_TILES_ORIGIN] }).then((ok) => { if (ok) onTilesGranted(); }).catch(() => {});
  });
  const concerns = (p) => (p.origins || []).includes(CARNET_TILES_ORIGIN);
  chrome.permissions.onAdded.addListener((p) => { if (concerns(p)) onTilesGranted(); });
  chrome.permissions.onRemoved.addListener((p) => { if (concerns(p)) checkTilesPermission(); });
}
let carnetOff = false;      // carnet désactivé dans les Options : la page ne montre que le message
let erasing = false;        // effacement lancé depuis cette page (son message l'emporte)
let isOpen = false;          // la page montre le carnet ouvert
let people = [];            // copie de Carnet.list() (carnet ouvert seulement)
let origin = null;          // lieu de recherche { lat, lon, label } ; label null : point de la carte
let placeText = null;       // texte du champ qui a servi à choisir le lieu : il ne filtre pas
let editing = null;         // fiche du formulaire { id, slots, active } : un emplacement par lieu, le principal d'abord
let undo = null;            // { person, index, shown } ; son décompte : clé "undo" (startCountdown, shared.js)
let undoMs = UNDO_DEFAULT * 1000;
let lockMode = "unlock";    // "create" (premier usage) ou "unlock"

const fullName = (p) => [p.firstName, p.lastName].filter(Boolean).join(" ");
// Pays entier : « Lettonie (tout le pays) ». Nom d'un lieu : sa ville, ou ce libellé.
const wholeLabel = (cc) => t("carnet.whole", { country: countryName(cc, LANG) });
const placeName = (pl) => (pl.whole ? wholeLabel(pl.country) : pl.city);
const label = (p) => { const n = placeName(placesOf(p)[0] || {}); return n ? `${fullName(p)}, ${n}` : fullName(p); }; // nom accessible d'une fiche
const placeLine = (pl) => (pl.whole ? wholeLabel(pl.country) : [pl.city, pl.country ? countryName(pl.country, LANG) : ""].filter(Boolean).join(" · "));
// Lieu montré sur la ligne : le plus proche du lieu de départ s'il y en a un, sinon le principal ; les autres lieux à part.
function shownPlaces(p) {
  const all = placesOf(p);
  const main = origin && p.near ? p.near : all[0];
  const others = all.filter((pl) => pl !== main && placeName(pl)).map(placeName);
  return { main: main || null, others };
}
const byName = (a, b) => a.lastName.localeCompare(b.lastName, LANG) || a.firstName.localeCompare(b.firstName, LANG);
const fmt = (n, d = 0) => n.toLocaleString(LANG, { maximumFractionDigits: d, minimumFractionDigits: d });
// Distance calculée en kilomètres, montrée dans l'unité choisie (le tri ne change pas).
const UNITS = { km: { km: 1, sign: "km" }, mi: { km: 1.609344, sign: "mi" }, nm: { km: 1.852, sign: "NM" } };
let unit = "km";
function kmText(km) {
  const u = UNITS[unit], v = km / u.km;
  if (v < 1) return t("carnet.km.less", { unit: u.sign });
  return `${fmt(v, v < 10 ? 1 : 0)} ${u.sign}`;
}
function applyUnit(v) {
  unit = carnetUnitFor(v, navigator.language);
  render();
}
// Message d'un échec ; `action` (unlock, create, save, remove, restore, changePass) donne le texte générique.
function errText(err, action) {
  const code = err && err.message;
  return t({
    "bad-passphrase": "carnet.err.badPass", "bad-envelope": "carnet.err.badEnvelope", exists: "carnet.err.exists",
    locked: "carnet.err.locked", "name-required": "carnet.err.name",
    stale: "carnet.lock.changed", erased: "carnet.err.erased", "kdf-failed": "carnet.err.kdf",
  }[code] || "carnet.err." + action);
}
// Ligne d'état dans l'en-tête collé de la liste, sous les pastilles (comme sous « + Sélection » dans la fenêtre) ; kind "sr" : annoncée aux lecteurs d'écran seulement (déjà visible ailleurs).
// Panneau « Réglages » ouvert : le message s'affiche en haut du panneau (là où l'on regarde).
function say(text, kind = "") {
  // Comme sous la recherche de la fenêtre : il se déroule, puis se replie au bout de 15 s (erreurs comprises :
  // aucune ne se corrige ici). Une annonce réservée aux lecteurs d'écran ne se voit pas : rien à animer.
  showStatus($("setPanel").open ? $("setMsg") : $("bookMsg"), text, kind);
}

// Écritures en cours (enregistrement, suppression, import…) : un verrou qui tombe pendant ce
// temps ne dit pas « rien n'a été enregistré », puisque l'écriture peut encore aboutir.
let writing = 0;
async function writeOp(pr) {
  writing++;
  try { return await pr; } finally { writing--; }
}
// L'écriture a abouti mais le carnet s'est verrouillé entre-temps : `text` le dit sur l'écran de verrou.
function lockedAfterWrite(text) {
  if (isOpen) return onLocked(text);
  const m = $("lockMsg");
  if (!m.textContent || m.textContent === t("carnet.lock.checkAfter")) m.textContent = text;
}
// Échec dû à un autre écrivain (autre onglet, Options) : rien n'a été écrit, le carnet est verrouillé.
function lockedByOther(err) {
  const code = err && err.message;
  if (code !== "stale" && code !== "erased") return false;
  if (isOpen) onLocked(errText(err));
  else $("lockMsg").textContent = errText(err);
  return true;
}

/* ---------- Verrou ---------- */

async function showLock(note = "") {
  $("lockMsg").textContent = note; // avant la lecture : un message posé entre-temps l'emporte
  lockMode = (await Carnet.exists()) ? "unlock" : "create";
  if (carnetOff) return; // désactivé pendant la lecture : le message reste seul
  const create = lockMode === "create";
  $("lockErase").hidden = create; // phrase oubliée : repartir de zéro
  lockTexts();
  $("pass1").setAttribute("autocomplete", create ? "new-password" : "current-password");
  $("pass2Row").hidden = !create;
  // Création : un exemple de phrase, et quand elle sera redemandée (inactivité, fermeture de l'onglet).
  $("lockExample").hidden = !create;
  if (create) $("pass1").setAttribute("aria-describedby", "lockExample lockWhen"); else $("pass1").removeAttribute("aria-describedby");
  $("strength").textContent = "";
  $("lockView").hidden = false;
  document.body.classList.add("locked");
  $("bookView").inert = true;
  $("pass1").focus();
}

// Textes de l'écran du verrou selon le mode (créer ou déverrouiller), dans la langue du moment.
function lockTexts() {
  const create = lockMode === "create";
  $("lockTitle").textContent = t(create ? "carnet.lock.createTitle" : "carnet.lock.unlockTitle");
  $("lockHelp").textContent = t(create ? "carnet.lock.createHelp" : "carnet.lock.unlockHelp");
  $("lockGo").textContent = t(create ? "carnet.lock.create" : "carnet.lock.unlock");
  $("lockWhen").textContent = create ? lockWhenText() : "";
}

// Délai du verrou d'inactivité (carnetLockMinutes) : réglé dans les Options ou dans les Réglages du carnet.
const lockMinutes = () => Math.round(Carnet.LOCK_MS / 60000);
const lockWhenText = () => (lockMinutes() ? t("carnet.lock.when", { delay: t("carnet.delay." + lockMinutes()) }) : t("carnet.lock.whenTab"));
function applyLockMinutes(v) {
  Carnet.setLockMinutes(carnetLockMinutes(v));
  if (lockMode === "create" && !$("lockWhen").hidden && $("lockWhen").textContent) $("lockWhen").textContent = lockWhenText();
}

// Panneau « Réglages » (fenêtre modale à droite) : les réglages des Options (verrouillage, unité, serveur de cartes),
// puis sauvegarde et partage, phrase secrète, zone sensible. Le focus y entre, Échap le ferme, le focus revient à « Réglages ». Indisponible pendant la
// modification d'une fiche. Ses messages (erreurs d'import d'un fichier…) s'affichent en haut du panneau (say).
function openSettings() {
  if ($("setBtn").disabled || !isOpen) return;
  $("setMsg").textContent = ""; $("setMsg").className = "status";
  $("redRemoveLine").hidden = !hasRedaction();
  $("setPanel").showModal();
  $("setClose").focus();
}
function closeSettings() { if ($("setPanel").open) $("setPanel").close(); }
function wireSettings() {
  $("setBtn").addEventListener("click", openSettings);
  $("setClose").addEventListener("click", closeSettings);
  $("setPanel").addEventListener("close", () => { if (isOpen) $("setBtn").focus(); });
  $("setPanel").addEventListener("click", (e) => { if (e.target === $("setPanel")) closeSettings(); }); // clic sur le voile
  // Verrouillage, unité, serveur de cartes : le bloc des Options (shared.js) ; la page suit par onSettingsChanged.
  mountCarnetSettings($("setShared"));
}

// Le carnet vient de se verrouiller : tout ce qui vient des fiches quitte la page.
// note : message de l'écran de verrou, à la place de celui qui dit ce qui a été perdu.
// Fenêtre occupée par une écriture (import, contacts) : Échap ne la ferme pas, ni par « cancel » ni par la touche
// (une seconde pression passerait outre) ; écouté au niveau du document, le focus pouvant avoir quitté la fenêtre.
function busyDialog(dlg, on) { dlg.toggleAttribute("data-busy", on); }
document.addEventListener("cancel", (e) => { if (e.target instanceof HTMLDialogElement && e.target.hasAttribute("data-busy")) e.preventDefault(); }, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector("dialog[open][data-busy]")) e.preventDefault(); }, true);
// Verrou tombé pendant un partage, un export ou un import : fenêtres fermées (rien n'est écrit), écran du verrou.
const lockedOut = () => { closeShare(); return onLocked(t("carnet.err.locked")); };
const isLockedErr = (err) => Boolean(err && err.message === "locked");
function onLocked(note) {
  if (!isOpen) return;
  isOpen = false;
  closeSettings();
  const lostDraft = !$("personForm").hidden;
  const lostShare = closeShare(); // export ou import en cours : abandonné, rien n'est écrit
  stopUndo();
  closeForm(false);
  if ($("passDialog").open) $("passDialog").close();
  $("cpForm").reset();
  closeRedaction();
  map.closePopup();
  people = [];
  phoneShown.clear();
  cardTab.clear(); currentCard = null;
  selecting = false; selected.clear(); paintSelection();
  origin = null; placeText = null;
  $("where").value = "";
  $("people").textContent = "";
  rowCache = new Map();
  for (const id of ["pfPoint", "empty", "listTitle", "originText"]) $(id).textContent = "";
  delete $("empty").dataset.guide;
  clearPins();
  hotId = null; chosenId = null; paintedId = null; nearOf.clear(); drawCrow();
  map.setView([50, 10], 4, { animate: false }); // la vue ne garde pas la dernière fiche
  say("");
  if ($("eraseDialog").open) $("eraseDialog").close();
  showLock(note || (writing ? t("carnet.lock.checkAfter") : lostDraft ? t("carnet.lock.lostDraft") : lostShare ? t("carnet.err.locked") : ""));
}

function openBook() {
  isOpen = true;
  people = Carnet.list();
  $("lockView").hidden = true;
  $("lockForm").reset();
  $("lockMsg").textContent = "";
  document.body.classList.remove("locked");
  $("bookView").inert = false;
  render();
  map.invalidateSize();
  $("where").focus();
  warmPlacesIndex(() => carnetOff); // sans effet si l'index est prêt ou déjà en préparation
  // La partie Carnet en attente d'abord : sa fenêtre passe avant un code collé. Puis les doublons encore à proposer
  // (remis à plus tard, ou fiche personnelle ajoutée depuis) ; les refus restent retenus.
  redactionPending().then(redactionOfferLinks).finally(takePendingCode);
}

// Carnet d'un fichier importé par les Options en « Ajouter » (enveloppe en session) : une fois le carnet ouvert et au
// premier plan, son aperçu s'ouvre ; la clé n'est retirée qu'après l'ajout ou l'annulation (un verrouillage la garde).
// Code de fiches collé dans les Options (gardé en mémoire de session) : une fois le carnet ouvert, et dans l'onglet
// au premier plan, son aperçu d'import s'ouvre ; la clé est retirée avant.
// Une boîte ouverte (import en cours, aperçu de contacts, réglages…) ou une fiche en modification n'est jamais
// remplacée : la clé attend, et la fermeture de la boîte ou du formulaire relance la prise (dans les 10 min du code).
const pendingCanOpen = () => isOpen && Carnet.isUnlocked() && $("personForm").hidden && !document.querySelector("dialog[open]");
let takingPending = false, takeAgain = false;
async function takePendingCode() {
  if (takingPending) { takeAgain = true; return; } // une prise à la fois : la clé n'est lue et retirée qu'une fois
  takingPending = true;
  try { await takePendingOnce(); } finally {
    takingPending = false;
    if (takeAgain) { takeAgain = false; takePendingCode(); }
  }
}
async function takePendingOnce() {
  if (!isOpen || !Carnet.isUnlocked() || document.visibilityState !== "visible") return;
  const pending = await chrome.storage.session.get([CARNET_PENDING_KEY, CARNET_PENDING_ENV_KEY]);
  if (!pendingCanOpen()) return; // relancé à la fermeture (voir init)
  if (pending[CARNET_PENDING_ENV_KEY] !== undefined) {
    const env = cleanCarnetEnvelope(pending[CARNET_PENDING_ENV_KEY]);
    if (env) return importPending(env);
    await chrome.storage.session.remove(CARNET_PENDING_ENV_KEY);
  }
  const item = pending[CARNET_PENDING_KEY];
  if (item === undefined || !pendingCanOpen()) return;
  await chrome.storage.session.remove(CARNET_PENDING_KEY);
  const fresh = item && typeof item.code === "string" && Number.isFinite(item.at) && Date.now() - item.at < CARNET_PENDING_MS;
  if (!fresh) return; // trop vieux (ou d'une autre forme) : oublié sans rien ouvrir
  if (!(await importCode(item.code))) say(t("carnet.code.broken"), "err");
}

function strength() {
  if (lockMode !== "create") return;
  if ($("lockMsg").textContent === t("carnet.err.short")) $("lockMsg").textContent = ""; // on corrige : l'erreur laisse place à l'indication
  const n = $("pass1").value.length;
  $("strength").textContent = !n ? "" : n < MIN_PASS ? t("carnet.strength.short", { n }) : t(n < 20 ? "carnet.strength.fair" : "carnet.strength.good");
}

async function onLockSubmit(e) {
  e.preventDefault();
  const pass = $("pass1").value, msg = $("lockMsg");
  if (lockMode === "create") {
    if (pass.length < MIN_PASS) { $("strength").textContent = ""; msg.textContent = t("carnet.err.short"); return; } // dit une fois, en rouge
    if (pass !== $("pass2").value) { msg.textContent = t("carnet.err.mismatch"); return; }
  } else if (!pass) { msg.textContent = t("carnet.err.empty"); return; }
  const btn = $("lockGo"), text = btn.textContent;
  btn.disabled = true; btn.textContent = t("carnet.lock.working"); msg.textContent = "";
  try {
    if (lockMode === "create") await Carnet.create(pass); else await Carnet.unlock(pass);
  } catch (err) {
    msg.textContent = errText(err, lockMode);
    $("pass1").select();
    return;
  } finally { btn.disabled = false; btn.textContent = text; }
  await ensurePlaces(); // déjà en route depuis la première frappe ; les lieux sont là quand le carnet s'ouvre
  if (Carnet.isUnlocked() && !isOpen && !carnetOff) openBook();
}

/* ---------- Propositions de lieux (champ en combobox) ---------- */

function placeCombo(input, list, onPick) {
  let items = [], active = -1;
  const close = () => {
    list.hidden = true; list.textContent = ""; items = []; active = -1;
    input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant");
  };
  const mark = () => {
    [...list.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
    if (active >= 0) { input.setAttribute("aria-activedescendant", list.children[active].id); list.children[active].scrollIntoView({ block: "nearest" }); }
  };
  const pick = (i) => { const place = items[i]; close(); onPick(place); };
  input.addEventListener("input", () => {
    // Un nom de pays exact (français, anglais ou autre nom) propose d'abord « <Pays> (tout le pays) » ; un pays qui
    // commence seulement par la frappe vient après les villes, s'il reste de la place (« Par » : Paris, puis Paraguay).
    const { exact, prefix } = searchCountries(input.value);
    const first = exact.filter(hasCoords).slice(0, 2);
    const cities = searchPlaces(input.value, 8 - first.length);
    items = first.concat(cities, prefix.filter(hasCoords).slice(0, Math.max(0, 8 - first.length - cities.length)));
    if (!items.length) return close();
    list.textContent = ""; active = -1;
    items.forEach((pl, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      if (pl.whole) li.append(wholeLabel(pl.country));
      else {
        const c = document.createElement("span");
        c.className = "country";
        c.textContent = countryName(pl.country, LANG); // le pays distingue les homonymes
        li.append(pl.name, " ", c);
      }
      li.addEventListener("mousedown", (e) => e.preventDefault()); // le champ garde le focus
      li.addEventListener("click", () => pick(i));
      list.append(li);
    });
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.removeAttribute("aria-activedescendant");
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = items.length;
      active = e.key === "ArrowDown" ? (active + 1) % n : (active - 1 + n) % n;
      mark();
    } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
  input.addEventListener("blur", close);
  return { close };
}

function setOrigin(o) {
  origin = o;
  render();
  if (o) fitOrigin();
}

// Lieu de départ choisi : la carte montre le départ et les fiches les plus proches (4 lieux au plus), avec une marge.
// Carte masquée (petit écran) : le cadrage attend qu'elle réapparaisse.
const FIT_NEAREST = 4;
let fitLater = false;
function fitOrigin() {
  if (!origin || !map) return;
  if (mapHidden()) { fitLater = true; return; }
  fitLater = false;
  const near = visiblePeople().filter((p) => p.near && hasCoords(p.near)).slice(0, FIT_NEAREST);
  if (!near.length) return map.setView([origin.lat, origin.lon], 8, { animate: false });
  const b = L.latLngBounds([[origin.lat, origin.lon], ...near.map((p) => [p.near.lat, p.near.lon])]);
  map.fitBounds(b, { paddingTopLeft: [48, 48], paddingBottomRight: [48, 64], maxZoom: 11, animate: false }); // en bas, la place de l'attribution
}

/* ---------- Liste ---------- */

function visiblePeople() {
  const q = $("where").value.trim(), nq = normalizePlace(q);
  let list = people;
  if (nq && $("where").value !== placeText) {
    // Nom, villes, notes, liens : n'importe où dans le texte ; pays : seulement au début d'un nom ou d'un mot (countryMatches).
    list = list.filter((p) => haystack(p).includes(nq) || placesOf(p).some((pl) => countryMatches(pl.country, nq)));
  }
  return origin ? sortByDistance(list, origin) : [...list].sort(byName);
}

// Texte normalisé où le filtre cherche (nom, villes, notes, liens), calculé une fois par fiche : `people` est remplacé
// à chaque écriture (Carnet.list() rend des copies), donc l'objet de la fiche est une clé sûre.
const haystacks = new WeakMap();
function haystack(p) {
  let h = haystacks.get(p);
  if (h === undefined) {
    h = normalizePlace([p.firstName, p.lastName, ...placesOf(p).map((pl) => pl.city), p.notes, ...webOf(p).map(linkWords)].join(" "));
    haystacks.set(p, h);
  }
  return h;
}
// Numéro affiché d'une fiche (phoneInfo, une analyse par numéro, pays et langue) : gardé pour les rendus suivants,
// vidé au verrouillage (des numéros en clair).
const phoneShown = new Map();
function phoneOf(p) {
  const key = `${LANG}|${p.country}|${p.phone}`;
  let ph = phoneShown.get(key);
  if (!ph) { ph = phoneInfo(p.phone, p.country); phoneShown.set(key, ph); }
  return ph;
}

// Adresses web d'une fiche : le site d'abord, puis les liens.
const webOf = (p) => [p.website, ...(Array.isArray(p.links) ? p.links : [])].filter(Boolean);
// Ce que le filtre trouve dans un lien : nom du site, profil et nom d'hôte.
function linkWords(url) {
  const l = linkLabel(url);
  let host = "";
  try { host = new URL(url).hostname; } catch { /* adresse illisible : son nom suffit */ }
  return [l.text, host].join(" ");
}
// Pictogramme d'un réseau (carnet-icons.js) : tracé plein, une couleur.
function socialIcon(net) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  svg.classList.add("brand-icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", SOCIAL_PATHS[net]);
  svg.append(path);
  return svg;
}
// Liens d'une fiche, en petit sous son nom. Texte seulement (textContent) ; ouverts dans un onglet au clic,
// sans Referer ni accès à cette page. Rien n'est chargé avant le clic.
function webLinks(p) {
  const urls = webOf(p);
  if (!urls.length) return null;
  const box = document.createElement("div");
  box.className = "links";
  for (const raw of urls) {
    const url = cleanUrl(raw).url; // revérifiée ici aussi : seul un lien https devient un href
    if (!url) continue;
    const a = document.createElement("a");
    // Le pictogramme dit le réseau : le texte montré n'est que le profil (ou le nom d'hôte) ; le nom du réseau reste
    // dans le nom accessible et l'infobulle (« Instagram : @xyz »).
    const l = linkLabel(url);
    const named = l.site ? t("carnet.link.named", { site: l.site, short: l.short }) : l.short;
    a.href = url; a.title = named;
    const net = socialOf(url); // Instagram, LinkedIn… : son pictogramme (Simple Icons) ; autre site : l'icône de lien
    a.append(net ? socialIcon(net) : tabIcon("social"), l.short);
    a.target = "_blank"; a.rel = "noopener noreferrer";
    a.setAttribute("aria-label", t("carnet.link.aria", { label: named, name: fullName(p) }));
    box.append(a);
  }
  return box.children.length ? box : null;
}

// Bouton « copier » d'une ligne : une icône, son nom accessible dit quoi et de qui (« Copier l'email de Prénom Nom »).
function copyButton(cls, aria, onClick) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "copy " + cls; b.append(icon("copy"));
  b.setAttribute("aria-label", aria);
  b.title = t("carnet.copy");
  b.addEventListener("click", onClick);
  return b;
}
function miniLink(href, text, aria) {
  const a = document.createElement("a");
  a.className = "mini"; a.href = href; a.textContent = text;
  a.setAttribute("aria-label", aria);
  return a;
}
// Email ou téléphone en lien texte (mailto:, tel:), suivi de son bouton « copier ».
function contactItem(cls, href, text, copyBtn) {
  const span = document.createElement("span");
  span.className = "contact-item";
  const a = document.createElement("a");
  a.className = cls; a.href = href; a.textContent = text;
  span.append(a, copyBtn);
  return span;
}

// Itinéraire en voiture sur OpenStreetMap, du lieu de départ à la fiche. La fiche garde 5 décimales au plus (~1 m) ;
// un départ cliqué sur la carte (label null) est arrondi à 4 décimales (~11 m), il n'a pas à être plus précis.
// Number() puis String() retire les zéros finaux, et « -0 » devient « 0 ».
const coord = (n, d) => String(Number(n.toFixed(d)) || 0);
const routeUrl = (from, to) => {
  const d = from.label ? 5 : 4;
  return "https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route="
    + encodeURIComponent(`${coord(from.lat, d)},${coord(from.lon, d)};${coord(to.lat, 5)},${coord(to.lon, 5)}`);
};


// Fiche en dossier (comme les dossiers d'agences de la fenêtre) : une rangée d'onglets — « Prénom Nom » (les lieux),
// « Contacts », « Réseaux », « Notes », pour lire seulement — puis le contenu de l'onglet choisi ; à droite, la colonne
// d'actions : distance, « Itinéraire », partager et « Modifier », seule entrée vers le formulaire. Onglets sans contenu : grisés et sautés (aria-disabled), à la
// même place sur chaque fiche. Onglet choisi gardé par fiche (cardTab) d'un rendu à l'autre, oublié au verrou.
const CARD_TABS = ["places", "contacts", "social", "notes"];
const cardTab = new Map(); // id de fiche → onglet ouvert (absent : les lieux)
// Repère de lieu (épingle) après le nom, dans l'onglet des lieux.
function pinGlyph() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 12 12"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M6 11s-3.6-3.5-3.6-6.1a3.6 3.6 0 0 1 7.2 0C9.6 7.5 6 11 6 11z");
  const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  dot.setAttribute("cx", "6"); dot.setAttribute("cy", "4.9"); dot.setAttribute("r", "1.2");
  svg.append(path, dot);
  return svg;
}
// Icône d'un onglet de fiche (shared.js) : enveloppe, maillon, note.
const tabIcon = (id) => icon(id === "social" ? "link" : id);
function placesPanel(p, alsoText) {
  const { main } = shownPlaces(p);
  const box = document.createDocumentFragment();
  const place = document.createElement("span");
  const line = main ? placeLine(main) : ""; // lieu sans ville ni pays : « Aucun lieu », la rangée garde sa ligne
  place.className = "place" + (line ? "" : " none");
  place.textContent = line || t("carnet.card.noPlace");
  box.append(place);
  if (alsoText) {
    const also = document.createElement("span");
    also.className = "also"; also.textContent = alsoText;
    box.append(also);
  }
  return box;
}
// Email et téléphone en liens texte, chacun avec son bouton « copier ».
function contactPanel(p) {
  const n = fullName(p);
  const contact = document.createElement("div");
  contact.className = "contact";
  if (p.email) {
    contact.append(contactItem("mail", "mailto:" + encodeURIComponent(p.email).replace(/%40/g, "@"), p.email,
      copyButton("copy-email", t("carnet.copyEmail.aria", { name: n }), () => copy(p.email, "carnet.copied.email"))));
  }
  if (p.phone) {
    // Le numéro est enregistré au format international s'il est valable : la copie le donne tel quel,
    // tel: prend sa forme E.164. Un numéro douteux est gardé tel que tapé, avec une marque discrète.
    const ph = phoneOf(p);
    const item = contactItem("tel", "tel:" + (ph.e164 || p.phone.replace(/[^\d+]/g, "")), p.phone,
      copyButton("copy-phone", t("carnet.copyPhone.aria", { name: n }), () => copy(p.phone, "carnet.copied.phone")));
    if (ph.valid === false) {
      const d = document.createElement("span");
      d.className = "doubt"; d.textContent = t("carnet.phone.check");
      d.title = t("carnet.phone.check.title", { phone: p.phone });
      item.append(d);
    }
    contact.append(item);
  }
  return contact.children.length ? contact : null;
}
function notesPanel(p) {
  if (!p.notes) return null;
  const el = document.createElement("p");
  el.className = "notes"; el.textContent = p.notes;
  return el;
}


// « Sélectionner » : des cases sur les fiches, pour en partager plusieurs. Quitter le mode (ou le verrou) vide le choix.
let selecting = false;
const selected = new Set(); // ids cochés
const selectedIds = () => people.filter((p) => selected.has(p.id)).map((p) => p.id);
function paintSelection() {
  $("selBtn").setAttribute("aria-pressed", String(selecting));
  $("selBar").hidden = !selecting;
  const n = selectedIds().length;
  $("selShare").textContent = t("carnet.select.share", { n });
  $("selShare").disabled = $("selShareMore").disabled = !n;
}
function setSelecting(on) {
  selecting = on;
  selected.clear();
  render();
}

// Tab dans la liste : un seul arrêt, la fiche courante (la dernière sous le focus, sinon la première) ; Tab suivant
// passe ses commandes puis sort de la liste. Les commandes des autres fiches passent à tabindex -1 (l'ancienne valeur
// gardée dans data-ti), rendues dès que leur fiche prend le focus (flèches haut et bas, clic, marqueur).
let currentCard = null; // id de la fiche courante
const REACHABLE = "a[href], button, input, [tabindex]";
function setReach(li, on) {
  for (const el of li.querySelectorAll(REACHABLE)) {
    if (on) { if (el.dataset.ti !== undefined) { el.tabIndex = Number(el.dataset.ti); delete el.dataset.ti; } }
    else if (el.dataset.ti === undefined) { el.dataset.ti = el.tabIndex; el.tabIndex = -1; }
  }
}
// tabindex d'une commande de fiche : écrit dans data-ti tant que sa fiche n'est pas la fiche courante.
function setTi(el, v) { if (el.dataset.ti !== undefined) el.dataset.ti = v; else el.tabIndex = v; }
function paintReach() {
  const cards = [...$("people").querySelectorAll(":scope > li.card")];
  const cur = cards.find((li) => li.dataset.id === currentCard) || cards[0];
  for (const li of cards) setReach(li, li === cur);
}
// Mots des onglets : sur chaque fiche dont la rangée les tient, nom entier ; sinon icônes seules. Une image après la
// demande : tout est écrit (mots montrés), puis lu en une passe, puis les fiches trop justes repassent en icônes.
let tabsFrame = 0;
function measureTabs() {
  const cards = [...$("people").querySelectorAll(":scope > li.card")];
  for (const li of cards) li.classList.add("tabs-labels");
  const tight = cards.filter((li) => {
    // Bord à ne pas dépasser : la tête de la fiche (la rangée elle-même peut s'élargir avec ses mots).
    const tabs = li.querySelector(".card-tabs"), head = tabs.parentElement.getBoundingClientRect();
    return !head.width || tabs.lastElementChild.getBoundingClientRect().right > Math.min(head.right, tabs.getBoundingClientRect().right) + 0.5;
  });
  for (const li of tight) li.classList.remove("tabs-labels");
}
// Après un rendu : une image plus tard (les appels d'un même rendu sont regroupés).
function fitTabs() {
  if (tabsFrame) return;
  tabsFrame = requestAnimationFrame(() => { tabsFrame = 0; measureTabs(); });
}
// Changement de largeur de la liste : mesuré tout de suite (pas d'image avec l'ancien état) ; les changements de
// hauteur seuls (onglet ouvert, fiche ajoutée) ne remesurent rien.
let fitWidth = -1;
function onListResize([e]) {
  const w = Math.round(e.contentRect.width);
  if (w === fitWidth) return;
  fitWidth = w;
  if (tabsFrame) { cancelAnimationFrame(tabsFrame); tabsFrame = 0; }
  measureTabs();
}

function row(p) {
  const li = document.createElement("li");
  li.dataset.id = p.id;
  li.className = "card pix-folder";
  const n = fullName(p), key = "c-" + p.id.replace(/[^\w-]/g, "_");
  const { main, others } = shownPlaces(p);
  const alsoText = others.length ? t("carnet.also", { places: others.join(", ") }) : "";
  const panels = { places: placesPanel(p, alsoText), contacts: contactPanel(p), social: webLinks(p), notes: notesPanel(p) };
  let open = cardTab.get(p.id) || "places";
  if (!panels[open]) open = "places";

  const tabs = document.createElement("div");
  tabs.className = "card-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", n);
  const body = document.createElement("div");
  body.className = "card-body";
  const tabEls = {};
  for (const id of CARD_TABS) {
    const tab = document.createElement("button");
    tab.type = "button"; tab.id = `${key}-t-${id}`;
    tab.className = "tab" + (id === "places" ? " who" : "");
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${key}-p-${id}`);
    if (id === "places") {
      // Le nom, suivi d'un repère de lieu : l'onglet ouvre les lieux (son nom accessible : « Lieux » ; le nom est le titre h3).
      const name = document.createElement("span");
      name.className = "name"; name.textContent = n;
      // Nom long : coupé d'une ellipse, en entier dans l'infobulle (et dans le titre h3).
      tab.append(name, pinGlyph());
      tab.setAttribute("aria-label", t("carnet.tab.places"));
      tab.title = n;
    } else {
      // Contacts, Réseaux, Notes : une icône ; le mot (nom accessible) ne se montre que si la rangée le tient (fitTabs).
      const label = document.createElement("span");
      label.className = "tab-label"; label.textContent = t("carnet.tab." + id);
      tab.append(tabIcon(id), label);
      tab.title = t("carnet.tab." + id);
    }
    if (!panels[id]) { tab.setAttribute("aria-disabled", "true"); tab.title = id === "places" ? t("carnet.tab.none") : `${t("carnet.tab." + id)}${punct(":")}${t("carnet.tab.none").toLowerCase()}`; }
    tabEls[id] = tab;
    tabs.append(tab);
    const panel = document.createElement("div");
    panel.className = "panel panel-" + id; panel.id = `${key}-p-${id}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    if (panels[id]) panel.append(panels[id]);
    body.append(panel);
  }
  // Changement d'onglet : la fiche passe à sa nouvelle hauteur en douceur (comme un dossier qui s'ouvre).
  const select = (id, focus, grow = true) => {
    if (!panels[id]) return;
    cardTab.set(p.id, id);
    const apply = () => {
      for (const x of CARD_TABS) {
        const on = x === id;
        tabEls[x].setAttribute("aria-selected", String(on));
        setTi(tabEls[x], on ? 0 : -1);
        body.querySelector(`#${CSS.escape(`${key}-p-${x}`)}`).hidden = !on;
      }
    };
    if (grow && li.isConnected) animateHeight(li, apply); else apply();
    if (focus) tabEls[id].focus();
  };
  tabs.addEventListener("click", (e) => { const tab = e.target.closest('[role="tab"]'); if (tab) select(CARD_TABS.find((x) => tabEls[x] === tab), false); });
  // Clavier : flèches gauche et droite d'un onglet à l'autre de la fiche (les onglets vides sont sautés) ; haut, bas,
  // Début et Fin passent d'une fiche à l'autre (wireListKeys).
  tabs.addEventListener("keydown", (e) => {
    const usable = CARD_TABS.filter((x) => panels[x]);
    const focused = CARD_TABS.find((x) => tabEls[x] === document.activeElement);
    const at = usable.indexOf(focused || cardTab.get(p.id) || "places");
    const to = e.key === "ArrowRight" ? usable[(at + 1) % usable.length] : e.key === "ArrowLeft" ? usable[(at - 1 + usable.length) % usable.length] : null;
    if (!to) return;
    e.preventDefault();
    select(to, true);
  });
  select(open, false, false);

  // Corps de la fiche, deux rangées : le lieu (le panneau ouvert) avec, à droite, la distance en gras et « Itinéraire » ;
  // puis, dessous, partager et « Modifier ». Boutons discrets : le lieu se lit d'abord.
  const top = document.createElement("div");
  top.className = "card-top";
  top.append(body);
  const go = document.createElement("div");
  go.className = "card-go";
  if (origin) {
    const km = document.createElement("span");
    km.className = "km" + (p.km === null ? " none" : "");
    km.id = "km-" + p.id;
    // Pays entier : la distance à sa capitale, approchée (« ≈ 1 700 km »).
    // Départ dans ce pays : « dans le pays ».
    const whole = p.near && p.near.whole, inCountry = whole && origin.country && p.near.country === origin.country;
    km.textContent = p.km === null ? t("carnet.noPoint") : inCountry ? t("carnet.km.inCountry") : whole ? t("carnet.km.approx", { km: kmText(p.km) }) : kmText(p.km);
    if (whole && !inCountry) km.title = t(capitalOf(p.near.country) ? "carnet.km.approx.title" : "carnet.km.approx.titleMain");
    // Une distance chiffrée : l'infobulle et « à vol d'oiseau » pour les lecteurs d'écran (le trait sur la carte,
    // au survol, la montre en ligne droite, avec la distance en son milieu).
    const dist = document.createElement("span");
    dist.className = "dist"; dist.id = km.id; km.removeAttribute("id");
    if (p.km !== null && !inCountry) {
      dist.title = t("carnet.km.crow.title");
      const sr = document.createElement("span");
      sr.className = "sr"; sr.textContent = " " + t("carnet.km.crow");
      dist.append(km, sr);
    } else dist.append(km);
    tabEls.places.setAttribute("aria-describedby", dist.id);
    go.append(dist);
  }
  if (origin && p.near && !p.near.whole) { // pays entier : pas d'itinéraire vers sa capitale, il tromperait
    // Ouvre openstreetmap.org dans un onglet, au clic seulement : l'adresse ne porte que les deux points.
    // Plusieurs lieux : vers le plus proche du départ.
    const to = placesOf(p).length > 1 && p.near.city ? `${n} (${p.near.city})` : n;
    const a = miniLink(routeUrl(origin, p.near), t("carnet.route"), t("carnet.route.aria", { name: to, place: origin.label || t("carnet.route.point") }));
    a.classList.add("route", "pix-quiet");
    a.title = t("carnet.route.title");
    a.target = "_blank"; a.rel = "noopener noreferrer";
    go.append(a);
  }
  if (go.children.length) top.append(go);
  const title = document.createElement("h3");
  title.className = "card-name"; title.textContent = [main && placeName(main) ? `${n}, ${placeName(main)}` : n, alsoText].filter(Boolean).join(punct(";"));
  // La rangée d'onglets sert à lire (le nom et ses trois onglets) ; les actions sont en boutons discrets
  // (pix-quiet) : l'itinéraire à côté de la distance ; sous le lieu, le partage d'un clic, son chevron, puis « Modifier »,
  // seule entrée vers le formulaire.
  const acts = document.createElement("div");
  acts.className = "card-acts";
  if (!selecting) {
    // « Partager » : un clic copie le code en clair (comme une agence) ; le chevron, les autres façons de partager.
    const share = document.createElement("button");
    share.type = "button"; share.className = "share mini pix-quiet";
    share.append(icon("share"));
    share.title = t("carnet.share.button");
    share.setAttribute("aria-label", t("carnet.share.button.aria", { name: n }));
    share.addEventListener("click", () => shareNow([p.id]));
    const more = document.createElement("button");
    more.type = "button"; more.className = "share-more mini pix-quiet";
    more.append(icon("chevron"));
    more.title = t("carnet.share.more");
    more.setAttribute("aria-label", t("carnet.share.more.aria", { name: n }));
    more.setAttribute("aria-haspopup", "menu"); more.setAttribute("aria-expanded", "false"); more.setAttribute("aria-controls", "shareMenu");
    more.addEventListener("click", () => openShareMenu([p.id], more));
    const split = document.createElement("span");
    split.className = "share-split";
    split.append(share, more);
    acts.append(split);
  }
  const edit = document.createElement("button");
  edit.type = "button"; edit.className = "edit mini pix-quiet";
  const editText = document.createElement("span"); // colonne trop étroite : le crayon seul (carnet.css)
  editText.className = "edit-label"; editText.textContent = t("carnet.edit");
  edit.append(icon("pencil"), editText);
  edit.title = t("carnet.edit");
  edit.setAttribute("aria-label", t("carnet.edit.aria", { name: n }));
  edit.addEventListener("click", () => (p.redaction ? editRedaction(p) : openForm(p.id)));
  acts.append(edit);
  // Carnet de la rédaction : marqueur discret au bout de la rangée des actions, une seule pastille pour les trois états
  // (« Rédaction », « Votre version », ou « Liée à la rédaction » pour une fiche à soi liée).
  if (p.redaction || p.origin) {
    const mark = document.createElement("span");
    const [word, tip] = p.redaction ? ["carnet.redaction.badge", "carnet.redaction.badge.title"]
      : p.origin.kind === "link" ? ["carnet.redaction.linked", "carnet.redaction.linked.title"] : ["carnet.redaction.mine", "carnet.redaction.mine.title"];
    mark.className = "red-mark pix-mark";
    mark.textContent = t(word);
    mark.title = t(tip);
    acts.append(mark);
  }
  const head = document.createElement("div");
  head.className = "card-head pix-folder-head";
  if (selecting) {
    const box = document.createElement("input");
    box.type = "checkbox"; box.className = "pick"; box.checked = selected.has(p.id);
    box.setAttribute("aria-label", t("carnet.select.one", { name: n }));
    box.addEventListener("change", () => { if (box.checked) selected.add(p.id); else selected.delete(p.id); paintSelection(); });
    const hit = document.createElement("label"); // cible de 24 px autour de la case, séparée des onglets
    hit.className = "pick-hit";
    hit.append(box);
    head.append(hit);
  }
  head.append(tabs);
  const wrap = document.createElement("div");
  wrap.className = "card-main";
  wrap.append(top);
  // Version personnelle (ou fiche liée), au-dessus des actions : la mise à jour datée de la rédaction, s'il y en a une
  // (« La rédaction a mis à jour cette fiche le 12/03 · Comparer »), puis le retour à sa fiche, toujours proposé.
  // Rien à reprendre si la fiche de la rédaction n'est pas dans ce carnet (sauvegarde importée sur un autre poste).
  if (hasTheirs(p)) {
    const link = (label, aria, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "link inline";
      b.textContent = label;
      b.setAttribute("aria-label", aria);
      b.addEventListener("click", () => fn(p.id, b));
      return b;
    };
    const update = redUpdates.get(p.id);
    if (update) {
      const up = document.createElement("p");
      up.className = "red-update";
      const date = update.revAt ? formatDay(update.revAt) : "";
      up.append((date ? t("carnet.redaction.updatedOn", { date }) : t("carnet.redaction.updated")) + " · ",
        link(t("carnet.redaction.see"), t("carnet.redaction.see.aria", { name: n }), openCompare));
      wrap.append(up);
    }
    // Fiche liée : rien à prendre si elle est identique à celle de la rédaction ; sinon, une ligne dit pourquoi et
    // mène à la comparaison (qui propose de prendre la version de la rédaction), jamais un « Prendre » sans raison.
    if (p.origin.kind === "link") {
      // Les notes ne comptent pas : elles sont personnelles (gardées en prenant la version de la rédaction).
      // Dite une fois : fermée (×) ou après « Garder ma version », elle ne revient qu'avec une nouvelle révision de la
      // fiche de la rédaction (origin.quiet).
      const theirs = Carnet.redactionEntry(p.origin.id);
      if (!update && p.origin.quiet !== theirs.rev && fieldDiffs(p, theirs).some((f) => f !== "notes")) {
        const other = document.createElement("p");
        other.className = "red-update";
        const close = document.createElement("button");
        close.type = "button";
        close.className = "red-quiet";
        close.textContent = "×";
        close.title = t("carnet.redaction.quiet");
        close.setAttribute("aria-label", t("carnet.redaction.quiet.aria", { name: n }));
        close.addEventListener("click", () => quietOther(p.id));
        other.append(t("carnet.redaction.other") + " · ", link(t("carnet.redaction.see"), t("carnet.redaction.other.aria", { name: n }), openCompare), " ", close);
        wrap.append(other);
      }
    } else {
      const back = document.createElement("p");
      back.className = "red-revert";
      back.append(link(t("carnet.redaction.revert"), t("carnet.redaction.revert.aria", { name: n }), openRevert)); // un seul verbe : Prendre
      wrap.append(back);
    }
  }
  wrap.append(acts);
  li.append(title, head, wrap);
  if (p.id === chosenId) { li.classList.add("chosen"); li.setAttribute("aria-current", "true"); }
  // Clic sur la fiche (hors onglets, boutons et liens ; l'onglet du nom compte comme la fiche, au clavier Entrée ou
  // Espace) : la fiche est choisie et ses lieux montrés sur la carte ; un second clic la relâche.
  // Jamais de modification : « Modifier » reste la seule entrée.
  // Double-clic (hors boutons, liens et onglets) : la fiche choisie, la carte zoomée sur son lieu (zoomTo) ; le second
  // clic d'un double-clic ne fait rien (la fiche n'est pas relâchée), et ne sélectionne pas de mot hors des panneaux à copier.
  // Clavier : Entrée ou Espace sur l'onglet du nom d'une fiche déjà choisie zoome aussi (au lieu de la relâcher).
  const notCard = (e) => e.target.closest('a, input, textarea, button:not(.who), [role="tab"]:not(.who)');
  li.addEventListener("click", (e) => {
    if (notCard(e) || e.detail > 1) return;
    if (String(getSelection()).trim()) return; // texte sélectionné (pour le copier) : la carte ne bouge pas
    if (chosenId === p.id) { if (e.detail === 0 && e.target.closest(".who")) zoomTo(p.id); else choose(null); return; }
    choose(p.id);
    showOnMap(p.id);
  });
  li.addEventListener("mousedown", (e) => { if (e.detail > 1 && !notCard(e) && !e.target.closest(".panel-contacts, .panel-social, .panel-notes")) e.preventDefault(); });
  li.addEventListener("dblclick", (e) => { if (!notCard(e)) zoomTo(p.id); });
  // Survol ou focus d'une fiche : ses marqueurs passent au rouge sur la carte.
  li.addEventListener("mouseenter", () => highlight(p.id, true));
  li.addEventListener("mouseleave", () => highlight(p.id, false));
  li.addEventListener("focusin", () => {
    if (currentCard !== p.id) { currentCard = p.id; paintReach(); }
    highlight(p.id, true);
  });
  li.addEventListener("focusout", (e) => { if (!li.contains(e.relatedTarget)) highlight(p.id, false); });
  return li;
}

// Lignes gardées d'un rendu à l'autre : id → { li, sig }. Une ligne n'est refaite que si ce qu'elle montre change
// (la fiche, sa distance, le départ, la sélection, la langue, l'unité) ; sinon elle est remise à sa place, sans les
// marques passagères qu'une ligne neuve n'aurait pas (survol, flash). L'onglet ouvert n'y entre pas : seul un clic
// dans la ligne le change (cardTab), et la ligne est alors déjà à jour.
let rowCache = new Map();
const hasTheirs = (p) => Boolean(p.origin) && Carnet.isUnlocked() && Boolean(Carnet.redactionEntry(p.origin.id));
const rowSig = (p) => JSON.stringify(p) + "|" + [origin ? [origin.lat, origin.lon, origin.label, origin.country].join() : "",
  selecting, selected.has(p.id), LANG, unit, JSON.stringify(redUpdates.get(p.id)), hasTheirs(p)].join("|");
// Versions personnelles qu'une fiche de la rédaction plus récente attend : personalId → { rid, rev, revAt? } (relu à
// chaque rendu ; revAt : date de publication de cette révision).
let redUpdates = new Map();
function render(pinsLater = false) {
  if (!isOpen) return;
  redUpdates = new Map(Carnet.isUnlocked() ? Carnet.redactionUpdates().map((u) => [u.personalId, { ...u, revAt: Carnet.redactionEntry(u.rid).revAt }]) : []);
  const ul = $("people"), list = visiblePeople();
  ul.querySelector(":scope > .undo-row")?.remove(); // reposée plus bas, neuve
  const next = new Map();
  list.forEach((p, i) => {
    const sig = rowSig(p);
    let c = rowCache.get(p.id);
    if (!c || c.sig !== sig) c = { li: row(p), sig };
    else c.li.classList.remove("hot", "flash");
    const chosen = p.id === chosenId; // ligne gardée : sa marque de fiche choisie suit le choix
    c.li.classList.toggle("chosen", chosen);
    if (chosen) c.li.setAttribute("aria-current", "true"); else c.li.removeAttribute("aria-current");
    next.set(p.id, c);
    if (ul.children[i] !== c.li) ul.insertBefore(c.li, ul.children[i] || null);
  });
  while (ul.children.length > list.length) ul.lastElementChild.remove(); // fiches filtrées ou supprimées
  if (chosenId && !next.has(chosenId)) choose(null); // fiche choisie filtrée ou supprimée : plus de choix
  for (const q of people) if (!next.has(q.id) && rowCache.has(q.id)) next.set(q.id, rowCache.get(q.id)); // filtrée : gardée pour plus tard
  rowCache = next;
  // Carnet sans aucune fiche : rien à sélectionner (un filtre sans résultat garde « Sélectionner »).
  $("selBtn").hidden = !people.length;
  if (!people.length) { selecting = false; selected.clear(); }
  paintSelection();
  paintReach();
  fitTabs();
  if (undo) ul.insertBefore(undoRow(), ul.children[Math.min(undo.index, ul.children.length)] || null);
  const total = people.length, n = list.length;
  const countKey = (k) => (k === 0 ? t("carnet.count.zero") : k === 1 ? t("carnet.count.one") : t("carnet.count.many", { n: k }));
  $("listTitle").textContent = n === total ? countKey(total) : t("carnet.count.of", { n, total: countKey(total) });
  const empty = $("empty");
  empty.hidden = n > 0;
  if (total) { empty.classList.remove("guide"); delete empty.dataset.guide; empty.removeAttribute("role"); empty.removeAttribute("aria-label"); empty.textContent = t("carnet.empty.filter", { q: $("where").value.trim() }); } else emptyNone(empty);
  $("origin").hidden = !origin;
  if (origin) $("originText").textContent = origin.label ? t("carnet.origin.place", { place: origin.label }) : t("carnet.origin.point");
  clearTimeout(pinsTimer);
  if (pinsLater) pinsTimer = setTimeout(() => { if (isOpen) drawPins(visiblePeople()); }, 200);
  else drawPins(list);
}
// Carnet vide (aucune fiche, pas un filtre sans résultat) : un guide pour importer ses contacts — « Importer des
// contacts… » (le sélecteur de « Importer… »), le dépôt de fichiers, puis où trouver le
// .vcf dans les carnets d'adresses courants. Construit une fois par langue : un rendu ne vole pas le focus.
function emptyNone(el) {
  if (el.dataset.guide === LANG) return;
  const make = (tag, cls, key) => { const n = document.createElement(tag); if (cls) n.className = cls; if (key) n.textContent = t(key); return n; };
  const go = make("button", "primary pix-go", "carnet.import.contacts");
  go.type = "button"; go.id = "emptyImport";
  go.addEventListener("click", () => pickImport(go));
  const help = make("ul", "guide-help");
  help.append(...["carnet.empty.mac", "carnet.empty.google", "carnet.empty.outlook"].map((k) => make("li", "", k)));
  el.replaceChildren(go, make("p", "guide-drop", "carnet.empty.drop"), help);
  el.setAttribute("role", "region");
  el.setAttribute("aria-label", t("carnet.empty.title"));
  el.classList.add("guide");
  el.dataset.guide = LANG;
}
// Pendant la frappe dans le filtre, les marqueurs sont redessinés une fois la frappe posée (200 ms).
let pinsTimer = null;
function renderTyping() { render(true); }

// Parcourir la liste au clavier, comme la liste des agences de la fenêtre : ↑ / ↓ d'une fiche à l'autre, Début / Fin à
// la première et à la dernière, le focus sur l'onglet du nom ; ← / → restent aux onglets de la fiche.
function wireListKeys() {
  $("people").addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !e.target.matches?.('[role="tab"]')) return;
    const cards = [...$("people").querySelectorAll(":scope > li.card")], i = cards.indexOf(e.target.closest("li.card"));
    const to = { ArrowUp: cards[i - 1], ArrowDown: cards[i + 1], Home: cards[0], End: cards[cards.length - 1] }[e.key];
    if (!(e.key in { ArrowUp: 1, ArrowDown: 1, Home: 1, End: 1 })) return;
    e.preventDefault();
    if (!to) return;
    const who = to.querySelector('[role="tab"].who');
    who.focus();
    who.scrollIntoView({ block: "nearest" });
  });
}

function focusRow(id) {
  const li = $("people").querySelector(`li[data-id="${CSS.escape(id)}"]`);
  if (!li) return;
  li.scrollIntoView({ block: "nearest" });
  li.querySelector('[role="tab"][aria-selected="true"]').focus();
  li.classList.remove("flash"); void li.offsetWidth; li.classList.add("flash");
}

async function copy(text, okKey) {
  if (await copyText(text)) say(t(okKey), "ok"); else say(t("carnet.copyFailed"), "err");
}

/* ---------- Carte ---------- */

// Marqueurs : un pixel dessiné en CSS dans une boîte transparente de 24 px (cible du clic) ; la croix du lieu de départ, 32 px.
const pinIcon = (cls) => L.divIcon({ className: "pin " + cls, iconSize: cls === "origin" ? [32, 32] : [24, 24], html: cls === "origin" ? "<i></i>" : "" });

// Un marqueur par lieu avec un point : un bouton (Tab, Entrée) nommé par la personne et le lieu ; un clic montre la
// fiche dans la liste, sans l'ouvrir en modification (« Modifier » seulement). Pendant une modification, les marqueurs
// des autres fiches sont inertes (voir drawPins) : le formulaire en cours n'est jamais perdu, et un point ne se place que par « Placer sur la carte ».
const pinsOf = new Map(); // id de fiche → ses marqueurs (mise en avant liste ↔ carte)
let hotId = null;    // fiche survolée ou sous le focus (passager)
let chosenId = null; // fiche choisie d'un clic (reste choisie jusqu'au clic suivant, Échap ou un clic sur la carte)
let paintedId = null; // fiche dont les marqueurs sont au rouge : la survolée, sinon la choisie
const rowOf = (id) => $("people").querySelector(`li[data-id="${CSS.escape(id)}"]`);
function pinsHot(id, on) {
  for (const m of pinsOf.get(id) || []) {
    const el = m.getElement();
    if (el) el.classList.toggle("hot", on);
    m.setZIndexOffset(on ? 1000 : 0);
  }
}
// Marqueurs au rouge et trait du départ : la fiche survolée, sinon la fiche choisie (le survol d'une autre fiche la
// montre un instant ; à la fin du survol, la fiche choisie revient).
function paintHot() {
  const show = hotId || chosenId;
  if (paintedId && paintedId !== show) pinsHot(paintedId, false);
  if (show) pinsHot(show, true);
  paintedId = show;
  drawCrow();
}
// Met en avant (ou plus) la fiche `id` : ses marqueurs grossissent et passent devant, sa ligne se teinte.
function highlight(id, on) {
  const was = hotId;
  hotId = on ? id : hotId === id ? null : hotId;
  if (was && was !== hotId) rowOf(was)?.classList.remove("hot");
  if (hotId) rowOf(hotId)?.classList.add("hot");
  paintHot();
}
// Choisit la fiche `id` (null : plus de fiche choisie) : sa ligne reste teintée (aria-current), ses marqueurs rouges.
function choose(id) {
  if (id === chosenId) return;
  if (chosenId) { const li = rowOf(chosenId); if (li) { li.classList.remove("chosen"); li.removeAttribute("aria-current"); } }
  chosenId = id;
  if (id) { const li = rowOf(id); if (li) { li.classList.add("chosen"); li.setAttribute("aria-current", "true"); } }
  paintHot();
}

// Fiche mise en avant, avec un départ : un trait droit du départ à son lieu le plus proche, celui de la distance
// (à vol d'oiseau), avec cette distance en son milieu (étiquette permanente, retirée avec le trait).
// Un seul trait à la fois ; aucun pendant une modification.
let crow = null;
const nearOf = new Map(); // id de fiche → ce lieu (voir drawPins)
function crowLabel(to) {
  const km = distanceKm(origin, to);
  return to.whole ? t("carnet.km.approx", { km: kmText(km) }) : kmText(km);
}
function drawCrow() {
  if (crow) { crow.remove(); crow = null; } // trait et étiquette ensemble (un groupe), retirés aussitôt
  const show = hotId || chosenId;
  const to = isOpen && origin && !editing && show ? nearOf.get(show) : null;
  if (!to) return;
  // Un liseré blanc sous le tireté rouge : le trait se lit sur toutes les tuiles (routes, parcs, eau), dans les deux thèmes.
  const pts = [[origin.lat, origin.lon], [to.lat, to.lon]];
  const casing = L.polyline(pts, { className: "crow-case", color: "#fff", weight: 4, opacity: 0.9, interactive: false });
  const line = L.polyline(pts, { className: "crow-line", weight: 2, dashArray: "6 6", interactive: false });
  crow = L.layerGroup([casing, line]).addTo(map);
  // Étiquette : un divIcon au milieu du trait tel qu'il est dessiné (texte seul, jamais de HTML).
  const tag = document.createElement("span");
  tag.textContent = crowLabel(to);
  crow.addLayer(L.marker(line.getCenter(), { icon: L.divIcon({ className: "crow-km", html: tag, iconSize: null }), interactive: false, keyboard: false }));
}

// Montre les lieux d'une fiche. Sans départ : un lieu → vue de ville (pays entier : vue de pays) ; plusieurs → tous
// dans le cadre. Avec un départ : le lieu de la distance (pays entier : sa capitale) et le départ dans le cadre, avec
// le trait et son étiquette, jamais plus près que la vue de ville. Les marqueurs restent rouges un instant.
// Sous 860 px, la carte (sous la liste) se déplie et revient dans la vue. Mouvement réduit : la carte saute, sans glisser.
const ZOOM_CITY = 10, ZOOM_COUNTRY = 5, ZOOM_CLOSE = 12, ZOOM_CLOSE_COUNTRY = 6;
const PAD_TL = [48, 48], PAD_BR = [48, 64]; // en bas, la place de l'attribution
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Leaflet ignore une vue demandée pendant l'animation d'un zoom : elle attend la fin de ce zoom. Le zoom d'un
// double-clic attend aussi une image : l'animation lancée par le premier clic ne part qu'à l'image suivante.
const afterZoomAnim = (fn, nextFrame) => {
  const go = () => { if (map._animatingZoom) map.once("zoomend", fn); else fn(); };
  if (nextFrame) requestAnimationFrame(go); else go();
};
let pulseTimer = 0;
function showOnMap(id) {
  const p = people.find((x) => x.id === id);
  if (!p || editing || !map) return;
  const pls = placesOf(p).filter(hasCoords);
  if (!pls.length) return;
  if (mapHidden()) { mapOff = false; placeMap(); } // petit écran, carte repliée : elle se déplie pour montrer la fiche
  const near = origin && nearOf.get(id), animate = !still();
  afterZoomAnim(() => frame(pls, near, animate));
  clearTimeout(pulseTimer);
  for (const el of document.querySelectorAll("#map .pin.pulse")) el.classList.remove("pulse");
  for (const m of pinsOf.get(id) || []) { const el = m.getElement(); if (el) { void el.offsetWidth; el.classList.add("pulse"); } }
  pulseTimer = setTimeout(() => { for (const el of document.querySelectorAll("#map .pin.pulse")) el.classList.remove("pulse"); }, 1600);
  if (narrowMq.matches) $("map").scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
}
function frame(pls, near, animate) {
  if (near && origin) {
    // Marge : au moins la moitié de l'étiquette de distance (au milieu du trait) et le marqueur, en plus des 48 px.
    const tag = document.querySelector("#map .crow-km span");
    const w = tag ? tag.offsetWidth : 80, h = tag ? tag.offsetHeight : 20;
    const px = Math.max(48, Math.ceil(w / 2) + 16), py = Math.max(48, Math.ceil(h / 2) + 16);
    map.fitBounds(L.latLngBounds([[origin.lat, origin.lon], [near.lat, near.lon]]), { paddingTopLeft: [px, py], paddingBottomRight: [px, py + 16], maxZoom: near.whole ? ZOOM_COUNTRY : ZOOM_CITY, animate });
  } else if (pls.length === 1) map.setView([pls[0].lat, pls[0].lon], pls[0].whole ? ZOOM_COUNTRY : ZOOM_CITY, { animate });
  else map.fitBounds(L.latLngBounds(pls.map((pl) => [pl.lat, pl.lon])), { paddingTopLeft: PAD_TL, paddingBottomRight: PAD_BR, maxZoom: pls.every((pl) => pl.whole) ? ZOOM_COUNTRY : ZOOM_CITY, animate });
}
// Zoom sur un lieu de la fiche (double-clic sur la fiche ou un marqueur, Entrée sur une fiche choisie) : vue rapprochée
// de ville (pays entier : de pays), la fiche choisie. Le lieu : celui du marqueur, sinon le plus proche du départ,
// sinon le principal. Aller-retour : refait sur la même fiche et le même lieu alors que la carte n'a pas bougé depuis,
// le geste recule au cadrage d'un simple clic (le départ et le lieu, avec le trait ; sans départ, les lieux de la fiche).
let zoomed = null; // { id, lat, lon, z } : la vue rapprochée en cours, tant que la carte n'a pas bougé
const stillZoomed = (id, pl) => zoomed && zoomed.id === id && zoomed.lat === pl.lat && zoomed.lon === pl.lon &&
  map.getZoom() === zoomed.z && map.latLngToContainerPoint([pl.lat, pl.lon]).distanceTo(map.latLngToContainerPoint(map.getCenter())) < 2;
function zoomTo(id, pl) {
  const p = people.find((x) => x.id === id);
  if (!p || editing || !map) return;
  pl = pl || (origin && nearOf.get(id)) || placesOf(p).find(hasCoords);
  choose(id);
  if (!pl) return;
  if (mapHidden()) { mapOff = false; placeMap(); }
  const animate = !still();
  if (stillZoomed(id, pl)) {
    zoomed = null;
    const pls = placesOf(p).filter(hasCoords);
    afterZoomAnim(() => frame(pls, origin && nearOf.get(id), animate), animate);
  } else {
    const z = pl.whole ? ZOOM_CLOSE_COUNTRY : ZOOM_CLOSE;
    zoomed = { id, lat: pl.lat, lon: pl.lon, z };
    afterZoomAnim(() => map.setView([pl.lat, pl.lon], z, { animate }), animate);
  }
  if (narrowMq.matches) $("map").scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
}

// Marqueurs gardés d'un dessin à l'autre : clé « fiche|lat|lon|classes|nom » → marqueur. Seuls ceux qui changent sont
// recréés ; les autres sont remis dans l'ordre de la liste (l'ordre du clavier, comme s'ils étaient tous neufs).
let pinCache = new Map(), originPin = null;
function clearPins() { pins.clearLayers(); pinCache = new Map(); originPin = null; }
function newPin(p, pl, name, inert, cls, title) {
  const m = L.marker([pl.lat, pl.lon], { icon: pinIcon(cls), keyboard: !inert, interactive: !inert, title: inert ? "" : title }).addTo(pins);
  if (!inert) {
    // Clic : la fiche est choisie, montrée dans la liste et cadrée sur la carte, jamais ouverte en modification ; le
    // second clic d'un double-clic ne refait rien. Double-clic : zoom sur ce lieu (pas le zoom de la carte).
    // Marqueur déjà en vue rapprochée : le clic ne recadre pas (sinon le double-clic de retour tomberait à côté).
    m.on("click", (e) => { if (e.originalEvent && e.originalEvent.detail > 1) return; choose(p.id); focusRow(p.id); if (!stillZoomed(p.id, pl)) showOnMap(p.id); });
    m.on("dblclick", (e) => { if (e.originalEvent) L.DomEvent.stop(e.originalEvent); zoomTo(p.id, pl); });
  }
  const el = m.getElement();
  if (el && inert) el.setAttribute("aria-hidden", "true");
  else if (el) {
    el.setAttribute("aria-label", name); el.dataset.id = p.id;
    el.addEventListener("focus", () => highlight(p.id, true));
    el.addEventListener("blur", () => highlight(p.id, false));
  }
  m.on("mouseover", () => highlight(p.id, true));
  m.on("mouseout", () => highlight(p.id, false));
  return m;
}
function drawPins(list) {
  clearTimeout(pinsTimer);
  if (paintedId) pinsHot(paintedId, false); // repeints plus bas (paintHot) : un marqueur gardé ne reste pas rouge à tort
  paintedId = null;
  pinsOf.clear();
  nearOf.clear();
  const kept = new Map(), order = [];
  for (const p of list) {
    if (editing && editing.id === p.id) continue;
    if (p.near && hasCoords(p.near)) nearOf.set(p.id, p.near);
    for (const pl of placesOf(p)) {
      if (!hasCoords(pl)) continue;
      const name = placeName(pl) ? `${fullName(p)}, ${placeName(pl)}` : fullName(p);
      // Fiche ouverte : les marqueurs des autres sont inertes (ni clic, ni focus) ; un clic à cet endroit va à la
      // carte, qui ne place un point que si « Placer sur la carte » a été demandé. Sinon, un clic montre la fiche.
      const inert = Boolean(editing);
      const cls = (inert ? "inert" : "") + (pl.whole ? " country" : "");
      const title = `${name}\n${t("carnet.pin.zoom")}`; // infobulle : le nom et le double-clic (nom accessible : le nom seul)
      let key = [p.id, pl.lat, pl.lon, cls, title].join("|");
      while (kept.has(key)) key += "+"; // même lieu deux fois : deux marqueurs, comme avant
      let m = pinCache.get(key);
      if (m) pinCache.delete(key); else m = newPin(p, pl, name, inert, cls, title);
      kept.set(key, m);
      order.push(m);
      if (!pinsOf.has(p.id)) pinsOf.set(p.id, []);
      pinsOf.get(p.id).push(m);
    }
  }
  for (const m of pinCache.values()) pins.removeLayer(m); // fiches filtrées, supprimées ou modifiées
  pinCache = kept;
  for (const m of order) { const el = m.getElement(); if (el && el.parentNode) el.parentNode.append(el); }
  if (hotId && !pinsOf.has(hotId)) hotId = null; // la mise en avant survit au redessin
  if (hotId) rowOf(hotId)?.classList.add("hot");
  // Départ : son marqueur, derrière les autres, le dernier dans l'ordre (comme avant) ; recréé s'il a bougé.
  if (originPin && (!origin || originPin.getLatLng().lat !== origin.lat || originPin.getLatLng().lng !== origin.lon)) { pins.removeLayer(originPin); originPin = null; }
  if (origin && !originPin) originPin = L.marker([origin.lat, origin.lon], { icon: pinIcon("origin"), keyboard: false, interactive: false, zIndexOffset: -1000 }).addTo(pins);
  else if (originPin) { const el = originPin.getElement(); if (el && el.parentNode) el.parentNode.append(el); }
  paintHot(); // départ effacé, fiche ouverte ou filtrée : marqueurs rouges et trait suivent
}

function onMapClick(e) {
  if (!isOpen) return;
  // Un clic sur un marqueur est traité par le marqueur (voir drawPins) : la carte ne le reprend pas.
  const ll = e.latlng.wrap();
  // Fiche ouverte : un clic ne fait rien, sauf après « Placer sur la carte » (placement demandé pour un lieu).
  if (editing) {
    if (!arming) return;
    const slot = arming;
    disarm();
    setSlotPoint(slot, ll.lat, ll.lng, true);
    slot.input.focus();
    return;
  }
  if (e.originalEvent && e.originalEvent.target instanceof Element && e.originalEvent.target.closest(".leaflet-marker-icon")) return;
  choose(null); // clic sur un endroit vide de la carte : plus de fiche choisie
  const box = document.createElement("div");
  const b = document.createElement("button");
  b.type = "button"; b.id = "searchHere"; b.className = "primary"; b.textContent = t("carnet.searchHere");
  b.addEventListener("click", () => {
    map.closePopup();
    if ($("where").value === placeText) $("where").value = "";
    placeText = null;
    setOrigin({ lat: ll.lat, lon: ll.lng, label: null });
  });
  box.append(b);
  L.popup({ closeButton: true, autoPan: true }).setLatLng(e.latlng).setContent(box).openOn(map);
}

/* ---------- Formulaire d'une fiche ---------- */

// Emplacements de lieu du formulaire : le principal (#pfCity, toujours là) et jusqu'à quatre autres,
// chacun avec son champ de ville en combobox, son point déplaçable et sa ligne d'aide.
function slotNote(slot) {
  // Un mot d'état (« Ville », « Pays », « À la main ») ; sans point, rien. Puis, selon l'état, un lien au plus.
  slot.note.textContent = "";
  if (hasCoords(slot)) {
    const sr = document.createElement("span");
    sr.className = "sr"; sr.textContent = t("carnet.f.state.sr");
    const badge = document.createElement("span");
    badge.className = "place-state";
    badge.textContent = t(slot.manual ? "carnet.f.state.manual" : slot.whole ? "carnet.f.state.country" : "carnet.f.state.city");
    if (slot.whole && !slot.manual) badge.title = t(capitalOf(slot.country) ? "carnet.f.point.country" : "carnet.f.point.countryMain");
    slot.note.append(sr, badge);
  }
  // Ville d'un pays connu : « Tout le pays » en fait le pays entier (point : la capitale).
  if (hasCoords(slot) && !slot.whole && !slot.manual && slot.country && countryPoint(slot.country)) {
    const w = document.createElement("button");
    w.type = "button"; w.className = "link inline whole-country"; w.textContent = t("carnet.f.wholeCountry");
    w.setAttribute("aria-label", t("carnet.f.wholeCountry.aria", { country: countryName(slot.country, LANG) }));
    w.addEventListener("click", () => { setWhole(slot, slot.country); slot.input.focus(); });
    slot.note.append(" ", w);
  }
  const city = slot.manual && hasCoords(slot) && (slot.whole ? countryPoint(slot.country) : cityOf(slot));
  if (!city) return;
  // Point placé à la main : « Revenir à la ville » le replace sur la ville du lieu.
  const b = document.createElement("button");
  b.type = "button"; b.className = "link inline reset-point"; b.textContent = t(!slot.whole ? "carnet.f.point.reset" : capitalOf(slot.country) ? "carnet.f.point.resetCountry" : "carnet.f.point.resetCountryMain");
  b.addEventListener("click", () => {
    setSlotPoint(slot, city.lat, city.lon, false);
    map.setView([city.lat, city.lon], Math.max(map.getZoom(), 9), { animate: false });
    slot.input.focus();
  });
  slot.note.append(" ", b);
}
// Le point d'un pays est-il sa capitale (et non sa ville principale, faute de capitale connue) ?
const capitalOf = (cc) => { const pt = countryPoint(cc); return !pt || pt.capital; };
// Le lieu devient le pays entier `cc` : libellé « Pays (tout le pays) », point de sa capitale (indicatif).
function setWhole(slot, cc) {
  const pt = countryPoint(cc);
  if (!pt) return;
  slot.whole = true; slot.country = cc;
  slot.input.value = wholeLabel(cc);
  setSlotPoint(slot, pt.lat, pt.lon, false);
  if (slot === mainSlot) phoneHint();
}
// La ville d'un lieu dans l'index (même nom, même pays s'il est connu), ou null.
function cityOf(slot) {
  const n = normalizePlace(slot.input.value || "");
  if (!n) return null;
  return searchPlaces(slot.input.value, 50).find((pl) => normalizePlace(pl.name) === n && (!slot.country || pl.country === slot.country)) || null;
}

function setSlotPoint(slot, lat, lon, manual) {
  Object.assign(slot, { lat, lon, manual });
  if (!slot.pin) {
    const main = editing && slot === editing.slots[0];
    slot.pin = L.marker([lat, lon], { icon: pinIcon(main ? "editing" : "editing extra"), draggable: true, keyboard: false, autoPan: true }).addTo(map);
    slot.pin.on("dragend", () => { const ll = slot.pin.getLatLng().wrap(); Object.assign(slot, { lat: ll.lat, lon: ll.lng, manual: true }); slotNote(slot); });
  } else slot.pin.setLatLng([lat, lon]);
  slotNote(slot);
}
function dropSlotPoint(slot) {
  if (slot.pin) { slot.pin.remove(); slot.pin = null; }
  slot.lat = slot.lon = null;
}

// Branche un emplacement : propositions de lieux (villes et pays entiers), ville retapée.
function wireSlot(slot) {
  slot.combo = placeCombo(slot.input, slot.list, (pl) => {
    if (pl.whole) { setWhole(slot, pl.country); map.setView([pl.lat, pl.lon], Math.min(Math.max(map.getZoom(), 5), 6), { animate: false }); return; }
    slot.whole = false;
    slot.input.value = pl.name;
    slot.country = pl.country;
    setSlotPoint(slot, pl.lat, pl.lon, false);
    map.setView([pl.lat, pl.lon], Math.max(map.getZoom(), 9), { animate: false });
    if (slot === mainSlot) phoneHint(); // le pays par défaut du numéro a changé
  });
  // Ville retapée sans choix : le pays et le point de l'ancienne ville ne valent plus.
  slot.input.addEventListener("input", () => {
    if (!editing) return;
    slot.country = ""; slot.whole = false;
    if (!slot.manual) dropSlotPoint(slot);
    slotNote(slot);
    if (slot === mainSlot) phoneHint();
  });
  // Pays entier : la première frappe remplace tout le libellé « Pays (tout le pays) » (on ne le corrige pas lettre à lettre).
  slot.input.addEventListener("beforeinput", (e) => {
    // Couper : laissé tel quel (le texte va au presse-papiers ; le lieu cesse d'être un pays entier à l'input qui suit).
    if (!slot.whole || !e.inputType || e.inputType === "deleteByCut") return;
    slot.input.value = "";
    if (e.inputType.startsWith("delete")) { e.preventDefault(); slot.input.dispatchEvent(new Event("input", { bubbles: true })); }
  });
}

// Placement sur demande : « Placer sur la carte » arme un lieu ; le clic suivant sur la carte place son point,
// puis tout redevient inerte. Échap, ou le même bouton, annule. Un seul lieu armé à la fois.
let arming = null;
function armButton(slot, aria) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "link inline place-arm"; b.textContent = t("carnet.f.place");
  b.setAttribute("aria-pressed", "false");
  if (aria) b.setAttribute("aria-label", aria);
  b.addEventListener("click", () => (arming === slot ? disarm() : arm(slot)));
  return b;
}
function arm(slot) {
  disarm();
  arming = slot;
  slot.arm.setAttribute("aria-pressed", "true");
  slot.armLine.classList.add("arming");
  $("map").classList.add("placing");
  $("mapHint").textContent = t("carnet.f.placeHint");
  if (narrowMq.matches) $("map").scrollIntoView({ block: "nearest" }); // petit écran : la carte sous les yeux
}
function disarm() {
  if (!arming) return;
  const slot = arming;
  arming = null;
  slot.arm.setAttribute("aria-pressed", "false");
  slot.armLine.classList.remove("arming");
  $("map").classList.remove("placing");
  $("mapHint").textContent = ""; // la ligne reste dans la page (vide) : sa prochaine consigne est annoncée
}


// Remplit un emplacement avec un lieu enregistré (ville, ou pays entier) ; un point déplacé à la main le reste.
function fillSlot(slot, place) {
  slot.whole = place.whole === true;
  slot.input.value = slot.whole ? wholeLabel(place.country) : place.city;
  slot.country = place.country;
  if (!hasCoords(place)) return;
  const cap = slot.whole && countryPoint(place.country);
  const manual = slot.whole ? !(cap && distanceKm(cap, place) < 1) : !isCityPoint(place); // pays : à moins de 1 km de sa capitale, pas déplacé
  setSlotPoint(slot, place.lat, place.lon, manual);
}
const mainSlot = { input: null, list: null, note: null, row: null, combo: { close() {} }, country: "", lat: null, lon: null, manual: false, pin: null };
let slotSerial = 0;

function addPlaceRow(place) {
  const k = ++slotSerial;
  const row = document.createElement("div");
  row.className = "place-row";
  const lbl = document.createElement("label");
  lbl.className = "lbl"; lbl.htmlFor = "pfCity" + k;
  const line = document.createElement("div");
  line.className = "place-line";
  const box = document.createElement("div");
  box.className = "where-box";
  const input = document.createElement("input");
  input.id = "pfCity" + k;
  input.autocomplete = "off"; input.spellcheck = false;
  input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false"); input.setAttribute("aria-controls", "pfCityList" + k);
  input.setAttribute("aria-describedby", "pfPoint" + k);
  const list = document.createElement("ul");
  list.id = "pfCityList" + k; list.className = "suggest"; list.hidden = true;
  list.setAttribute("role", "listbox"); list.setAttribute("aria-label", t("carnet.places"));
  box.append(input, list);
  const rm = document.createElement("button");
  rm.type = "button"; rm.className = "secondary remove-place"; rm.textContent = t("carnet.f.removePlace");
  line.append(box, rm);
  const note = document.createElement("p");
  note.id = "pfPoint" + k; note.className = "help small";
  const armLine = document.createElement("p");
  armLine.className = "arm-line";
  row.append(lbl, line, note, armLine);
  $("pfPlaces").append(row);
  const slot = { input, list, note, row, label: lbl, remove: rm, armLine, country: "", lat: null, lon: null, manual: false, pin: null };
  slot.arm = armButton(slot);
  armLine.append(slot.arm);
  editing.slots.push(slot);
  wireSlot(slot);
  rm.addEventListener("click", () => removeSlot(slot));
  if (place) fillSlot(slot, place);
  slotNote(slot);
  renumberSlots();
  return slot;
}

function removeSlot(slot) {
  if (!editing) return;
  const i = editing.slots.indexOf(slot);
  if (i < 1) return;
  if (arming === slot) disarm();
  slot.combo.close();
  dropSlotPoint(slot);
  slot.row.remove();
  editing.slots.splice(i, 1);
  renumberSlots(); // le lieu retiré n'est plus actif : le principal le redevient
  (editing.slots[i] ? editing.slots[i].input : $("pfAddPlace")).focus();
}

// Étiquettes distinctes (« Lieu 2 », « Lieu 3 »…) et bouton « Ajouter un lieu » caché à la limite.
function renumberSlots() {
  editing.slots.forEach((slot, i) => {
    if (!slot.row) return;
    slot.label.textContent = t("carnet.f.placeN", { n: i + 1 });
    slot.remove.setAttribute("aria-label", t("carnet.f.removePlace.aria", { n: i + 1 }));
    slot.arm.setAttribute("aria-label", t("carnet.f.place.aria", { n: i + 1 }));
  });
  $("pfAddPlace").hidden = editing.slots.length >= Carnet.MAX_PLACES;
}

function openForm(id) {
  const p = id ? people.find((x) => x.id === id) : null;
  if (id && !p) return;
  if (editing) clearSlots();
  map.closePopup(); // « Chercher ici » laissé ouvert : refermé
  Object.assign(mainSlot, { country: "", lat: null, lon: null, manual: false, pin: null, whole: false });
  editing = { id: p ? p.id : "", slots: [mainSlot] };
  const places = p ? placesOf(p) : [];
  const main = places[0] || { city: "", country: "", lat: null, lon: null };
  $("pfTitle").textContent = t(p ? "carnet.f.edit" : "carnet.f.new");
  $("pfFirst").value = p ? p.firstName : "";
  $("pfLast").value = p ? p.lastName : "";
  $("pfEmail").value = p ? p.email : "";
  $("pfPhone").value = p ? p.phone : "";
  phoneHint();
  mainSlot.whole = false;
  $("pfCity").value = main.city;
  mainSlot.country = main.country;
  $("pfNotes").value = p ? p.notes : "";
  $("pfWebsite").value = p ? p.website || "" : "";
  $("pfLinks").value = p && Array.isArray(p.links) ? p.links.join("\n") : "";
  $("formMsg").textContent = "";
  $("pfDelete").hidden = !p;
  $("listPane").hidden = $("listBar").hidden = true;
  $("setBtn").disabled = true; // pas d'import ni d'export pendant la modification d'une fiche
  $("personForm").hidden = false;
  placeMap(); // petit écran : la carte vient près des lieux
  if (places[0]) fillSlot(mainSlot, main); // point déplacé à la main : il le reste
  if (!hasCoords(mainSlot)) slotNote(mainSlot);
  for (const pl of places.slice(1)) addPlaceRow(pl);
  fitForm();
  renumberSlots();
  render();
  $("personForm").closest(".side").scrollTop = 0; // le formulaire s'ouvre par son début
  $("pfFirst").focus();
}

// Formulaire ouvert : la carte cadre tous les lieux de la fiche qui ont un point (un seul : centré dessus).
function fitForm() {
  if (!editing || !map) return;
  const pts = editing.slots.filter(hasCoords).map((sl) => [sl.lat, sl.lon]);
  if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [48, 48], paddingBottomRight: [48, 64], maxZoom: 11, animate: false });
  else if (pts.length) map.setView(pts[0], Math.max(map.getZoom(), 9), { animate: false });
}
// Retire les emplacements en plus et tous les points du formulaire.
function clearSlots() {
  disarm();
  for (const slot of editing.slots) { slot.combo.close(); dropSlotPoint(slot); if (slot.row) slot.row.remove(); }
  editing.slots = [mainSlot];
}

// Ferme le formulaire ; `refocus` ramène le focus sur la fiche (ou sur « Ajouter »).
function closeForm(refocus = true) {
  const id = editing && editing.id;
  if (editing) clearSlots();
  editing = null;
  $("pfPlaces").textContent = "";
  $("personForm").reset();
  $("formMsg").textContent = "";
  $("pfSave").disabled = false;
  $("personForm").hidden = true;
  $("listPane").hidden = $("listBar").hidden = false;
  $("setBtn").disabled = false;
  placeMap();
  render();
  takePendingCode(); // un code collé pendant la modification attendait
  redactionPending(); // une version de la rédaction arrivée pendant la modification attendait aussi
  if (!refocus) return;
  const li = id && $("people").querySelector(`li[data-id="${CSS.escape(id)}"] .edit`); // retour sur « Modifier »
  (li || $("addBtn")).focus();
}

// Le point du lieu est-il celui d'une ville du même nom (et non un point placé à la main) ?
function isCityPoint(p) {
  const n = normalizePlace(p.city || "");
  return !!n && searchPlaces(p.city, 50).some((pl) => normalizePlace(pl.name) === n && Math.abs(pl.lat - p.lat) < 1e-6 && Math.abs(pl.lon - p.lon) < 1e-6);
}

// « numéro à vérifier » sous le champ, si le numéro tapé n'est pas valable (avec le pays du lieu principal,
// sinon celui de la langue). Une indication seulement : l'enregistrement n'est jamais refusé.
function phoneHint() {
  const ok = !editing || phoneInfo($("pfPhone").value, mainSlot.country).valid !== false;
  $("pfPhoneHint").textContent = ok ? "" : t("carnet.phone.check");
}

// Site et liens du formulaire, vérifiés : { website, links } ou { error, focus }. Une adresse refusée
// (http, javascript:, data:, illisible, trop longue) est dite, avec le champ ou le numéro du lien.
function readWebFields() {
  const bad = (r, field, focus) => ({ error: t("carnet.err.url." + r.error, { field }), focus });
  const w = cleanUrl($("pfWebsite").value);
  if (w.error) return bad(w, t("carnet.f.website"), "pfWebsite");
  const lines = $("pfLinks").value.split("\n").map((x) => x.trim()).filter(Boolean);
  if (lines.length > LINKS_MAX) return { error: t("carnet.err.url.many"), focus: "pfLinks" };
  const links = [];
  for (let i = 0; i < lines.length; i++) {
    const r = cleanUrl(lines[i]);
    if (r.error) return bad(r, t("carnet.f.linkN", { n: i + 1 }), "pfLinks");
    links.push(r.url);
  }
  return { website: w.url, links };
}

// Ville tapée sans choisir de proposition : une proposition du même nom s'il y en a une.
function resolveTypedCity(slot) {
  const city = slot.input.value.trim();
  if (!city || slot.whole || slot.country || slot.manual) return;
  const same = searchPlaces(city, 8).find((pl) => normalizePlace(pl.name) === normalizePlace(city));
  if (same) { slot.country = same.country; setSlotPoint(slot, same.lat, same.lon, false); }
}

async function onSave(e) {
  e.preventDefault();
  if (!Carnet.isUnlocked()) return onLocked();
  const msg = $("formMsg");
  if (!$("pfLast").value.trim()) { msg.textContent = t("carnet.err.name"); $("pfLast").focus(); return; }
  const web = readWebFields();
  if (web.error) { msg.textContent = web.error; $(web.focus).focus(); return; }
  editing.slots.forEach(resolveTypedCity);
  const places = editing.slots.map((sl) => (sl.whole ? { city: "", country: sl.country, lat: sl.lat, lon: sl.lon, whole: true } : { city: sl.input.value, country: sl.country, lat: sl.lat, lon: sl.lon }));
  const input = {
    id: editing.id || undefined,
    firstName: $("pfFirst").value, lastName: $("pfLast").value, email: $("pfEmail").value, phone: $("pfPhone").value,
    places, website: web.website, links: web.links, notes: $("pfNotes").value,
  };
  $("pfSave").disabled = true; msg.textContent = "";
  let saved;
  try { saved = await writeOp(Carnet.save(input)); } catch (err) {
    if (lockedByOther(err)) return;
    msg.textContent = errText(err, "save"); // l'échec se dit, le formulaire reste ouvert
    $("pfSave").disabled = false;
    return;
  }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.savedLocked"));
  people = Carnet.list();
  editing.id = saved.id;
  closeForm();
  focusRow(saved.id);
  say(t("carnet.saved"), "ok");
  if (!input.id) redactionOfferLinks(); // nouvelle fiche personnelle : peut-être déjà dans le carnet de la rédaction
}

async function onDelete() {
  const id = editing && editing.id;
  if (!id) return;
  const index = visiblePeople().findIndex((p) => p.id === id);
  let removed;
  try { removed = await writeOp(Carnet.remove(id)); } catch (err) {
    if (!lockedByOther(err)) $("formMsg").textContent = errText(err, "remove");
    return;
  }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  startUndo(removed, Math.max(0, index));
  editing.id = "";
  closeForm(false);
  $("people").querySelector(".undo-row button")?.focus();
}

/* ---------- Suppression annulable ---------- */

function startUndo(person, index) {
  stopUndo();
  undo = { person, index };
  // En pause tant que la souris est sur la ligne ou qu'elle a le focus clavier (.cd-zone).
  startCountdown("undo", () => {
    // Offre expirée : le focus qui était sur la ligne va à la fiche suivante, sinon à « Ajouter ».
    const zone = $("people").querySelector(".undo-row");
    const hadFocus = !!zone && zone.contains(document.activeElement), idx = undo.index;
    stopUndo(); render();
    if (hadFocus) ($("people").children[idx]?.querySelector(".who") || $("addBtn")).focus();
  }, undoMs);
  say(`${t("carnet.deleted", { name: fullName(person) })} ${t("undo.hint", { n: undoMs / 1000 })}`, "sr");
}
function stopUndo() { stopCountdown("undo"); undo = null; }
function undoRow() {
  const li = document.createElement("li");
  li.className = "undo-row cd-zone";
  const text = document.createElement("span");
  text.textContent = t("carnet.deleted", { name: fullName(undo.person) });
  const btn = document.createElement("button"); // le bouton de la fenêtre : « ↶ Annuler · 10 », en pastille (shared.js)
  btn.type = "button"; btn.className = "cd-btn";
  countdownContent(btn, "undo", t("undo.action"));
  btn.setAttribute("aria-label", t("undo.action"));
  btn.addEventListener("click", doUndo);
  li.append(text, btn);
  // Un seul flash rouge à l'apparition de la trace (comme le vert d'un ajout) ; une liste refaite entre-temps le
  // reprend où il en est, sans le rejouer.
  undo.shown ??= performance.now();
  const age = performance.now() - undo.shown;
  if (age < 1600) { li.classList.add("flash-del"); li.style.animationDelay = `-${Math.round(age)}ms`; }
  return li;
}
async function doUndo() {
  if (!undo) return;
  const { person } = undo;
  try { await writeOp(Carnet.restore(person)); } catch (err) { if (!lockedByOther(err)) say(errText(err, "restore"), "err"); return; } // l'offre reste
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  stopUndo();
  people = Carnet.list();
  render();
  focusRow(person.id);
  say(t("carnet.undone"), "ok");
}

/* ---------- Changer la phrase secrète ---------- */

async function onChangePass(e) {
  e.preventDefault();
  const oldP = $("cpOld").value, newP = $("cpNew").value, msg = $("cpMsg");
  if (!oldP) { msg.textContent = t("carnet.err.empty"); $("cpOld").focus(); return; }
  if (newP.length < MIN_PASS) { msg.textContent = t("carnet.err.short"); $("cpNew").focus(); return; }
  if (newP !== $("cpNew2").value) { msg.textContent = t("carnet.err.mismatch"); $("cpNew2").focus(); return; }
  const btn = $("cpGo");
  btn.disabled = true; msg.textContent = "";
  try { await writeOp(Carnet.changePassphrase(oldP, newP)); } catch (err) {
    if (lockedByOther(err)) return;
    msg.textContent = errText(err, "changePass");
    $("cpOld").select();
    return;
  } finally { btn.disabled = false; }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.cp.done"));
  $("passDialog").close();
  $("cpForm").reset();
  say(t("carnet.cp.done"), "ok");
}

/* ---------- Carte sur petit écran ---------- */

// Sous 860 px, la liste d'abord (recherche, nombre de fiches et actions, fiches), puis la carte (40 % de la hauteur),
// repliable par « Masquer la carte » ; à la largeur d'une colonne latérale (moins de 600 px), elle commence repliée.
// Un clic sur une fiche la déplie et la ramène dans la vue. Dans le formulaire, elle vient sous les lieux et reste
// affichée (un clic y place le point).
const narrowMq = matchMedia("(max-width: 859px)"), panelMq = matchMedia("(max-width: 599px)");
let mapChosen = false; // la personne a replié ou déplié la carte : son choix l'emporte
let mapOff = panelMq.matches; // carte repliée (petit écran, liste)
const mapHidden = () => narrowMq.matches && mapOff && !editing;
function placeMap() {
  const col = $("mapCol"), inForm = narrowMq.matches && !!editing;
  // Étroit, hors formulaire : la carte vient sous la liste.
  if (inForm) { if (col.parentElement !== $("pfMapSlot")) $("pfMapSlot").append(col); }
  else if (narrowMq.matches) { if (col.previousElementSibling !== $("listPane")) $("listPane").after(col); }
  else if (col.parentElement !== $("bookView")) $("bookView").append(col);
  // Sous 860 px, la mention « Lieux : GeoNames » va en bas de la colonne : la carte touche la recherche.
  const credits = document.querySelector(".credits"), creditsHome = narrowMq.matches ? document.querySelector(".side") : col;
  if (credits.parentElement !== creditsHome) creditsHome.append(credits);
  const hidden = mapHidden();
  document.body.classList.toggle("map-off", hidden);
  $("mapToggle").hidden = inForm;
  $("mapToggle").textContent = t(hidden ? "carnet.map.show" : "carnet.map.hide");
  $("mapToggle").setAttribute("aria-expanded", String(!hidden));
  if (map && !hidden) {
    map.invalidateSize({ animate: false });
    if (editing) fitForm(); // formulaire : tous ses lieux
    else if (fitLater) fitOrigin();
  }
}
function wireMapPlace() {
  $("mapToggle").addEventListener("click", () => { mapOff = !mapOff; mapChosen = true; placeMap(); });
  narrowMq.addEventListener("change", () => { fitLater = !!origin; placeMap(); }); // la carte change de taille : cadrer de nouveau
  panelMq.addEventListener("change", () => { if (!mapChosen) { mapOff = panelMq.matches; placeMap(); } });
  placeMap();
}

/* ---------- Largeur de la liste ---------- */

// Poignée entre la liste et la carte : la souris la glisse, les flèches la déplacent de 20 px, Début / Fin vont aux
// bornes (300 px, 60 % de la fenêtre), double-clic : largeur d'origine. Retenue dans chrome.storage.local.
const LIST_WIDTH_KEY = "carnetListWidth";
const LIST_MIN = 300, LIST_STEP = 20;
let listWidth = null; // null : largeur d'origine (feuille de style)
const listMax = () => Math.max(LIST_MIN, Math.round(window.innerWidth * 0.6));
function applyListWidth(w, save) {
  const side = $("listCol"), handle = $("colResize");
  listWidth = w === null ? null : Math.min(listMax(), Math.max(LIST_MIN, Math.round(w)));
  side.style.width = listWidth === null ? "" : listWidth + "px";
  handle.title = t("carnet.resize.title");
  handle.setAttribute("aria-valuemin", String(LIST_MIN));
  handle.setAttribute("aria-valuemax", String(listMax()));
  handle.setAttribute("aria-valuenow", String(Math.round(side.getBoundingClientRect().width) || listWidth || LIST_MIN));
  if (map) requestAnimationFrame(() => map.invalidateSize({ animate: false }));
  if (save) (listWidth === null ? chrome.storage.local.remove(LIST_WIDTH_KEY) : chrome.storage.local.set({ [LIST_WIDTH_KEY]: listWidth })).catch(() => {});
}
function wireResize() {
  const handle = $("colResize"), side = $("listCol");
  const now = () => side.getBoundingClientRect().width;
  handle.addEventListener("keydown", (e) => {
    const to = { ArrowLeft: now() - LIST_STEP, ArrowRight: now() + LIST_STEP, Home: LIST_MIN, End: listMax() }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    applyListWidth(to, true);
  });
  handle.addEventListener("dblclick", () => applyListWidth(null, true));
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const x0 = e.clientX, w0 = now();
    handle.classList.add("dragging"); document.body.classList.add("col-dragging");
    const move = (ev) => applyListWidth(w0 + ev.clientX - x0, false);
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.classList.remove("dragging"); document.body.classList.remove("col-dragging");
      applyListWidth(now(), true);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up, { once: true });
    handle.addEventListener("pointercancel", up, { once: true });
  });
  window.addEventListener("resize", () => applyListWidth(listWidth, false)); // fenêtre rétrécie : 60 % au plus
  chrome.storage.local.get(LIST_WIDTH_KEY).then((d) => applyListWidth(typeof d[LIST_WIDTH_KEY] === "number" ? d[LIST_WIDTH_KEY] : null, false)).catch(() => applyListWidth(null, false));
}

/* ---------- Mise en route ---------- */

function wire() {
  $("lockForm").addEventListener("submit", onLockSubmit);
  $("pass1").addEventListener("input", strength);
  $("pass1").addEventListener("input", () => ensurePlaces(), { once: true }); // les lieux se chargent pendant la frappe
  placeCombo($("where"), $("placeList"), (pl) => {
    $("where").value = placeText = pl.whole ? wholeLabel(pl.country) : pl.name;
    setOrigin({ lat: pl.lat, lon: pl.lon, country: pl.country, label: pl.whole ? wholeLabel(pl.country) : `${pl.name} (${countryName(pl.country, LANG)})` });
  });
  // Code collé dans le champ de recherche : jamais cherché. Code de fiches → aperçu de l'import, puis le champ est vidé ;
  // code d'agences → où le coller. Écouté avant les propositions de lieux (phase de capture).
  $("where").addEventListener("input", (e) => {
    const v = $("where").value;
    const fiches = CARNET_CODE_HINT_RE.test(v), agences = SHARE_HINT_RE.test(v);
    if (!fiches && !agences) return;
    e.stopImmediatePropagation();
    $("where").value = "";
    renderTyping();
    if (agences) { offerAgencies(v, "list"); return; } // avis et « Ouvrir les agences », comme dans les Réglages
    importCode(v).then((done) => { if (!done) say(t("carnet.code.broken"), "err"); });
  }, true);
  $("where").addEventListener("input", renderTyping);
  $("originClear").addEventListener("click", () => {
    if ($("where").value === placeText) $("where").value = "";
    placeText = null;
    setOrigin(null);
    $("where").focus();
  });
  $("addBtn").addEventListener("click", () => openForm(null));
  wireListKeys();
  new ResizeObserver(onListResize).observe($("people")); // largeur de la liste (poignée, fenêtre, formulaire refermé)
  $("selBtn").addEventListener("click", () => setSelecting(!selecting));
  // Hauteur de l'en-tête collant de la liste : ce qui prend le focus défile sous lui, pas dessous (scroll-padding, carnet.css).
  new ResizeObserver(([e]) => document.documentElement.style.setProperty("--list-top-h", `${Math.round(e.borderBoxSize[0].blockSize)}px`)).observe($("listTop"));
  // Filet et ombre sous l'en-tête dès que les fiches passent dessous (pix-sticky, pix.css), comme dans la fenêtre :
  // côte à côte, la colonne a défilé ; sous 860 px, la page a défilé jusqu'à coller l'en-tête en haut.
  const markStuck = () => $("listTop").classList.toggle("stuck", narrowMq.matches ? scrollY > 0 && $("listTop").getBoundingClientRect().top < 1 : $("listCol").scrollTop > 0);
  $("listCol").addEventListener("scroll", markStuck, { passive: true });
  addEventListener("scroll", markStuck, { passive: true });
  narrowMq.addEventListener("change", markStuck);
  markStuck();
  $("selShare").addEventListener("click", () => shareNow(selectedIds()));
  $("personForm").addEventListener("submit", onSave);
  $("pfCancel").addEventListener("click", cancelForm);
  $("pfDelete").addEventListener("click", onDelete);
  $("personForm").addEventListener("keydown", (e) => { if (e.key === "Escape" && !arming) { e.preventDefault(); cancelForm(); } });
  // Échap annule un placement demandé (depuis le formulaire comme depuis la carte), sans fermer la fiche.
  // Une liste de lieux ouverte se ferme d'abord (son champ la gère) ; l'Échap suivant annule le placement.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !arming) return;
    if (e.target instanceof Element && e.target.getAttribute("aria-expanded") === "true") return;
    e.preventDefault(); e.stopPropagation(); const s = arming; disarm(); s.arm.focus();
  }, true);
  // Au clavier : lieu armé et carte sous le focus, Entrée place le point au centre de la carte.
  $("map").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !arming || e.target !== $("map")) return;
    e.preventDefault();
    const c = map.getCenter().wrap(), slot = arming;
    disarm(); setSlotPoint(slot, c.lat, c.lng, true); slot.input.focus();
  });
  Object.assign(mainSlot, { input: $("pfCity"), list: $("pfCityList"), note: $("pfPoint"), armLine: $("pfArmLine") });
  mainSlot.arm = armButton(mainSlot, t("carnet.f.place.main"));
  $("pfArmLine").append(mainSlot.arm);
  wireSlot(mainSlot);
  $("pfPhone").addEventListener("blur", phoneHint);
  $("pfPhone").addEventListener("input", () => { if ($("pfPhoneHint").textContent) phoneHint(); }); // l'indication part dès que c'est bon
  $("pfAddPlace").addEventListener("click", () => {
    if (!editing || editing.slots.length >= Carnet.MAX_PLACES) return;
    addPlaceRow(null).input.focus();
  });
  $("changePass").addEventListener("click", () => { $("cpForm").reset(); $("cpMsg").textContent = ""; $("passDialog").showModal(); });
  $("cpForm").addEventListener("submit", onChangePass);
  $("cpCancel").addEventListener("click", () => $("passDialog").close());
  $("lockNow").addEventListener("click", () => { Carnet.lock(); onLocked(); });
  map.on("click", onMapClick);
  // Échap, aucune fenêtre ni aucun menu ouvert, pas de modification en cours : plus de fiche choisie.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || !chosenId || editing || !isOpen) return;
    if (document.querySelector("dialog[open], .pix-menu:not([hidden]), .suggest:not([hidden])")) return;
    choose(null);
  });
  chrome.storage.session.onChanged.addListener((c) => { if ([CARNET_PENDING_KEY, CARNET_PENDING_ENV_KEY].some((k) => c[k] && c[k].newValue)) takePendingCode(); });
  document.addEventListener("visibilitychange", takePendingCode);
  document.addEventListener("close", (e) => { if (e.target instanceof HTMLDialogElement) { redactionPending(); takePendingCode(); } }, true); // « close » ne remonte pas : capturé

  // Chaque saisie ou clic repousse le verrou ; un verrou tombé entre-temps (ou dû, au retour de
  // veille) est montré tout de suite.
  const idle = () => { Carnet.checkIdle(); return isOpen && !Carnet.isUnlocked(); };
  for (const type of ["input", "click", "keydown"]) {
    document.addEventListener(type, () => { if (idle()) onLocked(); else Carnet.touch(); }, true);
  }
  setInterval(() => { if (idle()) onLocked(); }, 1000); // verrou d'inactivité, à l'horloge
  addEventListener("pagehide", () => { Carnet.lock(true); onLocked(); }); // la clé de session reste : un rechargement rouvre le carnet

  watchSetting(UNDO_DELAY_KEY, (v) => { undoMs = undoDelay(v) * 1000; });
}

/* ---------- Ouvert par la page Rédaction ----------
   carnet.html#redaction : la page Rédaction attend ce carnet (à créer ou à ouvrir) ; une ligne dit d'y revenir, son
   bouton met l'onglet Rédaction devant (sans le recharger). */
function renderBackToRedaction() { $("backToRedaction").hidden = location.hash !== "#redaction"; }
addEventListener("hashchange", renderBackToRedaction);
$("backToRedactionGo").addEventListener("click", () => {
  openExtensionTab("redaction.html").catch((e) => console.error("Page Rédaction :", e));
});
renderBackToRedaction();

/* ---------- Carnet de la rédaction ---------- */

// Fiches de la rédaction (lecture seule) et versions personnelles : carnet-store.js. Ici, la partie Carnet en attente
// (appliquée au déverrouillage, ou dès qu'elle arrive carnet ouvert), le code d'invitation demandé quand aucune clé de
// lecture ne convient, les doublons proposés au lien, la comparaison d'une fiche mise à jour et le retrait de l'ensemble. Rien ne se fait si l'option est décochée.
const RED_ON_KEY = "redactionEnabled", RED_PENDING_KEY = "redactionPendingCarnet";
const RED_FIELDS = ["firstName", "lastName", "email", "phone", "places", "website", "links", "notes"];
let redBusy = false; // une application à la fois
let redLater = null; // version remise à plus tard (« Plus tard ») : pas redemandée avant le prochain déverrouillage

// Le carnet contient-il des fiches de la rédaction (visibles, ou masquées par une version personnelle) ?
const hasRedaction = () => people.some((p) => p.redaction || p.origin);

async function redactionPending() {
  if (redBusy || !isOpen || !Carnet.isUnlocked()) return;
  redBusy = true;
  try {
    const st = await chrome.storage.local.get([RED_ON_KEY, RED_PENDING_KEY]);
    const pending = st[RED_PENDING_KEY];
    if (st[RED_ON_KEY] !== true || !pending || typeof pending !== "object") return;
    if (redLater !== null && redLater === pending.version) return;
    if (!isOpen || !Carnet.isUnlocked() || !$("personForm").hidden || document.querySelector("dialog[open]")) return; // relancé à la fermeture
    let r;
    try { r = await writeOp(Carnet.applyRedaction(pending)); } catch (err) {
      // bad-envelope (attente illisible) : rien n'est appliqué, sans message ; tout autre échec se dit.
      if (!lockedByOther(err) && !(err && err.message === "bad-envelope")) say(errText(err, "save"), "err");
      return;
    }
    if (r.ok) return redactionApplied(r);
    if ((r.reason === "need-code" || r.reason === "code-changed") && isOpen && !document.querySelector("dialog[open]")) openRedCode(pending, r.reason);
  } finally { redBusy = false; }
}

// Doublons à proposer au lien (redactionMatches), hors partie Carnet tout juste appliquée (redactionApplied les montre) :
// à l'ouverture du carnet et après l'ajout d'une fiche personnelle. Rien si l'option est décochée, si une fenêtre ou
// le formulaire est ouvert. « Fermer » les remet à la prochaine ouverture ; « Ce n'est pas la même personne » est retenu.
async function redactionOfferLinks() {
  if (!isOpen || !Carnet.isUnlocked()) return;
  if ((await chrome.storage.local.get(RED_ON_KEY))[RED_ON_KEY] !== true) return;
  if (!isOpen || !Carnet.isUnlocked() || !$("personForm").hidden || document.querySelector("dialog[open]")) return;
  const matches = Carnet.redactionMatches();
  if (matches.length) openLinks(matches);
}

function redactionApplied(r) {
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  render();
  say(t("carnet.redaction.applied"), "ok");
  if (r.links && r.links.length) openLinks(r.links);
}

// Code d'invitation : aucune clé de lecture ici (code collé sans carnet, puis Chrome fermé ; carnet activé plus tard),
// ou code changé par l'admin. La clé du code est passée en octets à applyRedaction ; « Plus tard » : l'attente reste.
function openRedCode(pending, reason) {
  const dlg = $("redCodeDialog");
  $("rkForm").reset();
  $("rkMsg").textContent = "";
  $("rkText").textContent = t(reason === "code-changed" ? "carnet.redaction.code.changed" : "carnet.redaction.code.need");
  dlg.dataset.version = String(pending.version);
  dlg.dataset.newsroom = pending.newsroomId;
  dlg.showModal();
  $("rkCode").focus();
}
async function onRedCode(e) {
  e.preventDefault();
  const dlg = $("redCodeDialog"), text = $("rkCode").value.trim(), msg = $("rkMsg");
  const bad = (key) => { msg.textContent = t(key); $("rkCode").select(); };
  if (!text) { msg.textContent = t("carnet.redaction.code.empty"); $("rkCode").focus(); return; }
  const code = redactionInviteDecode(text);
  if (!code.ok) return bad(redactionCodeProblem(text, "carnet.redaction.code.format"));
  if (code.invite.newsroom.id !== dlg.dataset.newsroom) return bad("carnet.redaction.code.bad"); // code d'une autre rédaction
  if (!Carnet.isUnlocked()) return onLocked();
  const btn = $("rkGo");
  btn.disabled = true; btn.textContent = t("carnet.redaction.code.working"); msg.textContent = "";
  busyDialog(dlg, true);
  let r;
  try { r = await writeOp(Carnet.applyRedaction(undefined, code.invite.readKey)); } catch (err) {
    if (lockedByOther(err)) return;
    if (err && err.message === "bad-envelope") { dlg.close(); return; } // plus rien en attente (déjà appliquée ailleurs, ou illisible)
    msg.textContent = errText(err, "save"); // autre échec (écriture) : dit, la fenêtre reste
    return;
  } finally { busyDialog(dlg, false); btn.disabled = false; btn.textContent = t("carnet.redaction.code.go"); }
  if (r.ok) { dlg.close(); return redactionApplied(r); }
  if (r.reason === "locked") return onLocked();
  if (r.reason === "other-newsroom") { dlg.close(); return; } // attente d'une autre rédaction : retirée, rien d'appliqué
  bad("carnet.redaction.code.bad"); // code-changed : ce code n'ouvre pas ce carnet (ancien code, ou mal choisi)
}

// Texte d'un champ pour la comparaison (lieux et liens à la suite) ; vide : « (vide) » à l'affichage.
function fieldText(p, f) {
  if (!p) return "";
  if (f === "places") return placesOf(p).map((pl) => [placeName(pl), pl.whole ? "" : pl.country].filter(Boolean).join(", ")).filter(Boolean).join(punct(";"));
  if (f === "links") return Array.isArray(p.links) ? p.links.join(" ") : "";
  return typeof p[f] === "string" ? p[f].trim() : "";
}
const shown = (v) => v || t("carnet.redaction.empty");
const fieldDiffs = (a, b) => RED_FIELDS.filter((f) => fieldText(a, f) !== fieldText(b, f));

// « Ces fiches semblent déjà dans votre carnet » : pour chaque doublon, les différences, Lier ou « Ce n'est pas la même
// personne ». Après chaque choix, les propositions qui ne tiennent plus (redactionMatches) partent ; la fenêtre se ferme vide.
function openLinks(matches) {
  const ul = $("rlList");
  ul.textContent = "";
  $("rlMsg").textContent = "";
  for (const m of matches) {
    const mine = people.find((x) => x.id === m.personalId), theirs = Carnet.redactionEntry(m.rid);
    if (!mine || !theirs) continue;
    const li = document.createElement("li");
    li.dataset.key = m.personalId + "\n" + m.rid;
    const who = document.createElement("p");
    who.className = "red-pair";
    who.textContent = t("carnet.redaction.links.pair", { mine: fullName(mine), theirs: fullName(theirs) });
    const diffs = document.createElement("ul");
    diffs.className = "red-diffs";
    const fields = Array.isArray(m.diffs) && m.diffs.length ? m.diffs.filter((f) => RED_FIELDS.includes(f)) : [];
    for (const f of fields) {
      const d = document.createElement("li");
      d.textContent = t("carnet.redaction.diff", { field: t("carnet.redaction.field." + f), mine: shown(fieldText(mine, f)), theirs: shown(fieldText(theirs, f)) });
      diffs.append(d);
    }
    if (!fields.length) { const d = document.createElement("li"); d.textContent = t("carnet.redaction.links.same"); diffs.append(d); }
    const acts = document.createElement("div");
    acts.className = "acts";
    const mk = (cls, key, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = cls; b.textContent = t(key);
      b.addEventListener("click", () => linkChoice(li, fn(m.personalId, m.rid)));
      return b;
    };
    acts.append(mk("secondary", "carnet.redaction.link", (a, b) => Carnet.link(a, b)), mk("secondary", "carnet.redaction.notSame", (a, b) => Carnet.dismissLink(a, b)));
    li.append(who, diffs, acts);
    ul.append(li);
  }
  if (!ul.children.length) return;
  $("rlTitle").textContent = t(ul.children.length > 1 ? "carnet.redaction.links" : "carnet.redaction.linksOne");
  $("redLinksDialog").showModal();
  ul.querySelector("button").focus();
}
async function linkChoice(li, pr) {
  const btns = li.querySelectorAll("button");
  for (const b of btns) b.disabled = true;
  $("rlMsg").textContent = "";
  try { await writeOp(pr); } catch (err) {
    if (lockedByOther(err)) return;
    if (isLockedErr(err)) return onLocked();
    for (const b of btns) b.disabled = false; // l'échec se dit, la proposition reste et peut être refaite
    $("rlMsg").textContent = errText(err, "save");
    btns[0].focus();
    return;
  }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  render();
  const still = new Set(Carnet.redactionMatches().map((m) => m.personalId + "\n" + m.rid));
  for (const x of [...$("rlList").children]) if (!still.has(x.dataset.key)) x.remove();
  const next = $("rlList").querySelector("button");
  if (next) next.focus(); else $("redLinksDialog").close();
}

// × sur « La rédaction a d'autres informations » : la ligne part, jusqu'à une nouvelle révision de la rédaction.
async function quietOther(personalId) {
  try { await writeOp(Carnet.quietOther(personalId)); } catch (err) {
    if (lockedByOther(err)) return;
    if (isLockedErr(err)) return onLocked();
    say(errText(err, "save"), "err");
    return;
  }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  render();
  focusRow(personalId);
}

// « Voir » sur une version personnelle mise à jour : les champs qui diffèrent, côte à côte ; garder la sienne ou reprendre
// celle de la rédaction.
let comparing = null; // { personalId, opener, rid, rev } : rev, la révision de la rédaction montrée
function openCompare(personalId, opener) {
  const mine = people.find((x) => x.id === personalId);
  const theirs = mine && mine.origin && Carnet.redactionEntry(mine.origin.id);
  if (!theirs) return;
  comparing = { personalId, opener, rid: theirs.rid, rev: theirs.rev };
  $("rcWho").textContent = fullName(mine);
  const body = $("rcBody");
  body.textContent = "";
  const diffs = fieldDiffs(mine, theirs);
  for (const f of diffs) {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row"; th.textContent = t("carnet.redaction.field." + f);
    const a = document.createElement("td"), b = document.createElement("td");
    a.textContent = shown(fieldText(mine, f));
    // Une case par ligne : ce que « Prendre la version de la rédaction » reprend. Cochée, sauf les notes (personnelles).
    const pick = document.createElement("label");
    pick.className = "red-pick";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.f = f;
    box.checked = f !== "notes";
    box.setAttribute("aria-label", t("carnet.redaction.pickAria", { field: t("carnet.redaction.field." + f) }));
    pick.append(box, " ", shown(fieldText(theirs, f)));
    b.append(pick);
    tr.append(th, a, b);
    body.append(tr);
  }
  $("rcTable").hidden = !diffs.length;
  $("rcSame").hidden = diffs.length > 0;
  // Fiche liée : la sienne part avec ses notes (une ligne le dit) ; version personnelle : ses notes sont remplacées.
  $("rcLinkedNote").hidden = mine.origin.kind !== "link";
  $("rcKeepNote").hidden = mine.origin.kind === "link";
  $("rcMsg").textContent = "";
  $("redCompareDialog").showModal();
  $("rcKeep").focus();
}
async function compareChoice(take) {
  if (!comparing) return;
  const { personalId } = comparing;
  const mine = people.find((x) => x.id === personalId);
  const rid = mine && mine.origin ? mine.origin.id : null;
  // Prendre : les lignes cochées seulement. Toutes les différences cochées : retour à la fiche de la rédaction ; sinon la
  // version d'ici reste avec ces champs repris (les notes, décochées d'office, restent les siennes).
  const all = [...$("rcBody").querySelectorAll("input[data-f]")];
  const fields = all.filter((b) => b.checked).map((b) => b.dataset.f);
  const whole = take && fields.length === all.length;
  const op = !take || !fields.length ? Carnet.keepMine(personalId) : whole ? Carnet.takeRedaction(personalId) : Carnet.takeRedactionFields(personalId, fields);
  for (const id of ["rcKeep", "rcTake"]) $(id).disabled = true;
  try { await writeOp(op); } catch (err) {
    if (lockedByOther(err)) return;
    if (isLockedErr(err)) return onLocked();
    $("rcMsg").textContent = errText(err, "save");
    return;
  } finally { for (const id of ["rcKeep", "rcTake"]) $(id).disabled = false; }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  comparing = null;
  $("redCompareDialog").close();
  render();
  const back = whole ? people.find((x) => x.redaction && x.rid === rid) : null;
  focusRow(back ? back.id : personalId);
  if (take && fields.length) say(t(whole ? "carnet.redaction.taken" : "carnet.redaction.takenSome"), "ok");
}

// « Prendre la fiche de la rédaction » (copie modifiée, ou fiche à soi liée : le texte de la confirmation diffère), après
// confirmation : la version personnelle est supprimée, la fiche de la rédaction réapparaît.
let reverting = null; // { personalId, opener }
function openRevert(personalId, opener) {
  const mine = people.find((x) => x.id === personalId);
  if (!mine || !mine.origin) return;
  reverting = { personalId, opener };
  const linked = mine.origin.kind === "link";
  $("rvTitle").textContent = t("carnet.redaction.revert.title");
  $("rvWho").textContent = fullName(mine);
  $("rvText").textContent = t(linked ? "carnet.redaction.use.text" : "carnet.redaction.revert.text");
  $("rvGo").textContent = t("carnet.redaction.revert.go");
  $("rvMsg").textContent = "";
  $("redRevertDialog").showModal();
  $("rvCancel").focus(); // le choix sans risque d'abord
}
async function onRevert() {
  if (!reverting) return;
  const { personalId } = reverting;
  const mine = people.find((x) => x.id === personalId);
  const rid = mine && mine.origin ? mine.origin.id : null;
  const btn = $("rvGo");
  btn.disabled = true;
  try { await writeOp(Carnet.revertToRedaction(personalId)); } catch (err) {
    if (lockedByOther(err)) return;
    if (isLockedErr(err)) return onLocked();
    $("rvMsg").textContent = errText(err, "save");
    return;
  } finally { btn.disabled = false; }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  reverting = null;
  $("redRevertDialog").close();
  render();
  const back = people.find((x) => x.redaction && x.rid === rid);
  if (back) focusRow(back.id);
  say(t("carnet.redaction.taken"), "ok");
}

// « Modifier » sur une fiche de la rédaction : sa version personnelle est créée, puis le formulaire habituel s'ouvre.
// Annuler sans enregistrer retire la version tout juste créée (la fiche de la rédaction revient telle quelle).
async function editRedaction(p) {
  if (!Carnet.isUnlocked()) return onLocked();
  const existed = people.some((x) => x.origin && x.origin.id === p.rid);
  let mine;
  try { mine = await writeOp(Carnet.copyFromRedaction(p.rid)); } catch (err) {
    if (!lockedByOther(err)) say(errText(err, "save"), "err");
    return;
  }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  openForm(mine.id);
  if (editing && !existed) editing.fresh = p.rid;
}
async function cancelForm() {
  const rid = editing && editing.fresh;
  if (rid && Carnet.isUnlocked()) {
    try { await writeOp(Carnet.takeRedaction(editing.id)); } catch (err) { if (lockedByOther(err)) return; }
    if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
    people = Carnet.list();
    const back = people.find((x) => x.redaction && x.rid === rid);
    if (editing && back) editing.id = back.id; // le focus revient sur « Modifier » de la fiche de la rédaction
  }
  if (editing) closeForm();
}

// « Retirer les fiches de la rédaction » (Réglages), après confirmation.
function openRemove() {
  $("rrMsg").textContent = "";
  $("redRemoveDialog").showModal();
  $("rrCancel").focus(); // le choix sans risque d'abord
}
async function onRemoveRedaction() {
  const btn = $("rrGo");
  btn.disabled = true;
  try { await writeOp(Carnet.removeRedaction()); } catch (err) {
    if (lockedByOther(err)) return;
    if (isLockedErr(err)) return onLocked();
    $("rrMsg").textContent = errText(err, "save");
    return;
  } finally { btn.disabled = false; }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.checkAfter"));
  people = Carnet.list();
  $("redRemoveDialog").close();
  render();
  $("redRemoveLine").hidden = true;
  say(t("carnet.redaction.removed"), "ok");
  if ($("setPanel").open) $("setClose").focus();
}

// Verrou : les fenêtres de la rédaction se ferment, une version remise à plus tard sera redemandée.
function closeRedaction() {
  redLater = null;
  comparing = null;
  reverting = null;
  for (const id of ["redCodeDialog", "redLinksDialog", "redCompareDialog", "redRevertDialog", "redRemoveDialog"]) if ($(id).open) $(id).close();
  $("rkForm").reset();
  $("rlList").textContent = "";
  $("rcBody").textContent = "";
}

function wireRedaction() {
  $("rkForm").addEventListener("submit", onRedCode);
  $("rkLater").addEventListener("click", () => { redLater = Number($("redCodeDialog").dataset.version); $("redCodeDialog").close(); });
  $("redCodeDialog").addEventListener("cancel", () => { redLater = Number($("redCodeDialog").dataset.version); });
  $("rlClose").addEventListener("click", () => $("redLinksDialog").close());
  $("rcKeep").addEventListener("click", () => compareChoice(false));
  $("rcTake").addEventListener("click", () => compareChoice(true));
  $("redCompareDialog").addEventListener("close", () => {
    const c = comparing;
    comparing = null;
    if (c && c.opener && c.opener.isConnected) c.opener.focus();
  });
  $("rvGo").addEventListener("click", onRevert);
  $("rvCancel").addEventListener("click", () => $("redRevertDialog").close());
  $("redRevertDialog").addEventListener("close", () => {
    const r = reverting;
    reverting = null;
    if (r && r.opener && r.opener.isConnected) r.opener.focus();
  });
  $("redRemove").addEventListener("click", openRemove);
  $("rrGo").addEventListener("click", onRemoveRedaction);
  $("rrCancel").addEventListener("click", () => $("redRemoveDialog").close());
}

/* ---------- Effacer le carnet ---------- */

// Depuis le carnet ouvert (avec « Exporter d'abord ») ou depuis le verrou (phrase oubliée).
// Seule la clé du carnet est retirée : réglages et agences ne changent pas.
async function askErase() {
  const open = isOpen && Carnet.isUnlocked();
  $("erHint").textContent = open ? "" : t("carnet.erase.lockHint"); // ouvert : « Exporter d'abord » est là
  $("eraseExport").hidden = !open;
  $("erMsg").textContent = "";
  // Poste d'admin : la clé de rédaction part avec ; dit avant l'ouverture (aria-describedby la lit avec le dialogue).
  await showRedactionLoss($("erLoss")).catch(() => {});
  if ($("eraseDialog").open) return; // deuxième clic pendant la lecture
  armEraseWord($("erWordLabel"), $("erWord"), $("eraseGo")); // « EFFACER » à taper : le bouton reste grisé avant
  $("eraseDialog").showModal();
  $("eraseCancel").focus(); // le choix sans risque d'abord
}

async function onErase(e) {
  e.preventDefault();
  const btn = $("eraseGo");
  if (!eraseWordMatches($("erWord").value)) { $("erWord").focus(); return; } // Entrée dans le champ avant le mot
  btn.disabled = true; erasing = true;
  try { await Carnet.erase(); } catch (err) {
    erasing = false;
    $("erMsg").textContent = errText(err, "erase");
    return;
  } finally { btn.disabled = !eraseWordMatches($("erWord").value); }
  setTimeout(() => { erasing = false; }, 2000); // au cas où l'avis de stockage n'arriverait pas
  $("eraseDialog").close();
  if (isOpen) onLocked(t("carnet.erase.done"));
  else await showLock(t("carnet.erase.done"));
}

function wireErase() {
  $("eraseBtn").addEventListener("click", askErase);
  $("lockErase").addEventListener("click", askErase);
  $("erForm").addEventListener("submit", onErase);
  $("eraseCancel").addEventListener("click", () => $("eraseDialog").close());
  $("eraseExport").addEventListener("click", () => { $("eraseDialog").close(); $("exportBtn").click(); }); // export de la tâche de partage
}

/* ---------- Désactivé dans les Options ---------- */

// Le carnet se verrouille (mémoire effacée) et la page ne montre plus que le message.
function showOff() {
  carnetOff = true;
  Carnet.lock();
  onLocked();
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  $("lockForm").reset(); // une phrase en cours de saisie ne reste pas
  $("lockView").hidden = true;
  $("bookView").hidden = true;
  $("offView").hidden = false;
  document.body.classList.add("locked");
}

// Réglages changés depuis les Options (ou la configuration d'usine) pendant que la page est ouverte.
// Avant la fin de la lecture de départ, les nouvelles valeurs sont seulement retenues (early).
let started = false;
const early = {};
// Langue changée dans les Options : la page suit sans se recharger (textes fixes, écran du verrou, liste).
async function followLanguage() {
  await loadLang();
  applyI18n();
  document.title = t("carnet.title");
  if (carnetOff) return;
  if (!$("lockView").hidden) lockTexts();
  if (isOpen) render();
}
function onSettingsChanged(c) {
  if (c[CARNET_LOCK_KEY]) applyLockMinutes(c[CARNET_LOCK_KEY].newValue); // autre onglet, Options : pris tout de suite
  if (c[LANG_KEY] && started) followLanguage();
  if (c[CARNET_UNIT_KEY]) applyUnit(c[CARNET_UNIT_KEY].newValue);
  if (!started) {
    for (const k of [CARNET_ON_KEY, CARNET_TILES_KEY]) if (c[k]) early[k] = c[k].newValue;
    return;
  }
  if (c[CARNET_ON_KEY]) {
    const on = c[CARNET_ON_KEY].newValue === true;
    if (!on && !carnetOff) showOff();
    else if (on && carnetOff) location.reload(); // réactivé : la page repart du verrou
  }
  if (carnetOff) return;
  if (c[RED_PENDING_KEY] && c[RED_PENDING_KEY].newValue) redactionPending(); // version appliquée depuis la fenêtre, carnet ouvert
  if (c[CARNET_TILES_KEY] && tiles) {
    tileUrlNow = carnetTileUrl(c[CARNET_TILES_KEY].newValue);
    tiles.setUrl(tileUrlNow);
    checkTilesPermission();
  }
  // Carnet effacé ailleurs (Options) : l'onglet n'en garde rien et propose d'en créer un.
  if (c[CARNET_KEY] && c[CARNET_KEY].newValue === undefined) {
    if (erasing) erasing = false; // effacé ici : la page a déjà tout fait
    else if (isOpen) { Carnet.lock(); onLocked(); } else if (lockMode === "unlock") showLock();
  } else if (c[CARNET_KEY] && !Carnet.isOwnWrite(c[CARNET_KEY].newValue)) onChangedElsewhere();
}

// Le carnet a été écrit par un autre onglet (souvent la page Rédaction, qui range le carnet de la rédaction dedans) :
// il est relu avec la clé en mémoire et la page suit, sans rien dire. Le verrou seulement s'il a été vraiment verrouillé
// ou refermé par une autre phrase (Carnet.reload), ou si une écriture d'ici est en vol : elle sera refusée (stale).
// La clé de session reste : ce n'est pas un verrou voulu, et l'autre onglet ne doit pas se verrouiller pour autant.
function onChangedElsewhere() {
  if (!isOpen && !Carnet.isUnlocked()) { if (lockMode === "create") showLock(); return; } // créé ailleurs : proposer de le déverrouiller
  if (writing) return lockChanged();
  Carnet.reload().then((ok) => { if (!ok) lockChanged(); else if (isOpen) showReread(); });
}
function lockChanged() {
  const draft = !$("personForm").hidden && !writing; // rien en vol : le brouillon est perdu
  Carnet.lock(true);
  onLocked(t(draft ? "carnet.lock.changedDraft" : "carnet.lock.changed"));
}
// La liste relue : filtre, sélection, fiche choisie et défilement restent. Ce qui montrait un état périmé suit : la
// fiche en cours de modification, changée ou supprimée ailleurs, ferme le formulaire et le dit (l'enregistrer
// écraserait l'autre changement) ; la comparaison dont l'une des deux fiches a changé se ferme ; l'aperçu d'un import
// est recalculé si des fiches personnelles ont changé (« Remplacer » ne retire que des fiches annoncées).
function showReread() {
  const sig = (p) => p.modified + "|" + (p.origin ? p.origin.id + "|" + p.origin.rev : "");
  const sigs = (list) => new Map(list.map((p) => [p.id, sig(p)]));
  const personal = (list) => JSON.stringify(list.filter((p) => !p.redaction).map((p) => [p.id, sig(p)]).sort());
  const before = sigs(people), mine = personal(people);
  people = Carnet.list();
  const now = sigs(people);
  const changed = (id) => before.get(id) !== now.get(id);
  for (const id of [...selected]) if (!now.has(id)) selected.delete(id);
  if (comparing && (changed(comparing.personalId) || Carnet.redactionEntry(comparing.rid)?.rev !== comparing.rev)) {
    comparing = null;
    $("redCompareDialog").close();
    say(t("carnet.changed.compare"), "err");
  }
  if (personal(people) !== mine) refreshImportPreview();
  if (reverting && changed(reverting.personalId)) $("redRevertDialog").close();
  if ($("redLinksDialog").open) {
    const still = new Set(Carnet.redactionMatches().map((m) => m.personalId + "\n" + m.rid));
    for (const x of [...$("rlList").children]) if (!still.has(x.dataset.key)) x.remove();
    if (!$("rlList").children.length) $("redLinksDialog").close();
  }
  if (editing && editing.id && changed(editing.id)) {
    closeForm();
    say(t("carnet.changed.draft"), "err");
  } else render();
}

(async () => {
  chrome.storage.local.onChanged.addListener(onSettingsChanged); // avant toute lecture : un changement pendant celle-ci n'est pas perdu
  await loadLang();
  applyI18n();
  document.title = t("carnet.title");
  const st = { ...(await chrome.storage.local.get([CARNET_ON_KEY, CARNET_TILES_KEY, CARNET_LOCK_KEY, CARNET_UNIT_KEY])), ...early };
  applyLockMinutes(st[CARNET_LOCK_KEY]); // absent : 1 h
  applyUnit(st[CARNET_UNIT_KEY]);
  wireSettings();
  started = true;
  if (st[CARNET_ON_KEY] !== true) return showOff(); // désactivé : ni carte, ni tuile, ni verrou
  map = initMap($("map"), carnetTileUrl(st[CARNET_TILES_KEY]));
  pins = L.layerGroup().addTo(map);
  wireTilesAllow();
  checkTilesPermission(); // sans attendre une erreur de tuile : le 403 d'OSM arrive comme une image
  wire();
  wireResize();
  wireErase();
  wireRedaction();
  wireMapPlace();
  // Rechargement dans le délai : la clé de session gardée rouvre le carnet sans redemander la phrase.
  if (await Carnet.resume()) { await ensurePlaces(); if (!carnetOff && !isOpen && Carnet.isUnlocked()) openBook(); } else await showLock();
})();
