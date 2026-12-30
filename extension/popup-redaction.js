/* ---------- Configuration de la rédaction (côté iconographe) ----------
   Facultative et désactivée par défaut (redactionEnabled absent ou faux). Décochée : l'encart est masqué et aucun
   fichier n'est lu (RedactionFile n'est pas même consulté). Cochée et pas encore reliée : deux étapes, 1 « Code
   d'invitation » (redactionInviteDecode ; reconnu : « ✓ nom de la rédaction »), 2 « Fichier de la rédaction » :
   « Choisir le fichier… » (descripteur gardé par redaction-file.js) ou, sans showOpenFilePicker, « Importer le
   fichier… » (lu une fois). Un fichier reçu avant le code (import ordinaire, ou choisi d'abord) attend le code.
   Les deux réunis : vérification (redactionVerify, avant tout déchiffrement) avec la confiance de départ du code
   ({ newsroomId du code, keys: [], pinFp: empreinte du code }), sans confirmation à l'œil ; un fichier d'une autre
   rédaction ou d'une autre clé est refusé (« Ce code ne correspond pas à ce fichier »), rien n'est enregistré.
   Accepté : la clé de lecture du code va dans chrome.storage.session (redactionReadKey = { newsroomId, keyId,
   keyRaw }, jamais sur le disque ; le carnet la range dans ses métadonnées chiffrées à la première application de la
   partie Carnet), la confiance est retenue (redactionTrust) et le dialogue d'application s'ouvre (redactionOpenApply).
   Carnet désactivé : « Activer le carnet pour recevoir les fiches de la rédaction » est proposé aussitôt.
   lastVersion reste à la dernière version appliquée (0 tant que rien ne l'a été).
   redactionTrust : { newsroomId, name, keys, revoked, lastVersion, appliedAt, lastCheck, lastSeenVersion,
   publishedAt (de lastSeenVersion), mode: "linked" | "manual", carnetLost? }.
   carnetLost : le carnet qui contenait celui de la rédaction a été remplacé (import de configuration, popup-backup.js).
   La version déjà appliquée est alors acceptée de nouveau, avec sa seule partie Carnet ; une version plus ancienne
   reste refusée. Effacé quand la partie Carnet est appliquée, ou quand la version vue n'a plus de carnet.
   redactionBase : { agencies?, folders?, selections?, settings? } — chaque partie telle qu'elle était dans la dernière
   version appliquée pour cette partie (point de départ de la fusion à trois points, redaction-merge.js) ; agencyFolders :
   la dernière version appliquée des agences donnait-elle leur dossier (partie Dossiers partagée) ?
   redactionPendingCarnet : { newsroomId, version, envelope } — partie Carnet cochée, reprise par le carnet.
   Délier oublie le descripteur, la confiance, la clé de lecture en session, la partie Carnet en attente et les bases de
   la fusion (redactionBase) ; ce qui a été appliqué reste. Décocher garde la confiance. */
const REDACTION_ON_KEY = "redactionEnabled", REDACTION_TRUST_KEY = "redactionTrust";
const REDACTION_BASE_KEY = "redactionBase", REDACTION_PENDING_CARNET_KEY = "redactionPendingCarnet";
const REDACTION_DAY_MS = 86_400_000; // lecture automatique : une fois par 24 h au plus
const REDACTION_READ_KEY = "redactionReadKey"; // chrome.storage.session : clé de lecture du code d'invitation
// chrome.storage.session : les étapes en cours d'un poste pas encore relié ({ code, held }), pour que fermer la fenêtre
// (popup refermée par un clic ailleurs, ou par le sélecteur de fichier) ne perde ni le code collé ni le fichier choisi.
// En mémoire seulement (jamais sur le disque) ; effacées une fois relié, à Annuler, à Délier ou case décochée.
const REDACTION_STEPS_KEY = "redactionStepsDraft";
const redactionOn = document.getElementById("redactionOn");
const redactionBox = document.getElementById("redactionBox");
const redactionMsg = document.getElementById("redactionMsg");
const redactionSteps = document.getElementById("redactionSteps");
const redactionCode = document.getElementById("redactionCode");
const redactionApply = document.getElementById("redactionApply");
let redactionInvite = null; // code d'invitation reconnu dans l'étape 1 : { newsroom, fp, readKey }
let redactionHeld = null; // fichier reçu avant le code (ou refusé avec ce code) : { text, mode }
let redactionBusy = false;
let redactionLastPayload = null; // dernier payload valide lu dans cette fenêtre (Voir ne relit pas le fichier)
let redactionChecked = null; // résultat de la lecture à l'ouverture : { status, reason } (null tant qu'elle n'est pas finie)
// Import ordinaire d'un fichier de rédaction, case décochée : l'encart est montré le temps de coller le code, sans
// rien enregistrer ; la case n'est cochée (redactionEnabled) qu'une fois le poste relié.
let redactionTempOn = false;
watchHeldErrors(); // une erreur de l'encart reste jusqu'à la prochaine action
// Empreinte de la clé qui a signé chaque payload vérifié (revérifiée contre les révocations au moment d'appliquer).
const redactionSigners = new WeakMap();

// redactionTrust relu puis écrit en une fois : fn(confiance actuelle) rend la nouvelle (ou null : rien). Une confiance
// lue avant la lecture du fichier n'est jamais réécrite telle quelle (autre fenêtre entre-temps).
async function redactionTrustUpdate(fn) {
  const cur = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY];
  if (!cur) return null;
  const next = fn(cur);
  if (next) await chrome.storage.local.set({ [REDACTION_TRUST_KEY]: next });
  return next;
}

// « il y a 2 h » : depuis la dernière vérification.
function redactionWhen(ts) {
  const min = Math.floor((Date.now() - ts) / 60000);
  if (min < 1) return t("opt.redaction.when.now");
  if (min < 60) return t("opt.redaction.when.min", { n: min });
  if (min < 24 * 60) return t("opt.redaction.when.hours", { n: Math.floor(min / 60) });
  return t("opt.redaction.when.date", { date: formatDay(ts) });
}

const redactionUsesPicker = (trust) => (trust ? trust.mode === "linked" : RedactionFile.supported());

async function renderRedaction() {
  const d = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_TRUST_KEY, REDACTION_ADMIN_KEY]);
  const on = d[REDACTION_ON_KEY] === true || redactionTempOn, trust = d[REDACTION_TRUST_KEY] || null;
  // La page Rédaction, par le même bouton : une clé créée ici, « Administrer la rédaction » (bouton) ; un ordinateur
  // relié sans clé, le lien discret « Devenir admin… » (sans délier) ; sinon le lien du premier départ. Le menu de
  // l'icône a aussi « Administrer la rédaction » dès que la case est cochée (background.js).
  const admin = document.getElementById("redactionAdminOpen");
  admin.dataset.i18n = d[REDACTION_ADMIN_KEY] ? "opt.redaction.manage" : trust ? "opt.redaction.becomeAdmin" : "opt.redaction.admin";
  admin.textContent = t(admin.dataset.i18n);
  admin.className = d[REDACTION_ADMIN_KEY] ? "secondary" : "link inline";
  redactionOn.checked = on;
  document.getElementById("redactionOnHelp").hidden = on; // à quoi elle sert : tant qu'elle n'est pas cochée
  redactionBox.hidden = !on;
  if (!on) { redactionResetSteps(); document.getElementById("redactionCarnetOffer").hidden = true; return; } // décochée : aucun appel au fichier
  const picker = redactionUsesPicker(trust);
  const link = document.getElementById("redactionLink"), state = document.getElementById("redactionState");
  // Pas encore relié : les deux étapes (code, puis fichier). Relié par le sélecteur : « Vérifier maintenant ».
  // Importé : « Importer la configuration de la rédaction… » reste, avec le rappel.
  // Ordinateur d'admin (clé créée ici) pas relié : pas d'étapes pour se relier à sa propre rédaction, seulement
  // « Administrer la rédaction » (sauf un fichier de rédaction qui attend son code, venu de l'import ordinaire).
  const ownAdmin = Boolean(d[REDACTION_ADMIN_KEY]) && !redactionHeld && !redactionTempOn;
  redactionSteps.hidden = Boolean(trust) || ownAdmin;
  if (trust) redactionResetSteps();
  document.getElementById("redactionPick").textContent = t(picker ? "opt.redaction.pick" : "opt.redaction.pickImport");
  document.getElementById("redactionStepsCancel").hidden = Boolean(trust) || (!redactionHeld && !redactionTempOn);
  link.textContent = t("opt.redaction.import");
  link.hidden = !trust || picker;
  document.getElementById("redactionCheck").hidden = !trust || !picker;
  redactionSyncFix(trust && picker);
  document.getElementById("redactionUnlink").hidden = !trust;
  document.getElementById("redactionManualNote").hidden = !trust || picker;
  state.hidden = !trust;
  if (trust) {
    // « ✓ Relié à « … » », puis, en petit, la version vue et la dernière vérification. Version vue pas encore appliquée
    // (dialogue ouvert, ou « Plus tard ») : pas de ✓, « version 2 à appliquer ».
    const pending = (Number(trust.lastSeenVersion) || 0) > (Number(trust.lastVersion) || 0);
    const head = document.createElement("strong");
    head.className = "redaction-linked";
    head.textContent = t(pending ? "opt.redaction.linkedPending" : "opt.redaction.linked", { name: trust.name });
    const bits = [t(pending ? "opt.redaction.state.toApply" : "opt.redaction.state.version", { n: trust.lastSeenVersion, date: formatDay(trust.publishedAt) })];
    if (trust.lastCheck) bits.push(t("opt.redaction.state.checked", { when: redactionWhen(trust.lastCheck) }));
    const meta = document.createElement("span");
    meta.className = "redaction-meta";
    meta.textContent = bits.join(" · ");
    state.replaceChildren(head, meta);
  }
  // Étapes en cours gardées en session : reprises une fois, après tout le reste (rien n'est réécrit sans brouillon).
  if (!trust && !ownAdmin) redactionRestoreSteps().catch(() => {}); // sans attendre : les Options s'ouvrent tout de suite
}

// Problème de fichier d'un poste relié par le sélecteur (dernière lecture) : « Vérifier maintenant » devient
// « Réessayer » (ou « Autoriser de nouveau » quand Chrome bloque la lecture), et « Choisir de nouveau le fichier… »
// garde la liaison. Plus de problème : les deux reviennent comme avant.
let redactionProblem = null;
const REDACTION_RETRY = { missing: "opt.redaction.retry", offline: "opt.redaction.retry", format: "opt.redaction.retry", denied: "opt.redaction.allowAgain" };
const REDACTION_REPICK = ["missing", "offline", "denied", "none", "foreign", "newsroom", "unknown-key"];
function redactionSyncFix(linkedByPicker) {
  const check = document.getElementById("redactionCheck");
  const key = linkedByPicker && REDACTION_RETRY[redactionProblem] || "opt.redaction.check";
  // Écrit seulement s'il change : réécrire le texte d'un bouton à chaque rendu fait sauter le défilement des Options
  // (ancrage du défilement de Chromium) juste après l'ouverture sur « Photographes ».
  if (check.dataset.i18n !== key) { check.dataset.i18n = key; check.textContent = t(key); }
  const repick = !(linkedByPicker && REDACTION_REPICK.includes(redactionProblem));
  if (document.getElementById("redactionRepick").hidden !== repick) document.getElementById("redactionRepick").hidden = repick;
}
const redactionNoteProblem = (ev) => {
  redactionProblem = ev && (ev.status === "missing" || ev.status === "refused") ? (ev.status === "missing" ? (ev.reason === "offline" ? "offline" : "missing") : ev.reason) : null;
};

// Une erreur reste jusqu'à la prochaine action (holdError, shared.js) ; le reste se replie.
function redactionSay(text, kind) { if (kind === "err") holdError(redactionMsg, text); else flash(text, redactionMsg, kind); }
const redactionRefused = (reason) => t("opt.redaction.refused." + reason);

// Étapes en cours gardées en session (code collé, fichier reçu), reprises à la réouverture de la fenêtre.
function redactionSaveSteps() {
  const code = redactionCode.value;
  const draft = code || redactionHeld ? { code, held: redactionHeld } : null;
  (draft ? chrome.storage.session.set({ [REDACTION_STEPS_KEY]: draft }) : chrome.storage.session.remove(REDACTION_STEPS_KEY)).catch(() => {});
}
let redactionStepsRestored = false;
async function redactionRestoreSteps() {
  if (redactionStepsRestored) return;
  redactionStepsRestored = true;
  const draft = (await chrome.storage.session.get(REDACTION_STEPS_KEY).catch(() => ({})))[REDACTION_STEPS_KEY];
  if (!draft || typeof draft !== "object" || redactionHeld || redactionCode.value) return;
  if (draft.held && typeof draft.held.text === "string" && (draft.held.mode === "linked" || draft.held.mode === "manual")) {
    redactionHeld = { text: draft.held.text, mode: draft.held.mode };
    redactionStepSay("redactionFileState", t("opt.redaction.file.held"), "ok");
    document.getElementById("redactionStepsCancel").hidden = false;
  }
  if (typeof draft.code === "string" && draft.code) {
    redactionCode.value = draft.code;
    redactionCode.dispatchEvent(new Event("input"));
  }
}

// Étapes vidées : code, fichier en attente (son descripteur oublié s'il venait du sélecteur), messages.
function redactionResetSteps() {
  chrome.storage.session.remove(REDACTION_STEPS_KEY).catch(() => {});
  if (redactionHeld && redactionHeld.mode === "linked") RedactionFile.forget("read").catch(() => {});
  redactionHeld = null;
  redactionInvite = null;
  redactionCode.value = "";
  for (const id of ["redactionCodeState", "redactionFileState"]) { const el = document.getElementById(id); el.textContent = ""; el.className = "status"; delete el.dataset.held; }
}
const redactionStepSay = (id, text, kind) => {
  const el = document.getElementById(id);
  if (kind === "err") { holdError(el, text); return; }
  delete el.dataset.held;
  el.className = "status" + (kind ? " " + kind : "");
  el.textContent = text;
};
// Code reconnu, mais un fichier vient d'être refusé avec lui : le nom de la rédaction reste, sans ✓ ni vert.
function redactionCodeNeutral() {
  if (redactionInvite) redactionStepSay("redactionCodeState", t("opt.redaction.code.seen", { name: redactionInvite.newsroom.name || redactionInvite.newsroom.id }));
}

// Texte d'un fichier → vérifié avec la confiance du poste (null : première liaison). Rend le résultat de redactionVerify.
async function redactionCheckText(text, trust) {
  const read = redactionRead(text || "");
  if (!read.ok) return read;
  // carnetLost : la version appliquée n'est pas « la même » (sa partie Carnet est à reprendre) ; une plus ancienne, si.
  const last = trust && trust.carnetLost === true && Number.isInteger(trust.lastVersion) && trust.lastVersion > 0 ? trust.lastVersion - 1 : trust && trust.lastVersion;
  return redactionVerify(read.file, trust && { newsroomId: trust.newsroomId, keys: trust.keys, revoked: trust.revoked || [], lastVersion: last });
}

// Fichier et code réunis : vérifié avec la confiance de départ du code (empreinte épinglée), sans confirmation à l'œil.
// Refusé : rien n'est enregistré ; « autre rédaction » ou « autre clé » se disent « ce code ne correspond pas à ce
// fichier » (le fichier attend alors un autre code, ou un autre fichier), un fichier illisible ou modifié est écarté.
// Accepté : clé de lecture en session, confiance retenue, dialogue d'application. Rend true si le poste est relié.
async function redactionLinkWith(invite, held) {
  const read = redactionRead(held.text || "");
  const res = read.ok ? await redactionVerify(read.file, redactionPinnedTrust(invite)) : read;
  if (!res.ok) {
    redactionCodeNeutral();
    if (res.reason === "unknown-key" || res.reason === "newsroom") {
      redactionSay(redactionRefused("mismatch"), "err");
      document.getElementById("redactionStepsCancel").hidden = false; // le fichier attend un autre code, ou Annuler
      return false;
    }
    redactionDropHeld();
    redactionSay(redactionRefused(res.reason), "err");
    return false;
  }
  const p = res.payload;
  // Autre fenêtre reliée entre-temps : celle-ci ne réécrit pas la confiance.
  if ((await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY]) { redactionHeld = null; redactionResetSteps(); await renderRedaction(); return false; }
  await chrome.storage.session.set({ [REDACTION_READ_KEY]: { newsroomId: invite.newsroom.id, keyId: await redactionReadKeyId(invite.readKey), keyRaw: toB64url(invite.readKey) } });
  await chrome.storage.local.set({ [REDACTION_TRUST_KEY]: {
    newsroomId: p.newsroom.id, name: p.newsroom.name || p.newsroom.id, keys: res.keys, revoked: res.revoked,
    lastVersion: 0, appliedAt: null, lastCheck: Date.now(), lastSeenVersion: p.version, publishedAt: p.publishedAt, mode: held.mode,
  }, ...(redactionTempOn ? { [REDACTION_ON_KEY]: true } : {}) }); // import ordinaire : la case n'est cochée qu'ici
  redactionTempOn = false;
  redactionHeld = null; // le descripteur choisi est celui du poste relié
  redactionResetSteps();
  redactionSigners.set(p, res.fingerprint);
  redactionLastPayload = p;
  await renderRedaction();
  // Carnet désactivé : la clé n'est qu'en mémoire du navigateur ; activer le carnet est proposé aussitôt.
  if (p.carnet && (await chrome.storage.local.get(CARNET_ON_KEY))[CARNET_ON_KEY] !== true) document.getElementById("redactionCarnetOffer").hidden = false;
  (document.getElementById("redactionCheck").hidden ? document.getElementById("redactionUnlink") : document.getElementById("redactionCheck")).focus();
  await redactionOpenApply(p, { first: true });
  return true;
}

// Fichier écarté (illisible, modifié, annulé) : son descripteur n'est pas gardé.
function redactionDropHeld() {
  if (redactionHeld && redactionHeld.mode === "linked") RedactionFile.forget("read").catch(() => {});
  redactionHeld = null;
  document.getElementById("redactionFileState").textContent = "";
  redactionSaveSteps();
}

// Fichier reçu (choisi, importé) sur un poste pas encore relié : vérifié d'abord sans code (format, signature), puis
// relié si le code est déjà là ; sinon il attend le code. Rend false si le fichier est refusé d'emblée.
async function redactionReceive(text, mode) {
  const read = redactionRead(text || "");
  const pre = read.ok ? await redactionVerify(read.file, null) : read;
  if (!pre.ok) {
    if (mode === "linked") await RedactionFile.forget("read"); // fichier refusé : son descripteur n'est pas gardé
    redactionSay(redactionRefused(pre.reason), "err");
    return false;
  }
  redactionHeld = { text, mode };
  redactionSaveSteps();
  if (redactionInvite) { await redactionLinkWith(redactionInvite, redactionHeld); return true; }
  redactionStepSay("redactionFileState", t("opt.redaction.file.held"), "ok");
  document.getElementById("redactionStepsCancel").hidden = false;
  redactionCode.focus();
  return true;
}

// Fichier lu pour un poste déjà relié → { status: "new" | "same" | "refused" | "missing", reason?, payload? }.
// Valide : la confiance suit (clés, révocations, version vue). Refusé : seule la date de vérification est écrite,
// sauf pour un fichier illisible (peut-être en cours d'écriture) ou absent : rien n'est écrit, nouvel essai à
// l'ouverture suivante.
async function redactionEvaluate(read, trust) {
  if (!read.ok) return { status: read.reason === "missing" || read.reason === "offline" ? "missing" : "refused", reason: read.reason };
  const res = await redactionCheckText(read.text, trust);
  if (!res.ok) {
    if (res.reason !== "format") await redactionTrustUpdate((cur) => ({ ...cur, lastCheck: Date.now() }));
    return { status: res.reason === "same" ? "same" : "refused", reason: res.reason };
  }
  const p = res.payload;
  if (redactionCarnetAgain(trust, p) && !p.carnet) { // plus de carnet dans cette version : rien à reprendre
    await redactionTrustUpdate((cur) => { const { carnetLost: _c, ...rest } = cur; return { ...rest, lastCheck: Date.now() }; });
    return { status: "same", reason: "same" };
  }
  // Plus ancien qu'une version déjà vue (fichier remis en place) : ni bandeau ni dialogue, la version vue reste.
  if (p.version < (Number(trust.lastSeenVersion) || 0)) {
    await redactionTrustUpdate((cur) => ({ ...cur, lastCheck: Date.now() }));
    return { status: "refused", reason: "older-seen" };
  }
  const next = await redactionTrustUpdate((cur) => (cur.newsroomId !== p.newsroom.id ? null : {
    ...cur, name: p.newsroom.name || cur.name, keys: res.keys, revoked: [...new Set([...(cur.revoked || []), ...res.revoked])], lastCheck: Date.now(),
    ...(p.version >= (Number(cur.lastSeenVersion) || 0) ? { lastSeenVersion: p.version, publishedAt: p.publishedAt } : {}) }));
  if (!next) return { status: "refused", reason: "newsroom" }; // délié ou relié ailleurs pendant la lecture
  redactionSigners.set(p, res.fingerprint);
  redactionLastPayload = p;
  return { status: "new", payload: p };
}

// Résultat d'une lecture dit dans l'encart des Options ; version nouvelle : le dialogue d'application.
async function redactionReport(ev, trust) {
  redactionNoteProblem(ev);
  redactionSyncFix(trust.mode === "linked");
  if (ev.status === "new") { await redactionOpenApply(ev.payload, { first: !trust.lastVersion }); return; }
  if (ev.status === "same") { redactionSay(t("opt.redaction.upToDate", { n: trust.lastVersion }), "ok"); return; }
  if (ev.status === "missing") { redactionSay(redactionRefused(ev.reason === "offline" ? "offline" : "missing"), "err"); return; }
  if (ev.status === "refused") redactionSay(redactionRefused(ev.reason), "err");
}

// Lit le fichier (choisi ou importé) et le traite. mode : "linked" ou "manual".
async function redactionHandle(read, mode) {
  const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY] || null;
  if (trust) {
    const ev = await redactionEvaluate(read, trust);
    await renderRedaction();
    await redactionReport(ev, trust);
    return;
  }
  if (!read.ok) { redactionSay(redactionRefused(read.reason), "err"); return; }
  await redactionReceive(read.text, mode);
}

// Vérification du fichier relié. Automatique (manual faux) : seulement si la case est cochée, le poste relié par le
// sélecteur, la dernière vérification vieille de 24 h et l'autorisation de lecture déjà donnée (sinon "prompt" : un
// clic demandera). manual : lit toujours, en demandant l'autorisation au besoin.
// Rend "none" | "same" | "new" | "refused" | "missing" | "prompt" ; le détail est dans redactionLastCheck.
let redactionLastCheck = { status: "none" };
async function redactionCheck({ manual = false } = {}) {
  redactionLastCheck = { status: "none" };
  const d = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_TRUST_KEY]);
  const trust = d[REDACTION_TRUST_KEY] || null;
  if (d[REDACTION_ON_KEY] !== true || !trust || trust.mode !== "linked") return "none";
  if (!manual) {
    if (Date.now() - (Number(trust.lastCheck) || 0) < REDACTION_DAY_MS) return "none";
    const state = await RedactionFile.state();
    if (state === "prompt") { redactionLastCheck = { status: "prompt" }; return "prompt"; }
    // Lecture bloquée par Chrome (« Bloquer »), ou fichier que le navigateur ne retrouve plus : dit à l'ouverture, avec
    // de quoi y remédier, au lieu de ne plus rien annoncer en silence.
    if (state === "denied" || state === "none") { redactionLastCheck = { status: "refused", reason: state }; return "refused"; }
    if (state !== "granted") return "none";
  }
  redactionLastCheck = await redactionEvaluate(await RedactionFile.read({ ask: manual }), trust);
  return redactionLastCheck.status;
}

// Un clic à la fois : boutons désactivés pendant la lecture.
async function redactionRun(task) {
  if (redactionBusy) return;
  redactionBusy = true;
  const buttons = redactionBox.querySelectorAll(".redaction-actions button");
  buttons.forEach((b) => { b.disabled = true; });
  redactionMsg.textContent = "";
  // Une exception (stockage plein, erreur du dialogue d'application…) n'est pas un fichier refusé : elle est notée
  // dans la console et dite sans accuser le fichier. refused.format reste aux résultats de redactionRead / redactionVerify.
  try { await task(); } catch (e) { console.error("Configuration de la rédaction :", e); redactionSay(t("opt.redaction.error"), "err"); }
  finally { redactionBusy = false; buttons.forEach((b) => { b.disabled = false; }); }
}

redactionOn.addEventListener("change", async () => {
  redactionTempOn = false;
  const on = redactionOn.checked;
  await chrome.storage.local.set({ [REDACTION_ON_KEY]: on });
  redactionMsg.textContent = "";
  await renderRedaction();
  // Décochée avec une rédaction reliée : le dire (masqué, liaison gardée) sous la case. Sans liaison, ou cochée (l'encart
  // qui s'ouvre suffit) : rien, pas même « Enregistré ».
  const keep = document.getElementById("redactionKeep");
  const linked = !on && !!(await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY];
  if (linked) flash(t("opt.redaction.keep"), keep, "ok");
  else keep.textContent = "";
});

// Choisir le fichier (étape 2, ou « Importer la configuration de la rédaction… » d'un poste relié sans sélecteur).
async function redactionPickFile() {
  const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY] || null;
  if (redactionUsesPicker(trust)) {
    const picked = await RedactionFile.pick();
    if (!picked) return; // annulé
    await redactionHandle(await RedactionFile.read({ ask: true }), "linked");
  } else {
    const text = await RedactionFile.pickText();
    if (text === null) return;
    await redactionHandle({ ok: true, text }, "manual");
  }
}
document.getElementById("redactionLink").addEventListener("click", () => redactionRun(redactionPickFile));
document.getElementById("redactionPick").addEventListener("click", () => redactionRun(async () => {
  // Le code d'abord : sans lui, le fichier choisi attend (les deux ordres mènent au même endroit).
  if (!redactionInvite && !redactionCode.value.trim()) redactionStepSay("redactionCodeState", t("opt.redaction.file.needCode"));
  await redactionPickFile();
}));

// Étape 1 : le code collé est reconnu tout de suite (« ✓ nom ») ; un code abîmé se dit. Avec un fichier qui attend, le
// poste est relié dans la foulée.
redactionCode.addEventListener("input", () => {
  redactionSaveSteps();
  const text = redactionCode.value.trim();
  const code = text ? redactionInviteDecode(text) : null;
  redactionInvite = code && code.ok ? code.invite : null;
  redactionMsg.textContent = "";
  if (!text) redactionStepSay("redactionCodeState", "");
  else if (!redactionInvite) redactionStepSay("redactionCodeState", t(redactionCodeProblem(text, "opt.redaction.code.bad")), "err");
  else {
    redactionStepSay("redactionCodeState", t("opt.redaction.code.ok", { name: redactionInvite.newsroom.name || redactionInvite.newsroom.id }), "ok");
    if (redactionHeld) { const invite = redactionInvite, held = redactionHeld; redactionRun(() => redactionLinkWith(invite, held)); }
  }
});

// Annuler (un fichier attend le code, ou import ordinaire case décochée) : rien n'est retenu.
document.getElementById("redactionStepsCancel").addEventListener("click", async () => {
  const temp = redactionTempOn;
  redactionTempOn = false;
  redactionResetSteps();
  redactionMsg.textContent = "";
  await renderRedaction();
  (temp ? document.getElementById("importBtn") : redactionCode).focus();
});
redactionSteps.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.getElementById("redactionStepsCancel").hidden) { e.stopPropagation(); document.getElementById("redactionStepsCancel").click(); }
});

document.getElementById("redactionCheck").addEventListener("click", () => redactionRun(async () => {
  const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY] || null;
  await redactionCheck({ manual: true });
  await renderRedaction();
  redactionShowLine(null);
  if (trust) await redactionReport(redactionLastCheck, trust);
  await redactionShowBanner(); // après le dialogue : pas de bandeau pour la version qu'il montre
}));

// Choisir de nouveau le fichier (relié par le sélecteur) : le nouveau descripteur remplace l'ancien ; le fichier est
// vérifié avec la confiance du poste (même rédaction, mêmes clés), rien d'autre ne change. Ni code ni Délier.
document.getElementById("redactionRepick").addEventListener("click", () => redactionRun(async () => {
  const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY] || null;
  if (!trust) return;
  const picked = await RedactionFile.pick();
  if (!picked) return; // annulé
  const ev = await redactionEvaluate(await RedactionFile.read({ ask: true }), trust);
  await renderRedaction();
  redactionShowLine(null);
  await redactionReport(ev, trust);
  await redactionShowBanner();
}));

document.getElementById("redactionUnlink").addEventListener("click", () => redactionRun(async () => {
  await RedactionFile.forget("read");
  await chrome.storage.session.remove(REDACTION_READ_KEY).catch(() => {}); // la clé de lecture collée part aussi
  // Agences, dossiers, réglages et carnet ne changent pas ; la partie Carnet pas encore reprise par le carnet et les
  // bases de la fusion partent avec la confiance (une liaison suivante repart de zéro).
  await chrome.storage.local.remove([REDACTION_TRUST_KEY, REDACTION_PENDING_CARNET_KEY, REDACTION_BASE_KEY]);
  await renderRedaction();
  redactionSay(t("opt.redaction.unlinked"), "ok");
  redactionCode.focus();
}));

// « Je partage la configuration de ma rédaction… », « Devenir admin… » ou « Administrer la rédaction » : la page Rédaction (redaction.html), son onglet s'il est ouvert.
document.getElementById("redactionAdminOpen").addEventListener("click", async () => {
  try { await openExtensionTab("redaction.html"); } catch (e) { console.error("Page Rédaction :", e); redactionSay(t("opt.redaction.error.open"), "err"); }
});

// Réglé ailleurs (autre fenêtre, configuration d'usine) : l'encart suit, options ouvertes.
chrome.storage.local.onChanged.addListener((c) => {
  if (c[CARNET_ON_KEY] && c[CARNET_ON_KEY].newValue === true) document.getElementById("redactionCarnetOffer").hidden = true;
  const adminCame = redactionAdminCame(c); // créée ou retirée
  if (!(c[REDACTION_ON_KEY] || c[REDACTION_TRUST_KEY] || adminCame)) return;
  if (!settingsView.hidden) renderRedaction();
  redactionShowBanner().catch(() => {}); // version appliquée ailleurs, case décochée : le bandeau suit
});

/* ---------- Dialogue d'application ----------
   Une ligne par partie présente dans le fichier, avec ce qui change depuis la dernière version appliquée de cette
   partie (redactionDiff par rapport à redactionBase ; tout est nouveau à la première liaison). Tout est coché sauf
   Réglages. Conflits (éléments modifiés ici et par la rédaction) : une case chacun, décochée = la version d'ici
   reste. Appliquer fusionne les parties cochées, puis écrit tout en une seule fois (tout ou rien). */
let redactionApplying = null; // dialogue ouvert : { payload }

// La version déjà appliquée, relue parce que le carnet de la rédaction a été perdu ici (carnetLost).
const redactionCarnetAgain = (trust, payload) => Boolean(trust) && trust.carnetLost === true && payload.version === trust.lastVersion;
// Parties présentes dans le fichier, dans l'ordre du dialogue (PART_ORDER : Réglages en dernier). Version relue pour carnetLost : le
// Carnet seul (le reste est déjà appliqué).
function redactionPartsOf(payload, trust) {
  if (redactionCarnetAgain(trust, payload)) return payload.carnet ? ["carnet"] : [];
  const c = redactionObj(payload.config);
  const listed = Array.isArray(c.contains) ? c.contains : REDACTION_PARTS;
  const parts = REDACTION_PARTS.filter((p) => listed.includes(p) && (p === "settings" ? redactionIsObj(c.settings) : Array.isArray(c[p])));
  if (payload.carnet) parts.push("carnet");
  return parts.sort(byPartOrder);
}
const redactionNextOf = (payload, part) => redactionObj(payload.config)[part];

// Tout ce qu'appliquer écrirait, calculé sans rien écrire : { write, conflicts, wantGroups }.
// parts : parties cochées ; take : { partie: Set(ids) } des conflits dont la version de la rédaction est reprise.
// Refus ({ refused: raison }) si, depuis la lecture du fichier, une autre fenêtre a appliqué cette version ou une plus
// récente (older), ou révoqué la clé qui l'a signée (unknown-key) : rien n'est calculé.
async function redactionCompute(payload, { parts, take = {} }) {
  const current = await chrome.storage.local.get(null);
  const trust = current[REDACTION_TRUST_KEY];
  if (!trust || trust.newsroomId !== payload.newsroom.id) throw new Error("redactionTrust absent ou d'une autre rédaction");
  const applied = Number(trust.lastVersion) || 0;
  if (payload.version < applied || (payload.version === applied && !redactionCarnetAgain(trust, payload))) return { refused: "older" };
  const signer = redactionSigners.get(payload);
  if (signer && await redactionFindByFingerprint(Array.isArray(trust.revoked) ? trust.revoked : [], signer)) return { refused: "unknown-key" };
  // Première application (lastVersion 0) : aucune base, tout est nouveau (une base laissée par une liaison précédente ne compte pas).
  const base = trust.lastVersion ? { ...redactionObj(current[REDACTION_BASE_KEY]) } : {};
  const local = await buildConfigExport(EXPORT_PARTS); // l'état du poste, au format du fichier de configuration
  const config = parts.filter((p) => REDACTION_PARTS.includes(p));
  const plan = await redactionPlan({ current, local, base, next: payload.config, parts: config, take, options: redactionObj(current[OPTIONS_KEY]) });
  const { write, conflicts, effect, fileFolders } = plan;
  const wantGroups = config.includes("settings") && Boolean(write[TAB_GROUPS_KEY] && write[TAB_GROUPS_KEY].enabled)
    && !(await chrome.permissions.contains(TAB_GROUPS_PERMISSION).catch(() => false));
  const nextBase = { ...base };
  for (const p of config) nextBase[p] = redactionNextOf(payload, p);
  if (config.includes("agencies")) nextBase.agencyFolders = fileFolders;
  write[REDACTION_BASE_KEY] = nextBase;
  write[REDACTION_TRUST_KEY] = { ...trust, lastVersion: payload.version, appliedAt: Date.now() };
  if (parts.includes("carnet") && payload.carnet) delete write[REDACTION_TRUST_KEY].carnetLost; // reprise : plus perdu
  if (parts.includes("carnet") && payload.carnet) {
    write[REDACTION_PENDING_CARNET_KEY] = { newsroomId: payload.newsroom.id, version: payload.version, envelope: payload.carnet };
  }
  return { write, conflicts, wantGroups, effect };
}

// Nombre de fiches du carnet de la rédaction de ce fichier, avec la clé de lecture gardée en session (code tout juste
// collé) ; null si elle manque ou ne l'ouvre pas.
async function redactionBookCount(payload) {
  try {
    const held = (await chrome.storage.session.get(REDACTION_READ_KEY))[REDACTION_READ_KEY];
    if (!held || held.newsroomId !== payload.newsroom.id) return null;
    const key = redactionReadKeyFrom(held.keyRaw);
    if (!key) return null;
    try { const data = await redactionOpenBook(payload.carnet, key); return Array.isArray(data.people) ? data.people.length : null; } finally { key.fill(0); }
  } catch (_) { return null; }
}
// Agences du fichier : seulement celles fournies par TabulaPix, sans réglage, dans l'ordre d'ici, cochées et masquées
// comme ici ? (Rien ne changerait.)
async function redactionSameAgencyList(payload) {
  const next = redactionList(redactionNextOf(payload, "agencies"));
  if (!next.length || redactionOwnAgencies(next)) return false;
  const local = (await buildConfigExport(["agencies"])).agencies;
  const brief = (list) => JSON.stringify(list.map((a) => [a.id, a.checked === true, a.hidden === true]));
  return brief(local) === brief(next);
}

// Ligne d'une case : <label class="import-part"><input> <span><strong>nom</strong> <span class="detail">…</span></span>.
function redactionRow(box, label, detail) {
  const row = document.createElement("label");
  row.className = "import-part";
  const text = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = label;
  text.append(name);
  if (detail !== undefined) {
    const d = document.createElement("span");
    d.className = "help detail";
    d.textContent = detail;
    text.append(" ", d);
  }
  row.append(box, " ", text);
  return row;
}

// Les cases des conflits d'une partie décochée sont grisées (rien de cette partie ne sera appliqué).
function redactionSyncConflicts() {
  const on = new Set([...document.querySelectorAll("#redactionApplyParts input:checked")].map((b) => b.value));
  for (const b of document.querySelectorAll("#redactionApplyConflictList input")) {
    b.disabled = !on.has(b.dataset.part);
    b.closest(".import-part").classList.toggle("is-off", b.disabled);
  }
}

// Ouvre le dialogue pour ce payload (déjà vérifié). first : aucune version encore appliquée sur ce poste.
// Les erreurs remontent à l'appelant (redactionRun ou le bandeau), qui les note et les dit.
async function redactionOpenApply(payload, { first } = {}) {
  const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY] || {};
  const all = redactionPartsOf(payload, trust);
  const base = !first && trust.lastVersion ? redactionObj((await chrome.storage.local.get(REDACTION_BASE_KEY))[REDACTION_BASE_KEY]) : {};
  // Une partie sans changement depuis sa dernière version appliquée n'a pas de case (ni de ligne : rien à dire).
  // Dossiers : ce que l'application change vraiment ici (dossiers et rangement des agences), calculé avec le reste.
  // Première version : les agences fournies seules, dans le même ordre et avec les mêmes cases qu'ici, n'ont pas de ligne
  // (rien ne change) ; les fiches sont comptées si la clé de lecture du code est là.
  const entries = !trust.lastVersion && payload.carnet ? await redactionBookCount(payload) : null;
  const sameAgencies = !trust.lastVersion && await redactionSameAgencyList(payload);
  let countOf = (part) => (part === "agencies" && sameAgencies ? t("redaction.apply.none")
    : redactionCountText(part, base[part], redactionNextOf(payload, part), { team: true, entries }));
  const parts = all.filter((part) => part === "folders" || countOf(part) !== t("redaction.apply.none"));
  // Calculé comme Appliquer le fera : les parties sans changement aussi (appliquées en silence), sauf les Réglages.
  const { conflicts, refused, effect } = await redactionCompute(payload, { parts: all.filter((part) => part !== "settings" || parts.includes(part)) });
  if (refused) { redactionCloseApply(); redactionSay(redactionRefused(refused), "err"); return; }
  const folderText = redactionFolderEffectText(effect.folders);
  const counted = countOf;
  countOf = (part) => (part === "folders" ? folderText || t("redaction.apply.none") : counted(part));
  if (parts.includes("folders") && !folderText) parts.splice(parts.indexOf("folders"), 1);
  // Une partie qui a un conflit garde sa case, même sans autre changement : sinon le conflit resterait grisé, sans issue.
  for (const c of conflicts) if (!parts.includes(c.part) && all.includes(c.part)) parts.push(c.part);
  parts.sort(byPartOrder);
  const same = all.filter((part) => !parts.includes(part));
  // Parties sans changement : sans case, mais appliquées en silence (leur base suit, rien ne change ici), sauf les
  // Réglages, personnels par nature (jamais appliqués sans une case cochée).
  redactionApplying = { payload, quiet: same.filter((part) => part !== "settings") };
  document.getElementById("redactionApplyTitle").textContent = t("redaction.apply.title");
  document.getElementById("redactionApplyParts").replaceChildren(...parts.map((part) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = part;
    box.checked = part !== "settings"; // réglages personnels par nature : décochés par défaut
    box.addEventListener("change", redactionSyncConflicts);
    return redactionRow(box, t("redaction.apply.part." + part), countOf(part));
  }));
  document.getElementById("redactionApplyConflictList").replaceChildren(...conflicts.map((c) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.part = c.part;
    box.dataset.id = c.id;
    return redactionRow(box, redactionConflictName(c), t(c.kind === "removed" ? "redaction.apply.conflict.removed" : "redaction.apply.conflict.changed", { part: t("redaction.apply.part." + c.part) }));
  }));
  document.getElementById("redactionApplyConflicts").hidden = !conflicts.length;
  redactionSyncConflicts();
  redactionApply.hidden = false;
  redactionApply.scrollIntoView({ block: "nearest" });
  document.getElementById("redactionApplyOk").focus();
}

function redactionCloseApply() {
  redactionApply.hidden = true;
  redactionApplying = null;
}

document.getElementById("redactionApplyOk").addEventListener("click", () => redactionRun(async () => {
  if (!redactionApplying) return;
  const { payload, quiet } = redactionApplying;
  const parts = [...document.querySelectorAll("#redactionApplyParts input:checked")].map((b) => b.value).concat(quiet);
  const take = {};
  for (const b of document.querySelectorAll("#redactionApplyConflictList input:checked:not(:disabled)")) {
    (take[b.dataset.part] = take[b.dataset.part] || new Set()).add(b.dataset.id);
  }
  const plan = await redactionCompute(payload, { parts, take });
  if (plan.refused) { // appliquée (ou clé révoquée) depuis une autre fenêtre pendant que ce dialogue était ouvert
    redactionCloseApply();
    redactionSay(redactionRefused(plan.refused), "err");
    await renderRedaction();
    return;
  }
  await chrome.storage.local.set(plan.write); // une seule écriture : en cas d'échec, rien n'a été appliqué
  redactionCloseApply();
  // Groupes d'onglets activés par les réglages : demandés une fois l'écriture faite, dans le geste du clic.
  const asked = plan.wantGroups ? chrome.permissions.request(TAB_GROUPS_PERMISSION).catch(() => false) : null;
  // Partie Carnet : elle attend le déverrouillage du carnet, ou son activation (proposée sous le message).
  const carnetWaits = Boolean(plan.write[REDACTION_PENDING_CARNET_KEY]);
  const carnetOff = carnetWaits && (await chrome.storage.local.get(CARNET_ON_KEY))[CARNET_ON_KEY] !== true;
  redactionSay(t(carnetWaits && !carnetOff ? "redaction.apply.doneCarnet" : "redaction.apply.done", { n: payload.version }), "ok");
  document.getElementById("redactionCarnetOffer").hidden = !carnetOff;
  // Effets de bord (comme après un import) : ce qui est appliqué l'est déjà ; une panne ici est seulement notée.
  try {
    await applyNewAgencyDefaults();
    await releaseUnusedOrigins();
    if (parts.includes("settings")) await reloadSettingsView();
    await renderAttention(); // agences dont le site reste à autoriser
    await renderRedaction();
    await redactionShowBanner();
    if (asked) asked.then(() => renderTabGroups()).catch(() => {});
  } catch (e) { console.error("Configuration de la rédaction (après l'application) :", e); }
}));
document.getElementById("redactionApplyLater").addEventListener("click", () => {
  redactionCloseApply();
  redactionBannerDismissed = true; // jusqu'à la prochaine ouverture
  redactionShowBanner().catch(() => {});
  (document.getElementById("redactionCheck").hidden ? redactionOn : document.getElementById("redactionCheck")).focus();
});
redactionApply.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); document.getElementById("redactionApplyLater").click(); } });

// « Activer le carnet de photographes » : la case du carnet dans les Options, cochée par son propre chemin (autorisation
// du serveur de cartes demandée dans ce clic) ; la partie Carnet sera reprise au premier déverrouillage.
document.getElementById("redactionCarnetOn").addEventListener("click", () => {
  document.getElementById("redactionCarnetOffer").hidden = true;
  if (!carnetOn.checked) { carnetOn.checked = true; carnetOn.dispatchEvent(new Event("change")); }
  carnetOn.scrollIntoView({ block: "nearest" });
  carnetOn.focus();
});

/* ---------- Fichier de rédaction reçu par l'import de configuration ordinaire ----------
   Même chemin que l'étape 2 : poste pas encore relié, le fichier (vérifié d'abord : format, signature) attend le code,
   l'encart est ouvert à l'étape du code. Case décochée : l'encart est montré sans la cocher (redactionTempOn) ; elle
   n'est cochée qu'une fois le poste relié. Fichier refusé : l'encart se referme, la raison est dite sous l'import.
   Poste déjà relié mais case décochée : la case est recochée. */
async function redactionImportFile(text) {
  const st = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_TRUST_KEY]);
  const off = st[REDACTION_ON_KEY] !== true;
  // Poste déjà relié, case décochée : on la recoche (la liaison existe déjà, l'iconographe importe sa rédaction).
  if (off && st[REDACTION_TRUST_KEY]) await chrome.storage.local.set({ [REDACTION_ON_KEY]: true });
  redactionTempOn = off && !st[REDACTION_TRUST_KEY];
  redactionMsg.textContent = "";
  await renderRedaction();
  redactionOn.scrollIntoView({ block: "start" });
  await redactionRun(() => redactionHandle({ ok: true, text }, "manual"));
  if (redactionTempOn && !redactionHeld) { // refusé d'emblée : l'encart se referme, la raison sous l'import
    const said = redactionMsg.textContent;
    redactionTempOn = false;
    await renderRedaction();
    if (said) flash(said, document.getElementById("backupMsg"), "err");
  }
}

/* ---------- À l'ouverture de la fenêtre : lecture automatique, ligne d'état, bandeau ---------- */
let redactionBannerDismissed = false; // « Plus tard » : jusqu'à la prochaine ouverture

// Bandeau : une version valide vue et pas encore appliquée (poste relié par le sélecteur).
async function redactionShowBanner() {
  const d = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_TRUST_KEY]);
  const trust = d[REDACTION_TRUST_KEY];
  const show = d[REDACTION_ON_KEY] === true && Boolean(trust) && trust.mode === "linked" && !redactionBannerDismissed
    && !redactionApplying && (Number(trust.lastSeenVersion) > (Number(trust.lastVersion) || 0) || trust.carnetLost === true);
  redactionBannerShow(show ? t("redaction.banner", { n: trust.lastSeenVersion, date: formatDay(trust.publishedAt) }) : "");
}

async function redactionAtOpen() {
  await langReady;
  try { await redactionCheck(); }
  catch (e) { console.error("Configuration de la rédaction :", e); redactionLastCheck = { status: "none" }; }
  redactionShowLine(redactionLastCheck);
  await redactionShowBanner().catch(() => {});
  redactionChecked = { status: redactionLastCheck.status, reason: redactionLastCheck.reason };
  redactionNoteProblem(redactionLastCheck);
}

// « Vérifier la configuration de la rédaction » (autorisation à redonner) : ce clic demande, puis lit.
async function redactionLinePromptClick() {
  if (redactionBusy) return;
  redactionBusy = true;
  try {
    await redactionCheck({ manual: true });
    redactionShowLine(redactionLastCheck);
    await redactionShowBanner();
  } catch (e) {
    console.error("Configuration de la rédaction :", e);
    redactionShowLine({ status: "error" });
  } finally { redactionBusy = false; }
}

// Voir : le dialogue dans les Options, avec le fichier déjà lu (sinon relu, l'autorisation au besoin).
async function redactionBannerSeeClick() {
  if (redactionBusy) return;
  redactionBannerDismissed = true;
  redactionBannerShow("");
  let opened = false;
  try {
    const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY];
    if (!trust) return;
    let payload = redactionLastPayload && redactionLastPayload.version === trust.lastSeenVersion && redactionLastPayload.newsroom.id === trust.newsroomId ? redactionLastPayload : null;
    if (!payload) {
      const ev = await redactionEvaluate(await RedactionFile.read({ ask: true }), trust);
      if (ev.status !== "new") { redactionShowLine(ev); return; }
      payload = ev.payload;
    }
    await showSettings();
    opened = true;
    await redactionOpenApply(payload, { first: !trust.lastVersion });
  } catch (e) {
    console.error("Configuration de la rédaction :", e);
    if (opened) redactionSay(t("opt.redaction.error"), "err"); else redactionShowLine({ status: "error" });
  }
}

// redactionAtOpen() est lancé à la fin de popup-status.js, une fois la ligne d'état et le bandeau définis.
