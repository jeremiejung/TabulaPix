"use strict";
/*
 * Ouvre en arrière-plan les onglets demandés par la popup (ou réutilise
 * l'onglet de l'agence s'il est déjà ouvert) et, pour les agences « fill »,
 * tape les mots-clés dans le champ de recherche une fois la page chargée.
 * Aucune requête réseau : seulement chrome.tabs et chrome.scripting.
 * Les recherches en attente sont gardées en mémoire de session (effacée
 * à la fermeture de Chrome), au cas où Chrome mettrait ce script en veille.
 */

importScripts("config.js", "i18n.js", "shared.js"); // AGENCIES/OPTIONS : seule source des sites et des champs

// Langue des messages : celle choisie dans les réglages (ou du navigateur).
loadLang(); // relue quand elle change : voir l'écoute unique du stockage, plus bas

const PENDING = "pendingFills";
const AGENCY_BY_ID = new Map(AGENCIES.map((a) => [a.id, a]));

// Nom de domaine d'une agence, d'après son adresse effective et les options.
const agencyHost = (agency, options) => hostOf(agency.url, options);
const MAX_ATTEMPTS = 5; // ex. page de connexion ou d'erreur avant la vraie page
// Au-delà, une saisie en attente est oubliée : elle ne doit jamais partir plus tard
// sur une page que l'utilisateur ouvre lui-même sur le site de l'agence. Assez long
// pour une connexion lente (code reçu par SMS, mot de passe à retrouver).
const PENDING_MS = 10 * 60 * 1000;
// Même page demandée (sans le fragment « #… »).
function sameNavUrl(a, b) {
  try { const x = new URL(a), y = new URL(b); x.hash = ""; y.hash = ""; return x.href === y.href; } catch (_) { return false; }
}

async function getPending() {
  return (await chrome.storage.session.get({ [PENDING]: {} }))[PENDING];
}
async function setPending(p) {
  await chrome.storage.session.set({ [PENDING]: p });
}
// Les modifications des recherches en attente passent une par une : plusieurs
// onglets qui finissent de charger en même temps ne s'écrasent plus.
let pendingLock = Promise.resolve();
function updatePending(change) {
  const run = pendingLock.then(async () => {
    const pending = await getPending();
    const before = JSON.stringify(pending);
    const result = await change(pending);
    if (JSON.stringify(pending) !== before) await setPending(pending); // rien à réécrire sinon
    return result;
  });
  pendingLock = run.catch(() => {});
  return run;
}

/* Onglets ouverts par TabulaPix pour une agence. Un site peut rediriger
   l'onglet ailleurs dès son ouverture (page de connexion sur une autre
   adresse…) : l'onglet reste celui de l'agence et sera réutilisé à la
   recherche suivante, au lieu d'en ouvrir un nouveau. Seules comptent les
   adresses atteintes juste après l'ouverture : un onglet que l'utilisateur
   emmène ensuite vers un autre site n'est jamais repris. */
const OWNERS = "agencyTabs"; // { idOnglet: { id: agence, hosts: [sites], at: ouverture } }
const REDIRECT_MS = 15000;   // délai pendant lequel une redirection compte
let ownersLock = Promise.resolve();
// change() renvoie true s'il a modifié quelque chose : sinon, rien n'est réécrit.
function updateOwners(change) {
  const run = ownersLock.then(async () => {
    const owners = (await chrome.storage.session.get({ [OWNERS]: {} }))[OWNERS];
    if (await change(owners)) await chrome.storage.session.set({ [OWNERS]: owners });
  });
  ownersLock = run.catch(() => {});
  return run;
}
// Adresses atteintes récemment par chaque onglet (en mémoire, quelques
// secondes) : une redirection immédiate peut être signalée avant même que
// l'onglet soit enregistré comme celui de l'agence.
const recentHosts = new Map(); // idOnglet → [{ host, t }]
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!info.url) return;
  let host = null;
  try { host = new URL(info.url).hostname; } catch (_) { return; }
  const now = Date.now();
  recentHosts.set(tabId, (recentHosts.get(tabId) || []).filter((e) => now - e.t < REDIRECT_MS).concat({ host, t: now }));
  for (const [id, list] of recentHosts) if (now - list[list.length - 1].t > REDIRECT_MS) recentHosts.delete(id);
  updateOwners((owners) => {
    const o = owners[tabId];
    if (!o || now - o.at >= REDIRECT_MS || o.hosts.includes(host)) return false;
    o.hosts.push(host);
    return true;
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg) return;
  // (LANG est tenu à jour par loadLang() au démarrage et à chaque changement.)

  // Messages de la popup / du panneau de l'extension.
  // (L'adresse peut porter un #, ex. popup.html#import ouverte dans un onglet.)
  if (String(sender.url || "").split(/[?#]/)[0] === chrome.runtime.getURL("popup.html")) {
    if (msg.type === "sweep" && Array.isArray(msg.jobs) && typeof msg.q === "string") {
      loadOptions()
        .then((options) => loadAgencies(options).then((agencies) => sweep(validJobs(msg.jobs, options, agencies.all), msg.q)))
        .catch(() => { /* onglet fermé, Chrome occupé… : rien à faire de plus */ });
      sendResponse({ ok: true }); // la popup peut se fermer : l'ouverture continue ici
    } else if (msg.type === "pick") {
      startPick(msg.draft).then(sendResponse);
      return true;
    } else if (msg.type === "try") {
      tryAgency(msg).then(sendResponse);
      return true;
    } else if (msg.type === "login" && typeof msg.id === "string") {
      openLogin(msg.id).then(sendResponse, () => sendResponse({ ok: false }));
      return true;
    } else if (msg.type === "panelOpened") {
      syncActionWithPanel().then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
      return true;
    }
    return;
  }

  // Messages du bandeau de repérage, depuis l'onglet du site.
  if (sender.tab && (msg.type === "picked" || msg.type === "pickCancel")) {
    handlePicked(sender, msg).then(sendResponse);
    return true;
  }
});

/* Colonne latérale ouverte : un clic sur l'icône de l'extension agit sur la
   colonne (Chrome l'ouvre ou la ferme) au lieu d'ouvrir une popup par-dessus.
   Colonne fermée partout : la popup revient, sauf si la colonne est le mode
   retenu (dernier choix, mémorisé sur cet ordinateur) : l'icône rouvre alors
   la colonne. */
const MODE_KEY = "preferredMode"; // "panel" : l'icône ouvre la colonne ; sinon la fenêtre
async function syncActionWithPanel() {
  let open;
  try { open = (await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] })).length > 0; }
  catch (_) { return; } // Chrome trop ancien : comportement par défaut
  const { [MODE_KEY]: mode } = await chrome.storage.local.get(MODE_KEY);
  const panel = open || mode === "panel";
  await chrome.action.setPopup({ popup: panel ? "" : "popup.html" });
  try { await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: panel }); } catch (_) { /* sans colonne */ }
}
// Quand revérifier : ouverture signalée par la colonne, ouverture et
// fermeture de la colonne (Chrome récent), changement d'onglet ou de fenêtre
// (Chrome plus ancien : la fermeture se remarque au plus tard là), démarrage.
if (chrome.sidePanel && chrome.sidePanel.onOpened) chrome.sidePanel.onOpened.addListener(() => syncActionWithPanel());
if (chrome.sidePanel && chrome.sidePanel.onClosed) chrome.sidePanel.onClosed.addListener(() => setTimeout(syncActionWithPanel, 100));
chrome.tabs.onActivated.addListener(() => syncActionWithPanel());
chrome.windows.onFocusChanged.addListener(() => syncActionWithPanel());
syncActionWithPanel();
// Au démarrage de Chrome (et à l'installation ou la mise à jour) : le mode retenu s'applique
// tout de suite, sans attendre un changement d'onglet.
chrome.runtime.onStartup.addListener(() => syncActionWithPanel());
chrome.runtime.onInstalled.addListener(() => syncActionWithPanel());

// Carnet : Referer de TabulaPix sur les tuiles OpenStreetMap demandées par les pages de
// l'extension (voir shared.js). Posée à l'installation, au démarrage et quand l'autorisation
// du serveur de tuiles est accordée ; sans cette autorisation, la règle n'agit pas.
const installRefererRule = () => installCarnetRefererRule().catch(() => {});
chrome.runtime.onInstalled.addListener(installRefererRule);
chrome.runtime.onStartup.addListener(installRefererRule);
chrome.permissions.onAdded.addListener((p) => { if ((p.origins || []).includes(CARNET_TILES_ORIGIN)) installRefererRule(); });

// Menu du clic droit sur l'icône de TabulaPix : « Carnet de photographes » quand le carnet est activé, « Administrer la
// rédaction » sur un poste d'admin (option activée et clé créée). Et un raccourci clavier facultatif (« open-carnet »,
// sans touche proposée), sans effet quand le carnet est désactivé. Chacun ouvre son onglet ou le ramène devant.
const CARNET_MENU_ID = "open-carnet", REDACTION_MENU_ID = "open-redaction-admin";
let actionMenuQueue = Promise.resolve();
const carnetEnabled = async () => (await chrome.storage.local.get(CARNET_ON_KEY))[CARNET_ON_KEY] === true;
async function redactionAdminHere() {
  const d = await chrome.storage.local.get([REDACTION_ENABLED_KEY, REDACTION_ADMIN_KEY]);
  return d[REDACTION_ENABLED_KEY] === true && Boolean(d[REDACTION_ADMIN_KEY]);
}
function syncActionMenu() {
  if (!chrome.contextMenus) return Promise.resolve();
  actionMenuQueue = actionMenuQueue.then(async () => {
    const entries = [[CARNET_MENU_ID, "carnet.menu", await carnetEnabled()], [REDACTION_MENU_ID, "redaction.menu", await redactionAdminHere()]];
    await loadLang();
    await chrome.contextMenus.removeAll(); // les seuls éléments de menu de TabulaPix
    for (const [id, key, on] of entries) {
      if (on) await new Promise((done) => chrome.contextMenus.create({ id, title: t(key), contexts: ["action"] }, () => { void chrome.runtime.lastError; done(); }));
    }
  }).catch(() => {});
  return actionMenuQueue;
}
chrome.runtime.onInstalled.addListener(() => syncActionMenu());
chrome.runtime.onStartup.addListener(() => syncActionMenu());
// Clé de session du carnet (carnet-store.js, mémoire de session de Chrome) : effacée quand le carnet est désactivé,
// effacé ou remplacé (Options, configuration importée, configuration d'usine), ou quand le délai passe à « onglet ».
function clearCarnetSession(changes) {
  const off = CARNET_ON_KEY in changes && changes[CARNET_ON_KEY].newValue !== true;
  const gone = CARNET_KEY in changes && !changes[CARNET_KEY].newValue;
  const tabOnly = CARNET_LOCK_KEY in changes && carnetLockMinutes(changes[CARNET_LOCK_KEY].newValue) === 0;
  if (off || gone || tabOnly) chrome.storage.session.remove("carnetSessionKey").catch(() => {});
  // Code ou enveloppe en attente d'aperçu, code d'agences passé par le carnet, clé de lecture de la rédaction collée
  // sans carnet (redactionReadKey, popup-redaction.js) : plus rien à reprendre quand le carnet est désactivé ou effacé.
  if (off || gone) chrome.storage.session.remove([CARNET_PENDING_KEY, CARNET_PENDING_ENV_KEY, AGENCY_PENDING_KEY, "redactionReadKey"]).catch(() => {});
}
// Une seule écoute du stockage local : langue des messages, mode de l'icône (fenêtre ou colonne), menu de l'icône,
// clé de session du carnet.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (LANG_KEY in changes) loadLang();
  if (MODE_KEY in changes) syncActionWithPanel();
  // redactionAdmin est réécrit souvent (page Rédaction) : le menu ne suit que son apparition et sa disparition.
  const a = changes[REDACTION_ADMIN_KEY], adminCame = Boolean(a) && Boolean(a.oldValue) !== Boolean(a.newValue);
  if (CARNET_ON_KEY in changes || LANG_KEY in changes || REDACTION_ENABLED_KEY in changes || adminCame) syncActionMenu();
  clearCarnetSession(changes);
});
// Fermer le dernier onglet du carnet le verrouille : la clé de session part. La page Rédaction compte comme un onglet
// du carnet (elle l'ouvre pour administrer). Un rechargement ne ferme pas l'onglet (pas de onRemoved) : il rouvre le
// carnet sans la phrase, dans le délai.
chrome.tabs.onRemoved.addListener(async (closedId) => {
  const urls = ["carnet.html", "redaction.html"].map((page) => chrome.runtime.getURL(page));
  const tabs = await chrome.tabs.query({}).catch(() => null);
  if (!tabs) return;
  const open = tabs.some((tab) => tab.id !== closedId && [tab.url, tab.pendingUrl].some((u) => typeof u === "string" && urls.some((url) => u.startsWith(url))));
  if (!open) chrome.storage.session.remove("carnetSessionKey").catch(() => {});
});
if (chrome.contextMenus) chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === CARNET_MENU_ID) carnetEnabled().then((on) => (on ? openCarnetTab() : syncActionMenu())).catch(() => {});
  if (info.menuItemId === REDACTION_MENU_ID) redactionAdminHere().then((on) => (on ? openExtensionTab("redaction.html") : syncActionMenu())).catch(() => {});
});
chrome.commands.onCommand.addListener((command) => {
  if (command === CARNET_MENU_ID) carnetEnabled().then((on) => { if (on) return openCarnetTab(); }).catch(() => {});
});

// Ne garde que les recherches qui pointent, en https, vers le site déclaré
// pour cette agence (config.js ou agence ajoutée par l'utilisateur).
function validJobs(jobs, options, agencies) {
  const byId = new Map(agencies.map((a) => [a.id, a]));
  const out = [];
  for (const job of jobs) {
    const agency = job && byId.get(job.id);
    if (!agency) continue;
    let u;
    try { u = new URL(job.url); } catch (_) { continue; }
    const host = agencyHost(agency, options);
    if (u.protocol !== "https:" || !host || u.hostname !== host) continue;
    const folder = job.folder && typeof job.folder === "object" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(String(job.folder.id))
      ? { id: String(job.folder.id), name: String(job.folder.name || "").slice(0, 60), color: FOLDER_COLORS.includes(job.folder.color) ? job.folder.color : "gray" }
      : null;
    // Recherche dans l'article affiché (Sirius) : chemin des articles et adresse du panneau,
    // de l'agence fournie seulement (config.js), options appliquées.
    const article = agency.article && !agency.custom && typeof agency.article.path === "string" && typeof agency.article.url === "string"
      && (!agency.article.option || optionValue(agency.article.option, options) === "on") // désactivée dans ⚙ : onglet à part
      ? { path: agency.article.path, url: applyOptions(agency.article.url, options) } : null;
    out.push({ id: agency.id, url: job.url, host, fill: agency.fill || null, folder, article, ascii: Boolean(agency.ascii),
      login: loginPage(agency, options), wallTitle: agency.login && typeof agency.loggedOutTitle === "string" ? agency.loggedOutTitle : null });
  }
  return out;
}

// Recherches à la file : une deuxième recherche lancée pendant que la première ouvre
// encore ses onglets attend qu'elle ait fini, puis reprend ses onglets (sinon chacune
// ouvrirait les siens : un double clic sur « Lancer la recherche » doublait les onglets).
let sweepLock = Promise.resolve();
function sweep(jobs, q) {
  const run = sweepLock.then(() => runSweep(jobs, q));
  // Jamais bloquée : une recherche qui ne finirait pas laisse passer la suivante après 20 s.
  sweepLock = Promise.race([run, new Promise((r) => setTimeout(r, 20000))]).catch(() => {});
  return run;
}

async function runSweep(jobs, q) {
  jobs = await searchInArticle(jobs, q); // Sirius : dans l'article affiché, s'il y en a un
  if (!jobs.length) return;
  // L'onglet d'un repérage en cours n'est jamais réutilisé.
  const { [PICK_KEY]: pick } = await chrome.storage.session.get(PICK_KEY);
  const existing = (await chrome.tabs.query({ windowType: "normal" })).filter((tab) => !pick || tab.id !== pick.tabId);

  // Onglet à réutiliser pour chaque agence : d'abord ceux qui sont sur la
  // même page (même site + même chemin), puis ceux qui sont juste sur le
  // même site. Un onglet ne sert qu'à une seule agence (ex. Getty Creative
  // et Getty Actu partagent le même site).
  const claimed = new Set();
  // Un onglet ouvert sur un article (Sirius) est un travail en cours : jamais réutilisé
  // pour la recherche normale de l'agence, qui s'ouvre à côté.
  for (const job of jobs) {
    if (!job.article) continue;
    for (const tab of existing) {
      try { const u = new URL(tab.url || tab.pendingUrl); if (u.hostname === job.host && new RegExp(job.article.path).test(u.pathname)) claimed.add(tab.id); } catch (_) { /* adresse illisible */ }
    }
  }
  const reuse = new Array(jobs.length).fill(null);
  // D'abord l'onglet déjà ouvert par TabulaPix pour cette agence, même s'il a
  // été redirigé (ex. page de connexion) sur une autre adresse.
  const owners = (await chrome.storage.session.get({ [OWNERS]: {} }))[OWNERS];
  jobs.forEach((job, i) => {
    if (job.id === "essai") return; // un essai ouvre toujours son propre onglet
    const t = existing.find((tab) => {
      const o = owners[tab.id];
      if (!o || o.id !== job.id || claimed.has(tab.id)) return false;
      const where = tab.url || tab.pendingUrl;
      if (!where || where === "about:blank") return true; // ouvert à l'instant, pas encore d'adresse : c'est le sien
      try { return o.hosts.includes(new URL(where).hostname); } catch (_) { return false; } // en chargement : adresse en attente
    });
    if (t) { reuse[i] = t; claimed.add(t.id); }
  });
  for (const minScore of [2, 1]) {
    jobs.forEach((job, i) => {
      if (reuse[i] || job.id === "essai") return;
      const t = findTab(existing, job.url, claimed, minScore);
      if (t) { reuse[i] = t; claimed.add(t.id); }
    });
  }

  // Les onglets s'ouvrent en arrière-plan : l'utilisateur reste sur son onglet.
  const byFolder = new Map(); // dossier → { folder, tabs } pour les groupes d'onglets
  for (const [i, job] of jobs.entries()) {
    let tab;
    const started = Date.now();
    const fillJob = job.fill ? { q, id: job.id, host: job.host, fill: job.fill, attempts: 0, at: started } : null;
    // Onglet réutilisé : la recherche à taper est notée AVANT de le recharger (une
    // page en cache peut finir de charger avant tout le reste), mais elle attend le
    // début de cette navigation-ci : la fin du chargement de la page d'avant ne compte pas.
    if (fillJob && reuse[i]) await updatePending((pending) => { pending[reuse[i].id] = { ...fillJob, waitLoading: true, waitUrl: job.url }; });
    try {
      tab = reuse[i]
        ? await chrome.tabs.update(reuse[i].id, { url: job.url })
        : await chrome.tabs.create({ url: job.url, active: false });
    } catch (_) {
      if (reuse[i]) updatePending((pending) => { delete pending[reuse[i].id]; });
      // Onglet fermé entre-temps : on en ouvre un nouveau, sans bloquer les autres agences.
      try { tab = await chrome.tabs.create({ url: job.url, active: false }); } catch (_) { continue; }
    }
    // Onglet réutilisé : Chrome a pris en compte la nouvelle navigation ; la page qui
    // finira de charger est la sienne, même si le site la redirige ailleurs (Chrome ne
    // signale alors que l'adresse d'arrivée, jamais celle demandée).
    if (fillJob && reuse[i] && tab.id === reuse[i].id) {
      await updatePending((pending) => { if (pending[tab.id] && pending[tab.id].waitLoading) pending[tab.id].armed = true; });
      // Page en cache déjà chargée avant cet instant : on tape maintenant.
      try {
        const now = await chrome.tabs.get(tab.id);
        let h = null;
        try { h = new URL(now.url).hostname; } catch (_) { /* pas encore d'adresse */ }
        if (now.status === "complete" && sameOrTwinHost(h, job.host)) runPendingFill(tab.id, now);
      } catch (_) { /* fermé */ }
    }
    if (fillJob && tab.id !== (reuse[i] && reuse[i].id)) {
      // Nouvel onglet : noté tout de suite ; s'il a déjà fini de charger, on tape maintenant.
      await updatePending((pending) => { pending[tab.id] = { ...fillJob }; });
      try {
        const now = await chrome.tabs.get(tab.id);
        let h = null;
        try { h = new URL(now.url).hostname; } catch (_) { /* pas encore d'adresse */ }
        if (now.status === "complete" && sameOrTwinHost(h, job.host)) runPendingFill(tab.id, now);
      } catch (_) { /* fermé */ }
    }
    // L'onglet est désormais celui de l'agence (redirections comprises).
    if (job.id !== "essai") {
      const seen = (recentHosts.get(tab.id) || []).filter((e) => e.t >= started).map((e) => e.host);
      // Onglet réutilisé pour la même agence : on garde les adresses déjà
      // connues (une redirection vers la même page n'est pas toujours signalée).
      await updateOwners((o) => {
        const known = o[tab.id] && o[tab.id].id === job.id ? o[tab.id].hosts : [];
        o[tab.id] = { id: job.id, hosts: [...new Set([job.host, ...known, ...seen])], at: started };
        // Agence à page de connexion : la recherche, pour la relancer après connexion.
        if (job.login) o[tab.id].login = { search: job.url, page: job.login, title: job.wallTitle, state: "search", since: started };
        return true;
      });
    }
    if (job.folder) {
      if (!byFolder.has(job.folder.id)) byFolder.set(job.folder.id, { folder: job.folder, tabs: [] });
      byFolder.get(job.folder.id).tabs.push(tab);
    }
  }
  await groupTabs(byFolder);
}

/* Groupes d'onglets (option) : un groupe Chrome par dossier, à son nom et
   dans sa couleur ; à la recherche suivante, le groupe du dossier est repris
   s'il est encore ouvert dans la fenêtre (même renommé par l'utilisateur). */
const GROUP_COLORS = { blue: "blue", teal: "cyan", green: "green", amber: "yellow", orange: "orange", red: "red", pink: "pink", violet: "purple", gray: "grey" };
const GROUP_IDS = "folderTabGroups"; // { "dossier:fenêtre": idGroupe } (session)
async function groupTabs(byFolder) {
  const { [TAB_GROUPS_KEY]: pref = {} } = await chrome.storage.local.get(TAB_GROUPS_KEY);
  if (!pref.enabled || !byFolder.size) return;
  // Autorisation facultative, refusée ou retirée dans Chrome : pas de groupes.
  if (!(await chrome.permissions.contains(TAB_GROUPS_PERMISSION).catch(() => false)) || !chrome.tabGroups) return;
  const { [GROUP_IDS]: known = {} } = await chrome.storage.session.get(GROUP_IDS);
  for (const { folder, tabs } of byFolder.values()) {
    const byWindow = new Map();
    // Un onglet épinglé ne peut pas entrer dans un groupe : il reste où il est
    // (sinon Chrome refuserait tout le groupe).
    for (const t of tabs) { if (t.pinned) continue; if (!byWindow.has(t.windowId)) byWindow.set(t.windowId, []); byWindow.get(t.windowId).push(t.id); }
    for (const [windowId, tabIds] of byWindow) {
      const key = folder.id + ":" + windowId;
      let groupId = null;
      try { const g = await chrome.tabGroups.get(known[key]); if (g.windowId === windowId) groupId = g.id; } catch (_) { /* groupe fermé */ }
      if (groupId === null) {
        try { const [g] = await chrome.tabGroups.query({ windowId, title: folder.name }); if (g) groupId = g.id; } catch (_) { /* rien */ }
      }
      try {
        const isNew = groupId === null;
        // Groupe déjà ouvert que l'utilisateur a replié : il le reste (relu avant
        // d'y ajouter les onglets, au cas où Chrome le déplierait à ce moment-là).
        let wasCollapsed = false;
        if (!isNew) { try { wasCollapsed = (await chrome.tabGroups.get(groupId)).collapsed === true; } catch (_) { /* rien */ } }
        groupId = await chrome.tabs.group(isNew ? { tabIds, createProperties: { windowId } } : { tabIds, groupId });
        // Jamais replié s'il contient l'onglet affiché : Chrome le masquerait
        // et sauterait vers un autre onglet sous les yeux de l'utilisateur.
        const [active] = await chrome.tabs.query({ active: true, windowId });
        const collapsed = (Boolean(pref.collapsed) || wasCollapsed) && !(active && active.groupId === groupId);
        // Nom et couleur seulement à la création : un groupe renommé dans Chrome le reste.
        await chrome.tabGroups.update(groupId, isNew
          ? { title: folder.name, color: GROUP_COLORS[folder.color] || "grey", collapsed }
          : { collapsed });
        known[key] = groupId;
      } catch (_) { /* fenêtre fermée, onglet déplacé entre-temps… */ }
    }
  }
  await chrome.storage.session.set({ [GROUP_IDS]: known });
}

// Onglet affiché sur un article d'une agence qui sait chercher dans ses articles (Sirius :
// …/articles/185013/) : sa recherche s'ouvre dans le panneau de cet article
// (…/articles/185013/medias/search/images?search=…) au lieu d'un onglet à part. Renvoie
// les autres recherches, à ouvrir comme d'habitude.
async function searchInArticle(jobs, q) {
  if (!jobs.some((j) => j.article)) return jobs;
  let active = null, here = null;
  try { [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true, windowType: "normal" }); } catch (_) { /* rien */ }
  try { here = new URL(active.url); } catch (_) { return jobs; }
  const rest = [];
  for (const job of jobs) {
    let m = null;
    try { m = job.article && here.protocol === "https:" && here.hostname === job.host && new RegExp(job.article.path).exec(here.pathname); } catch (_) { /* motif invalide */ }
    if (!m || !/^\d{1,12}$/.test(m[1] || "")) { rest.push(job); continue; }
    let u = null;
    const words = job.ascii ? asciiQuery(q) : q; // agence « sans accents » : aussi dans l'article
    try { u = new URL(job.article.url.split("{article}").join(m[1]).split("{q}").join(encodeURIComponent(words))); } catch (_) { /* adresse invalide */ }
    if (!u || u.protocol !== "https:" || u.hostname !== job.host) { rest.push(job); continue; }
    await openInArticle(active.id, u, words);
  }
  return rest;
}
// Comme le bouton de recherche de Sirius : l'adresse change sans recharger la page, et
// l'application (React Router) affiche le panneau. Sans autorisation du site, ou si la page
// ne l'accepte pas : l'onglet charge l'adresse (la page de l'article est rechargée).
async function openInArticle(tabId, u, q) {
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: navigateInApp, args: [u.pathname + u.search, q] });
    if (res && res.result === true) return;
  } catch (_) { /* pas d'autorisation, page protégée… */ }
  try { await chrome.tabs.update(tabId, { url: u.href }); } catch (_) { /* onglet fermé */ }
}
// Exécutée DANS la page : navigation interne (history + popstate, que React Router écoute).
// Sirius ouvre son panneau au premier changement d'adresse mais efface alors la recherche :
// une fois le panneau là, l'adresse est renvoyée (comme un second clic), puis, si le champ
// n'a toujours pas les mots-clés, ils y sont tapés et la recherche est validée.
async function navigateInApp(path, q) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const go = () => {
    const st = history.state && typeof history.state === "object" ? history.state : {};
    const next = { usr: null, key: Math.random().toString(36).slice(2, 10) };
    if (typeof st.idx === "number") next.idx = st.idx + 1;
    history.pushState(next, "", path);
    dispatchEvent(new PopStateEvent("popstate", { state: next }));
  };
  const field = () => [...document.querySelectorAll('[role="dialog"] input[type="search"], [role="dialog"] input[name="search"]')]
    .find((el) => el.getClientRects().length) || null;
  try {
    const target = path.split("?")[0];
    go();
    if (location.pathname !== target) return false;
    let input = null;
    for (let i = 0; i < 40 && !(input = field()); i++) await sleep(150); // panneau affiché (6 s au plus)
    if (!input) return true; // pas de champ repérable : l'adresse est la bonne, rien de plus à faire
    await sleep(250);
    if ((field() || input).value !== q) { go(); await sleep(400); }
    input = field() || input;
    if (input.value !== q) {
      const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      input.focus();
      proto.set.call(input, q);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      const enter = (type) => input.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      if (enter("keydown") && enter("keypress") && input.form) input.form.requestSubmit();
      enter("keyup");
    }
    return true;
  } catch (_) { return false; }
}

// Score 2 : même site et même chemin ; 1 : même site ; 0 : autre site.
function matchScore(tabUrl, target) {
  let u;
  try { u = new URL(tabUrl); } catch (_) { return 0; }
  if (u.hostname !== target.hostname) return 0;
  return u.pathname === target.pathname ? 2 : 1;
}

function findTab(tabs, url, claimed, minScore) {
  let target;
  try { target = new URL(url); } catch (_) { return null; }
  return tabs.find((t) => !claimed.has(t.id) && (t.url || t.pendingUrl) && matchScore(t.url || t.pendingUrl, target) >= minScore) || null;
}

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status === "loading") {
    navigationStarted(tabId, [info.url, tab && tab.pendingUrl, tab && tab.url]);
    return;
  }
  if (info.status !== "complete") return;
  injectPickerIfNeeded(tabId, tab);
  runPendingFill(tabId, tab);
});

// Une navigation commence : si c'est celle demandée pour cet onglet réutilisé, la
// saisie notée l'attendait. Celle d'avant (redirection en cours) ne compte pas.
function navigationStarted(tabId, urls) {
  return updatePending((pending) => {
    const j = pending[tabId];
    if (j && j.waitLoading && urls.some((u) => u && sameNavUrl(u, j.waitUrl))) { delete j.waitLoading; delete j.waitUrl; }
  });
}

async function runPendingFill(tabId, tab) {
  let host = null;
  try { host = new URL(tab.url).hostname; } catch (_) { /* adresse illisible */ }

  // On ne tape que si l'onglet est sur le site de l'agence. Sinon (page de
  // connexion, page d'erreur…), la recherche reste en attente du prochain
  // chargement. Sur le bon site, elle est retirée avant de taper : le clic
  // sur « Rechercher » recharge la page.
  const job = await updatePending((pending) => {
    const j = pending[tabId];
    if (!j) return null;
    if (!j.at || Date.now() - j.at > PENDING_MS) { delete pending[tabId]; return null; } // trop ancienne : oubliée
    // Fin du chargement de la page d'avant : ni la page demandée, ni une page arrivée
    // après que Chrome a lancé la nouvelle navigation.
    if (j.waitLoading && !j.armed && !(tab && sameNavUrl(tab.url, j.waitUrl))) return null;
    if (!sameOrTwinHost(host, j.host)) { // avec ou sans « www. » : même site
      if (j.attempts + 1 < MAX_ATTEMPTS) pending[tabId] = { ...j, attempts: j.attempts + 1 };
      else delete pending[tabId];
      return null;
    }
    delete pending[tabId];
    return j;
  });
  if (!job) return;

  const fill = cleanFill(job.fill); // repères effectifs de l'agence, relevés au lancement
  if (!fill) return;

  let ok = false;
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: fillAndSubmit,
      args: [job.q, fill]
    });
    ok = res && res.result === true;
  } catch (_) { /* page non autorisée ou fermée */ }

  if (!ok && job.attempts + 1 < MAX_ATTEMPTS) {
    await updatePending((pending) => { if (!pending[tabId]) pending[tabId] = { ...job, attempts: job.attempts + 1 }; });
  }
}

/* ---------- Connexion aux agences ---------- */
/*
 * Certaines agences (Sipa) affichent, sans session, une page vide à la place
 * des résultats, à la même adresse. On la reconnaît au titre de l'onglet
 * (loggedOutTitle, config.js : lisible grâce à l'autorisation « tabs », sans
 * accès au contenu de la page), on ouvre la page de connexion dans le même
 * onglet, puis, dès que l'onglet quitte la page de connexion sur le site de
 * l'agence, on relance la recherche. Même relance après un clic sur l'icône
 * « Se connecter » de la liste.
 * État (dans l'entrée de l'onglet, OWNERS) : login = { search, page, title,
 * state: "search" (résultats à vérifier) | "signin" (connexion en cours,
 * relance à faire) | "done", since }. La recherche reste connue après coup,
 * pour que l'icône « Se connecter » puisse la relancer.
 */
const LOGIN_MS = 10 * 60 * 1000; // au-delà, la connexion est oubliée : pas de relance surprise
const TITLE_SETTLE_MS = 1200;    // le titre peut encore changer juste après le chargement
const sameUrl = (a, b) => { try { return new URL(a).href === new URL(b).href; } catch (_) { return false; } };
const ACCOUNT_PAGES = /pass(word|wd)?|forgot|lost|reset|recover|regist|sign-?up|subscri|inscri|create|mot-?de-?passe|oubli/i;
const DONE = { state: "done", title: null };

async function ownerOf(tabId) {
  return (await chrome.storage.session.get({ [OWNERS]: {} }))[OWNERS][tabId] || null;
}
function setLoginState(tabId, patch) {
  return updateOwners((owners) => {
    const o = owners[tabId];
    if (!o || !o.login) return false;
    Object.assign(o.login, patch);
    return true;
  });
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "complete") watchLogin(tabId, tab).catch(() => { /* onglet fermé… */ });
});

async function watchLogin(tabId, tab) {
  const o = await ownerOf(tabId);
  const w = o && o.login;
  if (!w || w.state === "done") return;
  if (Date.now() - w.since > LOGIN_MS) return setLoginState(tabId, DONE);
  if (w.state === "search") {
    if (!w.title || !sameUrl(tab.url, w.search)) return; // seulement la page de résultats elle-même
    await new Promise((r) => setTimeout(r, TITLE_SETTLE_MS));
    const now = await chrome.tabs.get(tabId);
    const again = await ownerOf(tabId); // une autre recherche a pu partir entre-temps
    if (!sameUrl(now.url, w.search) || !again || !again.login || again.login.state !== "search" || again.login.search !== w.search) return;
    if (now.title !== w.title) return setLoginState(tabId, DONE); // connecté : rien à faire
    // Page vide, sans session : une seule fois par recherche (pas de boucle si
    // le site garde ce titre après la connexion).
    await setLoginState(tabId, { state: "signin", since: Date.now(), title: null });
    await chrome.tabs.update(tabId, { url: w.page });
    return;
  }
  // state "signin" : on attend que l'onglet quitte la page de connexion.
  let u, search;
  try { u = new URL(tab.url); search = new URL(w.search); } catch (_) { return; }
  if (sameUrl(tab.url, w.search)) return setLoginState(tabId, DONE); // le site y est revenu de lui-même
  // Encore la page de connexion, ou une page sous elle (/login/, /login?error…).
  const page = new URL(w.page), base = page.pathname.replace(/\/+$/, "");
  if (u.hostname === page.hostname && (u.pathname.replace(/\/+$/, "") === base || u.pathname.startsWith(base + "/"))) return;
  // Ailleurs que sur le site de l'agence (ex. connexion centralisée) : on attend encore.
  if (u.hostname !== search.hostname) return;
  // Mot de passe oublié, création de compte… : l'utilisateur n'est pas encore
  // connecté, on ne l'interrompt pas (la relance attend la page suivante).
  if (ACCOUNT_PAGES.test(u.pathname)) return;
  await setLoginState(tabId, DONE);
  await chrome.tabs.update(tabId, { url: w.search });
}

// Icône « Se connecter » de la liste : la page de connexion dans l'onglet de
// l'agence s'il est ouvert (sa dernière recherche sera relancée après), sinon
// dans un nouvel onglet, qui devient celui de l'agence.
async function openLogin(id) {
  const options = await loadOptions();
  const agency = (await loadAgencies(options)).all.find((a) => a.id === id);
  const page = loginPage(agency, options);
  if (!page) return { ok: false };
  const owners = (await chrome.storage.session.get({ [OWNERS]: {} }))[OWNERS];
  const { [PICK_KEY]: pick } = await chrome.storage.session.get(PICK_KEY);
  let tab = null;
  for (const t of await chrome.tabs.query({ windowType: "normal" })) {
    const o = owners[t.id];
    if (!o || o.id !== id || (pick && pick.tabId === t.id)) continue;
    try { if (o.hosts.includes(new URL(t.url).hostname)) { tab = t; break; } } catch (_) { /* adresse illisible */ }
  }
  const now = Date.now();
  if (tab) {
    const o = owners[tab.id];
    await updateOwners((all) => {
      const e = all[tab.id];
      if (!e) return false;
      // Dernière recherche connue de l'onglet : relancée une fois connecté.
      if (o.login && o.login.search) e.login = { ...o.login, state: "signin", since: now, title: null };
      return true;
    });
    await chrome.tabs.update(tab.id, { url: page, active: true });
    try { await chrome.windows.update(tab.windowId, { focused: true }); } catch (_) { /* rien */ }
  } else {
    tab = await chrome.tabs.create({ url: page, active: true });
    let pageHost = null;
    try { pageHost = new URL(page).hostname; } catch (_) { /* rien */ }
    const host = agencyHost(agency, options);
    await updateOwners((all) => {
      all[tab.id] = { id, hosts: [...new Set([host, pageHost].filter(Boolean))], at: now };
      return true;
    });
  }
  return { ok: true };
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  updatePending((pending) => { delete pending[tabId]; });
  recentHosts.delete(tabId);
  updateOwners((owners) => { if (!owners[tabId]) return false; delete owners[tabId]; return true; });
  // Repérage abandonné (onglet fermé) : on l'oublie.
  const { pickSession } = await chrome.storage.session.get("pickSession");
  if (pickSession && pickSession.tabId === tabId) chrome.storage.session.remove(["pickSession", "fillDraft"]);
});

/* ---------- Repérage du champ et du bouton d'un site ---------- */
/*
 * La popup enregistre un brouillon (nom, adresse), demande l'autorisation
 * Chrome pour ce site, puis demande le repérage. Si la popup s'est fermée
 * pendant la demande d'autorisation, l'ajout de l'autorisation déclenche le
 * repérage à sa place (chrome.permissions.onAdded).
 */
const DRAFT_KEY = "fillDraft";
const PICK_KEY = "pickSession";

function cleanDraft(d, options) {
  // Agence fournie : repérage sur la page donnée, comme pour une agence
  // ajoutée (son site peut avoir changé d'adresse ou de fonctionnement).
  const builtin = d && AGENCY_BY_ID.get(d.id);
  if (builtin) {
    let u;
    try { u = new URL(String(d.url)); } catch (_) { return null; }
    const host = u.hostname;
    if (u.protocol !== "https:" || !host) return null;
    const name = String(d.name || "").trim();
    return { id: builtin.id, name: name && name.length <= 40 ? name : builtin.name, url: u.href, host };
  }
  const agency = cleanCustomAgency({ ...(d || {}), fill: { input: "x" } });
  if (!agency) return null;
  const host = hostOf(agency.url, {});
  return host ? { id: agency.id, name: agency.name, url: agency.url, host } : null;
}

async function startPick(rawDraft) {
  const draft = cleanDraft(rawDraft, await loadOptions());
  if (!draft) return { ok: false, error: t("bg.invalidAgency") };
  if (!(await chrome.permissions.contains({ origins: [originPattern(draft.host)] }))) {
    return { ok: false, error: t("bg.permRefused") };
  }
  const { [PICK_KEY]: current } = await chrome.storage.session.get(PICK_KEY);
  if (current && current.draft.id === draft.id) {
    try { await chrome.tabs.get(current.tabId); return { ok: true }; } catch (_) { /* onglet fermé : on recommence */ }
  }
  const tab = await chrome.tabs.create({ url: draft.url, active: true });
  await chrome.storage.session.set({ [PICK_KEY]: { tabId: tab.id, draft } });
  return { ok: true };
}

chrome.permissions.onAdded.addListener(async (perms) => {
  const { [DRAFT_KEY]: draft } = await chrome.storage.session.get(DRAFT_KEY);
  const clean = cleanDraft(draft, await loadOptions());
  if (clean && (perms.origins || []).includes(originPattern(clean.host))) startPick(clean);
});

async function injectPickerIfNeeded(tabId, tab) {
  const { [PICK_KEY]: pick } = await chrome.storage.session.get(PICK_KEY);
  if (!pick || pick.tabId !== tabId) return;
  let host = null;
  try { host = new URL(tab.url).hostname; } catch (_) { return; }
  if (host !== pick.draft.host) return; // page de connexion… : on attend le retour sur le site
  try {
    await loadLang();
    const texts = Object.fromEntries(["pick.step1", "pick.step2", "pick.notField", "pick.noButton", "pick.cancel", "pick.close", "pick.move", "pick.failed"].map((k) => [k, t(k)]));
    texts["pick.done"] = t("pick.done", { name: pick.draft.name });
    await chrome.scripting.executeScript({ target: { tabId }, func: pickerUI, args: [pick.draft.name, texts] });
  } catch (_) { /* autorisation retirée ou onglet fermé */ }
}

async function handlePicked(sender, msg) {
  const { [PICK_KEY]: pick } = await chrome.storage.session.get(PICK_KEY);
  if (!pick || pick.tabId !== sender.tab.id) return { ok: false, error: t("bg.pickExpired") };
  let host = null;
  try { host = new URL(sender.url).hostname; } catch (_) { /* rien */ }
  if (host !== pick.draft.host) return { ok: false, error: t("bg.wrongSite") };
  if (msg.type === "pickCancel") {
    await chrome.storage.session.remove([PICK_KEY, DRAFT_KEY]);
    return { ok: true };
  }
  const fill = cleanFill({ input: msg.input, submit: msg.submit });
  if (!fill) return { ok: false, error: t("bg.pickInvalid") };
  // Le résultat va dans le brouillon : l'agence n'est ajoutée qu'une fois
  // vérifiée par l'utilisateur dans TabulaPix.
  await chrome.storage.session.set({ pickResult: { draftId: pick.draft.id, ...fill } });
  await chrome.storage.session.remove([PICK_KEY, DRAFT_KEY]);
  // Rouvre TabulaPix sur l'étape « vérifier », sauf s'il est déjà ouvert dans
  // cette fenêtre (colonne latérale ou popup) : il s'y met à jour tout seul.
  let alreadyOpen = false;
  try {
    const open = await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL", "POPUP"] });
    // Fenêtre non précisée par Chrome (-1) : elle ne compte que s'il n'y a qu'une fenêtre.
    const single = (await chrome.windows.getAll({ windowTypes: ["normal"] })).length === 1;
    alreadyOpen = open.some((c) => c.windowId === sender.tab.windowId || (c.windowId === -1 && single));
  } catch (_) { /* Chrome trop ancien : on tente l'ouverture */ }
  if (!alreadyOpen) {
    try { await chrome.action.openPopup({ windowId: sender.tab.windowId }); } catch (_) { /* l'utilisateur la rouvrira */ }
  }
  return { ok: true, name: pick.draft.name };
}

/* Essai : une recherche avec les réglages en cours de saisie (agence pas encore
   enregistrée). Mêmes contrôles que pour une vraie recherche. */
async function tryAgency(msg) {
  const q = typeof msg.q === "string" ? msg.q.trim().slice(0, 200) : "";
  let u;
  try { u = new URL(msg.url); } catch (_) { return { ok: false, error: t("bg.badUrl") }; }
  if (!q || u.protocol !== "https:") return { ok: false, error: t("bg.https") };
  // Repères en cours de modification (agence fournie ou ajoutée, même règle) ;
  // le délai propre au site d'une agence fournie est gardé sur ce même site.
  let fill = null;
  if (msg.fill) {
    fill = cleanFill(msg.fill);
    if (!fill) return { ok: false, error: t("bg.pickInvalidShort") };
    delete fill.delay;
    const builtin = msg.builtinId ? AGENCY_BY_ID.get(msg.builtinId) : null;
    if (msg.builtinId && !builtin) return { ok: false, error: t("bg.unknownAgency") };
    if (builtin && builtin.fill && builtin.fill.delay !== undefined && u.hostname === hostOf(builtin.url, await loadOptions())) {
      fill.delay = builtin.fill.delay;
    }
    if (!(await chrome.permissions.contains({ origins: [originPattern(u.hostname)] }))) {
      return { ok: false, error: t("bg.permMissing") };
    }
  }
  await sweep([{ id: "essai", url: u.href, host: u.hostname, fill }], q);
  return { ok: true };
}

// Exécutée DANS la page du site : bandeau qui guide le repérage.
function pickerUI(agencyName, T) {
  if (window.__tabulaPixPicker) return;
  window.__tabulaPixPicker = true;

  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    .panel{pointer-events:auto;position:fixed;top:12px;left:50%;transform:translateX(-50%);max-width:520px;
      background:#111;color:#fff;font:14px/1.4 system-ui,sans-serif;padding:12px 16px;border-radius:9px;
      border:2px solid #fff;cursor:grab;touch-action:none;user-select:none;
      box-shadow:inset 0 3px 0 #A8302C,0 0 0 1px rgba(0,0,0,.55),0 6px 20px rgba(0,0,0,.4)}
    .panel.dragging{cursor:grabbing}
    .t{font-weight:700;margin-bottom:4px}.t::before{content:"";display:inline-block;width:8px;height:8px;margin-right:7px;border-radius:50%;background:#A8302C;vertical-align:1px}.msg{margin:2px 0 8px}.err{color:#ff8a80}
    button{font:600 13px system-ui,sans-serif;margin-right:6px;padding:4px 10px;border-radius:4px;border:0;cursor:pointer}
    .alt{background:#444;color:#fff}.ok{background:#3A3B3E;color:#fff}
    .panel.bottom{top:auto;bottom:12px}
    .box{position:fixed;border:3px solid #A8302C;background:rgba(168,48,44,.12);border-radius:3px;display:none}
  </style>
  <div class="box"></div>
  <div class="panel"><div class="t"></div><div class="msg"></div><div class="actions"></div></div>`;
  document.documentElement.append(host);
  const $ = (s) => root.querySelector(s);
  const box = $(".box");

  // Le bandeau se déplace aussi en le faisant glisser (ailleurs que sur ses boutons).
  const panel = $(".panel");
  const resetPosition = () => { panel.style.left = panel.style.top = panel.style.bottom = panel.style.transform = ""; };
  panel.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const r = panel.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    panel.setPointerCapture(e.pointerId);
    panel.classList.add("dragging");
    const move = (ev) => {
      const x = Math.min(Math.max(0, ev.clientX - dx), innerWidth - r.width);
      const y = Math.min(Math.max(0, ev.clientY - dy), innerHeight - r.height);
      Object.assign(panel.style, { left: x + "px", top: y + "px", bottom: "auto", transform: "none" });
    };
    const up = () => {
      panel.classList.remove("dragging");
      panel.removeEventListener("pointermove", move);
      panel.removeEventListener("pointerup", up);
      panel.removeEventListener("pointercancel", up);
    };
    panel.addEventListener("pointermove", move);
    panel.addEventListener("pointerup", up);
    panel.addEventListener("pointercancel", up);
    e.preventDefault();
  });

  let step = "input";
  let picked = { input: "", submit: "" };

  const isField = (el) => el && (el.matches("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]), textarea"));
  const asButton = (el) => el.closest("button, input[type=submit], input[type=button], input[type=image], a, [role=button]") || el;

  // Valeur « stable » : sans code généré (ex. « __bfac60392382 », « 63149406… »)
  // qui changerait au prochain chargement de la page.
  const unstableToken = (t) => /\d{4,}/.test(t)
    || (t.length >= 6 && /^[0-9a-f]+$/i.test(t) && /\d/.test(t) && /[a-f]/i.test(t))
    || (t.length >= 12 && /\d/.test(t) && /[a-z]/i.test(t));
  const stable = (v) => Boolean(v) && v.length <= 200 && !String(v).split(/[^A-Za-z0-9]+/).some(unstableToken);
  // Identifiants et classes : en plus, un nombre seul (compteur « champ_13 »,
  // « -2 ») et les classes générées courtes (« jss313 », « css42 ») changent
  // d'un chargement à l'autre.
  const unstableNameToken = (t) => unstableToken(t) || /^\d+$/.test(t) || /^[a-z]{1,4}\d{2,}$/i.test(t);
  const stableName = (v) => Boolean(v) && v.length <= 200 && !String(v).split(/[^A-Za-z0-9]+/).some(unstableNameToken);
  const stablePrefix = (v) => {
    let out = "";
    for (const part of String(v).match(/[A-Za-z0-9]+|[^A-Za-z0-9]+/g) || []) {
      if (/^[A-Za-z0-9]+$/.test(part) && unstableNameToken(part)) break;
      out += part;
    }
    // Un début fait seulement de lettres isolées et de séparateurs (« a4. ») n'est pas un repère.
    return /[A-Za-z]{3,}/.test(out) ? out : "";
  };
  // Fin stable d'un identifiant dont le début est généré : « a4.1.6.14.4.2:MainAutoComp »
  // (le « a4 » change d'un chargement à l'autre) → « :MainAutoComp ».
  const stableSuffix = (v) => {
    let out = "";
    for (const part of (String(v).match(/[A-Za-z0-9]+|[^A-Za-z0-9]+/g) || []).reverse()) {
      if (/^[A-Za-z0-9]+$/.test(part) && unstableNameToken(part)) break;
      out = part + out;
    }
    return /[A-Za-z]{4,}/.test(out) ? out : "";
  };
  const quote = (v) => `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

  // Sélecteur CSS qui retrouvera l'élément aux prochains chargements :
  // uniquement des valeurs stables ; s'il en désigne plusieurs (formulaires
  // identiques), la recherche prendra le premier visible.
  function selectorFor(el) {
    const tag = el.tagName.toLowerCase();
    const count = (sel) => { try { return el.matches(sel) ? document.querySelectorAll(sel).length : 0; } catch (_) { return 0; } };
    const parts = []; // morceaux combinables : [attr="…"], .classe
    if (stableName(el.id)) parts.push("#" + CSS.escape(el.id));
    for (const attr of ["name", "aria-label", "placeholder", "data-testid", "title", "type", "role", "value"]) {
      const v = el.getAttribute(attr);
      // Un name qui recopie un identifiant généré (« a4.1.6:MainAutoComp », formulaires
      // ASP.NET) change avec lui ; sinon c'est un nom de paramètre, stable.
      const ok = stable(v) && !(attr === "name" && v === el.id && !stableName(el.id));
      if (v && ok && !(attr === "value" && !/^(submit|button)$/i.test(el.type || ""))) parts.push(`[${attr}=${quote(v)}]`);
    }
    for (const c of [...el.classList].filter(stableName).slice(0, 4)) parts.push("." + CSS.escape(c));
    if (el.id && !stableName(el.id)) {
      if (stablePrefix(el.id).length >= 3) parts.push(`[id^=${quote(stablePrefix(el.id))}]`);
      if (stableSuffix(el.id).length >= 4) parts.push(`[id$=${quote(stableSuffix(el.id))}]`);
    }
    const nm = el.getAttribute("name");
    if (nm && nm === el.id && !stableName(nm) && stableSuffix(nm).length >= 4) parts.push(`[name$=${quote(stableSuffix(nm))}]`);

    const candidates = [];
    parts.forEach((a, i) => {
      candidates.push(a.startsWith("#") ? a : tag + a);
      parts.slice(i + 1).forEach((b) => { if (!a.startsWith("#") && !b.startsWith("#")) candidates.push(tag + a + b); });
    });
    // Dans un formulaire ou une zone de recherche repérable : on le précise.
    const scope = el.closest("form[role=search], [role=search], form");
    if (scope && scope !== el) {
      const sTag = scope.tagName.toLowerCase();
      const sParts = [...scope.classList].filter(stableName).slice(0, 2).map((c) => "." + CSS.escape(c));
      if (scope.getAttribute("role")) sParts.unshift(`[role=${quote(scope.getAttribute("role"))}]`);
      if (stableName(scope.id)) sParts.unshift("#" + CSS.escape(scope.id));
      if (sParts.length) candidates.slice().forEach((c) => candidates.push(`${sTag}${sParts[0]} ${c}`));
    }
    const scored = candidates.map((sel) => ({ sel, n: count(sel) })).filter((c) => c.n > 0)
      .sort((a, b) => a.n - b.n || a.sel.length - b.sel.length);
    if (scored.length) return scored[0].sel;

    // Dernier recours : chemin dans la page, sans identifiants générés.
    const path = [];
    for (let cur = el; cur && cur.nodeType === 1 && cur !== document.documentElement; cur = cur.parentElement) {
      if (cur !== el && stableName(cur.id)) { path.unshift("#" + CSS.escape(cur.id)); break; }
      let part = cur.tagName.toLowerCase();
      const same = cur.parentElement ? [...cur.parentElement.children].filter((c) => c.tagName === cur.tagName) : [];
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      path.unshift(part);
      if (count(path.join(" > ")) === 1) break;
    }
    return path.join(" > ");
  }

  function render(message, isError) {
    $(".t").textContent = `TabulaPix — ${agencyName}`;
    const m = $(".msg");
    m.className = "msg" + (isError ? " err" : "");
    const actions = $(".actions");
    actions.textContent = "";
    const btn = (label, cls, fn, title) => { const b = document.createElement("button"); b.className = cls; b.textContent = label; if (title) b.title = title; b.addEventListener("click", fn); actions.append(b); };
    const moveBtn = () => btn("⇅", "alt", () => { resetPosition(); $(".panel").classList.toggle("bottom"); }, T["pick.move"]);
    if (step === "input") {
      m.textContent = message || T["pick.step1"];
      btn(T["pick.cancel"], "alt", cancel);
      moveBtn();
    } else if (step === "submit") {
      m.textContent = message || T["pick.step2"];
      btn(T["pick.noButton"], "alt", () => finish(""));
      btn(T["pick.cancel"], "alt", cancel);
      moveBtn();
    } else {
      m.textContent = message;
      btn(T["pick.close"], "ok", stop);
    }
  }

  function highlight(el) {
    if (!el) { box.style.display = "none"; return; }
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { display: "block", left: r.left - 3 + "px", top: r.top - 3 + "px", width: r.width + "px", height: r.height + "px" });
  }

  // Seuls les gestes de l'utilisateur comptent : un clic simulé par le script de la page
  // (isTrusted faux) ne choisit rien, et n'est pas bloqué non plus (la page reste à elle).
  const inPanel = (e) => !e.isTrusted || e.composedPath().includes(host);
  const target = (e) => (step === "input" ? (isField(e.target) ? e.target : null) : asButton(e.target));

  function onMove(e) { if (step === "done" || inPanel(e)) return; highlight(target(e)); }
  function block(e) {
    if (step === "done" || inPanel(e)) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }
  function onClick(e) {
    if (step === "done" || inPanel(e)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (step === "input") {
      if (!isField(e.target)) return render(T["pick.notField"], true);
      picked.input = selectorFor(e.target);
      step = "submit";
      highlight(null);
      render();
    } else if (step === "submit") {
      finish(selectorFor(asButton(e.target)));
    }
  }

  const events = [["mousemove", onMove], ["click", onClick], ["mousedown", block], ["mouseup", block], ["pointerdown", block], ["pointerup", block], ["submit", block]];
  events.forEach(([t, fn]) => document.addEventListener(t, fn, true));

  function stop() {
    events.forEach(([t, fn]) => document.removeEventListener(t, fn, true));
    host.remove();
    window.__tabulaPixPicker = false;
  }

  async function finish(submitSelector) {
    picked.submit = submitSelector;
    step = "done";
    highlight(null);
    events.forEach(([t, fn]) => document.removeEventListener(t, fn, true));
    let res;
    try { res = await chrome.runtime.sendMessage({ type: "picked", ...picked }); } catch (_) { res = null; }
    render(res && res.ok
      ? T["pick.done"]
      : "✗ " + ((res && res.error) || T["pick.failed"]), !(res && res.ok));
  }

  async function cancel() {
    try { await chrome.runtime.sendMessage({ type: "pickCancel" }); } catch (_) { /* rien */ }
    stop();
  }

  render();
}

// Exécutée DANS la page de l'agence.
async function fillAndSubmit(q, fill) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const all = (sel, root = document) => { try { return [...root.querySelectorAll(sel)]; } catch (_) { return []; } };
  const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  // Repère enregistré avec un identifiant à compteur (« #champ_13 », versions
  // d'avant 3.5.8) : si le compteur a changé, on cherche « l'identifiant qui
  // commence par champ_ ».
  // Préfixe d'au moins 3 caractères (« q_ » serait trop vague) ; pour le champ,
  // seulement un champ de saisie (pas l'étiquette « champ_13-label »).
  const loosen = (sel, field) => {
    const m = /^#((?:[A-Za-z][\w-]*?)[_-])\d+$/.exec(sel);
    if (!m || m[1].length < 3) return null;
    return field ? `input[id^="${m[1]}"], textarea[id^="${m[1]}"]` : `[id^="${m[1]}"]`;
  };
  // Premier élément visible (un site peut avoir plusieurs formulaires identiques).
  const first = (list) => list.find(visible) || list[0] || null;
  const find = (sel) => first(all(sel)) || (loosen(sel, true) ? first(all(loosen(sel, true))) : null); // le champ
  // Élément qu'on peut cliquer sans risque à la place de l'utilisateur (repères venus
  // d'un code de partage ou d'un fichier) : pas un lien qui quitte la page (« Se
  // déconnecter »…), pas le bouton d'envoi d'un autre formulaire que celui du champ.
  const safeToClick = (el, input) => {
    if (!el || el === input) return false;
    const link = el.closest("a[href]");
    if (link) {
      const h = link.getAttribute("href").trim();
      if (h && !h.startsWith("#") && !/^javascript:/i.test(h)) {
        let u;
        try { u = new URL(link.href); } catch (_) { return false; }
        if (u.origin !== location.origin || u.pathname !== location.pathname || u.search !== location.search) return false;
      }
    }
    const owner = el.closest("button, input") && el.closest("button, input").form;
    return !(owner && owner !== input.form);
  };
  // Bouton le plus proche du champ : dans son formulaire, sinon en remontant — jamais
  // cherché dans la page entière (un élément qui n'est voisin du champ qu'à ce niveau
  // n'est pas son bouton).
  const nearest = (sel, from) => {
    for (let node = from.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      const list = all(sel, node).concat(loosen(sel) ? all(loosen(sel), node) : []).filter((el) => safeToClick(el, from));
      if (list.length) return list.find(visible) || list[0];
    }
    return null;
  };
  const deadline = Date.now() + 15000; // les sites « applications » s'affichent après coup
  let input;
  while (!(input = find(fill.input))) {
    if (Date.now() > deadline) return false;
    await sleep(250);
  }
  // Laisse au site le temps de finir de s'initialiser (ex. Bloomberg).
  const delay = Number.isFinite(fill.delay) ? fill.delay : 300;
  await sleep(delay);
  input = find(fill.input) || input; // le champ a pu être recréé
  if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return false;
  input.focus();
  // Passe par le « setter » natif pour que React & co voient la saisie.
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(input, q);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  // Une touche, comme une vraie frappe : certains champs à suggestions ne retiennent
  // le texte qu'au relâchement d'une touche (Greenpeace / Orange Logic).
  const last = q.slice(-1) || " ";
  const code = last.toUpperCase().charCodeAt(0);
  for (const type of ["keydown", "keyup"]) input.dispatchEvent(new KeyboardEvent(type, { key: last, keyCode: code, which: code, bubbles: true }));
  await sleep(delay);

  // Bouton repéré ; s'il a disparu, un bouton de validation de SON formulaire (jamais
  // un autre bouton de la page). « Pas de bouton » choisi au repérage : la touche Entrée,
  // comme au clavier — le script du site la traite, sinon le formulaire part (s'il est
  // valide : sinon rien ne partirait, c'est un échec).
  const FORM_SUBMITS = "button[type=submit], input[type=submit], input[type=image], button:not([type])"; // dans un formulaire, un bouton sans type valide
  const button = fill.submit ? (nearest(fill.submit, input) || (input.form ? first(all(FORM_SUBMITS, input.form)) : null)) : null;
  if (button) {
    button.click();
    return true;
  }
  let handled = false; // Entrée prise en charge par le site (preventDefault)
  for (const type of ["keydown", "keypress", "keyup"]) {
    const ev = new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true });
    if (!input.dispatchEvent(ev) && type !== "keyup") handled = true;
    if (handled || !input.isConnected) break; // le site a lancé sa recherche
  }
  if (!handled && input.isConnected && input.form) { // Entrée « normale » : le formulaire part
    if (!input.form.checkValidity()) return false;
    input.form.requestSubmit();
  }
  return true;
}
