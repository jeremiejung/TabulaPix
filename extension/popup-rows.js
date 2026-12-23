"use strict";
// TabulaPix — fenêtre (popup ou colonne). Mode Modifier et ligne d'une agence (nom, outils, case).
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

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
  return refreshList().then(() => { if (!on) input.focus({ preventScroll: true }); }); // le champ est dans l'en-tête toujours visible : la liste ne remonte pas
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

// × à gauche de la case : ferme l'onglet (ou les onglets) ouvert(s) par TabulaPix pour l'agence.
const tabCloseLabel = (a) => { const n = (openTabs.get(a.id) || []).length; return t(n > 1 ? "tab.close.many" : "tab.close", { name: a.name, n }); };
function tabCloseButton(a) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tab-close";
  b.dataset.key = "tc:" + a.id;
  b.title = b.ariaLabel = tabCloseLabel(a);
  b.append(icon("close"));
  b.addEventListener("click", async () => {
    const ids = openTabs.get(a.id) || [];
    try { await chrome.tabs.remove(ids); } catch (_) { /* déjà fermé */ }
    openTabs.delete(a.id);
    // Onglet fermé : on ne cherche plus là, a priori. L'agence est décochée (comme un clic
    // sur sa case : enregistré, dossier et bouton à jour) ; cochez-la pour la reprendre.
    const box = b.closest("li.agency")?.querySelector("input.agency-box");
    const unticked = Boolean(box && box.checked && !box.disabled);
    if (unticked) { box.checked = false; box.dispatchEvent(new Event("change", { bubbles: true })); }
    b.remove();
    announce(t(unticked ? "tab.closed.unticked" : "tab.closed", { name: a.name }));
    syncTabClose();
  });
  return b;
}

// Une ligne d'agence : case et nom ; en mode Organiser, une poignée à droite.
function agencyItem(a, checked, isHidden = false, inHiddenFolder = false) {
  const li = document.createElement("li");
  li.className = "agency";
  li.dataset.id = a.id;
  if (!organizing && !isHidden && !inHiddenFolder && openTabs.has(a.id)) li.append(tabCloseButton(a));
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
  if (!organizing && !isHidden && updatedAgencies.has(a.id)) {
    const upd = document.createElement("button");
    upd.type = "button";
    upd.className = "upd-pill";
    upd.textContent = t("upd.pill");
    upd.title = t("upd.pill.title", { name: a.name });
    upd.addEventListener("click", () => showEditor(a));
    li.append(upd);
  }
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
  const fresh = !overrides[a.id]; // nouvelle modification : elle part des réglages livrés actuels
  if (plain) delete overrides[a.id]; else overrides[a.id] = ov;
  await chrome.storage.local.set({ [OVERRIDES_KEY]: overrides });
  // Renommer seulement ne fige pas d'anciens réglages : pas de « Mise à jour » à signaler.
  // (Une version modifiée plus ancienne garde son état : elle peut avoir d'anciens réglages.)
  if (plain) await markOverrideSeen(a.id, false); else if (fresh) await markOverrideSeen(a.id);
}

// Partage : le code est copié, à coller dans la messagerie de la rédaction. Presse-papiers sans réponse (fenêtre
// sans focus…) : au bout d'une seconde, comme un refus, plutôt qu'un bouton qui ne répond jamais.
async function copyShareCode(what, msgEl) {
  let share = null;
  try { share = await buildShareCode(what); } catch (_) { /* rien */ }
  let text, err = false;
  if (!share) text = t("share.nothing");
  else {
    if (await copyText(share.code, { timeout: 1000 })) text = t(what.folderId ? "share.copied.folder" : "share.copied", { name: share.name, agencies: selCount(share.agencies) });
    else { text = t("share.copyFailed"); err = true; }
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
