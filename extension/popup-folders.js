"use strict";
// TabulaPix — fenêtre (popup ou colonne). Dossiers : opérations communes (liste et options).
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Dossiers : opérations communes (liste et options) ---------- */

let currentFolders = []; // dossiers affichés (tenu à jour par refreshList)

// Couleur d'un dossier : la sienne, sinon une couleur stable d'après sa place.
const folderColor = (f, i) => (FOLDER_COLORS.includes(f.color) ? f.color : FOLDER_COLORS[i % FOLDER_COLORS.length]);

async function updateFolder(id, patch) {
  const { folders } = await loadFolders();
  await chrome.storage.local.set({ [FOLDERS_KEY]: folders.map((f) => {
    if (f.id !== id) return f;
    const next = { ...f, ...patch };
    if (!next.collapsed) delete next.collapsed;
    if (!next.hidden) delete next.hidden;
    return next;
  }) });
}

/* Ce qui vient d'être ajouté ou modifié est surligné. La liste peut être
   reconstruite plusieurs fois de suite (un changement par réglage) : la
   surbrillance reprend alors là où elle en était (délai négatif), au lieu
   de repartir à zéro à chaque fois, ce qui faisait un effet stroboscope. */
const FRESH_MS = 2400; // durée de l'animation .fresh (popup.css)
let fresh = null; // { selector, start, scrolled }
function highlightFresh(selector) { fresh = { selector, start: performance.now(), scrolled: false }; }
function applyFresh() {
  if (!fresh) return;
  const elapsed = performance.now() - fresh.start;
  if (elapsed >= FRESH_MS) { fresh = null; return; }
  const el = list.querySelector(fresh.selector);
  if (!el) return;
  el.style.animationDelay = `${-Math.round(elapsed)}ms`;
  el.classList.add("fresh");
  // Ramenée à l'écran une fois, quand la liste est affichée (cachée, rien ne défilerait).
  if (!fresh.scrolled && el.getClientRects().length) { el.scrollIntoView({ block: "nearest" }); fresh.scrolled = true; }
  // Le surlignage fini, la marque s'en va : sinon, déplacer la ligne (glisser,
  // Alt + flèches) la réinsère dans la page et relance l'animation à chaque fois.
  clearTimeout(el._freshEnd);
  el._freshEnd = setTimeout(() => endFresh(el), FRESH_MS - elapsed);
}
function endFresh(el) {
  clearTimeout(el._freshEnd);
  el.classList.remove("fresh");
  el.style.animationDelay = "";
}

// Crée un dossier ; renvoie son nom, ou null (message affiché dans msgEl).
async function createFolder(rawName, msgEl) {
  const name = String(rawName || "").trim();
  if (!name || name.length > 60) { flash(t("folders.err.name"), msgEl, "err"); return null; }
  const { folders } = await loadFolders();
  if (folders.length >= MAX_FOLDERS) { flash(t("folders.err.max", { max: MAX_FOLDERS }), msgEl, "err"); return null; }
  const used = new Set(folders.map(folderColor));
  const color = FOLDER_COLORS.find((c) => !used.has(c)) || FOLDER_COLORS[folders.length % FOLDER_COLORS.length];
  const id = newFolderId();
  highlightFresh(`li.group[data-folder="${id}"] > .group-head`);
  await chrome.storage.local.set({ [FOLDERS_KEY]: folders.concat({ id, name, color }) });
  return name;
}

async function deleteFolder(f) {
  const snapshot = await chrome.storage.local.get(UNDO_KEYS);
  const group = list.querySelector(`li.group[data-folder="${CSS.escape(f.id)}"]`);
  const place = group ? { listIndex: [...list.children].indexOf(group) } : null;
  const cur = await loadFolders();
  for (const [agencyId, folderId] of Object.entries(cur.folderOf)) if (folderId === f.id) delete cur.folderOf[agencyId];
  await chrome.storage.local.set({ [FOLDERS_KEY]: cur.folders.filter((x) => x.id !== f.id), [FOLDER_OF_KEY]: cur.folderOf });
  offerUndo(t("undo.folder", { name: f.name }), snapshot, place, `li.group[data-folder="${CSS.escape(f.id)}"] > .group-head`);
  return true;
}

// Commandes d'un dossier : nom modifiable sur place, pastille de couleur
// (ouvre la palette), suppression. Renvoie les éléments à placer.
function folderControls(f, color, msgEl) {
  const nameInput = document.createElement("input");
  nameInput.className = "fname-input";
  nameInput.dir = "auto";
  nameInput.dataset.key = "n:" + f.id;
  nameInput.value = f.name;
  nameInput.maxLength = 60;
  nameInput.autocomplete = "off";
  nameInput.setAttribute("aria-label", t("folders.rename", { name: f.name }));
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); nameInput.blur(); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); nameInput.value = f.name; nameInput.blur(); }
  });
  nameInput.addEventListener("change", async () => {
    const n = nameInput.value.trim();
    if (n === f.name) return;
    if (!n || n.length > 60) {
      // Erreur affichée sur le champ lui-même (bulle sous le nom du dossier).
      nameInput.value = f.name;
      nameInput.setCustomValidity(t("folders.err.name"));
      nameInput.reportValidity();
      nameInput.addEventListener("input", () => nameInput.setCustomValidity(""), { once: true });
      return;
    }
    await updateFolder(f.id, { name: n });
  });

  const palette = document.createElement("div");
  palette.className = "palette";
  palette.hidden = true;
  palette.setAttribute("role", "group");
  palette.setAttribute("aria-label", t("folder.color", { name: f.name }));
  for (const c of FOLDER_COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.dataset.key = "c:" + f.id + ":" + c;
    b.style.setProperty("--fc", `var(--c-${c})`);
    b.title = t("color." + c);
    b.setAttribute("aria-label", b.title);
    b.setAttribute("aria-pressed", String(c === color));
    b.addEventListener("click", () => updateFolder(f.id, { color: c }));
    palette.append(b);
  }

  const swatch = document.createElement("button");
  swatch.type = "button";
  swatch.className = "swatch";
  swatch.dataset.key = "s:" + f.id;
  swatch.title = t("folder.color", { name: f.name });
  swatch.setAttribute("aria-label", swatch.title);
  swatch.setAttribute("aria-expanded", "false");
  swatch.addEventListener("click", () => {
    palette.hidden = !palette.hidden;
    swatch.setAttribute("aria-expanded", String(!palette.hidden));
    if (!palette.hidden) palette.querySelector('[aria-pressed="true"]')?.focus();
  });

  const del = document.createElement("button");
  del.type = "button";
  del.className = "icon-btn bare fdel";
  del.title = t("folders.delete", { name: f.name });
  del.setAttribute("aria-label", del.title);
  del.append(icon("trash"));
  del.addEventListener("click", async () => {
    await deleteFolder(f);
  });
  // Œil : masque le dossier et ses agences en mode normal (comme pour une agence).
  const eye = eyeButton(Boolean(f.hidden), t(f.hidden ? "folder.show" : "folder.hide", { name: f.name }), () => updateFolder(f.id, { hidden: !f.hidden }), "fh:" + f.id);
  eye.classList.add("fhide");
  eye.setAttribute("aria-pressed", String(Boolean(f.hidden)));
  return { nameInput, swatch, del, palette, eye };
}

// Menu « Dossier » de l'éditeur d'agence (les dossiers viennent de la liste).
function fillFolderSelect() {
  const keep = ed.folder.value;
  ed.folder.textContent = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = t("ed.folder.none");
  ed.folder.append(none);
  for (const f of currentFolders) {
    const o = document.createElement("option");
    o.value = f.id;
    o.textContent = f.hidden ? t("folder.hiddenTag", { name: f.name }) : f.name; // y ranger une agence la masque aussi
    ed.folder.append(o);
  }
  ed.folder.value = currentFolders.some((f) => f.id === keep) ? keep : "";
}

ed.folder.addEventListener("change", () => saveDraft());
