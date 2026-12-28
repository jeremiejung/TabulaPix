/* ---------- Configuration de la rédaction (côté iconographe) ----------
   Facultative et désactivée par défaut (redactionEnabled absent ou faux). Décochée : l'encart est masqué et aucun
   fichier n'est lu (RedactionFile n'est pas même consulté). Cochée : « Relier… » choisit le fichier de la rédaction
   (descripteur gardé par redaction-file.js) ; sans showOpenFilePicker, « Importer la configuration de la rédaction… »
   le lit une fois. Dans les deux cas : vérification (redactionVerify, avant tout déchiffrement), empreinte de la clé à
   confirmer, puis la confiance est retenue (redactionTrust) et le dialogue d'application s'ouvre (redactionOpenApply).
   Rien n'est appliqué ici ; lastVersion reste à la dernière version appliquée (0 tant que rien ne l'a été).
   redactionTrust : { newsroomId, name, keys, revoked, lastVersion, appliedAt, lastCheck, lastSeenVersion,
   publishedAt (de lastSeenVersion), mode: "linked" | "manual" }.
   Délier oublie le descripteur et la confiance ; ce qui a été appliqué reste. Décocher garde la confiance. */
const REDACTION_ON_KEY = "redactionEnabled", REDACTION_TRUST_KEY = "redactionTrust";
const redactionOn = document.getElementById("redactionOn");
const redactionBox = document.getElementById("redactionBox");
const redactionMsg = document.getElementById("redactionMsg");
const redactionConfirm = document.getElementById("redactionConfirm");
let redactionPending = null; // fichier vérifié qui attend la confirmation de l'empreinte : { res, mode }
let redactionBusy = false;

// Dialogue d'application (tâche suivante) : point d'entrée appelé après la confirmation ou une vérification valide.
// first : aucune version encore appliquée sur ce poste.
function redactionOpenApply(payload, { first } = {}) { /* écrit avec le dialogue d'application */ }

// « il y a 2 h » : depuis la dernière vérification.
function redactionWhen(ts) {
  const min = Math.floor((Date.now() - ts) / 60000);
  if (min < 1) return t("opt.redaction.when.now");
  if (min < 60) return t("opt.redaction.when.min", { n: min });
  if (min < 24 * 60) return t("opt.redaction.when.hours", { n: Math.floor(min / 60) });
  return t("opt.redaction.when.date", { date: redactionDate(ts) });
}
const redactionDate = (v) => {
  const d = new Date(v);
  return isNaN(d) ? "" : d.toLocaleDateString(LANG === "fr" ? "fr-FR" : "en-GB", { day: "2-digit", month: "2-digit" });
};

// Le texte d'une clé, avec des éléments à la place de certaines variables (rien ne passe par innerHTML).
function redactionFill(el, key, parts) {
  const text = t(key);
  el.textContent = "";
  let last = 0;
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    if (!parts[m[1]]) continue;
    el.append(text.slice(last, m.index), parts[m[1]]);
    last = m.index + m[0].length;
  }
  el.append(text.slice(last));
}

const redactionUsesPicker = (trust) => (trust ? trust.mode === "linked" : RedactionFile.supported());

async function renderRedaction() {
  const d = await chrome.storage.local.get([REDACTION_ON_KEY, REDACTION_TRUST_KEY]);
  const on = d[REDACTION_ON_KEY] === true, trust = d[REDACTION_TRUST_KEY] || null;
  redactionOn.checked = on;
  document.getElementById("redactionOnHelp").hidden = on; // à quoi elle sert : tant qu'elle n'est pas cochée
  redactionBox.hidden = !on;
  if (!on) { redactionConfirm.hidden = true; redactionPending = null; return; } // décochée : aucun appel au fichier
  const picker = redactionUsesPicker(trust);
  const link = document.getElementById("redactionLink"), state = document.getElementById("redactionState");
  link.textContent = t(picker ? "opt.redaction.link" : "opt.redaction.import");
  // Relié par le sélecteur : « Vérifier maintenant » remplace « Relier… ». Importé : « Importer… » reste, avec le rappel.
  link.hidden = Boolean(trust) && picker;
  document.getElementById("redactionCheck").hidden = !trust || !picker;
  document.getElementById("redactionUnlink").hidden = !trust;
  document.getElementById("redactionManualNote").hidden = !trust || picker;
  state.hidden = !trust;
  if (trust) {
    const bits = [trust.name, t("opt.redaction.state.version", { n: trust.lastSeenVersion, date: redactionDate(trust.publishedAt) })];
    if (trust.lastCheck) bits.push(t("opt.redaction.state.checked", { when: redactionWhen(trust.lastCheck) }));
    state.textContent = bits.join(" · ");
  }
}

function redactionSay(text, kind) { flash(text, redactionMsg, kind); }
const redactionRefused = (reason) => t("opt.redaction.refused." + reason);

function redactionCloseConfirm(focus = true) {
  redactionConfirm.hidden = true;
  redactionPending = null;
  if (focus) { const link = document.getElementById("redactionLink"); (link.hidden ? redactionOn : link).focus(); }
}

// Texte d'un fichier → vérifié avec la confiance du poste (null : première liaison). Rend le résultat de redactionVerify.
async function redactionCheckText(text, trust) {
  const read = redactionRead(text || "");
  if (!read.ok) return read;
  return redactionVerify(read.file, trust && { newsroomId: trust.newsroomId, keys: trust.keys, revoked: trust.revoked || [], lastVersion: trust.lastVersion });
}

// Première liaison (ou import sans confiance) : empreinte à confirmer.
function redactionAskConfirm(res, mode) {
  redactionPending = { res, mode };
  const name = document.createElement("strong"); name.textContent = res.payload.newsroom.name || res.payload.newsroom.id;
  const fp = document.createElement("code"); fp.id = "redactionFp"; fp.textContent = res.fingerprint;
  redactionFill(document.getElementById("redactionConfirmText"), "opt.redaction.confirm.text", { name, fp });
  redactionConfirm.hidden = false;
  redactionConfirm.scrollIntoView({ block: "nearest" });
  document.getElementById("redactionConfirmCancel").focus(); // le choix sans risque d'abord
}

// Fichier valide pour un poste déjà relié : la confiance suit (clés, révocations, version vue), puis le dialogue.
async function redactionAccept(res, trust) {
  const p = res.payload;
  await chrome.storage.local.set({ [REDACTION_TRUST_KEY]: { ...trust, name: p.newsroom.name || trust.name, keys: res.keys, revoked: res.revoked,
    lastCheck: Date.now(), lastSeenVersion: p.version, publishedAt: p.publishedAt } });
  await renderRedaction();
  redactionOpenApply(p, { first: !trust.lastVersion });
}

// Lit le fichier (choisi ou importé) et le traite. mode : "linked" ou "manual".
async function redactionHandle(read, mode) {
  const trust = (await chrome.storage.local.get(REDACTION_TRUST_KEY))[REDACTION_TRUST_KEY] || null;
  if (!read.ok) { redactionSay(redactionRefused(read.reason), read.reason === "missing" ? undefined : "err"); return; }
  const res = await redactionCheckText(read.text, trust);
  if (!res.ok) {
    if (res.reason === "same" && trust) {
      await chrome.storage.local.set({ [REDACTION_TRUST_KEY]: { ...trust, lastCheck: Date.now() } });
      await renderRedaction();
      redactionSay(t("opt.redaction.upToDate", { n: trust.lastVersion }), "ok");
      return;
    }
    if (!trust && mode === "linked") await RedactionFile.forget("read"); // fichier refusé : son descripteur n'est pas gardé
    redactionSay(redactionRefused(res.reason), "err");
    return;
  }
  if (trust) await redactionAccept(res, trust);
  else redactionAskConfirm(res, mode);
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
  const on = redactionOn.checked;
  await chrome.storage.local.set({ [REDACTION_ON_KEY]: on });
  redactionMsg.textContent = "";
  await renderRedaction();
  // Décochée : le dire (masqué, liaison gardée) sous la case, à la place de « ✓ Enregistré ».
  const keep = document.getElementById("redactionKeep"), saved = document.getElementById("redactionSaved");
  if (on) { keep.textContent = ""; showSaved(saved); }
  else { saved.textContent = ""; flash(t("opt.redaction.keep"), keep, "ok"); }
});

document.getElementById("redactionLink").addEventListener("click", () => redactionRun(async () => {
  redactionCloseConfirm(false);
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
}));

document.getElementById("redactionCheck").addEventListener("click", () => redactionRun(async () => {
  await redactionHandle(await RedactionFile.read({ ask: true }), "linked");
}));

document.getElementById("redactionUnlink").addEventListener("click", () => redactionRun(async () => {
  redactionCloseConfirm(false);
  await RedactionFile.forget("read");
  await chrome.storage.local.remove(REDACTION_TRUST_KEY); // agences, dossiers, réglages et carnet ne changent pas
  await renderRedaction();
  redactionSay(t("opt.redaction.unlinked"), "ok");
  document.getElementById("redactionLink").focus();
}));

document.getElementById("redactionConfirmOk").addEventListener("click", async () => {
  if (!redactionPending) return;
  const { res, mode } = redactionPending;
  const p = res.payload;
  redactionCloseConfirm(false);
  await chrome.storage.local.set({ [REDACTION_TRUST_KEY]: {
    newsroomId: p.newsroom.id, name: p.newsroom.name || p.newsroom.id, keys: res.keys, revoked: res.revoked,
    lastVersion: 0, appliedAt: null, lastCheck: Date.now(), lastSeenVersion: p.version, publishedAt: p.publishedAt, mode,
  } });
  await renderRedaction();
  (document.getElementById("redactionCheck").hidden ? document.getElementById("redactionUnlink") : document.getElementById("redactionCheck")).focus();
  redactionOpenApply(p, { first: true });
});
document.getElementById("redactionConfirmCancel").addEventListener("click", async () => {
  const mode = redactionPending && redactionPending.mode;
  redactionCloseConfirm();
  if (mode === "linked") await RedactionFile.forget("read"); // rien n'est retenu
});
redactionConfirm.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); document.getElementById("redactionConfirmCancel").click(); } });

// Réglé ailleurs (autre fenêtre, configuration d'usine) : l'encart suit, options ouvertes.
chrome.storage.local.onChanged.addListener((c) => {
  if ((c[REDACTION_ON_KEY] || c[REDACTION_TRUST_KEY]) && !settingsView.hidden) renderRedaction();
});
