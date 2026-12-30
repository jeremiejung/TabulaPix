"use strict";
// TabulaPix — fenêtre (popup ou colonne). Lignes qui se déroulent sous la recherche, proposition des groupes d'onglets.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

let sweepMsgTimer = null;
// Message sous le bouton de recherche : kind = "err" (rouge), "ok" (vert) ou "info" (gris).
// Il se déroule en arrivant, reste 15 secondes, puis se replie (lu aussi par les lecteurs d'écran).
function showMsg(text, kind = "info") {
  clearTimeout(sweepMsgTimer);
  msg.classList.toggle("err", kind === "err");
  msg.classList.toggle("ok", kind === "ok");
  msg.dataset.kind = "sweep";
  msg.textContent = text;
  unfold(msg);
  // Une erreur qu'on corrige ici (mot-clé manquant, aucune agence prête) reste jusqu'à la
  // correction : taper un mot-clé, cocher une agence. Les autres messages (y compris les
  // erreurs qu'on ne corrige pas dans la fenêtre) se replient après 15 s.
  const fixHere = kind === "err" && ["main.noKeywords", "main.noAgency", "main.allBlocked"].some((k) => t(k) === text);
  if (!fixHere) sweepMsgTimer = setTimeout(() => clearSweepMsg(), MSG_MS);
}
function clearSweepMsg(then) {
  clearTimeout(sweepMsgTimer);
  if (msg.dataset.kind !== "sweep") return;
  delete msg.dataset.kind;
  fold(msg, () => { if (!msg.dataset.kind) { msg.textContent = ""; msg.classList.remove("err", "ok"); if (then) then(); } });
}
function hideTabGroupsOffer() {
  if (tgOffer.hidden) return;
  fold(tgOffer, () => { tgOffer.hidden = true; });
}

/* ---------- Proposition des groupes d'onglets ----------
   L'option demande une autorisation facultative de Chrome, qui ne peut être
   demandée qu'au clic : elle n'est donc pas cochée d'office. Après une recherche
   qui ouvre des onglets de plusieurs dossiers, une ligne la propose (trois fois
   au plus) ; « Non merci », ou un réglage dans les options, la fait taire. */
const TG_OFFER_MAX = 3;
const tgOffer = document.getElementById("tgOffer");
async function tabGroupsActive() {
  const { [TAB_GROUPS_KEY]: pref = {} } = await chrome.storage.local.get(TAB_GROUPS_KEY);
  return Boolean(pref.enabled) && (await chrome.permissions.contains(TAB_GROUPS_PERMISSION).catch(() => false));
}
async function tabGroupsOfferState() {
  const { [TG_OFFER_KEY]: s } = await chrome.storage.local.get(TG_OFFER_KEY);
  return s === "done" ? "done" : s && typeof s === "object" ? s : { shown: 0 };
}
async function tabGroupsOfferAllowed() {
  const s = await tabGroupsOfferState();
  return s !== "done" && (s.shown || 0) < TG_OFFER_MAX && !(await tabGroupsActive());
}
async function markTabGroupsOffer(change) {
  const s = await tabGroupsOfferState();
  if (s !== "done") await chrome.storage.local.set({ [TG_OFFER_KEY]: { shown: s.shown || 0, pending: false, ...change } });
}
async function showTabGroupsOffer() {
  if (!(await tabGroupsOfferAllowed())) return;
  const s = await tabGroupsOfferState();
  await markTabGroupsOffer({ shown: (s.shown || 0) + 1, pending: false });
  tgOffer.hidden = false;
  unfold(tgOffer);
}
async function showPendingTabGroupsOffer() {
  const s = await tabGroupsOfferState();
  if (s !== "done" && s.pending) await showTabGroupsOffer();
}
document.getElementById("tgYes").addEventListener("click", async () => {
  // La demande part directement du clic ; l'option est enregistrée tout de suite
  // (si la popup se ferme pendant la demande, rien n'est perdu).
  const asked = chrome.permissions.request(TAB_GROUPS_PERMISSION).catch(() => false);
  const { [TAB_GROUPS_KEY]: pref = {} } = await chrome.storage.local.get(TAB_GROUPS_KEY);
  await chrome.storage.local.set({ [TAB_GROUPS_KEY]: { enabled: true, collapsed: Boolean(pref.collapsed) }, [TG_OFFER_KEY]: "done" });
  tgOffer.hidden = true;
  if (await asked) { showMsg(t("tg.on"), "ok"); return; }
  await chrome.storage.local.set({ [TAB_GROUPS_KEY]: { enabled: false, collapsed: Boolean(pref.collapsed) } });
  showMsg(t("tabs.refused"), "err");
});
document.getElementById("tgNo").addEventListener("click", async () => {
  await chrome.storage.local.set({ [TG_OFFER_KEY]: "done" });
  hideTabGroupsOffer();
  input.focus({ preventScroll: true });
});

/* ---------- Configuration de la rédaction : ligne d'état et bandeau ----------
   Sous la recherche, avec les autres messages (logique dans popup-redaction.js). La ligne d'état reste calme :
   autorisation à redonner (un lien), lecteur introuvable, fichier refusé avec sa raison. Un fichier illisible
   (peut-être en cours d'écriture) ne dit rien : il est relu à l'ouverture suivante. */
const redactionLine = document.getElementById("redactionLine");
const redactionBanner = document.getElementById("redactionBanner");
function redactionShowLine(ev) {
  const status = ev && ev.status;
  const text = status === "missing" ? t(ev.reason === "offline" ? "opt.redaction.refused.offline" : "opt.redaction.refused.missing")
    : status === "refused" && ev.reason !== "format" ? t("opt.redaction.refused." + ev.reason)
    : status === "error" ? t("opt.redaction.error") : "";
  document.getElementById("redactionLineText").textContent = text;
  document.getElementById("redactionLinePrompt").hidden = status !== "prompt";
  // Lecture refusée une fois (« Bloquer ») : le même bouton, « Autoriser de nouveau » (redactionLineDenied).
  if (status === "refused" && ev.reason === "denied") redactionLineDenied();
  else if (redactionLineWasDenied) redactionLineDenied(false);
  const show = Boolean(text) || status === "prompt";
  if (show === !redactionLine.hidden) return;
  redactionLine.hidden = !show;
  if (show) unfold(redactionLine);
}
// Bouton de la ligne : « Autoriser de nouveau » pour une lecture bloquée, sinon son texte d'origine. Rien n'est réécrit
// dans les autres cas (réécrire un texte à l'ouverture fait sauter le défilement de la colonne).
let redactionLineWasDenied = false;
function redactionLineDenied(on = true) {
  const prompt = document.getElementById("redactionLinePrompt");
  redactionLineWasDenied = on;
  if (on) prompt.hidden = false;
  prompt.dataset.i18n = on ? "opt.redaction.allowAgain" : "redaction.line.prompt";
  prompt.textContent = t(prompt.dataset.i18n);
  if (on) document.getElementById("redactionLineText").textContent += " ";
}
function redactionBannerShow(text) {
  if (text) document.getElementById("redactionBannerText").textContent = text;
  if (Boolean(text) === !redactionBanner.hidden) return;
  redactionBanner.hidden = !text;
  if (text) unfold(redactionBanner);
}
document.getElementById("redactionLinePrompt").addEventListener("click", () => redactionLinePromptClick());
document.getElementById("redactionBannerSee").addEventListener("click", () => redactionBannerSeeClick());
document.getElementById("redactionBannerLater").addEventListener("click", () => {
  redactionBannerDismissed = true; // jusqu'à la prochaine ouverture de la fenêtre
  redactionBannerShow("");
  input.focus({ preventScroll: true });
});
// Lecture automatique à l'ouverture (popup-redaction.js), maintenant que la ligne et le bandeau existent.
redactionAtOpen();
