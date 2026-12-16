"use strict";
/*
 * Page du carnet de photographes : verrou, liste, recherche de lieu, carte.
 * La liste est l'outil principal (clavier, lecteurs d'écran) ; la carte la complète.
 * Les fiches en clair ne vivent qu'ici, en mémoire, tant que le carnet est ouvert :
 * au verrou (bouton, inactivité, fermeture de l'onglet), la liste, les marqueurs
 * et le formulaire sont retirés de la page.
 */

const MIN_PASS = 12; // longueur minimale d'une phrase secrète (création et changement)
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
let editing = null;         // fiche du formulaire { id, lat, lon, country, manual }
let editPin = null;         // marqueur déplaçable de la fiche en cours
let undo = null;            // { person, index, left, total }
let undoTimer = null;
let undoMs = UNDO_DEFAULT * 1000;
let lockMode = "unlock";    // "create" (premier usage) ou "unlock"

const fullName = (p) => [p.firstName, p.lastName].filter(Boolean).join(" ");
const label = (p) => (p.city ? `${fullName(p)}, ${p.city}` : fullName(p)); // nom accessible d'une fiche
const byName = (a, b) => a.lastName.localeCompare(b.lastName, LANG) || a.firstName.localeCompare(b.firstName, LANG);
const fmt = (n, d = 0) => n.toLocaleString(LANG, { maximumFractionDigits: d, minimumFractionDigits: d });
function kmText(km) {
  if (km < 1) return t("carnet.km.less");
  return `${fmt(km, km < 10 ? 1 : 0)} km`;
}
// Message d'un échec ; `action` (unlock, create, save, remove, restore, changePass) donne le texte générique.
function errText(err, action) {
  const code = err && err.message;
  return t({
    "bad-passphrase": "carnet.err.badPass", "bad-envelope": "carnet.err.badEnvelope", exists: "carnet.err.exists",
    locked: "carnet.err.locked", "name-required": "carnet.err.name",
    stale: "carnet.lock.changed", erased: "carnet.err.erased",
  }[code] || "carnet.err." + action);
}
// Ligne d'état sous la liste ; kind "sr" : annoncée aux lecteurs d'écran seulement (déjà visible ailleurs).
function say(text, kind = "") {
  const el = $("bookMsg");
  el.textContent = text;
  el.className = "status" + (kind ? " " + kind : "");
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
  $("lockTitle").textContent = t(create ? "carnet.lock.createTitle" : "carnet.lock.unlockTitle");
  $("lockHelp").textContent = t(create ? "carnet.lock.createHelp" : "carnet.lock.unlockHelp");
  $("lockGo").textContent = t(create ? "carnet.lock.create" : "carnet.lock.unlock");
  $("pass1").setAttribute("autocomplete", create ? "new-password" : "current-password");
  $("pass2Row").hidden = !create;
  $("strength").textContent = "";
  $("lockView").hidden = false;
  document.body.classList.add("locked");
  $("bookView").inert = true;
  $("pass1").focus();
}

// Le carnet vient de se verrouiller : tout ce qui vient des fiches quitte la page.
// note : message de l'écran de verrou, à la place de celui qui dit ce qui a été perdu.
function onLocked(note) {
  if (!isOpen) return;
  isOpen = false;
  const lostDraft = !$("personForm").hidden;
  const lostShare = closeShare(); // export ou import en cours : abandonné, rien n'est écrit
  stopUndo();
  closeForm(false);
  if ($("passDialog").open) $("passDialog").close();
  $("cpForm").reset();
  map.closePopup();
  people = [];
  origin = null; placeText = null;
  $("where").value = "";
  $("people").textContent = "";
  for (const id of ["pfPoint", "empty", "listTitle", "originText"]) $(id).textContent = "";
  pins.clearLayers();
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
}

function strength() {
  if (lockMode !== "create") return;
  const n = $("pass1").value.length;
  $("strength").textContent = !n ? "" : n < MIN_PASS ? t("carnet.strength.short", { n }) : t(n < 20 ? "carnet.strength.fair" : "carnet.strength.good");
}

async function onLockSubmit(e) {
  e.preventDefault();
  const pass = $("pass1").value, msg = $("lockMsg");
  if (lockMode === "create") {
    if (pass.length < MIN_PASS) { msg.textContent = t("carnet.err.short"); return; }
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
  openBook();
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
    items = searchPlaces(input.value, 8);
    if (!items.length) return close();
    list.textContent = ""; active = -1;
    items.forEach((pl, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      const c = document.createElement("span");
      c.className = "country";
      c.textContent = countryName(pl.country, LANG); // le pays distingue les homonymes
      li.append(pl.name, " ", c);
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
}

/* ---------- Liste ---------- */

function visiblePeople() {
  const q = $("where").value.trim(), nq = normalizePlace(q);
  let list = people;
  if (nq && $("where").value !== placeText) {
    list = list.filter((p) => normalizePlace([p.firstName, p.lastName, p.city, p.notes].join(" ")).includes(nq));
  }
  return origin ? sortByDistance(list, origin) : [...list].sort(byName);
}

function miniButton(cls, text, aria, onClick) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "mini " + cls; b.textContent = text;
  b.setAttribute("aria-label", aria);
  b.addEventListener("click", onClick);
  return b;
}
function miniLink(href, text, aria) {
  const a = document.createElement("a");
  a.className = "mini"; a.href = href; a.textContent = text;
  a.setAttribute("aria-label", aria);
  return a;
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

function row(p) {
  const li = document.createElement("li");
  li.dataset.id = p.id;
  const who = document.createElement("button");
  who.type = "button"; who.className = "who";
  who.setAttribute("aria-label", label(p));
  const name = document.createElement("span");
  name.className = "name"; name.textContent = fullName(p);
  const place = document.createElement("span");
  place.className = "place";
  place.textContent = [p.city, p.country ? countryName(p.country, LANG) : ""].filter(Boolean).join(" · ");
  who.append(name, place);
  who.addEventListener("click", () => openForm(p.id));
  const head = document.createElement("div");
  head.className = "head";
  head.append(who);
  if (origin) {
    const km = document.createElement("span");
    km.className = "km" + (p.km === null ? " none" : "");
    km.id = "km-" + p.id;
    km.textContent = p.km === null ? t("carnet.noPoint") : kmText(p.km);
    who.setAttribute("aria-describedby", km.id);
    head.append(km);
  }
  li.append(head);
  const n = fullName(p);
  const acts = document.createElement("div");
  acts.className = "acts";
  if (p.email) {
    acts.append(miniButton("copy-email", t("carnet.copyEmail"), t("carnet.copyEmail.aria", { name: n }), () => copy(p.email, "carnet.copied.email")));
    acts.append(miniLink("mailto:" + encodeURIComponent(p.email).replace(/%40/g, "@"), t("carnet.mail"), t("carnet.mail.aria", { name: n })));
  }
  if (p.phone) {
    acts.append(miniButton("copy-phone", t("carnet.copyPhone"), t("carnet.copyPhone.aria", { name: n }), () => copy(p.phone, "carnet.copied.phone")));
    acts.append(miniLink("tel:" + p.phone.replace(/[^\d+]/g, ""), t("carnet.call"), t("carnet.call.aria", { name: n })));
  }
  if (origin && hasCoords(p)) {
    // Ouvre openstreetmap.org dans un onglet, au clic seulement : l'adresse ne porte que les deux points.
    const a = miniLink(routeUrl(origin, p), t("carnet.route"), t("carnet.route.aria", { name: n, place: origin.label || t("carnet.route.point") }));
    a.classList.add("route");
    a.title = t("carnet.route.title");
    a.target = "_blank"; a.rel = "noopener noreferrer";
    acts.append(a);
  }
  if (acts.children.length) li.append(acts);
  return li;
}

function render() {
  if (!isOpen) return;
  const ul = $("people"), list = visiblePeople();
  ul.textContent = "";
  for (const p of list) ul.append(row(p));
  if (undo) ul.insertBefore(undoRow(), ul.children[Math.min(undo.index, ul.children.length)] || null);
  const total = people.length, n = list.length;
  const countKey = (k) => (k === 0 ? t("carnet.count.zero") : k === 1 ? t("carnet.count.one") : t("carnet.count.many", { n: k }));
  $("listTitle").textContent = n === total ? countKey(total) : t("carnet.count.of", { n, total: countKey(total) });
  const empty = $("empty");
  empty.hidden = n > 0;
  empty.textContent = total ? t("carnet.empty.filter", { q: $("where").value.trim() }) : t("carnet.empty.none");
  $("origin").hidden = !origin;
  if (origin) $("originText").textContent = origin.label ? t("carnet.origin.place", { place: origin.label }) : t("carnet.origin.point");
  drawPins(list);
}

function focusRow(id) {
  const li = $("people").querySelector(`li[data-id="${CSS.escape(id)}"]`);
  if (!li) return;
  li.scrollIntoView({ block: "nearest" });
  li.querySelector(".who").focus();
  li.classList.remove("flash"); void li.offsetWidth; li.classList.add("flash");
}

async function copy(text, okKey) {
  try { await navigator.clipboard.writeText(text); say(t(okKey), "ok"); } catch { say(t("carnet.copyFailed"), "err"); }
}

/* ---------- Carte ---------- */

const pinIcon = (cls) => L.divIcon({ className: "pin " + cls, iconSize: cls === "editing" ? [22, 22] : cls === "origin" ? [16, 16] : [14, 14], html: "" });

function drawPins(list) {
  pins.clearLayers();
  for (const p of list) {
    if (!hasCoords(p) || (editing && editing.id === p.id)) continue;
    L.marker([p.lat, p.lon], { icon: pinIcon(""), keyboard: false, title: label(p) }).on("click", () => focusRow(p.id)).addTo(pins);
  }
  if (origin) L.marker([origin.lat, origin.lon], { icon: pinIcon("origin"), keyboard: false, interactive: false, zIndexOffset: -1000 }).addTo(pins);
}

function onMapClick(e) {
  if (!isOpen) return;
  const ll = e.latlng.wrap();
  if (editing) return setEditPoint(ll.lat, ll.lng, true);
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

function pointNote() {
  const e = editing;
  $("pfPoint").textContent = !hasCoords(e) ? t("carnet.f.point.none")
    : e.manual ? t("carnet.f.point.moved", { lat: fmt(e.lat, 4), lon: fmt(e.lon, 4) }) : t("carnet.f.point.city");
}

function setEditPoint(lat, lon, manual) {
  Object.assign(editing, { lat, lon, manual });
  if (!editPin) {
    editPin = L.marker([lat, lon], { icon: pinIcon("editing"), draggable: true, keyboard: false, autoPan: true }).addTo(map);
    editPin.on("dragend", () => { const ll = editPin.getLatLng().wrap(); Object.assign(editing, { lat: ll.lat, lon: ll.lng, manual: true }); pointNote(); });
  } else editPin.setLatLng([lat, lon]);
  pointNote();
}

function openForm(id) {
  const p = id ? people.find((x) => x.id === id) : null;
  if (id && !p) return;
  editing = { id: p ? p.id : "", lat: null, lon: null, country: p ? p.country : "", manual: false };
  $("pfTitle").textContent = t(p ? "carnet.f.edit" : "carnet.f.new");
  $("pfFirst").value = p ? p.firstName : "";
  $("pfLast").value = p ? p.lastName : "";
  $("pfEmail").value = p ? p.email : "";
  $("pfPhone").value = p ? p.phone : "";
  $("pfCity").value = p ? p.city : "";
  $("pfNotes").value = p ? p.notes : "";
  $("formMsg").textContent = "";
  $("pfDelete").hidden = !p;
  $("listPane").hidden = true;
  $("personForm").hidden = false;
  if (p && hasCoords(p)) {
    setEditPoint(p.lat, p.lon, !isCityPoint(p)); // point déplacé à la main : il le reste
    map.setView([p.lat, p.lon], Math.max(map.getZoom(), 9), { animate: false });
  } else pointNote();
  render();
  $("pfFirst").focus();
}

// Ferme le formulaire ; `refocus` ramène le focus sur la fiche (ou sur « Ajouter »).
function closeForm(refocus = true) {
  const id = editing && editing.id;
  editing = null;
  if (editPin) { editPin.remove(); editPin = null; }
  cityCombo.close();
  $("personForm").reset();
  $("formMsg").textContent = "";
  $("pfSave").disabled = false;
  $("personForm").hidden = true;
  $("listPane").hidden = false;
  render();
  if (!refocus) return;
  const li = id && $("people").querySelector(`li[data-id="${CSS.escape(id)}"] .who`);
  (li || $("addBtn")).focus();
}

// Le point de la fiche est-il celui d'une ville du même nom (et non un point placé à la main) ?
function isCityPoint(p) {
  const n = normalizePlace(p.city || "");
  return !!n && searchPlaces(p.city, 50).some((pl) => normalizePlace(pl.name) === n && Math.abs(pl.lat - p.lat) < 1e-6 && Math.abs(pl.lon - p.lon) < 1e-6);
}

// Ville tapée sans choisir de proposition : une proposition du même nom s'il y en a une.
function resolveTypedCity() {
  const city = $("pfCity").value.trim();
  if (!city || editing.country || editing.manual) return;
  const same = searchPlaces(city, 8).find((pl) => normalizePlace(pl.name) === normalizePlace(city));
  if (same) { editing.country = same.country; setEditPoint(same.lat, same.lon, false); }
}

async function onSave(e) {
  e.preventDefault();
  if (!Carnet.isUnlocked()) return onLocked();
  const msg = $("formMsg");
  if (!$("pfLast").value.trim()) { msg.textContent = t("carnet.err.name"); $("pfLast").focus(); return; }
  resolveTypedCity();
  const input = {
    id: editing.id || undefined,
    firstName: $("pfFirst").value, lastName: $("pfLast").value, email: $("pfEmail").value, phone: $("pfPhone").value,
    city: $("pfCity").value, country: editing.country, lat: editing.lat, lon: editing.lon, notes: $("pfNotes").value,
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
  undo = { person, index, left: undoMs, total: undoMs };
  let last = performance.now();
  undoTimer = setInterval(() => {
    const now = performance.now(), dt = now - last;
    last = now;
    const zone = $("people").querySelector(".undo-row");
    if (zone && zone.matches(":hover, :has(:focus-visible)")) return; // souris dessus ou focus clavier : on attend
    undo.left -= dt;
    if (undo.left > 0) return paintUndo();
    // Offre expirée : le focus qui était sur la ligne va à la fiche suivante, sinon à « Ajouter ».
    const hadFocus = !!zone && zone.contains(document.activeElement), idx = undo.index;
    stopUndo(); render();
    if (hadFocus) ($("people").children[idx]?.querySelector(".who") || $("addBtn")).focus();
  }, 200);
  say(`${t("carnet.deleted", { name: fullName(person) })} ${t("undo.hint", { n: undoMs / 1000 })}`, "sr");
}
function stopUndo() { clearInterval(undoTimer); undoTimer = null; undo = null; }
function paintUndo() {
  const btn = $("people").querySelector(".undo-row button");
  if (!btn || !undo) return;
  btn.style.setProperty("--cd-p", String(Math.max(0, undo.left / undo.total)));
  btn.querySelector(".cd-n").textContent = String(Math.max(1, Math.ceil(undo.left / 1000)));
}
function undoRow() {
  const li = document.createElement("li");
  li.className = "undo-row";
  const text = document.createElement("span");
  text.textContent = t("carnet.deleted", { name: fullName(undo.person) });
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "cd";
  btn.setAttribute("aria-label", t("undo.action"));
  const n = document.createElement("span");
  n.className = "cd-n"; n.setAttribute("aria-hidden", "true");
  btn.append(t("undo.action"), " · ", n);
  btn.addEventListener("click", doUndo);
  li.append(text, btn);
  queueMicrotask(paintUndo);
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

/* ---------- Mise en route ---------- */

let cityCombo = { close() {} };

function wire() {
  $("lockForm").addEventListener("submit", onLockSubmit);
  $("pass1").addEventListener("input", strength);
  placeCombo($("where"), $("placeList"), (pl) => {
    $("where").value = placeText = pl.name;
    map.setView([pl.lat, pl.lon], 8, { animate: false });
    setOrigin({ lat: pl.lat, lon: pl.lon, label: `${pl.name} (${countryName(pl.country, LANG)})` });
  });
  $("where").addEventListener("input", render);
  $("originClear").addEventListener("click", () => {
    if ($("where").value === placeText) $("where").value = "";
    placeText = null;
    setOrigin(null);
    $("where").focus();
  });
  $("addBtn").addEventListener("click", () => openForm(null));
  $("personForm").addEventListener("submit", onSave);
  $("pfCancel").addEventListener("click", () => closeForm());
  $("pfDelete").addEventListener("click", onDelete);
  $("personForm").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); closeForm(); } });
  cityCombo = placeCombo($("pfCity"), $("pfCityList"), (pl) => {
    $("pfCity").value = pl.name;
    editing.country = pl.country;
    setEditPoint(pl.lat, pl.lon, false);
    map.setView([pl.lat, pl.lon], Math.max(map.getZoom(), 9), { animate: false });
  });
  // Ville retapée sans choix : le pays et le point de l'ancienne ville ne valent plus.
  $("pfCity").addEventListener("input", () => {
    if (!editing) return;
    editing.country = "";
    if (!editing.manual && editPin) { editPin.remove(); editPin = null; editing.lat = editing.lon = null; }
    pointNote();
  });
  $("changePass").addEventListener("click", () => { $("cpForm").reset(); $("cpMsg").textContent = ""; $("passDialog").showModal(); });
  $("cpForm").addEventListener("submit", onChangePass);
  $("cpCancel").addEventListener("click", () => $("passDialog").close());
  $("lockNow").addEventListener("click", () => { Carnet.lock(); onLocked(); });
  map.on("click", onMapClick);

  // Chaque saisie ou clic repousse le verrou ; un verrou tombé entre-temps (ou dû, au retour de
  // veille) est montré tout de suite.
  const idle = () => { Carnet.checkIdle(); return isOpen && !Carnet.isUnlocked(); };
  for (const type of ["input", "click", "keydown"]) {
    document.addEventListener(type, () => { if (idle()) onLocked(); else Carnet.touch(); }, true);
  }
  setInterval(() => { if (idle()) onLocked(); }, 1000); // verrou d'inactivité, à l'horloge
  addEventListener("pagehide", () => { Carnet.lock(); onLocked(); });

  chrome.storage.local.get(UNDO_DELAY_KEY).then((d) => { undoMs = undoDelay(d[UNDO_DELAY_KEY]) * 1000; });
  chrome.storage.local.onChanged.addListener((c) => { if (c[UNDO_DELAY_KEY]) undoMs = undoDelay(c[UNDO_DELAY_KEY].newValue) * 1000; });
}

/* ---------- Effacer le carnet ---------- */

// Depuis le carnet ouvert (avec « Exporter d'abord ») ou depuis le verrou (phrase oubliée).
// Seule la clé du carnet est retirée : réglages et agences ne changent pas.
function askErase() {
  const open = isOpen && Carnet.isUnlocked();
  $("erHint").textContent = t(open ? "carnet.erase.openHint" : "carnet.erase.lockHint");
  $("eraseExport").hidden = !open;
  $("erMsg").textContent = "";
  $("eraseDialog").showModal();
  $("eraseCancel").focus(); // le choix sans risque d'abord
}

async function onErase(e) {
  e.preventDefault();
  const btn = $("eraseGo");
  btn.disabled = true; erasing = true;
  try { await Carnet.erase(); } catch (err) {
    erasing = false;
    $("erMsg").textContent = errText(err, "erase");
    return;
  } finally { btn.disabled = false; }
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
function onSettingsChanged(c) {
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

// Le carnet a été écrit par un autre onglet : la copie en mémoire n'est plus la bonne, la page
// se verrouille (une écriture en cours ici sera refusée, stale) et demande de déverrouiller à nouveau.
function onChangedElsewhere() {
  Carnet.lock();
  if (isOpen) {
    const draft = !$("personForm").hidden && !writing; // rien en vol : le brouillon est perdu
    onLocked(t(draft ? "carnet.lock.changedDraft" : "carnet.lock.changed"));
  } else if (lockMode === "create") showLock(); // créé dans un autre onglet : proposer de le déverrouiller
}

(async () => {
  chrome.storage.local.onChanged.addListener(onSettingsChanged); // avant toute lecture : un changement pendant celle-ci n'est pas perdu
  await loadLang();
  applyI18n();
  document.title = t("carnet.title");
  const st = { ...(await chrome.storage.local.get([CARNET_ON_KEY, CARNET_TILES_KEY])), ...early };
  started = true;
  if (st[CARNET_ON_KEY] !== true) return showOff(); // désactivé : ni carte, ni tuile, ni verrou
  map = initMap($("map"), carnetTileUrl(st[CARNET_TILES_KEY]));
  pins = L.layerGroup().addTo(map);
  wireTilesAllow();
  checkTilesPermission(); // sans attendre une erreur de tuile : le 403 d'OSM arrive comme une image
  wire();
  wireErase();
  await showLock();
  if (!carnetOff) warmPlacesIndex(() => carnetOff); // après le premier affichage, sur le temps libre de la page
})();
