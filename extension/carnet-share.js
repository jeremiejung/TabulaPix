"use strict";
/*
 * Partage du carnet : export et import chiffrés (page carnet.html, chargé après carnet.js).
 * Le fichier est chiffré avec sa propre phrase, qu'on transmet à part. Import : phrase du fichier,
 * aperçu de ce qui change (avec les noms), puis « Ajouter » (par défaut) ou « Remplacer »
 * (seconde confirmation). Rien n'est écrit avant la confirmation ; le contenu déchiffré du
 * fichier ne vit que dans `share`, effacé à la fermeture de la fenêtre.
 */

const SHARE_KIND = "tabulapix-carnet";
const SHARE_NAMES = 5; // noms cités par groupe dans l'aperçu
let share = null;      // { env, pass, pv, file } pendant un import

const plural = (key, n) => key + (n === 1 || (LANG === "fr" && n === 0) ? ".one" : ".many");

function shareErr(err, action) {
  return err && err.message === "bad-envelope" ? t("carnet.err.notCarnet") : errText(err, action); // kdf-failed : son propre message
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

/* ---------- Import ---------- */

function namesText(list) {
  const shown = list.slice(0, SHARE_NAMES).map(fullName);
  const rest = list.length - shown.length;
  if (rest > 0) shown.push(t(rest === 1 ? "carnet.share.more.one" : "carnet.share.more.many", { n: rest }));
  return shown.join(", ");
}

function renderPreview(pv) {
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
  if (!share || !share.pv) return;
  const { env, pass, pv, config } = share, msg = $("imMsg");
  const btns = ["imAdd", "imReplace", "imReplaceGo"].map($);
  btns.forEach((b) => { b.disabled = true; });
  msg.textContent = "";
  try { await writeOp(Carnet.applyImport(env, pass, mode)); } catch (err) {
    if (err && err.message === "locked") { closeShare(); return onLocked(t("carnet.err.locked")); }
    if (lockedByOther(err)) return;
    msg.textContent = shareErr(err, "import"); // la fenêtre reste ouverte : rien n'a été modifié
    return;
  } finally { btns.forEach((b) => { b.disabled = false; }); }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.importedLocked")); // onLocked ferme la fenêtre
  people = Carnet.list();
  $("importDialog").close();
  render();
  $("importBtn").focus();
  const done = mode === "replace" ? t(plural("carnet.share.done.replace", people.length), { n: people.length })
    : t("carnet.share.done.add", { added: t(plural("carnet.share.done.added", pv.added.length), { n: pv.added.length }), upd: t(plural("carnet.share.done.upd", pv.updated.length), { n: pv.updated.length }) });
  say(config ? done + " " + t("carnet.share.configIgnored") : done, "ok");
}

function wireShare() {
  $("exportBtn").addEventListener("click", () => openExport(null));
  $("shSealed").addEventListener("click", () => { const ids = shareIds; $("shareDialog").close(); openExport(ids); });
  $("shPlain").addEventListener("click", () => { $("shChoose").hidden = true; $("shVcf").hidden = false; $("shGet").focus(); });
  $("shGet").addEventListener("click", downloadShared);
  $("shBack").addEventListener("click", () => { $("shVcf").hidden = true; $("shChoose").hidden = false; $("shPlain").focus(); });
  $("shCancel").addEventListener("click", () => $("shareDialog").close());
  $("shareDialog").addEventListener("close", () => { $("shWho").textContent = ""; }); // aucun nom ne reste dans la page
  $("exForm").addEventListener("submit", onExport);
  $("exCancel").addEventListener("click", () => $("exportDialog").close());
  $("exportDialog").addEventListener("close", () => $("exForm").reset());

  $("importBtn").addEventListener("click", () => $("importFile").click());
  $("importFile").addEventListener("change", onImportFile);
  $("imForm").addEventListener("submit", onPreview);
  $("imAskCancel").addEventListener("click", () => $("importDialog").close());
  $("imCancel").addEventListener("click", () => $("importDialog").close());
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
