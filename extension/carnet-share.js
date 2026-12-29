"use strict";
/*
 * Partage du carnet : export et import chiffrés (page carnet.html, chargé après carnet.js).
 * Le fichier s'ouvre avec la phrase du carnet, ou avec sa propre phrase, transmise à part (fenêtre commune avec
 * les Options : openFilePass, shared.js). Import : phrase du fichier,
 * aperçu de ce qui change (avec les noms), puis « Ajouter » (par défaut) ou « Remplacer »
 * (seconde confirmation ; pas proposé quand le carnet personnel est vide). Rien n'est écrit avant la confirmation ; le contenu déchiffré du
 * fichier ne vit que dans `share`, effacé à la fermeture de la fenêtre.
 */

let share = null;      // { env, pass, pv, file } pendant un import

const tnFr0 = (key, n, vars) => tn(key, n, vars, { zeroOne: true }); // carnet : « 0 fiche » en français

function shareErr(err, action) {
  if (err && err.message === "bad-envelope") return t(share && share.code ? "carnet.code.broken" : "carnet.err.notCarnet");
  return errText(err, action); // kdf-failed : son propre message
}

// Ferme les fenêtres d'export et d'import, chiffré ou vCard (verrou, fin). Renvoie vrai si l'une était ouverte.
function closeShare() {
  closeShareMenu(false);
  const ids = ["shareDialog", "exportDialog", "importDialog", "vcardDialog"].filter((id) => $(id) && $(id).open);
  for (const id of ids) $(id).close();
  return ids.length > 0;
}

/* ---------- Export ---------- */

// Fichier produit par la fenêtre commune (openFilePass, shared.js) : phrase du carnet (clé de la session) ou autre phrase.
// Rend rien (fini) ou { error } (la fenêtre reste ouverte). Verrou avant ou pendant le chiffrement : pas de fichier.
async function exportFile({ keep, pass }) {
  if (!Carnet.isUnlocked()) { lockedOut(); return; }
  let file;
  try { file = keep ? await Carnet.exportKeep(exportIds) : await Carnet.exportSealed(pass, exportIds); } catch (err) {
    if (isLockedErr(err)) { lockedOut(); return; }
    return { error: errText(err, "export") };
  }
  if (!Carnet.isUnlocked()) { lockedOut(); return; } // verrou tombé pendant le chiffrement : pas de fichier
  const name = datedName("carnet");
  downloadFile(name, JSON.stringify(file, null, 2) + "\n", "application/json");
  const shared = exportIds, opener = exportOpener || (shared ? shareOpener : null);
  exportDone = { opener, text: t(shared ? (keep ? "carnet.share.shDone.keep" : "carnet.share.shDone") : (keep ? "carnet.share.exDone.keep" : "carnet.share.exDone"), { file: name }) };
}

/* ---------- Partager des fiches ---------- */
/*
 * Comme le partage d'une agence : un clic sur « Partager » copie aussitôt un code en clair (« TabulaPix-carnet:1: »)
 * et le dit sous la liste, avec l'avertissement « non chiffré ». Le chevron à côté ouvre les autres façons :
 * code chiffré (phrase demandée, puis copié), fichier chiffré, fiche contact (.vcf).
 */

let shareIds = null;    // fiches de la fenêtre « Partager »
let exportIds = null;   // fiches de l'export chiffré ; null : tout le carnet
let shareOpener = null; // bouton qui a ouvert la fenêtre

// Plusieurs fiches (sélection, « tout partager ») : sans les fiches de la rédaction, qui viennent du fichier de
// rédaction et s'y reprennent. Une seule fiche choisie se partage, qu'elle soit de la rédaction ou non.
const shareableIds = (ids) => (ids && ids.length > 1 ? ids.filter((id) => !people.some((p) => p.id === id && p.redaction)) : ids);
// Plusieurs fiches, toutes de la rédaction : rien ne part, et la page le dit (au lieu d'un silence).
function shareableOrSay(ids) {
  const out = shareableIds(ids);
  if (ids && ids.length > 1 && !out.length) say(t("carnet.redaction.shareOne"));
  return out;
}

// Un clic : le code en clair des fiches `ids`, dans le presse-papiers (jamais affiché).
let sharing = false;
async function shareNow(ids) {
  ids = shareableOrSay(ids);
  if (!Carnet.isUnlocked() || !ids.length || sharing) return;
  sharing = true;
  try {
    const r = await buildCarnetCode(ids, null);
    if (!Carnet.isUnlocked()) return lockedOut();
    if (r.error) return say(t(r.error), "err");
    // Presse-papiers sans réponse (fenêtre sans focus…) : au bout d'une seconde, comme un refus.
    if (!(await copyText(r.code, { timeout: 1000 }))) return say(t("carnet.code.copyFailOne"), "err");
    const list = people.filter((p) => ids.includes(p.id));
    say(list.length === 1 ? t("carnet.code.copiedPlain.one", { name: fullName(list[0]) }) : t("carnet.code.copiedPlain.many", { n: list.length }), "ok");
  } catch (err) {
    if (isLockedErr(err)) return lockedOut();
    say(errText(err, "export"), "err");
  } finally { sharing = false; }
}

// Menus des chevrons (« Partager » d'une fiche ou de la sélection ; « + Ajouter une fiche ») : un seul ouvert à la fois,
// placé sous le chevron qui l'ouvre. Flèches haut et bas, Début, Fin ; Échap ou Tab le ferment (Échap et Maj+Tab
// rendent le focus au chevron, Tab le passe à la suite) ; un clic ailleurs aussi.
let menuIds = null, menuCaret = null, menuEl = null;
function showMenu(menu, caret) {
  menuEl = menu; menuCaret = caret;
  menu.hidden = false;
  caret.setAttribute("aria-expanded", "true");
  const r = caret.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + "px";
  menu.style.top = (r.bottom + 4 + h > innerHeight - 8 ? Math.max(8, r.top - 4 - h) : r.bottom + 4) + "px";
  menu.querySelector('[role="menuitem"]').focus();
}
function openShareMenu(ids, caret) {
  if (!Carnet.isUnlocked() || !ids.length) return;
  if (menuCaret === caret) return closeShareMenu(true);
  closeShareMenu(false);
  menuIds = ids;
  showMenu($("shareMenu"), caret);
}
// Chevron de « + Ajouter une fiche » : importer des contacts, coller un code de partage.
function openAddMenu() {
  const caret = $("addMore");
  if (!Carnet.isUnlocked()) return;
  if (menuCaret === caret) return closeShareMenu(true);
  closeShareMenu(false);
  showMenu($("addMenu"), caret);
}
function closeShareMenu(focus) {
  const caret = menuCaret;
  if (menuEl) menuEl.hidden = true;
  menuIds = null; menuCaret = null; menuEl = null;
  if (!caret) return;
  caret.setAttribute("aria-expanded", "false");
  if (focus && caret.isConnected) caret.focus();
}
// Tab dans le menu : il se ferme et le focus suit l'ordre de la page comme si le menu suivait le chevron (Tab : la
// commande d'après le chevron ; Maj+Tab : le chevron), jamais perdu sur la page.
function tabFromMenu(back) {
  const caret = menuCaret;
  closeShareMenu(true);
  if (back || !caret) return;
  const stops = [...document.querySelectorAll("a[href], button, input, select, textarea, [tabindex]")]
    .filter((el) => el.tabIndex >= 0 && !el.disabled && !el.closest("[hidden], dialog:not([open])") && el.getClientRects().length);
  stops[stops.indexOf(caret) + 1]?.focus();
}
function menuKeys(e) {
  const items = [...e.currentTarget.querySelectorAll('[role="menuitem"]')], i = items.indexOf(document.activeElement);
  const to = { ArrowDown: items[(i + 1) % items.length], ArrowUp: items[(i - 1 + items.length) % items.length], Home: items[0], End: items[items.length - 1] }[e.key];
  if (to) { e.preventDefault(); to.focus(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeShareMenu(true); } else if (e.key === "Tab") { e.preventDefault(); tabFromMenu(e.shiftKey); }
}
function pickAddMenu(what) {
  closeShareMenu(true); // le focus revient au chevron (le sélecteur de fichiers ou les Réglages l'y rendront)
  if (what === "import") pickImport($("addMore"));
  else pastePrompt();
}
// « Coller un code de partage… » : le champ des Réglages, panneau ouvert au besoin.
function pastePrompt() {
  if (!$("setPanel").open) openSettings();
  if (!$("setPanel").open) return;
  $("pasteCode").focus();
  $("pasteCode").scrollIntoView({ block: "nearest" });
}
function pickShareMenu(what) {
  const ids = menuIds, caret = menuCaret;
  closeShareMenu(true); // le focus revient au chevron, puis la fenêtre s'ouvre (et l'y rendra en se fermant)
  if (!ids) return;
  if (what === "file") openExport(ids, caret); else openShare(ids, caret, what);
}

// Fenêtre « Partager » : code chiffré (step "code") ou fiche contact (step "vcf").
function openShare(ids, opener, step) {
  ids = shareableOrSay(ids);
  if (!Carnet.isUnlocked() || !ids.length) return;
  shareIds = ids; shareOpener = opener;
  $("shTitle").textContent = t(step === "code" ? "carnet.share.shTitle.code" : "carnet.share.shTitle.vcf");
  $("shWho").textContent = namesText(people.filter((p) => ids.includes(p.id)));
  $("shCodeBox").hidden = step !== "code";
  $("shVcf").hidden = step !== "vcf";
  $("shCodeBox").reset();
  $("shCodeMsg").textContent = "";
  $("shareDialog").showModal();
  $(step === "code" ? "shCodePass" : "shGet").focus();
}

let exportOpener = null; // bouton où revient le focus après l'export
let exportDone = null;   // { opener, text } : fichier enregistré, dit à la fermeture de la fenêtre
// Tout le carnet : la phrase du carnet proposée d'abord ; des fiches à partager : une autre phrase d'abord.
function openExport(ids, opener = null) {
  ids = shareableOrSay(ids); // null : tout le carnet, sans les fiches de la rédaction (Carnet.exportKeep / exportSealed)
  if (!Carnet.isUnlocked() || (ids && !ids.length)) return;
  exportIds = ids; exportOpener = opener; exportDone = null;
  openFilePass({ keep: !ids, onExport: exportFile, onClose: () => {
    const done = exportDone;
    exportDone = null;
    if (!done) return;
    const { opener: o, text } = done;
    (o && o.isConnected && o.getClientRects().length ? o : $("exportBtn")).focus();
    // « Exporter d'abord » depuis la confirmation de « Remplacer » : dit dans la confirmation, qui reste ouverte.
    if (o === $("imExportFirst") && !$("imConfirm").hidden) showStatus($("imExportMsg"), text, "ok"); else say(text, "ok");
  } });
}

function downloadShared() {
  if (!Carnet.isUnlocked()) return lockedOut();
  const list = people.filter((p) => shareIds.includes(p.id));
  if (!list.length) return $("shareDialog").close();
  const name = vcardFileName(list);
  downloadFile(name, vcardText(list), "text/vcard;charset=utf-8");
  $("shareDialog").close();
  say(t("carnet.share.vcfDone", { file: name }), "ok");
}

/* ---------- Code à coller ---------- */
/*
 * Les fiches choisies dans un court texte, comme le code de partage des agences : « TabulaPix-carnet:1:… » en clair
 * (gzip puis base64 « URL » des fiches : lisible par toute personne qui le voit) ou « TabulaPix-carnet:2:… » chiffré
 * (l'enveloppe d'un fichier exporté, scellée avec la phrase du code, compressée de même). À l'arrivée : collé dans
 * champ de recherche du carnet, il ouvre l'aperçu de l'import (Ajouter par défaut), avec les mêmes règles qu'un fichier.
 */
// Code des fiches `ids` ; pass : phrase du code (chiffré), ou null (en clair). Renvoie { code } ou { error }.
async function buildCarnetCode(ids, pass) {
  let v, payload;
  if (pass) {
    const { kind: _k, ...env } = await Carnet.exportSealed(pass, ids);
    v = 2; payload = env;
  } else {
    v = 1; payload = { people: Carnet.list().filter((p) => ids.includes(p.id)).map(({ source: _s, rid: _r, rev: _v, revAt: _t, redaction: _x, origin: _o, ...p }) => p) }; // origin : lien propre à ce carnet
  }
  const code = await encodeCode(CARNET_CODE_PREFIX, v, payload);
  return code.length > CARNET_CODE_MAX ? { error: "carnet.code.tooBig" } : { code };
}

// « Copier le code » (code chiffré) : le code est créé, mis dans le presse-papiers (jamais affiché) et la fenêtre se
// ferme. Une erreur (phrase, taille, presse-papiers refusé) reste dans la fenêtre.
async function onMakeCode(e) {
  e.preventDefault();
  const pass = $("shCodePass").value, msg = $("shCodeMsg");
  if (pass.length < MIN_PASS) { msg.textContent = t("carnet.err.short"); $("shCodePass").focus(); return; }
  if (pass !== $("shCodePass2").value) { msg.textContent = t("carnet.err.mismatch"); $("shCodePass2").focus(); return; }
  if (!Carnet.isUnlocked()) return lockedOut();
  const btn = $("shCodeGo"), text = btn.textContent, ids = shareIds;
  // Fenêtre fermée (Échap, Annuler, verrou) pendant le chiffrement : rien n'est copié.
  const gone = () => !$("shareDialog").open || $("shCodeBox").hidden || shareIds !== ids;
  btn.disabled = true; btn.textContent = t("carnet.code.working"); msg.textContent = "";
  try {
    const r = await buildCarnetCode(ids, pass);
    if (!Carnet.isUnlocked()) return lockedOut();
    if (gone()) return;
    if (r.error) { msg.textContent = t(r.error); return; }
    // Presse-papiers sans réponse (fenêtre sans focus…) : au bout d'une seconde, comme un refus.
    if (!(await copyText(r.code, { timeout: 1000 }))) { msg.textContent = t("carnet.code.copyFail"); return; }
  } catch (err) {
    if (isLockedErr(err)) return lockedOut();
    msg.textContent = errText(err, "export");
    return;
  } finally { btn.disabled = false; btn.textContent = text; }
  $("shCodeBox").reset(); // la phrase ne reste pas dans la page
  $("shareDialog").close();
  say(t("carnet.code.copiedSealed"), "ok");
}

// Code collé (dans le champ de recherche du carnet ou dans les Options) : aperçu de l'import, comme un fichier (phrase demandée s'il est
// chiffré), mais « Ajouter » seulement : « Remplacer » n'est jamais proposé pour un code.
async function importCode(text) {
  const r = await parseCarnetCode(text);
  if (!r) return false;
  if (r.error) { say(t(r.error), "err"); return true; }
  if (!Carnet.isUnlocked()) { onLocked(t("carnet.err.locked")); return true; }
  closeShare();
  share = { env: r.env, pv: null, config: false, code: true };
  $("imForm").reset();
  $("imFileName").textContent = "";
  $("imHelp").textContent = t("carnet.code.imHelp");
  $("imPassLabel").textContent = t("carnet.code.imPass");
  if (r.sealed) {
    showStep("ask");
    $("importDialog").showModal();
    $("imPass").focus();
    return true;
  }
  try { share.pv = await Carnet.previewImport(share.env, null); } catch (err) {
    share = null;
    if (isLockedErr(err)) { onLocked(t("carnet.err.locked")); return true; }
    say(t("carnet.code.broken"), "err");
    return true;
  }
  share.pass = null;
  renderPreview(share.pv);
  showStep("preview");
  $("importDialog").showModal();
  $("imAdd").focus();
  return true;
}

/* ---------- Import ---------- */

// Carnet d'un fichier de configuration passé par les Options (« Ajouter ») : phrase du carnet exporté, puis
// « Ajouter » seulement.
function importPending(env) {
  closeShare();
  share = { env: { kind: CARNET_FILE_KIND, ...env }, pv: null, config: false, code: true, pending: true };
  $("imForm").reset();
  $("imFileName").textContent = "";
  $("imHelp").textContent = t("carnet.share.imHelp.config");
  $("imPassLabel").textContent = t("carnet.share.imPass.config");
  showStep("ask");
  $("importDialog").showModal();
  $("imPass").focus();
}
// Ajouté, ou aperçu annulé par la personne : le fichier n'est plus proposé.
const dropPending = () => { if (share && share.pending) chrome.storage.session.remove(CARNET_PENDING_ENV_KEY); };

const namesText = (list) => nameList(list.map(fullName));

function renderPreview(pv) {
  const fromCode = Boolean(share && share.code);
  const empty = pv.personal === 0; // carnet personnel vide : « Ajouter » seul, sans phrase d'aide (rien à garder ni écraser)
  $("imAdd").disabled = false; $("imReplace").disabled = false; // aperçu à jour : les choix reviennent
  $("imReplace").hidden = fromCode || empty;
  $("imAddHelp").hidden = empty;
  $("imAddHelp").textContent = empty ? "" : t(fromCode ? "carnet.code.addHelp" : "carnet.share.addHelp");
  const ul = $("imSummary");
  ul.textContent = "";
  const line = (key, n, names) => {
    const li = document.createElement("li");
    li.textContent = t(key, { n }) + (names && names.length ? ` (${namesText(names)})` : "");
    ul.append(li);
  };
  line("carnet.share.sumAdd", pv.added.length, pv.added);
  line("carnet.share.sumUpd", pv.updated.length, pv.updated);
  line("carnet.share.sumSame", pv.unchanged);
  if (pv.updated.length) {
    const li = document.createElement("li");
    li.className = "note"; li.textContent = t("carnet.share.updHelp");
    ul.append(li);
  }
}

function showStep(step) { // "ask" | "preview" | "confirm"
  if (step !== "confirm") { $("imTitle").textContent = t("carnet.share.imTitle"); $("imTitle").classList.remove("warn-title"); }
  $("imExportMsg").textContent = "";
  $("imAsk").hidden = step !== "ask";
  $("imPreview").hidden = step !== "preview";
  $("imConfirm").hidden = step !== "confirm";
  $("imMsg").textContent = "";
}

async function onImportFile(f) {
  if (!f) return;
  const read = await readJsonFile(f); // taille vérifiée avant la lecture : rien ne peut figer l'onglet
  if (read.error === "size") { say(t("backup.err.size"), "err"); return; }
  let env = read.error ? null : read.data;
  // Fichier de configuration de TabulaPix : seul son carnet est lu (le reste se prend par les Options).
  const config = Boolean(env && typeof env === "object" && env.format === CONFIG_FORMAT);
  if (config) {
    if (env.carnet === undefined) { say(t("carnet.share.noCarnet"), "err"); return; }
    const r = parseConfigImport(env);
    if (r.error || !r.carnet) { say(t(r.error ? r.error : r.summary.carnetBig ? "backup.carnet.big" : r.summary.carnetBad ? "backup.carnet.fileBad" : "carnet.share.noCarnet"), "err"); return; }
    env = { kind: CARNET_FILE_KIND, ...r.carnet.envelope };
  }
  if (!env || typeof env !== "object" || env.kind !== CARNET_FILE_KIND) { say(t("carnet.err.notCarnet"), "err"); return; }
  if (!Carnet.isUnlocked()) return onLocked(t("carnet.err.locked"));
  share = { env, pv: null, config };
  $("imForm").reset();
  $("imHelp").textContent = t(config ? "carnet.share.imHelp.config" : "carnet.share.imHelp");
  $("imPassLabel").textContent = t(config ? "carnet.share.imPass.config" : "carnet.share.imPass");
  $("imFileName").textContent = t("carnet.share.imFile", { file: f.name });
  showStep("ask");
  $("importDialog").showModal();
  $("imPass").focus();
}

async function onPreview(e) {
  e.preventDefault();
  if (!share) return;
  const pass = $("imPass").value, msg = $("imMsg");
  if (!pass) { msg.textContent = t("carnet.err.empty"); $("imPass").focus(); return; }
  const btn = $("imGo"), text = btn.textContent;
  btn.disabled = true; btn.textContent = t("carnet.share.imWorking"); msg.textContent = "";
  try {
    const pv = await Carnet.previewImport(share.env, pass);
    share.pass = pass; share.pv = pv;
  } catch (err) {
    if (isLockedErr(err)) return lockedOut();
    msg.textContent = shareErr(err, "import");
    $("imPass").select();
    return;
  } finally { btn.disabled = false; btn.textContent = text; }
  renderPreview(share.pv);
  showStep("preview");
  $("imAdd").focus();
}

// Le carnet a changé dans un autre onglet pendant l'aperçu ou la confirmation : l'aperçu est recalculé et remontré.
// En attendant, pv est vide : ni « Ajouter » ni « Remplacer » ne s'appliquent à un aperçu périmé.
async function refreshImportPreview() {
  if (!share || !$("importDialog").open || !(share.pv || share.seq)) return; // encore à la phrase : calculé ensuite
  const s = share, seq = s.seq = (s.seq || 0) + 1;
  s.pv = null;
  for (const id of ["imAdd", "imReplace", "imReplaceGo"]) $(id).disabled = true; // rendus par renderPreview (et renderReplace)
  showStep("preview");
  $("imSummary").textContent = "";
  let pv;
  try { pv = await Carnet.previewImport(s.env, s.pass); } catch (err) {
    if (share !== s || s.seq !== seq) return;
    if (isLockedErr(err)) return lockedOut();
    $("importDialog").close();
    say(shareErr(err, "import"), "err");
    return;
  }
  if (share !== s || s.seq !== seq) return; // fermé, ou changé de nouveau entre-temps
  s.pv = pv;
  renderPreview(pv);
  showStep("preview");
  $("imMsg").textContent = t("carnet.share.imChanged");
  $("imAdd").focus();
}

// « Remplacer » : ce qui sera perdu, repris ou ajouté, compté ; seules les lignes qui s'appliquent.
function renderReplace(pv) {
  const names = (list) => nameList(list.map(fullName));
  const line = (key, n, extra) => tnFr0(key, n, { n, ...extra });
  const items = [];
  if (pv.lost.length) items.push(line("carnet.share.rep.lost", pv.lost.length, { names: names(pv.lost) }));
  if (pv.reverted.length) items.push(line("carnet.share.rep.reverted", pv.reverted.length, { names: names(pv.reverted) }));
  if (pv.brought) items.push(line("carnet.share.rep.added", pv.brought));
  // Titre : l'icône d'alerte et la question, comme les boîtes de remplacement de la fenêtre.
  const title = document.createElement("span");
  title.textContent = line("carnet.share.rep.title", pv.total);
  $("imTitle").replaceChildren(icon("warn"), title);
  $("imTitle").classList.add("warn-title");
  const lines = [...items, t(items.length ? "carnet.share.rep.warn" : "carnet.share.rep.same")];
  $("imConfirmText").replaceChildren(...lines.map((text) => { const p = document.createElement("p"); p.textContent = text; return p; }));
  $("imReplaceGo").disabled = !items.length; // le fichier contient les mêmes fiches : rien à remplacer
}

function askReplace() {
  if (!share || !share.pv || share.pv.personal === 0) return; // aperçu en cours de recalcul ; carnet vide : pas de Remplacer
  renderReplace(share.pv);
  showStep("confirm");
  $("imBack").focus(); // le choix sans risque d'abord
}

async function applyShare(mode) {
  if (!share || !share.pv || (share.code && mode !== "add")) return;
  const { env, pass, pv, config } = share, fromCode = Boolean(share.code), msg = $("imMsg");
  const btns = ["imAdd", "imReplace", "imReplaceGo"].map($);
  btns.forEach((b) => { b.disabled = true; });
  busyDialog($("importDialog"), true); // Échap n'abandonne pas une écriture en cours
  msg.textContent = "";
  try { await writeOp(Carnet.applyImport(env, pass, mode)); } catch (err) {
    if (isLockedErr(err)) { busyDialog($("importDialog"), false); return lockedOut(); }
    if (lockedByOther(err)) return;
    msg.textContent = shareErr(err, "import"); // la fenêtre reste ouverte : rien n'a été modifié
    return;
  } finally { busyDialog($("importDialog"), false); btns.forEach((b) => { b.disabled = false; }); }
  dropPending();
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.importedLocked")); // onLocked ferme la fenêtre
  people = Carnet.list();
  $("importDialog").close();
  render();
  if (!fromCode) refocusImport();
  const done = mode === "replace" ? tnFr0("carnet.share.done.replace", people.length, { n: people.length })
    : t("carnet.share.done.add", { added: tnFr0("carnet.share.done.added", pv.added.length, { n: pv.added.length }), upd: tnFr0("carnet.share.done.upd", pv.updated.length, { n: pv.updated.length }) });
  say(config ? done + " " + t("carnet.share.configIgnored") : done, "ok");
  if (fromCode) $("where").focus();
}

/* ---------- « Coller un code de partage » (Réglages) ----------
   Code de fiches : l'aperçu de l'import (Ajouter seulement), le panneau refermé. Code d'agences (le format de la fenêtre,
   reconnu par parseShareCode) : un avis et « Ouvrir les agences », qui garde le code en mémoire de session (comme
   carnetPendingCode dans l'autre sens) puis ouvre la colonne TabulaPix, ou à défaut la fenêtre dans un onglet ; elle
   le reprend comme s'il avait été collé dans sa recherche. Autre texte : dit, jamais cherché. */
let pasteWindowId = null; // lu d'avance : Chrome n'ouvre la colonne que directement dans le clic
chrome.windows.getCurrent().then((w) => { pasteWindowId = w.id; }, () => {});
let pastedAgencies = null;
// Où dire un code d'agences : sous le champ des Réglages, ou dans l'en-tête de la liste (champ de recherche).
const AGENCY_SPOTS = { paste: ["pasteMsg", "pasteAgencies"], list: ["bookMsg", "bookAgencies"] };
function hideAgencies() { for (const [, note] of Object.values(AGENCY_SPOTS)) $(note).hidden = true; pastedAgencies = null; }
function pasteSay(text, kind) {
  hideAgencies();
  showStatus($("pasteMsg"), text, kind);
}
// Code d'agences collé dans l'un ou l'autre champ (un seul traitement) : vérifié par parseShareCode, puis
// « Ce code contient des agences. Ouvrir les agences », ou l'erreur de la fenêtre (code abîmé, version plus récente).
async function offerAgencies(code, spot) {
  const [msg, note] = AGENCY_SPOTS[spot];
  hideAgencies();
  const r = (await parseShareCode(code)) || { error: "share.err.broken" };
  if (r.error) { showStatus($(msg), t(r.error), "err"); return; }
  showStatus($(msg), "");
  pastedAgencies = code;
  $(note).hidden = false;
  dismissLater($(note), () => { $(note).hidden = true; if (pastedAgencies === code) pastedAgencies = null; });
}
async function onPasteCode(e) {
  const field = $("pasteCode"), v = field.value.trim();
  const typed = e.type === "input" && e.inputType !== "insertFromPaste";
  if (!v) { pasteSay(""); return; }
  const fiches = CARNET_CODE_HINT_RE.test(v), agences = !fiches && SHARE_HINT_RE.test(v);
  if (!fiches && !agences) { if (!typed) pasteSay(t("carnet.code.unknown"), "err"); return; } // pendant la frappe : rien encore
  field.value = "";
  if (fiches) {
    const r = await parseCarnetCode(v);
    if (!r || r.error) { pasteSay(t(r ? r.error : "carnet.code.broken"), "err"); return; }
    pasteSay("");
    closeSettings();
    await importCode(v);
    return;
  }
  await offerAgencies(v, "paste");
}
function openAgencies() {
  const code = pastedAgencies;
  if (!code) return;
  // L'écriture part avant l'ouverture (même tâche) : la colonne qui s'ouvre la lit, ou l'apprend par onChanged.
  const saved = chrome.storage.session.set({ [AGENCY_PENDING_KEY]: { code, at: Date.now() } });
  const inTab = () => saved.then(() => chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") }));
  let opening = null;
  try { if (chrome.sidePanel && chrome.sidePanel.open && pasteWindowId !== null) opening = chrome.sidePanel.open({ windowId: pasteWindowId }); } catch (_) { opening = null; }
  const spot = $("setPanel").open ? "pasteMsg" : "bookMsg";
  (opening ? opening.catch(inTab) : inTab()).catch(() => { hideAgencies(); showStatus($(spot), t("carnet.code.agenciesError"), "err"); });
  hideAgencies();
}

function wireShare() {
  $("pasteCode").addEventListener("input", onPasteCode);
  $("pasteCode").addEventListener("change", onPasteCode); // Entrée ou sortie du champ : un texte qui n'est pas un code est dit
  $("pasteAgenciesOpen").addEventListener("click", openAgencies);
  $("bookAgenciesOpen").addEventListener("click", openAgencies);
  $("setPanel").addEventListener("close", () => { $("pasteCode").value = ""; pasteSay(""); });
  $("exportBtn").addEventListener("click", () => openExport(null));
  $("smCode").addEventListener("click", () => pickShareMenu("code"));
  $("smFile").addEventListener("click", () => pickShareMenu("file"));
  $("smVcf").addEventListener("click", () => pickShareMenu("vcf"));
  $("shareMenu").addEventListener("keydown", menuKeys);
  $("addMenu").addEventListener("keydown", menuKeys);
  $("addMore").addEventListener("click", openAddMenu);
  $("amImport").addEventListener("click", () => pickAddMenu("import"));
  $("amPaste").addEventListener("click", () => pickAddMenu("paste"));
  document.addEventListener("pointerdown", (e) => { if (menuCaret && !menuEl.contains(e.target) && !menuCaret.contains(e.target)) closeShareMenu(false); }, true);
  addEventListener("resize", () => closeShareMenu(false));
  $("listCol").addEventListener("scroll", () => closeShareMenu(false), { passive: true });
  $("selShareMore").addEventListener("click", () => openShareMenu(selectedIds(), $("selShareMore")));
  $("shGet").addEventListener("click", downloadShared);
  $("shCodeBox").addEventListener("submit", onMakeCode);
  $("shCodeCancel").addEventListener("click", () => $("shareDialog").close());
  $("shVcfCancel").addEventListener("click", () => $("shareDialog").close());
  $("shareDialog").addEventListener("close", () => { // aucun nom, aucun code ni phrase ne reste dans la page
    $("shWho").textContent = "";
    $("shCodeBox").reset(); $("shCodeMsg").textContent = "";
  });

  $("importBtn").addEventListener("click", () => pickImport($("importBtn")));
  $("importFile").addEventListener("change", () => {
    const input = $("importFile"), files = [...(input.files || [])];
    input.value = "";
    importFiles(files, importOpener);
  });
  $("imForm").addEventListener("submit", onPreview);
  $("imAskCancel").addEventListener("click", () => { dropPending(); $("importDialog").close(); });
  $("imCancel").addEventListener("click", () => { dropPending(); $("importDialog").close(); });
  $("importDialog").addEventListener("cancel", dropPending); // Échap
  $("imAdd").addEventListener("click", () => applyShare("add"));
  $("imReplace").addEventListener("click", askReplace);
  $("imBack").addEventListener("click", () => { showStep("preview"); $("imAdd").focus(); });
  $("imExportFirst").addEventListener("click", () => openExport(null, $("imExportFirst"))); // la confirmation reste dessous
  $("imReplaceGo").addEventListener("click", () => applyShare("replace"));
  $("importDialog").addEventListener("close", () => { // le contenu déchiffré du fichier ne reste pas
    share = null;
    $("imForm").reset();
    $("imSummary").textContent = "";
    $("imMsg").textContent = "";
  });
}
wireShare();
