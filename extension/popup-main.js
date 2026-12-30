"use strict";
// TabulaPix — fenêtre (popup ou colonne). Recherche, chargement de la liste, démarrage de la fenêtre.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

let sweeping = false; // évite un double lancement (double Entrée)
document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (sweeping || organizing) return;
  cancelBulkUndo(); // on cherche avec ces cases : plus rien à annuler
  const q = input.value.trim();
  if (CARNET_CODE_HINT_RE.test(q)) { input.value = ""; showCarnetCodeNote(); return; } // fiches du carnet : jamais cherchées
  const ids = readyIds();
  msg.classList.remove("err");
  if (!q) { showMsg(t("main.noKeywords"), "err"); return input.focus({ preventScroll: true }); }
  if (!ids.length) { showMsg(t(checkedIds().length ? "main.allBlocked" : "main.noAgency"), "err"); return; }

  const selected = ids.map((id) => AGENCY_BY_ID.get(id)); // dans l'ordre affiché
  // Agences « à coller » : copie tout de suite, pendant le clic (aucune
  // autorisation Chrome n'est nécessaire pour une page de l'extension).
  if (selected.some(isManual)) navigator.clipboard.writeText(q).catch(() => { /* sans gravité */ });
  let urls;
  try {
    const options = await loadOptions();
    urls = await Promise.all(selected.map((a) => buildUrl(a, q, options)));
  } catch (err) {
    showMsg(t("main.configError", { error: err.message }), "err");
    return;
  }

  // L'ouverture des onglets est confiée au script d'arrière-plan : la popup
  // se ferme dès qu'un onglet passe au premier plan.
  chrome.storage.local.set({ [QUERY_KEY]: q });
  // Dossier de chaque agence (nom affiché, couleur) : sert aux groupes d'onglets.
  const jobs = selected.map((a, i) => {
    const job = { id: a.id, url: urls[i] };
    const idx = currentFolders.findIndex((f) => f.id === currentFolderOf[a.id]);
    if (idx >= 0) job.folder = { id: currentFolders[idx].id, name: currentFolders[idx].name, color: folderColor(currentFolders[idx], idx) };
    return job;
  });
  const severalFolders = new Set(jobs.map((j) => j.folder && j.folder.id).filter(Boolean)).size >= 2;
  sweeping = true;
  try { await chrome.runtime.sendMessage({ type: "sweep", jobs, q }); }
  catch (_) { showMsg(t("main.bgError"), "err"); return; } // ex. extension en cours de rechargement
  finally { setTimeout(() => { sweeping = false; }, 800); }
  if (isPopup) {
    // La popup se ferme : la proposition des groupes attendra la prochaine ouverture.
    if (severalFolders && (await tabGroupsOfferAllowed())) await markTabGroupsOffer({ pending: true });
    window.close(); // on reste sur l'onglet en cours
  } else {
    input.select(); // panneau : prêt pour la recherche suivante
    // Pas de confirmation : les onglets qui s'ouvrent suffisent. Seules les agences sautées
    // (encore à autoriser) sont nommées, puisque les onglets ne le montrent pas.
    const skipped = checkedIds().filter((id) => blockedIds.has(id)).map((id) => AGENCY_BY_ID.get(id)?.name).filter(Boolean);
    clearTimeout(sweepMsgTimer); msg.classList.remove("err"); delete msg.dataset.kind; msg.textContent = "";
    if (skipped.length) showSkippedPerm(skipped.slice(0, 3).join(", ") + (skipped.length > 3 ? ", …" : "")); // dans la ligne des autorisations
    if (severalFolders) showTabGroupsOffer();
  }
});

const DEFAULT_CHECKED = AGENCIES.filter((a) => a.defaultChecked !== false).map((a) => a.id);

// (Re)construit la liste : agences intégrées + personnalisées, sans les masquées.
async function refreshList() {
  const ag = await loadAgencies();
  await loadOpenTabs();
  ALL = ag.all;
  AGENCY_BY_ID = new Map(ALL.map((a) => [a.id, a]));
  const { [OVERRIDE_SEEN_KEY]: seen = {} } = await chrome.storage.local.get(OVERRIDE_SEEN_KEY);
  updatedAgencies = new Set(ALL.filter((a) => pendingUpdate(a, seen)).map((a) => a.id));
  const data = await chrome.storage.local.get({ [STORAGE_KEY]: DEFAULT_CHECKED, [ORDER_KEY]: [], [QUERY_KEY]: "", [SELECTIONS_KEY]: [], [SEL_ORIGIN_KEY]: null });
  const ordered = orderedAgencies(data[ORDER_KEY]);
  fullOrder = ordered.map((a) => a.id);
  const { folders, folderOf } = await loadFolders();
  currentFolders = folders;
  currentFolderOf = folderOf;
  // Agences d'un dossier masqué : absentes du mode normal (donc jamais cherchées),
  // grisées en mode Organiser, comme les agences masquées.
  const hiddenFolders = new Set(folders.filter((f) => f.hidden).map((f) => f.id));
  const inHiddenFolder = (a) => hiddenFolders.has(folderOf[a.id]);
  const withAgencies = new Set(ordered.map((a) => folderOf[a.id]).filter(Boolean)); // dossiers non vides
  // Mode Organiser : les agences masquées apparaissent aussi (grisées), pour les réafficher.
  const shown = organizing ? ordered : ordered.filter((a) => !ag.hidden.has(a.id) && !inHiddenFolder(a));
  // Cases cochées hors de la liste affichée (dossier masqué) : gardées pour quand on le réaffiche.
  keptChecked = organizing ? [] : data[STORAGE_KEY].filter((id) => { const a = AGENCY_BY_ID.get(id); return a && inHiddenFolder(a); });
  const missing = await missingFillOrigins(shown.filter((a) => !ag.hidden.has(a.id) && !inHiddenFolder(a) && data[STORAGE_KEY].includes(a.id)));
  // Plus aucune attente ici : vider puis reconstruire d'un seul tenant (sinon
  // deux mises à jour simultanées dupliqueraient les lignes).
  const key = focusKey();
  if (!sweeping) msg.textContent = "";
  list.textContent = "";
  render(shown, data[STORAGE_KEY], folders, folderOf, ag.hidden, missing, withAgencies);
  renderPermBanner(missing);
  restoreFocus(list, key);
  applyFresh();
  applyUndo();
  loadSelections(data);
  return data;
}

/* Pastille « Nouveau » : agences arrivées avec une mise à jour. Elle reste
   quelques ouvertures, et disparaît dès qu'on coche ou déplace l'agence. */
let newAgencies = new Set();
/* Onglets ouverts par TabulaPix pour chaque agence, encore sur son site (tenus par
   background.js sous « agencyTabs ») : un × sur la ligne les ferme. Un onglet ouvert
   à la main, ou emmené sur un autre site, n'est jamais concerné. */
const AGENCY_TABS_KEY = "agencyTabs";
let openTabs = new Map(); // agence → [idOnglet]
async function loadOpenTabs() {
  const owners = (await chrome.storage.session.get({ [AGENCY_TABS_KEY]: {} }))[AGENCY_TABS_KEY];
  const map = new Map();
  for (const tab of await chrome.tabs.query({})) {
    const o = owners[tab.id];
    if (!o || !o.id || o.id === "essai" || !Array.isArray(o.hosts)) continue;
    const where = tab.url || tab.pendingUrl;
    let mine = !where || where === "about:blank"; // ouvert à l'instant, pas encore d'adresse
    if (!mine) { try { mine = o.hosts.includes(new URL(where).hostname); } catch (_) { /* adresse illisible */ } }
    if (mine) map.set(o.id, (map.get(o.id) || []).concat(tab.id));
  }
  openTabs = map;
}
// Met les × à jour sans reconstruire la liste (onglet fermé ou ouvert ailleurs).
let tabSyncTimer = 0;
function syncTabClose() {
  clearTimeout(tabSyncTimer);
  tabSyncTimer = setTimeout(async () => {
    await loadOpenTabs();
    if (organizing) return;
    for (const li of list.querySelectorAll("li.agency")) {
      const a = AGENCY_BY_ID.get(li.dataset.id);
      const has = Boolean(a && openTabs.has(a.id) && !li.classList.contains("is-hidden"));
      const btn = li.querySelector(":scope > .tab-close");
      if (has && !btn) li.prepend(tabCloseButton(a));
      else if (!has && btn) btn.remove();
      else if (has && btn) btn.title = btn.ariaLabel = tabCloseLabel(a);
    }
  }, 120);
}
chrome.tabs.onRemoved.addListener(syncTabClose);
chrome.tabs.onUpdated.addListener((id, info) => { if (info.url) syncTabClose(); });
chrome.storage.onChanged.addListener((changes, area) => { if (area === "session" && changes[AGENCY_TABS_KEY]) syncTabClose(); });
let updatedAgencies = new Set(); // agences fournies modifiées dont la version livrée est plus récente
async function loadNewAgencies() {
  const { [NEW_KEY]: marks = {} } = await chrome.storage.local.get(NEW_KEY);
  newAgencies = new Set(Object.keys(marks).filter((id) => marks[id] > 0));
  if (!Object.keys(marks).length) return; // rien à décompter
  const next = {};
  for (const id of newAgencies) if (marks[id] - 1 > 0) next[id] = marks[id] - 1; // une ouverture de moins
  await chrome.storage.local.set({ [NEW_KEY]: next });
}
function clearNew(id) {
  if (!id || !newAgencies.delete(id)) return;
  list.querySelector(`li.agency[data-id="${CSS.escape(id)}"] .new-pill`)?.remove();
  chrome.storage.local.get(NEW_KEY).then(({ [NEW_KEY]: marks = {} }) => {
    delete marks[id];
    chrome.storage.local.set({ [NEW_KEY]: marks });
  });
}

langReady.then(applyNewAgencyDefaults).then(loadNewAgencies).then(refreshList).then((data) => {
  showPendingTabGroupsOffer(); // proposée après une recherche faite depuis la popup
  // Derniers mots-clés, sélectionnés : on tape pour les remplacer.
  if (data[QUERY_KEY] && !input.value) { input.value = data[QUERY_KEY]; input.select(); }
  // Popup fermée pendant le délai d'annulation d'une suppression : les
  // autorisations devenues inutiles sont libérées à l'ouverture suivante.
  releaseUnusedOrigins().catch(() => {});
});

const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Seul le pli de dossiers a changé (ici, ou dans une autre fenêtre).
function onlyCollapsed(changes) {
  const c = changes[FOLDERS_KEY];
  if (!c || Object.keys(changes).length !== 1 || !Array.isArray(c.oldValue) || !Array.isArray(c.newValue)) return false;
  const bare = (list) => JSON.stringify(cleanFolders(list).map(localizeFolder).map(({ collapsed, ...f }) => f));
  return bare(c.oldValue) === bare(c.newValue);
}
function applyCollapsed(folders) {
  for (const group of list.querySelectorAll("li.group:not(.root)")) {
    const f = folders.find((x) => x.id === group.dataset.folder), collapsed = Boolean(f && f.collapsed);
    if (f && group.classList.contains("collapsed") !== collapsed) setCollapsed(group, collapsed, false);
  }
}
chrome.storage.onChanged.addListener((changes, area) => {
  // Agences modifiées ailleurs (autre fenêtre) : on met la liste à jour.
  if (area === "local" && (changes[CUSTOM_KEY] || changes[HIDDEN_KEY] || changes[REMOVED_KEY] || changes[OVERRIDES_KEY] || changes[FOLDERS_KEY] || changes[FOLDER_OF_KEY] || (changes[SELECTIONS_KEY] && !sameJSON(changes[SELECTIONS_KEY].newValue, selections)))) {
    if (!settingsView.hidden) { renderRemoved(); renderOptionAvailability(); } // champs grisés : suivent la liste
    else if (onlyCollapsed(changes)) applyCollapsed(changes[FOLDERS_KEY].newValue); // redessiner la liste couperait l'animation
    else refreshList();
  }
  // Repérage terminé sur le site (colonne latérale restée ouverte) : on l'affiche.
  if (area === "session" && changes[PICK_RESULT_KEY] && changes[PICK_RESULT_KEY].newValue) {
    if (editorView.hidden) showEditor(); else applyPickResult(changes[PICK_RESULT_KEY].newValue);
  }
});

// Ouvert pour un import (depuis la popup) : directement à la section Sauvegarde.
if (location.hash === "#import") {
  langReady.then(showSettings).then(() => {
    document.getElementById("backupTitle").scrollIntoView({ block: "start" });
    flash(t("backup.chooseFile"), backupMsg, "ok");
  });
}
// Ouvert depuis la page Rédaction (carnet de photographes à activer) : directement aux Options, à « Photographes ».
// La colonne qui vient de s'ouvrir n'a parfois pas encore sa taille : la section est ramenée en vue à l'image suivante.
// Ce qui est au-dessus (« À régler », la boîte de la rédaction) peut encore changer de hauteur juste après : la section
// est gardée en vue pendant 1,5 s, tant que la personne ne fait pas défiler elle-même.
function keepInView(el, ms = 1500) {
  let mine = true;
  const stop = () => { mine = false; ro.disconnect(); };
  const ro = new ResizeObserver(() => { if (mine) el.scrollIntoView({ block: "start" }); });
  ro.observe(document.body);
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(type, stop, { once: true, passive: true });
  setTimeout(stop, ms);
}
const showCarnetSettings = () => langReady.then(showSettings).then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
  const title = document.getElementById("carnetOptTitle");
  title.scrollIntoView({ block: "start" });
  keepInView(title);
  done();
}))));
// Dans un onglet (repli de la page Rédaction) : par l'adresse.
if (location.hash === "#settings") showCarnetSettings();
// Popup ou colonne de la fenêtre de la page Rédaction (déjà ouverte, ou ouverte par son clic) : par SETTINGS_PENDING_KEY,
// repris une fois ; la clé est retirée avant. Autre fenêtre : laissée à la vue de celle-ci. Trop vieille : oubliée.
let takingSettings = false;
async function takeSettingsPending() {
  if (takingSettings || !(isPopup || isSidePanel)) return; // un onglet de la fenêtre passe par #settings
  takingSettings = true;
  try {
    const { [SETTINGS_PENDING_KEY]: item } = await chrome.storage.session.get(SETTINGS_PENDING_KEY);
    if (item === undefined) return;
    const fresh = item && Number.isFinite(item.at) && Date.now() - item.at < SETTINGS_PENDING_MS;
    if (fresh) {
      const w = await chrome.windows.getCurrent().catch(() => null);
      if (w && Number.isInteger(item.windowId) && item.windowId !== w.id) return;
    }
    await chrome.storage.session.remove(SETTINGS_PENDING_KEY);
    if (fresh) await showCarnetSettings();
  } finally { takingSettings = false; }
}
takeSettingsPending();
chrome.storage.session.onChanged.addListener((c) => { if (c[SETTINGS_PENDING_KEY] && c[SETTINGS_PENDING_KEY].newValue) takeSettingsPending(); });

// Réouverture après un repérage : on revient directement à l'étape « vérifier ».
chrome.storage.session.get([AGENCY_DRAFT_KEY, PICK_RESULT_KEY]).then((data) => {
  const d = data[AGENCY_DRAFT_KEY], r = data[PICK_RESULT_KEY];
  if (d && ((r && r.draftId === d.id) || d.review)) langReady.then(() => showEditor());
});
