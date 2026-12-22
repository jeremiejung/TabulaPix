"use strict";
// TabulaPix — fenêtre (popup ou colonne). Éléments communs, langue, popup ou colonne, vue Options, messages, suppression annulable.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

const STORAGE_KEY = "checkedAgencies";
const QUERY_KEY = "lastQuery";
const list = document.getElementById("list");
const input = document.getElementById("q");
const msg = document.getElementById("msg");

// En-tête fixe : sa hauteur sert de marge de défilement (focus, éléments mis
// en avant), et un filet le sépare de la liste dès qu'elle défile dessous.
const masthead = document.getElementById("masthead");
new ResizeObserver(() => document.documentElement.style.setProperty("--masthead-h", masthead.offsetHeight + "px")).observe(masthead);
const markStuck = () => masthead.classList.toggle("stuck", scrollY > 0);
addEventListener("scroll", markStuck, { passive: true });
markStuck();

// Une agence est « manuelle » si ni son URL ni « fill » ne transmettent les
// mots-clés : on ouvre la page et on copie les mots-clés dans le presse-papiers.
const isManual = (a) => !a.fill && !/\{(q|q:slug|payload)\}/.test(a.url);

/* ---------- Langue ---------- */

const langSelect = document.getElementById("langSelect");
applyI18n(); renderVersion(); // langue du navigateur tout de suite…
const langReady = loadLang().then((choice) => { // …puis celle choisie dans les réglages
  langSelect.value = choice;
  applyI18n(); renderVersion();
});

langSelect.addEventListener("change", async () => {
  await chrome.storage.local.set({ [LANG_KEY]: langSelect.value });
  await loadLang();
  applyI18n(); renderVersion();
  // Textes construits par le code : on les refait dans la nouvelle langue.
  await renderRemoved();
  await renderAttention();
  await renderShortcut();
  if (pendingImport) showImportConfirm(pendingImport, { focus: false }); // détail de l'import en cours
  fillFolderSelect();
  renderOptionFields(await currentOptionValues()); // la saisie en cours n'est pas perdue
  if (draft) { layoutEditor(Boolean(draft.editing)); setMode(draft.mode); ed.title.textContent = draft.editing ? t("ed.editTitle", { name: ed.name.value }) : t("ed.addTitle"); ed.submit.textContent = draft.editing ? t("ed.saveEdit") : t("ed.add"); }
  else { ed.title.textContent = t("ed.addTitle"); }
  list.textContent = "";
  await refreshList();
});

/* ---------- Popup ou panneau latéral ---------- */

// Le même fichier sert de popup et de panneau latéral.
const isPopup = chrome.extension.getViews({ type: "popup" }).includes(window);
if (!isPopup) document.documentElement.classList.add("panel");
// La vraie colonne latérale (ni la popup, ni la page ouverte dans un onglet pour un import) :
// elle retient elle-même la colonne comme mode de l'icône. Pas la popup : Chrome la ferme
// dès que la colonne s'ouvre, avant qu'elle ait pu l'enregistrer.
const isSidePanel = !isPopup && !chrome.extension.getViews({ type: "tab" }).includes(window);
if (isSidePanel) chrome.storage.local.set({ preferredMode: "panel" }).catch(() => {});

// L'identifiant de la fenêtre est lu dès l'ouverture : Chrome n'autorise
// l'ouverture du panneau que directement dans le clic.
let windowId = null;
chrome.windows.getCurrent().then(async (w) => {
  windowId = w.id;
  // Sécurité : popup ouverte alors que la colonne TabulaPix est déjà ouverte
  // dans cette fenêtre (normalement évité par le script d'arrière-plan) →
  // le clic sur l'icône sert d'interrupteur : on ferme la colonne et la popup.
  if (!isPopup || !chrome.runtime.getContexts) return;
  try {
    const panels = await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] });
    // Fenêtre non précisée par Chrome (-1) : on n'agit que s'il n'y a qu'une fenêtre.
    const single = (await chrome.windows.getAll({ windowTypes: ["normal"] })).length === 1;
    if (!panels.some((c) => c.windowId === w.id || (c.windowId === -1 && single))) return;
    if (chrome.sidePanel && chrome.sidePanel.close) await chrome.sidePanel.close({ windowId: w.id }).catch(() => {});
    window.close();
  } catch (_) { /* Chrome trop ancien : on garde la popup */ }
});

const headMsg = document.getElementById("headMsg"); // erreurs du bouton colonne, juste sous l'en-tête
// Bouton « colonne » : un interrupteur. Dans la fenêtre, il ouvre la colonne ; dans la colonne
// (enfoncé), il ramène la fenêtre. Le dernier choix est retenu sur cet ordinateur (non
// synchronisé : au bureau la colonne, chez soi la fenêtre) : l'icône de l'extension et son
// raccourci rouvrent ce mode-là.
const pinBtn = document.getElementById("pin");
pinBtn.setAttribute("aria-pressed", String(!isPopup));
if (!isPopup) pinBtn.dataset.i18nTitle = "main.unpin.title";
pinBtn.addEventListener("click", () => {
  if (!isPopup) { // colonne → fenêtre
    chrome.storage.local.set({ preferredMode: "popup" }).finally(async () => {
      try { if (chrome.sidePanel && chrome.sidePanel.close && windowId !== null) await chrome.sidePanel.close({ windowId }); } catch (_) { /* Chrome plus ancien */ }
      window.close();
    });
    return;
  }
  if (windowId === null || !chrome.sidePanel) {
    flash(t("main.panelUnavailable"), headMsg, "err"); // se replie après 15 s, comme les autres messages
    return;
  }
  chrome.storage.local.set({ preferredMode: "panel" }).catch(() => {}); // envoyé tout de suite (la colonne le refait en s'ouvrant)
  chrome.sidePanel.open({ windowId }).then(() => window.close(), () => {
    chrome.storage.local.set({ preferredMode: "popup" }).catch(() => {}); // colonne refusée : la fenêtre reste le mode
    flash(t("main.panelError"), headMsg, "err");
  });
});

// Colonne latérale : on le signale au script d'arrière-plan, qui fait alors
// agir l'icône de l'extension sur la colonne (pas de popup en plus). Un
// simple message (et non une connexion permanente, qui pouvait laisser une
// erreur « Receiving end does not exist » dans chrome://extensions).
if (!isPopup) chrome.runtime.sendMessage({ type: "panelOpened" }).catch(() => {});

/* ---------- Vue Options (dans la popup / le panneau) ---------- */

const mainForm = document.getElementById("form");
const settingsView = document.getElementById("settingsView");
const settingsForm = document.getElementById("settingsForm");
const addForm = document.getElementById("addForm");
const editorView = document.getElementById("editorView");
const fields = document.getElementById("fields");
const addMsg = document.getElementById("addMsg");

/* Messages : trois sortes, partout la même allure (12 px) —
   erreur (rouge, .err), action réussie (vert, .ok), information (gris).
   Un message bref se déroule en arrivant et se replie après 15 s ; une erreur
   de champ reste jusqu'à la correction, un bilan d'import jusqu'à l'action suivante. */
const MSG_MS = 15000;
function flash(text, el, kind) {
  if (el === msg) return showMsg(text, kind || "err"); // sous le bouton de recherche : par défaut, une erreur
  if (kind && !el.classList.contains("field-err")) el.className = "status" + (kind === "info" ? "" : " " + kind);
  el.textContent = text;
  if (el.classList.contains("field-err")) return; // reste jusqu'à la correction
  clearTimeout(el._msgTimer);
  unfold(el);
  // Replié seulement s'il n'a pas été remplacé entre-temps (un bilan écrit après ne disparaît pas).
  // Un long bilan (ex. import) reste un peu plus, le temps d'être lu.
  el._msgTimer = setTimeout(() => { if (el.textContent === text) fold(el, () => { if (el.textContent === text) el.textContent = ""; }); }, Math.max(MSG_MS, text.length * 70));
}

// Supprime une agence (mode Organiser). Une agence fournie est seulement
// retirée de la liste : « Restaurer » dans les options la fait revenir.
async function deleteAgency(a) {
  // Pas de fenêtre de confirmation : la suppression est immédiate et annulable.
  const snapshot = await chrome.storage.local.get(UNDO_KEYS);
  const li = list.querySelector(`li.agency[data-id="${CSS.escape(a.id)}"]`);
  const place = li ? { folder: li.closest("li.group").dataset.folder, index: [...li.parentElement.children].indexOf(li) } : null;
  if (a.custom) {
    // Agence ajoutée : effacée partout (case, ordre, masquage, dossier).
    const data = await chrome.storage.local.get({ [CUSTOM_KEY]: [], [STORAGE_KEY]: [], [ORDER_KEY]: [], [HIDDEN_KEY]: [], [FOLDER_OF_KEY]: {} });
    const without = (list) => (Array.isArray(list) ? list.filter((x) => x !== a.id) : []);
    const folderOf = data[FOLDER_OF_KEY] && typeof data[FOLDER_OF_KEY] === "object" ? data[FOLDER_OF_KEY] : {};
    delete folderOf[a.id];
    await chrome.storage.local.set({
      [CUSTOM_KEY]: data[CUSTOM_KEY].filter((c) => c && c.id !== a.id),
      [STORAGE_KEY]: without(data[STORAGE_KEY]), [ORDER_KEY]: without(data[ORDER_KEY]),
      [HIDDEN_KEY]: without(data[HIDDEN_KEY]), [FOLDER_OF_KEY]: folderOf
    });
  } else {
    const data = await chrome.storage.local.get({ [REMOVED_KEY]: [], [OVERRIDES_KEY]: {} });
    delete data[OVERRIDES_KEY][a.id];
    await chrome.storage.local.set({ [REMOVED_KEY]: [...new Set(data[REMOVED_KEY].concat(a.id))], [OVERRIDES_KEY]: data[OVERRIDES_KEY] });
  }
  // Autorisations libérées seulement à la fin du délai d'annulation.
  offerUndo(t("undo.agency", { name: a.name }), snapshot, place, `li.agency[data-id="${CSS.escape(a.id)}"]`);
}

/* ---------- Suppression annulable ---------- */
/* La ligne supprimée laisse place, au même endroit, à « X supprimée —
   Annuler » pendant quelques secondes (annoncé aux lecteurs d'écran). */
let undoMs = UNDO_DEFAULT * 1000; // le temps de remarquer une suppression par mégarde (réglable dans les options)
const undoSelect = document.getElementById("undoSelect");
function applyUndoDelay(v) { undoMs = undoDelay(v) * 1000; undoSelect.value = String(undoDelay(v)); }
chrome.storage.local.get(UNDO_DELAY_KEY).then((d) => applyUndoDelay(d[UNDO_DELAY_KEY]));
chrome.storage.local.onChanged.addListener((c) => { if (c[UNDO_DELAY_KEY]) applyUndoDelay(c[UNDO_DELAY_KEY].newValue); }); // autre fenêtre, import, configuration d'usine
undoSelect.addEventListener("change", () => chrome.storage.local.set({ [UNDO_DELAY_KEY]: Number(undoSelect.value) }));

/* Compte à rebours des annulations (10 s par défaut), montré dans le bouton : « ↶ 10 » sur une
   jauge qui se vide (la flèche seule si le bouton est réduit à une icône). L'état vit ici, hors de
   la page (la ligne ou le bouton peut être redessiné). En pause tant que la souris est dessus ou
   qu'il a le focus clavier. */
const countdowns = new Map(); // clé → { left, total (ms), onEnd }
function startCountdown(key, onEnd, ms = undoMs) {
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
// Chiffre (secondes restantes) et couleur (du gris foncé du bouton de recherche à l'aspect normal).
function paintCountdowns() {
  for (const el of document.querySelectorAll("[data-cd]")) {
    const c = countdowns.get(el.dataset.cd);
    if (!c) continue;
    el.style.setProperty("--cd-p", String(Math.max(0, Math.min(1, c.left / c.total)))); // jauge
    const n = el.querySelector(".cd-n");
    if (n) n.textContent = String(Math.max(1, Math.ceil(c.left / 1000)));
  }
}
// Contenu d'un bouton en compte à rebours : « ↶ 10 » ou « ↶ Annuler · 10 ».
function countdownContent(el, key, label) {
  el.textContent = "";
  el.dataset.cd = key;
  el.classList.add("cd");
  const arrow = icon("undo"); // flèche dessinée (le caractère ↶ change d'un système à l'autre)
  arrow.classList.add("cd-arrow");
  const n = document.createElement("span");
  n.className = "cd-n";
  n.setAttribute("aria-hidden", "true");
  el.append(arrow);
  if (el.classList.contains("icon")) return paintCountdowns(); // bouton réduit à une icône : la flèche seule, la jauge dit le temps
  if (label) { const l = document.createElement("span"); l.textContent = label; el.append(l, Object.assign(document.createElement("span"), { className: "cd-sep", textContent: "·", ariaHidden: "true" })); }
  el.append(n);
  paintCountdowns();
}
const UNDO_KEYS = ["customAgencies", "checkedAgencies", "agencyOrder", "hiddenAgencies", "agencyFolderOf", "agencyFolders", "removedAgencies", "agencyOverrides"];
let undo = null; // { label, snapshot, place, restored, timer }
function offerUndo(label, snapshot, place, restored) {
  if (undo) finishUndo();
  undo = { label, snapshot, place, restored };
  startCountdown("undo", finishUndo);
  applyUndo();
  announce(`${label} ${t("undo.hint", { n: undoMs / 1000 })}`); // délai réglé dans les options
}
function finishUndo() {
  if (!undo) return;
  stopCountdown("undo");
  undo = null;
  list.querySelector(".undo-row")?.remove();
  releaseUnusedOrigins();
}
async function doUndo() {
  const u = undo;
  if (!u) return;
  stopCountdown("undo");
  undo = null;
  const absent = UNDO_KEYS.filter((k) => !(k in u.snapshot)); // clés créées par la suppression
  if (absent.length) await chrome.storage.local.remove(absent);
  highlightFresh(u.restored);
  await chrome.storage.local.set(u.snapshot); // la liste se reconstruit, la ligne revient surlignée
  announce(t("undo.done"));
}
// Place la ligne « supprimée — Annuler » (après chaque reconstruction de la liste).
function applyUndo() {
  list.querySelector(".undo-row")?.remove();
  if (!undo || !undo.place) return;
  const row = document.createElement("li");
  row.className = "undo-row cd-zone";
  const text = document.createElement("span");
  text.textContent = undo.label;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cd-btn";
  countdownContent(btn, "undo", t("undo.action"));
  btn.setAttribute("aria-label", t("undo.action"));
  btn.dataset.key = "undo";
  btn.addEventListener("click", doUndo);
  row.append(text, btn);
  const { folder, index, listIndex } = undo.place;
  if (listIndex !== undefined) { list.insertBefore(row, list.children[listIndex] || null); return; }
  const items = list.querySelector(`li.group[data-folder="${CSS.escape(folder || "")}"] > .items`);
  if (items) items.insertBefore(row, items.children[index] || null);
}

// Masque ou réaffiche une agence (mode Organiser).
async function setHidden(id, hide) {
  const { [HIDDEN_KEY]: hidden = [] } = await chrome.storage.local.get(HIDDEN_KEY);
  const set = new Set(hidden);
  hide ? set.add(id) : set.delete(id);
  await chrome.storage.local.set({ [HIDDEN_KEY]: [...set] });
}

// Options : agences fournies supprimées, récupérables d'un clic.
// Agences fournies retirées qu'on peut restaurer. Celles mises de côté parce
// que l'utilisateur a déjà la même (ajoutée à la main) n'en font pas partie
// tant que la sienne existe : les restaurer ne ferait qu'un doublon.
async function restorableRemoved() {
  const ag = await loadAgencies();
  const options = await loadOptions();
  return AGENCIES.filter((a) => ag.removed.has(a.id) && !ag.custom.some((c) => sameAgencySite(a, c, options)));
}

async function renderRemoved() {
  const restorable = await restorableRemoved();
  document.getElementById("removedLine").hidden = !restorable.length;
  const names = restorable.map((a) => a.name);
  document.getElementById("removedText").textContent = t("opt.removed.line", { names: names.join(", ") });
}

// Réglages des options (sous-domaine Pixpalace) : enregistrés dès qu'on quitte
// le champ (ou Entrée), avec « ✓ Enregistré » à côté du libellé et l'erreur
// sous le champ. Plus de bouton : une seule façon d'enregistrer, comme la langue.
function renderOptionFields(values) {
  fields.textContent = "";
  for (const o of OPTIONS) {
    if (o.type === "check") { fields.append(optionCheck(o, values)); continue; }
    const div = document.createElement("div");
    div.className = "field";
    const label = document.createElement("label");
    label.htmlFor = "opt-" + o.id;
    label.className = "with-status";
    label.textContent = t(`opt.${o.id}.label`);
    const saved = document.createElement("span");
    saved.className = "saved";
    saved.setAttribute("role", "status");
    label.append(saved);
    const field = document.createElement("input");
    field.id = "opt-" + o.id;
    field.autocomplete = "off";
    field.spellcheck = false;
    field.value = values[o.id] ?? o.default;
    field.placeholder = o.default;
    const help = document.createElement("p");
    help.className = "help";
    help.id = `opt-${o.id}-help`;
    help.textContent = t(`opt.${o.id}.help`);
    const err = document.createElement("p");
    err.className = "status err field-err";
    err.id = `opt-${o.id}-err`;
    field.setAttribute("aria-describedby", `${help.id} ${err.id}`);
    field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); field.blur(); } });
    field.addEventListener("input", () => { err.textContent = ""; field.removeAttribute("aria-invalid"); saved.textContent = ""; });
    field.addEventListener("change", () => saveOption(o, field, saved, err));
    div.append(label, field, err, help);
    fields.append(div);
  }
}

// Option en case à cocher (« on » / « off »), enregistrée dès qu'on la coche ou la décoche.
function optionCheck(o, values) {
  const div = document.createElement("div");
  div.className = "field check-field";
  const label = document.createElement("label");
  label.className = "check-line";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.id = "opt-" + o.id;
  box.checked = optionValue(o.id, values) === "on";
  const text = document.createElement("span");
  text.textContent = t(`opt.${o.id}.label`);
  const saved = document.createElement("span");
  saved.className = "saved";
  saved.setAttribute("role", "status");
  label.append(box, " ", text, " ", saved);
  const help = document.createElement("p");
  help.className = "help";
  help.id = `opt-${o.id}-help`;
  help.textContent = t(`opt.${o.id}.help`);
  box.setAttribute("aria-describedby", help.id);
  box.addEventListener("change", async () => {
    const v = { ...(await loadOptions()), [o.id]: box.checked ? "on" : "off" };
    await chrome.storage.local.set({ [OPTIONS_KEY]: v });
    cachedOptions = v;
    saved.textContent = t("opt.saved");
    setTimeout(() => { if (saved.textContent === t("opt.saved")) saved.textContent = ""; }, 2500);
  });
  div.append(label, help);
  return div;
}

async function saveOption(o, field, saved, err) {
  const v = field.value.trim();
  if (v !== "" && !new RegExp(o.pattern).test(v)) {
    err.textContent = t(`opt.${o.id}.invalid`);
    field.setAttribute("aria-invalid", "true");
    return;
  }
  const values = { ...(await loadOptions()), [o.id]: v };
  await chrome.storage.local.set({ [OPTIONS_KEY]: values });
  cachedOptions = values;
  saved.textContent = t("opt.saved");
  setTimeout(() => { if (saved.textContent === t("opt.saved")) saved.textContent = ""; }, 2500);
}

// Valeurs affichées (non perdues si l'on change de langue en cours de saisie).
async function currentOptionValues() {
  const values = { ...(await loadOptions()) };
  for (const o of OPTIONS) { const f = document.getElementById("opt-" + o.id); if (f) values[o.id] = f.type === "checkbox" ? (f.checked ? "on" : "off") : f.value; }
  return values;
}

// À régler : sites qu'il faut encore autoriser, avec le nom des agences.
async function renderAttention() {
  const missing = await missingFillOrigins(await checkedAgencies());
  missingOrigins = [...missing.keys()];
  const names = [...missing.values()].flat().map((a) => a.name);
  document.getElementById("attention").hidden = !names.length;
  document.getElementById("attentionText").textContent = names.length === 1
    ? t("perm.banner.one", { names: names[0] })
    : t("perm.banner.many", { n: names.length, names: names.join(", ") });
  return names.length;
}

// Agences cochées et visibles : seules elles ont besoin de leur site autorisé
// (une agence livrée décochée ne réclame rien tant qu'on ne la coche pas).
async function checkedAgencies() {
  const ag = await loadAgencies();
  const { folders, folderOf } = await loadFolders();
  const hiddenFolders = new Set(folders.filter((f) => f.hidden).map((f) => f.id));
  const { [STORAGE_KEY]: checked } = await chrome.storage.local.get({ [STORAGE_KEY]: DEFAULT_CHECKED });
  return ag.all.filter((a) => checked.includes(a.id) && !ag.hidden.has(a.id) && !hiddenFolders.has(folderOf[a.id]));
}

// Accès rapide : le raccourci réellement défini dans Chrome.
// Raccourci de TabulaPix ; carnet activé, celui du carnet aussi (aucune touche proposée : « non défini » d'abord).
async function renderShortcut() {
  let cmds = [];
  try { cmds = await chrome.commands.getAll(); } catch (_) { /* rien */ }
  const keyOf = (name) => (cmds.find((c) => c.name === name) || {}).shortcut || "";
  document.getElementById("shortcutText").textContent = t("access.shortcut", { key: keyOf("_execute_action") || t("access.none") });
  const on = (await chrome.storage.local.get(CARNET_ON_KEY))[CARNET_ON_KEY] === true;
  const line = document.getElementById("carnetKeyText");
  line.hidden = !on;
  line.textContent = on ? t("access.carnet", { key: keyOf("open-carnet") || t("access.unset") }) : "";
  titleCarnetBtn(keyOf("open-carnet"));
  document.getElementById("shortcutBtn").textContent = t(on ? "access.changeMany" : "access.change");
}
document.getElementById("shortcutBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  if (isPopup) window.close();
});

let cachedOptions = {}; // réglages en mémoire (l'autorisation doit partir directement du clic)
loadOptions().then((o) => { cachedOptions = o; });

// Trois écrans dans la même page : recherche, éditeur d'agence, options.
// En changeant de vue, les messages de celle qu'on quitte sont tenus pour lus : ils ne
// reviennent pas au retour, même si leur délai n'était pas écoulé. (Les erreurs liées
// à un champ, qui restent jusqu'à la correction, ne sont pas concernées.)
function dismissMessages(view) {
  if (view === mainForm && msg.dataset.kind === "sweep") {
    clearTimeout(sweepMsgTimer);
    delete msg.dataset.kind;
    msg.textContent = "";
    msg.classList.remove("err", "ok", "unfold", "folding");
  }
  for (const el of view.querySelectorAll(".status, .saved")) {
    if (!el._msgTimer && !el.classList.contains("saved")) continue;
    clearTimeout(el._msgTimer);
    el._msgTimer = null;
    el.textContent = "";
    el.classList.remove("unfold", "folding");
  }
}
// Position de la liste quand on la quitte (crayon d'une agence en bas, options…) :
// rétablie au retour, pour ne pas se retrouver tout en haut.
let mainScroll = 0;
function showView(view) {
  const wasMain = !mainForm.hidden;
  if (wasMain && view !== mainForm) mainScroll = scrollY;
  for (const v of [mainForm, editorView, settingsView]) if (v !== view && !v.hidden) dismissMessages(v);
  mainForm.hidden = view !== mainForm;
  editorView.hidden = view !== editorView;
  settingsView.hidden = view !== settingsView;
  if (view === mainForm && wasMain) return; // déjà sur la liste (ex. fin du mode Modifier) : on ne bouge pas
  scrollTo(0, view === mainForm ? mainScroll : 0);
}

// Onglets en groupes (un par dossier) : enregistré dès qu'on coche.
// L'autorisation « groupes d'onglets » n'est demandée qu'à ce moment-là
// (Chrome l'annoncerait sinon à l'installation, pour une option désactivée
// par défaut) ; décocher la rend.
const tabGroupsOn = document.getElementById("tabGroupsOn"), tabGroupsCollapse = document.getElementById("tabGroupsCollapse");
async function renderTabGroups() {
  const { [TAB_GROUPS_KEY]: pref = {} } = await chrome.storage.local.get(TAB_GROUPS_KEY);
  const granted = await chrome.permissions.contains(TAB_GROUPS_PERMISSION).catch(() => false);
  tabGroupsOn.checked = Boolean(pref.enabled) && granted; // autorisation retirée dans Chrome : décochée
  tabGroupsCollapse.checked = Boolean(pref.collapsed);
  tabGroupsCollapse.disabled = !tabGroupsOn.checked;
}
function saveTabGroups() {
  tabGroupsCollapse.disabled = !tabGroupsOn.checked;
  return chrome.storage.local.set({ [TAB_GROUPS_KEY]: { enabled: tabGroupsOn.checked, collapsed: tabGroupsCollapse.checked } });
}
function showTabGroupsStatus(text, error = false) {
  const saved = document.getElementById("tabGroupsSaved");
  saved.classList.toggle("is-err", error);
  saved.textContent = text;
  setTimeout(() => { if (saved.textContent === text) saved.textContent = ""; }, 2500);
}
tabGroupsOn.addEventListener("change", async () => {
  chrome.storage.local.set({ [TG_OFFER_KEY]: "done" }); // réglé à la main : plus de proposition
  if (!tabGroupsOn.checked) {
    await saveTabGroups();
    chrome.permissions.remove(TAB_GROUPS_PERMISSION).catch(() => {});
    return showTabGroupsStatus(t("opt.saved"));
  }
  // La demande part directement du clic ; l'option est enregistrée tout de
  // suite (si la popup se ferme pendant la demande, rien n'est perdu : sans
  // autorisation, les onglets ne sont simplement pas regroupés).
  const asked = chrome.permissions.request(TAB_GROUPS_PERMISSION).catch(() => false);
  await saveTabGroups();
  if (await asked) return showTabGroupsStatus(t("opt.saved"));
  tabGroupsOn.checked = false;
  await saveTabGroups();
  showTabGroupsStatus(t("tabs.refused"), true);
});
tabGroupsCollapse.addEventListener("change", async () => { await saveTabGroups(); showTabGroupsStatus(t("opt.saved")); });

/* ---------- Carnet de photographes ---------- */

// Désactivé par défaut. Activé dans les Options : le bouton « Photographes » de l'en-tête et « Ouvrir le
// carnet » sous la case ouvrent carnet.html (ou ramènent à son onglet) ; l'arrière-plan ajoute le clic droit sur l'icône et
// un raccourci facultatif. Décocher masque bouton et page, sans effacer le carnet chiffré.
// « Effacer le carnet » ne retire que la clé du carnet.
const carnetBtn = document.getElementById("carnetBtn"), carnetOn = document.getElementById("carnetOn");
const carnetOpen = document.getElementById("carnetOpenLine");
const carnetTiles = document.getElementById("carnetTiles"), carnetTilesErr = document.getElementById("carnetTilesErr");
const carnetErase = document.getElementById("carnetErase"), carnetEraseBox = document.getElementById("carnetEraseConfirm");
let carnetAsking = false; // demande d'autorisation du serveur de tuiles en cours
const showCarnetEntry = (on) => { carnetBtn.hidden = !on; };
chrome.storage.local.get(CARNET_ON_KEY).then((d) => showCarnetEntry(d[CARNET_ON_KEY] === true));
// Infobulle du bouton « Photographes » de l'en-tête : avec son raccourci quand il est défini dans Chrome.
function titleCarnetBtn(key) { carnetBtn.title = key ? t("carnet.btn.key", { key }) : t("carnet.btn"); }
(async () => {
  try { await langReady; const c = (await chrome.commands.getAll()).find((x) => x.name === "open-carnet"); if (c && c.shortcut) titleCarnetBtn(c.shortcut); } catch (_) { /* rien */ }
})();
// Réglé ailleurs (autre fenêtre, colonne, configuration d'usine) : bouton et options suivent.
chrome.storage.local.onChanged.addListener((c) => {
  if (c[CARNET_ON_KEY]) showCarnetEntry(c[CARNET_ON_KEY].newValue === true);
  if ((c[CARNET_ON_KEY] || c[CARNET_KEY] || c[CARNET_TILES_KEY] || c[CARNET_LOCK_KEY] || c[CARNET_UNIT_KEY]) && !settingsView.hidden) renderCarnet();
  if (c[CARNET_ON_KEY] && !settingsView.hidden) renderShortcut();
});

// fill : remet aussi le champ des fonds de carte (en arrivant dans les options, pas pendant la saisie).
async function renderCarnet(fill = false) {
  const d = await chrome.storage.local.get([CARNET_ON_KEY, CARNET_TILES_KEY, CARNET_KEY, CARNET_LOCK_KEY, CARNET_UNIT_KEY]);
  carnetOn.checked = d[CARNET_ON_KEY] === true;
  // Délai du verrou d'inactivité (absent : 1 h) ; 0 : seulement à la fermeture de l'onglet.
  document.getElementById("carnetLockField").hidden = !carnetOn.checked;
  document.getElementById("carnetLock").value = String(carnetLockMinutes(d[CARNET_LOCK_KEY]));
  document.getElementById("carnetUnitField").hidden = !carnetOn.checked;
  document.getElementById("carnetUnit").value = carnetUnit(d[CARNET_UNIT_KEY]);
  // Serveur de cartes : un réglage avancé, replié ; ouvert d'office si une autre adresse est enregistrée.
  const adv = document.getElementById("carnetAdvanced");
  adv.hidden = !carnetOn.checked;
  carnetOpen.hidden = !carnetOn.checked;
  document.getElementById("carnetKeep").hidden = !carnetOn.checked;
  // Ce que voit OpenStreetMap, sous ce qui concerne la carte ; autre serveur : dit dans le réglage avancé.
  document.getElementById("carnetPrivacy").hidden = !carnetOn.checked || carnetTileUrl(d[CARNET_TILES_KEY]) !== CARNET_TILES_DEFAULT;
  if (fill && typeof d[CARNET_TILES_KEY] === "string" && d[CARNET_TILES_KEY]) adv.open = true;
  if (fill) {
    carnetTiles.value = typeof d[CARNET_TILES_KEY] === "string" ? d[CARNET_TILES_KEY] : "";
    carnetTilesErr.textContent = "";
    carnetTiles.removeAttribute("aria-invalid");
  }
  // Fonds OpenStreetMap sans l'autorisation (refusée) : une phrase sous la case.
  // Pendant la demande, rien : la réponse n'est pas encore connue.
  const needsPerm = carnetOn.checked && carnetTileUrl(d[CARNET_TILES_KEY]) === CARNET_TILES_DEFAULT;
  const granted = !needsPerm || carnetAsking || await chrome.permissions.contains({ origins: [CARNET_TILES_ORIGIN] }).catch(() => true);
  document.getElementById("carnetPermNote").hidden = granted;
  const exists = d[CARNET_KEY] !== undefined;
  if (!exists) carnetEraseBox.hidden = true;
  carnetErase.hidden = !exists || !carnetEraseBox.hidden; // rien à effacer : pas de bouton
}
function showSaved(el, text) {
  el.textContent = text;
  setTimeout(() => { if (el.textContent === text) el.textContent = ""; }, 2500);
}
// En cochant, avec les fonds OpenStreetMap : l'autorisation de tile.openstreetmap.org est demandée
// directement depuis le clic (elle permet d'envoyer le Referer de TabulaPix, voir shared.js).
// Refusée, le carnet est activé quand même (liste, recherche et distances marchent sans fond).
// La popup peut se fermer pendant la demande : le carnet est déjà enregistré comme activé, et
// une autorisation accordée est prise en compte par l'arrière-plan (permissions.onAdded).
carnetOn.addEventListener("change", async () => {
  const on = carnetOn.checked;
  const ask = on && carnetTileUrl(carnetTiles.value.trim()) === CARNET_TILES_DEFAULT;
  const asked = ask ? chrome.permissions.request({ origins: [CARNET_TILES_ORIGIN] }).catch(() => false) : null;
  // Décoché : l'accès au serveur de tuiles est rendu (redemandé en cochant de nouveau).
  if (!on) chrome.permissions.remove({ origins: [CARNET_TILES_ORIGIN] }).catch(() => {});
  carnetAsking = Boolean(asked);
  await chrome.storage.local.set({ [CARNET_ON_KEY]: on });
  await renderCarnet();
  showSaved(document.getElementById("carnetSaved"), t("opt.saved"));
  // Juste après l'activation, une fois : où retrouver le carnet ensuite.
  document.getElementById("carnetWhere").textContent = on ? t("carnet.opt.where") : "";
  await renderShortcut();
  if (!asked) return;
  const granted = await asked;
  carnetAsking = false;
  // Décoché pendant la demande : l'accès accordé entre-temps est rendu.
  if (granted && !carnetOn.checked) await chrome.permissions.remove({ origins: [CARNET_TILES_ORIGIN] }).catch(() => {});
  await renderCarnet();
});

// « Autoriser » dans la phrase sous la case : la même demande, depuis son propre clic.
document.getElementById("carnetPermAsk").addEventListener("click", () => {
  chrome.permissions.request({ origins: [CARNET_TILES_ORIGIN] }).catch(() => false).then(() => renderCarnet());
});

// Fonds de carte : en https, avec {z}, {x} et {y} ; sinon un message et rien n'est enregistré.
// Champ vide : la valeur par défaut (OpenStreetMap).
async function saveCarnetTiles() {
  const v = carnetTiles.value.trim();
  carnetTiles.value = v;
  const code = v ? carnetTilesError(v) : "";
  if (code) {
    carnetTilesErr.textContent = t("carnet.opt.err." + code);
    carnetTiles.setAttribute("aria-invalid", "true");
    return;
  }
  carnetTilesErr.textContent = "";
  carnetTiles.removeAttribute("aria-invalid");
  const { [CARNET_TILES_KEY]: cur = "" } = await chrome.storage.local.get(CARNET_TILES_KEY);
  if (cur === v) return;
  if (v) await chrome.storage.local.set({ [CARNET_TILES_KEY]: v });
  else await chrome.storage.local.remove(CARNET_TILES_KEY);
  showSaved(document.getElementById("carnetTilesSaved"), t("opt.saved"));
}
carnetTiles.addEventListener("change", saveCarnetTiles);
document.getElementById("carnetLock").addEventListener("change", async (e) => {
  await chrome.storage.local.set({ [CARNET_LOCK_KEY]: Number(e.target.value) });
  showSaved(document.getElementById("carnetLockSaved"), t("opt.saved"));
});
document.getElementById("carnetUnit").addEventListener("change", async (e) => {
  await chrome.storage.local.set({ [CARNET_UNIT_KEY]: e.target.value });
  showSaved(document.getElementById("carnetUnitSaved"), t("opt.saved"));
});
carnetTiles.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); carnetTiles.blur(); } });
carnetTiles.addEventListener("input", () => { carnetTilesErr.textContent = ""; carnetTiles.removeAttribute("aria-invalid"); });

function closeCarnetErase(focus = true) {
  carnetEraseBox.hidden = true;
  carnetErase.hidden = false;
  if (focus) carnetErase.focus();
}
carnetErase.addEventListener("click", () => {
  carnetErase.hidden = true;
  armEraseWord(document.getElementById("carnetEraseWordLabel"), document.getElementById("carnetEraseWord"), document.getElementById("carnetEraseOk"));
  carnetEraseBox.hidden = false;
  carnetEraseBox.scrollIntoView({ block: "nearest" });
  document.getElementById("carnetEraseCancel").focus(); // le choix sans risque d'abord
});
document.getElementById("carnetEraseCancel").addEventListener("click", () => closeCarnetErase());
document.getElementById("carnetEraseOpen").addEventListener("click", () => openCarnetPage()); // l'export se fait dans le carnet ouvert
carnetEraseBox.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closeCarnetErase(); } });
document.getElementById("carnetEraseOk").addEventListener("click", async () => {
  if (!eraseWordMatches(document.getElementById("carnetEraseWord").value)) return;
  await chrome.storage.local.remove(CARNET_KEY); // le carnet seul : réglages et agences ne changent pas
  carnetEraseBox.hidden = true;
  await renderCarnet();
  flash(t("carnet.erase.done"), document.getElementById("carnetMsg"), "ok");
  carnetOn.focus();
});

// Bouton d'en-tête, bouton des Options : l'onglet du carnet (openCarnetTab, shared.js).
async function openCarnetPage() {
  try { await openCarnetTab(); } catch (_) {
    flash(t("carnet.openError"), headMsg, "err");
    return;
  }
  if (isPopup) window.close();
}
carnetBtn.addEventListener("click", openCarnetPage);
document.getElementById("carnetOpen").addEventListener("click", openCarnetPage);

async function showSettings() {
  await renderRemoved();
  await renderAttention(); // sites encore à autoriser (import, refus…)
  await renderShortcut();
  await renderTabGroups();
  carnetEraseBox.hidden = true; // confirmation laissée ouverte : refermée en revenant aux options
  document.getElementById("carnetMsg").textContent = "";
  document.getElementById("carnetWhere").textContent = ""; // l'indication ne revient pas
  await renderCarnet(true);
  renderOptionFields(await loadOptions());
  document.getElementById("restoreMsg").textContent = "";
  hideImportConfirm();
  hideExportBox();
  // Boîte « Configuration d'usine » laissée ouverte : refermée en revenant aux options.
  document.getElementById("factoryConfirm").hidden = true;
  document.getElementById("factoryBtn").hidden = false;
  showView(settingsView);
  document.getElementById("back").focus();
}

async function showMain() {
  await refreshList();
  showView(mainForm);
  applyFresh(); // agence ajoutée ou modifiée : ramenée à l'écran si elle n'y est plus (liste enfin visible)
  if (!organizing) input.focus({ preventScroll: true }); // le champ est dans l'en-tête toujours visible
}

// Éditeur d'agence : a = agence à modifier ; sans a, ajout (ou brouillon repris).
async function showEditor(a) {
  // Réouverture après le repérage sur le site : l'éditeur peut s'ouvrir avant la liste,
  // donc avant que les dossiers soient chargés ; il les charge lui-même pour son menu.
  if (!currentFolders.length) currentFolders = (await loadFolders()).folders;
  fillFolderSelect();
  let prefilled = null;
  if (a) startEdit(a);
  else if (!(await restoreDraft())) { resetEditor(); prefilled = await prefillFromActiveTab(); }
  showView(editorView);
  $id("shareHint").hidden = Boolean(draft && draft.editing); // ajout seulement : en modification, un code n'a pas sa place
  if (draft && draft.editing) ed.name.focus();
  else if (prefilled === "both") detectBtn.focus();     // il ne reste qu'à cliquer « Détecter »
  else if (prefilled === "url") ed.detQ.focus();
  else ed.detUrl.focus();
}

// Ajout : on part de la page ouverte dans l'onglet actif (souvent la page de
// résultats de l'agence) et des derniers mots-clés cherchés s'ils y figurent,
// sinon du paramètre de recherche de l'adresse (q, query, search…).
// Renvoie "both", "url" ou null.
async function prefillFromActiveTab() {
  let tab = null;
  try { [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); } catch (_) { /* rien */ }
  const url = tab && (tab.url || tab.pendingUrl);
  if (!url || !/^https:\/\//i.test(url)) return null;
  ed.detUrl.value = url;
  const { [QUERY_KEY]: last = "" } = await chrome.storage.local.get(QUERY_KEY);
  let q = "";
  if (last) {
    const r = await detectSearchUrl(url, last);
    if (!r.error && !r.notFound) q = last;
  }
  if (!q) {
    try {
      const params = new URL(url).searchParams;
      for (const k of ["q", "query", "search", "searchTerm", "keywords", "keyword", "text", "phrase", "term", "qt", "k", "kw", "s"]) {
        const v = (params.get(k) || "").trim();
        if (v) { q = v; break; }
      }
    } catch (_) { /* adresse illisible */ }
  }
  if (q) ed.detQ.value = q;
  ed.detectMsg.className = "status ok";
  flash(t(q ? "ed.prefilled" : "ed.prefilledUrl"), ed.detectMsg, "info");
  return q ? "both" : "url";
}

// Retour à la liste après l'éditeur : l'agence ajoutée ou modifiée y est
// surlignée (pas de message, qui ferait bouger la liste en disparaissant).
async function leaveEditor(id) {
  resetEditor();
  if (id) highlightFresh(`li.agency[data-id="${CSS.escape(id)}"]`);
  await showMain();
}

document.getElementById("settings").addEventListener("click", showSettings);
document.getElementById("back").addEventListener("click", showMain);
document.getElementById("edBack").addEventListener("click", () => leaveEditor());

// Version en cours, dans le pied de page (avant le lien vers le code source).
function renderVersion() {
  const site = document.getElementById("siteLink"); // le site, dans la langue de l'interface
  if (site) site.href = t("footer.siteUrl");
  const el = document.getElementById("appVersion");
  if (!el) return;
  // Les points du numéro dans le rouge des pixels, comme le ♡ et le point final.
  const [before, after = ""] = t("footer.version", { v: "\u0000" }).split("\u0000");
  const parts = chrome.runtime.getManifest().version.split(".").flatMap((n, i) => {
    if (!i) return [n];
    const dot = document.createElement("span");
    dot.className = "px";
    dot.textContent = ".";
    return [dot, n];
  });
  el.replaceChildren(before, ...parts, after);
}

