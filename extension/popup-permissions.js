"use strict";
// TabulaPix — fenêtre (popup ou colonne). Autorisations des sites dont on remplit le champ : bandeau, pastilles « à autoriser ».
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Autorisations des sites dont on remplit le champ ---------- */

// Sites (motif d'origine → agences) que Chrome n'autorise pas encore :
// import d'une configuration, autorisation refusée ou retirée dans Chrome…
async function missingFillOrigins(agencies) {
  const options = await loadOptions();
  const out = new Map();
  for (const a of agencies) {
    if (!needsSiteAccess(a)) continue;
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
// Ligne masquée (×) : pour ces agences-là seulement ; elle revient si la liste change
// ou si une recherche en saute (showSkippedPerm). Retenu pour la session de Chrome.
const PERM_HIDDEN_KEY = "permLineHidden";
let permSkipped = null; // noms sautés par la dernière recherche, tant que la liste ne change pas
let permKey = "";
function renderPermBanner(missing) {
  pendingOrigins = [...missing.keys()];
  blockedIds = new Set([...missing.values()].flat().map((a) => a.id));
  updateGoCount();
  const names = [...missing.values()].flat().map((a) => a.name);
  const key = [...blockedIds].sort().join(",");
  if (key !== permKey) permSkipped = null;
  permKey = key;
  document.getElementById("permText").dir = "auto";
  const text = document.getElementById("permText");
  text.textContent = permSkipped ? t("main.skipped", { names: permSkipped })
    : names.length === 1 ? t("perm.short.one", { names: names[0] }) : t("perm.short.many", { n: names.length });
  if (!names.length) permBanner.hidden = true;
  else if (permSkipped) permBanner.hidden = false;
  else chrome.storage.session.get({ [PERM_HIDDEN_KEY]: "" }).then((s) => { if (permKey === key) permBanner.hidden = s[PERM_HIDDEN_KEY] === key; }, () => { permBanner.hidden = false; });
  // La phrase complète (et les noms) en infobulle ; les pastilles « à autoriser » montrent lesquelles.
  text.title = names.length === 1
    ? t("perm.banner.one", { names: names[0] })
    : t("perm.banner.many", { n: names.length, names: names.join(", ") });
}
document.getElementById("permBtn").addEventListener("click", () => askPermission(pendingOrigins));
document.getElementById("permHide").addEventListener("click", () => {
  permSkipped = null;
  fold(permBanner, () => { permBanner.hidden = true; });
  chrome.storage.session.set({ [PERM_HIDDEN_KEY]: permKey }).catch(() => {});
  input.focus({ preventScroll: true });
});
// Recherche qui a sauté des agences à autoriser : la ligne les nomme (même masquée avant).
function showSkippedPerm(names) {
  permSkipped = names;
  document.getElementById("permText").textContent = t("main.skipped", { names });
  permBanner.hidden = false;
  unfold(permBanner);
}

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
