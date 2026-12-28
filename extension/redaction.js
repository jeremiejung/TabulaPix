/* ---------- Page Rédaction (côté admin) ----------
   Ouverte par « Je publie la configuration de ma rédaction… » (Options, case « Configuration de la rédaction » cochée).
   Case décochée : la page ne propose rien et ne lit aucun fichier.
   redactionAdmin : { newsroom: { id, name }, keys: [{ pub, label, addedAt, … }] (chaîne de redaction-format.js ; une
     clé ajoutée ici porte pending: true jusqu'à la publication qui l'endosse ; une clé retirée garde son entrée avec
     revokedAt), myPub, privSealed (sealCarnet({ priv: base64 pkcs8 }, phrase d'admin)), lastPublished (dernière
     version publiée depuis ce poste, 0 sinon), lastPublishedAt, carnetSealed? (carnet de la rédaction, voir plus bas),
     readSalt? (sel de la phrase de lecture, en clair comme dans le fichier publié : dit seulement qu'elle est choisie),
     joining? (clé créée par « Je rejoins une rédaction qui publie déjà » : rien à publier avant une reprise),
     backupAt? (sauvegarde de la clé téléchargée, ou clé restaurée : sinon « Clé non sauvegardée » reste affiché),
     publishedConfig? (parties de la configuration de la dernière version publiée ou reprise : { settings, agencies, … },
     pour compter les changements à publier), bookChanges? ({ added, changed, removed } : fiches changées depuis, un
     compte seulement, pour la ligne d'édition carnet fermé) }. Une clé retirée pas encore publiée porte aussi revoking.
   Carnet de la rédaction : carnetSealed = enveloppe du carnet (AES-GCM, clé tirée de la phrase d'admin par Argon2id),
     contenu { people: [{ id (rid stable), rev (monte à chaque modification), created, modified, from (provenance),
     …champs de Carnet.normalize }], read?: { salt, kdf, keyRaw } (clé tirée de la phrase de lecture), dismissed?:
     ["ridA\nridB"] (paires écartées des doublons), published?: { rid: rev } (fiches de la dernière version publiée ou
     reprise) }. Ouvert par la phrase d'admin le temps de la visite (book), jamais en
     clair dans le stockage. Publié chiffré par la clé de lecture, même sel tant que la phrase ne change pas (les postes
     gardent la clé) : payload.carnet = { people: [{ id, rev, created, modified, …champs }] } (sans la provenance).
   Mon code d'admin : « tabulapix-admin:<clé publique>:<libellé encodé> », collé chez un autre admin (Ajouter un admin).
   Reprendre depuis le fichier publié : la clé de ce poste doit être dans la chaîne du fichier ; reprend la rédaction,
     la chaîne de clés, la version, et le carnet (rid et rev compris) avec la phrase de lecture ; ce que ce poste n'a
     pas encore publié (clés ajoutées ou retirées, fiches du carnet : takenKeys, takenBook) est gardé.
   Phrase d'admin : demandée une fois par visite, gardée en mémoire de la page seulement (adminPass, jamais sur le disque
   ni dans chrome.storage) tant que l'onglet reste ouvert ; « Verrouiller » l'oublie. Le carnet de la rédaction s'ouvre
   avec elle, et Publier… comme la reprise s'en servent sans la redemander.
   La clé privée n'existe en clair qu'en mémoire, le temps de signer. Sauvegarde de clé : tabulapix-cle-redaction.json
   = { kind: "tabulapix-redaction-key", newsroom, pub, privSealed }, téléchargée (jamais par saveAs, qui retiendrait le
   fichier comme celui de la publication).
   Publier… : relit le fichier en place (RedactionFile.readWritten) ; une version plus récente que lastPublished arrête
   tout. Sans accès direct au lecteur (pas de showOpenFilePicker), l'admin choisit à la main le fichier publié
   actuellement pour cette vérification, ou passe l'étape (première publication). Il en va de même avec l'API quand
   l'emplacement est inconnu : le fichier choisi (pickWrite) devient le fichier publié ; le sélecteur d'enregistrement
   (pickSave, qui vide un fichier existant) ne sert qu'après « Première publication ». Puis le résumé des changements
   (redactionCountText contre la configuration en place) et la phrase d'admin. À la confirmation, dans le geste du clic
   et avant le calcul de la clé : l'emplacement la première fois (pickSave), sinon l'autorisation d'écrire (askWrite) ;
   ensuite clé déchiffrée, fichier en place relu une seconde fois, version = max(lastPublished, en place) + 1,
   signature, puis write (téléchargement par saveAs sans showSaveFilePicker). Le payload ne porte que la configuration
   des parties cochées (buildConfigExport, jamais la dernière recherche ni le carnet personnel). */
const REDACTION_ADMIN_KEY = "redactionAdmin", REDACTION_ENABLED_KEY = "redactionEnabled";
const REDACTION_KEY_KIND = "tabulapix-redaction-key", REDACTION_KEY_FILE = "tabulapix-cle-redaction.json";
const REDACTION_FILE_NAME = "tabulapix-redaction.tabulapix";
const $ = (id) => document.getElementById(id);
let adminBusy = false;
let adminPending = null; // Publier… ouvert : { config, parts, manual, inPlace (une fois le résumé affiché ; first : emplacement à choisir par pickSave) }
let restoreFile = null; // sauvegarde de clé choisie, en attente de la phrase
let adminPass = null; // phrase d'admin de la visite (mémoire de la page seulement)
let justCreated = false; // clé créée dans cette visite : « Clé et admins » ouvert tant qu'elle n'est pas sauvegardée
let lastConfig = null; // configuration de ce TabulaPix, lue par renderParts (comptes de la ligne d'édition)
let conflictText = null; // fichier en place plus récent, lu par Publier… : « Reprendre cette version… » le reprend

const adminGet = async () => (await chrome.storage.local.get(REDACTION_ADMIN_KEY))[REDACTION_ADMIN_KEY] || null;
// Écritures de redactionAdmin depuis cette page : l'une après l'autre (carnet enregistré à chaque modification,
// publication, clés, reprise), chacune à partir de l'état enregistré. fn(état) rend le nouvel état, ou null (rien).
let adminChain = Promise.resolve();
function adminQueue(fn) {
  const run = adminChain.then(fn);
  adminChain = run.catch(() => {});
  return run;
}
const adminUpdate = (fn) => adminQueue(async () => {
  const cur = await adminGet();
  if (!cur) return null;
  const next = await fn(cur);
  if (next) await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: next });
  return next;
});
const adminSay = (el, text, kind) => showStatus(el, text, kind);
const adminLongDate = (v) => {
  const d = new Date(v);
  return isNaN(d) ? "" : d.toLocaleDateString(LANG === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long" });
};

// Un clic à la fois : les boutons de la page sont désactivés pendant le travail. Une exception est notée dans la console
// et dite sans détail (message propre à chaque écran).
async function adminRun(msgEl, failKey, task) {
  if (adminBusy) return;
  adminBusy = true;
  const buttons = [...document.querySelectorAll("main button")];
  buttons.forEach((b) => { b.disabled = true; });
  try { await task(); } catch (e) { console.error("Page Rédaction :", e); adminSay(msgEl, t(failKey), "err"); }
  finally { adminBusy = false; buttons.forEach((b) => { b.disabled = false; }); }
}

/* ---------- Affichage ---------- */
async function render() {
  const d = await chrome.storage.local.get([REDACTION_ENABLED_KEY, REDACTION_ADMIN_KEY]);
  const on = d[REDACTION_ENABLED_KEY] === true, admin = d[REDACTION_ADMIN_KEY] || null;
  $("offView").hidden = on;
  $("createView").hidden = !on || Boolean(admin);
  $("adminView").hidden = !on || !admin;
  if (!on || !admin) { closePublish(); closeTake(); if (!admin) forgetPass(); renderLock(); return; }
  const joining = Boolean(admin.joining);
  $("nrTitle").textContent = joining ? t("admin.join.title") : admin.newsroom.name;
  $("edNormal").hidden = joining;
  $("edJoin").hidden = !joining;
  $("configSec").hidden = joining;
  $("bookSec").hidden = joining;
  $("keyFp").textContent = await redactionFingerprint(admin.myPub);
  $("joinCode").textContent = myCodeOf(admin);
  if (justCreated && !admin.backupAt) $("keySec").open = true;
  await renderAdmins(admin);
  renderBookView(admin);
  renderLock();
  await renderParts();
}

const shortDate = (v) => {
  const d = new Date(v);
  return isNaN(d) ? "" : d.toLocaleDateString(LANG === "fr" ? "fr-FR" : "en-GB", { day: "2-digit", month: "2-digit" });
};
// Partie changée depuis la dernière version publiée : le même calcul que le résumé (redactionCountText).
const partChanged = (part, base, next) => redactionCountText(part, base === undefined ? null : base, next) !== t("redaction.apply.none");
// Fiches du carnet de la rédaction changées depuis la dernière version publiée (ou reprise) : carnet ouvert, le
// calcul ; fermé, le compte gardé à la dernière écriture.
function bookCounts(admin) {
  if (book && book.myPub === admin.myPub) return bookChanges(book, admin);
  return admin.bookChanges && typeof admin.bookChanges === "object" ? admin.bookChanges : null;
}
// Changements à publier : parties cochées de la configuration qui diffèrent de la dernière version, plus les fiches
// ajoutées, modifiées ou retirées. null si on ne sait pas (rien de gardé de la dernière version).
function pendingCount(admin) {
  const parts = checkedParts();
  let n = 0, known = false;
  const snap = admin.publishedConfig && typeof admin.publishedConfig === "object" ? admin.publishedConfig : null;
  if (snap && lastConfig) {
    known = true;
    for (const part of parts) if (part !== "carnet" && partChanged(part, snap[part], lastConfig[part])) n++;
  }
  if (parts.includes("carnet")) {
    const c = bookCounts(admin);
    if (c) { known = true; n += (c.added || 0) + (c.changed || 0) + (c.removed || 0); }
  }
  return known ? n : null;
}
// Ligne d'édition : « Version N publiée le JJ/MM · K changements à publier », ou « Pas encore publiée » ; le rappel de
// sauvegarde de la clé.
function renderEdition(admin) {
  if (!admin) return;
  let text = t("admin.ed.never");
  if (Number(admin.lastPublished) > 0) {
    text = t("admin.ed.published", { n: admin.lastPublished, date: shortDate(admin.lastPublishedAt) });
    const k = pendingCount(admin);
    if (k !== null) text += " · " + (k ? tn("admin.ed.pending", k, { n: k }) : t("admin.ed.upToDate"));
  }
  $("pubState").textContent = text;
  $("keyUnsaved").hidden = Boolean(admin.backupAt);
}
const refreshEdition = () => adminGet().then(renderEdition).catch(() => {});

// Ce que contient une partie d'une configuration (page et fichier repris) : « 12 agences »…
function partDetail(part, c) {
  const n = (list) => (Array.isArray(list) ? list.length : 0);
  if (part === "settings") return t("admin.config.count.settings");
  if (part === "carnet") return book ? tn("admin.config.count.carnet", book.people.length, { n: book.people.length }) : t("redaction.apply.carnet");
  return tn("admin.config.count." + part, n(c[part]), { n: n(c[part]) });
}

// Parties de la configuration, avec ce qui partira ; le choix fait dans la page reste le temps de la page. Une partie
// vide (0 dossier) est décochée tant que la personne n'y a pas touché. La partie Carnet de la rédaction existe dès que
// le carnet a des fiches enregistrées.
const partChoice = new Map();
async function renderParts() {
  const box = $("partList");
  const c = await buildConfigExport([...EXPORT_PARTS]);
  lastConfig = c;
  const admin = await adminGet();
  const parts = admin && admin.carnetSealed ? [...EXPORT_PARTS, "carnet"] : [...EXPORT_PARTS];
  box.replaceChildren(...parts.map((part) => {
    const row = document.createElement("label");
    row.className = "import-part";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = part;
    input.checked = partChoice.has(part) ? partChoice.get(part) : !(Array.isArray(c[part]) && !c[part].length);
    input.addEventListener("change", () => { partChoice.set(part, input.checked); closePublish(); refreshEdition(); }); // le résumé ouvert ne vaut plus
    const name = document.createElement("strong");
    name.textContent = t(part === "carnet" ? "admin.book.title" : "redaction.apply.part." + part);
    const help = document.createElement("span");
    help.className = "help small";
    help.textContent = partDetail(part, c);
    const text = document.createElement("span");
    text.append(name, " ", help);
    row.append(input, " ", text);
    return row;
  }));
  renderEdition(admin);
}

/* ---------- Phrase d'admin de la visite ---------- */
// Gardée en mémoire de la page seulement ; le bouton « Verrouiller » du bandeau n'apparaît que lorsqu'elle l'est.
function renderLock() { document.body.classList.toggle("locked", !adminPass); }
function forgetPass() { adminPass = null; renderLock(); }
// Phrase vérifiée (création, restauration, carnet, publication, reprise) : gardée pour la visite, le carnet de la
// rédaction s'ouvre avec elle (s : session déjà calculée par bookSession, sinon calculée ici).
async function unlock(pass, s = null) {
  const admin = await adminGet();
  if (!admin) return;
  if (!book || book.myPub !== admin.myPub) openBook(admin, s || await bookSession(admin, pass));
  adminPass = pass;
  renderBookView(admin);
  renderLock();
  await renderParts();
}
$("lockNow").addEventListener("click", () => {
  if (adminBusy) return;
  forgetPass();
  closeBook();
  closePublish();
  closeTake();
  $("pubMsg").textContent = "";
  render().then(() => { if (!$("bookSec").hidden) $("bookPass").focus(); }).catch(() => {});
});

/* ---------- Créer la clé ---------- */
// D'abord le choix : « Ma rédaction ne publie pas encore » (nom de la rédaction, clé, première publication) ou « Je
// rejoins une rédaction qui publie déjà » (ma clé seule, sans nom : son code part chez un admin, puis la reprise).
let createMode = "new";
function showCreateForm(mode) {
  createMode = mode;
  const join = mode === "join";
  $("createChoice").hidden = true;
  $("createForm").hidden = false;
  $("nrNameRow").hidden = join;
  $("createFormTitle").textContent = t(join ? "admin.join.formTitle" : "admin.create.title");
  $("createFormHelp").textContent = t(join ? "admin.join.formHelp" : "admin.create.help");
  $("createGo").textContent = t(join ? "admin.join.go" : "admin.create.go");
  $("createMsg").textContent = "";
  (join ? $("nrLabel") : $("nrName")).focus();
}
$("choiceNew").addEventListener("click", () => showCreateForm("new"));
$("choiceJoin").addEventListener("click", () => showCreateForm("join"));
$("createBack").addEventListener("click", () => {
  $("createForm").reset();
  $("createForm").hidden = true;
  $("createChoice").hidden = false;
  (createMode === "join" ? $("choiceJoin") : $("choiceNew")).focus();
});

$("createForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("createMsg");
  adminRun(msg, "admin.err.generic", async () => {
    const join = createMode === "join";
    const name = join ? "" : $("nrName").value.trim(), label = $("nrLabel").value.trim() || "Admin";
    const p1 = $("adPass1").value, p2 = $("adPass2").value;
    if (!join && !name) { adminSay(msg, t("admin.err.name"), "err"); $("nrName").focus(); return; }
    if (p1.length < MIN_PASS) { adminSay(msg, t("admin.err.short"), "err"); $("adPass1").focus(); return; }
    if (p1 !== p2) { adminSay(msg, t("carnet.err.mismatch"), "err"); $("adPass2").focus(); return; }
    if (await adminGet()) { await render(); return; } // créée entre-temps dans un autre onglet
    adminSay(msg, t("admin.working"), "info");
    const { pub, priv } = await redactionGenerateKey();
    let privSealed;
    try { privSealed = await sealCarnet({ priv: bytesToBase64(priv) }, p1); } finally { priv.fill(0); }
    const admin = { newsroom: { id: crypto.randomUUID(), name }, keys: [{ pub, label, addedAt: Date.now() }], myPub: pub, privSealed, lastPublished: 0 };
    if (join) admin.joining = true;
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: admin });
    $("createForm").reset();
    $("createForm").hidden = true;
    $("createChoice").hidden = false;
    msg.textContent = "";
    justCreated = true;
    await render();
    await unlock(p1);
    adminSay($("keyMsg"), t("admin.create.done"), "ok");
    $("backupKey").focus();
  });
});

// Adjoint qui a choisi par erreur « Je rejoins… » : la rédaction prend un nom, Publier… revient.
$("joinNew").addEventListener("click", () => { $("joinNewBox").hidden = false; $("joinName").focus(); });
$("joinNewCancel").addEventListener("click", () => { $("joinNewBox").reset(); $("joinNewBox").hidden = true; $("joinNew").focus(); });
$("joinNewBox").addEventListener("submit", (e) => {
  e.preventDefault();
  adminRun($("joinMsg"), "admin.err.generic", async () => {
    const name = $("joinName").value.trim();
    if (!name) { adminSay($("joinMsg"), t("admin.err.name"), "err"); $("joinName").focus(); return; }
    const next = await adminUpdate((cur) => {
      if (!cur.joining) return null;
      const out = { ...cur, newsroom: { ...cur.newsroom, name } };
      delete out.joining;
      return out;
    });
    $("joinNewBox").reset();
    $("joinNewBox").hidden = true;
    if (next) { await render(); $("publishBtn").focus(); }
  });
});
$("copyJoinCode").addEventListener("click", async () => {
  const ok = await copyText($("joinCode").textContent, { timeout: 1000 });
  adminSay($("joinMsg"), t(ok ? "admin.admins.copied" : "admin.admins.copyFail"), ok ? "ok" : "err");
});

/* ---------- Sauvegarde et restauration de la clé ---------- */
$("backupKey").addEventListener("click", async () => {
  const admin = await adminGet();
  if (!admin) return;
  const file = { kind: REDACTION_KEY_KIND, newsroom: admin.newsroom, pub: admin.myPub, privSealed: admin.privSealed };
  downloadFile(REDACTION_KEY_FILE, JSON.stringify(file, null, 2), "application/json");
  const next = await adminUpdate((cur) => ({ ...cur, backupAt: Date.now() }));
  renderEdition(next);
  adminSay($("keyMsg"), t("admin.key.saved"), "ok");
});
// Rappel « Clé non sauvegardée » : ouvre « Clé et admins » sur la sauvegarde.
$("keyUnsavedGo").addEventListener("click", () => { $("keySec").open = true; $("backupKey").focus(); });

// Sauvegarde de clé lue sans confiance : rend { newsroom, pub, privSealed } ou null.
function readKeyBackup(text) {
  let f;
  try { f = JSON.parse(text); } catch (_) { return null; }
  if (!f || f.kind !== REDACTION_KEY_KIND || !f.newsroom || typeof f.newsroom.id !== "string" || !f.newsroom.id) return null;
  if (typeof f.newsroom.name !== "string" || typeof f.pub !== "string" || !f.privSealed || typeof f.privSealed !== "object") return null;
  return { newsroom: { id: f.newsroom.id, name: f.newsroom.name }, pub: f.pub, privSealed: f.privSealed };
}

$("restoreBtn").addEventListener("click", () => adminRun($("restoreMsg"), "admin.err.generic", async () => {
  $("restoreMsg").textContent = "";
  const text = await RedactionFile.pickText();
  if (text === null) return; // annulé
  restoreFile = readKeyBackup(text);
  if (!restoreFile) { $("restoreBox").hidden = true; adminSay($("restoreMsg"), t("admin.restore.bad"), "err"); return; }
  $("restoreTitle").textContent = t("admin.restore.title", { name: restoreFile.newsroom.name });
  $("restoreBox").hidden = false;
  $("restorePass").value = "";
  $("restorePass").focus();
}));
$("restoreCancel").addEventListener("click", () => { restoreFile = null; $("restoreBox").hidden = true; $("restoreMsg").textContent = ""; $("restoreBtn").focus(); });

// Clé privée déchiffrée par la phrase d'admin (octets pkcs8) ; Error("bad-passphrase") si la phrase ne l'ouvre pas.
async function openPriv(privSealed, pass) {
  const opened = await openCarnet(privSealed, pass);
  if (!opened || typeof opened.priv !== "string") throw new Error("bad-envelope");
  return base64ToBytes(opened.priv);
}
// La clé privée va avec la clé publique : une signature d'essai, vérifiée.
async function keysMatch(priv, pub) {
  const probe = redactionUtf8("tabulapix-key-check");
  try { return await redactionVerifyBytes(pub, await redactionSignBytes(priv, probe), probe); } catch (_) { return false; }
}

$("restoreBox").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("restoreMsg");
  adminRun(msg, "admin.err.generic", async () => {
    if (!restoreFile) return;
    const pass = $("restorePass").value;
    if (!pass) { adminSay(msg, t("admin.err.empty"), "err"); return; }
    adminSay(msg, t("admin.working"), "info");
    let priv;
    try { priv = await openPriv(restoreFile.privSealed, pass); } catch (err) {
      if (err && err.message === "bad-passphrase") { adminSay(msg, t("admin.err.badPass"), "err"); $("restorePass").select(); return; }
      adminSay(msg, t("admin.restore.bad"), "err"); return;
    }
    try { if (!(await keysMatch(priv, restoreFile.pub))) { adminSay(msg, t("admin.restore.bad"), "err"); return; } } finally { priv.fill(0); }
    if (await adminGet()) { await render(); return; }
    // La chaîne de clés complète et les libellés viennent du fichier publié (« Reprendre depuis le fichier publié ») ;
    // d'ici là, la clé seule.
    const { newsroom, pub, privSealed } = restoreFile;
    // Clé restaurée depuis sa sauvegarde : la sauvegarde existe.
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: { newsroom, keys: [{ pub, label: "Admin", addedAt: Date.now() }], myPub: pub, privSealed, lastPublished: 0, backupAt: Date.now() } });
    restoreFile = null;
    $("restoreBox").hidden = true;
    msg.textContent = "";
    await render();
    await unlock(pass);
    adminSay($("pubMsg"), t("admin.key.restored"), "ok");
  });
});

/* ---------- Publier ---------- */
// Texte d'un fichier en place, lu sans confiance → { version, payload, label, publishedAt, text }, { version: 0 } pour
// un fichier vide (tout juste créé par le sélecteur), ou { error: "unreadable" | "newsroom" }. Un fichier illisible
// n'est jamais remplacé : il est peut-être en cours d'écriture par un autre poste, ou ce n'est pas un fichier de rédaction.
async function inPlaceFromText(text, admin) {
  if (!String(text || "").trim()) return { version: 0, payload: null };
  const read = redactionRead(text);
  if (!read.ok) return { error: "unreadable" };
  const p = read.payload;
  if (p.newsroom.id !== admin.newsroom.id) return { error: "newsroom" };
  // Qui l'a signé : l'entrée de la chaîne dont l'empreinte est sig.key.
  const signer = await redactionFindByFingerprint(p.keys.map((k) => k.pub), read.file.sig.key);
  const entry = p.keys.find((k) => k.pub === signer);
  return { version: p.version, payload: p, label: (entry && entry.label) || read.file.sig.key, publishedAt: p.publishedAt, text };
}
// Fichier en place, relu par le descripteur gardé : { first: true, version: 0 } (aucun descripteur : première
// publication, ou sans l'API), { error: "denied" | "missing" }, ou ce que rend inPlaceFromText (avec le nom du fichier).
async function readInPlace(admin) {
  const r = await RedactionFile.readWritten({ ask: true });
  if (!r.ok) return r.reason === "none" ? { first: true, version: 0 } : { error: r.reason === "denied" ? "denied" : "missing" };
  return { ...(await inPlaceFromText(r.text, admin)), name: r.name };
}

// Arrêt si le fichier en place ne permet pas de publier ; rend vrai si on peut continuer. Une version plus récente :
// le message reste, avec « Reprendre cette version… » (le texte lu sert à la reprise, sans rien choisir).
function inPlaceAllows(inPlace, admin, { elsewhere = true } = {}) {
  const msg = $("pubMsg");
  if (inPlace.error) {
    const key = { denied: "admin.pub.denied", missing: "admin.pub.readFailed", newsroom: "admin.pub.otherNewsroom", unreadable: "admin.pub.unreadable" }[inPlace.error];
    adminSay(msg, t(key), "err");
    $("pubElsewhereLine").hidden = !elsewhere;
    return false;
  }
  if (inPlace.version > (Number(admin.lastPublished) || 0)) {
    clearTimeout(msg._msgTimer);
    msg.className = "status err";
    msg.textContent = t("admin.pub.newer", { label: inPlace.label, date: adminLongDate(inPlace.publishedAt) });
    conflictText = inPlace.text || null;
    $("pubTakeNewerLine").hidden = !conflictText;
    return false;
  }
  return true;
}

const checkedParts = () => [...$("partList").querySelectorAll("input:checked")].map((b) => b.value);

function closePublish() {
  adminPending = null;
  $("publishBox").hidden = true;
  $("publishBtn").hidden = false;
  $("pubManual").hidden = true;
  $("pubConfirm").hidden = true;
  $("pubReadBox").hidden = true;
  $("pubPass").value = "";
  $("pubRead1").value = "";
  $("pubRead2").value = "";
}
const clearPubLines = () => {
  conflictText = null;
  $("pubTakeNewerLine").hidden = true;
  $("pubElsewhereLine").hidden = true;
  $("pubDone").hidden = true;
};

// Fiches changées, dans les mots du dialogue de l'iconographe : « + 5 fiches · 2 modifiées · 1 retirée ».
function bookCountText(c) {
  const bits = [c.added && tn("admin.pub.bookAdded", c.added, { n: c.added }), c.changed && tn("redaction.apply.changedF", c.changed, { n: c.changed }),
    c.removed && tn("admin.pub.bookRemoved", c.removed, { n: c.removed })];
  return bits.filter(Boolean).join(" · ");
}

// Résumé des changements contre la configuration en place (même rédaction), sinon tout est nouveau ; une partie sans
// changement (ou vide, la première fois) n'est pas listée. Carnet : les fiches changées depuis la dernière version
// publiée ou reprise d'ici (le fichier en place n'est pas plus récent : sinon Publier… s'est arrêté). Puis la phrase
// d'admin, si elle n'est pas déjà gardée pour la visite.
async function showSummary(inPlace) {
  const { config, parts } = adminPending;
  const admin = await adminGet();
  const before = inPlace && inPlace.payload ? redactionObj(inPlace.payload.config) : null;
  $("pubSummaryTitle").textContent = before ? t("admin.pub.summarySince", { n: inPlace.version }) : t("admin.pub.summaryFirst");
  const items = [];
  for (const part of parts) {
    let text;
    if (part === "carnet") {
      const c = admin && bookCounts(admin);
      text = c ? bookCountText(c) : t("redaction.apply.carnet");
    } else {
      if (!before && Array.isArray(config[part]) && !config[part].length) continue;
      text = redactionCountText(part, before ? before[part] : null, config[part]);
      if (text === t("redaction.apply.none")) text = "";
    }
    if (!text) continue;
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = t(part === "carnet" ? "admin.book.title" : "redaction.apply.part." + part);
    li.append(name, " ", text);
    items.push(li);
  }
  $("pubSummary").replaceChildren(...items);
  $("pubSummary").hidden = !items.length;
  $("pubSummaryNone").hidden = Boolean(items.length);
  adminPending.inPlace = inPlace;
  $("pubManual").hidden = true;
  $("pubConfirm").hidden = false;
  $("pubReadBox").hidden = !adminPending.needRead;
  $("pubPassRow").hidden = Boolean(adminPass);
  $("publishGo").hidden = false;
  (adminPending.needRead ? $("pubRead1") : adminPass ? $("publishGo") : $("pubPass")).focus();
}

async function startPublish() {
  const msg = $("pubMsg");
  closePublish();
  msg.textContent = "";
  clearPubLines();
  const admin = await adminGet();
  if (!admin) return;
  const parts = checkedParts();
  if (!parts.length) { adminSay(msg, t("admin.pub.noPart"), "err"); return; }
  const inPlace = await readInPlace(admin);
  if (!inPlaceAllows(inPlace, admin)) return;
  // Carnet coché sans phrase de lecture encore choisie : elle est demandée (deux fois) avec la phrase d'admin.
  const needRead = parts.includes("carnet") && !admin.readSalt;
  adminPending = { config: await buildConfigExport(parts.filter((x) => x !== "carnet")), parts, manual: false, needRead };
  $("publishBox").hidden = false;
  $("publishBtn").hidden = true; // une seule action principale : Publier, dans la boîte
  // Emplacement inconnu de ce poste (première publication d'ici, clé restaurée, autre emplacement, descripteur perdu) :
  // jamais le sélecteur d'enregistrement d'abord (Chromium vide un fichier existant dès « Remplacer »). L'admin choisit
  // le fichier publié actuellement (vérifié, puis réécrit), ou dit explicitement « Première publication ».
  if (inPlace.first) {
    adminPending.manual = true;
    $("pubManual").hidden = false;
    $("publishGo").hidden = true;
    $("pubPickInPlace").focus();
    return;
  }
  await showSummary(inPlace);
}

// Avec l'API : le fichier choisi devient le fichier publié (descripteur « write », lu d'abord ; l'écriture est demandée
// au clic sur Publier). Sans l'API (Brave) : son texte sert seulement à la vérification, la publication se télécharge.
$("pubPickInPlace").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", async () => {
  if (!adminPending) return;
  $("pubMsg").textContent = "";
  const api = RedactionFile.supported();
  let inPlace;
  if (api) {
    if (!(await RedactionFile.pickWrite())) return; // annulé : l'étape reste
    inPlace = await readInPlace(await adminGet());
  } else {
    const text = await RedactionFile.pickText();
    if (text === null) return;
    inPlace = await inPlaceFromText(text, await adminGet());
  }
  const admin = await adminGet();
  const refused = inPlace.error === "unreadable" || inPlace.first || !inPlaceAllows(inPlace, admin, { elsewhere: false });
  if (refused && api) await RedactionFile.forget("write"); // fichier refusé : son descripteur n'est pas gardé
  if (inPlace.error === "unreadable" || inPlace.first) { adminSay($("pubMsg"), t("admin.pub.pickBad"), "err"); return; }
  if (refused) { closePublish(); return; }
  await showSummary(api ? inPlace : { ...inPlace, first: true });
}));
$("pubSkipInPlace").addEventListener("click", () => { if (adminPending) { $("pubMsg").textContent = ""; showSummary({ first: true, version: 0 }).catch(() => {}); } });

// Parties publiées, gardées pour compter les changements suivants : celles de cette version, les autres comme avant.
function publishedParts(prev, config, parts) {
  const out = { ...(prev && typeof prev === "object" ? prev : {}) };
  for (const part of parts) if (part !== "carnet" && part in config) out[part] = config[part];
  return out;
}

async function confirmPublish() {
  const msg = $("pubMsg");
  if (!adminPending || !adminPending.inPlace) return;
  const remembered = Boolean(adminPass);
  const pass = adminPass || $("pubPass").value;
  let typedRead = null;
  if (adminPending.needRead) {
    typedRead = $("pubRead1").value;
    if (typedRead.length < MIN_PASS) { adminSay(msg, t("admin.read.short"), "err"); $("pubRead1").focus(); return; }
    if (typedRead !== $("pubRead2").value) { adminSay(msg, t("admin.read.mismatch"), "err"); $("pubRead2").focus(); return; }
  }
  if (!pass) { adminSay(msg, t("admin.err.empty"), "err"); $("pubPass").focus(); return; }
  // Dans le geste du clic, avant le calcul de la clé (Argon2id) : l'emplacement (première publication) ou
  // l'autorisation d'écrire. Chrome n'ouvre ces fenêtres que peu après un clic.
  let target = "write";
  if (adminPending.inPlace.first) { // seulement après « Première publication » dans ce même parcours (ou sans l'API)
    target = await RedactionFile.pickSave(REDACTION_FILE_NAME);
    if (!target) { adminSay(msg, t("admin.pub.notSaved"), "err"); return; }
  } else {
    const allowed = await RedactionFile.askWrite();
    if (!allowed.ok) {
      if (allowed.reason !== "none") { adminSay(msg, t(allowed.reason === "denied" ? "admin.pub.denied" : "admin.pub.writeFailed"), "err"); $("pubElsewhereLine").hidden = false; return; }
      // Descripteur perdu entre le résumé et la confirmation (autre onglet) : jamais le sélecteur d'enregistrement ici
      // (il viderait le fichier publié s'il était choisi) ; retour au choix du fichier publié ou « Première publication ».
      await startPublish();
      adminSay(msg, t("admin.pub.lost"), "err");
      return;
    }
  }
  // Emplacement choisi pour rien (phrase fausse, publication arrêtée) : oublié, la prochaine fois le redemande.
  const dropPicked = () => (target === "picked" ? RedactionFile.forget("write") : null);
  const admin = await adminGet();
  if (!admin) return;
  adminSay(msg, t("admin.working"), "info");
  let priv;
  try { priv = await openPriv(admin.privSealed, pass); } catch (err) {
    await dropPicked();
    if (err && err.message === "bad-passphrase") {
      // Phrase gardée qui n'ouvre plus la clé (clé remplacée dans un autre onglet) : oubliée, redemandée.
      if (remembered) { forgetPass(); closeBook(); renderBookView(admin); $("pubPassRow").hidden = false; }
      adminSay(msg, t("admin.pub.badPass"), "err");
      $("pubPass").select();
      return;
    }
    throw err;
  }
  let text, version, keys, carnet = null, writtenName = null;
  try {
    // Clés ajoutées endossées par la clé de ce poste ; carnet de la rédaction chiffré par la clé de lecture.
    try {
      keys = await publishKeys(admin, priv);
      if (adminPending.parts.includes("carnet")) carnet = await publishCarnet(admin, pass, typedRead);
    } catch (err) { await dropPicked(); throw err; }
    // Relu juste avant d'écrire : un autre admin a pu publier depuis le résumé, et l'emplacement tout juste choisi
    // peut être le fichier déjà publié (nouveau poste, autre emplacement, descripteur perdu). Sans l'API : le fichier
    // choisi à la main (ou rien) tient lieu de fichier en place.
    const inPlace = target === "download" ? adminPending.inPlace : await readInPlace(admin);
    if (!inPlaceAllows(inPlace, admin)) { await dropPicked(); closePublish(); return; }
    writtenName = inPlace.name || null;
    version = Math.max(Number(admin.lastPublished) || 0, inPlace.version || 0) + 1;
    const payload = { newsroom: admin.newsroom, version, publishedAt: new Date().toISOString(), keys, config: adminPending.config };
    if (carnet) payload.carnet = carnet.env;
    text = JSON.stringify(await redactionSign(payload, priv, admin.myPub));
  } finally { priv.fill(0); }

  if (target === "download") {
    if (!(await RedactionFile.saveAs(text, REDACTION_FILE_NAME))) { adminSay(msg, t("admin.pub.notSaved"), "err"); return; }
  } else {
    const res = await RedactionFile.write(text, { ask: true });
    if (!res.ok) {
      adminSay(msg, t(res.reason === "denied" ? "admin.pub.denied" : "admin.pub.writeFailed"), "err");
      $("pubElsewhereLine").hidden = false;
      return;
    }
  }
  // Publié : les clés endossées remplacent les entrées en attente ; une phrase de lecture tout juste choisie est
  // gardée dans le carnet chiffré, avec les révisions publiées (compte des changements suivants).
  const { config, parts } = adminPending;
  const next = await adminUpdate(async (now) => {
    const out = { ...now, lastPublished: version, lastPublishedAt: Date.now(), keys: mergePublishedKeys(now.keys, keys),
      publishedConfig: publishedParts(now.publishedConfig, config, parts) };
    if (carnet && book) {
      if (carnet.fresh) book.read = carnet.fresh;
      book.published = carnet.revs;
      out.carnetSealed = await sealBook(book);
      if (book.read) out.readSalt = book.read.salt;
      out.bookChanges = bookChanges(book, out);
      book.known = out.carnetSealed.data;
    }
    return out;
  });
  closePublish();
  if (!remembered) await unlock(pass).catch(() => {});
  await renderAdmins(next);
  if (book) renderRead();
  await renderParts();
  adminSay(msg, t("admin.pub.done", { n: version }), "ok");
  await showDone(next, version, target === "download" ? null : writtenName, Boolean(carnet));
  $("publishBtn").focus();
}

// « À transmettre à l'équipe » : le message à copier (rédaction, version, fichier, empreinte) ; la phrase de lecture,
// jamais dans ce message, se donne à part.
async function showDone(admin, version, name, withCarnet) {
  const file = name ? name : t("admin.done.downloaded", { file: REDACTION_FILE_NAME });
  $("pubDoneText").textContent = t("admin.done.msg", { name: admin.newsroom.name, n: version, file, fp: await redactionFingerprint(admin.myPub) });
  $("pubDoneRead").hidden = !withCarnet;
  $("pubDoneMsg").textContent = "";
  $("pubDone").hidden = false;
}
$("pubDoneCopy").addEventListener("click", async () => {
  const ok = await copyText($("pubDoneText").textContent, { timeout: 1000 });
  adminSay($("pubDoneMsg"), t(ok ? "admin.done.copied" : "admin.done.copyFail"), ok ? "ok" : "err");
});

$("publishBtn").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", startPublish));
$("publishBox").addEventListener("submit", (e) => { e.preventDefault(); adminRun($("pubMsg"), "admin.pub.error", confirmPublish); });
$("publishCancel").addEventListener("click", () => { closePublish(); $("pubMsg").textContent = ""; $("publishBtn").focus(); });
$("publishBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("publishCancel").click(); } });
// Fichier en place introuvable, refusé ou d'une autre rédaction : choisir un nouvel emplacement (le suivant oublié).
$("pubElsewhere").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", async () => {
  await RedactionFile.forget("write");
  await startPublish();
}));
// Version plus récente en place : la reprendre, depuis le texte déjà lu.
$("pubTakeNewer").addEventListener("click", () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  const text = conflictText;
  if (!text) return;
  $("pubMsg").textContent = "";
  clearPubLines();
  await startTake(text);
}));

/* ---------- Admins : mon code, ajouter, retirer ---------- */
const ADMIN_CODE_PREFIX = "tabulapix-admin";
const ADMIN_LABEL_MAX = 80;
const myCodeOf = (admin) => {
  const mine = admin.keys.find((k) => k.pub === admin.myPub);
  return `${ADMIN_CODE_PREFIX}:${admin.myPub}:${encodeURIComponent((mine && mine.label) || "Admin")}`;
};

// Code d'un autre admin, lu sans confiance : { pub, label } ou null (clé publique Ed25519 de 32 octets exigée).
async function readAdminCode(text) {
  const m = /^tabulapix-admin:([A-Za-z0-9+/]{43}=):(.*)$/.exec(String(text || "").trim());
  if (!m || !(await redactionImportPub(m[1]))) return null;
  let label;
  try { label = decodeURIComponent(m[2]); } catch (_) { return null; }
  return { pub: m[1], label: label.replace(/\s+/g, " ").trim().slice(0, ADMIN_LABEL_MAX) || "Admin" };
}

// Retrait pas encore publié (annulable) : revoking, ou, pour un retrait noté avant ce marqueur, daté d'après la
// dernière publication.
const revokePending = (k, admin) => Boolean(k.revokedAt) && (k.revoking === true || k.revokedAt > (Number(admin.lastPublishedAt) || 0));
// Liste des clés de la chaîne : libellé, empreinte (à vérifier de vive voix), état ; « Retirer » (avec confirmation)
// sauf pour sa clé, « Annuler le retrait » tant que le retrait n'est pas publié.
async function renderAdmins(admin) {
  $("myCode").textContent = myCodeOf(admin);
  const items = await Promise.all(admin.keys.map(async (k) => {
    const li = document.createElement("li");
    li.dataset.pub = k.pub;
    const label = k.label || "Admin";
    const name = document.createElement("strong");
    name.textContent = label;
    const fp = document.createElement("code");
    fp.textContent = await redactionFingerprint(k.pub);
    const state = document.createElement("span");
    state.className = "help small";
    const undoable = revokePending(k, admin);
    if (k.pub === admin.myPub) state.textContent = t("admin.admins.me");
    else if (k.revokedAt) state.textContent = undoable ? t("admin.admins.revoking") : t("admin.admins.revoked", { date: adminLongDate(k.revokedAt) });
    else if (k.pending) state.textContent = t("admin.admins.pending");
    li.append(name, " ", fp, " ", state);
    const action = (cls, text, aria, run) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "link inline " + cls;
      b.textContent = text;
      b.setAttribute("aria-label", aria);
      b.addEventListener("click", run);
      li.append(" ", b);
      return b;
    };
    if (k.pub !== admin.myPub && !k.revokedAt) {
      const open = action("adm-revoke", t("admin.admins.revoke"), t("admin.admins.revokeAria", { label }), () => askRevoke(li, k, label, fp.textContent, open));
    } else if (k.pub !== admin.myPub && undoable) {
      action("adm-unrevoke", t("admin.admins.unrevoke"), t("admin.admins.unrevokeAria", { label }), () => adminRun($("adminMsg"), "admin.err.generic", () => unrevokeAdmin(k.pub)));
    }
    return li;
  }));
  $("adminList").replaceChildren(...items);
}

// Confirmation d'un retrait, dans la ligne : le nom et l'empreinte de la personne.
function askRevoke(li, k, label, fp, opener) {
  const had = li.querySelector(".adm-confirm");
  if (had) { had.querySelector("button").focus(); return; }
  const box = document.createElement("div");
  box.className = "adm-sub pix-box adm-confirm";
  box.setAttribute("role", "group");
  const text = document.createElement("p");
  text.className = "adm-confirm-text";
  text.textContent = t("admin.admins.revokeAsk", { label, fp });
  const acts = document.createElement("div");
  acts.className = "adm-acts";
  const go = document.createElement("button");
  go.type = "button";
  go.className = "secondary adm-revoke-go";
  go.textContent = t("admin.admins.revokeGo");
  const no = document.createElement("button");
  no.type = "button";
  no.className = "secondary adm-revoke-no";
  no.textContent = t("backup.replace.cancel");
  acts.append(go, no);
  box.append(text, acts);
  box.setAttribute("aria-label", text.textContent);
  li.append(box);
  const close = () => { box.remove(); opener.focus(); };
  no.addEventListener("click", close);
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  go.addEventListener("click", () => adminRun($("adminMsg"), "admin.err.generic", () => revokeAdmin(k.pub)));
  go.focus();
}

// Clé ajoutée : en attente, endossée par la clé de ce poste à la publication suivante (publishKeys).
$("addAdminForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("adminMsg");
  adminRun(msg, "admin.err.generic", async () => {
    msg.textContent = "";
    const code = await readAdminCode($("addAdminCode").value);
    if (!code) { adminSay(msg, t("admin.admins.bad"), "err"); $("addAdminCode").focus(); return; }
    const admin = await adminGet();
    if (!admin) return;
    if (code.pub === admin.myPub) { adminSay(msg, t("admin.admins.self"), "err"); return; }
    const had = admin.keys.find((k) => k.pub === code.pub);
    if (had) { adminSay(msg, t(had.revokedAt ? "admin.admins.wasRevoked" : "admin.admins.already", { label: had.label }), "err"); return; }
    const next = await adminUpdate((cur) => (cur.keys.some((k) => k.pub === code.pub) ? null
      : { ...cur, keys: [...cur.keys, { pub: code.pub, label: code.label, addedAt: Date.now(), pending: true }] }));
    if (!next) return;
    $("addAdminCode").value = "";
    await renderAdmins(next);
    adminSay(msg, t("admin.admins.added", { label: code.label, fp: await redactionFingerprint(code.pub) }), "ok");
  });
});

// Retirer : la clé garde son entrée avec revokedAt et revoking (retrait pas encore publié, annulable) ; une clé pas
// encore publiée ne part pas à la publication suivante, une clé publiée y part retirée (la chaîne est cumulative, et
// une révocation publiée est définitive chez les postes). Jamais la clé de ce poste (elle signe).
async function revokeAdmin(pub) {
  let label = "";
  const next = await adminUpdate((cur) => {
    const k = cur.keys.find((x) => x.pub === pub);
    if (!k || pub === cur.myPub || k.revokedAt) return null;
    label = k.label || "Admin";
    return { ...cur, keys: cur.keys.map((x) => (x === k ? { ...x, revokedAt: Date.now(), revoking: true } : x)) };
  });
  if (!next) return;
  await renderAdmins(next);
  adminSay($("adminMsg"), t("admin.admins.revokedNow", { label }), "ok");
  const undo = $("adminList").querySelector(`li[data-pub="${pub}"] .adm-unrevoke`);
  if (undo) undo.focus();
}
// Annuler un retrait pas encore publié : la clé redevient ce qu'elle était.
async function unrevokeAdmin(pub) {
  let label = "";
  const next = await adminUpdate((cur) => {
    const k = cur.keys.find((x) => x.pub === pub);
    if (!k || !revokePending(k, cur)) return null;
    label = k.label || "Admin";
    const { revokedAt: _r, revoking: _g, ...rest } = k;
    return { ...cur, keys: cur.keys.map((x) => (x === k ? rest : x)) };
  });
  if (!next) return;
  await renderAdmins(next);
  adminSay($("adminMsg"), t("admin.admins.unrevoked", { label }), "ok");
  const again = $("adminList").querySelector(`li[data-pub="${pub}"] .adm-revoke`);
  if (again) again.focus();
}

$("copyMyCode").addEventListener("click", async () => {
  const ok = await copyText($("myCode").textContent, { timeout: 1000 });
  adminSay($("adminMsg"), t(ok ? "admin.admins.copied" : "admin.admins.copyFail"), ok ? "ok" : "err");
});

// Publication : les clés en attente sont endossées (redactionEndorse) par la clé de ce poste, en gardant un retrait ;
// une clé en attente déjà retirée ne part pas. Le marqueur local revoking ne part jamais.
async function publishKeys(admin, priv) {
  const out = [];
  for (const k of admin.keys) {
    const { revoking: _g, ...key } = k;
    if (!k.pending) { out.push(key); continue; }
    if (k.revokedAt) continue;
    out.push(await redactionEndorse(k.pub, k.label, priv, admin.myPub));
  }
  return out;
}
// Après la publication : la chaîne publiée, avec ce qui a changé ici entre-temps (retrait, clé ajoutée) ; une clé en
// attente retirée avant la publication disparaît.
function mergePublishedKeys(now, published) {
  const out = published.map((k) => {
    const n = now.find((x) => x.pub === k.pub);
    return n && n.revokedAt && !k.revokedAt ? { ...k, revokedAt: n.revokedAt, revoking: true } : k;
  });
  for (const n of now) if (!published.some((k) => k.pub === n.pub) && !(n.pending && n.revokedAt)) out.push(n);
  return out;
}

/* ---------- Carnet de la rédaction ---------- */
// book : null (fermé) ou { myPub, key, salt, kdf (clé tirée de la phrase d'admin), known (données de l'enveloppe
// enregistrée connue de la page), people, read, dismissed }. Les modifications changent book tout de suite, puis
// l'enveloppe est réécrite (persistBook) dans la file des écritures.
let book = null;
let bookSort = { key: null, dir: 1 };
let askTask = null; // phrase demandée (code chiffré, export de carnet, carnet personnel) : la suite à lancer
let mineCache = null; // fiches du carnet personnel proposées à la copie
const BOOK_FROM = ["code", "vcf", "file", "mine", "published", "typed"];

// Clé du carnet de la rédaction tirée de la phrase d'admin : celle de l'enveloppe enregistrée (ouverte pour vérifier),
// ou, sans carnet encore, une clé neuve après vérification de la phrase par la clé privée. Error("bad-passphrase").
async function bookSession(admin, pass) {
  const derive = async (salt, kdf) => {
    const raw = await carnetArgon2Raw(pass, salt, kdf);
    try { return await carnetImportKey(raw); } finally { raw.fill(0); }
  };
  const env = admin.carnetSealed;
  if (env) {
    const { salt } = carnetEnvelopeParts(env);
    const kdf = { m: env.kdf.m, t: env.kdf.t, p: env.kdf.p };
    const key = await derive(salt, kdf);
    const data = await openCarnetWithKey(env, key);
    return { key, salt, kdf, data, known: env.data };
  }
  (await openPriv(admin.privSealed, pass)).fill(0);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await derive(salt, CARNET_ARGON2), salt, kdf: { ...CARNET_ARGON2 }, data: null, known: null };
}
function openBook(admin, s) {
  const d = s.data && typeof s.data === "object" ? s.data : {};
  book = {
    myPub: admin.myPub, key: s.key, salt: s.salt, kdf: s.kdf, known: s.known,
    people: Array.isArray(d.people) ? d.people.filter((p) => p && typeof p.id === "string") : [],
    read: d.read && typeof d.read.keyRaw === "string" && typeof d.read.salt === "string" ? d.read : null,
    dismissed: Array.isArray(d.dismissed) ? d.dismissed.filter((x) => typeof x === "string") : [],
    published: d.published && typeof d.published === "object" && !Array.isArray(d.published) ? d.published : null,
  };
}
const sealBook = (b) => sealCarnetWithKey({ people: b.people, ...(b.read ? { read: b.read } : {}), ...(b.dismissed.length ? { dismissed: b.dismissed } : {}),
  ...(b.published ? { published: b.published } : {}) }, b.key, b.salt, b.kdf);
// Révisions des fiches publiées : { rid: rev }.
const revsOf = (people) => Object.fromEntries(people.map((p) => [p.id, Number(p.rev) || 0]));
// Fiches ajoutées, modifiées (rev différente) et retirées depuis la dernière version publiée ou reprise (b.published).
// Carnet d'avant ce relevé : rien de publié encore, tout est ajouté ; déjà publié, les fiches modifiées depuis la
// dernière publication comptent comme modifiées (les retraits ne se savent pas).
function bookChanges(b, admin) {
  let pub = b.published;
  const since = Number(admin.lastPublishedAt) || 0;
  if (!pub) pub = Number(admin.lastPublished) > 0 ? revsOf(b.people.map((p) => ((Number(p.modified) || 0) > since ? { id: p.id, rev: -1 } : p))) : {};
  let added = 0, changed = 0;
  const here = new Set();
  for (const p of b.people) {
    here.add(p.id);
    if (!(p.id in pub)) added++;
    else if (pub[p.id] !== (Number(p.rev) || 0)) changed++;
  }
  const removed = Object.keys(pub).filter((rid) => !here.has(rid)).length;
  return { added, changed, removed };
}
function closeBook() {
  book = null;
  mineCache = null;
  askTask = null;
  $("bookTable").tBodies[0].replaceChildren();
  $("dupList").replaceChildren();
  $("mineList").replaceChildren();
  $("askPassBox").hidden = true;
  $("mineBox").hidden = true;
  $("readBox").hidden = true;
  clearUndo();
  if ($("bookMsg").querySelector(".adm-undo")) $("bookMsg").textContent = "";
}

// Enveloppe réécrite à partir de book tel qu'il est au moment de l'écriture. Changée ailleurs (autre onglet) depuis
// que la page l'a lue : rien n'est écrit, le carnet se ferme (rouvrir relit la version enregistrée).
function persistBook() {
  const b = book;
  if (!b) return Promise.resolve();
  return adminQueue(async () => {
    if (book !== b) return;
    const cur = await adminGet();
    if (!cur || cur.myPub !== b.myPub || ((cur.carnetSealed && cur.carnetSealed.data) || null) !== b.known) {
      closeBook();
      if (cur) renderBookView(cur);
      adminSay($("bookLockMsg"), t("admin.book.stale"), "err");
      return;
    }
    const env = await sealBook(b);
    const next = { ...cur, carnetSealed: env, bookChanges: bookChanges(b, cur) }; // un compte seulement, pas les fiches
    if (b.read) next.readSalt = b.read.salt; else delete next.readSalt;
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: next });
    b.known = env.data;
    if (!cur.carnetSealed) renderParts().catch(() => {}); // première fiche : la partie Carnet apparaît
    else renderEdition(next);
  }).catch((e) => { console.error("Page Rédaction :", e); bookSay(t("admin.book.saveFailed"), "err"); });
}

// Carnet fermé alors que la phrase de la visite est gardée (changé dans un autre onglet, clé remplacée) : rouvert avec
// elle ; si elle ne l'ouvre plus, elle est oubliée et redemandée.
let reopening = false;
function renderBookView(admin) {
  const open = Boolean(book) && book.myPub === admin.myPub;
  if (book && !open) closeBook();
  if (!open && adminPass && !reopening) {
    reopening = true;
    unlock(adminPass).catch(() => { forgetPass(); }).finally(() => { reopening = false; });
  }
  $("bookLocked").hidden = open;
  $("bookOpenView").hidden = !open;
  if (open) { renderBook(); renderRead(); }
}

$("bookLocked").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("bookLockMsg");
  adminRun(msg, "admin.err.generic", async () => {
    const pass = $("bookPass").value;
    if (!pass) { adminSay(msg, t("admin.err.empty"), "err"); $("bookPass").focus(); return; }
    const admin = await adminGet();
    if (!admin) return;
    adminSay(msg, t("admin.working"), "info");
    let s;
    try { s = await bookSession(admin, pass); } catch (err) {
      if (err && err.message === "bad-passphrase") { adminSay(msg, t("admin.err.badPass"), "err"); $("bookPass").select(); return; }
      throw err;
    }
    $("bookPass").value = "";
    msg.textContent = "";
    await unlock(pass, s);
    $("codeIn").focus();
  });
});

// Message du tableau ; celui de la collecte (au-dessus) ne vaut plus.
function bookSay(text, kind) {
  $("collectMsg").textContent = "";
  adminSay($("bookMsg"), text, kind);
}
// Rendu remis après le clic en cours : une cellule validée en quittant le champ (mousedown sur « Réunir », Publier…)
// ne reconstruit ni ne déplace rien sous le pointeur ; le clic arrive à son bouton, puis le rendu suit.
let pointerDown = false, afterClick = [];
document.addEventListener("pointerdown", () => { pointerDown = true; }, true);
const flushAfterClick = () => {
  pointerDown = false;
  setTimeout(() => { const run = afterClick; afterClick = []; for (const fn of run) fn(); }, 0);
};
document.addEventListener("pointerup", flushAfterClick, true);
document.addEventListener("pointercancel", flushAfterClick, true);
function afterPointer(fn) { if (pointerDown) afterClick.push(fn); else fn(); }

/* Collecter */
// Fiche qui entre : champs de Carnet.normalize (texte nettoyé, numéro au format international, adresses https),
// rid neuf, rev 1, provenance. Sans nom : Error("name-required").
function bookEntry(raw, from) {
  const f = Carnet.normalize(raw);
  delete f.origin;
  const now = Date.now();
  return { ...f, id: crypto.randomUUID(), rev: 1, created: now, modified: now, from };
}
// Ajoute des fiches ; une fiche identique à une fiche déjà là (carnetSamePerson sans différence) ne s'ajoute pas.
async function addEntries(list, from) {
  let added = 0, same = 0, bad = 0;
  for (const raw of list) {
    let e;
    try { e = bookEntry(raw, from); } catch (_) { bad++; continue; }
    if (book.people.some((p) => { const d = carnetSamePerson(p, e); return d && !d.length; })) { same++; continue; }
    book.people.push(e);
    added++;
  }
  if (added) { renderBook(); persistBook(); renderParts().catch(() => {}); }
  const rest = [same && tn("admin.book.already", same, { n: same }), bad && tn("admin.book.noName", bad, { n: bad })].filter(Boolean);
  const text = (added ? tn("admin.book.added", added, { n: added }) : t("admin.book.addedNone")) + (rest.length ? " (" + rest.join(", ") + ")" : "") + ".";
  adminSay($("collectMsg"), text, added ? "ok" : "info");
}

// Phrase demandée pour lire ce qui vient d'être choisi ; run(pass) lève bad-passphrase si elle ne l'ouvre pas.
function askPass(label, run) {
  askTask = run;
  $("mineBox").hidden = true;
  $("askPassLabel").textContent = label;
  $("askPass").value = "";
  $("askPassBox").hidden = false;
  $("askPass").focus();
}
function closeAsk() { askTask = null; $("askPass").value = ""; $("askPassBox").hidden = true; }
$("askPassBox").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("collectMsg");
  adminRun(msg, "admin.err.generic", async () => {
    const run = askTask, pass = $("askPass").value;
    if (!run || !book) return;
    if (!pass) { adminSay(msg, t("admin.err.empty"), "err"); $("askPass").focus(); return; }
    adminSay(msg, t("admin.working"), "info");
    try { await run(pass); } catch (err) {
      if (err && err.message === "bad-passphrase") { adminSay(msg, t("admin.book.badPass"), "err"); $("askPass").select(); return; }
      if (err && err.message === "bad-envelope") { closeAsk(); adminSay(msg, t("carnet.err.notCarnet"), "err"); return; }
      throw err;
    }
    if (askTask === run) closeAsk();
  });
});
$("askPassCancel").addEventListener("click", () => { closeAsk(); $("collectMsg").textContent = ""; });

// Fiches d'une enveloppe de carnet (export, code chiffré) ouverte par sa phrase.
async function openedPeople(env, pass) {
  const d = await openCarnet(env, pass);
  if (!d || !Array.isArray(d.people)) throw new Error("bad-envelope");
  return d.people.filter((p) => p && typeof p === "object");
}

// Code de fiches collé : en clair, ajouté tout de suite ; chiffré, sa phrase d'abord (parseCarnetCode, carnet-read.js).
$("codeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("collectMsg");
  adminRun(msg, "admin.err.generic", async () => {
    if (!book) return;
    msg.textContent = "";
    const r = await parseCarnetCode($("codeIn").value);
    if (!r) { adminSay(msg, t("admin.book.codeBad"), "err"); $("codeIn").focus(); return; }
    if (r.error) { adminSay(msg, t(r.error), "err"); return; }
    $("codeIn").value = "";
    if (!r.sealed) { await addEntries(r.env.people, "code"); return; }
    askPass(t("admin.book.codePass"), async (pass) => addEntries(await openedPeople(r.env, pass), "code"));
  });
});

// Fichiers : .vcf (contactsFromVcards, carnet-read.js) et exports de carnet (phrase du fichier, un fichier à la fois).
$("fileBtn").addEventListener("click", () => $("fileIn").click());
$("fileIn").addEventListener("change", () => {
  const files = [...($("fileIn").files || [])];
  $("fileIn").value = "";
  if (files.length) adminRun($("collectMsg"), "admin.err.generic", () => collectFiles(files));
});
async function collectFiles(files) {
  const msg = $("collectMsg");
  if (!book) return;
  msg.textContent = "";
  const vcf = [], sealed = [];
  let total = 0, refused = 0;
  for (const f of files) {
    if (f.size > VCARD_MAX_BYTES || (total += f.size) > VCARD_MAX_TOTAL) { adminSay(msg, t("admin.book.tooBig"), "err"); return; }
    const buf = await f.arrayBuffer();
    const head = fileBinary(new Uint8Array(buf).subarray(0, 4096)).replace(/^[\s\0]+/, "");
    if (/^BEGIN:VCARD/i.test(head) || /\.vcf$|\.vcard$/i.test(f.name)) { vcf.push(buf); continue; }
    let obj = null;
    try { obj = JSON.parse(new TextDecoder().decode(buf)); } catch (_) { /* pas du JSON */ }
    const env = obj && obj.kind === CARNET_FILE_KIND ? cleanCarnetEnvelope(obj) : null;
    if (env) sealed.push({ env, name: f.name }); else refused++;
  }
  if (vcf.length) {
    let res;
    try { res = contactsFromVcards(vcf); } catch (err) {
      if (err && err.message === "too-many") { adminSay(msg, t("admin.book.tooBig"), "err"); return; }
      throw err;
    }
    await addEntries(res.people, "vcf");
  } else if (refused && !sealed.length) { adminSay(msg, t("admin.book.fileBad"), "err"); return; }
  // Exports de carnet : la phrase de chacun, l'un après l'autre.
  const next = () => {
    const item = sealed.shift();
    if (!item) return;
    askPass(t("admin.book.filePass", { file: item.name }), async (pass) => {
      await addEntries(await openedPeople(item.env, pass), "file");
      closeAsk();
      next();
    });
  };
  next();
}

// Copier depuis mon carnet : la clé de session du carnet ouvert ailleurs, sinon sa phrase ; les fiches personnelles
// (jamais celles de la rédaction) sont lues, puis le carnet se referme dans cette page (la clé de session reste).
$("mineBtn").addEventListener("click", () => adminRun($("collectMsg"), "admin.err.generic", async () => {
  const msg = $("collectMsg");
  if (!book) return;
  msg.textContent = "";
  if (!(await Carnet.exists())) { adminSay(msg, t("admin.book.mineNone"), "err"); return; }
  // Délai du verrou réglé par la personne : avec « À la fermeture de l'onglet », aucune clé de session n'est gardée.
  Carnet.setLockMinutes(carnetLockMinutes((await chrome.storage.local.get(CARNET_LOCK_KEY))[CARNET_LOCK_KEY]));
  if (await Carnet.resume()) { showMine(); return; }
  askPass(t("admin.book.minePass"), async (pass) => {
    try { await Carnet.unlock(pass); } catch (err) { throw err && err.message === "bad-envelope" && (await Carnet.exists()) ? new Error("bad-passphrase") : err; }
    closeAsk();
    showMine();
  });
}));
function showMine() {
  let list;
  try { list = Carnet.list().filter((p) => !p.redaction); } finally { Carnet.lock(true); }
  if (!list.length) { adminSay($("collectMsg"), t("admin.book.mineEmpty"), "info"); return; }
  mineCache = list;
  $("mineList").replaceChildren(...list.map((p, i) => {
    const row = document.createElement("label");
    row.className = "import-part";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = String(i);
    const place = (Array.isArray(p.places) && p.places[0] && (p.places[0].city || p.places[0].country)) || "";
    row.append(box, " ", [p.firstName, p.lastName].filter(Boolean).join(" ") + (place ? " · " + place : ""));
    return row;
  }));
  $("askPassBox").hidden = true;
  $("mineBox").hidden = false;
  const first = $("mineList").querySelector("input");
  if (first) first.focus();
}
function closeMine() { mineCache = null; $("mineList").replaceChildren(); $("mineBox").hidden = true; }
$("mineBox").addEventListener("submit", (e) => {
  e.preventDefault();
  adminRun($("collectMsg"), "admin.err.generic", async () => {
    if (!book || !mineCache) return;
    const picked = [...$("mineList").querySelectorAll("input:checked")].map((b) => mineCache[Number(b.value)]).filter(Boolean);
    if (!picked.length) { adminSay($("collectMsg"), t("admin.book.mineNothing"), "err"); return; }
    closeMine();
    await addEntries(picked.map(({ origin: _o, ...p }) => p), "mine");
  });
});
$("mineCancel").addEventListener("click", () => { closeMine(); $("collectMsg").textContent = ""; });

/* Doublons */
const pairKey = (a, b) => (a < b ? a + "\n" + b : b + "\n" + a);
// Paires de fiches qui décrivent la même personne (carnetSamePerson), hors paires écartées. Les candidates sont
// d'abord groupées par e-mail, chiffres du téléphone et nom (sans accents), pour ne pas tout comparer à tout.
function bookDups() {
  const bare = (v) => String(v || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const groups = new Map();
  const add = (k, i) => { if (!k) return; const g = groups.get(k); if (g) g.push(i); else groups.set(k, [i]); };
  book.people.forEach((p, i) => {
    add("m:" + bare(p.email), i);
    const digits = String(p.phone || "").replace(/[^0-9]/g, "");
    if (digits.length >= 6) add("t:" + digits.slice(-9), i);
    if (bare(p.lastName)) add("n:" + bare(p.lastName) + "\n" + bare(p.firstName), i);
  });
  const seen = new Set(book.dismissed), out = [];
  for (const [k, idx] of groups) {
    if (k === "m:" || idx.length < 2) continue;
    for (let x = 0; x < idx.length; x++) for (let y = x + 1; y < idx.length; y++) {
      const a = book.people[idx[x]], b = book.people[idx[y]], key = pairKey(a.id, b.id);
      if (seen.has(key)) continue;
      seen.add(key);
      const diffs = carnetSamePerson(a, b);
      if (diffs) out.push(idx[x] < idx[y] ? { a, b, diffs } : { a: b, b: a, diffs });
    }
  }
  return out;
}
const DUP_FIELDS = { firstName: "admin.book.col.firstName", lastName: "admin.book.col.lastName", email: "admin.book.col.email", phone: "admin.book.col.phone", places: "admin.book.places", website: "admin.book.website", links: "admin.book.links", notes: "admin.book.col.notes" };
function fieldText(p, f) {
  if (f === "places") return (Array.isArray(p.places) ? p.places : []).map(placeText).join(" ; ");
  if (f === "links") return (Array.isArray(p.links) ? p.links : []).join(" ");
  return String(p[f] || "");
}
function renderDups() {
  const pairs = bookDups();
  $("dupSec").hidden = !pairs.length;
  $("dupList").replaceChildren(...pairs.map((pair, k) => {
    const box = document.createElement("div");
    box.className = "adm-dup";
    box.dataset.a = pair.a.id;
    box.dataset.b = pair.b.id;
    const title = document.createElement("p");
    title.className = "adm-sub-title";
    title.textContent = t("admin.book.dupPair", { a: fullName(pair.a), b: fullName(pair.b) });
    box.append(title);
    if (!pair.diffs.length) {
      const same = document.createElement("p");
      same.className = "help small";
      same.textContent = t("admin.book.dupSame");
      box.append(same);
    }
    for (const f of pair.diffs) {
      const row = document.createElement("fieldset");
      row.className = "adm-dup-field";
      const legend = document.createElement("legend");
      legend.textContent = t(DUP_FIELDS[f]);
      row.append(legend);
      const pickB = !fieldText(pair.a, f) && fieldText(pair.b, f);
      for (const side of ["a", "b"]) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = `dup-${k}-${f}`;
        input.value = side;
        input.dataset.field = f;
        input.checked = side === (pickB ? "b" : "a");
        label.append(input, " ", fieldText(pair[side], f) || t("admin.book.empty"));
        row.append(label);
      }
      box.append(row);
    }
    const acts = document.createElement("div");
    acts.className = "adm-acts";
    const merge = document.createElement("button");
    merge.type = "button";
    merge.className = "secondary dup-merge";
    merge.textContent = t("admin.book.dupMerge");
    merge.addEventListener("click", () => mergePair(box));
    const keep = document.createElement("button");
    keep.type = "button";
    keep.className = "secondary dup-dismiss";
    keep.textContent = t("admin.book.dupDismiss");
    keep.addEventListener("click", () => dismissPair(box));
    acts.append(merge, keep);
    box.append(acts);
    return box;
  }));
}
// Réunir : la première fiche reste (son rid, pour les postes qui l'ont déjà), avec les champs choisis, rev + 1 ;
// la seconde est retirée.
function mergePair(box) {
  if (!book) return;
  const a = book.people.find((p) => p.id === box.dataset.a), b = book.people.find((p) => p.id === box.dataset.b);
  if (!a || !b) { renderBook(); return; }
  const draft = { ...a };
  for (const input of box.querySelectorAll("input[type=radio]:checked")) {
    if (input.value !== "b") continue;
    const f = input.dataset.field;
    draft[f] = b[f];
    if (f === "places") { delete draft.city; delete draft.country; delete draft.lat; delete draft.lon; }
  }
  let f;
  try { f = Carnet.normalize(draft); } catch (_) { bookSay(t("admin.book.nameRequired"), "err"); return; }
  delete f.origin;
  const merged = { ...f, id: a.id, rev: (Number(a.rev) || 0) + 1, created: a.created, modified: Date.now(), from: a.from };
  book.people = book.people.filter((p) => p !== b).map((p) => (p === a ? merged : p));
  book.dismissed = book.dismissed.filter((k) => !k.split("\n").includes(b.id));
  renderBook();
  persistBook();
  renderParts().catch(() => {});
  bookSay(t("admin.book.merged", { name: fullName(merged) }), "ok");
}
function dismissPair(box) {
  if (!book) return;
  book.dismissed.push(pairKey(box.dataset.a, box.dataset.b));
  renderDups();
  persistBook();
}

/* Tableau */
const fullName = (p) => [p.firstName, p.lastName].filter(Boolean).join(" ");
const placesList = (p) => (Array.isArray(p.places) ? p.places : []);
// Lieu montré : « Ville (PAYS) », ou « Pays (tout le pays) » comme dans le carnet ; short : la ville seule (lieux
// secondaires, « aussi : Marseille, Nice »).
function placeText(pl) {
  if (!pl) return "";
  if (pl.whole) return t("carnet.whole", { country: countryName(pl.country, LANG) || pl.country });
  return pl.city ? pl.city + (pl.country ? ` (${pl.country})` : "") : pl.country || "";
}
const placeShort = (pl) => (pl.whole ? placeText(pl) : pl.city || placeText(pl));
function cellValue(p, f) {
  if (f === "place") return placeText(placesList(p)[0]); // tri : le lieu principal
  if (f === "from") return t("admin.book.from." + (BOOK_FROM.includes(p.from) ? p.from : "code"));
  return String(p[f] || "");
}
const COLS = ["lastName", "firstName", "place", "phone", "email", "notes"];
const TEXT_COLS = COLS.filter((f) => f !== "place");
const bare = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Cellule Lieux : le principal, puis « aussi : … » (un clic sur un lieu secondaire le rend principal), × pour retirer,
// et un champ pour en ajouter un (au plus 5, comme dans le carnet). Le champ reste le même élément (il garde le focus).
const PLACES_MAX = 5;
function placeButton(cls, text, label) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = text;
  b.setAttribute("aria-label", label);
  b.title = label;
  return b;
}
function renderPlaces(td, p) {
  const all = placesList(p);
  const show = td.querySelector(".adm-pl-list");
  show.replaceChildren();
  all.forEach((pl, i) => {
    const full = placeText(pl);
    const item = document.createElement("span");
    item.className = "adm-pl";
    item.dataset.i = String(i);
    if (i === 0) {
      const name = document.createElement("span");
      name.className = "adm-pl-main";
      name.textContent = full;
      item.append(name);
    } else item.append(placeButton("adm-pl-up", placeShort(pl), t("admin.book.placeMain", { place: full })));
    item.append(placeButton("adm-pl-x", "×", t("admin.book.placeRemove", { place: full })));
    if (i === 1) {
      const also = document.createElement("span");
      also.className = "adm-pl-also";
      also.textContent = t("carnet.also", { places: "" }).trim() + " ";
      show.append(also);
    } else if (i > 1) show.append(", ");
    show.append(item);
    if (i === 0 && all.length > 1) show.append(document.createElement("br"));
  });
  td.querySelector(".adm-pl-add").hidden = all.length >= PLACES_MAX;
}

function fillRow(tr, p) {
  tr.dataset.rid = p.id;
  for (const input of tr.querySelectorAll("[data-f]")) if (input.dataset.f !== "place") input.value = cellValue(p, input.dataset.f);
  renderPlaces(tr.querySelector(".adm-places"), p);
  tr.querySelector(".adm-from").textContent = cellValue(p, "from");
  tr.querySelector(".row-sel").setAttribute("aria-label", t("admin.book.selRow", { name: fullName(p) }));
  tr.dataset.text = bare([...TEXT_COLS.map((f) => cellValue(p, f)), ...placesList(p).map(placeText), cellValue(p, "from")].join("\n"));
}
function fieldInput(f) {
  const input = document.createElement(f === "notes" ? "textarea" : "input");
  if (f === "notes") input.rows = 1;
  else input.autocomplete = "off";
  input.dataset.f = f;
  input.spellcheck = false;
  input.setAttribute("aria-label", t("admin.book.col." + f));
  return input;
}
function bookRow(p) {
  const tr = document.createElement("tr");
  const sel = document.createElement("td");
  sel.className = "adm-sel";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.className = "row-sel";
  sel.append(box);
  tr.append(sel);
  for (const f of COLS) {
    const td = document.createElement("td");
    if (f === "place") {
      td.className = "adm-places";
      const show = document.createElement("div");
      show.className = "adm-pl-list";
      const add = fieldInput("place");
      add.className = "adm-pl-add";
      add.setAttribute("list", "placeList");
      add.placeholder = t("admin.book.placeAddPh");
      add.setAttribute("aria-label", t("admin.book.placeAdd"));
      td.append(show, add);
    } else {
      if (f === "notes") td.className = "adm-notes";
      td.append(fieldInput(f));
    }
    tr.append(td);
  }
  const from = document.createElement("td");
  from.className = "adm-from";
  tr.append(from);
  fillRow(tr, p);
  return tr;
}
// Ligne d'ajout rapide, toujours la dernière : un nom tapé puis validé crée la fiche (saisie), le focus passe au prénom.
function quickRow() {
  const tr = document.createElement("tr");
  tr.className = "adm-new";
  const sel = document.createElement("td");
  sel.className = "adm-sel";
  tr.append(sel);
  const td = document.createElement("td");
  const input = fieldInput("lastName");
  input.className = "adm-new-name";
  input.placeholder = t("admin.book.newRow");
  input.setAttribute("aria-label", t("admin.book.newRowLabel"));
  td.append(input);
  const rest = document.createElement("td");
  rest.colSpan = COLS.length;
  tr.append(td, rest);
  return tr;
}
function sortedPeople() {
  const list = [...book.people];
  if (!bookSort.key) return list;
  const coll = new Intl.Collator(LANG, { sensitivity: "base", numeric: true });
  return list.sort((x, y) => bookSort.dir * coll.compare(cellValue(x, bookSort.key), cellValue(y, bookSort.key)));
}
function renderBook() {
  if (!book) return;
  $("bookTable").tBodies[0].replaceChildren(...sortedPeople().map(bookRow), quickRow());
  for (const b of $("bookTable").querySelectorAll("th button[data-sort]")) {
    const on = b.dataset.sort === bookSort.key;
    b.closest("th").setAttribute("aria-sort", on ? (bookSort.dir > 0 ? "ascending" : "descending") : "none");
  }
  applyFilter();
  renderDups();
}
const entryRows = () => [...$("bookTable").tBodies[0].rows].filter((tr) => tr.dataset.rid);
function showCount(shown) {
  const n = book ? book.people.length : 0;
  $("bookCount").textContent = shown !== null ? t("admin.book.countFiltered", { shown, n }) : tn("admin.config.count.carnet", n, { n });
}
function applyFilter() {
  const q = bare($("bookFilter").value.trim());
  let shown = 0;
  for (const tr of entryRows()) {
    tr.hidden = Boolean(q) && !tr.dataset.text.includes(q);
    if (!tr.hidden) shown++;
  }
  showCount(q ? shown : null);
  $("bookSelAll").checked = false;
}
$("bookFilter").addEventListener("input", applyFilter);
$("bookTable").tHead.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-sort]");
  if (!b || !book) return;
  bookSort = { key: b.dataset.sort, dir: bookSort.key === b.dataset.sort ? -bookSort.dir : 1 };
  renderBook();
});
$("bookSelAll").addEventListener("change", () => {
  for (const tr of entryRows()) if (!tr.hidden) tr.querySelector(".row-sel").checked = $("bookSelAll").checked;
});

// Lieu du champ d'ajout : seulement une proposition de la recherche de lieux (pays entier ou ville, avec son point),
// choisie telle quelle ; avec Entrée (exact), aussi le texte tapé qui est exactement une proposition ou sa ville,
// sans tenir compte des majuscules ni des accents. Rien d'autre : un texte libre reste dans le champ (brouillon).
let placeHits = [];
function placeChosen(text, exact) {
  const s = text.trim();
  if (!s) return null;
  const hit = placeHits.find((h) => h.text === s);
  if (hit) return hit.place;
  if (!exact) return null;
  const q = bare(s);
  const near = placeHits.find((h) => bare(h.text) === q || (h.place.city && bare(h.place.city) === q));
  return near ? near.place : null;
}
// Propositions dans l'ordre du carnet : un pays exact d'abord (« tout le pays »), puis les villes, puis les pays par préfixe.
function placeSuggestions(q) {
  const { exact, prefix } = searchCountries(q);
  const first = exact.filter(hasCoords).slice(0, 2).map((c) => ({ city: "", country: c.country, lat: c.lat, lon: c.lon, whole: true }));
  const cities = searchPlaces(q, 8 - first.length).map((pl) => ({ city: pl.name, country: pl.country, lat: pl.lat, lon: pl.lon }));
  const more = prefix.filter(hasCoords).slice(0, Math.max(0, 8 - first.length - cities.length)).map((c) => ({ city: "", country: c.country, lat: c.lat, lon: c.lon, whole: true }));
  return [...first, ...cities, ...more].map((place) => ({ text: placeText(place), place }));
}
const bookBody = $("bookTable").tBodies[0];
bookBody.addEventListener("focusin", (e) => { if (e.target.dataset && e.target.dataset.f === "place") ensurePlaces(); });
bookBody.addEventListener("input", (e) => {
  if (!e.target.dataset || e.target.dataset.f !== "place") return;
  if (placeHits.some((h) => h.text === e.target.value)) return; // proposition choisie : elle garde son point
  placeHits = placeSuggestions(e.target.value);
  $("placeList").replaceChildren(...placeHits.map((h) => { const o = document.createElement("option"); o.value = h.text; return o; }));
});

// Fiche modifiée : elle repasse par Carnet.normalize (téléphone, e-mail, lieux : mêmes règles que le carnet) ; un
// changement réel fait monter rev. Rend la fiche enregistrée, p si rien n'a changé, null si le nom manque.
function commitEdit(p, draft) {
  let n;
  try { n = Carnet.normalize(draft); } catch (_) {
    bookSay(t("admin.book.nameRequired"), "err");
    return null;
  }
  delete n.origin;
  $("bookMsg").textContent = "";
  $("collectMsg").textContent = "";
  const same = Object.keys(n).every((k) => k === "id" || JSON.stringify(n[k]) === JSON.stringify(p[k] ?? (Array.isArray(n[k]) ? [] : typeof n[k] === "string" ? "" : null)));
  if (same) return p;
  const next = { ...n, id: p.id, rev: (Number(p.rev) || 0) + 1, created: p.created, modified: Date.now(), from: p.from };
  book.people = book.people.map((x) => (x === p ? next : x));
  afterPointer(renderDups);
  persistBook();
  return next;
}
// Nouvelle liste de lieux (le principal d'abord) ; les champs à plat suivent places[0] (Carnet.normalize).
function setPlaces(p, places) {
  const draft = { ...p, places };
  delete draft.city; delete draft.country; delete draft.lat; delete draft.lon;
  return commitEdit(p, draft);
}
const personOf = (tr) => (book && tr && tr.dataset.rid ? book.people.find((x) => x.id === tr.dataset.rid) : null);
// Champ suivant de la ligne (Entrée) : nom, prénom, lieux (champ d'ajout), téléphone, e-mail, notes.
function focusNext(input) {
  const fields = [...input.closest("tr").querySelectorAll("[data-f]")].filter((x) => !x.hidden);
  const next = fields[fields.indexOf(input) + 1];
  if (next) next.focus();
}

// Ajout rapide : nom seul (obligatoire), rid neuf, rev 1, provenance « saisie ». Vide : rien n'est enregistré.
function quickAdd(input, moveFocus) {
  if (!book) return;
  const name = input.value.trim();
  if (!name) { input.value = ""; return; }
  let e;
  try { e = bookEntry({ lastName: name }, "typed"); } catch (_) { bookSay(t("admin.book.nameRequired"), "err"); return; }
  book.people.push(e);
  input.value = "";
  persistBook();
  const tr = bookRow(e);
  const show = () => {
    if (!input.isConnected) return;
    input.closest("tr").before(tr);
    showCount(null);
    renderDups();
    renderParts().catch(() => {});
    bookSay(t("admin.book.quickAdded", { name: fullName(e) }), "ok");
  };
  if (moveFocus) { show(); tr.querySelector('[data-f="firstName"]').focus(); } else afterPointer(show); // sortie du champ par un clic : la ligne arrive après lui
}

// Cellule validée (sortie du champ, Entrée) : la fiche est enregistrée tout de suite, la ligne redessinée après le clic
// en cours (afterPointer). Champ de lieu : seulement une proposition choisie (Entrée : exacte), sinon le brouillon reste.
bookBody.addEventListener("change", (e) => {
  const input = e.target;
  if (!book || !input.dataset || !input.dataset.f) return;
  const tr = input.closest("tr"), f = input.dataset.f;
  if (tr.classList.contains("adm-new")) { quickAdd(input, false); return; }
  const p = personOf(tr);
  if (!p) return;
  if (f === "place") {
    const pl = placeChosen(input.value, input._enter === true);
    input._enter = false;
    if (!pl) { if (input.value.trim() && input._wantPlace) bookSay(t("admin.book.placePick"), "info"); input._wantPlace = false; return; }
    input._wantPlace = false;
    input.value = "";
    const next = setPlaces(p, [...placesList(p), pl]);
    if (next) afterPointer(() => { if (tr.isConnected) fillRow(tr, next); });
    return;
  }
  const next = commitEdit(p, { ...p, [f]: input.value });
  if (!next) { input.value = cellValue(p, f); return; }
  if (next === p) input.value = cellValue(p, f); else afterPointer(() => { if (tr.isConnected) fillRow(tr, next); });
});
// Retirer un lieu, rendre principal un lieu secondaire : le focus reste dans la cellule.
bookBody.addEventListener("click", (e) => {
  const b = e.target.closest(".adm-pl-x, .adm-pl-up");
  if (!b) return;
  const td = b.closest("td"), tr = b.closest("tr"), p = personOf(tr);
  if (!p) return;
  const i = Number(b.closest(".adm-pl").dataset.i), all = placesList(p);
  if (!all[i]) return;
  const places = b.classList.contains("adm-pl-x") ? all.filter((_, j) => j !== i) : [all[i], ...all.filter((_, j) => j !== i)];
  const next = setPlaces(p, places);
  if (!next) return;
  fillRow(tr, next);
  const add = td.querySelector(".adm-pl-add");
  (add.hidden ? td.querySelector(".adm-pl-up, .adm-pl-x") : add).focus();
});
bookBody.addEventListener("keydown", (e) => {
  const input = e.target;
  if (!input.dataset || !input.dataset.f) return;
  const quick = input.closest("tr").classList.contains("adm-new");
  // Échap : la cellule revient à la valeur enregistrée (champ de lieu, ligne d'ajout : vidés), le focus reste.
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    const p = personOf(input.closest("tr"));
    input.value = quick || input.dataset.f === "place" || !p ? "" : cellValue(p, input.dataset.f);
    return;
  }
  if (input.tagName !== "INPUT") return;
  if (quick && ((e.key === "Tab" && !e.shiftKey) || e.key === "Enter") && input.value.trim()) {
    e.preventDefault();
    quickAdd(input, true);
    return;
  }
  if (e.key !== "Enter" || quick) return;
  e.preventDefault();
  // Champ d'ajout d'un lieu : Entrée sur une proposition exacte l'ajoute (le champ reste, pour un autre) ; un texte
  // qui n'en est pas une reste, avec un mot ; vide, passe à la suite.
  if (input.dataset.f === "place" && input.value.trim()) {
    input._enter = true;
    input._wantPlace = true;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (input.hidden) focusNext(input);
    return;
  }
  input.dispatchEvent(new Event("change", { bubbles: true }));
  focusNext(input);
});

// Supprimer la sélection : tout de suite (enregistré), avec « Annuler » quelques secondes, qui remet les fiches telles
// quelles (rid, rev, place dans la liste) et les paires écartées.
const UNDO_MS = 8000;
let undoDelete = null; // { removed: [{ p, i }], dismissed, timer }
function clearUndo() {
  if (!undoDelete) return;
  clearTimeout(undoDelete.timer);
  undoDelete = null;
}
$("bookDelete").addEventListener("click", () => {
  if (!book) return;
  const rids = new Set([...bookBody.querySelectorAll(".row-sel:checked")].map((b) => b.closest("tr").dataset.rid));
  if (!rids.size) { bookSay(t("admin.book.deleteNone"), "err"); return; }
  clearUndo();
  const removed = book.people.map((p, i) => ({ p, i })).filter((x) => rids.has(x.p.id));
  const dismissed = book.dismissed;
  book.people = book.people.filter((p) => !rids.has(p.id));
  book.dismissed = book.dismissed.filter((k) => !k.split("\n").some((r) => rids.has(r)));
  renderBook();
  persistBook();
  renderParts().catch(() => {});
  const b = book;
  undoDelete = { removed, dismissed, book: b, timer: setTimeout(() => { if (undoDelete && undoDelete.book === b) { undoDelete = null; if ($("bookMsg").querySelector(".adm-undo")) $("bookMsg").textContent = ""; } }, UNDO_MS) };
  const msg = $("bookMsg");
  clearTimeout(msg._msgTimer);
  $("collectMsg").textContent = "";
  msg.className = "status ok";
  const undo = document.createElement("button");
  undo.type = "button";
  undo.className = "link inline adm-undo";
  undo.textContent = t("admin.book.undo");
  msg.replaceChildren(tn("admin.book.deleted", rids.size, { n: rids.size }) + " · ", undo);
  undo.focus();
});
$("bookMsg").addEventListener("click", (e) => {
  if (!e.target.closest(".adm-undo") || !undoDelete || undoDelete.book !== book || !book) return;
  const { removed, dismissed } = undoDelete;
  clearUndo();
  const here = new Set(book.people.map((p) => p.id));
  const list = [...book.people];
  for (const { p, i } of removed) if (!here.has(p.id)) list.splice(Math.min(i, list.length), 0, p);
  book.people = list;
  book.dismissed = [...new Set([...book.dismissed, ...dismissed])];
  renderBook();
  persistBook();
  renderParts().catch(() => {});
  bookSay(tn("admin.book.restored", removed.length, { n: removed.length }), "ok");
});

/* Phrase de lecture */
function renderRead() {
  const set = Boolean(book && book.read);
  $("readState").textContent = t(set ? "admin.read.set" : "admin.read.unset");
  $("readChange").textContent = t(set ? "admin.read.change" : "admin.read.choose");
}
// Clé de lecture neuve (sel neuf) : les postes la redemandent à la publication suivante.
async function newRead(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const raw = await carnetArgon2Raw(pass, salt, CARNET_ARGON2);
  try { return { salt: bytesToBase64(salt), kdf: { ...CARNET_ARGON2 }, keyRaw: bytesToBase64(raw) }; } finally { raw.fill(0); }
}
$("readChange").addEventListener("click", () => {
  $("readMsg").textContent = "";
  $("readBox").hidden = false;
  $("read1").focus();
});
function closeRead() { $("readBox").reset(); $("readBox").hidden = true; }
$("readCancel").addEventListener("click", () => { closeRead(); $("readChange").focus(); });
$("readBox").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("readMsg");
  adminRun(msg, "admin.err.generic", async () => {
    if (!book) return;
    const p1 = $("read1").value;
    if (p1.length < MIN_PASS) { adminSay(msg, t("admin.read.short"), "err"); $("read1").focus(); return; }
    if (p1 !== $("read2").value) { adminSay(msg, t("admin.read.mismatch"), "err"); $("read2").focus(); return; }
    adminSay(msg, t("admin.working"), "info");
    const had = Boolean(book.read);
    book.read = await newRead(p1);
    closeRead();
    await persistBook();
    renderRead();
    adminSay(msg, t(had ? "admin.read.changed" : "admin.read.chosen"), "ok");
  });
});

// Partie Carnet d'une publication : enveloppe { people } chiffrée par la clé de lecture (son sel : les postes qui
// l'ont gardée lisent sans phrase), iv neuf. typedRead : la phrase choisie à cette publication (fresh, gardée
// seulement une fois le fichier écrit). Carnet fermé : ouvert avec la phrase d'admin de la publication.
async function publishCarnet(admin, pass, typedRead) {
  if (!book) { openBook(admin, await bookSession(admin, pass)); renderBookView(admin); }
  const snap = book.people, revs = revsOf(snap); // les fiches publiées et leurs révisions : la base des changements suivants
  const fresh = typedRead ? await newRead(typedRead) : null;
  const read = fresh || book.read;
  if (!read) throw new Error("no-read");
  const key = await carnetImportKey(base64ToBytes(read.keyRaw));
  const people = snap.map(({ from: _f, ...p }) => p);
  return { env: await sealCarnetWithKey({ people }, key, base64ToBytes(read.salt), read.kdf), fresh, revs };
}

/* ---------- Reprendre depuis le fichier publié ---------- */
let takeFile = null; // { payload, label } : fichier vérifié, en attente de la confirmation

function closeTake() {
  takeFile = null;
  $("takeBox").reset();
  $("takeBox").hidden = true;
  $("takeConfig").replaceChildren();
  $("joinTake").hidden = false;
  if (!adminPending) $("publishBtn").hidden = false;
}

// Fichier choisi (ou version plus récente lue par Publier…) : signé par une clé de sa propre chaîne, où figure la clé
// de ce poste (non retirée). Une autre rédaction n'est reprise que si ce poste n'a encore rien publié (adjoint qui
// vient de créer sa clé) ; une version plus ancienne que la dernière publiée d'ici, jamais.
async function startTake(text) {
  const msg = $("takeMsg");
  closeTake();
  closePublish();
  msg.textContent = "";
  const read = redactionRead(text);
  const res = read.ok ? await redactionVerify(read.file, null) : read;
  if (!res.ok) { adminSay(msg, t("admin.take.bad"), "err"); return; }
  const admin = await adminGet();
  if (!admin) return;
  const p = res.payload;
  if (!res.keys.includes(admin.myPub)) { adminSay(msg, t("admin.take.notInChain"), "err"); return; }
  if (p.newsroom.id !== admin.newsroom.id && (Number(admin.lastPublished) || 0) > 0) { adminSay(msg, t("admin.take.otherNewsroom"), "err"); return; }
  if (p.version < (Number(admin.lastPublished) || 0)) { adminSay(msg, t("admin.take.older", { n: admin.lastPublished }), "err"); return; }
  const info = await inPlaceFromText(text, { newsroom: p.newsroom });
  takeFile = { payload: p };
  // Seule garantie de la reprise : l'empreinte de la clé qui signe, que l'admin compare à celle qu'il connaît (le nom,
  // le libellé et la version viennent du fichier lui-même). Elle seule en gras.
  const [before, after = ""] = t("admin.take.info", { name: p.newsroom.name, n: p.version, label: info.label, date: adminLongDate(p.publishedAt), fp: "\u0000" }).split("\u0000");
  const fp = document.createElement("strong");
  fp.className = "adm-take-fp";
  fp.textContent = res.fingerprint;
  $("takeInfo").replaceChildren(before, fp, after);
  const config = redactionObj(p.config);
  const contains = Array.isArray(config.contains) ? config.contains : [];
  const parts = EXPORT_PARTS.filter((part) => contains.includes(part) || (part === "agencies" && Array.isArray(config.agencies)));
  if (p.carnet) parts.push("carnet");
  $("takeConfig").replaceChildren(...parts.map((part) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = t(part === "carnet" ? "admin.book.title" : "redaction.apply.part." + part);
    li.append(name, " ", part === "carnet" ? t("redaction.apply.carnet") : partDetail(part, config));
    return li;
  }));
  $("takeReadRow").hidden = !p.carnet;
  $("takePassRow").hidden = !p.carnet || Boolean(adminPass); // phrase d'admin gardée pour la visite : pas redemandée
  $("takeBox").hidden = false;
  $("publishBtn").hidden = true; // une seule action principale : Reprendre
  $("joinTake").hidden = true;
  (p.carnet ? $("takeRead") : $("takeGo")).focus();
}
const pickTake = () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  $("takeMsg").textContent = "";
  const text = await RedactionFile.pickText();
  if (text !== null) await startTake(text);
});
$("takeBtn").addEventListener("click", pickTake);
$("joinTake").addEventListener("click", pickTake);
$("takeCancel").addEventListener("click", () => {
  closeTake();
  $("takeMsg").textContent = "";
  ($("edJoin").hidden ? $("takeBtn") : $("joinTake")).focus();
});

// Chaîne reprise : celle du fichier, plus ce que ce poste n'a pas encore publié (clés ajoutées en attente, retraits),
// qui partira à la publication suivante. Un retrait local n'est jamais perdu par une reprise.
function takenKeys(fileKeys, localKeys) {
  const out = fileKeys.map((k) => {
    const mine = localKeys.find((x) => x.pub === k.pub);
    return mine && mine.revokedAt && !k.revokedAt ? { ...k, revokedAt: mine.revokedAt, revoking: true } : { ...k };
  });
  for (const k of localKeys) if (k.pending && !out.some((x) => x.pub === k.pub)) out.push({ ...k });
  return out;
}

// Fiches du carnet publié : { people: [{ id, rev, … }] } ; rid et rev gardés, provenance « fichier publié ».
function takenEntries(data) {
  if (!data || !Array.isArray(data.people)) throw new Error("bad-envelope");
  const out = [], seen = new Set();
  for (const raw of data.people) {
    if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id || raw.id.length > 100 || seen.has(raw.id)) continue;
    let f;
    try { f = Carnet.normalize(raw); } catch (_) { continue; }
    delete f.origin;
    seen.add(raw.id);
    const now = Date.now();
    const ts = (v) => (Number.isFinite(v) ? v : now);
    out.push({ ...f, id: raw.id, rev: Number.isInteger(raw.rev) && raw.rev >= 0 ? raw.rev : 0, created: ts(raw.created), modified: ts(raw.modified), from: "published" });
  }
  return out;
}

// Carnet repris : celui du fichier, plus ce que ce poste n'a pas encore publié (une publication refusée parce qu'une
// version plus récente existe mène ici) : une fiche absente du fichier et modifiée depuis la dernière publication (ou
// reprise) de ce poste, ou une fiche dont la révision d'ici est plus haute que celle du fichier. Une fiche absente du
// fichier et pas touchée depuis a été retirée par un autre admin : elle ne revient pas. Rend { people, kept }.
function takenBook(fileEntries, localEntries, since) {
  const local = Array.isArray(localEntries) ? localEntries.filter((x) => x && typeof x.id === "string") : [];
  let kept = 0;
  const people = fileEntries.map((f) => {
    const mine = local.find((x) => x.id === f.id);
    if (mine && (Number(mine.rev) || 0) > f.rev) { kept++; return { ...mine }; }
    return f;
  });
  const inFile = new Set(fileEntries.map((f) => f.id));
  for (const x of local) if (!inFile.has(x.id) && (Number(x.modified) || 0) > since) { kept++; people.push({ ...x }); }
  return { people, kept };
}

$("takeBox").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("takeMsg");
  adminRun(msg, "admin.err.generic", async () => {
    if (!takeFile) return;
    const p = takeFile.payload;
    let s = null, read = null, people = null, kept = 0, pass = null;
    if (p.carnet) {
      const readPass = $("takeRead").value;
      pass = adminPass || $("takePass").value;
      if (!readPass) { adminSay(msg, t("admin.read.empty"), "err"); $("takeRead").focus(); return; }
      if (!pass) { adminSay(msg, t("admin.err.empty"), "err"); $("takePass").focus(); return; }
      adminSay(msg, t("admin.working"), "info");
      const admin = await adminGet();
      if (!admin) return;
      try { s = await bookSession(admin, pass); } catch (err) {
        if (err && err.message === "bad-passphrase") {
          if (pass === adminPass) { forgetPass(); $("takePassRow").hidden = false; } // gardée, mais n'ouvre plus : redemandée
          adminSay(msg, t("admin.err.badPass"), "err");
          $("takePass").select();
          return;
        }
        throw err;
      }
      const env = p.carnet;
      let salt;
      try { ({ salt } = carnetEnvelopeParts(env)); } catch (_) { adminSay(msg, t("admin.take.bad"), "err"); return; }
      if (env.v !== 2) { adminSay(msg, t("admin.take.bad"), "err"); return; }
      const kdf = { m: env.kdf.m, t: env.kdf.t, p: env.kdf.p };
      const raw = await carnetArgon2Raw(readPass, salt, kdf);
      try {
        let data;
        try { data = await openCarnetWithKey(env, await carnetImportKey(raw)); } catch (err) {
          if (err && err.message === "bad-passphrase") { adminSay(msg, t("admin.take.badRead"), "err"); $("takeRead").select(); return; }
          throw err;
        }
        people = takenEntries(data);
        read = { salt: env.kdf.salt, kdf, keyRaw: bytesToBase64(raw) };
      } finally { raw.fill(0); }
    }
    // Parties de la configuration publiée : la base des changements à publier.
    const config = redactionObj(p.config), contains = Array.isArray(config.contains) ? config.contains : [];
    const fileParts = EXPORT_PARTS.filter((part) => (!Array.isArray(config.contains) || contains.includes(part)) && part in config);
    const next = await adminUpdate(async (cur) => {
      const out = { ...cur, newsroom: { id: p.newsroom.id, name: String(p.newsroom.name || "") }, keys: takenKeys(p.keys, cur.keys),
        lastPublished: p.version, lastPublishedAt: Date.parse(p.publishedAt) || Date.now(), publishedConfig: publishedParts(null, config, fileParts) };
      delete out.joining; // adjoint : la rédaction est rejointe
      if (people) {
        // Le carnet d'ici : celui ouvert dans la page (le plus récent), sinon celui lu avec la phrase d'admin.
        const here = book && book.myPub === cur.myPub ? book : (s.data && typeof s.data === "object" ? s.data : {});
        const taken = takenBook(people, here.people, Number(cur.lastPublishedAt) || 0);
        kept = taken.kept;
        const rids = new Set(taken.people.map((x) => x.id));
        const dismissed = (Array.isArray(here.dismissed) ? here.dismissed : []).filter((d) => typeof d === "string" && d.split("\n").every((rid) => rids.has(rid)));
        openBook(cur, { ...s, data: { people: taken.people, read, dismissed, published: revsOf(people) } });
        out.carnetSealed = await sealBook(book);
        out.readSalt = read.salt;
        out.bookChanges = bookChanges(book, out);
        book.known = out.carnetSealed.data;
      }
      return out;
    });
    if (!next) return;
    closeTake();
    if (pass) adminPass = pass; // phrase vérifiée : gardée pour la visite
    await render();
    const done = t("admin.take.done", { n: p.version, next: p.version + 1 });
    adminSay(msg, kept ? done + " " + t("admin.take.kept", { n: kept }) : done, "ok");
  });
});
$("takeBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("takeCancel").click(); } });

/* ---------- Démarrage ---------- */
// Case décochée, clé créée ou restaurée ailleurs, langue changée : la page suit.
chrome.storage.local.onChanged.addListener((c) => {
  if (c[LANG_KEY]) { loadLang().then(() => { applyI18n(); document.title = t("admin.title"); return render(); }).catch(() => {}); return; }
  if (c[REDACTION_ENABLED_KEY]) { render().catch(() => {}); return; }
  if (c[REDACTION_ADMIN_KEY] && Boolean(c[REDACTION_ADMIN_KEY].oldValue) !== Boolean(c[REDACTION_ADMIN_KEY].newValue)) render().catch(() => {});
});

// Configuration changée dans la fenêtre pendant que la page est ouverte : les comptes des parties et de la ligne
// d'édition suivent (une fois, après une courte pause).
let configTimer = 0;
chrome.storage.local.onChanged.addListener((c) => {
  if (Object.keys(c).every((k) => k === REDACTION_ADMIN_KEY || k === LANG_KEY || k === REDACTION_ENABLED_KEY)) return;
  clearTimeout(configTimer);
  configTimer = setTimeout(() => { if (!$("adminView").hidden && !adminBusy) renderParts().catch(() => {}); }, 300);
});
// Retour sur l'onglet (configuration réglée entre-temps dans la fenêtre) : les comptes des parties suivent.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !$("adminView").hidden && !adminBusy) renderParts().catch(() => {});
});

(async () => {
  await loadLang();
  applyI18n();
  document.title = t("admin.title");
  await render();
  document.body.dataset.ready = "1";
})();
