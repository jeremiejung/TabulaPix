"use strict";
// TabulaPix — fenêtre (popup ou colonne). Éditeur d'agence : détecter → vérifier → ajouter (et repérage du champ).
// Les fichiers popup-*.js se partagent les mêmes variables globales ; ils sont chargés dans l'ordre de popup.html.

/* ---------- Éditeur d'agence : détecter → vérifier → ajouter ---------- */

const ORIGINAL_BY_ID = new Map(AGENCIES.map((a) => [a.id, a]));
const AGENCY_DRAFT_KEY = "agencyDraft"; // brouillon en cours (mémoire de session)
const PICK_RESULT_KEY = "pickResult";   // champ et bouton repérés sur le site
const $id = (x) => document.getElementById(x);
const ed = {
  title: $id("editorTitle"), step1: $id("step1"), detUrl: $id("detUrl"), detQ: $id("detQ"),
  detectMsg: $id("detectMsg"), manualLink: $id("manualLink"), step2Msg: $id("step2Msg"),
  name: $id("newName"), url: $id("newUrl"), urlLabel: $id("urlLabel"), urlHelp: $id("urlHelp"),
  fillBox: $id("fillBox"), chkField: $id("chkField"), chkButton: $id("chkButton"),
  pickBtn: $id("pickBtn"), backToUrl: $id("backToUrl"), advanced: $id("advanced"),
  techUrl: $id("techUrl"), techFill: $id("techFill"), payload: $id("newPayload"), encode: $id("newEncode"), ascii: $id("newAscii"),
  tryBtn: $id("tryBtn"), submit: $id("agencySubmit"), reset: $id("resetAgency"), cancel: $id("cancelEdit"),
  folder: $id("newFolder"), login: $id("newLogin"), loginErr: $id("loginErr"), share: $id("shareAgency"),
  form: addForm
};

// Brouillon : { id, editing, builtin, mode: "url" | "fill", fill }
let draft = null;

// Retire les autorisations de sites dont plus aucune agence ne remplit le champ
// (agence supprimée, passée à une adresse de recherche, rétablie, import…).
// Les sites du manifeste ne sont jamais concernés ; celui d'un repérage en
// cours est gardé.
async function releaseUnusedOrigins() {
  const options = await loadOptions();
  const keep = new Set((await loadAgencies(options)).all.filter(needsSiteAccess)
    .map((a) => hostOf(a.url, options)).filter(Boolean).flatMap(fillOriginPatterns)); // avec ou sans « www. »
  const { fillDraft, [AGENCY_DRAFT_KEY]: agencyDraft } = await chrome.storage.session.get(["fillDraft", AGENCY_DRAFT_KEY]);
  const pickHost = fillDraft && hostOf(String(fillDraft.url || ""), {});
  if (pickHost) keep.add(originPattern(pickHost));
  // Agence en cours d'ajout dont le champ est déjà repéré (pas encore enregistrée).
  if (agencyDraft && agencyDraft.fill && agencyDraft.pageHost) keep.add(originPattern(agencyDraft.pageHost));
  for (const origin of await optionalOriginsGranted()) {
    if (!keep.has(origin)) { try { await chrome.permissions.remove({ origins: [origin] }); } catch (_) { /* déjà retirée */ } }
  }
}

const newId = () => "custom-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Surbrillance verte qui s'estompe, sur ce qui vient d'être rempli ou ajouté.
function flashEl(...els) {
  for (const el of els) {
    if (!el) continue;
    el.classList.remove("flash");
    void el.offsetWidth; // relance l'animation
    el.classList.add("flash");
  }
}

// Nom proposé : le domaine sans sous-domaine ni extension (search.reaphoto.com → Reaphoto).
function nameFromUrl(url) {
  let host;
  try { host = new URL(url).hostname; } catch (_) { return ""; }
  const labels = host.split(".");
  let i = labels.length - 2;
  // extensions en deux parties : co.uk, com.au, org.uk…
  if (labels.length >= 3 && labels[labels.length - 1].length === 2 && /^(co|com|org|net|ac|gov|edu)$/.test(labels[i])) i -= 1;
  const base = labels[Math.max(i, 0)] || host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function renderChecks() {
  const fill = draft && draft.fill;
  const set = (li, done, label) => {
    li.classList.toggle("done", done);
    li.querySelector(".mark").replaceChildren(icon(done ? "check" : "dot")); // icônes dessinées, pas de ✓ / ○
    li.lastChild.textContent = " " + label;
    li.setAttribute("aria-label", `${label}${punct(":")}${t(done ? "ed.chk.done" : "ed.chk.todo")}`); // l'état sans la seule icône
  };
  set(ed.chkField, Boolean(fill && fill.input), t("ed.chk.field"));
  set(ed.chkButton, Boolean(fill && fill.input), fill && fill.input && !fill.submit ? t("ed.chk.enter") : t("ed.chk.button"));
  ed.pickBtn.textContent = fill && fill.input ? t("ed.repick") : t("ed.pick");
  // Un seul bouton principal à la fois : « Repérer » tant que rien n'est repéré.
  ed.pickBtn.className = fill && fill.input ? "secondary" : "primary";
  ed.techFill.hidden = !(draft && draft.mode === "fill" && fill && fill.input);
  // En mode « remplir le champ », rien à montrer tant que le champ n'est pas repéré.
  ed.advanced.hidden = Boolean(draft && draft.mode === "fill" && !(fill && fill.input));
  if (fill && fill.input) ed.techFill.textContent = t("ed.tech.fill", { input: fill.input, button: fill.submit ? t("ed.tech.fill.button", { submit: fill.submit }) : t("ed.tech.fill.enter") });
}

function setMode(mode) {
  draft.mode = mode;
  const fill = mode === "fill";
  ed.fillBox.hidden = !fill;
  ed.urlHelp.hidden = fill;
  ed.techUrl.hidden = fill;
  ed.urlLabel.textContent = fill ? t("ed.url.fill") : t("ed.url");
  ed.url.placeholder = fill ? "https://…" : "https://…{q}…";
  ed.backToUrl.hidden = false;
  renderChecks();
  validate();
}

// Erreurs de saisie affichées sous le champ en cause, une fois ce champ
// modifié (pas de rouge sur un formulaire qu'on vient d'ouvrir).
const touched = new Set();
const fieldErr = { name: $id("nameErr"), url: $id("urlErr"), payload: $id("payloadErr"), encode: $id("encodeErr") };
const fieldInput = { name: ed.name, url: ed.url, payload: ed.payload, encode: ed.encode };
function showFieldErrors(nameError, specError) {
  const errors = {};
  if (nameError) errors.name = nameError;
  if (specError) {
    // À quel champ revient l'erreur d'adresse ?
    const where = [t("spec.payloadLong"), t("spec.payloadMissing")].includes(specError) ? "payload"
      : specError === t("spec.encode", { steps: ENCODE_STEPS.join(", ") }) ? "encode" : "url";
    errors[where] = specError;
  }
  for (const [k, el] of Object.entries(fieldErr)) {
    // Modèle ou encodage : on les signale dès que l'adresse a été touchée.
    const show = errors[k] && (touched.has(k) || (k !== "name" && touched.has("url")));
    el.textContent = show ? errors[k] : "";
    if (show) fieldInput[k].setAttribute("aria-invalid", "true"); else fieldInput[k].removeAttribute("aria-invalid");
    if (show && k !== "name" && k !== "url") ed.advanced.open = true; // champs repliés : on les montre
  }
}

// Vérifie le formulaire ; active « Ajouter » seulement quand tout est bon.
function validate() {
  if (!draft) return t("ed.err.nothing");
  let error = "";
  const name = ed.name.value.trim();
  if (!name || name.length > 40) error = t("ed.err.name");
  const nameError = error;
  const { spec, error: specError } = checkSpec(
    { url: ed.url.value, payload: draft.mode === "url" ? ed.payload.value : "", encode: draft.mode === "url" ? ed.encode.value : "" },
    { allowOptions: draft.builtin }
  );
  showFieldErrors(nameError, specError);
  if (!error && specError) error = specError;
  // Page de connexion : facultative, mais une adresse complète si elle est remplie.
  // …et sur le même site que l'agence (une page de connexion ailleurs serait un piège possible).
  const loginRaw = ed.login.value.trim();
  const agencySite = spec ? hostOf(spec.url, cachedOptions) : null;
  const loginOpts = draft.builtin ? cachedOptions || {} : null; // {opt:id} : agences fournies seulement
  const loginError = !loginRaw ? ""
    : !cleanLogin(loginRaw, null, loginOpts) ? t("spec.login")
    : agencySite && !cleanLogin(loginRaw, agencySite, loginOpts) ? t("spec.loginSite", { site: siteOfHost(agencySite) }) : "";
  const showLogin = Boolean(loginError && touched.has("login"));
  ed.loginErr.textContent = showLogin ? loginError : "";
  if (showLogin) ed.login.setAttribute("aria-invalid", "true"); else ed.login.removeAttribute("aria-invalid");
  if (!error && loginError) error = loginError;
  if (!error && draft.mode === "fill" && !(draft.fill && draft.fill.input)) error = t("ed.err.pickNeeded");
  ed.submit.disabled = Boolean(error);
  ed.tryBtn.disabled = Boolean(specError) || (draft.mode === "fill" && !(draft.fill && draft.fill.input));
  ed.submit.title = error;
  return error;
}

// Écrit un message et ses avertissements (icône dessinée) dans el.
function writeMessage(el, message, warnings = []) {
  el.textContent = message || "";
  for (const w of warnings) {
    const line = document.createElement("span");
    line.className = "warn-line";
    const text = document.createElement("span");
    text.textContent = w;
    line.append(icon("warn"), text);
    el.append(line);
  }
}

// Message de l'étape « vérifier », en haut du formulaire.
function showStep2(message, warnings = [], { neutral = false } = {}) {
  ed.form.hidden = false;
  ed.step2Msg.className = neutral ? "status" : "status ok"; // vert = réussite ; une consigne reste neutre
  writeMessage(ed.step2Msg, message, warnings);
  ed.step2Msg.hidden = !message && !warnings.length;
  validate();
}

// Ajout : une fois la détection faite, l'étape 1 se résume en une ligne
// (« site · mots-clés — Modifier ») pour laisser la place à l'étape suivante.
const step1Summary = $id("step1Summary");
function collapseStep1(collapse) {
  if (draft && draft.editing) collapse = false; // en modification, la détection est déjà repliée en bas
  let host = "";
  try { host = new URL(ed.detUrl.value.trim()).hostname; } catch (_) { /* rien */ }
  if (collapse && !host) collapse = false;
  ed.step1.hidden = collapse;
  step1Summary.hidden = !collapse;
  if (collapse) $id("step1Text").textContent = [host, ed.detQ.value.trim()].filter(Boolean).join(" · ");
}
$id("step1Edit").addEventListener("click", () => { collapseStep1(false); ed.detUrl.focus(); });

// Résultat d'une détection : en modification, la détection est repliée en
// bas du formulaire, donc son résultat s'affiche là, sous « Re-détecter ».
function showDetectResult(message, warnings = []) {
  if (draft.editing) {
    ed.detectMsg.className = "status ok";
    writeMessage(ed.detectMsg, message, warnings);
    showStep2("");
  } else {
    showStep2(message, warnings);
  }
}

async function saveDraft() {
  if (!draft) return chrome.storage.session.remove(AGENCY_DRAFT_KEY);
  await chrome.storage.session.set({
    [AGENCY_DRAFT_KEY]: {
      ...draft, name: ed.name.value, url: ed.url.value, payload: ed.payload.value, encode: ed.encode.value, ascii: ed.ascii.checked, folder: ed.folder.value, login: ed.login.value,
      detUrl: ed.detUrl.value, detQ: ed.detQ.value, step2: !ed.form.hidden, step2Msg: ed.step2Msg.innerText // innerText : garde les retours à la ligne des avertissements
    }
  });
}

// Ajout : la détection d'abord. Modification : le formulaire d'abord, la
// détection repliée en bas (« Re-détecter »), sans « Saisir à la main ».
const redetect = $id("redetect");
const detectBtn = $id("detectBtn");
function layoutEditor(editing) {
  const help = ed.step1.querySelector(".help");
  ed.cancel.hidden = editing; // en modification, « Annuler » ferait comme « Retour » en haut : un seul suffit
  if (editing) {
    $id("redetectSlot").append(ed.step1);
    redetect.hidden = false;
    ed.step1.hidden = false;
    help.textContent = t("ed.redetect.help");
    detectBtn.textContent = t("ed.redetect");
    detectBtn.className = "secondary";
  } else {
    editorView.insertBefore(ed.step1, ed.form);
    redetect.hidden = true;
    redetect.open = false;
    ed.step1.hidden = false;
    help.textContent = t("ed.step1.help");
    detectBtn.textContent = t("ed.detect");
    detectBtn.className = "primary";
  }
  ed.manualLink.hidden = editing;
}

// Entrée dans les champs de détection : détecter (et non enregistrer le formulaire).
for (const el of [ed.detUrl, ed.detQ]) {
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); detectBtn.click(); } });
}

function resetEditor() {
  draft = null;
  $id("edKept").hidden = true;
  layoutEditor(false);
  step1Summary.hidden = true;
  ed.form.reset();
  ed.detUrl.value = ed.detQ.value = "";
  ed.detectMsg.textContent = ed.step2Msg.textContent = addMsg.textContent = pickMsg.textContent = "";
  touched.clear();
  ed.form.hidden = true;
  ed.title.textContent = t("ed.addTitle");
  ed.name.disabled = false;
  ed.reset.hidden = true;
  $id("updBox").hidden = true;
  ed.share.hidden = true;
  ed.advanced.open = false;
  ed.advanced.hidden = false;
  ed.submit.textContent = t("ed.add");
  chrome.storage.session.remove([AGENCY_DRAFT_KEY, PICK_RESULT_KEY, "fillDraft"]);
}

function startEdit(a) {
  resetEditor();
  draft = { id: a.id, editing: true, builtin: !a.custom, mode: a.fill ? "fill" : "url", fill: a.fill || null, pageHost: hostOf(a.url, cachedOptions) };
  layoutEditor(true);
  redetect.open = false;
  loadFolders().then(({ folderOf }) => { ed.folder.value = folderOf[a.id] || ""; saveDraft(); });
  ed.title.textContent = t("ed.editTitle", { name: a.name });
  ed.name.value = a.name;
  ed.name.disabled = false;
  ed.url.value = a.url;
  ed.payload.value = a.payload || "";
  ed.encode.value = (a.encode || []).join(", ");
  ed.ascii.checked = Boolean(a.ascii);
  ed.login.value = a.login || "";
  ed.reset.hidden = !a.modified;
  showUpdateBox(a);
  // Version d'ici gardée contre celle de la rédaction : une ligne discrète, « Comparer… » ouvre le choix (Options).
  $id("edKept").hidden = true;
  redactionAgencyKept(a.id).then((kept) => { if (draft && draft.id === a.id) $id("edKept").hidden = !kept; }).catch(() => {});
  ed.share.hidden = !isShareable(a); // version enregistrée de l'agence
  ed.submit.textContent = t("ed.saveEdit");
  setMode(draft.mode);
  showStep2("");
  saveDraft();
}

// Reprend un brouillon (ex. après le repérage sur le site, qui ferme la popup).
async function restoreDraft() {
  const data = await chrome.storage.session.get([AGENCY_DRAFT_KEY, PICK_RESULT_KEY]);
  const saved = data[AGENCY_DRAFT_KEY];
  if (!saved) return false;
  draft = { id: saved.id, editing: saved.editing, builtin: saved.builtin, mode: saved.mode, fill: saved.fill || null, pageHost: saved.pageHost, review: saved.review };
  ed.title.textContent = saved.editing ? t("ed.editTitle", { name: saved.name }) : t("ed.addTitle");
  ed.detUrl.value = saved.detUrl || "";
  ed.detQ.value = saved.detQ || "";
  ed.name.value = saved.name || "";
  ed.name.disabled = false;
  ed.url.value = saved.url || "";
  ed.payload.value = saved.payload || "";
  ed.encode.value = saved.encode || "";
  ed.ascii.checked = Boolean(saved.ascii);
  ed.login.value = saved.login || "";
  ed.submit.textContent = saved.editing ? t("ed.saveEdit") : t("ed.add");
  ed.reset.hidden = !(saved.builtin && ORIGINAL_BY_ID.has(saved.id) && saved.editing);
  if (saved.editing && AGENCY_BY_ID.has(saved.id)) showUpdateBox(AGENCY_BY_ID.get(saved.id)); else $id("updBox").hidden = true;
  ed.share.hidden = !(saved.editing && isShareable(AGENCY_BY_ID.get(saved.id)));
  fillFolderSelect();
  ed.folder.value = saved.folder || "";
  layoutEditor(Boolean(saved.editing));
  if (saved.editing) redetect.open = Boolean(saved.detUrl);
  setMode(saved.mode);
  if (saved.step2) showStep2(saved.step2Msg);
  if (saved.step2 && !saved.editing && saved.detUrl) collapseStep1(true);
  await applyPickResult(data[PICK_RESULT_KEY]);
  return true;
}

async function applyPickResult(result) {
  if (!draft || !result || result.draftId !== draft.id) return;
  draft.fill = cleanFill(result) || null;
  draft.review = true; // à vérifier : TabulaPix rouvrira cette étape tant qu'elle n'est pas validée
  setMode("fill");
  showStep2(draft.editing ? t("ed.picked.edit") : t("ed.picked.add"));
  flashEl(ed.chkField, ed.chkButton, ed.step2Msg);
  await chrome.storage.session.remove(PICK_RESULT_KEY);
  await saveDraft();
}

/* Étape 1 : détection */
document.getElementById("detectBtn").addEventListener("click", async () => {
  const pageUrl = ed.detUrl.value.trim();
  const r = await detectSearchUrl(pageUrl, ed.detQ.value);
  if (!draft) draft = { id: newId(), editing: false, builtin: false, mode: "url", fill: null };
  ed.detectMsg.className = "status err";
  if (r.error && !r.notFound) { flash(r.error, ed.detectMsg, "err"); return; }
  ed.detectMsg.textContent = "";
  if (!draft.builtin && !ed.name.value.trim()) ed.name.value = nameFromUrl(pageUrl);

  if (r.notFound) {
    // Mots-clés absents de l'adresse : on remplira le champ de recherche du site.
    ed.url.value = pageUrl;
    // Re-détection d'une agence qui remplit déjà ce site : son repérage reste valable.
    if (!(draft.editing && draft.fill && hostOf(pageUrl, {}) === draft.pageHost)) draft.fill = null;
    setMode("fill");
    showDetectResult("", [t("ed.notInUrl")]); // une mise en garde, pas une réussite
    flashEl(ed.name, ed.url, draft.editing ? ed.detectMsg : ed.step2Msg);
  } else {
    ed.url.value = r.url;
    ed.payload.value = r.payload || "";
    ed.encode.value = (r.encode || []).join(", ");
    draft.fill = null;
    setMode("url");
    showDetectResult([r.summary, draft.editing ? t("ed.check.edit") : t("ed.check.add")].join("\n"), r.warnings);
    flashEl(ed.name, ed.url, draft.editing ? ed.detectMsg : ed.step2Msg);
  }
  collapseStep1(true);
  await saveDraft();
});

ed.manualLink.addEventListener("click", async () => {
  if (!draft) draft = { id: newId(), editing: false, builtin: false, mode: "url", fill: null };
  setMode("url");
  showStep2(t("ed.manual.msg"), [], { neutral: true });
  ed.url.focus();
  await saveDraft();
});

ed.backToUrl.addEventListener("click", async () => {
  draft.fill = null;
  setMode("url");
  ed.url.focus();
  await saveDraft();
});

// Saisie : on revérifie ; une autre page = repérage à refaire.
for (const el of [ed.name, ed.url, ed.payload, ed.encode, ed.login]) {
  el.addEventListener("input", () => {
    if (!draft) return;
    touched.add(el === ed.login ? "login" : Object.keys(fieldInput).find((k) => fieldInput[k] === el));
    if (el === ed.url && draft.mode === "fill" && draft.fill) {
      const before = draft.pageHost;
      const now = hostOf(ed.url.value, cachedOptions);
      if (before && now !== before) { draft.fill = null; renderChecks(); }
    }
    validate();
    saveDraft();
  });
}

ed.ascii.addEventListener("change", () => { if (draft) saveDraft(); });

const pickMsg = $id("pickMsg"); // messages du repérage, sous son bouton

/* Repérage sur le site : autorisation Chrome, puis le script d'arrière-plan
   ouvre le site ; le résultat revient dans le brouillon (pickResult). */
ed.pickBtn.addEventListener("click", () => {
  const builtin = draft.builtin ? ORIGINAL_BY_ID.get(draft.id) : null;
  const { spec, error } = checkSpec({ url: ed.url.value }, { allowOptions: Boolean(builtin) });
  if (error) return flash(error, pickMsg, "err");
  const pageUrl = builtin ? applyOptions(spec.url, cachedOptions) : spec.url;
  const host = hostOf(pageUrl, {});
  draft.pageHost = host;
  const pick = { id: draft.id, name: ed.name.value.trim() || (builtin ? builtin.name : nameFromUrl(pageUrl)) || host, url: pageUrl };
  saveDraft();
  chrome.storage.session.set({ fillDraft: pick }); // relu si la popup se ferme pendant la demande
  // La demande d'autorisation doit partir directement du clic.
  chrome.permissions.request({ origins: fillOriginPatterns(host) }).then(async (granted) => {
    if (!granted) {
      chrome.storage.session.remove("fillDraft");
      return flash(t("ed.permRefused", { host }), pickMsg, "err");
    }
    const res = await chrome.runtime.sendMessage({ type: "pick", draft: pick }).catch(() => null);
    if (!res || !res.ok) return flash((res && res.error) || t("ed.pickFailed"), pickMsg, "err");
    pickMsg.className = "status";
    pickMsg.textContent = t("ed.siteOpening");
    if (isPopup) window.close();
  });
});

/* Essayer : recherche d'essai, dans un nouvel onglet, avec les réglages en cours */
ed.tryBtn.addEventListener("click", async () => {
  const builtin = draft.builtin ? ORIGINAL_BY_ID.get(draft.id) : null;
  const { spec, error } = checkSpec(
    { url: ed.url.value, payload: draft.mode === "url" ? ed.payload.value : "", encode: draft.mode === "url" ? ed.encode.value : "", ascii: draft.mode === "url" && ed.ascii.checked },
    { allowOptions: Boolean(builtin) }
  );
  if (error) return flash(error, addMsg, "err");
  const q = ed.detQ.value.trim() || input.value.trim() || t("ed.sampleQuery");
  const url = await buildUrl(spec, q, await loadOptions());
  const fill = draft.mode === "fill" ? draft.fill : null;
  if (fill) {
    // Site pas encore autorisé (ex. agence fournie qui remplit un champ) : on
    // le demande ici, le clic sur « Essayer » le permet.
    const host = hostOf(url, {});
    if (host && !(await chrome.permissions.contains({ origins: [originPattern(host)] }))) {
      const granted = await chrome.permissions.request({ origins: fillOriginPatterns(host) }).catch(() => false);
      if (!granted) return flash(t("ed.permRefused", { host }), addMsg, "err");
    }
  }
  const res = await chrome.runtime.sendMessage({ type: "try", url, q, fill, builtinId: builtin ? builtin.id : null }).catch(() => null);
  flash(res && res.ok ? t("ed.tryStarted", { q }) : (res && res.error) || t("ed.tryFailed"), addMsg, res && res.ok ? "ok" : "err");
});

// Annuler : pendant un ajout, revient à l'étape « détecter » ; sinon, à la liste.
ed.cancel.addEventListener("click", () => {
  if (draft && !draft.editing) { resetEditor(); ed.detUrl.focus(); }
  else leaveEditor();
});

ed.share.addEventListener("click", () => copyShareCode({ agencyIds: [draft.id] }, addMsg));

// « Mise à jour disponible » : la version livrée a changé depuis la version modifiée.
function showUpdateBox(a) {
  const box = $id("updBox");
  const v = updatedAgencies.has(a.id) ? AGENCIES.find((x) => x.id === a.id)?.revised : null;
  box.hidden = !v;
  if (v) $id("updText").textContent = t("upd.text", { version: v, name: a.name });
}
$id("updTake").addEventListener("click", () => ed.reset.click()); // = « Rétablir l'original »
$id("edKeptGo").addEventListener("click", () => {
  const id = draft && draft.id;
  if (id) redactionRun(() => redactionCompareAgency(id));
});
$id("updKeep").addEventListener("click", async () => {
  const id = draft.id;
  await markOverrideSeen(id);
  updatedAgencies.delete(id);
  $id("updBox").hidden = true;
  flash(t("upd.kept"), addMsg, "ok");
  ed.name.focus();
});

ed.reset.addEventListener("click", async () => {
  const id = draft.id;
  const { [OVERRIDES_KEY]: overrides = {} } = await chrome.storage.local.get(OVERRIDES_KEY);
  delete overrides[id];
  await chrome.storage.local.set({ [OVERRIDES_KEY]: overrides });
  await markOverrideSeen(id, false);
  await leaveEditor(id);
  await releaseUnusedOrigins(); // ex. agence fournie qui avait changé de site
});

/* Étape 3 : ajouter (ou enregistrer la modification) */
addForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  ["name", "url", "payload", "encode", "login"].forEach((k) => touched.add(k));
  const error = validate();
  if (error) return flash(error, addMsg, "err");
  const id = draft.id;
  const name = ed.name.value.trim();
  const raw = { url: ed.url.value, payload: draft.mode === "url" ? ed.payload.value : "", encode: draft.mode === "url" ? ed.encode.value : "", ascii: draft.mode === "url" && ed.ascii.checked };

  if (draft.builtin) {
    // Agence fournie, modifiée comme une agence ajoutée : on n'enregistre que
    // l'écart avec l'original (fill : repères, ou false = « adresse de recherche »).
    const original = ORIGINAL_BY_ID.get(id);
    const { spec: full } = checkSpec(raw, { allowOptions: true });
    const { ascii: _ascii, ...spec } = full; // « sans accents » : seulement l'écart avec l'original, ci-dessous
    const asciiOverride = raw.ascii !== Boolean(original.ascii) ? raw.ascii : undefined;
    const { [OVERRIDES_KEY]: overrides = {} } = await chrome.storage.local.get(OVERRIDES_KEY);
    let fillOverride; // undefined : comme l'original
    if (draft.mode === "url") {
      if (original.fill) fillOverride = false;
    } else {
      const picked = draft.fill ? cleanFill(draft.fill) : null;
      if (picked) delete picked.delay;
      const unchanged = original.fill && picked && picked.input === original.fill.input
        && (picked.submit || "") === (original.fill.submit || "")
        && hostOf(spec.url, cachedOptions) === hostOf(original.url, cachedOptions);
      if (!unchanged) fillOverride = picked;
    }
    const renamed = name !== original.name;
    // Page de connexion : undefined = celle de l'original, false = aucune.
    const login = cleanLogin(ed.login.value, null, cachedOptions || {});
    // (Agence déplacée sur un autre site : la page de connexion livrée n'y suit que si on la garde explicitement.)
    const movedSite = hostOf(spec.url, cachedOptions) !== hostOf(original.url, cachedOptions);
    const loginOverride = login ? (login === original.login && !movedSite ? undefined : login) : (original.login ? false : undefined);
    const same = spec.url === original.url && (spec.payload || "") === (original.payload || "")
      && (spec.encode || []).join() === (original.encode || []).join() && fillOverride === undefined && !renamed
      && loginOverride === undefined && asciiOverride === undefined;
    if (same) delete overrides[id];
    else overrides[id] = { ...spec, ...(fillOverride !== undefined ? { fill: fillOverride } : {}), ...(renamed ? { name } : {}),
      ...(loginOverride !== undefined ? { login: loginOverride } : {}), ...(asciiOverride !== undefined ? { ascii: asciiOverride } : {}) };
    await chrome.storage.local.set({ [OVERRIDES_KEY]: overrides });
    await markOverrideSeen(id, !same); // version enregistrée maintenant : plus de « Mise à jour »

  } else {
    const agency = cleanCustomAgency({ id, name, ...raw, fill: draft.mode === "fill" ? draft.fill : undefined, login: ed.login.value });
    if (!agency) return flash(t("ed.err.invalid"), addMsg, "err");
    const data = await chrome.storage.local.get({ [CUSTOM_KEY]: [], [STORAGE_KEY]: DEFAULT_CHECKED });
    const before = data[CUSTOM_KEY].find((c) => c && c.id === id);
    if (before) {
      const after = data[CUSTOM_KEY].map((c) => (c && c.id === id ? agency : c));
      await chrome.storage.local.set({ [CUSTOM_KEY]: after });

    } else {
      if (data[CUSTOM_KEY].length >= MAX_CUSTOM) return flash(t("ed.err.max", { max: MAX_CUSTOM }), addMsg, "err");
      await chrome.storage.local.set({
        [CUSTOM_KEY]: data[CUSTOM_KEY].concat(agency),
        [STORAGE_KEY]: data[STORAGE_KEY].concat(id) // cochée d'office
      });

    }
  }
  // Dossier choisi dans le formulaire.
  const { folderOf } = await loadFolders();
  if (ed.folder.value) folderOf[id] = ed.folder.value; else delete folderOf[id];
  await chrome.storage.local.set({ [FOLDER_OF_KEY]: folderOf });
  await leaveEditor(id); // efface aussi le brouillon de repérage
  await releaseUnusedOrigins(); // ex. passée d'un champ à remplir à une adresse de recherche
});

settingsForm.addEventListener("submit", (e) => e.preventDefault()); // Entrée : enregistré au « change »

// Après reconstruction d'une liste : remet le focus sur le même élément.
const focusKey = () => document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : undefined;
// Dernière interaction au clavier (et non à la souris) : sert à rendre le focus
// à un outil de ligne, qui n'est affiché qu'au survol ou au focus clavier.
let keyboardNav = false;
const TOOL_ROW = "li.agency, .group-head, .sel-row";
// Ligne parcourue au clavier : ses outils restent affichés tant que le focus y est
// (le navigateur retire le focus avant de le déplacer : sans cette marque, Tab
// sauterait les outils). Un clic de souris ne la pose pas.
document.addEventListener("keydown", () => {
  keyboardNav = true;
  document.activeElement?.closest?.(TOOL_ROW)?.classList.add("kbd-tools");
}, true);
document.addEventListener("pointerdown", () => { keyboardNav = false; }, true);
document.addEventListener("focusin", (e) => { if (keyboardNav) e.target.closest?.(TOOL_ROW)?.classList.add("kbd-tools"); });
document.addEventListener("focusout", (e) => {
  const row = e.target.closest?.(TOOL_ROW);
  if (row && !row.contains(e.relatedTarget)) row.classList.remove("kbd-tools");
});
function restoreFocus(container, key) {
  if (!key) return;
  const el = container.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!el) return;
  const palette = el.closest(".palette");
  if (palette) { palette.hidden = false; palette.parentElement.querySelector(".swatch")?.setAttribute("aria-expanded", "true"); }
  // Au clavier, les outils de la ligne sont affichés le temps de leur rendre le
  // focus (un bouton non affiché ne peut pas le recevoir) ; ensuite le focus
  // clavier suffit à les garder. Après un clic, rien : ils partent avec la souris.
  if (keyboardNav) el.closest(TOOL_ROW)?.classList.add("kbd-tools");
  el.focus();
}
