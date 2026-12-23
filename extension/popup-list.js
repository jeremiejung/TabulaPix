"use strict";
// TabulaPix — fenêtre (popup ou colonne). Liste des agences : dossiers, rendu, glisser-déposer, cases cochées.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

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
  head.className = "group-head pix-folder-head";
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
    group.className = "group" + (g.folder ? " pix-folder" : " root") + (g.folder && g.folder.collapsed ? " collapsed" : "") + (g.folder && g.folder.hidden ? " is-hidden" : "");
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
  // « Cochez au moins une agence » (ou « toutes à autoriser ») : corrigé dès qu'une agence est prête,
  // y compris par une sélection, Tout ou une autorisation accordée.
  if (n && msg.classList.contains("err") && [t("main.noAgency"), t("main.allBlocked")].includes(msg.textContent)) clearSweepMsg();
}
const goCount = document.getElementById("goCount");

async function setCollapsed(group, collapsed, persist = true) {
  group.classList.remove("shutting");
  const anim = animateHeight(group, () => group.classList.toggle("collapsed", collapsed)); // le dossier s'ouvre en grandissant
  if (anim && collapsed) { // il se referme sur son contenu, encore montré le temps de l'animation
    group.classList.add("shutting");
    anim.onfinish = () => group.classList.remove("shutting");
  }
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


function setAll(state) {
  boxes().forEach((b) => { if (!b.disabled) b.checked = state; });
  save();
}
