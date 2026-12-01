"use strict";
// TabulaPix — fenêtre (popup ou colonne). Liste des agences : adresses de recherche, icônes, mode Modifier, autorisations, rendu, glisser, cases.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Construction des URL ---------- */

const utf8 = (s) => new TextEncoder().encode(s);
// gzip et base64 : gzipBytes, bytesToBase64 (shared.js)

const toHex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();

async function applySteps(text, steps) {
  let value = text; // string ou Uint8Array
  for (const step of steps || []) {
    const asBytes = typeof value === "string" ? utf8(value) : value;
    const asText = typeof value === "string" ? value : new TextDecoder().decode(value);
    switch (step) {
      case "uri": value = encodeURIComponent(asText); break;
      case "hex": value = toHex(asBytes); break;
      case "gzip": value = await gzipBytes(asBytes); break;
      case "base64": value = bytesToBase64(asBytes); break;
      default: throw new Error(t("spec.step", { step }));
    }
  }
  return typeof value === "string" ? value : bytesToBase64(value);
}

async function buildUrl(agency, q, options) {
  // {q:slug} : mots séparés par des tirets (ex. « estonie-frontière »).
  const slug = q.split(/\s+/).filter(Boolean).map(encodeURIComponent).join("-");
  let url = applyOptions(agency.url, options).split("{q:slug}").join(slug).split("{q}").join(encodeURIComponent(q));
  if (url.includes("{payload}")) {
    const jsonSafe = JSON.stringify(q).slice(1, -1); // échappe " et \
    const payload = (agency.payload || "").split("{q}").join(jsonSafe);
    url = url.split("{payload}").join(await applySteps(payload, agency.encode));
  }
  return url;
}

/* ---------- Interface ---------- */

const ORDER_KEY = "agencyOrder";
let ALL = AGENCIES; // intégrées + personnalisées (complété au chargement)
let AGENCY_BY_ID = new Map(ALL.map((a) => [a.id, a]));
let currentFolderOf = {}; // dossier de chaque agence (pour les groupes d'onglets)
let keptChecked = []; // coches des agences d'un dossier masqué (absentes de la liste)
let fullOrder = []; // ordre de toutes les agences, masquées comprises

// Ordre choisi par l'utilisateur ; une agence ajoutée depuis dans config.js
// se place juste après celle qui la précède dans config.js (sinon en tête),
// les agences retirées sont ignorées.
function orderedAgencies(order) {
  const seen = new Set();
  const out = [];
  for (const id of order) {
    const a = AGENCY_BY_ID.get(id);
    if (a && !seen.has(id)) { out.push(a); seen.add(id); }
  }
  ALL.forEach((a, i) => {
    if (seen.has(a.id)) return;
    const prev = i > 0 ? out.indexOf(ALL[i - 1]) : -1;
    out.splice(prev + 1, 0, a);
    seen.add(a.id);
  });
  return out;
}

/* ---------- Icônes (SVG dessinés, même trait partout) ---------- */
const ICONS = {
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
};
function icon(name) {
  const tpl = document.createElement("template");
  tpl.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
  return tpl.content.firstChild;
}

/* ---------- Mode « Organiser » : ordre, dossiers, couleurs ---------- */
let organizing = false;
const organizeBtn = document.getElementById("organize");
function setOrganizing(on) {
  organizing = on;
  document.documentElement.classList.toggle("organizing", on);
  organizeBtn.setAttribute("aria-pressed", String(on));
  // Le mot affiché (« Terminé ») fait partie du nom lu par les lecteurs d'écran.
  organizeBtn.setAttribute("aria-label", on ? `${t("main.organize.done")} — ${t("main.organize")}` : t("main.organize"));
  // Pas de recherche pendant l'organisation : on ne reste pas dans ce mode par mégarde.
  const go = document.getElementById("go");
  // …ni de sélection : les pastilles et le menu « Plus » attendent aussi la fin.
  input.disabled = go.disabled = on;
  go.title = input.title = on ? t("main.organize.blocked") : "";
  closeSelMenu(false);
  if (on && !selNaming.hidden) { selNaming.hidden = true; selBar.hidden = false; }
  enterSelEdit(on);
  return refreshList().then(() => { if (!on) input.focus(); });
}
organizeBtn.addEventListener("click", () => setOrganizing(!organizing));
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  if (organizing && !dragged && !mainForm.hidden && selOpen) {
    e.preventDefault();
    const s = selections.find((x) => x.id === selOpen.id);
    if (s) toggleOpenSelection(s); // Échap referme d'abord la sélection ouverte
  } else if (organizing && !dragged && !mainForm.hidden) { e.preventDefault(); setOrganizing(false); }
  // Éditeur, options : Échap revient d'un cran (au lieu de fermer la popup).
  else if (!editorView.hidden) { e.preventDefault(); leaveEditor(); }
  else if (!settingsView.hidden) { e.preventDefault(); showMain(); }
});

// Une ligne d'agence : case et nom ; en mode Organiser, une poignée à droite.
function agencyItem(a, checked, isHidden = false, inHiddenFolder = false) {
  const li = document.createElement("li");
  li.className = "agency";
  li.dataset.id = a.id;
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.className = "agency-box";
  box.value = a.id;
  box.dataset.key = "a:" + a.id;
  // Masquée (ou dans un dossier masqué) : la coche est gardée et montrée, mais inactive ;
  // elle reprend effet quand l'agence est réaffichée.
  box.checked = checked.includes(a.id);
  box.disabled = isHidden || inHiddenFolder;
  if (isHidden) li.classList.add("is-hidden");
  box.addEventListener("change", save);
  box.addEventListener("keydown", (e) => {
    // Réordonner au clavier, à tout moment (équivalent de la poignée).
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    moveAgency(li, e.key === "ArrowUp");
  });
  let name;
  if (organizing) {
    // Mode Organiser : le nom se modifie sur place, comme celui d'un dossier.
    name = document.createElement("input");
    name.className = "aname-input";
    name.dataset.key = "an:" + a.id;
    name.value = a.name;
    name.maxLength = 40;
    name.autocomplete = "off";
    name.spellcheck = false;
    name.title = a.name;
    name.setAttribute("aria-label", t("ag.rename", { name: a.name }));
    name.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); name.blur(); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); name.value = a.name; name.blur(); }
    });
    // Sélectionner du texte dans le champ ne doit pas faire glisser la ligne.
    name.addEventListener("focus", () => { li.draggable = false; });
    name.addEventListener("blur", () => { li.draggable = true; });
    name.addEventListener("change", () => renameAgency(a, name));
  } else {
    name = document.createElement("span");
    name.className = "name";
    name.textContent = a.name;
  }
  name.dir = "auto"; // noms en arabe, hébreu… dans le bon sens
  label.append(box, name);
  if (!organizing && newAgencies.has(a.id)) {
    const pill = document.createElement("span");
    pill.className = "new-pill";
    pill.textContent = t("main.new");
    pill.title = t("main.new.title");
    label.append(pill);
  }
  if (isManual(a)) {
    const hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = t("main.paste");
    hint.title = t("main.paste.title");
    label.append(hint);
  }
  li.append(label);
  if (organizing) {
    const eye = eyeButton(isHidden, t(isHidden ? "ag.show" : "ag.hide", { name: a.name }), () => setHidden(a.id, !isHidden), "h:" + a.id);
    eye.setAttribute("aria-pressed", String(isHidden));
    const edit = toolButton("pencil", t("opt.edit", { name: a.name }), () => showEditor(a));
    const del = toolButton("trash", t("opt.delete", { name: a.name }), () => deleteAgency(a));
    del.classList.add("fdel");
    // Même ordre que sur un dossier : crayon, corbeille, œil. La corbeille n'est pas
    // collée au nom ; l'œil reste en dernier, contre la poignée : quand les autres
    // outils apparaissent au survol, ils s'ajoutent à sa gauche et l'œil ne bouge pas.
    // (Envoyer est hors de ce mode : c'est un geste d'usage, pas de rangement.)
    li.append(edit, del, eye, grip(t("main.handle")));
    li.draggable = true; // on la glisse aussi par son nom
    label.title = t("main.handle");
  } else {
    // Hors Organiser : poignée affichée au survol, on réordonne sans changer de mode.
    // Envoyer (avion) : au survol aussi, pour les agences ajoutées ou fournies modifiées.
    if (isShareable(a)) {
      const share = toolButton("share", t("share.agency", { name: a.name }), () => copyShareCode({ agencyIds: [a.id] }, msg));
      share.classList.add("row-share");
      li.append(share);
    }
    // Agence avec une page de connexion : l'icône « Se connecter » à côté.
    if (a.login && !isHidden) {
      const login = toolButton("login", t("ag.login", { name: a.name }), () => openLogin(a));
      login.classList.add("login-tool");
      login.dataset.key = "l:" + a.id;
      li.append(login);
    }
    li.append(grip(t("main.handle")));
  }
  return li;
}

// Page de connexion de l'agence, dans son onglet s'il est ouvert (le script
// d'arrière-plan relancera ensuite la dernière recherche de cet onglet).
async function openLogin(a) {
  const res = await chrome.runtime.sendMessage({ type: "login", id: a.id }).catch(() => null);
  if (res && res.ok && isPopup) window.close();
}

// Œil (masquer / réafficher). Il montre l'état (ouvert : affiché, barré : masqué) ; l'action est dans l'infobulle.
function eyeButton(hidden, title, onClick, key) {
  const b = toolButton(hidden ? "eyeOff" : "eye", title, onClick);
  b.dataset.key = key;
  b.classList.add("eye-toggle");
  return b;
}

// Renommage sur place (mode Organiser). Agence fournie : nom enregistré comme
// une modification (« Rétablir l'original » le défait) ; agence ajoutée : son nom.
async function renameAgency(a, input) {
  const n = input.value.trim();
  if (n === a.name) { input.value = a.name; return; }
  if (!n || n.length > 40) {
    input.value = a.name;
    input.setCustomValidity(t("ed.err.name"));
    input.reportValidity();
    input.addEventListener("input", () => input.setCustomValidity(""), { once: true });
    return;
  }
  if (a.custom) {
    const { [CUSTOM_KEY]: list = [] } = await chrome.storage.local.get(CUSTOM_KEY);
    await chrome.storage.local.set({ [CUSTOM_KEY]: list.map((c) => (c && c.id === a.id ? { ...c, name: n } : c)) });
    return;
  }
  const original = ORIGINAL_BY_ID.get(a.id);
  if (!original) return;
  const { [OVERRIDES_KEY]: overrides = {} } = await chrome.storage.local.get(OVERRIDES_KEY);
  const ov = overrides[a.id] ? { ...overrides[a.id] }
    : { url: original.url, ...(original.payload !== undefined ? { payload: original.payload, encode: original.encode } : {}) };
  if (n === original.name) delete ov.name; else ov.name = n;
  // Plus rien de différent de l'original : la modification disparaît.
  const plain = ov.url === original.url && (ov.payload || "") === (original.payload || "")
    && (ov.encode || []).join() === (original.encode || []).join() && ov.fill === undefined && ov.login === undefined && ov.name === undefined;
  if (plain) delete overrides[a.id]; else overrides[a.id] = ov;
  await chrome.storage.local.set({ [OVERRIDES_KEY]: overrides });
}

// Partage : le code est copié, à coller dans la messagerie de la rédaction.
async function copyShareCode(what, msgEl) {
  let share = null;
  try { share = await buildShareCode(what); } catch (_) { /* rien */ }
  let text, err = false;
  if (!share) text = t("share.nothing");
  else {
    try {
      await navigator.clipboard.writeText(share.code);
      text = t(what.folderId ? "share.copied.folder" : "share.copied", { name: share.name, agencies: selCount(share.agencies) });
    } catch (_) { text = t("share.copyFailed"); err = true; }
  }
  if (msgEl === msg) return showMsg(text, err ? "err" : share ? "ok" : "info"); // sous le bouton de recherche : 15 s, puis replié
  flash(text, msgEl, err ? "err" : share ? "ok" : "info");
}

function toolButton(name, title, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "icon-btn bare tool";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.append(icon(name));
  b.addEventListener("click", onClick);
  return b;
}

/* ---------- Autorisations des sites dont on remplit le champ ---------- */

// Sites (motif d'origine → agences) que Chrome n'autorise pas encore :
// import d'une configuration, autorisation refusée ou retirée dans Chrome…
async function missingFillOrigins(agencies) {
  const options = await loadOptions();
  const out = new Map();
  for (const a of agencies) {
    if (!a.fill) continue;
    const host = hostOf(a.url, options);
    if (!host) continue;
    const origin = originPattern(host);
    if (!out.has(origin)) out.set(origin, []);
    out.get(origin).push(a);
  }
  for (const origin of [...out.keys()]) {
    if (await chrome.permissions.contains({ origins: [origin] })) out.delete(origin);
  }
  return out;
}

// La demande doit partir directement du clic (aucune attente avant).
function askPermission(origins) {
  // Accordée : le bandeau et la pastille disparaissent ; refusée : ils restent.
  // Le site avec et sans « www. » : la page peut rediriger de l'un à l'autre.
  const both = [...new Set(origins.flatMap((o) => fillOriginPatterns(o.replace(/^https:\/\/|\/\*$/g, ""))))];
  chrome.permissions.request({ origins: both }).then(() => refreshList()).catch(() => {});
}

let pendingOrigins = [];
const permBanner = document.getElementById("permBanner");
function renderPermBanner(missing) {
  pendingOrigins = [...missing.keys()];
  blockedIds = new Set([...missing.values()].flat().map((a) => a.id));
  updateGoCount();
  const names = [...missing.values()].flat().map((a) => a.name);
  permBanner.hidden = !names.length;
  document.getElementById("permText").dir = "auto";
  const text = document.getElementById("permText");
  text.textContent = names.length === 1 ? t("perm.short.one", { names: names[0] }) : t("perm.short.many", { n: names.length });
  // La phrase complète (et les noms) en infobulle ; les pastilles « à autoriser » montrent lesquelles.
  text.title = names.length === 1
    ? t("perm.banner.one", { names: names[0] })
    : t("perm.banner.many", { n: names.length, names: names.join(", ") });
}
document.getElementById("permBtn").addEventListener("click", () => askPermission(pendingOrigins));

function permPill(origin) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "perm-pill";
  b.textContent = t("perm.row");
  b.title = t("perm.row.title", { host: origin.replace(/^https:\/\/|\/\*$/g, "") });
  b.addEventListener("click", () => askPermission([origin]));
  return b;
}
// Autorisation accordée ou retirée ailleurs (réglages de Chrome) : on met à jour.
chrome.permissions.onAdded.addListener(() => { if (!mainForm.hidden) refreshList(); });
chrome.permissions.onRemoved.addListener(() => { if (!mainForm.hidden) refreshList(); });

// Mode Organiser : ajout d'une agence (ouvre l'éditeur).
function addAgencyRow() {
  const li = document.createElement("li");
  li.className = "add-agency";
  const b = document.createElement("button");
  b.type = "button";
  b.className = "add-btn";
  b.append(icon("plus"), document.createTextNode(t("ed.addTitle")));
  b.addEventListener("click", async () => { await chrome.storage.session.remove(AGENCY_DRAFT_KEY); showEditor(); });
  li.append(b);
  return li;
}

function grip(title) {
  const g = document.createElement("span");
  g.className = "grip";
  g.draggable = true;
  g.title = title;
  g.setAttribute("aria-hidden", "true");
  g.append(icon("grip"));
  return g;
}

// Alt + ↑ / ↓ : monte ou descend l'agence ; au bord d'un dossier, elle passe
// dans le dossier voisin (ou parmi les agences sans dossier).
function moveAgency(li, up) {
  clearNew(li.dataset.id);
  if (li.classList.contains("fresh")) endFresh(li); // déplacée : plus de surlignage « ajoutée »
  const sib = up ? li.previousElementSibling : li.nextElementSibling;
  if (sib) up ? sib.before(li) : sib.after(li);
  else {
    const groups = [...list.querySelectorAll("li.group")];
    const target = groups[groups.indexOf(li.closest("li.group")) + (up ? -1 : 1)];
    if (!target) return;
    if (target.classList.contains("collapsed")) setCollapsed(target, false);
    const items = target.querySelector(".items");
    up ? items.append(li) : items.prepend(li);
  }
  li.querySelector("input").focus();
  saveOrder();
  saveFolderMembership();
  updateFolderStates();
  const group = li.closest("li.group"), rows = [...group.querySelectorAll("li.agency")];
  const where = group.dataset.folder ? group.querySelector(".fname-input, .folder-name").value || group.querySelector(".folder-name")?.textContent : t("folder.root");
  announce(t("a11y.moved", { name: li.querySelector(".name").textContent, where, pos: rows.indexOf(li) + 1, total: rows.length }));
}

// Annonce pour les lecteurs d'écran (zone #live, polie).
function announce(text) {
  const live = document.getElementById("live");
  live.textContent = "";
  requestAnimationFrame(() => { live.textContent = text; });
}

// Titre d'un dossier : flèche (replier), case à trois états, nom, compteur ;
// en mode Organiser : nom modifiable, couleur, suppression, poignée.
function folderHead(f, color, group) {
  const head = document.createElement("div");
  head.className = "group-head";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "toggle";
  toggle.dataset.key = "t:" + f.id;
  toggle.title = t("folder.toggle", { name: f.name });
  toggle.setAttribute("aria-label", toggle.title);
  toggle.setAttribute("aria-expanded", String(!f.collapsed));
  toggle.append(icon("chevron"));
  toggle.addEventListener("click", () => setCollapsed(group, !group.classList.contains("collapsed"), true));
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.className = "folder-box";
  box.setAttribute("aria-label", f.name); // la case seule : le nom n'en fait plus partie
  box.disabled = Boolean(f.hidden); // dossier masqué : rien n'y est cherché
  box.dataset.key = "f:" + f.id;
  // Cocher le dossier coche (ou décoche) toutes ses agences.
  box.addEventListener("change", () => {
    group.querySelectorAll("input.agency-box:not(:disabled)").forEach((b) => (b.checked = box.checked));
    save();
  });
  box.addEventListener("keydown", (e) => { // Alt + ↑ / ↓ : déplace le dossier
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    group.querySelectorAll(".fresh").forEach(endFresh); // déplacé : plus de surlignage « ajouté »
    const other = e.key === "ArrowUp" ? group.previousElementSibling : group.nextElementSibling;
    if (!other || !other.classList.contains("group") || other.classList.contains("root")) return;
    e.key === "ArrowUp" ? other.before(group) : other.after(group);
    box.focus();
    saveFolderOrder();
    const folders = [...list.querySelectorAll("li.group:not(.root)")];
    announce(t("a11y.folderMoved", { name: f.name, pos: folders.indexOf(group) + 1, total: folders.length }));
  });
  const count = document.createElement("span");
  count.className = "count";
  label.append(box);
  if (organizing) {
    const c = folderControls(f, color, msg);
    c.nameInput.title = f.name;
    head.append(toggle, label, c.swatch, c.nameInput, count, c.del, c.eye, grip(t("folder.handle"))); // même ordre que les agences ; l'œil reste en place au survol
    group.append(head, c.palette);
  } else {
    const name = document.createElement("span");
    name.className = "folder-name";
    name.dir = "auto";
    name.textContent = f.name;
    name.title = f.name; // nom complet si la colonne est trop étroite
    // Un clic sur le titre plie ou déplie le dossier ; seule la case coche tout
    // (pas de « tout coché » par mégarde en voulant ouvrir le dossier).
    head.classList.add("foldable");
    head.addEventListener("click", (e) => {
      if (e.target.closest("label, input, button, .grip")) return;
      setCollapsed(group, !group.classList.contains("collapsed"), true);
    });
    const share = toolButton("share", t("share.folder", { name: f.name }), () => copyShareCode({ folderId: f.id }, msg));
    share.classList.add("row-share");
    head.append(toggle, label, name, share, count, grip(t("folder.handle"))); // l'avion à gauche du compteur : le compteur ne bouge pas
    group.append(head);
  }
  return head;
}

// Liste : un bloc coloré par dossier, puis les agences sans dossier.
function render(agencies, checked, folders, folderOf, hidden = new Set(), missing = new Map(), withAgencies = new Set()) {
  list.classList.toggle("has-folders", folders.length > 0);
  const groups = folders.map((f) => ({ folder: f, items: [] }));
  const byFolder = new Map(groups.map((g) => [g.folder.id, g]));
  const root = { folder: null, items: [] };
  for (const a of agencies) (byFolder.get(folderOf[a.id]) || root).items.push(a);

  let shownGroups = 0;
  [...groups, root].forEach((g, i) => {
    // Mode normal : un dossier masqué, ou dont toutes les agences sont masquées,
    // n'apparaît pas (il reste visible, grisé, en mode Organiser).
    if (g.folder && !organizing && (g.folder.hidden || (withAgencies.has(g.folder.id) && !g.items.length))) return;
    if (g.folder || g.items.length) shownGroups++;
    const group = document.createElement("li");
    group.className = "group" + (g.folder ? "" : " root") + (g.folder && g.folder.collapsed ? " collapsed" : "") + (g.folder && g.folder.hidden ? " is-hidden" : "");
    group.dataset.folder = g.folder ? g.folder.id : "";
    if (g.folder) {
      const color = folderColor(g.folder, i);
      group.style.setProperty("--fc", `var(--c-${color})`);
      folderHead(g.folder, color, group);
    } else if (folders.length) {
      const label = document.createElement("div");
      label.className = "group-label";
      label.textContent = t("folder.root");
      group.append(label);
    }
    const ul = document.createElement("ul");
    ul.className = "items";
    ul.setAttribute("aria-label", g.folder ? g.folder.name : t("folder.root")); // le dossier de chaque case
    for (const a of g.items) {
      const li = agencyItem(a, checked, hidden.has(a.id), Boolean(g.folder && g.folder.hidden));
      const origin = [...missing].find(([, names]) => names.includes(a))?.[0];
      if (origin && !organizing) li.insertBefore(permPill(origin), li.querySelector(".row-share, .login-tool, .grip")); // avant les icônes
      ul.append(li);
    }
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = t(!g.folder ? "folder.root.empty" : "folder.empty");
    group.append(ul, empty);
    list.append(group);
  });
  if (!shownGroups) {
    // Rien à afficher : toutes les agences (ou tous les dossiers) sont masqués.
    const li = document.createElement("li");
    li.className = "empty-list";
    li.textContent = t(organizing ? "main.empty.organize" : "main.empty");
    list.append(li);
  }
  // « + Ajouter une agence » aussi hors Organiser : c'est là qu'on colle le code d'un collègue.
  if (organizing) list.append(newFolderRow(), addAgencyRow());
  else list.append(addAgencyRow());
  updateFolderStates();
  measureRestHeights();
}

// Hauteur de chaque ligne au repos (un nom long peut y passer à la ligne). Au survol,
// le nom reste sur une ligne, raccourci : la ligne garde cette hauteur, rien ne saute.
function measureRestHeights() {
  if (organizing) return;
  for (const row of list.querySelectorAll("li.agency, .group-head")) {
    if (row.matches(":hover, .kbd-tools")) continue; // mesurée au repos seulement
    row.style.setProperty("--rest-h", row.getBoundingClientRect().height + "px");
  }
}
// La largeur change (colonne redimensionnée) : les hauteurs au repos aussi.
new ResizeObserver(() => measureRestHeights()).observe(list);

// Mode Organiser : création d'un dossier en bas de la liste.
function newFolderRow() {
  const li = document.createElement("li");
  li.className = "new-folder";
  const field = document.createElement("input");
  field.maxLength = 60;
  field.autocomplete = "off";
  field.placeholder = t("folders.new");
  field.dataset.key = "new-folder";
  field.setAttribute("aria-label", t("folders.new"));
  const add = document.createElement("button");
  add.type = "button";
  add.className = "icon-btn";
  add.title = t("folders.create");
  add.setAttribute("aria-label", add.title);
  add.append(icon("plus"));
  // Erreur juste sous le champ (là où l'on regarde), pas en haut de la liste.
  const err = document.createElement("p");
  err.className = "status err field-err";
  err.id = "newFolderErr";
  err.setAttribute("role", "alert");
  field.setAttribute("aria-describedby", err.id);
  field.addEventListener("input", () => { err.textContent = ""; field.removeAttribute("aria-invalid"); });
  let busy = false; // double Entrée : un seul dossier
  const create = async () => {
    if (busy) return;
    busy = true;
    try {
      // la liste se reconstruit, le dossier y est surligné
      if (!(await createFolder(field.value, err))) { field.setAttribute("aria-invalid", "true"); field.focus(); }
    } finally { busy = false; }
  };
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); create(); } });
  add.addEventListener("click", create);
  li.append(field, add, err);
  return li;
}

// Case de chaque dossier : cochée, décochée ou à moitié cochée (déduite de
// ses agences, jamais enregistrée), et compteur « cochées / total ».
function updateFolderStates() {
  for (const group of list.querySelectorAll("li.group:not(.root)")) {
    const all = [...group.querySelectorAll("input.agency-box:not(:disabled)")];
    const on = all.filter((b) => b.checked).length;
    const box = group.querySelector("input.folder-box");
    box.checked = all.length > 0 && on === all.length;
    box.indeterminate = on > 0 && on < all.length;
    box.disabled = !all.length;
    const count = group.querySelector(".count");
    if (count) {
      count.textContent = `${on}/${all.length}`;
      count.setAttribute("aria-hidden", "true"); // « 2/3 » se lirait « 2 barre oblique 3 »…
      let sr = count.nextElementSibling;
      if (!sr || !sr.classList.contains("sr-only")) { sr = document.createElement("span"); sr.className = "sr-only"; count.after(sr); }
      sr.textContent = t("folder.countSr", { on, total: all.length }); // …« 2 sur 3 cochées »
      count.classList.toggle("some", on > 0);
    }
  }
  updateGoCount();
}
// Le bouton compte les onglets qui s'ouvriront : pas les agences encore à autoriser.
function updateGoCount() {
  const n = readyIds().length;
  goCount.textContent = n ? (n === 1 ? t("main.tabs.one") : t("main.tabs.many", { n })) : "";
}
const goCount = document.getElementById("goCount");

async function setCollapsed(group, collapsed, persist = true) {
  group.classList.toggle("collapsed", collapsed);
  group.querySelector(".toggle").setAttribute("aria-expanded", String(!collapsed));
  if (persist) await updateFolder(group.dataset.folder, { collapsed });
}

/* Glisser-déposer (mode Organiser), par la poignée : une agence se place
   entre deux agences, ou se range dans un dossier lâchée sur son titre ;
   un dossier se déplace par la poignée de son titre. Échap annule. */
let dragged = null, origin = null, dropHead = null;
const clearDropHead = () => { if (dropHead) dropHead.classList.remove("drop-target"); dropHead = null; };
list.addEventListener("dragstart", (e) => {
  if (e.target.closest && e.target.closest(".aname-input")) return; // texte glissé depuis le champ du nom
  const g = e.target.closest && (e.target.closest(".grip") || (organizing && e.target.closest("li.agency")));
  if (!g) return;
  const head = g.closest(".group-head");
  dragged = head ? head.parentElement : g.closest("li.agency");
  origin = { parent: dragged.parentElement, next: dragged.nextElementSibling };
  // Plus de surlignage « ajoutée » sur ce qu'on déplace (il se relancerait à chaque place).
  dragged.querySelectorAll(".fresh").forEach(endFresh);
  if (dragged.classList.contains("fresh")) endFresh(dragged);
  if (fresh && dragged.matches(fresh.selector)) fresh = null;
  if (!head) list.classList.add("drag-on"); // agence : « Sans dossier » vide redevient visible, comme zone de dépôt
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", dragged.dataset.id || dragged.dataset.folder);
  // L'image suit la souris là où on l'a saisie (pas de saut vers la case).
  const ghost = head || dragged, r = ghost.getBoundingClientRect();
  e.dataTransfer.setDragImage(ghost, Math.round(e.clientX - r.left), Math.round(e.clientY - r.top));
  requestAnimationFrame(() => dragged && dragged.classList.add("dragging"));
});
list.addEventListener("dragover", (e) => {
  if (!dragged) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  const half = (el) => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
  if (dragged.classList.contains("group")) {
    // Dossier : avant ou après un autre dossier (jamais après « sans dossier »).
    const over = e.target.closest("li.group");
    if (!over || over === dragged) return;
    if (over.classList.contains("root")) { over.before(dragged); return; }
    half(over.querySelector(".group-head")) ? over.before(dragged) : over.after(dragged);
    return;
  }
  const head = e.target.closest(".group-head");
  if (head !== dropHead) { clearDropHead(); if (head) { dropHead = head; head.classList.add("drop-target"); } }
  if (head) return; // rangé au lâcher seulement
  const over = e.target.closest("li.agency");
  if (over && over !== dragged) { half(over) ? over.before(dragged) : over.after(dragged); return; }
  const group = e.target.closest("li.group");
  if (group && !over) { // zone vide d'un groupe (dossier vide, « sans dossier »)
    const items = group.querySelector(".items");
    if (dragged.parentElement !== items) items.append(dragged);
  }
});
list.addEventListener("drop", (e) => {
  e.preventDefault();
  if (!dragged || !dropHead || dragged.classList.contains("group")) return;
  const group = dropHead.parentElement;
  group.querySelector(".items").append(dragged);
  if (group.classList.contains("collapsed")) flashEl(dropHead);
});
list.addEventListener("dragend", (e) => {
  if (!dragged) return;
  const el = dragged, wasFolder = el.classList.contains("group");
  clearDropHead();
  el.classList.remove("dragging");
  list.classList.remove("drag-on");
  dragged = null;
  if (e.dataTransfer.dropEffect === "none") { // Échap ou lâché hors de la liste : rien ne change
    origin.next && origin.next.parentElement === origin.parent ? origin.next.before(el) : origin.parent.append(el);
    updateFolderStates();
    return;
  }
  if (wasFolder) saveFolderOrder();
  else { clearNew(el.dataset.id); saveOrder(); saveFolderMembership(); }
  updateFolderStates();
});

/* Défilement pendant un glisser : près du bas de la fenêtre, ou en remontant
   vers l'en-tête (qui reste en haut et cache le début de la liste), la liste
   défile d'elle-même, d'autant plus vite qu'on s'approche du bord, pour
   atteindre un dossier ou une place hors de l'écran. Chrome ne le fait pas
   de lui-même dans la popup. */
const DRAG_EDGE = 48;      // hauteur (px) de la zone de défilement, sous l'en-tête et en bas
const DRAG_MAX_SPEED = 16; // px par image, au bord
let dragScroll = { y: null, seen: 0, frame: 0 };
function dragScrollSpeed(y) {
  const top = masthead.getBoundingClientRect().bottom;
  if (y < top + DRAG_EDGE) return -DRAG_MAX_SPEED * Math.min(1, (top + DRAG_EDGE - y) / DRAG_EDGE);
  if (y > innerHeight - DRAG_EDGE) return DRAG_MAX_SPEED * Math.min(1, (y - (innerHeight - DRAG_EDGE)) / DRAG_EDGE);
  return 0;
}
function dragScrollStep() {
  dragScroll.frame = 0;
  // Plus d'événement depuis un moment (souris sortie de la fenêtre) : on s'arrête.
  if (!dragged || dragScroll.y === null || performance.now() - dragScroll.seen > 500) return;
  const speed = dragScrollSpeed(dragScroll.y);
  if (!speed) return;
  scrollBy(0, Math.round(speed));
  dragScroll.frame = requestAnimationFrame(dragScrollStep);
}
document.addEventListener("dragover", (e) => {
  if (!dragged) return;
  dragScroll.y = e.clientY;
  dragScroll.seen = performance.now();
  if (!dragScroll.frame && dragScrollSpeed(e.clientY)) dragScroll.frame = requestAnimationFrame(dragScrollStep);
});
document.addEventListener("dragend", () => {
  if (dragScroll.frame) cancelAnimationFrame(dragScroll.frame);
  dragScroll = { y: null, seen: 0, frame: 0 };
});

// Cases et ordre sont lus dans la liste affichée.
const boxes = () => Array.from(list.querySelectorAll("input.agency-box"));
// Cochées et actives (celles qu'une recherche ouvrira) ; une agence masquée garde sa
// coche, visible mais inactive : elle compte pour l'enregistrement, pas pour la recherche.
const checkedIds = () => boxes().filter((b) => b.checked && !b.disabled).map((b) => b.value);
const savedIds = () => boxes().filter((b) => b.checked).map((b) => b.value);
// Agences cochées dont le site attend l'autorisation de Chrome (pastille « à autoriser ») :
// la recherche ne leur ouvre pas d'onglet, qui resterait sans mots-clés.
let blockedIds = new Set();
const readyIds = () => checkedIds().filter((id) => !blockedIds.has(id));

// keepOrigin : cases changées par une sélection (et non à la main) ; sinon les
// cases d'avant la sélection sont oubliées, ces cases-ci sont le nouvel état normal.
function save({ keepOrigin = false } = {}) {
  if (organizing && selOpen) return editOpenSelection();
  if (organizing && selEdit) selEdit.normalChanged = true;
  msg.textContent = "";
  for (const id of checkedIds()) clearNew(id); // cochée : plus besoin de la signaler
  updateFolderStates();
  chrome.storage.local.set({ [STORAGE_KEY]: [...new Set(savedIds().concat(keptChecked))] });
  updatePermUI();
  if (!keepOrigin && selOrigin) setSelOrigin(null);
  drawSelBar();
  if (organizing) renderSelBlock();
}

// Cocher une agence dont le site n'est pas encore autorisé fait apparaître
// sa pastille et le bandeau ; la décocher les retire.
let permRun = 0;
async function updatePermUI() {
  const run = ++permRun;
  const checked = new Set(checkedIds());
  const missing = await missingFillOrigins(ALL.filter((a) => checked.has(a.id)));
  if (run !== permRun) return; // une coche plus récente a déjà relancé le calcul
  renderPermBanner(missing);
  list.querySelectorAll(".perm-pill").forEach((p) => p.remove());
  if (organizing) return;
  for (const [origin, agencies] of missing) {
    for (const a of agencies) {
      const li = list.querySelector(`li.agency[data-id="${CSS.escape(a.id)}"]`);
      if (li) li.insertBefore(permPill(origin), li.querySelector(".row-share, .login-tool, .grip"));
    }
  }
}

// Les visibles prennent l'ordre affiché ; chaque agence masquée reste juste
// après celle qui la précédait.
function saveOrder() {
  const visible = boxes().map((b) => b.value);
  const shown = new Set(visible);
  const out = [...visible];
  fullOrder.forEach((id, i) => {
    if (shown.has(id)) return;
    const pos = i > 0 ? out.indexOf(fullOrder[i - 1]) : -1;
    out.splice(pos + 1, 0, id);
  });
  fullOrder = out;
  chrome.storage.local.set({ [ORDER_KEY]: fullOrder });
}

// Dossier de chaque agence affichée, d'après la liste (les agences masquées
// gardent le leur).
async function saveFolderMembership() {
  const { folderOf } = await loadFolders();
  for (const li of list.querySelectorAll("li.agency")) {
    const folder = li.closest("li.group").dataset.folder;
    if (folder) folderOf[li.dataset.id] = folder; else delete folderOf[li.dataset.id];
  }
  await chrome.storage.local.set({ [FOLDER_OF_KEY]: folderOf });
}

async function saveFolderOrder() {
  const { folders } = await loadFolders();
  const byId = new Map(folders.map((f) => [f.id, f]));
  const order = [...list.querySelectorAll("li.group:not(.root)")].map((g) => byId.get(g.dataset.folder)).filter(Boolean);
  // Dossiers absents de la liste (masqués en mode normal) : juste après celui
  // qui les précédait, comme les agences masquées.
  folders.forEach((f, i) => {
    if (order.includes(f)) return;
    const pos = i > 0 ? order.indexOf(folders[i - 1]) : -1;
    order.splice(pos + 1, 0, f);
  });
  await chrome.storage.local.set({ [FOLDERS_KEY]: order });
}

function setAll(state) {
  boxes().forEach((b) => { if (!b.disabled) b.checked = state; });
  save();
}
