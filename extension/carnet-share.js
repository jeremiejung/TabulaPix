"use strict";
/*
 * Partage du carnet : export et import chiffrés (page carnet.html, chargé après carnet.js).
 * Le fichier est chiffré avec sa propre phrase, qu'on transmet à part. Import : phrase du fichier,
 * aperçu de ce qui change (avec les noms), puis « Ajouter » (par défaut) ou « Remplacer »
 * (seconde confirmation). Rien n'est écrit avant la confirmation ; le contenu déchiffré du
 * fichier ne vit que dans `share`, effacé à la fermeture de la fenêtre.
 */

const SHARE_KIND = "tabulapix-carnet";
const SHARE_KIND_PLAIN = "tabulapix-carnet-plain"; // fiches d'un code en clair (jamais lu d'un fichier : voir onImportFile)
const CARNET_CODE_PEOPLE_MAX = 2000; // fiches lues dans un code
const SHARE_NAMES = 5; // noms cités par groupe dans l'aperçu
let share = null;      // { env, pass, pv, file } pendant un import

const plural = (key, n) => key + (n === 1 || (LANG === "fr" && n === 0) ? ".one" : ".many");

function shareErr(err, action) {
  if (err && err.message === "bad-envelope") return t(share && share.code ? "carnet.code.broken" : "carnet.err.notCarnet");
  return errText(err, action); // kdf-failed : son propre message
}

// Ferme les fenêtres d'export et d'import, chiffré ou vCard (verrou, fin). Renvoie vrai si l'une était ouverte.
function closeShare() {
  const ids = ["shareDialog", "exportDialog", "importDialog", "vcardDialog"].filter((id) => $(id) && $(id).open);
  for (const id of ids) $(id).close();
  return ids.length > 0;
}

/* ---------- Export ---------- */

function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function onExport(e) {
  e.preventDefault();
  const pass = $("exPass").value, msg = $("exMsg");
  if (pass.length < MIN_PASS) { msg.textContent = t("carnet.err.short"); $("exPass").focus(); return; }
  if (pass !== $("exPass2").value) { msg.textContent = t("carnet.err.mismatch"); $("exPass2").focus(); return; }
  if (!Carnet.isUnlocked()) { closeShare(); return onLocked(t("carnet.err.locked")); }
  const btn = $("exGo");
  btn.disabled = true; msg.textContent = "";
  let file;
  try { file = await Carnet.exportSealed(pass, exportIds); } catch (err) {
    if (err && err.message === "locked") { closeShare(); return onLocked(t("carnet.err.locked")); }
    msg.textContent = errText(err, "export");
    return;
  } finally { btn.disabled = false; }
  if (!Carnet.isUnlocked()) { closeShare(); return onLocked(t("carnet.err.locked")); } // verrou tombé pendant le chiffrement : pas de fichier
  const name = `tabulapix-carnet-${new Date().toISOString().slice(0, 10)}.json`;
  downloadFile(name, JSON.stringify(file, null, 2) + "\n", "application/json");
  const shared = exportIds, opener = shareOpener;
  $("exportDialog").close();
  (shared && opener && opener.isConnected ? opener : $("exportBtn")).focus();
  say(t(shared ? "carnet.share.shDone" : "carnet.share.exDone", { file: name }), "ok");
}

/* ---------- Partager des fiches ---------- */

let shareIds = null;    // fiches de la fenêtre « Partager »
let exportIds = null;   // fiches de l'export chiffré ; null : tout le carnet
let shareOpener = null; // bouton qui a ouvert la fenêtre

function openShare(ids, opener) {
  if (!Carnet.isUnlocked() || !ids.length) return;
  shareIds = ids; shareOpener = opener;
  $("shWho").textContent = namesText(people.filter((p) => ids.includes(p.id)));
  $("shChoose").hidden = false;
  $("shVcf").hidden = true;
  $("shCodeBox").hidden = true;
  $("shareDialog").showModal();
  $("shSealed").focus();
}

function openExport(ids) {
  exportIds = ids;
  $("exForm").reset();
  $("exMsg").textContent = "";
  $("exTitle").textContent = t(ids ? "carnet.share.shTitle.sealed" : "carnet.share.exTitle");
  $("exportDialog").showModal();
  $("exPass").focus();
}

function downloadShared() {
  if (!Carnet.isUnlocked()) { closeShare(); return onLocked(t("carnet.err.locked")); }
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
 * « Lieu ou nom », il ouvre l'aperçu de l'import (Ajouter par défaut), avec les mêmes règles qu'un fichier.
 */
const codeBytes = (obj) => gzipBytes(new TextEncoder().encode(JSON.stringify(obj)));

// Code des fiches `ids` ; pass : phrase du code (chiffré), ou null (en clair). Renvoie { code } ou { error }.
async function buildCarnetCode(ids, pass) {
  let v, payload;
  if (pass) {
    const { kind: _k, ...env } = await Carnet.exportSealed(pass, ids);
    v = 2; payload = env;
  } else {
    v = 1; payload = { people: Carnet.list().filter((p) => ids.includes(p.id)) };
  }
  const code = `${CARNET_CODE_PREFIX}:${v}:${toB64url(await codeBytes(payload))}`;
  return code.length > CARNET_CODE_MAX ? { error: "carnet.code.tooBig" } : { code };
}

// Texte collé → { env, sealed } prêt pour l'aperçu de l'import, { error }, ou null (pas un code de fiches).
// Rien n'est pris tel quel : enveloppe vérifiée comme celle d'un fichier, fiches passées par Carnet.normalize ensuite.
async function parseCarnetCode(text) {
  const m = String(text || "").match(CARNET_CODE_RE);
  if (!m) return null;
  const v = Number(m[1]);
  if (v !== 1 && v !== 2) return { error: v > 2 ? "carnet.code.newer" : "carnet.code.broken" };
  if (m[2].length > CONFIG_MAX_BYTES) return { error: "carnet.code.broken" };
  let obj;
  try { obj = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await gunzipBytes(fromB64url(m[2])))); } catch { return { error: "carnet.code.broken" }; }
  if (!obj || typeof obj !== "object") return { error: "carnet.code.broken" };
  if (v === 1) {
    const list = obj.people;
    if (!Array.isArray(list) || !list.length || list.length > CARNET_CODE_PEOPLE_MAX || list.some((p) => !p || typeof p !== "object")) return { error: "carnet.code.broken" };
    try { list.forEach((p) => Carnet.normalize(p)); } catch { return { error: "carnet.code.broken" }; }
    return { env: { kind: SHARE_KIND_PLAIN, people: list }, sealed: false };
  }
  const env = cleanCarnetEnvelope(obj);
  return env ? { env: { kind: SHARE_KIND, ...env }, sealed: true } : { error: "carnet.code.broken" };
}

function showCodeBox() {
  $("shChoose").hidden = true;
  $("shCodeBox").hidden = false;
  $("shCodeBox").reset();
  $("shCodeMsg").textContent = "";
  renderCodeBox();
  $("shCodeSeal").focus();
}
function renderCodeBox() {
  const sealed = $("shCodeSeal").checked;
  $("shCodePassRow").hidden = !sealed;
  $("shCodeWarn").hidden = sealed;
}

// « Copier le code » : le code est créé, mis dans le presse-papiers (jamais affiché) et la fenêtre se ferme.
// Une erreur (phrase, taille, presse-papiers refusé) reste dans la fenêtre.
async function onMakeCode(e) {
  e.preventDefault();
  const sealed = $("shCodeSeal").checked, pass = $("shCodePass").value, msg = $("shCodeMsg");
  if (sealed && pass.length < MIN_PASS) { msg.textContent = t("carnet.err.short"); $("shCodePass").focus(); return; }
  if (sealed && pass !== $("shCodePass2").value) { msg.textContent = t("carnet.err.mismatch"); $("shCodePass2").focus(); return; }
  if (!Carnet.isUnlocked()) { closeShare(); return onLocked(t("carnet.err.locked")); }
  const btn = $("shCodeGo"), text = btn.textContent, ids = shareIds;
  // Fenêtre fermée (Échap, Retour, verrou) pendant le chiffrement : rien n'est copié.
  const gone = () => !$("shareDialog").open || $("shCodeBox").hidden || shareIds !== ids;
  btn.disabled = true; btn.textContent = t("carnet.code.working"); msg.textContent = "";
  try {
    const r = await buildCarnetCode(ids, sealed ? pass : null);
    if (!Carnet.isUnlocked()) { closeShare(); return onLocked(t("carnet.err.locked")); }
    if (gone()) return;
    if (r.error) { msg.textContent = t(r.error); return; }
    // Presse-papiers sans réponse (fenêtre sans focus…) : au bout d'une seconde, comme un refus.
    const late = new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 1000));
    try { await Promise.race([navigator.clipboard.writeText(r.code), late]); } catch { msg.textContent = t("carnet.code.copyFail"); return; }
  } catch (err) {
    if (err && err.message === "locked") { closeShare(); return onLocked(t("carnet.err.locked")); }
    msg.textContent = errText(err, "export");
    return;
  } finally { btn.disabled = false; btn.textContent = text; }
  $("shCodeBox").reset(); // la phrase ne reste pas dans la page
  $("shareDialog").close();
  say(t(sealed ? "carnet.code.copiedSealed" : "carnet.code.copied"), "ok");
}

// Code collé (dans « Lieu ou nom » ou dans les Options) : aperçu de l'import, comme un fichier (phrase demandée s'il est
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
    if (err && err.message === "locked") { onLocked(t("carnet.err.locked")); return true; }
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
  share = { env: { kind: SHARE_KIND, ...env }, pv: null, config: false, code: true, pending: true };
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

function namesText(list) {
  const shown = list.slice(0, SHARE_NAMES).map(fullName);
  const rest = list.length - shown.length;
  if (rest > 0) shown.push(t(rest === 1 ? "carnet.share.more.one" : "carnet.share.more.many", { n: rest }));
  return shown.join(", ");
}

function renderPreview(pv) {
  const fromCode = Boolean(share && share.code);
  $("imReplace").hidden = fromCode;
  $("imAddHelp").textContent = t(fromCode ? "carnet.code.addHelp" : "carnet.share.addHelp");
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
  $("imAsk").hidden = step !== "ask";
  $("imPreview").hidden = step !== "preview";
  $("imConfirm").hidden = step !== "confirm";
  $("imMsg").textContent = "";
}

async function onImportFile() {
  const input = $("importFile"), f = input.files && input.files[0];
  input.value = "";
  if (!f) return;
  if (f.size > CONFIG_FILE_MAX_BYTES) { say(t("backup.err.size"), "err"); return; } // avant de le lire : rien ne peut figer l'onglet
  let env;
  try { env = JSON.parse(await f.text()); } catch { env = null; }
  // Fichier de configuration de TabulaPix : seul son carnet est lu (le reste se prend par les Options).
  const config = Boolean(env && typeof env === "object" && env.format === CONFIG_FORMAT);
  if (config) {
    if (env.carnet === undefined) { say(t("carnet.share.noCarnet"), "err"); return; }
    const r = parseConfigImport(env);
    if (r.error || !r.carnet) { say(t(r.error ? r.error : r.summary.carnetBig ? "backup.carnet.big" : r.summary.carnetBad ? "backup.carnet.fileBad" : "carnet.share.noCarnet"), "err"); return; }
    env = { kind: SHARE_KIND, ...r.carnet.envelope };
  }
  if (!env || typeof env !== "object" || env.kind !== SHARE_KIND) { say(t("carnet.err.notCarnet"), "err"); return; }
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
    if (err && err.message === "locked") { closeShare(); return onLocked(t("carnet.err.locked")); }
    msg.textContent = shareErr(err, "import");
    $("imPass").select();
    return;
  } finally { btn.disabled = false; btn.textContent = text; }
  renderPreview(share.pv);
  showStep("preview");
  $("imAdd").focus();
}

// « Remplacer » : ce qui sera perdu, repris ou ajouté, compté ; seules les lignes qui s'appliquent.
function renderReplace(pv) {
  const names = (list) => {
    const shown = list.slice(0, 5).map(fullName).join(", "), more = list.length - 5;
    return more > 0 ? shown + " " + t(plural("carnet.share.rep.more", more), { n: more }) : shown;
  };
  const line = (key, n, extra) => t(plural(key, n), { n, ...extra });
  const items = [];
  if (pv.lost.length) items.push(line("carnet.share.rep.lost", pv.lost.length, { names: names(pv.lost) }));
  if (pv.reverted.length) items.push(line("carnet.share.rep.reverted", pv.reverted.length, { names: names(pv.reverted) }));
  if (pv.brought) items.push(line("carnet.share.rep.added", pv.brought));
  const lines = [line("carnet.share.rep.title", pv.total), ...items, t(items.length ? "carnet.share.rep.warn" : "carnet.share.rep.same")];
  $("imConfirmText").replaceChildren(...lines.map((text) => { const p = document.createElement("p"); p.textContent = text; return p; }));
}

function askReplace() {
  renderReplace(share.pv);
  showStep("confirm");
  $("imBack").focus();
}

async function applyShare(mode) {
  if (!share || !share.pv || (share.code && mode !== "add")) return;
  const { env, pass, pv, config } = share, fromCode = Boolean(share.code), msg = $("imMsg");
  const btns = ["imAdd", "imReplace", "imReplaceGo"].map($);
  btns.forEach((b) => { b.disabled = true; });
  msg.textContent = "";
  try { await writeOp(Carnet.applyImport(env, pass, mode)); } catch (err) {
    if (err && err.message === "locked") { closeShare(); return onLocked(t("carnet.err.locked")); }
    if (lockedByOther(err)) return;
    msg.textContent = shareErr(err, "import"); // la fenêtre reste ouverte : rien n'a été modifié
    return;
  } finally { btns.forEach((b) => { b.disabled = false; }); }
  dropPending();
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.importedLocked")); // onLocked ferme la fenêtre
  people = Carnet.list();
  $("importDialog").close();
  render();
  if (!fromCode) $("importBtn").focus();
  const done = mode === "replace" ? t(plural("carnet.share.done.replace", people.length), { n: people.length })
    : t("carnet.share.done.add", { added: t(plural("carnet.share.done.added", pv.added.length), { n: pv.added.length }), upd: t(plural("carnet.share.done.upd", pv.updated.length), { n: pv.updated.length }) });
  say(config ? done + " " + t("carnet.share.configIgnored") : done, "ok");
  if (fromCode) $("where").focus();
}

function wireShare() {
  $("exportBtn").addEventListener("click", () => openExport(null));
  $("shSealed").addEventListener("click", () => { const ids = shareIds; $("shareDialog").close(); openExport(ids); });
  $("shPlain").addEventListener("click", () => { $("shChoose").hidden = true; $("shVcf").hidden = false; $("shGet").focus(); });
  $("shGet").addEventListener("click", downloadShared);
  $("shCode").addEventListener("click", showCodeBox);
  $("shCodeBox").addEventListener("submit", onMakeCode);
  $("shCodeSeal").addEventListener("change", () => { $("shCodeMsg").textContent = ""; renderCodeBox(); });
  $("shCodeBack").addEventListener("click", () => { $("shCodeBox").hidden = true; $("shChoose").hidden = false; $("shCode").focus(); });
  $("shBack").addEventListener("click", () => { $("shVcf").hidden = true; $("shChoose").hidden = false; $("shPlain").focus(); });
  $("shCancel").addEventListener("click", () => $("shareDialog").close());
  $("shareDialog").addEventListener("close", () => { // aucun nom, aucun code ni phrase ne reste dans la page
    $("shWho").textContent = "";
    $("shCodeBox").reset(); $("shCodeMsg").textContent = "";
  });
  $("exForm").addEventListener("submit", onExport);
  $("exCancel").addEventListener("click", () => $("exportDialog").close());
  $("exportDialog").addEventListener("close", () => $("exForm").reset());

  $("importBtn").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", onImportFile);
  $("imForm").addEventListener("submit", onPreview);
  $("imAskCancel").addEventListener("click", () => { dropPending(); $("importDialog").close(); });
  $("imCancel").addEventListener("click", () => { dropPending(); $("importDialog").close(); });
  $("importDialog").addEventListener("cancel", dropPending); // Échap
  $("imAdd").addEventListener("click", () => applyShare("add"));
  $("imReplace").addEventListener("click", askReplace);
  $("imBack").addEventListener("click", () => { showStep("preview"); $("imAdd").focus(); });
  $("imReplaceGo").addEventListener("click", () => applyShare("replace"));
  $("importDialog").addEventListener("close", () => { // le contenu déchiffré du fichier ne reste pas
    share = null;
    $("imForm").reset();
    $("imSummary").textContent = "";
    $("imMsg").textContent = "";
  });
}
wireShare();
