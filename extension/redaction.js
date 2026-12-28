/* ---------- Page Rédaction (côté admin) ----------
   Ouverte par « Je publie la configuration de ma rédaction… » (Options, case « Configuration de la rédaction » cochée).
   Case décochée : la page ne propose rien et ne lit aucun fichier.
   redactionAdmin : { newsroom: { id, name }, keys: [{ pub, label, addedAt, … }] (chaîne de redaction-format.js),
     myPub, privSealed (sealCarnet({ priv: base64 pkcs8 }, phrase d'admin)), lastPublished (dernière version publiée
     depuis ce poste, 0 sinon), carnetSealed? et readKdf? (carnet de la rédaction, étape suivante) }.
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

const adminGet = async () => (await chrome.storage.local.get(REDACTION_ADMIN_KEY))[REDACTION_ADMIN_KEY] || null;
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
  if (!on || !admin) { closePublish(); return; }
  $("nrTitle").textContent = admin.newsroom.name;
  $("keyFp").textContent = await redactionFingerprint(admin.myPub);
  renderPubState(admin);
  await renderParts();
}

function renderPubState(admin) {
  $("pubState").textContent = admin.lastPublished > 0
    ? t("admin.pub.last", { n: admin.lastPublished, date: adminLongDate(admin.lastPublishedAt) })
    : t("admin.pub.never");
}

// Parties de la configuration, avec ce qui partira ; le choix fait dans la page reste le temps de la page.
async function renderParts() {
  const box = $("partList");
  const was = new Map([...box.querySelectorAll("input")].map((b) => [b.value, b.checked]));
  const c = await buildConfigExport([...EXPORT_PARTS]);
  const detail = {
    settings: t("admin.config.count.settings"),
    agencies: tn("admin.config.count.agencies", c.agencies.length, { n: c.agencies.length }),
    folders: tn("admin.config.count.folders", c.folders.length, { n: c.folders.length }),
    selections: tn("admin.config.count.selections", (c.selections || []).length, { n: (c.selections || []).length }),
  };
  box.replaceChildren(...EXPORT_PARTS.map((part) => {
    const row = document.createElement("label");
    row.className = "import-part";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = part;
    input.checked = was.has(part) ? was.get(part) : true;
    input.addEventListener("change", closePublish); // le résumé ouvert ne vaut plus
    const name = document.createElement("strong");
    name.textContent = t("redaction.apply.part." + part);
    const help = document.createElement("span");
    help.className = "help small";
    help.textContent = detail[part];
    const text = document.createElement("span");
    text.append(name, " ", help);
    row.append(input, " ", text);
    return row;
  }));
}

/* ---------- Créer la clé ---------- */
$("createForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("createMsg");
  adminRun(msg, "admin.err.generic", async () => {
    const name = $("nrName").value.trim(), label = $("nrLabel").value.trim() || "Admin";
    const p1 = $("adPass1").value, p2 = $("adPass2").value;
    if (!name) { adminSay(msg, t("admin.err.name"), "err"); $("nrName").focus(); return; }
    if (p1.length < MIN_PASS) { adminSay(msg, t("admin.err.short"), "err"); $("adPass1").focus(); return; }
    if (p1 !== p2) { adminSay(msg, t("carnet.err.mismatch"), "err"); $("adPass2").focus(); return; }
    if (await adminGet()) { await render(); return; } // créée entre-temps dans un autre onglet
    adminSay(msg, t("admin.working"), "info");
    const { pub, priv } = await redactionGenerateKey();
    let privSealed;
    try { privSealed = await sealCarnet({ priv: bytesToBase64(priv) }, p1); } finally { priv.fill(0); }
    const admin = { newsroom: { id: crypto.randomUUID(), name }, keys: [{ pub, label, addedAt: Date.now() }], myPub: pub, privSealed, lastPublished: 0 };
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: admin });
    $("createForm").reset();
    msg.textContent = "";
    await render();
    adminSay($("keyMsg"), t("admin.create.done"), "ok");
    $("backupKey").focus();
  });
});

/* ---------- Sauvegarde et restauration de la clé ---------- */
$("backupKey").addEventListener("click", async () => {
  const admin = await adminGet();
  if (!admin) return;
  const file = { kind: REDACTION_KEY_KIND, newsroom: admin.newsroom, pub: admin.myPub, privSealed: admin.privSealed };
  downloadFile(REDACTION_KEY_FILE, JSON.stringify(file, null, 2), "application/json");
  adminSay($("keyMsg"), t("admin.key.saved"), "ok");
});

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
    // La chaîne de clés complète vient du fichier publié (« Reprendre », étape suivante) ; d'ici là, la clé seule.
    const { newsroom, pub, privSealed } = restoreFile;
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: { newsroom, keys: [{ pub, label: "Admin", addedAt: Date.now() }], myPub: pub, privSealed, lastPublished: 0 } });
    restoreFile = null;
    $("restoreBox").hidden = true;
    msg.textContent = "";
    await render();
    adminSay($("keyMsg"), t("admin.key.restored"), "ok");
  });
});

/* ---------- Publier ---------- */
// Texte d'un fichier en place, lu sans confiance → { version, payload, label, publishedAt }, { version: 0 } pour un
// fichier vide (tout juste créé par le sélecteur), ou { error: "unreadable" | "newsroom" }. Un fichier illisible n'est
// jamais remplacé : il est peut-être en cours d'écriture par un autre poste, ou ce n'est pas un fichier de rédaction.
async function inPlaceFromText(text, admin) {
  if (!String(text || "").trim()) return { version: 0, payload: null };
  const read = redactionRead(text);
  if (!read.ok) return { error: "unreadable" };
  const p = read.payload;
  if (p.newsroom.id !== admin.newsroom.id) return { error: "newsroom" };
  // Qui l'a signé : l'entrée de la chaîne dont l'empreinte est sig.key.
  const signer = await redactionFindByFingerprint(p.keys.map((k) => k.pub), read.file.sig.key);
  const entry = p.keys.find((k) => k.pub === signer);
  return { version: p.version, payload: p, label: (entry && entry.label) || read.file.sig.key, publishedAt: p.publishedAt };
}
// Fichier en place, relu par le descripteur gardé : { first: true, version: 0 } (aucun descripteur : première
// publication, ou sans l'API), { error: "denied" | "missing" }, ou ce que rend inPlaceFromText.
async function readInPlace(admin) {
  const r = await RedactionFile.readWritten({ ask: true });
  if (!r.ok) return r.reason === "none" ? { first: true, version: 0 } : { error: r.reason === "denied" ? "denied" : "missing" };
  return inPlaceFromText(r.text, admin);
}

// Arrêt si le fichier en place ne permet pas de publier ; rend vrai si on peut continuer.
function inPlaceAllows(inPlace, admin, { elsewhere = true } = {}) {
  const msg = $("pubMsg");
  if (inPlace.error) {
    const key = { denied: "admin.pub.denied", missing: "admin.pub.readFailed", newsroom: "admin.pub.otherNewsroom", unreadable: "admin.pub.unreadable" }[inPlace.error];
    adminSay(msg, t(key), "err");
    $("pubElsewhereLine").hidden = !elsewhere;
    return false;
  }
  if (inPlace.version > (Number(admin.lastPublished) || 0)) {
    adminSay(msg, t("admin.pub.newer", { label: inPlace.label, date: adminLongDate(inPlace.publishedAt) }), "err");
    return false;
  }
  return true;
}

const checkedParts = () => [...$("partList").querySelectorAll("input:checked")].map((b) => b.value);

function closePublish() {
  adminPending = null;
  $("publishBox").hidden = true;
  $("pubManual").hidden = true;
  $("pubConfirm").hidden = true;
  $("pubPass").value = "";
}

// Résumé des changements contre la configuration en place (même rédaction), sinon tout est nouveau ; puis la phrase.
function showSummary(inPlace) {
  const { config, parts } = adminPending;
  const before = inPlace && inPlace.payload ? redactionObj(inPlace.payload.config) : null;
  $("pubSummaryTitle").textContent = before ? t("admin.pub.summarySince", { n: inPlace.version }) : t("admin.pub.summaryFirst");
  $("pubSummary").replaceChildren(...parts.map((part) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = t("redaction.apply.part." + part);
    li.append(name, " ", redactionCountText(part, before ? before[part] : null, config[part]));
    return li;
  }));
  adminPending.inPlace = inPlace;
  $("pubManual").hidden = true;
  $("pubConfirm").hidden = false;
  $("publishGo").hidden = false;
  $("pubPass").focus();
}

async function startPublish() {
  const msg = $("pubMsg");
  closePublish();
  msg.textContent = "";
  $("pubElsewhereLine").hidden = true;
  const admin = await adminGet();
  if (!admin) return;
  const parts = checkedParts();
  if (!parts.length) { adminSay(msg, t("admin.pub.noPart"), "err"); return; }
  const inPlace = await readInPlace(admin);
  if (!inPlaceAllows(inPlace, admin)) return;
  adminPending = { config: await buildConfigExport(parts), parts, manual: false };
  $("publishBox").hidden = false;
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
  showSummary(inPlace);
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
  showSummary(api ? inPlace : { ...inPlace, first: true });
}));
$("pubSkipInPlace").addEventListener("click", () => { if (adminPending) { $("pubMsg").textContent = ""; showSummary({ first: true, version: 0 }); } });

async function confirmPublish() {
  const msg = $("pubMsg");
  if (!adminPending || !adminPending.inPlace) return;
  const pass = $("pubPass").value;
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
    if (err && err.message === "bad-passphrase") { adminSay(msg, t("admin.pub.badPass"), "err"); $("pubPass").select(); return; }
    throw err;
  }
  let text, version;
  try {
    // Relu juste avant d'écrire : un autre admin a pu publier depuis le résumé, et l'emplacement tout juste choisi
    // peut être le fichier déjà publié (nouveau poste, autre emplacement, descripteur perdu). Sans l'API : le fichier
    // choisi à la main (ou rien) tient lieu de fichier en place.
    const inPlace = target === "download" ? adminPending.inPlace : await readInPlace(admin);
    if (!inPlaceAllows(inPlace, admin)) { await dropPicked(); closePublish(); return; }
    version = Math.max(Number(admin.lastPublished) || 0, inPlace.version || 0) + 1;
    const payload = { newsroom: admin.newsroom, version, publishedAt: new Date().toISOString(), keys: admin.keys, config: adminPending.config };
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
  const now = await adminGet();
  const next = { ...now, lastPublished: version, lastPublishedAt: Date.now() };
  await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: next });
  closePublish();
  renderPubState(next);
  adminSay(msg, t("admin.pub.done", { n: version }), "ok");
  $("publishBtn").focus();
}

$("publishBtn").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", startPublish));
$("publishBox").addEventListener("submit", (e) => { e.preventDefault(); adminRun($("pubMsg"), "admin.pub.error", confirmPublish); });
$("publishCancel").addEventListener("click", () => { closePublish(); $("pubMsg").textContent = ""; $("publishBtn").focus(); });
$("publishBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("publishCancel").click(); } });
// Fichier en place introuvable, refusé ou d'une autre rédaction : choisir un nouvel emplacement (le suivant oublié).
$("pubElsewhere").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", async () => {
  await RedactionFile.forget("write");
  await startPublish();
}));

/* ---------- Démarrage ---------- */
// Case décochée, clé créée ou restaurée ailleurs, langue changée : la page suit.
chrome.storage.local.onChanged.addListener((c) => {
  if (c[LANG_KEY]) { loadLang().then(() => { applyI18n(); document.title = t("admin.title"); return render(); }).catch(() => {}); return; }
  if (c[REDACTION_ENABLED_KEY]) { render().catch(() => {}); return; }
  if (c[REDACTION_ADMIN_KEY] && Boolean(c[REDACTION_ADMIN_KEY].oldValue) !== Boolean(c[REDACTION_ADMIN_KEY].newValue)) render().catch(() => {});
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
