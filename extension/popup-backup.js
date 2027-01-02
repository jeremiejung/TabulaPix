"use strict";
// TabulaPix — fenêtre (popup ou colonne). Sauvegarde, import, codes de partage et configuration d'usine.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Sauvegarde, partage et configuration d'usine ---------- */

const backupMsg = document.getElementById("backupMsg");
const importFile = document.getElementById("importFile");
const authorizeBtn = document.getElementById("authorizeBtn");
let missingOrigins = [];

document.getElementById("restoreRemoved").addEventListener("click", async () => {
  // Seulement celles qui sont listées : les doublons d'une agence ajoutée restent de côté.
  const restorable = new Set((await restorableRemoved()).map((a) => a.id));
  const n = restorable.size;
  const { [REMOVED_KEY]: removed = [] } = await chrome.storage.local.get(REMOVED_KEY);
  await chrome.storage.local.set({ [REMOVED_KEY]: removed.filter((id) => !restorable.has(id)) });
  await renderRemoved();
  const done = document.getElementById("restoreMsg");
  flash(tn("opt.removed.restored", n, { n }), done, "ok");
  flashEl(done);

});

// Export : un fichier JSON téléchargé (aucun envoi nulle part). Renvoie son nom.
// parts : ce qu'on y met (tout, par défaut : « Exporter d'abord » garde tout, carnet chiffré compris s'il existe).
// carnetEnvelope : le carnet re-scellé avec une autre phrase (exportWithCarnet) ; sinon l'enveloppe enregistrée.
async function exportConfig(parts = [...EXPORT_PARTS, CARNET_PART], carnetEnvelope = null) {
  const config = await buildConfigExport(parts, { carnetEnvelope });
  const name = datedName("config");
  downloadFile(name, JSON.stringify(config, null, 2) + "\n", "application/json");
  return name;
}
// « Exporter d'abord » (import, configuration d'usine) : tout, carnet compris. Carnet qui contient les fiches de la
// rédaction (elles n'en sortent pas) sans clé de session (verrouillé, ou délai « à la fermeture de l'onglet ») : la
// fenêtre « Phrase secrète du fichier » demande la phrase du carnet pour les retirer, comme à l'export avec le carnet.
async function exportAllFirst(msgEl) {
  let file;
  try { file = await exportConfig(); } catch (err) {
    if (err && err.message === "carnet-locked") { exportWithCarnet([...EXPORT_PARTS, CARNET_PART], { msgEl }); return; }
    if (err && err.message === "carnet-unreadable") return flash(t("carnet.err.badEnvelope"), msgEl, "err");
    throw err;
  }
  flash(t("backup.exported", { file }), msgEl, "ok");
}
// « Exporter » : on choisit d'abord ce qu'on met dans le fichier (dernier choix gardé).
const exportBox = $id("exportBox");
const exportBoxes = () => [...exportBox.querySelectorAll('input[type="checkbox"]')].filter((b) => !b.closest(".import-part").hidden); // la ligne du carnet, sans carnet, ne compte pas
let exportBigFor = null; // choix pour lequel la taille du fichier a été calculée
const exportBigKnown = new Map(); // choix → fichier de plus de 1 Mo ? (calculé une fois tant que la boîte est ouverte)
// Taille exacte du fichier exporté, sans recopier l'enveloppe du carnet : son texte base64 (ASCII, sans échappement)
// compte pour sa longueur, le reste est mis en forme comme à l'export.
function exportFileSize(f) {
  if (!f.carnet) return new Blob([JSON.stringify(f, null, 2) + "\n"]).size;
  const light = { ...f, carnet: { ...f.carnet, envelope: { ...f.carnet.envelope, data: "" } } };
  return new Blob([JSON.stringify(light, null, 2) + "\n"]).size + f.carnet.envelope.data.length;
}
function renderExportChoice() {
  const on = exportBoxes().filter((b) => b.checked).map((b) => b.value);
  $id("exportOk").disabled = !on.length;
  const withCarnet = on.includes(CARNET_PART);
  // Carnet coché et fichier de plus de 1 Mo : les versions publiées refusent un fichier plus gros.
  if (!withCarnet) { $id("exportCarnetBig").hidden = true; return; }
  const key = on.join();
  exportBigFor = key;
  if (exportBigKnown.has(key)) { $id("exportCarnetBig").hidden = !exportBigKnown.get(key); return; }
  buildConfigExport(on).then((f) => {
    const big = exportFileSize(f) > CONFIG_MAX_BYTES;
    exportBigKnown.set(key, big);
    if (exportBigFor === key) $id("exportCarnetBig").hidden = !big;
  }).catch(() => {});
}
function hideExportBox({ focus = false } = {}) {
  if (exportBox.hidden) return;
  exportBox.hidden = true;
  $id("exportBtn").setAttribute("aria-expanded", "false");
  if (focus) $id("exportBtn").focus();
}
document.getElementById("exportBtn").addEventListener("click", async () => {
  if (!exportBox.hidden) { hideExportBox(); return; }
  hideImportConfirm();
  const saved = (await chrome.storage.local.get(EXPORT_PARTS_KEY))[EXPORT_PARTS_KEY];
  const chosen = Array.isArray(saved) && saved.some((p) => EXPORT_PARTS.includes(p)) ? saved : EXPORT_PARTS;
  // Carnet de photographes : la ligne n'existe que s'il y a un carnet, cochée d'office (il reste chiffré).
  const hasCarnet = (await chrome.storage.local.get(CARNET_KEY))[CARNET_KEY] !== undefined;
  $id("exportCarnetRow").hidden = !hasCarnet;
  await renderExportAdminNote();
  for (const b of exportBoxes()) b.checked = b.value === CARNET_PART || chosen.includes(b.value);
  exportBigKnown.clear(); // le carnet a pu changer depuis la dernière ouverture
  renderExportChoice();
  exportBox.hidden = false;
  $id("exportBtn").setAttribute("aria-expanded", "true");
  exportBoxes()[0].focus();
});
// Droits d'admin de la rédaction : jamais dans l'export (ils restent dans le carnet personnel, chiffrés à part) ; une ligne
// le dit, avec le chemin de leur sauvegarde (la page Rédaction, la sauvegarde ouverte).
async function renderExportAdminNote() {
  const box = $id("exportAdminNote");
  const admin = (await chrome.storage.local.get(REDACTION_ADMIN_KEY))[REDACTION_ADMIN_KEY];
  box.hidden = !admin;
  if (!admin) { box.replaceChildren(); return; }
  const [before, after = ""] = t("backup.export.adminNote", { button: "\u0000" }).split("\u0000");
  const go = document.createElement("button");
  go.type = "button";
  go.className = "link inline";
  go.textContent = t("backup.export.adminNoteGo");
  go.addEventListener("click", () => openExtensionTab("redaction.html#sauvegarde").catch((e) => console.error("Page Rédaction :", e)));
  box.replaceChildren(before, go, after);
}
exportBox.addEventListener("change", renderExportChoice);
exportBox.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hideExportBox({ focus: true }); } });
$id("exportCancel").addEventListener("click", () => hideExportBox({ focus: true }));
$id("exportOk").addEventListener("click", async () => {
  const parts = exportBoxes().filter((b) => b.checked).map((b) => b.value);
  if (!parts.length) return;
  await chrome.storage.local.set({ [EXPORT_PARTS_KEY]: parts.filter((x) => EXPORT_PARTS.includes(x)) });
  if (parts.includes(CARNET_PART)) { exportWithCarnet(parts); return; } // la phrase du fichier d'abord
  const file = await exportConfig(parts);
  hideExportBox({ focus: true });
  flash(t("backup.exported", { file }), backupMsg, "ok");
});

/* Carnet dans le fichier : « Phrase secrète du fichier » (la fenêtre du carnet, openFilePass, shared.js).
 * Garder la phrase du carnet : l'enveloppe telle qu'enregistrée, sans rien déchiffrer ; carnet qui contient les fiches
 * de la rédaction, sans clé de session (délai « à la fermeture de l'onglet », carnet verrouillé) : sa phrase actuelle
 * est demandée, il est déchiffré avec elle puis re-scellé avec elle (sel neuf), sans ces fiches. Une autre phrase : le
 * carnet est déchiffré ici, en mémoire, avec la clé de la session du carnet ouvert (chrome.storage.session, écrite par
 * carnet-store.js), ou sinon avec sa phrase actuelle, tapée dans la fenêtre ; puis re-scellé avec la nouvelle phrase
 * (Argon2id, sel neuf). Rien n'est écrit : ni clé, ni phrase, ni fiche en clair. Une phrase qui n'ouvre pas le carnet
 * se dit « Phrase secrète incorrecte », jamais « carnet verrouillé ». */
let carnetCryptoLoad = null;
function loadCarnetCrypto() { // Argon2id et carnet-crypto.js, chargés au premier besoin seulement
  if (!carnetCryptoLoad) {
    carnetCryptoLoad = ["vendor/hash-wasm/argon2.umd.min.js", "carnet-crypto.js"].reduce((prev, src) => prev.then(() => new Promise((ok, no) => {
      const el = Object.assign(document.createElement("script"), { src, onload: ok, onerror: () => no(new Error("kdf-failed")) });
      document.head.append(el);
    })), Promise.resolve());
    carnetCryptoLoad.catch(() => { carnetCryptoLoad = null; });
  }
  return carnetCryptoLoad;
}
// Le carnet enregistré, re-scellé avec `pass`. current : sa phrase actuelle (sans clé de session). Erreurs :
// locked (ni clé ni phrase), bad-passphrase, bad-envelope, kdf-failed.
async function resealedCarnet(pass, current) {
  const env = (await chrome.storage.local.get(CARNET_KEY))[CARNET_KEY];
  if (!cleanCarnetEnvelope(env)) throw new Error("bad-envelope");
  await loadCarnetCrypto();
  const key = await carnetSessionCryptoKey(env);
  if (!key && !current) throw new Error("locked");
  const data = key ? await openCarnetWithKey(env, key) : await openCarnet(env, current);
  if (!data || !Array.isArray(data.people)) throw new Error("bad-envelope");
  return cleanCarnetEnvelope(await sealCarnet(carnetPersonalOnly(data), pass)); // sans les fiches de la rédaction
}
// msgEl : où dire « Configuration exportée » (par défaut sous Exporter, la boîte du choix refermée).
async function exportWithCarnet(parts, { msgEl = null } = {}) {
  const env = (await chrome.storage.local.get(CARNET_KEY))[CARNET_KEY];
  const noSession = !(await carnetSessionCryptoKey(env));
  // Garder la phrase sans clé de session : possible tel quel, sauf si les fiches de la rédaction sont à retirer.
  let keepNeedsCurrent = noSession && Boolean(env) && env.redaction === true;
  let file = null;
  openFilePass({
    keep: true,
    needCurrent: noSession,
    keepNeedsCurrent,
    onExport: async ({ keep, pass, current }) => {
      let envelope = null;
      if (!keep || keepNeedsCurrent) {
        try { envelope = await resealedCarnet(keep ? current : pass, current); } catch (err) {
          const code = err && err.message;
          if (code === "locked") return { error: t("export.pass.currentMissing"), needCurrent: true, focus: "current" };
          if (code === "bad-passphrase") return { error: t("carnet.err.badPass"), focus: current ? "current" : undefined };
          return { error: t(code === "kdf-failed" ? "carnet.err.kdf" : code === "bad-envelope" ? "carnet.err.badEnvelope" : "carnet.err.export") };
        }
      }
      try { file = await exportConfig(parts, envelope); } catch (err) {
        if (err && err.message === "carnet-locked") { keepNeedsCurrent = true; return { error: t("export.pass.currentMissing"), needCurrent: true, keepNeedsCurrent: true, focus: "current" }; }
        if (err && err.message === "carnet-unreadable") return { error: t("carnet.err.badEnvelope") };
        throw err;
      }
    },
    onClose: () => {
      if (!file) return; // Annuler : la boîte du choix reste ouverte
      if (msgEl) { flash(t("backup.exported", { file }), msgEl, "ok"); return; }
      hideExportBox({ focus: true });
      flash(t("backup.exported", { file }), backupMsg, "ok");
    }
  });
}

// Import : dans la popup, Chrome la ferme à l'ouverture du sélecteur de
// fichier ; on ouvre donc TabulaPix dans un onglet pour choisir le fichier.
document.getElementById("importBtn").addEventListener("click", () => {
  hideExportBox();
  if (isPopup) {
    chrome.tabs.create({ url: chrome.runtime.getURL("popup.html#import") });
    window.close();
    return;
  }
  hideImportConfirm(); // une confirmation précédente laissée ouverte
  importFile.click();
});

importFile.addEventListener("change", async () => {
  const file = importFile.files && importFile.files[0];
  if (!file) return;
  backupMsg.className = "status err";
  const read = await readJsonFile(file);
  if (read.error) return flash(t(read.error === "size" ? "backup.err.size" : "backup.err.json"), backupMsg, "err");
  const parsed = read.data;
  // Fichier de rédaction : vérifié et confirmé comme par « Importer la configuration de la rédaction… » (popup-redaction.js).
  if (parsed && parsed.format === REDACTION_FORMAT) {
    backupMsg.textContent = "";
    importFile.value = "";
    await redactionImportFile(JSON.stringify(parsed));
    return;
  }
  // Fichier du carnet seul (exporté depuis la page du carnet) : lu comme une configuration qui ne contient que lui.
  const result = parsed && parsed.kind === CARNET_FILE_KIND ? parseCarnetFileImport(parsed) : parseConfigImport(parsed);
  if (result.error) return flash(t(result.error), backupMsg, "err");
  backupMsg.textContent = "";
  showImportConfirm(result);
});

/* Confirmation de l'import, dans la page (et non une fenêtre du navigateur) :
   bien visible, avec le détail de ce qui sera importé, dossiers compris. */
const importConfirm = $id("importConfirm");
let pendingImport = null; // résultat de l'analyse du fichier, en attente de confirmation
let importChoice = null;  // { mode, parts } choisis dans la boîte (gardés si on change de langue)
const importMode = () => importConfirm.querySelector('input[name="importMode"]:checked').value;
// Effets de l'import, calculés d'après la configuration actuelle (importCurrent).
let importCurrent = {};
const fxNames = (list) => (list.length ? " (" + nameList(list) + ")" : ""); // trois noms puis « et n autres » (shared.js)
const fxJoin = (items) => items.filter(Boolean).join(" · ") || t("backup.fx.none");
// Bilan d'un ajout (fichier ou code), en phrases avec les noms ; rien à zéro.
function addedLines(r) {
  const lines = [
    r.added.length ? t("backup.done.agencies", { n: r.added.length }) + fxNames(r.added) + "." : "",
    r.foldersAdded ? t("backup.done.folders", { n: r.foldersAdded }) + fxNames(r.folderNames || []) + "." : "",
    r.selectionNames && r.selectionNames.length ? t("backup.done.selections", { n: r.selectionNames.length }) + fxNames(r.selectionNames) + "." : "",
    r.filed ? t("backup.done.filed", { n: r.filed }) : "",
    r.taken.length ? t("backup.added.taken", { n: r.taken.length }) + fxNames(r.taken) + "." : "",
    r.present ? t("backup.added.dupes", { n: r.present }) : "",
    r.full ? t("backup.added.full", { n: r.full, max: MAX_CUSTOM }) : "",
    r.refused && r.refused.length ? t("backup.added.refused", { names: nameList(r.refused) }) : "",
  ].filter(Boolean);
  return lines.length ? lines : [t("backup.done.nothing")];
}
function settingValue(id, v) {
  if (v === null || v === undefined) return t("backup.fx.absent");
  if (id === "language") return t("backup.lang." + v);
  if (OPTION_BY_ID.get(id.slice(4))?.type === "check") return t(v === "on" ? "backup.check.on" : "backup.check.off");
  if (id === "undoSeconds") return t("backup.undo.value", { n: v });
  if (id === "tabGroups") return t(v.enabled ? "backup.tg.on" : "backup.tg.off") + (v.enabled && v.collapsed ? t("backup.tg.collapsed") : "");
  return v;
}
const settingLabel = (id) => (id === "language" ? t("backup.set.language") : id === "tabGroups" ? t("backup.set.tabGroups") : id === "undoSeconds" ? t("backup.set.undoSeconds") : t("backup.set." + id.slice(4)));
// Texte de chaque partie et nombre de changements qu'elle apporte.
function importPartFx(part, e, add, pick) {
  // Agences fournies que le fichier envoie sur un autre site : non reprises, et dit.
  const refused = e.refused && e.refused.length ? t("backup.fx.refused", { n: e.refused.length }) + fxNames(e.refused) : "";
  if (add && part === "agencies") return { n: e.added.length + e.taken.length, text: fxJoin([e.added.length || !e.taken.length ? t("backup.fx.toAdd", { n: e.added.length }) + fxNames(e.added) : "", e.taken.length ? t("backup.fx.taken", { n: e.taken.length }) + fxNames(e.taken) : "", e.present ? t("backup.fx.present", { n: e.present }) : "", e.full ? t("backup.fx.full", { n: e.full }) : "", refused]) };
  if (add && part === "selections") return { n: e.added.length, text: fxJoin([t("backup.fx.toAdd", { n: e.added.length }) + fxNames(e.added), e.present ? t("backup.fx.selPresent", { n: e.present }) : "", e.skipped.length ? t("backup.fx.selSkipped", { n: e.skipped.length }) + fxNames(e.skipped) : ""]) };
  if (add) return { n: e.added + e.filed, text: fxJoin([t("backup.fx.toAdd", { n: e.added }), e.present ? t("backup.fx.presentF", { n: e.present }) : "", e.filed ? t("backup.fx.filed", { n: e.filed }) : ""]) };
  if (part === "agencies") return { n: e.arrive.length + e.leave.length + e.edited.length + e.boxes, text: fxJoin([e.arrive.length ? t("backup.fx.arrive", { n: e.arrive.length }) + fxNames(e.arrive) : "", e.edited.length ? t("backup.fx.edited", { n: e.edited.length }) + fxNames(e.edited) : "", e.leave.length ? t("backup.fx.leave", { n: e.leave.length }) + fxNames(e.leave) : "", e.boxes ? t("backup.fx.boxes", { n: e.boxes }) : "", refused]) };
  if (part === "selections") return { n: e.sets >= 0 ? 1 : 0, text: e.sets >= 0 ? t("backup.fx.sets", { n: e.sets }) : t("backup.fx.none") };
  if (part === "folders") return { n: e.created + e.removed + e.edited + e.moved, text: fxJoin([e.created ? t("backup.fx.fCreated", { n: e.created }) : "", e.removed ? t("backup.fx.fRemoved", { n: e.removed }) : "", e.edited ? t("backup.fx.fEdited", { n: e.edited }) : "", e.moved ? t("backup.fx.moved", { n: e.moved }) : ""]) };
  const changes = e.items.filter((x) => !x.same && pick.includes(x.id)).length;
  return { n: changes, text: changes ? t("backup.fx.settings", { n: changes }) : t("backup.fx.none") };
}
// Carnet du fichier avec un autre serveur de cartes que celui par défaut : il le dit (« …, avec le serveur de cartes : hôte »).
function withTilesHost(text, tiles) {
  const host = carnetTilesHost(tiles);
  if (!host) return text;
  const end = /\.$/.test(text) ? "." : "";
  return text.replace(/\.$/, "") + t("backup.carnet.server", { host }) + end;
}
// Réglages du carnet que le fichier reprendra (rien pour un fichier du carnet seul, qui n'en porte pas).
function carnetSettingsText(fc) {
  const list = carnetSettingsList(fc);
  return list ? t("backup.carnet.settings", { list }) : "";
}
function carnetSettingsList(fc) {
  const list = [];
  if (fc.on !== undefined) list.push(t(fc.on ? "backup.carnet.set.on" : "backup.carnet.set.off"));
  if (fc.tiles !== undefined) list.push(t("backup.carnet.set.map", { host: carnetTilesHost(fc.tiles) || "OpenStreetMap" }));
  if (fc.lockMinutes != null) list.push(t("backup.carnet.set.lock", { delay: t("carnet.lockDelay." + fc.lockMinutes) }));
  if (fc.unit) list.push(t("backup.carnet.set.unit", { unit: t("carnet.unit." + fc.unit) }));
  return list.join(", ");
}
// Fichier dont le carnet est le seul contenu : la boîte du carnet est alors tout le dialogue.
const carnetOnlyFile = () => Boolean(pendingImport && pendingImport.carnet && pendingImport.contains && !pendingImport.contains.length);
// Réglages du carnet du fichier qui diffèrent de ceux d'ici (activation, carte, verrouillage, unité), pour le même carnet.
function carnetSettingsDiff(fc, cur) {
  const d = {};
  if (fc.enabled !== (cur[CARNET_ON_KEY] === true) && fc.tiles !== undefined) d.on = fc.enabled; // fichier du carnet seul : pas de réglages
  if (fc.tiles !== undefined && (fc.tiles || null) !== (typeof cur[CARNET_TILES_KEY] === "string" && cur[CARNET_TILES_KEY] && cur[CARNET_TILES_KEY] !== CARNET_TILES_DEFAULT ? cur[CARNET_TILES_KEY] : null)) d.tiles = fc.tiles;
  if (fc.lockMinutes != null && fc.lockMinutes !== carnetLockMinutes(cur[CARNET_LOCK_KEY])) d.lockMinutes = fc.lockMinutes;
  if (fc.unit && fc.unit !== carnetUnit(cur[CARNET_UNIT_KEY])) d.unit = fc.unit;
  return Object.keys(d).length ? d : null;
}
// Titre, texte, bouton, cases et effets selon le mode et les parties cochées.
function renderImportChoice() {
  const mode = importMode();
  const add = mode === "add";
  importConfirm.classList.toggle("adding", add);
  importConfirm.setAttribute("role", add ? "dialog" : "alertdialog");
  $id("importTitleText").textContent = pendingImport.share ? t("share.add.title") : t(add ? "backup.add.title" : "backup.replace.title");
  const settingsOn = $id("importParts").querySelector('.import-part input[value="settings"]');
  // Réglages choisis : cochés, et présents dans le fichier (un fichier ancien n'a pas les groupes d'onglets).
  const F = pendingImport.storage;
  const inFile = (id) => (id === "language" ? true : id === "tabGroups" ? Boolean(F[TAB_GROUPS_KEY]) : id === "undoSeconds" ? Boolean(F[UNDO_DELAY_KEY]) : (F[OPTIONS_KEY] || {})[id.slice(4)] !== undefined);
  const pick = [...$id("importSettings").querySelectorAll("input")].filter((b) => b.checked && inFile(b.value)).map((b) => b.value);
  const boxes = [...$id("importParts").querySelectorAll(".import-part input")];
  // Partie absente d'un fichier partiel : grisée, jamais prise.
  const inFilePart = (p) => !pendingImport.contains || pendingImport.contains.includes(p);
  for (const box of boxes) {
    const usable = (!add || IMPORT_ADD_PARTS.includes(box.value)) && inFilePart(box.value);
    // Chaque mode garde ses propres cases : passer de l'un à l'autre retrouve le choix
    // fait dans chacun (les sélections, cochées en Remplacer, ne le sont pas en Ajouter).
    if (box.dataset.mode !== mode) {
      if (box.dataset.mode) box.dataset[box.dataset.mode] = String(box.checked);
      box.checked = usable && box.dataset[mode] === "true";
      box.dataset.mode = mode;
    }
  }
  // Effets selon les cases cochées (les sélections tiennent compte des agences qui arrivent).
  const fx = importEffects(importCurrent, pendingImport, { mode, settings: pick, parts: boxes.filter((b) => b.checked).map((b) => b.value) });
  const parts = [];
  let changes = 0;
  for (const box of boxes) {
    const usable = (!add || IMPORT_ADD_PARTS.includes(box.value)) && inFilePart(box.value);
    box.disabled = !usable;
    const row = box.closest(".import-part");
    row.classList.toggle("is-off", !usable);
    row.querySelector(".only-replace").textContent = t(inFilePart(box.value) ? "backup.part.replaceOnly" : "backup.fx.absent");
    // Code d'une agence seule : pas de ligne « Dossiers » ; un code n'a jamais de sélections.
    row.hidden = Boolean(pendingImport.share && ((box.value === "folders" && !(F[FOLDERS_KEY] || []).length) || box.value === "selections"));
    if (row.hidden) continue;
    const r = usable ? importPartFx(box.value, fx[box.value], add, pick) : { n: 0, text: "" };
    row.querySelector(".detail").textContent = r.text;
    row.classList.toggle("no-change", usable && !r.n);
    const include = usable && box.checked && (box.value !== "settings" || pick.length);
    if (include) { parts.push(box.value); changes += r.n; }
  }
  // Réglages un par un (mode Remplacer, partie « Réglages » cochée).
  const subs = $id("importSettings");
  subs.hidden = add || !inFilePart("settings"); // fichier sans options : rien à détailler
  for (const b of subs.querySelectorAll("input")) {
    const item = fx.settings ? fx.settings.items.find((x) => x.id === b.value) : null;
    b.disabled = add || !settingsOn.checked || !inFile(b.value);
    const row = b.closest(".import-sub");
    row.classList.toggle("is-off", b.disabled);
    row.querySelector(".detail").textContent = !item ? "" : !inFile(b.value) ? t("backup.fx.absent")
      : item.same ? t("backup.fx.unchanged", { v: settingValue(item.id, item.from) })
      : settingValue(item.id, item.from) + " → " + settingValue(item.id, item.to);
  }
  // Carnet de photographes du fichier : il suit le mode. Sans carnet ici, il est installé avec ses réglages. Avec un
  // carnet ici : « Ajouter » ne touche ni au carnet ni à ses réglages d'ici (ses fiches sont ajoutées dans le carnet) ;
  // « Remplacer » prend l'enveloppe et les réglages du fichier. Décoché, rien du carnet ne change.
  const fc = pendingImport.carnet, local = importCurrent[CARNET_KEY];
  const sameCarnet = Boolean(fc && local && local.data === fc.envelope.data);
  const taken = Boolean(fc) && $id("importCarnetPart").checked;
  const setDiff = sameCarnet ? carnetSettingsDiff(fc, importCurrent) : null;
  const carnet = !taken ? null : local === undefined ? "restore" : sameCarnet ? (!add && setDiff ? "replace" : null) : add ? "merge" : "replace";
  const localOff = importCurrent[CARNET_ON_KEY] !== true;
  // Fichier sans aucune autre partie (carnet seul) : pas de parties à choisir ; le mode seulement s'il y a un carnet ici.
  const carnetOnly = carnetOnlyFile();
  $id("importCarnet").hidden = !fc;
  $id("importCarnetSame").hidden = !sameCarnet;
  $id("importCarnetSame").textContent = !sameCarnet ? "" : !setDiff ? t("backup.carnet.sameKept")
    : t("backup.carnet.sameSettings") + (add ? " " + t("backup.carnet.sameReplace") : "");
  $id("importCarnetNew").hidden = carnet !== "restore";
  $id("importCarnetMerge").hidden = carnet !== "merge";
  $id("importCarnetMerge").textContent = carnet === "merge" ? t(localOff ? "backup.carnet.mergeOff" : "backup.carnet.merge") : "";
  const listed = carnet === "restore" || (carnet === "replace" && !sameCarnet) ? carnetSettingsText(fc)
    : carnet === "replace" && carnetSettingsList(setDiff) ? t("backup.carnet.settings", { list: carnetSettingsList(setDiff) }) : "";
  $id("importCarnetSettings").hidden = !listed;
  $id("importCarnetSettings").textContent = listed;
  if (fc) $id("importCarnetNew").textContent = withTilesHost(t("backup.carnet.new"), fc.tiles);
  importConfirm.querySelector(".import-mode").hidden = carnetOnly && local === undefined;
  for (const el of importConfirm.querySelectorAll(".import-parts > legend, #importParts")) el.hidden = carnetOnly;
  if (carnetOnly) $id("importSettings").hidden = true;
  importChoice = { mode, parts, settings: pick, carnet };
  $id("importExport").hidden = add || Boolean(pendingImport.share); // Remplacer : de quoi garder la configuration actuelle
  if (carnet) changes += 1; // le carnet à écrire ou à ajouter compte comme un changement
  // Rien de coché mais un carnet dans le fichier : dire pourquoi il n'est pas pris (déjà le même ici, ou case à cocher).
  // Fichier du carnet seul : la phrase seule ; sinon, ajoutée au message habituel.
  const carnetWhy = !fc || carnet ? "" : sameCarnet && (add || !setDiff) ? t("backup.carnet.same") + (setDiff ? " " + t("backup.carnet.sameReplace") : "") : t("backup.carnet.untaken");
  const nothing = !parts.length && !carnet ? (carnetOnly && carnetWhy ? carnetWhy : [t("backup.nothing"), carnetWhy].filter(Boolean).join(" "))
    : !changes ? t(pendingImport.share ? "share.add.nothing" : add ? "backup.add.nothing" : "backup.replace.nothing") : "";
  const replacing = carnet === "replace" && !sameCarnet; // le carnet d'ici sera écrasé : bouton rouge, et dit
  const ok = $id("importOk");
  if (carnetOnly) {
    // Carnet seul : titre, texte et bouton du carnet.
    const only = carnet === "merge" || (add && local !== undefined) ? "add" : replacing ? "replace" : local !== undefined && sameCarnet ? "settings"
      : local !== undefined ? "replace" : "restore";
    $id("importTitleText").textContent = t({ add: "backup.carnetOnly.addTitle", settings: "backup.carnetOnly.settingsTitle", replace: "backup.carnetOnly.replaceTitle", restore: "backup.carnetOnly.title" }[only]);
    $id("importConfirmText").textContent = nothing || t({ add: localOff ? "backup.carnet.mergeOff" : "backup.carnet.merge", settings: "backup.carnetOnly.settingsText", replace: "backup.carnetOnly.replaceText", restore: "backup.carnetOnly.restoreText" }[only]);
    ok.textContent = t({ add: "backup.carnetOnly.addOk", settings: "backup.carnetOnly.settingsOk", replace: "backup.carnetOnly.replaceOk", restore: "backup.carnetOnly.restoreOk" }[only]);
    if (carnet === "merge") $id("importCarnetMerge").hidden = true; // déjà dit par le texte
  } else {
    $id("importConfirmText").textContent = nothing || (t(pendingImport.share ? "share.add.text" : add ? "backup.add.text" : "backup.replace.text") + (replacing ? " " + t("backup.carnet.willReplace") : ""));
    ok.textContent = t(add ? "backup.add.ok" : "backup.replace.ok");
  }
  ok.className = (add || carnetOnly) && carnet !== "replace" ? "primary" : "danger";
  importConfirm.setAttribute("role", ok.className === "danger" ? "alertdialog" : "dialog");
  ok.disabled = Boolean(nothing);
  ok.hidden = false;
  $id("importCancel").textContent = t("backup.replace.cancel");
  if (pendingImport.share) renderShareView(fx, Boolean(nothing));
}
// Code de partage : ce qu'il contient et ce qui va se passer, en phrases avec les noms ;
// rien à choisir. Rien à ajouter : un seul bouton pour revenir, sans bouton grisé.
function renderShareView(fx, nothing) {
  const info = pendingImport.shareInfo || { folder: null, agencies: [] };
  const n = info.agencies.length;
  $id("importTitleText").textContent = t("share.view.title");
  const has = info.folder ? tn("share.has.folder", n, { name: info.folder, n })
    : n === 1 ? t("share.has.one", { name: info.agencies[0] }) : t("share.has.many", { n });
  const sites = (info.sites || []).map((h) => h.replace(/^www\./, ""));
  $id("importConfirmText").textContent = has + (info.folder || n > 1 ? t("share.list", { names: nameList(info.agencies) }) : "") + "."
    + (sites.length ? " " + t(sites.length === 1 ? "share.site.one" : "share.sites", { sites: sites.join(", ") }) : "");
  const a = fx.agencies || { added: [], taken: [], refused: [], present: 0, full: 0 };
  const refused = a.refused && a.refused.length ? t("share.refused", { names: nameList(a.refused) }) : "";
  const f = fx.folders || { added: 0, present: 0, filed: 0 };
  const will = nothing ? [t("share.add.nothing"), refused] : [refused,
    a.added.length ? t("share.will.add", { n: a.added.length }) + fxNames(a.added) + "." : "",
    f.added && info.folder ? t("share.will.folder", { name: info.folder }) : "",
    f.filed ? t("share.will.filed", { n: f.filed }) : "",
    a.taken.length ? t("backup.added.taken", { n: a.taken.length }) + fxNames(a.taken) + "." : "",
    a.present ? t(a.present === 1 ? "share.will.present.one" : "share.will.present", { n: a.present }) : "",
    a.full ? t("backup.added.full", { n: a.full, max: MAX_CUSTOM }) : "",
  ];
  $id("shareEffects").textContent = will.filter(Boolean).join(" ");
  $id("importOk").hidden = nothing;
  $id("importCancel").textContent = t(!nothing ? "backup.replace.cancel" : importOrigin === "editor" ? "share.backToList" : "share.close");
}
async function showImportConfirm(result, { focus = true } = {}) {
  pendingImport = result;
  importCurrent = await chrome.storage.local.get(null);
  if (pendingImport !== result) return; // un autre fichier choisi entre-temps
  const s = result.summary;
  // Code de partage : toujours « Ajouter » (rien n'est retiré ni modifié chez l'utilisateur).
  // Nouveau fichier : toujours « Ajouter » d'abord (le mode sans risque) ; un changement de langue garde le choix.
  const safe = { mode: "add", parts: IMPORT_ADD_DEFAULT, settings: IMPORT_SETTINGS };
  const previous = result.share || !importChoice || (focus && importChoice.mode !== "add") ? safe : importChoice;
  importConfirm.classList.toggle("share-mode", Boolean(result.share));
  for (const r of importConfirm.querySelectorAll('input[name="importMode"]')) r.checked = r.value === previous.mode;
  const checkbox = (value, checked, onChange) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = value;
    box.checked = checked;
    box.dataset.wanted = String(checked);
    box.addEventListener("change", onChange);
    return box;
  };
  const row = (cls, box, label) => {
    const el = document.createElement("label");
    el.className = cls;
    const text = document.createElement("span");
    const name = document.createElement("strong");
    name.textContent = label;
    const detail = document.createElement("span");
    detail.className = "help detail";
    const off = document.createElement("span");
    off.className = "help only-replace";
    off.textContent = t("backup.part.replaceOnly");
    text.append(name, " ", detail, off);
    el.append(box, text);
    return el;
  };
  const labels = Object.fromEntries(IMPORT_PARTS.map((p) => [p, t("backup.part." + p)]));
  // Cases de chaque mode : celles du choix précédent ; sinon, en Ajouter, agences et
  // dossiers (pas les sélections) ; en Remplacer, tout.
  const partBox = (id) => {
    const box = checkbox(id, false, renderImportChoice);
    box.dataset.add = String(previous.mode === "add" ? previous.parts.includes(id) : IMPORT_ADD_DEFAULT.includes(id));
    box.dataset.replace = String(previous.mode === "replace" ? previous.parts.includes(id) : true);
    return box;
  };
  const subs = $id("importSettings"); // détail des options : juste sous « Options »
  $id("importParts").replaceChildren(...IMPORT_PARTS.map((id) => row("import-part", partBox(id), labels[id])));
  $id("importParts").querySelector('.import-part input[value="settings"]').closest(".import-part").after(subs);
  subs.replaceChildren(...IMPORT_SETTINGS.map((id) =>
    row("import-sub", checkbox(id, previous.settings.includes(id), renderImportChoice), settingLabel(id))));
  if (focus) {
    // La case du carnet : cochée sans carnet ici, ou si c'est le même ; avec un autre carnet ici, rien ne bouge
    // tant qu'on ne la coche pas.
    const here = importCurrent[CARNET_KEY];
    $id("importCarnetPart").checked = Boolean(result.carnet && (here === undefined || here.data === result.carnet.envelope.data));
  }
  renderImportChoice();
  const notes = [s.carnetBig ? t("backup.carnet.big") : "", s.carnetBad ? t("backup.carnet.bad") : "", s.skipped ? t("backup.skipped", { n: s.skipped }) : "", s.unknown ? t("backup.unknown", { n: s.unknown }) : "", s.newer ? t("backup.newer") : ""].filter(Boolean).join(" ");
  $id("importNotes").textContent = notes;
  $id("importNotes").hidden = !notes;
  importConfirm.hidden = false;
  // Depuis les options : la boîte seule, en haut de la vue (le reste revient après).
  settingsView.classList.toggle("importing", settingsView.contains(importConfirm));
  if (!focus) return; // simple retraduction (changement de langue)
  $id("importExportMsg").textContent = "";
  if (settingsView.classList.contains("importing")) window.scrollTo(0, 0);
  else importConfirm.scrollIntoView({ block: "nearest" });
  // Le choix sans risque d'abord : « Ajouter » pour un code (rien n'est retiré), sinon Annuler.
  (result.share && !$id("importOk").hidden ? $id("importOk") : $id("importCancel")).focus();
}
for (const r of importConfirm.querySelectorAll('input[name="importMode"]')) r.addEventListener("change", renderImportChoice);
$id("importCarnetPart").addEventListener("change", renderImportChoice);
$id("importExport").addEventListener("click", () => exportAllFirst($id("importExportMsg")));
// La boîte vit dans les options ; pour un code collé dans l'éditeur, elle y est déplacée le temps du choix.
const importHome = { parent: importConfirm.parentElement, next: importConfirm.nextSibling };
let importOrigin = "settings"; // "settings" | "editor"
function hideImportConfirm() {
  pendingImport = null;
  importChoice = null;
  showCarnetStep(false);
  importConfirm.hidden = true;
  importConfirm.classList.remove("share-mode");
  settingsView.classList.remove("importing");
  if (editorView.classList.contains("share-code")) { editorView.classList.remove("share-code"); ed.title.textContent = t("ed.addTitle"); }
  importFile.value = ""; // le même fichier pourra être choisi à nouveau
  importHome.parent.insertBefore(importConfirm, importHome.next);
  importOrigin = "settings";
}
const importReturnFocus = () => (importOrigin === "editor" ? ed.detUrl : pendingImport && pendingImport.share ? $id("shareCodeInput") : $id("importBtn"));
// Code collé dans l'écran d'ajout : on vient de la liste, on y retourne.
const leavingShareScreen = () => importOrigin === "editor" && pendingImport && pendingImport.share;
$id("importCancel").addEventListener("click", () => {
  if (leavingShareScreen()) { hideImportConfirm(); leaveEditor(); return; }
  const back = importReturnFocus(); hideImportConfirm(); back.focus();
});
importConfirm.addEventListener("keydown", (e) => { // Échap : annule l'import (sans quitter les options)
  if (e.key !== "Escape") return;
  e.preventDefault();
  if (leavingShareScreen()) { e.stopPropagation(); hideImportConfirm(); leaveEditor(); return; }
  const back = importReturnFocus();
  hideImportConfirm();
  back.focus();
});

/* Code de partage collé : dans « + Ajouter une agence » (champ de la page de
   résultats) ou dans les options. La boîte d'import s'ouvre sous le champ. */
async function checkShareCode(field, origin) {
  if (origin === "settings" && CARNET_CODE_HINT_RE.test(field.value)) { await passCarnetCode(field); return true; }
  if (origin === "settings" && /tabulapix-(redaction|admin):/i.test(field.value)) { await passInviteCode(field); return true; }
  if (!SHARE_HINT_RE.test(field.value)) return false;
  const msgEl = origin === "editor" ? ed.detectMsg : backupMsg;
  if (origin === "editor" && draft && draft.editing) { flash(t("share.err.editing"), msgEl, "err"); return true; }
  const result = (await parseShareCode(field.value)) || { error: "share.err.broken" }; // trop court ou tronqué
  if (result.error) { flash(t(result.error), msgEl, "err"); return true; }
  msgEl.textContent = "";
  field.value = "";
  hideImportConfirm(); // une boîte précédente laissée ouverte
  importOrigin = origin;
  field.closest(".field").after(importConfirm);
  if (origin === "editor") { editorView.classList.add("share-code"); ed.title.textContent = t("share.view.title"); }
  await showImportConfirm(result);
  return true;
}
// Code d'invitation de rédaction (ou code d'admin) collé dans « Coller un code de partage » : l'état de cet ordinateur
// décide. Pas relié, pas admin : le code est porté dans l'encart « Configuration de la rédaction » (case cochée, étape
// du code), qui le reconnaît ; une ligne dit où il est allé. Ailleurs, rien n'est porté ni ouvert, le champ est vidé et
// une ligne dit la situation : ordinateur d'admin (le code de sa rédaction : rien à faire ; d'une autre : « Ne plus
// administrer sur cet ordinateur… » d'abord, avec un lien vers Équipe), admin retiré (« Recevoir dans les Options »),
// nouvel admin en attente (la page Rédaction demandera le code), poste relié (la même rédaction : rien à faire ; une
// autre : « Délier » d'abord). Code d'admin : le sien (à envoyer), celui d'un autre (Équipe › Ajouter un admin, chez
// un admin), ou « pas ici ».
async function passInviteCode(field) {
  const text = field.value;
  field.value = "";
  hideImportConfirm();
  const say = (key, vars, kind) => { backupMsg.className = "status" + (kind ? " " + kind : ""); flash(t(key, vars), backupMsg, kind); };
  // Une ligne qui reste, avec un lien vers la page Rédaction (le texte entre guillemets, comme à l'export).
  const sayGo = (key, vars, goKey, hash) => {
    const [before, after = ""] = t(key, { ...vars, button: "\u0000" }).split("\u0000");
    const go = document.createElement("button");
    go.type = "button";
    go.className = "link inline";
    go.textContent = t(goKey);
    go.addEventListener("click", () => openExtensionTab("redaction.html" + hash).catch((e) => console.error("Page Rédaction :", e)));
    holdError(backupMsg, before + after);
    backupMsg.replaceChildren(before, go, after);
  };
  const st = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_TRUST_KEY, REDACTION_ADMIN_KEY]);
  const admin = st[REDACTION_ADMIN_KEY] && typeof st[REDACTION_ADMIN_KEY] === "object" ? st[REDACTION_ADMIN_KEY] : null;
  const trust = st[REDACTION_TRUST_KEY] && typeof st[REDACTION_TRUST_KEY] === "object" ? st[REDACTION_TRUST_KEY] : null;
  const adminName = admin && admin.newsroom ? admin.newsroom.name || admin.newsroom.id : "";
  const canAdd = admin && !admin.joining && !admin.removedAt; // peut ajouter un admin d'ici
  if (/tabulapix-admin:/i.test(text)) {
    const pub = (text.match(/tabulapix-admin:(?:\d+:)?([A-Za-z0-9+/]{43}=)/i) || [])[1];
    if (admin && pub && pub === admin.myPub) return say("redaction.code.adminMine", {}, "");
    if (canAdd) return sayGo("redaction.code.adminAdd", {}, "redaction.code.adminAddGo", "#equipe");
    return say("redaction.code.adminHere", {}, "err");
  }
  const code = redactionInviteDecode(text);
  const codeName = code.ok ? code.invite.newsroom.name || code.invite.newsroom.id : "";
  if (admin) {
    if (admin.removedAt) return sayGo("redaction.code.removed", { name: adminName }, "redaction.code.removedGo", "#partage");
    if (admin.joining) return say("redaction.code.joining", {}, "");
    if (!code.ok) return say("opt.redaction.code.bad", {}, "err");
    if (code.invite.newsroom.id === admin.newsroom.id) return say("redaction.code.adminOwn", { name: adminName }, "");
    return sayGo("redaction.code.adminOther", { name: adminName }, "redaction.code.adminOtherGo", "#equipe");
  }
  if (trust) {
    if (!code.ok) return say("opt.redaction.code.bad", {}, "err");
    if (code.invite.newsroom.id === trust.newsroomId) return say("redaction.code.linkedSame", { name: trust.name }, "");
    return say("redaction.code.linkedOther", { name: trust.name, code: codeName }, "err");
  }
  if (st[REDACTION_ON_KEY] !== true) await chrome.storage.local.set({ [REDACTION_ON_KEY]: true });
  await renderRedaction();
  redactionCode.value = text;
  redactionCode.dispatchEvent(new Event("input"));
  say("redaction.code.movedHere", {}, "ok");
  redactionOn.scrollIntoView({ block: "start" });
  (redactionInvite ? document.getElementById("redactionPick") : redactionCode).focus();
}
// Code de fiches collé dans les Options : passé au carnet (mémoire de session), qui ouvre l'aperçu de l'import.
async function passCarnetCode(field) {
  const found = field.value.match(CARNET_CODE_RE);
  field.value = "";
  hideImportConfirm();
  const refuse = (key) => { backupMsg.className = "status err"; flash(t(key), backupMsg, "err"); };
  if (!found) return refuse("carnet.code.broken");
  if ((await chrome.storage.local.get(CARNET_ON_KEY))[CARNET_ON_KEY] !== true) return refuse("carnet.code.optOff");
  backupMsg.textContent = "";
  await chrome.storage.session.set({ [CARNET_PENDING_KEY]: { code: found[0], at: Date.now() } });
  await openCarnetPage();
}
ed.detUrl.addEventListener("input", () => checkShareCode(ed.detUrl, "editor"));
// Un code collé par erreur dans « Mots-clés cherchés » est reconnu aussi.
ed.detQ.addEventListener("input", () => {
  if (!SHARE_HINT_RE.test(ed.detQ.value)) return;
  ed.detUrl.value = ed.detQ.value;
  ed.detQ.value = "";
  checkShareCode(ed.detUrl, "editor");
});
// Code de partage collé dans les mots-clés : on le passe à « + Ajouter une agence ».
// La confirmation de la recherche précédente s'efface dès qu'on tape la suivante.
input.addEventListener("input", () => {
  clearSweepMsg();
  if (msg.classList.contains("err")) { msg.classList.remove("err"); msg.textContent = ""; } // on corrige : l'erreur s'en va
  hideTabGroupsOffer();
});
// Cocher ou décocher une agence (ou un dossier) corrige aussi « Cochez au moins une agence ».
list.addEventListener("change", (e) => {
  if (!e.target.matches("input[type=checkbox]")) return;
  if (msg.classList.contains("err")) clearSweepMsg();
  cancelBulkUndo(); // une case touchée à la main : la nouvelle situation est gardée
});

// Consigne clavier (Alt + ↑ / ↓) annoncée une seule fois, au premier focus d'une case
// de la liste : liée à chaque case, elle était relue sur toutes.
let kbdHintSaid = false;
list.addEventListener("focusin", (e) => {
  if (kbdHintSaid || !e.target.matches?.("input.agency-box, input.folder-box")) return;
  kbdHintSaid = true;
  announce(t("main.organize.kbd"));
});
// Parcourir la liste au clavier : ↑ / ↓ d'une case à l'autre (agences et dossiers visibles),
// Début / Fin, ← / → pour replier ou déplier un dossier (← depuis une agence : son dossier).
// Espace coche, comme partout ; Alt + ↑ / ↓ déplace (géré par chaque case).
list.addEventListener("keydown", (e) => {
  const box = e.target;
  if (e.altKey || e.ctrlKey || e.metaKey || !box.matches?.("input.agency-box, input.folder-box")) return;
  const boxes = () => [...list.querySelectorAll("input.agency-box, input.folder-box")].filter((b) => !b.disabled && b.getClientRects().length);
  const go = (b) => { if (b) { e.preventDefault(); b.focus(); } };
  const all = boxes(), i = all.indexOf(box);
  if (e.key === "ArrowDown") go(all[i + 1]);
  else if (e.key === "ArrowUp") go(all[i - 1]);
  else if (e.key === "Home") go(all[0]);
  else if (e.key === "End") go(all[all.length - 1]);
  else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    const rtl = getComputedStyle(list).direction === "rtl";
    const closing = (e.key === "ArrowLeft") !== rtl;
    const group = box.closest("li.group");
    if (box.matches(".folder-box")) {
      if (group.classList.contains("collapsed") === closing) return;
      e.preventDefault();
      setCollapsed(group, closing);
    } else if (closing && group && !group.classList.contains("root")) {
      go(group.querySelector(":scope > .group-head input.folder-box"));
    }
  }
});

// Code collé dans le champ des mots-clés, dans l'écran d'ajout ou dans les options ;
// confirmation de l'import ; autorisations ; configuration d'usine.
// Code de fiches du carnet de photographes collé ici : pas de recherche ; il s'importe dans le carnet.
const carnetCodeNote = $id("carnetCodeNote");
function hideCarnetCodeNote() { clearTimeout(carnetCodeNote._msgTimer); carnetCodeNote.hidden = true; }
async function showCarnetCodeNote() {
  const on = (await chrome.storage.local.get(CARNET_ON_KEY))[CARNET_ON_KEY] === true;
  $id("carnetCodeText").textContent = t(on ? "carnet.code.inPopup" : "carnet.code.inPopupOff");
  $id("carnetCodeOpen").hidden = !on;
  clearSweepMsg(); hideTabGroupsOffer();
  carnetCodeNote.hidden = false;
  dismissLater(carnetCodeNote, () => { carnetCodeNote.hidden = true; });
}
$id("carnetCodeOpen").addEventListener("click", openCarnetPage);
input.addEventListener("input", () => {
  if (!CARNET_CODE_HINT_RE.test(input.value)) { if (input.value) hideCarnetCodeNote(); return; }
  input.value = "";
  showCarnetCodeNote();
});
input.addEventListener("input", async () => {
  if (organizing || !SHARE_HINT_RE.test(input.value)) return;
  const code = input.value;
  input.value = "";
  await pasteAgencyCode(code);
});
async function pasteAgencyCode(code) {
  await chrome.storage.session.remove(AGENCY_DRAFT_KEY);
  await showEditor();
  ed.detUrl.value = code;
  ed.detUrl.focus();
  checkShareCode(ed.detUrl, "editor");
}
// Code d'agences collé dans le carnet puis « Ouvrir les agences » (AGENCY_PENDING_KEY) : repris ici une fois, comme
// s'il avait été collé dans la recherche ; la clé est retirée avant. Trop vieux ou d'une autre forme : oublié.
let takingAgencyCode = false;
async function takePendingAgencyCode() {
  if (takingAgencyCode) return;
  takingAgencyCode = true;
  try {
    const { [AGENCY_PENDING_KEY]: item } = await chrome.storage.session.get(AGENCY_PENDING_KEY);
    if (item === undefined) return;
    await chrome.storage.session.remove(AGENCY_PENDING_KEY);
    const fresh = item && typeof item.code === "string" && Number.isFinite(item.at) && Date.now() - item.at < CARNET_PENDING_MS;
    if (!fresh || !SHARE_HINT_RE.test(item.code)) return;
    await langReady;
    if (organizing) await setOrganizing(false);
    await pasteAgencyCode(item.code);
  } finally { takingAgencyCode = false; }
}
takePendingAgencyCode();
chrome.storage.session.onChanged.addListener((c) => { if (c[AGENCY_PENDING_KEY] && c[AGENCY_PENDING_KEY].newValue) takePendingAgencyCode(); });
$id("shareCodeInput").addEventListener("input", () => checkShareCode($id("shareCodeInput"), "settings"));
// Remplacer qui écrase le carnet de cet ordinateur (un autre carnet que celui du fichier) : une seconde étape, comme dans
// le carnet — titre à l'icône d'alerte, [Exporter d'abord] [Remplacer le carnet] [Annuler], Annuler sous le focus.
const carnetStep = $id("importCarnetStep");
const replacesCarnet = () => Boolean(importChoice && importChoice.carnet === "replace" && pendingImport && pendingImport.carnet
  && importCurrent[CARNET_KEY] && importCurrent[CARNET_KEY].data !== pendingImport.carnet.envelope.data);
async function showCarnetStep(on) {
  // Seconde étape : décrite par son texte et l'avertissement du poste d'admin ; sinon par le texte de la boîte.
  // Poste d'admin : la clé de rédaction part avec ; dit avant que l'étape paraisse (boîte fermée entre-temps : rien).
  if (on) { await showRedactionLoss($id("importRedactionLoss")).catch(() => {}); if (!pendingImport) return; }
  importConfirm.setAttribute("aria-describedby", on ? "importCarnetStepText importRedactionLoss" : "importConfirmText");
  importConfirm.classList.toggle("carnet-step", on);
  carnetStep.hidden = !on;
  if (!on) { if (pendingImport) renderImportChoice(); return; }
  $id("importTitleText").textContent = t("backup.carnetStep.title");
  importConfirm.setAttribute("role", "alertdialog");
  $id("importCarnetBack").focus(); // le choix sans risque d'abord
}
$id("importOk").addEventListener("click", () => {
  if (replacesCarnet() && carnetStep.hidden) return showCarnetStep(true);
  runImport();
});
$id("importCarnetGo").addEventListener("click", () => runImport());
$id("importCarnetBack").addEventListener("click", () => { showCarnetStep(false); $id("importOk").focus(); });
$id("importCarnetExport").addEventListener("click", () => exportAllFirst($id("importExportMsg")));
async function runImport() {
  if (!pendingImport || !importChoice || (!importChoice.parts.length && !importChoice.carnet)) return;
  const result = pendingImport, choice = importChoice, origin = importOrigin;
  const shownCarnet = importCurrent[CARNET_KEY] && importCurrent[CARNET_KEY].data; // carnet d'ici quand la boîte a été montrée
  hideImportConfirm();
  const current = await chrome.storage.local.get(null);
  const importCurrent0 = current[CARNET_KEY]; // carnet d'ici avant l'import (pour le bilan)
  const sameEnv = Boolean(result.carnet && importCurrent0 && importCurrent0.data === result.carnet.envelope.data);
  // Restauration annoncée sans carnet ici : si un carnet a été créé entre-temps (autre onglet), il est gardé (en
  // « Ajouter », ses fiches sont alors ajoutées dans le carnet). Ce n'est pas tout à fait sans course : chrome.storage
  // n'a pas de « comparer puis écrire » ; un carnet créé entre cette lecture et l'écriture plus bas serait remplacé.
  // L'onglet du carnet, lui, le verrait et se verrouillerait (enveloppe changée sous lui).
  const carnetMode = choice.carnet === "restore" && importCurrent0 !== undefined ? (choice.mode === "add" && !sameEnv ? "merge" : null)
    : choice.carnet === "replace" && (importCurrent0 && importCurrent0.data) !== shownCarnet ? null : choice.carnet; // carnet changé entre-temps : rien
  const merged = mergeConfigImport(current, result, choice);
  // Sites des agences importées qui remplissent un champ : pas de fenêtre de Chrome
  // d'emblée. Elles arrivent cochées, avec la pastille et le bandeau « Autoriser »,
  // comme toute agence à autoriser (la recherche les saute en attendant).
  // Seuls les groupes d'onglets, si le fichier les active, sont demandés tout de suite.

  // Carnet chiffré du fichier (forme vérifiée à la lecture) : écrit tel quel, avec son activation, son serveur de
  // cartes, son délai et son unité. Un onglet du carnet ouvert voit l'enveloppe changer et se verrouille (carnet.js,
  // onChangedElsewhere). En « Ajouter » avec un carnet ici (« merge »), rien du carnet n'est écrit ici.
  const fc = result.carnet;
  const installed = carnetMode === "restore" || carnetMode === "replace";
  const setDiff = carnetMode === "replace" && sameEnv ? carnetSettingsDiff(fc, current) || {} : null; // pour le bilan
  if (installed) {
    merged.storage[CARNET_KEY] = fc.envelope;
    merged.storage[CARNET_ON_KEY] = fc.enabled;
    if (fc.tiles) merged.storage[CARNET_TILES_KEY] = fc.tiles;
    if (fc.lockMinutes != null) merged.storage[CARNET_LOCK_KEY] = fc.lockMinutes;
    if (fc.unit) merged.storage[CARNET_UNIT_KEY] = fc.unit;
    // Le carnet remplacé contenait celui de la rédaction (fiches et clé de lecture, marque redaction de l'enveloppe) :
    // il est perdu ici. La partie Carnet de la version appliquée est proposée de nouveau à la prochaine lecture
    // (carnetLost, popup-redaction.js) ; le code d'invitation sera redemandé si la clé n'est plus en session.
    const trust = current[REDACTION_TRUST_KEY];
    if (importCurrent0 && importCurrent0.redaction === true && !sameEnv && trust && typeof trust === "object") merged.storage[REDACTION_TRUST_KEY] = { ...trust, carnetLost: true };
  }
  // Écriture refusée (stockage de Chrome plein, 10 Mo) : dit, plutôt qu'un import qui n'arrive jamais.
  try {
    await chrome.storage.local.set(merged.storage); // la dernière recherche et le reste sont gardés
  } catch (_) {
    if (origin === "editor") { await leaveEditor(); showMsg(t("backup.err.write"), "err"); return; }
    backupMsg.className = "status err";
    flash(t("backup.err.write"), backupMsg, "err");
    backupMsg.scrollIntoView({ block: "nearest" });
    return;
  }
  // Groupes d'onglets activés par le fichier : demandés seulement une fois l'écriture faite (toujours dans le geste du clic).
  const wantGroups = Boolean(merged.storage[TAB_GROUPS_KEY] && merged.storage[TAB_GROUPS_KEY].enabled);
  const asked = wantGroups ? chrome.permissions.request({ permissions: ["tabGroups"] }).catch(() => false) : Promise.resolve(true);
  if (installed && fc.tiles === null) await chrome.storage.local.remove(CARNET_TILES_KEY);
  if (installed) await chrome.storage.session.remove(CARNET_PENDING_ENV_KEY);
  // Ajout au carnet d'ici : son enveloppe passe par la mémoire de session ; le carnet s'ouvrira plus bas.
  let pendingFailed = false;
  if (carnetMode === "merge") {
    try { await chrome.storage.session.set({ [CARNET_PENDING_ENV_KEY]: fc.envelope }); } catch (_) { pendingFailed = true; }
  }
  const openBookForMerge = carnetMode === "merge" && !pendingFailed && current[CARNET_ON_KEY] === true;
  await chrome.storage.session.remove([AGENCY_DRAFT_KEY, PICK_RESULT_KEY, "fillDraft", "pickSession"]);
  await applyNewAgencyDefaults();

  // Autorisations : on retire celles qui ne servent plus, on liste celles à accorder.
  await releaseUnusedOrigins();
  // Code collé dans l'éditeur : retour à la liste, où les agences arrivées apparaissent.
  if (origin === "editor") {
    await leaveEditor();
    showMsg(addedLines(merged.report).join(" "), "ok"); // 15 s sous le bouton de recherche, puis replié
    return;
  }
  await reloadSettingsView();
  const report = async () => {
    const toAllow = await renderAttention(); // agences cochées dont le site reste à autoriser
    backupMsg.className = "status ok";
    // Résumé écrit après l'import : dans la langue du fichier importé, s'il en change.
    const r = merged.report, s = result.summary;
    const lines = !r.parts.length ? [] : r.mode === "add"
      ? addedLines(r)
      : [t("backup.replaced", { parts: r.parts.map((p) => t("backup.part." + p).toLowerCase()).join(", ") }),
        r.refused.length ? t("backup.added.refused", { names: nameList(r.refused) }) : ""];
    if (setDiff) lines.push(t("backup.carnet.settingsDone", { list: carnetSettingsList(setDiff) }));
    else if (carnetMode === "merge") lines.push(t(pendingFailed ? "backup.carnet.pendingFail" : current[CARNET_ON_KEY] === true ? "backup.carnet.merge" : "backup.carnet.mergeOff"));
    else if (installed) {
      lines.push(withTilesHost(t(carnetMode === "restore" ? "backup.carnet.restored" : "backup.carnet.replaced"), result.carnet.tiles));
      if (!result.carnet.enabled) lines.push(t("backup.carnet.off")); // désactivé dans le fichier : où le rallumer
    } else if (result.carnet && importCurrent0 !== undefined && !sameEnv) lines.push(t("backup.carnet.kept"));
    if (s.carnetBig) lines.push(t("backup.carnet.big"));
    if (s.carnetBad) lines.push(t("backup.carnet.bad"));
    lines.push(s.skipped ? t("backup.skipped", { n: s.skipped }) : "", s.unknown ? t("backup.unknown", { n: s.unknown }) : "", s.newer ? t("backup.newer") : "");
    flash(t("backup.imported") + " " + lines.filter(Boolean).join(" ") + (toAllow ? "\n" + t("backup.needPerm") : ""), backupMsg, "ok");
  };
  await report();
  backupMsg.scrollIntoView({ block: "nearest" }); // le bilan, là où la boîte était
  // Une fois la demande de Chrome acceptée ou refusée : la case des groupes d'onglets
  // (cochée seulement si Chrome l'autorise) et le bilan sont mis à jour.
  // Le carnet s'ouvre après la réponse à Chrome : un nouvel onglet fermerait sa demande.
  asked.then(async () => {
    await renderTabGroups(); await report();
    if (openBookForMerge) await openCarnetTab().catch(() => flash(t("carnet.openError"), backupMsg, "err"));
  });
}

// Les autorisations doivent être demandées directement depuis un clic.
authorizeBtn.addEventListener("click", () => {
  chrome.permissions.request({ origins: missingOrigins }).then(async (granted) => {
    await renderAttention(); // accordé : le bloc disparaît
    if (!granted) document.getElementById("attentionText").textContent += " " + t("backup.authRefused");
  }).catch(() => {});
});

// Configuration d'usine : d'abord ce qui sera effacé (avec de quoi exporter avant),
// puis tout est effacé, y compris les autorisations de sites et le carnet de photographes.
const factoryBox = $id("factoryConfirm");
function closeFactory() {
  factoryBox.hidden = true;
  $id("factoryBtn").hidden = false;
  $id("factoryBtn").focus();
}
$id("factoryBtn").addEventListener("click", async () => {
  hideExportBox();
  const st = await chrome.storage.local.get(null);
  const count = (k) => (Array.isArray(st[k]) ? st[k].length : st[k] && typeof st[k] === "object" ? Object.keys(st[k]).length : 0);
  // Agences venues de la rédaction (liaison) : comptées à part dans les agences ajoutées.
  const teamIds = new Set((st.redactionBase && Array.isArray(st.redactionBase.agencies) ? st.redactionBase.agencies : []).map((a) => a && a.id));
  const fromTeam = Array.isArray(st[CUSTOM_KEY]) && st.redactionTrust ? st[CUSTOM_KEY].filter((a) => a && teamIds.has(a.id)).length : 0;
  const items = [[CUSTOM_KEY, "factory.fx.custom"], [OVERRIDES_KEY, "factory.fx.edited"], [REMOVED_KEY, "factory.fx.removed"], [SELECTIONS_KEY, "factory.fx.selections"]]
    .filter(([k]) => count(k)).map(([k, key]) => (k === CUSTOM_KEY && fromTeam ? t("factory.fx.customTeam", { n: count(k), k: fromTeam }) : t(key, { n: count(k) })));
  const perms = (await optionalOriginsGranted()).length;
  if (perms) items.push(t("factory.fx.perms", { n: perms }));
  // Le carnet de photographes part aussi (enveloppe chiffrée, activation, serveur de cartes).
  const tilesPerm = await chrome.permissions.contains({ origins: [CARNET_TILES_ORIGIN] }).catch(() => false);
  if (st[CARNET_KEY] !== undefined || st[CARNET_ON_KEY] !== undefined || st[CARNET_TILES_KEY] !== undefined || tilesPerm) items.push(t(tilesPerm ? "factory.fx.carnetAccess" : "factory.fx.carnet"));
  // Liaison à la rédaction (iconographe) : elle part aussi ; le code d'invitation sera à coller de nouveau.
  if (st.redactionTrust && typeof st.redactionTrust === "object") items.push(t("factory.fx.redaction", { name: st.redactionTrust.name || st.redactionTrust.newsroomId }));
  items.push(t("factory.fx.always"));
  $id("factoryList").replaceChildren(...items.map((text) => { const li = document.createElement("li"); li.textContent = text; return li; }));
  $id("factoryMsg").textContent = "";
  // Un carnet existe : il part avec le reste, sans retour possible ; le mot à taper d'abord.
  const withCarnet = st[CARNET_KEY] !== undefined;
  $id("factoryWordLine").hidden = !withCarnet;
  if (withCarnet) armEraseWord($id("factoryWordLabel"), $id("factoryWord"), $id("factoryOk"));
  else $id("factoryOk").disabled = false;
  // Poste d'admin de la rédaction : sa clé de rédaction part aussi, avec de quoi la sauvegarder d'abord.
  await showRedactionLoss($id("factoryLoss"));
  $id("factoryBtn").hidden = true;
  factoryBox.hidden = false;
  factoryBox.scrollIntoView({ block: "nearest" });
  $id("factoryCancel").focus(); // le choix sans risque d'abord
});
$id("factoryCancel").addEventListener("click", closeFactory);
factoryBox.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closeFactory(); } });
$id("factoryExport").addEventListener("click", () => exportAllFirst($id("factoryMsg")));
$id("factoryOk").addEventListener("click", async () => {
  // Un carnet créé depuis l'ouverture de la boîte (autre onglet) : le mot est demandé avant d'effacer.
  if ($id("factoryWordLine").hidden && (await chrome.storage.local.get(CARNET_KEY))[CARNET_KEY] !== undefined) {
    $id("factoryWordLine").hidden = false;
    armEraseWord($id("factoryWordLabel"), $id("factoryWord"), $id("factoryOk"));
    $id("factoryWord").focus();
    return;
  }
  if (!$id("factoryWordLine").hidden && !eraseWordMatches($id("factoryWord").value)) return;
  for (const origin of await optionalOriginsGranted()) {
    try { await chrome.permissions.remove({ origins: [origin] }); } catch (_) { /* déjà retirée */ }
  }
  // Autorisation du serveur de tuiles du carnet (comptée avec le carnet, pas avec les sites).
  try { await chrome.permissions.remove({ origins: [CARNET_TILES_ORIGIN] }); } catch (_) { /* pas accordée */ }
  // Fichier de rédaction : descripteurs oubliés (lecture et publication) ; ses clés partent avec le reste du stockage.
  await RedactionFile.forget("read");
  await RedactionFile.forget("write");
  await chrome.storage.local.clear();
  await chrome.storage.session.clear();
  location.hash = "";
  location.reload();
});

// Après un import : langue, réglages et listes refaits.
async function reloadSettingsView() {
  langSelect.value = await loadLang();
  applyI18n(); renderVersion();
  cachedOptions = await loadOptions();
  renderOptionFields(cachedOptions);
  resetEditor();
  await renderRemoved();
  await renderTabGroups(); // option des groupes d'onglets : celle du fichier importé
}
