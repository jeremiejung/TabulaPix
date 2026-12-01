"use strict";
// TabulaPix — fenêtre (popup ou colonne). Lignes qui se déroulent sous la recherche, proposition des groupes d'onglets.
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Lignes qui se déroulent ----------
   La confirmation de recherche et la proposition des groupes arrivent en se
   déroulant et partent en se repliant (sans effet si le système réduit les animations). */
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
function unfold(el) {
  // Un repli encore en cours est annulé : sa fin ne doit pas cacher la ligne qui revient.
  if (el._foldEnd) { el.removeEventListener("animationend", el._foldEnd); el._foldEnd = null; }
  el.classList.remove("folding");
  el.classList.remove("unfold");
  void el.offsetWidth; // relance l'animation
  el.classList.add("unfold");
}
function fold(el, done) {
  if (el._foldEnd) { el.removeEventListener("animationend", el._foldEnd); el._foldEnd = null; }
  const finish = () => { el._foldEnd = null; el.classList.remove("folding", "unfold"); done(); };
  // Pas d'animation possible (élément vide, masqué, ou dans une vue cachée) : fini tout de suite.
  if (reduceMotion.matches || el.hidden || !el.textContent || !el.getClientRects().length) return finish();
  el.classList.remove("unfold");
  el.classList.add("folding");
  el._foldEnd = (e) => { if (e.animationName === "fold") { el.removeEventListener("animationend", el._foldEnd); finish(); } };
  el.addEventListener("animationend", el._foldEnd);
}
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
  sweepMsgTimer = setTimeout(() => clearSweepMsg(), MSG_MS);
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
  input.focus();
});
input.addEventListener("input", async () => {
  if (organizing || !/TabulaPix:\d+:/.test(input.value)) return;
  const code = input.value;
  input.value = "";
  await chrome.storage.session.remove(AGENCY_DRAFT_KEY);
  await showEditor();
  ed.detUrl.value = code;
  ed.detUrl.focus();
  checkShareCode(ed.detUrl, "editor");
});
$id("shareCodeInput").addEventListener("input", () => checkShareCode($id("shareCodeInput"), "settings"));
$id("importOk").addEventListener("click", async () => {
  if (!pendingImport || !importChoice || !importChoice.parts.length) return;
  const result = pendingImport, choice = importChoice, origin = importOrigin;
  hideImportConfirm();
  const current = await chrome.storage.local.get(null);
  const merged = mergeConfigImport(current, result, choice);
  // Sites des agences importées qui remplissent un champ : pas de fenêtre de Chrome
  // d'emblée. Elles arrivent cochées, avec la pastille et le bandeau « Autoriser »,
  // comme toute agence à autoriser (la recherche les saute en attendant).
  // Seuls les groupes d'onglets, si le fichier les active, sont demandés tout de suite.
  const wantGroups = Boolean(merged.storage[TAB_GROUPS_KEY] && merged.storage[TAB_GROUPS_KEY].enabled);
  const request = wantGroups ? { permissions: ["tabGroups"] } : {};
  const asked = Object.keys(request).length ? chrome.permissions.request(request).catch(() => false) : Promise.resolve(true);

  await chrome.storage.local.set(merged.storage); // la dernière recherche et le reste sont gardés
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
    const lines = r.mode === "add"
      ? addedLines(r)
      : [t("backup.replaced", { parts: r.parts.map((p) => t("backup.part." + p).toLowerCase()).join(", ") })];
    lines.push(s.skipped ? t("backup.skipped", { n: s.skipped }) : "", s.unknown ? t("backup.unknown", { n: s.unknown }) : "", s.newer ? t("backup.newer") : "");
    backupMsg.textContent = t("backup.imported") + " " + lines.filter(Boolean).join(" ") + (toAllow ? "\n" + t("backup.needPerm") : "");
  };
  await report();
  asked.then(report); // une fois la demande de Chrome acceptée ou refusée
});

// Les autorisations doivent être demandées directement depuis un clic.
authorizeBtn.addEventListener("click", () => {
  chrome.permissions.request({ origins: missingOrigins }).then(async (granted) => {
    await renderAttention(); // accordé : le bloc disparaît
    if (!granted) document.getElementById("attentionText").textContent += " " + t("backup.authRefused");
  }).catch(() => {});
});

// Configuration d'usine : tout est effacé, y compris les autorisations de sites.
document.getElementById("factoryBtn").addEventListener("click", async () => {
  if (!confirm(t("factory.confirm"))) return;
  for (const origin of await optionalOriginsGranted()) {
    try { await chrome.permissions.remove({ origins: [origin] }); } catch (_) { /* déjà retirée */ }
  }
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
}
