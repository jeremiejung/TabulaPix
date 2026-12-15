"use strict";
// TabulaPix — fenêtre (popup ou colonne). Sélections enregistrées : pastilles, menu Plus, nommage, bloc du mode Modifier.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Sélections enregistrées ---------- */
/* Une sélection = des agences cochées, enregistrées sous un nom. Sa pastille
   est allumée quand les cases cochées sont exactement les siennes. Un clic
   coche ses agences et retient les cases d'avant ; passer d'une pastille à
   l'autre garde ces cases d'avant ; un re-clic sur la pastille allumée y
   revient. Cocher ou décocher à la main (Tout cocher compris) fait des cases
   le nouvel état normal : les cases d'avant sont oubliées. Tout et Aucune
   restent sur la ligne (en icônes si la place manque) ; les pastilles qui ne
   tiennent pas passent dans le menu « Plus (n) », avec l'enregistrement.
   On les modifie en mode Modifier. */
let selections = [];
let selOrigin = null; // [ids] : cases d'avant la sélection appliquée
const selBar = document.getElementById("selBar");
const selPills = selBar.querySelector(".sel-pills");
const selMore = document.getElementById("selMore");
const selMenu = document.getElementById("selMenu");
const selNaming = document.getElementById("selNaming");
const selNameInput = document.getElementById("selNameInput");
const selNameErr = document.getElementById("selNameErr");
const selBlock = document.getElementById("selBlock");

const selCount = (n) => t(n === 1 ? "sel.count.one" : "sel.count.many", { n });
// Agences de la sélection qu'une recherche ouvrirait ici (affichées, actives).
function selApplicable(s) { return selApplicableOf(s.agencies); }
function selApplicableOf(ids) {
  const shown = new Set(boxes().filter((b) => !b.disabled).map((b) => b.value));
  return ids.filter((id) => shown.has(id));
}
function selLit(s) {
  const want = selApplicable(s), cur = new Set(checkedIds());
  return want.length > 0 && want.length === cur.size && want.every((id) => cur.has(id));
}
function setSelOrigin(ids) {
  selOrigin = ids;
  if (ids) chrome.storage.local.set({ [SEL_ORIGIN_KEY]: ids });
  else chrome.storage.local.remove(SEL_ORIGIN_KEY);
}
function saveSelections() {
  return chrome.storage.local.set({ [SELECTIONS_KEY]: selections });
}
// Coche exactement ces agences (parmi celles affichées) sans oublier les cases d'avant.
function applyTicks(ids) {
  const want = new Set(ids);
  boxes().forEach((b) => { if (!b.disabled) b.checked = want.has(b.value); });
  save({ keepOrigin: true });
}
function clickSelection(s) {
  if (organizing) return;
  cancelBulkUndo();
  hideSweepErr();
  if (selLit(s)) {
    // Re-clic : retour aux cases d'avant (rien à défaire si on n'en vient pas).
    if (!selOrigin) { selNote(t("sel.same.title", { name: s.name })); return; }
    const back = selOrigin;
    setSelOrigin(null);
    applyTicks(back);
    announce(t("sel.restored"));
    return;
  }
  const ids = selApplicable(s);
  if (!ids.length) { selNote(t("sel.unavailable", { name: s.name })); return; }
  if (!selOrigin) setSelOrigin(checkedIds());
  applyTicks(ids);
  announce(t(ids.length === 1 ? "sel.applied.one" : "sel.applied", { name: s.name, n: ids.length }));
}
// Rien à faire : une ligne sous le bouton de recherche le dit (lue aussi par les lecteurs d'écran).
function selNote(text) { showMsg(text); }
function hideSweepErr() {
  if (msg.classList.contains("err")) { msg.classList.remove("err"); msg.textContent = ""; }
}

// Barre : les pastilles qui tiennent (les allumées d'abord gardées), puis « Plus ».
let selMenuOpen = false;
let selRoving = null; // clé de l'élément de la barre atteint au clavier (Tab y revient)
function selKey(el) { return el && el.dataset ? el.dataset.sel : undefined; }
/* Tout / Aucune : un clic coche ou décoche tout ; pendant le délai d'annulation (10 s par défaut) le bouton affiche « ↶ 10 » et
   un nouveau clic rétablit les cases d'avant. Cocher une case, appliquer une sélection ou
   lancer une recherche garde la nouvelle situation (plus rien à annuler). */
let bulkUndo = null; // { which: "all" | "none", before: [ids] }
function bulkClick(which) {
  if (bulkUndo && countdownActive("bulk") && bulkUndo.which === which) {
    const before = new Set(bulkUndo.before);
    cancelBulkUndo(false);
    boxes().forEach((b) => { if (!b.disabled) b.checked = before.has(b.value); });
    save();
    drawSelBar();
    announce(t("bulk.undone"));
    return;
  }
  const before = bulkUndo && countdownActive("bulk") ? bulkUndo.before : checkedIds(); // les cases d'origine
  setAll(which === "all");
  bulkUndo = { which, before };
  startCountdown("bulk", () => { bulkUndo = null; drawSelBar(); });
  drawSelBar();
  selPills.querySelector(`[data-sel="${which}"]`)?.focus({ preventScroll: true });
  announce(`${t(which === "all" ? "sel.allDone" : "sel.noneDone")} ${t("bulk.hint", { n: undoMs / 1000 })}`);
}
function cancelBulkUndo(redraw = true) {
  if (!bulkUndo) return;
  stopCountdown("bulk");
  bulkUndo = null;
  if (redraw) drawSelBar();
}
function drawSelBar() {
  if (!selNaming.hidden) return;
  hidePeek();
  const focused = selBar.contains(document.activeElement) && !selMenu.contains(document.activeElement) ? selKey(document.activeElement) : undefined;
  const blocked = organizing ? t("sel.blocked") : "";
  const shownSels = selections.filter((s) => !s.hidden); // une sélection masquée (œil) n'a pas de pastille
  const lit = new Set(shownSels.filter(selLit).map((s) => s.id));
  const button = (cls, key, text, title, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.dataset.sel = key;
    b.textContent = text;
    b.title = blocked || title;
    b.disabled = organizing;
    b.addEventListener("click", onClick);
    return b;
  };
  const pills = shownSels.map((s) => {
    const on = lit.has(s.id);
    const b = button("sel-pill sel-set", "s:" + s.id, s.name,
      on ? (selOrigin ? t("sel.back.title") : t("sel.same.title", { name: s.name })) : t("sel.apply.title", { name: s.name, agencies: selCount(selApplicable(s).length) }),
      () => clickSelection(s));
    b.dir = "auto";
    b.setAttribute("aria-pressed", String(on));
    return { s, b, on };
  });
  // « + Sélection » en toutes lettres tant que la ligne le permet ; sinon « + » seul (son nom
  // vient du titre), avant toute autre réduction.
  const add = button("sel-pill add", "new", t("sel.new"), t("sel.new.title"), openNaming);
  const shortAdd = () => { add.textContent = "+"; add.setAttribute("aria-label", t("sel.new.title")); };
  const sep = document.createElement("span");
  sep.className = "sel-sep";
  sep.setAttribute("aria-hidden", "true");
  const fits = () => selPills.scrollWidth <= selPills.clientWidth + 0.5;

  // Tout et Aucune restent sur la ligne ; ce sont les sélections qui cèdent la place :
  // 1. noms entiers (Tout et Aucune en icônes s'il le faut) ; 2. noms longs raccourcis (une douzaine de caractères) ;
  // 3. les dernières pastilles éteintes passent dans « Plus (n) » (puis, cas rare, les allumées),
  //    et « + » aussi : le menu a déjà « Enregistrer les cases cochées… » ;
  // 4. la dernière pastille se raccourcit s'il le faut.
  selBar.classList.remove("capped", "squeeze");
  selPills.textContent = "";
  selMore.hidden = true;
  const all = button("sel-pill bulk", "all", t("main.all"), t("sel.all"), () => bulkClick("all"));
  const none = button("sel-pill bulk", "none", t("main.none"), t("sel.none"), () => bulkClick("none"));
  selPills.append(all, none, sep, ...pills.map((p) => p.b), add);
  if (shownSels.length && !fits()) shortAdd();
  // Ligne trop courte : Tout et Aucune deviennent deux icônes (case cochée, case vide),
  // comme « + Sélection » devient « + » ; leur nom reste dans l'infobulle et pour les lecteurs d'écran.
  if (!fits()) {
    for (const [b, ic, label] of [[all, "boxOn", t("sel.all")], [none, "boxOff", t("sel.none")]]) {
      b.textContent = "";
      b.append(icon(ic));
      b.classList.add("icon");
      b.setAttribute("aria-label", label);
    }
  }
  // Tout ou Aucune qui vient de servir : « ↶ 15 », même largeur (la ligne ne bouge pas).
  const active = bulkUndo && countdownActive("bulk") && (bulkUndo.which === "all" ? all : none);
  if (active) {
    active.style.width = active.getBoundingClientRect().width + "px";
    countdownContent(active, "bulk");
    active.title = t("bulk.undo");
    active.setAttribute("aria-label", t("bulk.undo"));
  }
  if (!fits()) selBar.classList.add("capped");
  const over = [];
  if (!fits()) {
    selMore.hidden = false;
    const setMore = () => { selMore.querySelector(".lbl").textContent = over.length ? t("sel.moreN", { n: over.length }) : t("sel.more"); };
    const withAddNow = () => add.isConnected;
    const evict = (litToo) => {
      while (!fits()) {
        const shown = pills.filter((p) => p.b.isConnected && (litToo || !p.on));
        if (!shown.length) return;
        const victim = shown.pop();
        if (pills.filter((p) => p.b.isConnected).length <= 1 && (victim.on || !withAddNow())) return; // une pastille au moins reste
        victim.b.remove();
        over.push(victim.s);
        setMore();
      }
    };
    // Essai avec « + » sur la ligne ; s'il ne reste alors aucune sélection visible, « + » passe dans le menu.
    const attempt = (withAdd) => {
      pills.forEach((p) => p.b.remove());
      add.remove();
      over.length = 0;
      selPills.append(...pills.map((p) => p.b));
      if (withAdd) selPills.append(add);
      setMore();
      evict(false);
      if (!fits()) evict(true);
      // On a retiré en partant de la fin : une pastille retirée trop tôt revient si elle tient,
      // dans l'ordre de la liste et sans trou (pas « Actu | Sport » avec « People » dans le menu).
      for (const p of pills) {
        if (p.b.isConnected) continue;
        const next = pills.slice(pills.indexOf(p) + 1).find((q) => q.b.isConnected);
        selPills.insertBefore(p.b, next ? next.b : (add.isConnected ? add : null));
        over.splice(over.indexOf(p.s), 1);
        setMore();
        if (!fits()) { p.b.remove(); over.push(p.s); setMore(); break; }
      }
      return pills.some((p) => p.b.isConnected && fits());
    };
    // « Plus » est là : « + » y passe aussi (l'enregistrement y est déjà), la place va aux sélections.
    attempt(false);
    if (!fits()) selBar.classList.add("squeeze"); // une seule pastille, raccourcie à la place qui reste
    over.sort((a, b) => selections.indexOf(a) - selections.indexOf(b));
  } else closeSelMenu(false);
  selMore.disabled = organizing;
  selMore.title = blocked;
  selMore.dataset.sel = "more";
  selBar.dataset.over = over.length;
  selMenuItems(over, lit);
  // Clavier : un seul arrêt de Tab dans la barre, les flèches passent d'un élément à l'autre.
  const items = selBarItems();
  const target = items.find((el) => selKey(el) === (focused || selRoving)) || items.find((el) => el.getAttribute("aria-pressed") === "true") || items[0];
  items.forEach((el) => { el.tabIndex = el === target ? 0 : -1; });
  if (focused) (items.find((el) => selKey(el) === focused) || (selMore.hidden ? items[0] : selMore)).focus({ preventScroll: true }); // la barre redessinée (fin d'un décompte…) ne fait pas défiler la liste
}
const selBarItems = () => [...selPills.querySelectorAll("button")].concat(selMore.hidden ? [] : [selMore]);
// Pastille au nom raccourci (…) : au survol ou au focus, son nom entier s'affiche
// par-dessus, sans déplacer les autres ; la souris passe au travers (clic inchangé).
let selPeek = null;
function showPeek(b, focus = false) {
  hidePeek();
  if (!b || b.disabled || b.classList.contains("cd") || b.scrollWidth <= b.clientWidth) return; // pas d'étiquette sur un bouton en compte à rebours (Tout / Aucune : flèche et jauge)
  selPeek = document.createElement("span");
  selPeek.className = "sel-peek" + (b.getAttribute("aria-pressed") === "true" ? " on" : "") + (focus ? " focus" : "");
  selPeek.setAttribute("aria-hidden", "true"); // le nom est déjà celui du bouton
  selPeek.dir = "auto";
  selPeek.textContent = b.textContent;
  selBar.append(selPeek);
  b.classList.add("peeked");
  const bar = selBar.getBoundingClientRect(), r = b.getBoundingClientRect();
  const w = selPeek.offsetWidth;
  // Vers la droite depuis la pastille ; près du bord, vers la gauche.
  const left = Math.max(0, Math.min(r.left - bar.left, bar.width - w));
  selPeek.style.left = left + "px";
  selPeek.style.top = (r.top - bar.top) + "px";
  // Les pastilles qu'elle recouvre, même en partie, s'effacent (sans bouger).
  const p = selPeek.getBoundingClientRect();
  for (const el of [...selPills.children, selMore]) {
    if (el === b) continue;
    const q = el.getBoundingClientRect();
    if (q.width && q.right > p.left - 4 && q.left < p.right + 4) el.classList.add("peek-under");
  }
}
function hidePeek() {
  selPeek?.remove();
  selPeek = null;
  selBar.querySelectorAll(".peek-under, .peeked").forEach((el) => el.classList.remove("peek-under", "peeked"));
}
selPills.addEventListener("pointerover", (e) => { const b = e.target.closest(".sel-pill"); if (b && b.textContent !== selPeek?.textContent) showPeek(b); });
selPills.addEventListener("pointerout", (e) => { if (!e.relatedTarget || !e.target.closest(".sel-pill")?.contains(e.relatedTarget)) hidePeek(); });
selPills.addEventListener("focusin", (e) => { if (keyboardNav) showPeek(e.target.closest(".sel-pill"), true); });
selPills.addEventListener("focusout", hidePeek);
selBar.addEventListener("keydown", (e) => {
  if (selMenu.contains(e.target) || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  const items = selBarItems(), i = items.indexOf(e.target);
  if (i < 0) return;
  e.preventDefault();
  const rtl = getComputedStyle(selBar).direction === "rtl";
  const step = (e.key === "ArrowRight") !== rtl ? 1 : -1;
  const next = e.key === "Home" ? items[0] : e.key === "End" ? items[items.length - 1] : items[(i + (e.key.startsWith("Arrow") ? step : 0) + items.length) % items.length];
  hidePeek(); // l'étiquette du nom entier masque les voisines : on la retire avant de bouger
  items.forEach((el) => { el.tabIndex = el === next ? 0 : -1; });
  selRoving = selKey(next);
  next.focus();
});
selBar.addEventListener("focusin", (e) => { if (!selMenu.contains(e.target) && selKey(e.target)) selRoving = selKey(e.target); });

// Menu « Plus » : les sélections qui ne tiennent pas sur la ligne, puis l'enregistrement.
let selOverflow = [];
function selMenuItems(over, lit) {
  selOverflow = over;
  selMenu.textContent = "";
  const item = (text, role, onClick, extra) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", role);
    b.tabIndex = -1;
    const label = document.createElement("span");
    label.dir = "auto";
    label.textContent = text;
    b.append(label);
    if (extra) { const n = document.createElement("span"); n.className = "n"; n.textContent = extra; b.append(n); }
    b.addEventListener("click", () => { closeSelMenu(false); onClick(); });
    selMenu.append(b);
    return b;
  };
  const sep = () => { const s = document.createElement("div"); s.setAttribute("role", "separator"); selMenu.append(s); };
  for (const s of over) {
    const b = item(s.name, "menuitemcheckbox", () => { clickSelection(s); focusSelPill(s); }, selCount(selApplicable(s).length));
    b.setAttribute("aria-checked", String(lit.has(s.id)));
  }
  if (over.length) sep();
  item(t("sel.save"), "menuitem", openNaming);
}
function focusSelPill(s) {
  const b = selPills.querySelector(`[data-sel="${CSS.escape("s:" + s.id)}"]`) || (selMore.hidden ? null : selMore);
  if (!b) return;
  selBarItems().forEach((el) => { el.tabIndex = el === b ? 0 : -1; }); // Tab y revient
  selRoving = selKey(b);
  b.focus();
}
function openSelMenu(focusLast) {
  if (organizing) return;
  selMenuOpen = true;
  selMenu.hidden = false;
  selMore.setAttribute("aria-expanded", "true");
  const items = [...selMenu.querySelectorAll("button")];
  (focusLast ? items[items.length - 1] : items[0])?.focus();
}
function closeSelMenu(refocus = true) {
  if (!selMenuOpen) return;
  selMenuOpen = false;
  selMenu.hidden = true;
  selMore.setAttribute("aria-expanded", "false");
  if (refocus) selMore.focus();
}
selMore.addEventListener("click", () => (selMenuOpen ? closeSelMenu() : openSelMenu()));
selMore.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); openSelMenu(e.key === "ArrowUp"); }
});
selMenu.addEventListener("keydown", (e) => {
  const items = [...selMenu.querySelectorAll("button")], i = items.indexOf(document.activeElement);
  const go = (j) => { e.preventDefault(); items[(j + items.length) % items.length].focus(); };
  if (e.key === "ArrowDown") go(i + 1);
  else if (e.key === "ArrowUp") go(i - 1);
  else if (e.key === "Home") go(0);
  else if (e.key === "End") go(items.length - 1);
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSelMenu(); }
  else if (e.key === "Tab") closeSelMenu(false);
});
// Le menu se ferme dès qu'on clique ou que le focus part ailleurs.
document.addEventListener("pointerdown", (e) => { if (selMenuOpen && !selMenu.contains(e.target) && !selMore.contains(e.target)) closeSelMenu(false); });
selMenu.addEventListener("focusout", (e) => { if (selMenuOpen && !selMenu.contains(e.relatedTarget) && e.relatedTarget !== selMore && e.relatedTarget) closeSelMenu(false); });
new ResizeObserver(() => { if (!selMenuOpen) drawSelBar(); }).observe(selBar);

// Enregistrer les cases cochées : la barre laisse place au champ du nom.
function openNaming() {
  if (organizing) return;
  if (!checkedIds().length) {
    showMsg(t("main.noAgency"), "err");
    return selMore.focus();
  }
  if (selections.length >= MAX_SELECTIONS) {
    showMsg(t("sel.err.max", { n: MAX_SELECTIONS }), "err");
    return selMore.focus();
  }
  hideSweepErr();
  selBar.hidden = true;
  selNaming.hidden = false;
  selNameInput.value = "";
  setNameErr("");
  selNameInput.focus();
}
function closeNaming(focusId) {
  selNaming.hidden = true;
  selBar.hidden = false;
  drawSelBar();
  const s = focusId && selections.find((x) => x.id === focusId);
  if (s) focusSelPill(s); else (selPills.querySelector('[data-sel="new"]') || (selMore.hidden ? selPills.querySelector("button") : selMore)).focus();
}
function setNameErr(key, params) {
  selNameErr.textContent = key ? t(key, params) : "";
  selNameErr.hidden = !key;
  selNameInput.setAttribute("aria-invalid", String(Boolean(key)));
}
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function submitNaming() {
  const name = selNameInput.value.trim();
  if (!name) { setNameErr("sel.err.empty"); return selNameInput.focus(); }
  const dup = selections.find((s) => sameName(s.name, name));
  if (dup) { setNameErr("sel.err.dup", { name: dup.name }); return selNameInput.focus(); }
  const s = { id: newSelectionId(), name, agencies: checkedIds() };
  selections.push(s);
  saveSelections();
  if (selOrigin) setSelOrigin(null); // les cases d'avant ne correspondent plus à une pastille allumée
  closeNaming(s.id);
  renderSelBlock();
  announce(t("sel.saved", { name, agencies: selCount(s.agencies.length) }));
}
document.getElementById("selNameOk").addEventListener("click", submitNaming);
document.getElementById("selNameCancel").addEventListener("click", () => closeNaming());
selNameInput.addEventListener("input", () => setNameErr(""));
selNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); submitNaming(); } // pas de recherche
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeNaming(); }
});

/* Mode Modifier : bloc « Sélections » au-dessus de la liste. Un clic sur une
   ligne l'ouvre : la liste montre ses cases, et cocher ou décocher la modifie
   (« Annuler » sous la ligne lui rend son contenu d'avant). On passe d'une
   sélection à l'autre ; un nouveau clic referme, la liste revient aux cases
   normales (qui se cochent comme d'habitude, et sont gardées). À « Terminé » :
   si une pastille était allumée en entrant, on y revient (avec son contenu
   modifié) ; sinon les cases sont celles d'avant, retouches comprises.
   Renommer, supprimer (Annuler, délai réglable), ranger : comme les agences. */
let selEdit = null;    // { litId, normalChanged } : état à l'entrée du mode Modifier
let selOpen = null;    // { id, before } : sélection ouverte, et son contenu à l'ouverture
let selNormal = [];    // cases normales, pendant qu'une sélection est ouverte
let selRestore = null; // selEdit, à appliquer une fois la liste normale réaffichée
function enterSelEdit(on) {
  if (on) { selEdit = { litId: selections.find((s) => !s.hidden && selLit(s))?.id || null, normalChanged: false }; selOpen = null; return; }
  selOpen = null;
  selRestore = selEdit;
  selEdit = null;
}
// Affiche ces cases dans la liste, sans rien enregistrer.
function showTicks(ids) {
  const want = new Set(ids);
  boxes().forEach((b) => { b.checked = want.has(b.value); });
  updateFolderStates();
}
// Bandeau en haut (toujours visible) tant qu'une sélection est ouverte : on sait ce qu'on modifie.
const selStrip = document.getElementById("selStrip");
function drawSelStrip() {
  const s = selOpen && selections.find((x) => x.id === selOpen.id);
  document.documentElement.classList.toggle("sel-editing", Boolean(s));
  selStrip.hidden = !s;
  if (!s) return;
  const changed = !sameSet(s.agencies, selOpen.before);
  const txt = selStrip.querySelector(".txt");
  txt.textContent = t("sel.strip", { name: s.name, agencies: selCount(selApplicable(s).length).replace(" ", "\u00a0") }); // « 4 agences » d'un tenant
  txt.title = txt.textContent;
  selStrip.querySelector(".undo").hidden = !changed;
}
// Depuis le bandeau, le focus reste en haut : la page ne remonte pas vers le bloc.
document.getElementById("selStripUndo").addEventListener("click", () => {
  const s = selOpen && selections.find((x) => x.id === selOpen.id);
  if (s) { undoOpenEdit(s, true); document.getElementById("selStripClose").focus({ preventScroll: true }); }
});
document.getElementById("selStripClose").addEventListener("click", () => {
  const s = selOpen && selections.find((x) => x.id === selOpen.id);
  if (s) { toggleOpenSelection(s, true); organizeBtn.focus({ preventScroll: true }); }
});
function undoOpenEdit(s, fromStrip = false) {
  s.agencies = selOpen.before.slice();
  saveSelections();
  showTicks(s.agencies);
  renderSelBlock(fromStrip ? undefined : "sel-open:" + s.id);
  drawSelBar();
  announce(t("sel.undone"));
}
function selEditedText(s) {
  const before = selApplicableOf(selOpen.before), after = selApplicable(s);
  if (before.length !== after.length) return t("sel.edited", { name: s.name, from: before.length, agencies: selCount(after.length) });
  // Même nombre, autres agences : on dit ce qui a bougé.
  return t("sel.swapped", { name: s.name, added: after.filter((id) => !before.includes(id)).length, removed: before.filter((id) => !after.includes(id)).length, agencies: selCount(after.length) });
}
function toggleOpenSelection(s, fromStrip = false) {
  if (selOpen && selOpen.id === s.id) {
    selOpen = null;
    showTicks(selNormal);
    renderSelBlock(fromStrip ? undefined : "sel-open:" + s.id);
    drawSelBar(); // la pastille suit les cases affichées
    announce(t("sel.closed"));
    return;
  }
  if (!selOpen) selNormal = savedIds();
  selOpen = { id: s.id, before: s.agencies.slice() };
  showTicks(s.agencies);
  renderSelBlock("sel-open:" + s.id);
  drawSelBar(); // sa pastille s'allume : c'est elle qu'on modifie
  const n = selApplicable(s).length;
  announce(t(n === 1 ? "sel.opened.one" : "sel.opened", { name: s.name, n }));
}
// Case cochée ou décochée pendant qu'une sélection est ouverte : c'est elle qui change.
function editOpenSelection() {
  const s = selections.find((x) => x.id === selOpen.id);
  if (!s) return;
  const cur = checkedIds();
  if (!cur.length) { showTicks(s.agencies); drawSelBar(); selNote(t("sel.lastOne")); return; } // au moins une agence
  const shown = new Set(boxes().filter((b) => !b.disabled).map((b) => b.value));
  s.agencies = s.agencies.filter((id) => !shown.has(id)).concat(cur); // les agences masquées restent
  saveSelections();
  updateFolderStates();
  renderSelBlock();
  drawSelBar();
  announce(selEditedText(s));
}
// Après « Terminé », la liste normale réaffichée : retour à la pastille d'avant, s'il y en avait une.
function applySelRestore() {
  const r = selRestore;
  selRestore = null;
  if (!r || !r.litId || r.normalChanged) return;
  const s = selections.find((x) => x.id === r.litId);
  if (s) { const ids = selApplicable(s); if (ids.length) { applyTicks(ids); announce(t("sel.back", { name: s.name })); } return; }
  // Supprimée pendant le mode Modifier : retour aux cases d'avant son clic.
  if (selOrigin) { const back = selOrigin; setSelOrigin(null); applyTicks(back); announce(t("sel.restored")); }
}

let selUndo = null; // { id, label, removed (la sélection supprimée), index, timer }
function offerSelUndo(s, label, index) {
  selUndo = { id: s.id, label, removed: JSON.parse(JSON.stringify(s)), index };
  startCountdown("sel-undo", () => { selUndo = null; renderSelBlock(); });
  announce(`${label} ${t("undo.hint", { n: undoMs / 1000 })}`); // délai réglé dans les options
}
const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
function renderSelBlock(focusKey) {
  drawSelStrip();
  selBlock.hidden = !organizing;
  if (!organizing) { if (selUndo) { stopCountdown("sel-undo"); selUndo = null; } return; }
  const key = focusKey || (selBlock.contains(document.activeElement) ? document.activeElement.dataset.key : undefined);
  const ul = selBlock.querySelector("ul");
  ul.textContent = "";
  for (const s of selections) {
    const open = Boolean(selOpen && selOpen.id === s.id);
    const li = document.createElement("li");
    li.className = "sel-row" + (open ? " open" : "");
    li.dataset.id = s.id;
    const opener = document.createElement("button");
    opener.type = "button";
    opener.className = "sel-open";
    opener.dataset.key = "sel-open:" + s.id;
    opener.setAttribute("aria-pressed", String(open));
    opener.title = t(open ? "sel.close" : "sel.open", { name: s.name });
    opener.setAttribute("aria-label", opener.title);
    opener.addEventListener("click", () => toggleOpenSelection(s));
    const name = document.createElement("input");
    name.className = "sel-input";
    name.value = s.name;
    name.dir = "auto";
    name.maxLength = 40;
    name.autocomplete = "off";
    name.spellcheck = false;
    name.title = s.name;
    name.dataset.key = "sel-name:" + s.id;
    name.setAttribute("aria-label", t("sel.rename", { name: s.name }));
    // Le nom ne se renomme qu'une fois la sélection ouverte : fermée, un clic dessus l'ouvre.
    if (!open) { name.readOnly = true; name.tabIndex = -1; }
    const err = document.createElement("p");
    err.className = "sel-name-err sel-row-err";
    err.id = "sel-err-" + s.id;
    err.setAttribute("role", "alert");
    err.hidden = true;
    name.setAttribute("aria-describedby", err.id);
    const problem = (n) => (!n ? t("sel.err.empty") : selections.find((x) => x !== s && sameName(x.name, n)) ? t("sel.err.dup", { name: selections.find((x) => x !== s && sameName(x.name, n)).name }) : "");
    const showErr = (text) => { err.textContent = text; err.hidden = !text; name.setAttribute("aria-invalid", String(Boolean(text))); };
    const commit = (rebuild = true) => {
      const n = name.value.trim();
      if (n === s.name) { showErr(""); return true; }
      const p = problem(n);
      if (p) { showErr(p); return false; }
      showErr("");
      s.name = n;
      saveSelections();
      if (rebuild) renderSelBlock(name.dataset.key);
      else {
        name.title = n;
        name.setAttribute("aria-label", t("sel.rename", { name: n }));
        opener.title = t(open ? "sel.close" : "sel.open", { name: n });
        opener.setAttribute("aria-label", opener.title);
        del.title = t("sel.delete", { name: n });
        del.setAttribute("aria-label", del.title);
        drawSelStrip();
      }
      drawSelBar();
      return true;
    };
    name.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); commit(); } // le focus reste dans le champ
      if (e.key === "Escape") {
        // Nom modifié : on le rétablit, le focus reste ; déjà intact : Échap quitte le mode Modifier.
        if (name.value !== s.name || !err.hidden) { e.preventDefault(); e.stopPropagation(); name.value = s.name; showErr(""); }
      }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); moveSelection(s, e.key === "ArrowUp" ? -1 : 1); }
    });
    name.addEventListener("input", () => { if (!err.hidden) showErr(""); });
    // En quittant le champ, un nom refusé revient à l'ancien (le message reste un instant).
    name.addEventListener("blur", () => { if (!open) return; if (!commit(false)) { name.value = s.name; showErr(""); } });
    name.addEventListener("focus", () => { li.draggable = false; });
    const count = document.createElement("span");
    count.className = "sel-n";
    count.textContent = selCount(selApplicable(s).length);
    const del = toolButton("trash", t("sel.delete", { name: s.name }), () => deleteSelection(s));
    del.dataset.key = "sel-del:" + s.id;
    del.classList.add("sel-del");
    const g = grip(t("sel.handle"));
    li.draggable = true;
    // Un clic ailleurs que sur le nom, la corbeille ou la poignée ouvre (ou referme) la sélection.
    li.addEventListener("click", (e) => { if (!e.target.closest("button, .grip") && !(open && e.target === name)) toggleOpenSelection(s); });
    const eye = toolButton(s.hidden ? "eyeOff" : "eye", t(s.hidden ? "sel.show" : "sel.hide", { name: s.name }), () => toggleSelHidden(s));
    eye.classList.add("sel-eye");
    eye.dataset.key = "sel-eye:" + s.id;
    eye.setAttribute("aria-pressed", String(Boolean(s.hidden))); // un état : barré = masquée
    if (s.hidden) li.classList.add("is-hidden");
    li.append(opener, name, count, del, eye, g, err); // le message d'erreur passe sous la ligne (retour à la ligne)
    ul.append(li);
    if (open) {
      // Sous la ligne ouverte : ce que font les cases, puis ce qui a changé (avec Annuler).
      const note = document.createElement("li");
      note.className = "sel-edit-note";
      const text = document.createElement("span");
      const changed = !sameSet(s.agencies, selOpen.before);
      text.textContent = changed ? selEditedText(s) : t("sel.editHint", { name: s.name });
      note.append(text);
      if (changed) {
        note.append(" ");
        const undoBtn = document.createElement("button");
        undoBtn.type = "button";
        undoBtn.className = "link inline";
        undoBtn.dataset.key = "sel-edit-undo";
        undoBtn.textContent = t("undo.action");
        undoBtn.addEventListener("click", () => undoOpenEdit(s));
        note.append(undoBtn);
      }
      ul.append(note);
    }
  }
  if (selUndo) {
    const at = selUndo.index;
    const rows = [...ul.querySelectorAll(".sel-row")];
    ul.insertBefore(selUndoRow(), rows[at] || null);
  }
  selBlock.hidden = !selections.length && !selUndo; /* sans sélection, pas de bloc ni de consigne en mode Modifier */
  document.getElementById("organizeHelpSel").hidden = selBlock.hidden; // ni de ligne « Sélections » dans l'aide
  if (key) restoreFocus(selBlock, key);
}
function selUndoRow() {
  const row = document.createElement("li");
  row.className = "undo-row cd-zone";
  const text = document.createElement("span");
  text.textContent = selUndo.label;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cd-btn";
  countdownContent(btn, "sel-undo", t("undo.action"));
  btn.setAttribute("aria-label", t("undo.action"));
  btn.dataset.key = "sel-undo";
  btn.addEventListener("click", () => {
    const u = selUndo;
    stopCountdown("sel-undo");
    selUndo = null;
    // Elle revient à sa place ; ce qui a changé depuis (autres sélections) est gardé.
    if (!selections.some((x) => x.id === u.removed.id || sameName(x.name, u.removed.name))) {
      selections.splice(Math.min(u.index, selections.length), 0, u.removed);
      saveSelections();
    }
    renderSelBlock("sel-open:" + u.id);
    drawSelBar();
    announce(t("sel.undone"));
  });
  row.append(text, btn);
  return row;
}
// Masquer une sélection : sa pastille disparaît (ligne et menu), elle reste ici, prête à revenir.
function toggleSelHidden(s) {
  if (s.hidden) delete s.hidden; else s.hidden = true;
  saveSelections();
  renderSelBlock("sel-eye:" + s.id);
  drawSelBar();
  announce(t(s.hidden ? "sel.hidden" : "sel.shown", { name: s.name }));
}
function deleteSelection(s) {
  offerSelUndo(s, t("sel.undo.deleted", { name: s.name }), selections.indexOf(s));
  selections = selections.filter((x) => x !== s);
  saveSelections();
  if (selOpen && selOpen.id === s.id) { selOpen = null; showTicks(selNormal); } // la liste revient aux cases normales (barre redessinée plus bas)
  renderSelBlock("sel-undo");
  drawSelBar();
}
function moveSelection(s, dir) {
  const i = selections.indexOf(s), j = i + dir;
  if (j < 0 || j >= selections.length) return;
  selections.splice(i, 1);
  selections.splice(j, 0, s);
  saveSelections();
  renderSelBlock("sel-name:" + s.id);
  drawSelBar();
  announce(t("sel.moved", { name: s.name, pos: j + 1, total: selections.length }));
}
// Glisser par la poignée, dans le bloc seulement.
let selDragged = null;
selBlock.addEventListener("dragstart", (e) => {
  const row = e.target.closest && e.target.closest(".sel-row");
  if (!row || e.target.closest(".sel-input")) return;
  selDragged = row;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", row.dataset.id);
  requestAnimationFrame(() => selDragged && selDragged.classList.add("dragging"));
});
selBlock.addEventListener("dragover", (e) => {
  if (!selDragged) return;
  e.preventDefault();
  const over = e.target.closest(".sel-row");
  if (!over || over === selDragged) return;
  const r = over.getBoundingClientRect();
  e.clientY < r.top + r.height / 2 ? over.before(selDragged) : over.after(selDragged);
});
selBlock.addEventListener("drop", (e) => e.preventDefault());
selBlock.addEventListener("dragend", () => {
  if (!selDragged) return;
  selDragged.classList.remove("dragging");
  selDragged = null;
  const order = [...selBlock.querySelectorAll(".sel-row")].map((r) => r.dataset.id);
  selections.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  saveSelections();
  renderSelBlock();
  drawSelBar();
});

// Chargées avec la liste ; une pastille allumée hier l'est encore si les cases n'ont pas bougé.
function loadSelections(data) {
  selections = cleanSelections(data[SELECTIONS_KEY]);
  selOrigin = Array.isArray(data[SEL_ORIGIN_KEY]) ? data[SEL_ORIGIN_KEY] : null;
  if (organizing && selOpen) {
    selNormal = savedIds();
    const s = selections.find((x) => x.id === selOpen.id);
    if (s) showTicks(s.agencies); else selOpen = null;
  }
  if (!organizing && selRestore) applySelRestore();
  // Cases changées ailleurs (import, autre fenêtre) : plus de pastille allumée, plus de retour.
  if (selOrigin && !organizing && !selections.some((s) => !s.hidden && selLit(s))) setSelOrigin(null);
  drawSelBar();
  renderSelBlock();
}
