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
   Carnet désactivé : « Activer le carnet » est proposé une fois la version appliquée (jamais pendant le dialogue).
   lastVersion reste à la dernière version appliquée (0 tant que rien ne l'a été).
   redactionTrust : { newsroomId, name, keys, revoked, lastVersion, appliedAt, lastCheck, lastSeenVersion,
   publishedAt (de lastSeenVersion), mode: "linked" | "manual", carnetLost?, fileModified? (date de modification du
   fichier à la dernière lecture : relu à chaque ouverture, vérifié seulement s'il a changé), problemAt? (fichier
   inaccessible dit à l'ouverture : une fois par 24 h au plus), carnetApplied? (une partie Carnet a été appliquée) }.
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
// redactionKept : { agencies?: [id], folders?: [id], selections?: [id] } — éléments où la version d'ici a été gardée
// contre celle de la rédaction (conflit laissé décoché). Rien de secret. Un élément y reste tant qu'il diffère de la
// version de la rédaction (redactionBase) et que la personne n'a pas choisi (Comparer… : prendre, ou garder la sienne).
const REDACTION_KEPT_KEY = "redactionKept";
const REDACTION_DAY_MS = 86_400_000; // un fichier inaccessible se dit à l'ouverture une fois par 24 h au plus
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
    // Version vue pas encore appliquée : « Appliquer… » ouvre le dialogue habituel, ici même.
    if (pending && picker) {
      const go = document.createElement("button");
      go.type = "button";
      go.id = "redactionApplyPending";
      go.className = "link inline";
      go.textContent = t("opt.redaction.applyPending");
      go.addEventListener("click", () => redactionRun(() => redactionOpenSeen({ from: "options" })));
      // Le dialogue déjà ouvert juste dessous : pas de second « Appliquer… » (redactionSyncPending).
      const bit = document.createElement("span");
      bit.id = "redactionApplyPendingBit";
      bit.append(" · ", go);
      bit.hidden = !redactionApply.hidden;
      meta.append(bit);
    }
  }
  if (trust) renderRedactionKept().catch(() => {}); else { document.getElementById("redactionKept").hidden = true; redactionCloseCompare(); }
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

// redactionKept après une application : parties appliquées (config), conflits repris (take), conflits restants.
function redactionKeptAfter(prev, config, take, conflicts) {
  const out = {};
  const old = redactionObj(prev);
  for (const part of ["agencies", "folders", "selections"]) {
    const ids = new Set(Array.isArray(old[part]) ? old[part] : []);
    if (config.includes(part)) {
      for (const id of take[part] || []) ids.delete(id);
      for (const c of conflicts) if (c.part === part && c.kind === "changed") ids.add(c.id);
    }
    if (ids.size) out[part] = [...ids];
  }
  return out;
}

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
      // Lequel ne va pas, et quoi faire : un fichier d'une autre rédaction que le code (les deux noms), ou un code qui ne
      // va plus avec le fichier de sa rédaction (code d'avant un changement d'admins : en demander un à jour).
      const codeName = invite.newsroom.name || invite.newsroom.id, fileName = read.ok ? String(read.payload.newsroom.name || read.payload.newsroom.id) : "";
      const other = res.reason === "newsroom" || (read.ok && read.payload.newsroom.id !== invite.newsroom.id);
      redactionSay(other ? t(fileName === codeName ? "opt.redaction.refused.otherNewsroomSame" : "opt.redaction.refused.otherNewsroom", { file: fileName, code: codeName })
        : t("opt.redaction.refused.oldCode", { name: codeName }), "err");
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
  // Carnet désactivé : activer le carnet est proposé après Appliquer, jamais pendant le dialogue (une chose à la fois).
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
  // Un message à la fois : l'état du code (vide ou abîmé) cède la place à celui du fichier, qui dit la suite.
  if (!redactionCode.value.trim()) redactionStepSay("redactionCodeState", "");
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
  // Fichier atteint : un problème d'accès pourra de nouveau se dire tout de suite ; sa date de modification est notée
  // (sauf pour un fichier illisible, peut-être en cours d'écriture : relu à l'ouverture suivante).
  const seen = (cur) => {
    const { problemAt: _p, ...rest } = cur;
    return { ...rest, lastCheck: Date.now(), ...(Number.isFinite(read.modified) ? { fileModified: read.modified } : {}) };
  };
  const res = await redactionCheckText(read.text, trust);
  if (!res.ok) {
    if (res.reason !== "format") await redactionTrustUpdate(seen);
    return { status: res.reason === "same" ? "same" : "refused", reason: res.reason };
  }
  const p = res.payload;
  if (redactionCarnetAgain(trust, p) && !p.carnet) { // plus de carnet dans cette version : rien à reprendre
    await redactionTrustUpdate((cur) => { const { carnetLost: _c, ...rest } = seen(cur); return rest; });
    return { status: "same", reason: "same" };
  }
  // Plus ancien qu'une version déjà vue (fichier remis en place) : ni bandeau ni dialogue, la version vue reste.
  if (p.version < (Number(trust.lastSeenVersion) || 0)) {
    await redactionTrustUpdate(seen);
    return { status: "refused", reason: "older-seen" };
  }
  const next = await redactionTrustUpdate((cur) => (cur.newsroomId !== p.newsroom.id ? null : {
    ...seen(cur), name: p.newsroom.name || cur.name, keys: res.keys, revoked: [...new Set([...(cur.revoked || []), ...res.revoked])], lastCheck: Date.now(),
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

// Vérification du fichier relié. Automatique (manual faux) : à chaque ouverture de la fenêtre, si la case est cochée,
// le poste relié par le sélecteur et l'autorisation de lecture déjà donnée (sinon "prompt" : un clic demandera). Le
// fichier est lu sur le disque ou le lecteur (aucun réseau) ; il n'est vérifié que si sa date de modification a changé
// depuis la dernière lecture (fileModified), ou une fois par 24 h au plus. Un fichier qu'on n'atteint pas (dossier
// inaccessible, introuvable, lecture bloquée, descripteur perdu) ne se dit qu'une fois par 24 h à l'ouverture
// (problemAt) : hors du bureau, la ligne n'est pas répétée à chaque fois. manual : lit toujours, en demandant
// l'autorisation au besoin, et dit toujours le problème.
// Rend "none" | "same" | "new" | "refused" | "missing" | "prompt" ; le détail est dans redactionLastCheck.
let redactionLastCheck = { status: "none" };
const redactionUnreachable = (ev) => ev.status === "missing" || (ev.status === "refused" && (ev.reason === "denied" || ev.reason === "none"));
async function redactionCheck({ manual = false } = {}) {
  redactionLastCheck = { status: "none" };
  const d = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_TRUST_KEY]);
  const trust = d[REDACTION_TRUST_KEY] || null;
  if (d[REDACTION_ON_KEY] !== true || !trust || trust.mode !== "linked") return "none";
  if (manual) {
    redactionLastCheck = await redactionEvaluate(await RedactionFile.read({ ask: true }), trust);
    return redactionLastCheck.status;
  }
  const state = await RedactionFile.state();
  if (state === "prompt") { redactionLastCheck = { status: "prompt" }; return "prompt"; }
  let ev;
  // Lecture bloquée par Chrome (« Bloquer »), ou fichier que le navigateur ne retrouve plus : dit à l'ouverture, avec
  // de quoi y remédier, au lieu de ne plus rien annoncer en silence (une fois par 24 h).
  if (state === "denied" || state === "none") ev = { status: "refused", reason: state };
  else if (state !== "granted") return "none";
  else {
    const read = await RedactionFile.read({ ask: false });
    const stale = Date.now() - (Number(trust.lastCheck) || 0) >= REDACTION_DAY_MS;
    if (read.ok && !stale && Number.isFinite(read.modified) && read.modified === trust.fileModified) {
      // Fichier inchangé depuis la dernière lecture : rien à vérifier, la vérification est notée.
      await redactionTrustUpdate((cur) => { const { problemAt: _p, ...rest } = cur; return { ...rest, lastCheck: Date.now() }; });
      return "none";
    }
    ev = await redactionEvaluate(read, trust);
  }
  if (redactionUnreachable(ev)) {
    const shownAt = Number(trust.problemAt) || 0;
    if (Date.now() - shownAt < REDACTION_DAY_MS) return "none"; // déjà dit aujourd'hui
    await redactionTrustUpdate((cur) => ({ ...cur, problemAt: Date.now() }));
  }
  redactionLastCheck = ev;
  return ev.status;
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
// Les deux ordres mènent au même endroit : sans code, le fichier choisi attend (« ✓ Fichier reçu. Collez maintenant le
// code »). Un message à la fois : rien n'est dit avant le sélecteur.
document.getElementById("redactionPick").addEventListener("click", () => redactionRun(redactionPickFile));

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
  const was = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY];
  await RedactionFile.forget("read");
  await chrome.storage.session.remove(REDACTION_READ_KEY).catch(() => {}); // la clé de lecture collée part aussi
  // Agences, dossiers, réglages et carnet ne changent pas ; la partie Carnet pas encore reprise par le carnet et les
  // bases de la fusion partent avec la confiance (une liaison suivante repart de zéro).
  await chrome.storage.local.remove([REDACTION_TRUST_KEY, REDACTION_PENDING_CARNET_KEY, REDACTION_BASE_KEY, REDACTION_KEPT_KEY]);
  await renderRedaction();
  redactionSay(t(was && was.carnetApplied ? "opt.redaction.unlinkedCarnet" : "opt.redaction.unlinked"), "ok");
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
async function redactionCompute(payload, { parts, take = {}, settings = [] }) {
  const current = await chrome.storage.local.get(null);
  const trust = current[REDACTION_TRUST_KEY];
  if (!trust || trust.newsroomId !== payload.newsroom.id) throw new Error("redactionTrust absent ou d'une autre rédaction");
  const applied = Number(trust.lastVersion) || 0;
  if (payload.version < applied || (payload.version === applied && !redactionCarnetAgain(trust, payload))) return { refused: "older", applied };
  const signer = redactionSigners.get(payload);
  if (signer && await redactionFindByFingerprint(Array.isArray(trust.revoked) ? trust.revoked : [], signer)) return { refused: "unknown-key" };
  // Première application (lastVersion 0) : aucune base, tout est nouveau (une base laissée par une liaison précédente ne compte pas).
  const base = trust.lastVersion ? { ...redactionObj(current[REDACTION_BASE_KEY]) } : {};
  const local = await buildConfigExport(EXPORT_PARTS); // l'état du poste, au format du fichier de configuration
  // Réglages : seulement ceux cochés un par un (les autres gardent la valeur d'ici, et leur base celle d'avant : ils
  // seront proposés de nouveau).
  const config = parts.filter((p) => REDACTION_PARTS.includes(p) && (p !== "settings" || settings.length));
  const next = config.includes("settings") ? { ...redactionObj(payload.config), settings: redactionPickSettings(redactionNextOf(payload, "settings"), local.settings, settings) } : payload.config;
  const plan = await redactionPlan({ current, local, base, next, parts: config, take, options: redactionObj(current[OPTIONS_KEY]) });
  const { write, conflicts, effect, fileFolders } = plan;
  const wantGroups = config.includes("settings") && Boolean(write[TAB_GROUPS_KEY] && write[TAB_GROUPS_KEY].enabled)
    && !(await chrome.permissions.contains(TAB_GROUPS_PERMISSION).catch(() => false));
  const nextBase = { ...base };
  for (const p of config) nextBase[p] = p === "settings" ? redactionPickSettings(redactionNextOf(payload, p), base.settings, settings) : redactionNextOf(payload, p);
  if (config.includes("agencies")) nextBase.agencyFolders = fileFolders;
  write[REDACTION_BASE_KEY] = nextBase;
  write[REDACTION_TRUST_KEY] = { ...trust, lastVersion: payload.version, appliedAt: Date.now() };
  if (parts.includes("carnet") && payload.carnet) {
    delete write[REDACTION_TRUST_KEY].carnetLost; // reprise : plus perdu
    write[REDACTION_TRUST_KEY].carnetApplied = true; // Délier dira que les fiches restent dans le carnet
  }
  if (parts.includes("carnet") && payload.carnet) {
    write[REDACTION_PENDING_CARNET_KEY] = { newsroomId: payload.newsroom.id, version: payload.version, envelope: payload.carnet };
  }
  // Conflits où la version d'ici est gardée (« changé aussi par la rédaction ») : notés, pour que l'élément le dise
  // ensuite (« Différent de la version de la rédaction · Comparer… ») ; ceux repris ne le sont plus.
  write[REDACTION_KEPT_KEY] = redactionKeptAfter(current[REDACTION_KEPT_KEY], config, take, conflicts);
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

// Les cases des conflits d'une partie décochée sont grisées (rien de cette partie ne sera appliqué) ; leur texte le dit
// (« cochez « Dossiers » pour choisir »), comme pour toute autre ligne : jamais une case grisée sans raison.
function redactionSyncConflicts() {
  const on = new Set([...document.querySelectorAll("#redactionApplyParts input:checked:not([data-setting])")].map((b) => b.value));
  for (const b of document.querySelectorAll("#redactionApplyConflictList input")) {
    b.disabled = !on.has(b.dataset.part);
    const row = b.closest(".import-part"), detail = row.querySelector(".detail");
    row.classList.toggle("is-off", b.disabled);
    if (detail) {
      if (detail.dataset.text === undefined) detail.dataset.text = detail.textContent;
      detail.textContent = b.disabled ? detail.dataset.text + " · " + t("redaction.apply.conflictOff", { part: t("redaction.apply.part." + b.dataset.part) }) : detail.dataset.text;
    }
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
  const parts = all.filter((part) => part !== "settings" && (part === "folders" || countOf(part) !== t("redaction.apply.none")));
  // Réglages : une ligne par réglage qui change ici, avec ses valeurs (« Langue : français → English »), décochée.
  const setLines = all.includes("settings")
    ? redactionSettingLines((await buildConfigExport(["settings"])).settings, redactionNextOf(payload, "settings"), base.settings === undefined ? null : base.settings) : [];
  // Calculé comme Appliquer le fera : les parties sans changement aussi (appliquées en silence), sauf les Réglages.
  const computed = await redactionCompute(payload, { parts: all.filter((part) => part !== "settings") });
  const { conflicts, refused, effect } = computed;
  if (refused) { redactionCloseApply(); redactionSayComputeRefused({ refused, applied: computed.applied }); return; }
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
  document.getElementById("redactionCarnetOffer").hidden = true; // pas d'autre invitation pendant le dialogue
  document.getElementById("redactionApplyTitle").textContent = t("redaction.apply.title");
  document.getElementById("redactionApplyParts").replaceChildren(...parts.map((part) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = part;
    box.checked = true;
    box.addEventListener("change", redactionSyncConflicts);
    return redactionRow(box, t("redaction.apply.part." + part), countOf(part));
  }), ...setLines.map((line) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.setting = line.id;
    box.checked = false; // réglages personnels par nature (la langue d'abord) : décochés par défaut
    return redactionRow(box, t("redaction.apply.settingLine", { label: line.label }), line.text);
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
  redactionSyncPending();
  redactionApply.scrollIntoView({ block: "nearest" });
  document.getElementById("redactionApplyOk").focus();
}

// La partie Carnet en attente a-t-elle été prise par un carnet ouvert (redactionPendingCarnet retiré) dans les ms ?
function redactionPendingTaken(ms) {
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (done) return; done = true; chrome.storage.local.onChanged.removeListener(on); clearTimeout(timer); resolve(v); };
    const on = (c) => { if (c[REDACTION_PENDING_CARNET_KEY] && c[REDACTION_PENDING_CARNET_KEY].newValue === undefined) end(true); };
    chrome.storage.local.onChanged.addListener(on);
    const timer = setTimeout(() => end(false), ms);
    chrome.storage.local.get(REDACTION_PENDING_CARNET_KEY).then((d) => { if (!d[REDACTION_PENDING_CARNET_KEY]) end(true); }).catch(() => {});
  });
}

// Calcul refusé au moment d'ouvrir ou d'appliquer : cette version (ou une plus récente) a été appliquée entre-temps,
// dans une autre fenêtre (popup et colonne ouvertes ensemble) : « À jour », jamais « fichier plus ancien ». Une clé
// révoquée entre-temps reste un refus.
function redactionSayComputeRefused({ refused, applied }) {
  if (refused === "older") redactionSay(t("opt.redaction.upToDate", { n: applied }), "ok");
  else redactionSay(redactionRefused(refused), "err");
}

function redactionCloseApply() {
  redactionApply.hidden = true;
  redactionApplying = null;
  redactionSyncPending();
}
// « · Appliquer… » de la ligne d'état : caché tant que le dialogue est ouvert.
function redactionSyncPending() {
  const bit = document.getElementById("redactionApplyPendingBit");
  if (bit) bit.hidden = !redactionApply.hidden;
}

document.getElementById("redactionApplyOk").addEventListener("click", () => redactionRun(async () => {
  if (!redactionApplying) return;
  const { payload, quiet } = redactionApplying;
  const settings = [...document.querySelectorAll("#redactionApplyParts input[data-setting]:checked")].map((b) => b.dataset.setting);
  const parts = [...document.querySelectorAll("#redactionApplyParts input:checked:not([data-setting])")].map((b) => b.value).concat(quiet, settings.length ? ["settings"] : []);
  const take = {};
  for (const b of document.querySelectorAll("#redactionApplyConflictList input:checked:not(:disabled)")) {
    (take[b.dataset.part] = take[b.dataset.part] || new Set()).add(b.dataset.id);
  }
  const plan = await redactionCompute(payload, { parts, take, settings });
  if (plan.refused) { // appliquée (ou clé révoquée) depuis une autre fenêtre pendant que ce dialogue était ouvert
    redactionCloseApply();
    redactionSayComputeRefused(plan);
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
  // Carnet ouvert ailleurs (onglet du carnet déverrouillé) : il prend les fiches tout de suite ; le message le dit.
  const carnetOpen = carnetWaits && !carnetOff && Boolean((await chrome.storage.session.get("carnetSessionKey").catch(() => ({}))).carnetSessionKey);
  const carnetTook = carnetOpen && await redactionPendingTaken(1500);
  redactionSay(t(carnetTook ? "redaction.apply.doneCarnetIn" : carnetWaits && !carnetOff ? "redaction.apply.doneCarnet" : "redaction.apply.done", { n: payload.version }), "ok");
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

/* ---------- Versions d'ici gardées contre celle de la rédaction ----------
   Un conflit laissé décoché n'est pas reproposé à chaque version : l'élément le dit, discrètement, dans l'encart
   (« « A — mon nom » · Différent de la version de la rédaction · Comparer… ») et dans l'éditeur de l'agence.
   Comparer… montre les champs qui diffèrent (le vôtre → celui de la rédaction) : « Prendre la version de la rédaction »
   l'applique par le chemin habituel (redactionPlan : l'état d'affichage personnel reste), « Garder la mienne » le note.
   Les deux, ou un élément redevenu identique, retirent la ligne. */
const REDACTION_KEPT_PARTS = ["agencies", "folders", "selections"];
const REDACTION_FIELD_SKIP = new Set(["id", "builtin", ...REDACTION_PERSONAL]);
// Éléments gardés encore différents : [{ part, id, mine, theirs }] ; ceux redevenus identiques (ou disparus) sont
// retirés de redactionKept.
async function redactionKeptItems() {
  const d = await chrome.storage.local.get([REDACTION_KEPT_KEY, REDACTION_BASE_KEY, REDACTION_TRUST_KEY]);
  const kept = redactionObj(d[REDACTION_KEPT_KEY]), base = redactionObj(d[REDACTION_BASE_KEY]);
  if (!d[REDACTION_TRUST_KEY] || !REDACTION_KEPT_PARTS.some((p) => Array.isArray(kept[p]) && kept[p].length)) return [];
  const local = await buildConfigExport(REDACTION_KEPT_PARTS);
  const out = [], still = {};
  for (const part of REDACTION_KEPT_PARTS) {
    for (const id of Array.isArray(kept[part]) ? kept[part] : []) {
      const mine = redactionList(local[part]).find((x) => x.id === id), theirs = redactionList(base[part]).find((x) => x.id === id);
      if (!mine || !theirs || redactionKeptSame(mine, theirs, part, base)) continue;
      out.push({ part, id, mine, theirs });
      (still[part] = still[part] || []).push(id);
    }
  }
  if (JSON.stringify(still) !== JSON.stringify(Object.fromEntries(REDACTION_KEPT_PARTS.filter((p) => Array.isArray(kept[p]) && kept[p].length).map((p) => [p, kept[p]])))) {
    await chrome.storage.local.set({ [REDACTION_KEPT_KEY]: still });
  }
  return out;
}
// Le dossier d'une agence ne compte que si la rédaction partage ses dossiers.
const redactionKeptSame = (mine, theirs, part, base) => redactionSame(mine, theirs, part, part === "agencies" && base.agencyFolders === false ? ["folder"] : []);
// Champs qui diffèrent : [{ key, mine, theirs }] (valeurs lisibles).
function redactionKeptFields(item, folders) {
  const keys = new Set([...Object.keys(item.mine), ...Object.keys(item.theirs)].filter((k) => !REDACTION_FIELD_SKIP.has(k)));
  const show = (k, v) => {
    if (v === undefined || v === null || v === "") return "—";
    if (k === "folder") { const f = folders.find((x) => x.id === v); return f ? f.name : "—"; }
    if (k === "agencies" && Array.isArray(v)) return tn("redaction.kept.agencies", v.length, { n: v.length });
    if (typeof v === "boolean") return t(v ? "backup.check.on" : "backup.check.off");
    if (Array.isArray(v)) return v.join(", ");
    if (typeof v === "object") return t("redaction.kept.object");
    return String(v);
  };
  const out = [];
  for (const k of keys) {
    if (k === "folder" && item.part === "agencies" && !("folder" in item.theirs)) continue;
    if (redactionStable(item.mine[k]) === redactionStable(item.theirs[k])) continue;
    const label = I18N.fr["redaction.kept.field." + k] ? t("redaction.kept.field." + k) : k;
    out.push({ key: k, text: t("redaction.kept.diff", { field: label, mine: show(k, item.mine[k]), theirs: show(k, item.theirs[k]) }) });
  }
  return out;
}
async function renderRedactionKept() {
  const box = document.getElementById("redactionKept");
  const items = await redactionKeptItems().catch(() => []);
  box.hidden = !items.length;
  box.replaceChildren(...items.map((item) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = t("redaction.kept.name", { name: redactionConflictName({ ...item, local: item.mine }) });
    const go = document.createElement("button");
    go.type = "button";
    go.className = "link inline";
    go.dataset.part = item.part;
    go.dataset.id = item.id;
    go.textContent = t("redaction.kept.compare");
    go.addEventListener("click", () => redactionRun(() => redactionOpenCompare(item.part, item.id, go)));
    li.append(name, " · " + t("redaction.kept.line") + " · ", go);
    return li;
  }));
  if (!items.length) redactionCloseCompare();
}
let redactionComparing = null; // { part, id, opener }
async function redactionOpenCompare(part, id, opener = null) {
  const item = (await redactionKeptItems()).find((x) => x.part === part && x.id === id);
  if (!item) { await renderRedactionKept(); return false; }
  redactionComparing = { part, id, opener };
  const folders = (await buildConfigExport(["folders"])).folders;
  document.getElementById("redactionCompareTitle").textContent = t("redaction.kept.title", { name: redactionConflictName({ ...item, local: item.mine }), part: t("redaction.apply.part." + part) });
  document.getElementById("redactionCompareList").replaceChildren(...redactionKeptFields(item, folders).map((f) => {
    const li = document.createElement("li");
    li.textContent = f.text;
    return li;
  }));
  const box = document.getElementById("redactionCompare");
  box.hidden = false;
  box.scrollIntoView({ block: "nearest" });
  document.getElementById("redactionCompareTake").focus();
  return true;
}
function redactionCloseCompare() {
  redactionComparing = null;
  document.getElementById("redactionCompare").hidden = true;
}
async function redactionKeptForget(part, id) {
  const kept = redactionObj((await chrome.storage.local.get(REDACTION_KEPT_KEY))[REDACTION_KEPT_KEY]);
  const out = { ...kept, [part]: (Array.isArray(kept[part]) ? kept[part] : []).filter((x) => x !== id) };
  if (!out[part].length) delete out[part];
  await chrome.storage.local.set({ [REDACTION_KEPT_KEY]: out });
}
// Prendre : l'élément seul devient celui de la rédaction, par le chemin d'une application (rien d'autre ne change ici :
// la base de ce calcul est l'état d'ici, et seul cet élément diffère dans la version appliquée).
document.getElementById("redactionCompareTake").addEventListener("click", () => redactionRun(async () => {
  if (!redactionComparing) return;
  const { part, id } = redactionComparing;
  const item = (await redactionKeptItems()).find((x) => x.part === part && x.id === id);
  if (item) {
    const current = await chrome.storage.local.get(null);
    const local = await buildConfigExport(EXPORT_PARTS);
    const theirs = part === "agencies" && !("folder" in item.theirs) ? { ...item.theirs, folder: item.mine.folder } : item.theirs;
    const next = { contains: [part], [part]: redactionList(local[part]).map((x) => (x.id === id ? { ...theirs } : x)) };
    const plan = await redactionPlan({ current, local, base: { [part]: local[part] }, next, parts: [part], options: redactionObj(current[OPTIONS_KEY]) });
    await chrome.storage.local.set(plan.write);
  }
  await redactionKeptForget(part, id);
  redactionCloseCompare();
  await applyNewAgencyDefaults().catch(() => {});
  await releaseUnusedOrigins().catch(() => {});
  await renderAttention().catch(() => {});
  await renderRedactionKept();
  redactionSay(t("redaction.kept.taken"), "ok");
}));
document.getElementById("redactionCompareKeep").addEventListener("click", () => redactionRun(async () => {
  if (!redactionComparing) return;
  const { part, id } = redactionComparing;
  await redactionKeptForget(part, id);
  redactionCloseCompare();
  await renderRedactionKept();
  redactionSay(t("redaction.kept.kept"), "ok");
}));
document.getElementById("redactionCompare").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.stopPropagation(); const back = redactionComparing && redactionComparing.opener; redactionCloseCompare(); if (back && back.isConnected) back.focus(); }
});
// Depuis l'éditeur d'une agence : les Options, la comparaison ouverte.
async function redactionCompareAgency(id) {
  await showSettings();
  await renderRedactionKept();
  const opener = document.querySelector(`#redactionKept button[data-part="agencies"][data-id="${CSS.escape(id)}"]`);
  return redactionOpenCompare("agencies", id, opener);
}
// L'agence a-t-elle une version d'ici gardée contre celle de la rédaction ?
async function redactionAgencyKept(id) {
  const d = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_KEPT_KEY]);
  if (d[REDACTION_ON_KEY] !== true) return false;
  const ids = redactionObj(d[REDACTION_KEPT_KEY]).agencies;
  return Array.isArray(ids) && ids.includes(id) && (await redactionKeptItems()).some((x) => x.part === "agencies" && x.id === id);
}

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

// La version vue (pas encore appliquée), dans le dialogue des Options : avec le fichier déjà lu (sinon relu, l'autorisation
// au besoin). Rend false si le fichier relu ne l'a plus (la raison est dite : ligne d'état, ou message des Options).
async function redactionOpenSeen({ from = "banner" } = {}) {
  const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY];
  if (!trust) return false;
  let payload = redactionLastPayload && redactionLastPayload.version === trust.lastSeenVersion && redactionLastPayload.newsroom.id === trust.newsroomId ? redactionLastPayload : null;
  if (!payload) {
    const ev = await redactionEvaluate(await RedactionFile.read({ ask: true }), trust);
    if (ev.status !== "new") {
      if (from === "options") { await renderRedaction(); await redactionReport(ev, trust); } else redactionShowLine(ev);
      return false;
    }
    payload = ev.payload;
  }
  if (from === "banner") await showSettings();
  await redactionOpenApply(payload, { first: !trust.lastVersion });
  return true;
}

// Voir : le dialogue dans les Options.
async function redactionBannerSeeClick() {
  if (redactionBusy) return;
  redactionBannerDismissed = true;
  redactionBannerShow("");
  try { await redactionOpenSeen(); } catch (e) {
    console.error("Configuration de la rédaction :", e);
    if (!settingsView.hidden) redactionSay(t("opt.redaction.error"), "err"); else redactionShowLine({ status: "error" });
  }
}

// redactionAtOpen() est lancé à la fin de popup-status.js, une fois la ligne d'état et le bandeau définis.
