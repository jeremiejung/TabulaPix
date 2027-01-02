/* ---------- Page Rédaction (côté admin) ----------
   Ouverte par « Je publie la configuration de ma rédaction… » (Options, case « Configuration de la rédaction » cochée).
   Case décochée : la page ne propose rien et ne lit aucun fichier.
   Un seul secret : la phrase du carnet personnel. La clé de la rédaction et son carnet sont rangés dans les métadonnées
   chiffrées du carnet (Carnet.adminGet/adminSet : meta.admin = { pub, priv (pkcs8 en base64), readKey? (32 octets en
   base64url ; absente chez un nouvel admin tant qu'une reprise ne l'a pas apprise : elle n'est jamais inventée par lui),
   prevReadKey? (clé de lecture d'avant « Changer le code d'invitation », jusqu'à la publication suivante),
   book: { people, dismissed? }, bookPublished? ({ rid: rev } des fiches de la dernière version publiée ou reprise) }).
   Carnet de photographes désactivé ou pas encore créé : la page le dit et mène aux Options ou au carnet. Carnet
   verrouillé : une seule boîte, la phrase du carnet (Carnet.unlock) ouvre toute la page ; « Verrouiller » (bandeau)
   verrouille le carnet, donc la page. Carnet verrouillé ailleurs (autre onglet, délai) : la page revient à la boîte ;
   ce qui était en cours n'est pas écrit (toute écriture passe par le carnet ouvert, qui refuse alors).
   redactionAdmin (chrome.storage.local, rien de secret) : { newsroom: { id, name }, keys: [{ pub, label, addedAt, … }]
     (chaîne de redaction-format.js ; une clé ajoutée ici porte pending: true jusqu'à la publication qui l'endosse ; une
     clé retirée garde son entrée avec revokedAt), myPub, lastPublished (dernière version publiée depuis ce poste, 0
     sinon), lastPublishedAt, inviteChanged? (code d'invitation changé, pas encore publié : un changement à publier),
     joining? (clé créée par « Rejoindre les admins » : rien à publier avant une reprise), backupAt?
     (sauvegarde de la clé téléchargée, ou clé restaurée : sinon « Clé non sauvegardée » reste affiché, avec un point
     sur la rubrique Équipe ; effacé quand la clé de lecture change, la sauvegarde ne l'a pas), firstSteps?
     ({ config?, invite?, done? } : rubrique Configuration ouverte une fois, code d'invitation copié une fois, premiers
     pas tous faits : la liste ne revient plus), publishedConfig? (parties de la configuration de la dernière version
     publiée ou reprise, pour compter les changements à publier), bookChanges?
     ({ added, changed, removed } : un compte seulement) }. Une clé retirée pas encore publiée porte aussi revoking.
     La clé n'est « présente » que si meta.admin.pub vaut myPub ; sinon (carnet effacé ou remplacé) la page propose de
     la restaurer ou de repartir du fichier publié.
   Carnet de la rédaction : { people: [{ id (rid stable), rev (monte à chaque modification), revAt? (date de la
     publication qui a apporté cette rev), created, modified, from (provenance), …champs de Carnet.normalize }],
     dismissed?: ["ridA\nridB"] (paires écartées des doublons) }. Publié dans l'enveloppe v3 (redactionSealBook, clé de
     lecture du code d'invitation) : payload.carnet = { people: [{ id, rev, revAt, created, modified, …champs }] } (sans
     la provenance). À chaque publication, une fiche dont la rev a changé depuis la précédente reçoit revAt = publishedAt.
   La première fois, le parcours guidé (« Parcours guidé », plus bas) remplace la page : Accueil, puis Rédaction ·
     Contenu · Fichier · Équipe (nouvel admin : Votre nom · Votre code · Ensuite), un écran à la fois, repris au même écran.
   Rubriques sous le bandeau, une seule affichée (hash #partage, #carnet, #contenu, #equipe ; les anciens #publication, #configuration, #agences, #cle y mènent ; flèches gauche et
     droite) : Publication (ligne d'édition, « À transmettre à l'équipe », premiers pas), Carnet de la rédaction,
     Contenu, Équipe (code d'invitation, admins, sauvegarde, reprise, empreinte). Les mots de
     cryptographie ne paraissent que dans Équipe. Un nouvel admin n'a que Partage et Équipe.
   Code d'invitation : redactionInviteEncode({ newsroom, fp: empreinte de la clé la plus haute non retirée de la chaîne
     au-dessus de la mienne (inviteAnchor), readKey }), affiché dans « Clé et
     équipe » ; « Changer le code d'invitation » tire une nouvelle clé de lecture, utilisée à la publication suivante
     (un changement à publier ; le message « À transmettre à l'équipe » porte alors le nouveau code). Nouvel admin : la clé
     de lecture de l'équipe s'apprend par le code d'invitation, demandé à la reprise ; d'ici là, ni code ni carnet.
   Mon code d'admin : « TabulaPix-admin:1:<clé publique>:<libellé encodé> » (comme les autres codes), collé chez un autre
     admin (Ajouter un admin) ; l'ancienne forme « tabulapix-admin:<clé publique>:<libellé encodé> » reste acceptée.
   Reprendre depuis le fichier publié : la clé de ce poste doit être dans la chaîne du fichier ; reprend la rédaction,
     la chaîne de clés, la version, et le carnet (rid, rev et revAt compris), ouvert avec la clé de lecture du carnet
     personnel, sinon avec le code d'invitation demandé (toujours demandé à un nouvel admin qui ne connaît pas encore la clé
     de lecture, même sans carnet dans le fichier) ; fichier vérifié avec les clés connues de ce poste s'il a déjà publié
     ou repris, sinon sans confiance (première reprise : l'admin compare l'empreinte affichée) ; ce que ce poste n'a pas
     encore publié (clés ajoutées ou retirées, fiches du carnet : takenKeys, takenBook) est gardé.
   Repartir du fichier publié (seul admin, clé perdue sans sauvegarde) : nouvelle clé et nouvelle clé de lecture ; la
     rédaction, la version, la configuration et les fiches sont lues dans le fichier avec le code d'invitation, après
     vérification de la signature par la clé du code (et sa chaîne). Chaque poste devra se relier avec le nouveau code.
   La clé privée n'existe en clair qu'en mémoire, le temps de signer. Sauvegarde de clé : tabulapix-cle-redaction.json
   = { kind: "tabulapix-redaction-key", v: 2, newsroom, pub, sealed } où sealed = sealCarnet({ priv, readKey }, phrase
   choisie pour ce fichier), téléchargée (jamais par saveAs, qui retiendrait le fichier comme celui de la publication).
   Publier… : relit le fichier en place (RedactionFile.readWritten) ; une version plus récente que lastPublished arrête
   tout. Sans accès direct au lecteur (pas de showOpenFilePicker), l'admin choisit à la main le fichier publié
   actuellement pour cette vérification, ou passe l'étape (première publication). Il en va de même avec l'API quand
   l'emplacement est inconnu : le fichier choisi (pickWrite) devient le fichier publié ; le sélecteur d'enregistrement
   (pickSave, qui vide un fichier existant) ne sert qu'après « Première publication ». Puis le résumé des changements
   (redactionCountText contre la configuration en place). À la confirmation, dans le geste du clic : l'emplacement la
   première fois (pickSave), sinon l'autorisation d'écrire (askWrite) ; ensuite clé lue dans le carnet, fichier en place
   relu une seconde fois, version = max(lastPublished, en place) + 1, signature, puis write (téléchargement par saveAs
   sans showSaveFilePicker). Le payload ne porte que la configuration des parties cochées (buildConfigExport, jamais la
   dernière recherche ni le carnet personnel). */
const REDACTION_KEY_KIND = "tabulapix-redaction-key", REDACTION_KEY_FILE = "tabulapix-cle-redaction.json";
const REDACTION_FILE_NAME = "tabulapix-redaction.tabulapix";
const GUIDE_KEY = "redactionGuide"; // guide avant la clé : { path: "new" | "join", step: "name" } (rien de secret)
const $ = (id) => document.getElementById(id);
let adminBusy = false;
let adminPending = null; // Publier… ouvert : { config, parts, manual, inPlace (une fois le résumé affiché ; first : emplacement à choisir par pickSave) }
let restoreFile = null; // sauvegarde de clé choisie, en attente de sa phrase
let lastConfig = null; // configuration de ce TabulaPix, lue par renderParts (comptes de la ligne d'édition)
let conflictText = null; // fichier en place plus récent, lu par Publier… : « Reprendre cette version… » le reprend
let pageMode = null; // vue affichée : off, carnetOff, carnetNew, locked, create, admin
let readKnown = true; // clé de lecture de l'équipe connue ici (faux : nouvel admin qui n'a pas encore repris le fichier publié)
let lastAdmin = null; // redactionAdmin lu au dernier rendu de la ligne d'édition
// Droits d'admin récupérés (sauvegarde), rien de repris ni de partagé d'ici encore : reprendre d'abord.
const needsTake = (admin = lastAdmin) => Boolean(admin && admin.needsTake && !(Number(admin.lastPublished) > 0) && !admin.joining);

const adminGet = async () => (await chrome.storage.local.get(REDACTION_ADMIN_KEY))[REDACTION_ADMIN_KEY] || null;
// Écritures de redactionAdmin et des secrets depuis cette page : l'une après l'autre (carnet enregistré à chaque
// modification, publication, clés, reprise), chacune à partir de l'état enregistré. fn(état) rend le nouvel état, ou
// null (rien).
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
// Secrets de la clé de ce poste (meta.admin du carnet) : null si le carnet n'a pas la clé de redactionAdmin.
// Carnet verrouillé : Error("locked").
async function secretsOf(admin) {
  const sec = await Carnet.adminGet();
  return sec && admin && sec.pub === admin.myPub ? sec : null;
}
// Une erreur reste jusqu'à la prochaine action (holdError, shared.js) ; le reste se replie comme ailleurs.
const adminSay = (el, text, kind) => (kind === "err" ? holdError(el, text) : showStatus(el, text, kind));
// Erreur qui vient du carnet verrouillé (ou changé, effacé) pendant le travail : rien n'a été écrit par lui.
const lockedError = (e) => Boolean(e) && ["locked", "stale", "erased"].includes(e.message);

// Un clic à la fois : les boutons de la page sont désactivés pendant le travail. Une exception est notée dans la console
// et dite sans détail (message propre à chaque écran) ; le carnet verrouillé en cours de route ramène à la boîte.
// focusLater(el) : le focus à poser une fois les boutons réactivés (un bouton désactivé ne le prend pas).
let pendingFocus = null;
const focusLater = (el) => { pendingFocus = el; };
async function adminRun(msgEl, failKey, task) {
  if (adminBusy) return;
  adminBusy = true;
  pendingFocus = null;
  const buttons = [...document.querySelectorAll("main button")];
  buttons.forEach((b) => { b.disabled = true; });
  try { await task(); } catch (e) {
    if (lockedError(e)) onCarnetLocked(t("admin.lock.midway"));
    else { console.error("Page Rédaction :", e); adminSay(msgEl, t(failKey), "err"); }
  } finally {
    adminBusy = false; buttons.forEach((b) => { b.disabled = false; });
    if (pendingFocus && pendingFocus.isConnected && pendingFocus.checkVisibility()) pendingFocus.focus();
    pendingFocus = null;
  }
}

/* ---------- Affichage ---------- */
// La vue : case décochée ; la première fois (aucune rédaction ici), le parcours guidé, carnet désactivé ou verrouillé
// compris (il le dit à l'écran Rédaction) ; carnet désactivé, pas créé ou verrouillé ; pas de clé dans le carnet
// (le guide, avec la clé à restaurer) ; le guide pas encore terminé (clé créée par lui) ; ou l'administration.
// carnetState : l'état du carnet pour le guide avant la clé (off, new, locked, open).
let carnetState = "open";
let bookLaterHere = false; // « Plus tard » à la question des fiches de mon carnet, le temps de l'écran Contenu
let switchedTo = null; // nom de la rédaction reçue juste après « Ne plus administrer » (écran switchedView)
async function render() {
  const d = await chrome.storage.local.get([REDACTION_ENABLED_KEY, REDACTION_ADMIN_KEY, CARNET_ON_KEY, GUIDE_KEY, "redactionTrust"]);
  const admin = d[REDACTION_ADMIN_KEY] || null;
  // Ordinateur relié à une rédaction (il en reçoit la configuration), sans droits d'admin : « Devenir admin… » mène
  // droit à « Rejoindre les admins de « X » » ; « Autre rédaction… » seulement en petit.
  linkedTo = !admin && d.redactionTrust && typeof d.redactionTrust === "object" ? String(d.redactionTrust.name || "") : null;
  let mode, sec = null;
  const carnet = d[CARNET_ON_KEY] !== true ? "off" : !(await Carnet.exists()) ? "new" : !Carnet.isUnlocked() ? "locked" : "open";
  if (d[REDACTION_ENABLED_KEY] !== true) mode = "off";
  else if (!admin) mode = "create";
  else if (carnet === "off") mode = "carnetOff";
  else if (carnet === "new") mode = "carnetNew";
  else if (carnet === "locked") mode = "locked";
  else {
    try { sec = await secretsOf(admin); mode = sec ? (guideOn(admin) ? "guide" : "admin") : "create"; } catch (e) { if (!lockedError(e)) throw e; mode = "locked"; }
  }
  if (mode === "create" && carnet === "open" && !Carnet.isUnlocked()) mode = "locked"; // verrouillé entre-temps
  carnetState = mode === "create" ? carnet : "open";
  pageMode = mode;
  const open = mode === "admin" || mode === "guide";
  $("offView").hidden = mode !== "off";
  $("carnetOffView").hidden = mode !== "carnetOff" && mode !== "carnetNew";
  $("lockView").hidden = mode !== "locked";
  $("guide").hidden = mode !== "create" && mode !== "guide";
  $("adminView").hidden = mode !== "admin";
  $("rubs").hidden = mode !== "admin";
  // Juste après « Ne plus administrer » (switchedTo) : l'écran qui le dit, à la place de « Rejoindre les admins ».
  const switched = switchedTo !== null && mode === "create" && linkedTo !== null;
  $("switchedView").hidden = !switched;
  if (switched) { $("guide").hidden = true; $("switchedTitle").textContent = t("admin.stop.done", { name: switchedTo }); }
  renderLock();
  // Arrivée par « Sauvegarder mes droits d'admin d'abord » (#equipe, ou l'ancien #cle) sans page ouverte : pourquoi déverrouiller, ou activer le carnet.
  // Seulement l'arrivée pour sauvegarder (#sauvegarde, l'ancien #cle), pas la rubrique Équipe ouverte au moment de
  // verrouiller : sinon la boîte redirait son titre.
  const forKey = ["#sauvegarde", "#cle"].includes(location.hash);
  $("lockForKey").hidden = !(mode === "locked" && forKey);
  $("carnetOffForKey").hidden = !(mode === "carnetOff" && forKey);
  if (!open) { closePublish(); closeTake(); closeBook(); closeBackup(); closeInviteChange(); closeStop(); clearTeam(); }
  if (mode !== "create") { closeRestart(); }
  if (mode !== "guide") guideReturn(mode === "create" ? [$("gGate")] : []); // le carnet à ouvrir reste à sa place
  if (mode === "carnetOff" || mode === "carnetNew") {
    const off = mode === "carnetOff";
    $("carnetOffTitle").textContent = t(off ? "admin.carnetOff.title" : "admin.carnetNew.title"); // le titre dit la même chose que le texte
    $("carnetOffText").textContent = t(off ? "admin.carnetOff.text" : "admin.carnetNew.text");
    $("carnetOffGo").textContent = t(off ? "admin.carnetOff.go" : "admin.carnetNew.go");
  }
  if (mode === "create") {
    // Une rédaction gardée ici dont la clé n'est plus dans le carnet (effacé ou remplacé) : les deux chemins ouverts.
    $("orphanNote").hidden = !admin;
    if (admin) { $("orphanNote").textContent = t("admin.orphan", { name: admin.newsroom.name || t("admin.join.title") }); openRecover(); }
    renderGuidePre(d[GUIDE_KEY]);
  }
  if (!open) return;
  const joining = Boolean(admin.joining);
  $("nrTitle").textContent = joining ? t("admin.join.title") : admin.newsroom.name;
  $("edNormal").hidden = joining;
  $("edJoin").hidden = !joining;
  // Nouvel admin : ni carnet ni configuration avant la reprise.
  // Clé de lecture pas encore apprise (nouvel admin) : ni code d'invitation ni carnet de la rédaction, une phrase dit pourquoi.
  readKnown = Boolean(sec.readKey);
  rubLink("carnet").hidden = joining || !readKnown;
  rubLink("contenu").hidden = joining;
  $("inviteWait").hidden = readKnown;
  $("inviteHave").hidden = !readKnown;
  $("partBookWait").hidden = readKnown;
  // Nouvel admin en attente : rien à ajouter ni à sauvegarder avant la récupération du fichier publié.
  $("addAdminLine").hidden = joining;
  if (joining) closeAddAdmin();
  if (document.activeElement !== $("placeIn")) $("placeIn").value = admin.teamPlace || "";
  $("keyFp").textContent = await redactionFingerprint(admin.myPub);
  showAdminCode($("joinCode"), admin);
  await renderTeam(admin, readKnown ? sec : null);
  if (mode === "admin") showRubFromHash();
  if (!book || book.myPub !== admin.myPub) openBook(admin, sec);
  await renderAdmins(admin);
  renderStop(admin, sec);
  renderBookView(admin);
  await renderParts();
  if (mode === "guide") renderGuide(admin);
}

// Partie changée depuis la dernière version publiée : le même calcul que le résumé (redactionCountText).
// Dossiers : les agences rangées autrement comptent aussi (moves, redactionConfigMoves).
const partChanged = (part, base, next, moves = null) => redactionCountText(part, base === undefined ? null : base, next, { moves }) !== t("redaction.apply.none");
// Fiches du carnet de la rédaction changées depuis la dernière version publiée (ou reprise) : carnet ouvert, le
// calcul ; sinon le compte gardé à la dernière écriture.
function bookCounts(admin) {
  if (book && book.myPub === admin.myPub) return bookChanges(book);
  return admin.bookChanges && typeof admin.bookChanges === "object" ? admin.bookChanges : null;
}
// Admins ajoutés ou retirés ici, pas encore publiés : { added: [libellé…], removed: [libellé…] }. Une clé ajoutée puis
// retirée avant la publication ne part pas : elle ne compte pas.
function adminChanges(admin) {
  const keys = Array.isArray(admin.keys) ? admin.keys : [];
  return {
    added: keys.filter((k) => k.pending && !k.revokedAt).map((k) => k.label || "Admin"),
    removed: keys.filter((k) => !k.pending && revokePending(k, admin)).map((k) => k.label || "Admin"),
  };
}
// Changements à publier : parties cochées de la configuration qui diffèrent de la dernière version, plus les fiches
// ajoutées, modifiées ou retirées, les admins ajoutés ou retirés, le code d'invitation changé. null si on ne sait pas
// (rien de gardé de la dernière version).
function pendingCount(admin) {
  const parts = checkedParts();
  let n = 0, known = false;
  const snap = admin.publishedConfig && typeof admin.publishedConfig === "object" ? admin.publishedConfig : null;
  if (snap && lastConfig) {
    known = true;
    const moves = redactionConfigMoves(snap, lastConfig);
    for (const part of parts) if (part !== "carnet" && partChanged(part, snap[part], lastConfig[part], part === "folders" ? moves : null)) n++;
  }
  if (parts.includes("carnet")) {
    const c = bookCounts(admin);
    if (c) { known = true; n += (c.added || 0) + (c.changed || 0) + (c.removed || 0); }
  }
  if (admin.inviteChanged) { known = true; n++; } // code d'invitation changé : il part à la prochaine publication
  const ac = adminChanges(admin);
  if (ac.added.length || ac.removed.length) { known = true; n += ac.added.length + ac.removed.length; }
  return known ? n : null;
}
// Ligne d'édition : « Version N publiée le JJ/MM · K changements à publier », ou « Pas encore publiée » ; le rappel de
// sauvegarde de la clé.
function renderEdition(admin) {
  if (!admin) return;
  lastAdmin = admin;
  // Rien à reprendre : l'admin seul qui a déjà partagé d'ici, ou une rédaction créée ici et jamais partagée.
  takeLineQuiet = soleAdminPublished(admin) || (admin.fresh === true && !published(admin));
  // Droits récupérés, rien de repris encore : « Reprendre la dernière version… » devient l'action principale.
  const must = needsTake(admin), removed = Boolean(admin.removedAt);
  if ($("takeBox").hidden) $("takeLine").hidden = takeLineQuiet && !must;
  $("takeBtn").className = must ? "primary pix-go adm-go" : "link inline";
  // Retiré des admins par un autre admin : plus de partage d'ici ; ce qui reste possible est dit.
  $("edRemoved").hidden = !removed;
  if (removed) $("edRemovedText").textContent = t("admin.removed.title", { name: admin.newsroom.name });
  showPublishBtn();
  let text = must ? t("admin.ed.needsTake") : t("admin.ed.never"), upToDate = must;
  if (Number(admin.lastPublished) > 0) {
    text = t("admin.ed.published", { n: admin.lastPublished, date: formatDay(admin.lastPublishedAt) });
    const k = pendingCount(admin);
    if (k !== null) text += " · " + (k ? tn("admin.ed.pending", k, { n: k }) : t("admin.ed.upToDate"));
    upToDate = k === 0;
  }
  // Chaque morceau d'un tenant (« 2 changements à partager » ne se coupe pas) ; le texte reste le même.
  $("pubState").replaceChildren(...text.split(" · ").flatMap((seg, i) => {
    const span = document.createElement("span");
    span.className = "adm-ed-seg";
    span.textContent = seg;
    return i ? [" · ", span] : [span];
  }));
  // Rien à publier : « Publier… » reste (republier, par exemple à un autre emplacement), en bouton secondaire.
  $("publishBtn").classList.toggle("primary", !upToDate);
  $("publishBtn").classList.toggle("pix-go", !upToDate);
  $("publishBtn").classList.toggle("secondary", upToDate);
  // Sauvegarde de la clé, dans Équipe : son état.
  $("keyUnsaved").hidden = Boolean(admin.backupAt);
  $("keySaved").hidden = !admin.backupAt;
  if (admin.backupAt) $("keySaved").textContent = t("admin.backup.savedAt", { date: formatDay(admin.backupAt) });
  $("invitePending").hidden = !admin.inviteChanged;
  renderTeamNotice(admin);
  // Points des rubriques : des changements à publier (ou rien de publié encore) ; la clé pas sauvegardée.
  const joining = Boolean(admin.joining);
  const pend = Number(admin.lastPublished) > 0 ? pendingCount(admin) : null;
  rubDot("partage", !joining && (!(Number(admin.lastPublished) > 0) || pend > 0));
  rubDot("equipe", !admin.backupAt && !joining); // nouvel admin : pas de point avant la récupération
  renderSteps(admin);
}
const refreshEdition = () => adminGet().then(renderEdition).catch(() => {});

/* ---------- Rubriques ---------- */
// Partage · Carnet · Contenu · Équipe : une seule affichée ; l'URL la garde (#equipe…),
// un rechargement y revient. Rubrique inconnue ou absente (nouvel admin) : Publication.
const RUBS = ["partage", "carnet", "contenu", "equipe"];
// Anciennes adresses (avant le renommage des rubriques) : elles mènent à la rubrique, l'URL est réécrite.
// #sauvegarde (« Sauvegarder mes droits d'admin d'abord », export) : Équipe, la sauvegarde ouverte, sous les yeux.
const RUB_ALIASES = { publication: "partage", configuration: "contenu", agences: "contenu", cle: "equipe", sauvegarde: "equipe" };
const rubOf = (name) => RUB_ALIASES[name] || name;
const rubLink = (name) => document.querySelector(`#rubs a[data-rub="${name}"]`);
const rubLinks = () => [...document.querySelectorAll("#rubs a[data-rub]")].filter((a) => !a.hidden);
function showRub(name) {
  name = rubOf(name);
  if (!RUBS.includes(name) || rubLink(name).hidden) name = "partage";
  for (const sec of document.querySelectorAll("#adminView > [data-rub]")) sec.hidden = sec.dataset.rub !== name;
  for (const a of document.querySelectorAll("#rubs a[data-rub]")) {
    if (a.dataset.rub === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  if (name === "contenu" && lastAdmin && !stepsOf(lastAdmin).config) markStep("config"); // Premiers pas : ce qui part, vu
}
// Point discret « à faire » (texte caché pour les lecteurs d'écran).
function rubDot(name, on) { rubLink(name).querySelector(".rub-dot").hidden = !on; }
addEventListener("hashchange", () => { if (pageMode === "admin") showRubFromHash(); });
// La rubrique de l'adresse ; #sauvegarde ouvre aussi la sauvegarde des droits, défilée jusqu'à elle, le focus dedans.
function showRubFromHash() {
  const backup = location.hash === "#sauvegarde";
  showRub(location.hash.slice(1));
  if (!backup || $("backupKey").hidden) return;
  if ($("backupBox").hidden) openBackup(); else $("bkPass1").focus();
  $("backupBox").scrollIntoView({ block: "center" });
}
// Flèches gauche et droite (Début, Fin) : la rubrique voisine s'ouvre, le focus la suit.
$("rubs").addEventListener("keydown", (e) => {
  const links = rubLinks(), i = links.indexOf(document.activeElement);
  if (i < 0) return;
  const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: links.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  const a = links[(to + links.length) % links.length];
  showRub(a.dataset.rub);
  a.focus();
});

/* ---------- Premiers pas ---------- */
// Quatre lignes, cochées au fil de l'eau : clé créée, publié, équipe invitée (message ou code d'invitation copié une
// fois), clé sauvegardée. « Inviter l'équipe » dit « après la publication » tant que rien n'est publié, puis « Copier le
// message ». Une action n'est pas répétée ici quand le même bouton est déjà visible plus haut (Publier…, Copier le
// message de « À transmettre à l'équipe »). La liste disparaît quand tout est fait (firstSteps.done : elle ne revient plus).
const published = (a) => Number(a.lastPublished) > 0;
const STEPS = [
  { id: "key", done: () => true },
  // Contenu ouvert une fois (ou déjà partagé) : ce qui part a été vu.
  { id: "content", done: (a, fs) => Boolean(fs.config) || published(a), go: () => showRub("contenu") },
  { id: "publish", done: published }, // son action est le bouton Publier… de la ligne d'édition, juste au-dessus
  { id: "invite", done: (a, fs) => Boolean(fs.invite), wait: (a) => !published(a) || !readKnown, go: () => copyTeamMessage($("pubMsg")),
    shown: () => !$("pubDone").hidden },
  { id: "backup", done: (a) => Boolean(a.backupAt), go: () => { showRub("equipe"); $("backupKey").click(); } },
];
const stepsOf = (admin) => (admin.firstSteps && typeof admin.firstSteps === "object" ? admin.firstSteps : {});
function renderSteps(admin) {
  const fs = stepsOf(admin);
  const state = STEPS.map((s) => s.done(admin, fs));
  const all = state.every(Boolean);
  // Rédaction mise en route par le guide : pas de Premiers pas (ils restent pour une rédaction d'avant le guide, ou
  // quand on quitte le guide).
  $("firstSteps").hidden = Boolean(admin.joining) || Boolean(fs.done) || all || (Boolean(admin.guide) && !guidePaused(admin)) || needsTake(admin);
  $("guideResumeLine").hidden = !guideResumable(admin);
  if (all && !fs.done) markStep("done");
  if ($("firstSteps").hidden) { $("stepList").replaceChildren(); return; }
  $("stepList").replaceChildren(...STEPS.map((s, i) => {
    const li = document.createElement("li");
    li.dataset.step = s.id;
    li.className = state[i] ? "adm-step done" : "adm-step";
    const mark = document.createElement("span");
    mark.className = "adm-step-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = state[i] ? "✓" : String(i + 1);
    const label = document.createElement("span");
    label.className = "adm-step-label";
    label.textContent = t("admin.steps." + s.id);
    li.append(mark, label);
    if (state[i]) {
      const hid = document.createElement("span");
      hid.className = "sr-only";
      hid.textContent = " " + t("admin.steps.doneSr");
      li.append(hid);
    } else if (s.wait && s.wait(admin)) {
      const w = document.createElement("span");
      w.className = "help small adm-step-wait";
      w.textContent = t("admin.steps." + s.id + "Wait");
      li.append(" ", w);
    } else if (s.go && !(s.shown && s.shown())) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "link inline adm-step-go";
      b.textContent = t("admin.steps." + s.id + "Go");
      b.addEventListener("click", s.go);
      li.append(" ", b);
    }
    return li;
  }));
}
// Étape notée une fois (invite ; done quand tout est fait), puis la liste suit.
function markStep(key) {
  adminUpdate((cur) => (stepsOf(cur)[key] ? null : { ...cur, firstSteps: { ...stepsOf(cur), [key]: true } }))
    .then((next) => { if (next) renderEdition(next); }).catch(() => {});
}

// Ce que contient une partie d'une configuration (page et fichier repris) : « 12 agences »…
function partDetail(part, c) {
  const n = (list) => (Array.isArray(list) ? list.length : 0);
  if (part === "settings") { // ce que la partie contient, réglages par défaut compris (comme l'aperçu du guide)
    const names = redactionCountText("settings", null, c.settings);
    return names === t("redaction.apply.none") ? t("admin.config.count.settings") : names;
  }
  if (part === "agencies") return redactionAgenciesText(c.agencies); // seulement ce qui diffère des agences fournies
  if (part === "carnet") return book ? tn("admin.config.count.carnet", book.people.length, { n: book.people.length }) : t("redaction.apply.carnet");
  return tn("admin.config.count." + part, n(c[part]), { n: n(c[part]) });
}

// Parties de la configuration, avec ce qui partira ; le choix fait dans la page reste le temps de la page. Une partie
// vide (0 dossier, 0 sélection) n'a pas de case : une ligne discrète les nomme (« Aucun dossier ni aucune sélection à partager. »),
// sauf si la dernière version publiée en avait (les retirer est alors un changement à publier : la case
// revient, décochée tant que la personne n'y a pas touché). La partie Carnet de la rédaction existe dès que le carnet
// a des fiches, ou en a publié.
const partChoice = new Map();
const hasBook = () => Boolean(book) && (book.people.length > 0 || Object.keys(book.published || {}).length > 0);
async function renderParts() {
  const box = $("partList");
  const admin = await adminGet();
  const c = shareConfigOf(admin, await buildConfigExport([...EXPORT_PARTS]));
  lastConfig = c;
  const snap = admin && admin.publishedConfig && typeof admin.publishedConfig === "object" ? admin.publishedConfig : {};
  const empty = (part) => Array.isArray(c[part]) && !c[part].length;
  const nothing = EXPORT_PARTS.filter((part) => empty(part) && !(Array.isArray(snap[part]) && snap[part].length));
  const parts = [...EXPORT_PARTS.filter((part) => !nothing.includes(part)), ...(hasBook() && readKnown ? ["carnet"] : [])].sort(byPartOrder);
  const rows = parts.map((part) => {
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
  });
  if (nothing.length) {
    const line = document.createElement("p");
    line.className = "help small adm-parts-none";
    const names = nothing.map((part) => t("admin.config.none." + part)).join(t("admin.config.nothingJoin"));
    const text = t("admin.config.nothing", { parts: names });
    line.textContent = text.charAt(0).toUpperCase() + text.slice(1);
    rows.push(line);
  }
  box.replaceChildren(...rows);
  renderEdition(admin);
  if (pageMode === "guide" && guideAdmin && !$("gContent").hidden) renderMini(guideAdmin); // l'aperçu suit les comptes
}

/* ---------- Carnet verrouillé, désactivé ---------- */
// Le bouton « Verrouiller » du bandeau n'apparaît que lorsque la page est ouverte.
function renderLock() { document.body.classList.toggle("locked", !(pageOpen() && Carnet.isUnlocked())); }
// Carnet verrouillé (ici, ailleurs, par le délai) ou devenu illisible : tout ce qui était ouvert se ferme, sans rien
// écrire ; la boîte de déverrouillage revient (note : pourquoi). Seul « Verrouiller » (clear) efface la clé de session
// du carnet ; un verrou venu d'ailleurs (autre onglet, délai, carnet changé) ne touche pas à ce que l'autre côté garde.
function onCarnetLocked(note = "", { clear = false } = {}) {
  if (Carnet.isUnlocked()) Carnet.lock(!clear);
  closePublish();
  closeTake();
  closeBook();
  closeBackup();
  closeRestart();
  closeInviteChange();
  $("pubMsg").textContent = "";
  for (const id of ["unlockMsg", "gGateMsg"]) { $(id).textContent = note; $(id).className = note ? "status err" : "status"; }
  render().then(() => {
    if (pageMode === "locked") $("unlockPass").focus();
    else if (pageMode === "create" && $("gUnlock").checkVisibility()) $("gUnlockPass").focus();
  }).catch(() => {});
}
$("lockNow").addEventListener("click", () => {
  if (adminBusy) return;
  onCarnetLocked("", { clear: true });
});
// La phrase du carnet ouvre la page : boîte de déverrouillage, ou le guide (écran Rédaction, Récupérer…).
function unlockWith(input, msg) {
  return adminRun(msg, "admin.err.generic", async () => {
    const pass = input.value;
    if (!pass) { adminSay(msg, t("admin.lock.empty"), "err"); input.focus(); return; }
    adminSay(msg, t("admin.working"), "info");
    try { await Carnet.unlock(pass); } catch (err) {
      if (err && (err.message === "bad-envelope" || err.message === "bad-passphrase")) { adminSay(msg, t("carnet.err.badPass"), "err"); input.select(); return; }
      throw err;
    }
    input.value = "";
    msg.textContent = "";
    await render();
    if (pageMode === "create") focusLater(guideFirstField());
  });
}
$("lockForm").addEventListener("submit", (e) => { e.preventDefault(); unlockWith($("unlockPass"), $("unlockMsg")); });
$("gUnlock").addEventListener("submit", (e) => { e.preventDefault(); unlockWith($("gUnlockPass"), $("gGateMsg")); });
// Carnet désactivé : les Options ; pas encore créé : le carnet, qui propose de le créer.
// Les Options s'ouvrent dans TabulaPix même (colonne ou popup), pas dans un onglet pleine page : la demande part en
// session (SETTINGS_PENDING_KEY), reprise par la vue de cette fenêtre. Colonne déjà ouverte : elle bascule sur les
// Options. Sinon le mode retenu : la colonne (sidePanel.open), ou la popup (action.openPopup). Chrome n'ouvre l'une ou
// l'autre que directement dans le clic : la fenêtre, la colonne ouverte et le mode sont lus d'avance (viewState). En
// dernier recours (Chrome plus ancien, ouverture refusée) : la fenêtre dans un onglet, à #settings.
const viewState = { windowId: null, panelOpen: false, panelMode: false };
async function readViewState() {
  try {
    const w = await chrome.windows.getCurrent();
    viewState.windowId = w.id;
    const { preferredMode } = await chrome.storage.local.get("preferredMode");
    viewState.panelMode = preferredMode === "panel";
    if (!chrome.runtime.getContexts) return;
    const panels = await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] });
    // Fenêtre non précisée par Chrome (-1) : elle ne compte que s'il n'y a qu'une fenêtre.
    const single = (await chrome.windows.getAll({ windowTypes: ["normal"] })).length === 1;
    viewState.panelOpen = panels.some((c) => c.windowId === w.id || (c.windowId === -1 && single));
  } catch (_) { /* Chrome plus ancien : le repli en onglet */ }
}
readViewState();
addEventListener("focus", readViewState);
document.addEventListener("visibilitychange", () => { if (!document.hidden) readViewState(); });
for (const id of ["carnetOffGo", "gCarnetGo", "receiveOpts"]) $(id).addEventListener("pointerdown", readViewState); // avant le clic : la colonne a pu s'ouvrir ou se fermer
chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.preferredMode) readViewState(); });
if (chrome.sidePanel && chrome.sidePanel.onOpened) chrome.sidePanel.onOpened.addListener(readViewState);
if (chrome.sidePanel && chrome.sidePanel.onClosed) chrome.sidePanel.onClosed.addListener(() => setTimeout(readViewState, 100));
function openSettingsInView() {
  const inTab = () => chrome.storage.session.remove(SETTINGS_PENDING_KEY).catch(() => {})
    .then(() => openExtensionTab("popup.html#settings"));
  const { windowId, panelOpen, panelMode } = viewState;
  if (windowId === null) return inTab();
  const saved = chrome.storage.session.set({ [SETTINGS_PENDING_KEY]: { at: Date.now(), windowId } });
  let opening = null;
  try {
    if ((panelOpen || panelMode) && chrome.sidePanel && chrome.sidePanel.open) opening = chrome.sidePanel.open({ windowId });
    else if (chrome.action && chrome.action.openPopup) opening = chrome.action.openPopup({ windowId });
  } catch (_) { opening = null; }
  return saved.then(() => (opening ? opening.catch(inTab) : inTab()));
}
// Pas encore créé : le carnet, dans son onglet (#redaction : il dit d'y revenir, avec un bouton qui ramène ici).
$("carnetOffGo").addEventListener("click", () => {
  (pageMode === "carnetOff" ? openSettingsInView() : openExtensionTab("carnet.html#redaction")).catch(() => {});
});
// Depuis le guide, sans détour : le carnet s'active ici même (l'accès au serveur de cartes par défaut demandé dans ce
// clic, comme la case des Options), puis se crée ici même (sa phrase, deux fois : gCreate).
$("gCarnetGo").addEventListener("click", () => {
  if (carnetState !== "off") return;
  const tiles = viewTiles;
  const asked = !tiles || tiles === CARNET_TILES_DEFAULT ? chrome.permissions.request({ origins: [CARNET_TILES_ORIGIN] }).catch(() => false) : null;
  adminRun($("gGateMsg"), "admin.err.generic", async () => {
    await chrome.storage.local.set({ [CARNET_ON_KEY]: true });
    await render();
    focusLater(carnetState === "new" ? $("gCreatePass1") : guideFirstField());
  });
  if (asked) asked.then(() => {}); // la réponse de Chrome n'arrête rien (la carte attendra l'accès, comme dans les Options)
});
// Fonds de carte choisis (lus d'avance : la demande d'accès part directement du clic).
let viewTiles = null;
chrome.storage.local.get(CARNET_TILES_KEY).then((d) => { viewTiles = typeof d[CARNET_TILES_KEY] === "string" ? d[CARNET_TILES_KEY] : null; }).catch(() => {});
$("gCreate").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("gGateMsg");
  adminRun(msg, "admin.err.generic", async () => {
    const p1 = $("gCreatePass1").value, p2 = $("gCreatePass2").value;
    if (p1.length < MIN_PASS) { adminSay(msg, t("carnet.err.short"), "err"); $("gCreatePass1").focus(); return; }
    if (p1 !== p2) { adminSay(msg, t("carnet.err.mismatch"), "err"); $("gCreatePass2").focus(); return; }
    adminSay(msg, t("admin.working"), "info");
    try { await Carnet.create(p1); } catch (err) {
      if (!(err && err.message === "exists")) throw err;
      adminSay(msg, t("guide.gate.exists"), "err"); // créé entre-temps ailleurs : sa phrase, ci-dessous
    }
    $("gCreate").reset();
    if (msg.className !== "status err") msg.textContent = "";
    await render();
    focusLater(guideFirstField());
  });
});
// Accueil du guide, « Pour seulement recevoir la configuration : Options » : les Options, dans TabulaPix même.
$("receiveOpts").addEventListener("click", () => { openSettingsInView().catch(() => {}); });

/* ---------- Créer la clé ---------- */
// Dans le guide (« Parcours guidé », plus bas) : « Première publication » (nom de la rédaction, clé, première
// publication) ou « Rejoindre les admins » (ma clé seule, sans nom : son code part chez un admin, puis la reprise).

// Nouvelle clé de signature et nouvelle clé de lecture : les secrets d'abord (dans le carnet), puis redactionAdmin.
// book : le carnet de la rédaction de départ ; noReadKey : nouvel admin (la clé de lecture de l'équipe viendra
// de la reprise, jamais inventée ici) ; extra : le reste de redactionAdmin.
async function writeNewKey(newsroom, label, { people = [], published = null, noReadKey = false, ...extra } = {}) {
  const { pub, priv } = await redactionGenerateKey();
  const readKey = noReadKey ? null : redactionNewReadKey();
  try {
    await Carnet.adminSet({ pub, priv: bytesToBase64(priv), ...(readKey ? { readKey: toB64url(readKey) } : {}), book: { people }, ...(published ? { bookPublished: published } : {}) });
  } finally { priv.fill(0); if (readKey) readKey.fill(0); }
  const admin = { newsroom, keys: [{ pub, label, addedAt: Date.now() }], myPub: pub, lastPublished: 0, ...extra };
  clearTimeout(guideDraftTimer); // noms tapés avant la clé : plus rien à garder
  await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: admin });
  await chrome.storage.local.remove(GUIDE_KEY); // le guide d'avant la clé n'a plus d'usage
  book = null; // relu depuis les secrets au rendu
  return admin;
}

// Écran Rédaction : avant la clé, elle est créée (puis Contenu, ou Votre code pour un nouvel admin) ; après (retour depuis
// Contenu ou Votre code), les noms sont corrigés, rien n'est publié encore.
$("createForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("createMsg");
  adminRun(msg, "admin.err.generic", async () => {
    if (pageMode === "guide") { await guideRename(msg); return; }
    if (pageMode !== "create" || carnetState !== "open") return; // carnet d'abord
    const join = guidePath() === "join";
    const name = join ? "" : $("nrName").value.trim(), label = $("nrLabel").value.trim();
    if (!join && !name) { adminSay(msg, t("admin.err.name"), "err"); $("nrName").focus(); return; }
    if (!label) { adminSay(msg, t("admin.err.label"), "err"); $("nrLabel").focus(); return; }
    if (await secretsOf(await adminGet())) { await render(); return; } // créée entre-temps dans un autre onglet
    adminSay(msg, t("admin.working"), "info");
    // Nouvelle rédaction (fresh) : aucun fichier n'existe encore, la première publication va droit au résumé. Le guide
    // continue (guide.step) ; ce qui le gardait avant la clé n'a plus d'usage.
    await writeNewKey({ id: crypto.randomUUID(), name }, label,
      join ? { joining: true, noReadKey: true, guide: { step: "code" } } : { fresh: true, guide: { step: "content" } });
    $("createForm").reset();
    msg.textContent = "";
    await render();
    focusLater(guideFirstField());
  });
});

// Nouvel admin qui a choisi par erreur « Rejoindre les admins » : la rédaction prend un nom, Publier… revient.
$("joinNew").addEventListener("click", () => { $("joinNewBox").hidden = false; $("joinName").focus(); });
$("joinNewCancel").addEventListener("click", () => { $("joinNewBox").reset(); $("joinNewBox").hidden = true; $("joinNew").focus(); });
$("joinNewBox").addEventListener("submit", (e) => {
  e.preventDefault();
  adminRun($("joinMsg"), "admin.err.generic", async () => {
    const name = $("joinName").value.trim();
    if (!name) { adminSay($("joinMsg"), t("admin.err.name"), "err"); $("joinName").focus(); return; }
    // Première admin de sa rédaction, finalement : sa clé de lecture est tirée maintenant (la sauvegarde d'avant ne l'a pas).
    const next = await adminQueue(async () => {
      const cur = await adminGet();
      if (!cur || !cur.joining) return null;
      const sec = await secretsOf(cur);
      if (!sec) return null;
      const out = { ...cur, newsroom: { ...cur.newsroom, name }, ...(Number(cur.lastPublished) > 0 ? {} : { fresh: true }) };
      delete out.joining;
      if (!sec.readKey) {
        const fresh = redactionNewReadKey();
        try { await Carnet.adminSet({ ...sec, readKey: toB64url(fresh) }); } finally { fresh.fill(0); }
        delete out.backupAt;
      }
      await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: out });
      return out;
    });
    $("joinNewBox").reset();
    $("joinNewBox").hidden = true;
    if (next) { await render(); $("publishBtn").focus(); }
  });
});
$("copyJoinCode").addEventListener("click", async () => {
  const ok = await copyText($("joinCode").dataset.code || "", { timeout: 1000 });
  adminSay($("joinMsg"), t(ok ? "admin.admins.copied" : "admin.admins.copyFail"), ok ? "ok" : "err");
});

/* ---------- Code d'invitation ---------- */
// Le code de cette rédaction : son nom, l'empreinte de ma clé, la clé de lecture du carnet de la rédaction.
// Clé d'ancrage du code : la plus haute de la chaîne au-dessus de la mienne (liens endorsedBy de redactionAdmin.keys),
// sans passer par une clé dont le retrait est publié (un retrait en attente, annulable, ne déplace rien avant sa
// publication). Les liens viennent de clés vérifiées (takenKeys ne garde que celles de la chaîne vérifiée). La
// vérification ne descend que la chaîne (redactionVerify) : depuis cette clé, le code ouvre les fichiers signés par
// tout admin endossé en dessous, et les codes des admins d'une même chaîne sont les mêmes.
function inviteAnchor(admin) {
  const byPub = new Map(admin.keys.map((k) => [k.pub, k]));
  let top = admin.myPub;
  const seen = new Set([top]);
  for (;;) {
    const up = byPub.get(top) && byPub.get(top).endorsedBy;
    const parent = up && byPub.get(up);
    if (!parent || (parent.revokedAt && !revokePending(parent, admin)) || seen.has(up)) return top;
    seen.add(up);
    top = up;
  }
}
const inviteOf = async (admin, sec) => redactionInviteEncode({ newsroom: admin.newsroom, fp: await redactionFingerprint(inviteAnchor(admin)), readKey: fromB64url(sec.readKey) });
$("copyInvite").addEventListener("click", async () => {
  const ok = await copyText($("inviteCode").textContent, { timeout: 1000 });
  adminSay($("inviteMsg"), t(ok ? "admin.invite.copied" : "admin.admins.copyFail"), ok ? "ok" : "err");
  if (ok) { markStep("invite"); await teamToldAll(); }
});
function closeInviteChange() { $("inviteChangeBox").hidden = true; }
$("inviteChange").addEventListener("click", () => { $("inviteMsg").textContent = ""; $("inviteChangeBox").hidden = false; $("inviteChangeGo").focus(); });
$("inviteChangeCancel").addEventListener("click", () => { closeInviteChange(); $("inviteChange").focus(); });
$("inviteChangeBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("inviteChangeCancel").click(); } });
// Nouvelle clé de lecture : la publication suivante l'utilise (l'ancienne reste, pour reprendre une version publiée
// avant ce changement, jusqu'à cette publication).
$("inviteChangeGo").addEventListener("click", () => adminRun($("inviteMsg"), "admin.err.generic", async () => {
  const next = await adminQueue(async () => {
    const admin = await adminGet();
    const sec = await secretsOf(admin);
    if (!sec || !sec.readKey) return null;
    const fresh = redactionNewReadKey();
    const readKey = toB64url(fresh);
    fresh.fill(0);
    await Carnet.adminSet({ ...sec, readKey, prevReadKey: sec.prevReadKey || sec.readKey });
    // Un changement à publier ; la sauvegarde de la clé n'a pas la nouvelle clé de lecture.
    const out = { ...admin, inviteChanged: true, newCode: { shared: false, kind: "read" } };
    delete out.backupAt;
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: out });
    return out;
  });
  closeInviteChange();
  if (!next) { await render(); return; }
  await renderTeam(next, await secretsOf(next));
  renderEdition(next);
  // Un seul code à l'écran : « À transmettre à l'équipe » (Partage) prend aussi le nouveau.
  if (!$("pubDone").hidden) await showDone(next);
  adminSay($("inviteMsg"), t("admin.invite.changed"), "ok");
  $("copyInvite").focus();
}));

/* ---------- Sauvegarde et restauration de la clé ---------- */
// Sauvegarde : votre phrase secrète par défaut, ou une autre phrase choisie maintenant, propre à ce fichier.
// Écran Équipe du guide : boîte de sauvegarde ouverte, son bouton est l'action principale ; « Copier le message »
// redevient secondaire le temps qu'elle reste ouverte (un seul bouton à pixels par écran).
function syncGuideCopy() {
  const backing = !$("backupBox").hidden;
  $("gCopy").classList.toggle("primary", !backing);
  $("gCopy").classList.toggle("pix-go", !backing);
  $("gCopy").classList.toggle("secondary", backing);
  $("backupGo").classList.toggle("primary", backing && pageMode === "guide");
  $("backupGo").classList.toggle("pix-go", backing && pageMode === "guide");
  $("backupGo").classList.toggle("secondary", !(backing && pageMode === "guide"));
}
// Boîte ouverte : son bouton d'ouverture (sa ligne) est caché, comme « Partager… » ; il revient à la fermeture.
const backupOpenerRows = () => [$("backupKey").parentElement, $("gBackup").parentElement];
function closeBackup() {
  $("backupBox").reset(); $("backupBox").hidden = true;
  for (const row of backupOpenerRows()) row.hidden = false;
  syncBackupMode(); syncGuideCopy();
}
// Votre phrase secrète (par défaut) ou une autre : les champs de l'autre phrase seulement quand elle est choisie.
function syncBackupMode() {
  const other = $("bkModeOther").checked;
  $("bkOther").hidden = !other;
  $("bkKeepHelp").hidden = other;
}
$("backupBox").addEventListener("change", (e) => { if (e.target.name === "bkMode") { $("keyMsg").textContent = ""; syncBackupMode(); } });
// Le bouton qui ouvre la sauvegarde : celui de Équipe, ou celui du guide (écran Équipe).
const backupOpener = () => (pageMode === "guide" ? $("gBackup") : $("backupKey"));
function openBackup() { $("keyMsg").textContent = ""; $("backupBox").hidden = false; for (const row of backupOpenerRows()) row.hidden = true; syncBackupMode(); syncGuideCopy(); (($("bkModeOther").checked ? $("bkPass1") : $("bkModeKeep"))).focus(); }
$("backupKey").addEventListener("click", openBackup);
$("backupCancel").addEventListener("click", () => { closeBackup(); $("keyMsg").textContent = ""; backupOpener().focus(); });
$("backupBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("backupCancel").click(); } });
$("backupBox").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("keyMsg");
  adminRun(msg, "admin.err.generic", async () => {
    const keep = !$("bkModeOther").checked, p1 = $("bkPass1").value, p2 = $("bkPass2").value;
    if (!keep && p1.length < MIN_PASS) { adminSay(msg, t("admin.backup.short"), "err"); $("bkPass1").focus(); return; }
    if (!keep && p1 !== p2) { adminSay(msg, t("carnet.err.mismatch"), "err"); $("bkPass2").focus(); return; }
    const admin = await adminGet();
    const sec = await secretsOf(admin);
    if (!sec) { await render(); return; }
    adminSay(msg, t("admin.working"), "info");
    // Avec la clé de lecture, l'empreinte de la clé d'ancrage du code d'invitation (anchor) : récupérer ces droits ne
    // demandera aucun second secret (la première reprise est vérifiée par cette empreinte, comme par le code).
    // Nouvel admin : sans clé de lecture ni ancrage.
    const anchor = sec.readKey ? await redactionFingerprint(inviteAnchor(admin)) : null;
    // Votre phrase secrète : scellée avec la clé du carnet ouvert (son sel et ses réglages Argon2id dans l'en-tête, comme
    // l'export « Utiliser votre phrase secrète ») ; elle s'ouvre avec la phrase du carnet au moment de la sauvegarde.
    // Autre phrase : un sel neuf, les mêmes réglages. La restauration lit les deux de la même façon (openCarnet).
    const data = { priv: sec.priv, ...(sec.readKey ? { readKey: sec.readKey, anchor } : {}) };
    const sealed = keep ? await Carnet.sealKeep(data) : await sealCarnet(data, p1);
    const file = { kind: REDACTION_KEY_KIND, v: 2, newsroom: admin.newsroom, pub: admin.myPub, sealed };
    downloadFile(REDACTION_KEY_FILE, JSON.stringify(file, null, 2), "application/json");
    closeBackup();
    const next = await adminUpdate((cur) => ({ ...cur, backupAt: Date.now() }));
    renderEdition(next);
    if (pageMode === "guide") renderGuideBackup(next);
    msg.textContent = ""; // la ligne d'état « ✓ Sauvegarde faite le … » le dit déjà : pas de second ✓
    focusLater(backupOpener());
  });
});

// Sauvegarde de clé lue sans confiance : rend { newsroom, pub, sealed } ou null. Seulement la forme v2.
function readKeyBackup(text) {
  let f;
  try { f = JSON.parse(text); } catch (_) { return null; }
  if (!f || f.kind !== REDACTION_KEY_KIND || f.v !== 2 || !f.newsroom || typeof f.newsroom.id !== "string" || !f.newsroom.id) return null;
  if (typeof f.newsroom.name !== "string" || typeof f.pub !== "string" || !f.sealed || typeof f.sealed !== "object") return null;
  return { newsroom: { id: f.newsroom.id, name: f.newsroom.name }, pub: f.pub, sealed: f.sealed };
}

// « Vous aviez déjà une rédaction ? Récupérer… » : les deux chemins (sauvegarde de la clé, fichier publié).
function openRecover() { $("recoverBox").hidden = false; $("recoverBtn").setAttribute("aria-expanded", "true"); }
$("recoverBtn").addEventListener("click", () => {
  const open = $("recoverBox").hidden;
  if (open) { openRecover(); $("restoreBtn").focus(); return; }
  restoreFile = null; $("restoreBox").hidden = true; closeRestart();
  $("recoverBox").hidden = true; $("recoverBtn").setAttribute("aria-expanded", "false");
});
$("restoreBtn").addEventListener("click", () => adminRun($("restoreMsg"), "admin.err.generic", async () => {
  $("restoreMsg").textContent = "";
  closeRestart();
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
    if (!pass) { adminSay(msg, t("admin.backup.empty"), "err"); return; }
    adminSay(msg, t("admin.working"), "info");
    let opened;
    try { opened = await openCarnet(restoreFile.sealed, pass); } catch (err) {
      if (err && err.message === "bad-passphrase") { adminSay(msg, t("admin.backup.badPass"), "err"); $("restorePass").select(); return; }
      adminSay(msg, t("admin.restore.bad"), "err"); return;
    }
    // Sauvegarde d'un nouvel admin qui n'avait pas encore repris le fichier publié : sans clé de lecture.
    const readKey = opened && opened.readKey !== undefined ? redactionReadKeyFrom(opened.readKey) : null;
    if (!opened || typeof opened.priv !== "string" || (opened.readKey !== undefined && !readKey)) { adminSay(msg, t("admin.restore.bad"), "err"); return; }
    const priv = base64ToBytes(opened.priv);
    try { if (!(await keysMatch(priv, restoreFile.pub))) { adminSay(msg, t("admin.restore.bad"), "err"); return; } } finally { priv.fill(0); }
    if (await secretsOf(await adminGet())) { await render(); return; }
    // La chaîne de clés complète, les libellés et le carnet de la rédaction viennent du fichier publié (« Reprendre
    // depuis le fichier publié ») ; d'ici là, la clé seule. Clé restaurée depuis sa sauvegarde : la sauvegarde existe.
    const { newsroom, pub } = restoreFile;
    // Sauvegarde récente : l'empreinte d'ancrage du code (anchorFp, dans le carnet chiffré) vérifie la première reprise ;
    // ancienne (sans elle) : le code d'invitation sera demandé une fois, et une ligne dira pourquoi.
    const anchorFp = readKey && typeof opened.anchor === "string" && opened.anchor ? opened.anchor : null;
    await Carnet.adminSet({ pub, priv: opened.priv, ...(readKey ? { readKey: opened.readKey } : {}), ...(anchorFp ? { anchorFp } : {}), book: { people: [] } });
    // Rédaction déjà partagée : la dernière version est à reprendre d'abord (needsTake : « Reprendre » en action
    // principale), ce qui ramène aussi sa configuration sur cet ordinateur ; pas de Premiers pas.
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: { newsroom, keys: [{ pub, label: "Admin", addedAt: Date.now() }], myPub: pub, lastPublished: 0,
      backupAt: Date.now(), needsTake: true, firstSteps: { done: true } } });
    await chrome.storage.local.remove(GUIDE_KEY);
    if (readKey) readKey.fill(0);
    book = null;
    restoreFile = null;
    $("restoreBox").hidden = true;
    msg.textContent = "";
    await render();
    adminSay($("pubMsg"), t("admin.key.restored"), "ok");
  });
});

/* ---------- Repartir du fichier publié (seul admin, clé perdue sans sauvegarde) ---------- */
let restartFile = null; // { file, payload } : fichier lu (forme seulement), en attente du code qui le vérifie
function closeRestart() { restartFile = null; $("restartBox").reset(); $("restartBox").hidden = true; $("restartPlan").replaceChildren(); $("restartPlan").hidden = true; }
$("restartBtn").addEventListener("click", () => adminRun($("restartMsg"), "admin.err.generic", async () => {
  $("restartMsg").textContent = "";
  restoreFile = null;
  $("restoreBox").hidden = true;
  closeRestart();
  const text = await RedactionFile.pickText();
  if (text === null) return;
  const read = redactionRead(text);
  if (!read.ok) { adminSay($("restartMsg"), t(read.reason === "newer" ? "admin.take.newer" : "admin.take.bad"), "err"); return; }
  restartFile = { file: read.file, payload: read.payload };
  $("restartInfo").textContent = t("admin.restart.info", { name: read.payload.newsroom.name, n: read.payload.version });
  $("restartBox").hidden = false;
  $("restartCode").focus();
}));
$("restartCancel").addEventListener("click", () => { closeRestart(); $("restartMsg").textContent = ""; $("restartBtn").focus(); });
$("restartBox").addEventListener("submit", (e) => {
  e.preventDefault();
  const msg = $("restartMsg");
  adminRun(msg, "admin.err.generic", async () => {
    if (!restartFile) return;
    const p = restartFile.payload;
    if (!$("restartCode").value.trim()) { adminSay(msg, t("admin.take.codeEmpty"), "err"); $("restartCode").focus(); return; }
    const code = redactionInviteDecode($("restartCode").value);
    if (!code.ok) { adminSay(msg, t(redactionCodeProblem($("restartCode").value, "admin.take.codeBad")), "err"); $("restartCode").select(); return; }
    if (code.invite.newsroom.id !== p.newsroom.id) { adminSay(msg, t("admin.take.codeOther"), "err"); $("restartCode").select(); return; }
    // Le fichier doit venir de la clé du code (ou de sa chaîne) : sinon ni sa version ni sa configuration ne sont reprises.
    const res = await redactionVerify(restartFile.file, redactionPinnedTrust(code.invite));
    if (!res.ok) {
      const other = res.reason === "unknown-key" || res.reason === "newsroom";
      adminSay(msg, t(other ? "admin.take.codeOther" : "admin.take.bad"), "err");
      if (other) $("restartCode").select();
      return;
    }
    let people = [];
    if (p.carnet) {
      let data;
      try { data = await redactionOpenBook(p.carnet, code.invite.readKey); } catch (err) {
        adminSay(msg, t(err && err.message === "bad-key" ? "admin.take.codeOther" : "admin.take.bad"), "err");
        return;
      }
      people = takenEntries(data);
    }
    if (await secretsOf(await adminGet())) { await render(); return; }
    const config = redactionObj(p.config);
    // D'abord ce qui change sur cet ordinateur (configuration du fichier, appliquée comme une première reprise) ;
    // un second clic repart. Code changé entre-temps : la liste est refaite.
    const codeText = $("restartCode").value.trim();
    if (restartFile.shownFor !== codeText) {
      renderPlan($("restartPlan"), await takePlanOf(config, { base: null }), config, { carnet: Boolean(p.carnet) });
      $("restartPlan").hidden = false;
      restartFile.shownFor = codeText;
      adminSay(msg, t("admin.restart.check"), "info");
      $("restartGo").focus();
      return;
    }
    if (!$("restartLabel").value.trim()) { adminSay(msg, t("admin.err.label"), "err"); $("restartLabel").focus(); return; }
    adminSay(msg, t("admin.working"), "info");
    const choices = planChoices($("restartPlan"));
    const plan = await takePlanOf(config, { base: null, take: choices.take, settings: choices.settings });
    // Parties de la configuration publiée : la base des changements à publier. Nouveau code d'invitation : à envoyer
    // à toute l'équipe après le prochain partage (newCode, rappel permanent jusqu'à la copie du message).
    const extra = takenAdminFields({}, plan, config, choices.settings);
    await writeNewKey({ id: p.newsroom.id, name: String(p.newsroom.name || "") }, $("restartLabel").value.trim(), {
      people, published: revsOf(people), ...extra, newCode: { shared: false, kind: "key" }, firstSteps: { done: true },
      lastPublished: p.version, lastPublishedAt: Date.parse(p.publishedAt) || Date.now(),
    });
    await chrome.storage.local.set(plan.write);
    await applyNewAgencyDefaults().catch(() => {});
    closeRestart();
    showRub("partage");
    await render();
    adminSay($("pubMsg"), t("admin.restart.done", { n: p.version }), "ok");
    $("publishBtn").focus();
  });
});
$("restartPlan").addEventListener("change", () => adminRun($("restartMsg"), "admin.err.generic", async () => {
  if (!restartFile) return;
  const config = redactionObj(restartFile.payload.config);
  const { take, settings } = planChoices($("restartPlan"));
  renderPlan($("restartPlan"), await takePlanOf(config, { base: null, take, settings }), config, { carnet: Boolean(restartFile.payload.carnet) });
}));

/* ---------- Publier ---------- */
// Texte d'un fichier en place, lu sans confiance → { version, payload, label, publishedAt, text }, { version: 0 } pour
// un fichier vide (tout juste créé par le sélecteur), ou { error: "unreadable" | "newer" | "newsroom" }. Un fichier
// illisible n'est jamais remplacé : il est peut-être en cours d'écriture par un autre poste, ou ce n'est pas un fichier
// de rédaction ; un fichier d'une version plus récente de TabulaPix non plus (« Mettez TabulaPix à jour »).
async function inPlaceFromText(text, admin) {
  if (!String(text || "").trim()) return { version: 0, payload: null };
  const read = redactionRead(text);
  if (!read.ok) return { error: read.reason === "newer" ? "newer" : read.reason === "foreign" ? "foreign" : "unreadable" };
  const p = read.payload;
  if (p.newsroom.id !== admin.newsroom.id) return { error: "newsroom", otherName: String(p.newsroom.name || "") };
  // Qui l'a signé : l'entrée de la chaîne dont l'empreinte est sig.key.
  const signer = await redactionFindByFingerprint(p.keys.map((k) => k.pub), read.file.sig.key);
  const entry = p.keys.find((k) => k.pub === signer);
  return { version: p.version, payload: p, label: (entry && entry.label) || read.file.sig.key, publishedAt: p.publishedAt, text };
}
// Fichier en place, relu par le descripteur gardé : { first: true, version: 0 } (aucun descripteur : première
// publication, ou sans l'API), { error: "denied" | "missing" | "offline" }, ou ce que rend inPlaceFromText (avec le nom
// du fichier).
async function readInPlace(admin) {
  const r = await RedactionFile.readWritten({ ask: true });
  if (!r.ok) return r.reason === "none" ? { first: true, version: 0 } : { error: ["denied", "offline"].includes(r.reason) ? r.reason : "missing" };
  return { ...(await inPlaceFromText(r.text, admin)), name: r.name };
}

// Arrêt si le fichier en place ne permet pas de publier ; rend vrai si on peut continuer. Chaque cause a son message et
// ses actions (pubFix) : « Réessayer » d'abord quand ce peut être passager (dossier inaccessible, introuvable, accès
// refusé, fichier en cours d'enregistrement), « Choisir de nouveau le fichier… » (sans rien oublier d'autre), puis
// « Partager à un autre emplacement… ». Une version plus récente : le message reste, avec « Reprendre cette version ».
const PUB_ERRORS = {
  offline: { key: "admin.pub.offline", acts: ["retry", "repick"] },
  missing: { key: "admin.pub.readFailed", acts: ["retry", "repick", "elsewhere"] },
  denied: { key: "admin.pub.denied", acts: ["retry", "repick"] },
  unreadable: { key: "admin.pub.unreadable", acts: ["retry", "repick", "elsewhere"] },
  foreign: { key: "admin.pub.foreign", acts: ["repick", "elsewhere"] },
  newsroom: { key: "admin.pub.otherNewsroom", acts: ["repick", "elsewhere"] },
  newer: { key: "admin.pub.newerApp", acts: [] },
};
let pubFixReason = null; // cause de la dernière erreur montrée (Choisir de nouveau le fichier : déplacé ou pas)
function pubFix(reason, { elsewhere = true } = {}) {
  const acts = reason ? PUB_ERRORS[reason].acts.filter((a) => a !== "elsewhere" || elsewhere) : [];
  pubFixReason = reason;
  $("pubRetry").hidden = !acts.includes("retry");
  $("pubRepick").hidden = !acts.includes("repick");
  $("pubElsewhere").hidden = !acts.includes("elsewhere");
  $("pubElsewhereLine").hidden = !acts.length;
  // Le guide (écran Fichier, premier partage) : Réessayer et un autre emplacement.
  $("gRetry").hidden = !acts.includes("retry");
  $("gElsewhere").hidden = !acts.includes("elsewhere") && !acts.includes("repick");
  $("gElsewhereLine").hidden = !acts.length;
}
function pubError(reason, extra = {}, opts) {
  adminSay(pubMsg(), t(PUB_ERRORS[reason].key, extra), "err");
  pubFix(reason, opts);
}
function inPlaceAllows(inPlace, admin, { elsewhere = true } = {}) {
  const msg = pubMsg();
  if (inPlace.error) {
    pubError(inPlace.error, { name: inPlace.otherName || "" }, { elsewhere });
    return false;
  }
  if (inPlace.version > (Number(admin.lastPublished) || 0)) {
    holdError(msg, t("admin.pub.newer", { label: inPlace.label, date: formatDay(inPlace.publishedAt) }));
    conflictText = inPlace.text || null;
    $("pubTakeNewerLine").hidden = !conflictText;
    return false;
  }
  return true;
}

// Messages de la publication : sous la ligne d'édition, ou dans le guide (écran Fichier).
const pubMsg = () => (pageMode === "guide" ? $("gPubMsg") : $("pubMsg"));
const checkedParts = () => [...$("partList").querySelectorAll("input:checked")].map((b) => b.value);

// « Partager avec l'équipe… » : caché pendant qu'une boîte a sa propre action, et pour un admin retiré.
function showPublishBtn() {
  $("publishBtn").hidden = Boolean(adminPending) || !$("takeBox").hidden || Boolean(lastAdmin && lastAdmin.removedAt);
}
function closePublish() {
  adminPending = null;
  $("publishBox").hidden = true;
  $("pubNameBox").hidden = true;
  $("pubPersonal").hidden = true;
  showPublishBtn();
  $("pubManual").hidden = true;
  $("pubConfirm").hidden = true;
  $("pubShared").hidden = true;
}
const clearPubLines = () => {
  conflictText = null;
  $("pubTakeNewerLine").hidden = true;
  pubFix(null);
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
// publiée ou reprise d'ici (le fichier en place n'est pas plus récent : sinon Publier… s'est arrêté).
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
      text = redactionCountText(part, before ? before[part] : null, config[part], { moves: part === "folders" && before ? redactionConfigMoves(before, config) : null });
      if (text === t("redaction.apply.none")) text = "";
    }
    if (!text) continue;
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = t(part === "carnet" ? "admin.book.title" : "redaction.apply.part." + part);
    li.append(name, " ", text);
    items.push(li);
  }
  // Admins ajoutés ou retirés ici : « + 1 admin : Zoé Laurentin », « 1 admin retiré : … ».
  if (admin) {
    const ac = adminChanges(admin);
    for (const [key, labels] of [["admin.pub.adminAdded", ac.added], ["admin.pub.adminRemoved", ac.removed]]) {
      for (const label of labels) { const li = document.createElement("li"); li.textContent = t(key, { label }); items.push(li); }
    }
    // Code d'invitation changé : compté comme dans la ligne d'édition (un changement), dit ici aussi.
    if (admin.inviteChanged) { const li = document.createElement("li"); li.textContent = t("admin.pub.newCode"); items.push(li); }
    // Admin retiré, code pas changé : le rappel de la confirmation, redit avant de partager.
    else if (ac.removed.length) { const li = document.createElement("li"); li.className = "adm-summary-note"; li.textContent = t("admin.pub.removedCode"); items.push(li); }
  }
  $("pubSummary").replaceChildren(...items);
  $("pubSummary").hidden = !items.length;
  $("pubSummaryNone").hidden = Boolean(items.length);
  // Rien de nouveau : le partage reste possible (autre emplacement, fichier à refaire), dit tel quel.
  $("publishGo").textContent = t(items.length || !before ? "admin.pub.go" : "admin.pub.goAnyway");
  adminPending.inPlace = inPlace;
  // Premier fichier : la fenêtre d'enregistrement va s'ouvrir ; où le mettre, dit avant elle.
  $("pubShared").hidden = !inPlace.first;
  $("pubManual").hidden = true;
  $("pubConfirm").hidden = false;
  $("publishGo").hidden = false;
  $("publishGo").focus();
}

async function startPublish({ moved = false } = {}) {
  const msg = pubMsg();
  closePublish();
  msg.textContent = "";
  clearPubLines();
  const admin = await adminGet();
  if (!admin) return;
  const parts = checkedParts();
  if (!parts.length) { adminSay(msg, t("admin.pub.noPart"), "err"); return; }
  const inPlace = await readInPlace(admin);
  // Un autre admin (ou un autre ordinateur) a partagé depuis : sa version d'abord, puis mes changements par-dessus.
  if (!inPlace.error && inPlace.version > (Number(admin.lastPublished) || 0) && inPlace.text) { await startTake(inPlace.text, { thenShare: true }); return; }
  if (!inPlaceAllows(inPlace, admin)) return;
  adminPending = { config: shareConfigOf(admin, await buildConfigExport(parts.filter((x) => x !== "carnet"))), parts, manual: false, moved };
  $("publishBox").hidden = false;
  $("publishBtn").hidden = true; // une seule action principale : Publier, dans la boîte
  // Emplacement inconnu de ce poste (première publication d'ici, clé restaurée, autre emplacement, descripteur perdu) :
  // jamais le sélecteur d'enregistrement d'abord (Chromium vide un fichier existant dès « Remplacer »). L'admin choisit
  // le fichier publié actuellement (vérifié, puis réécrit), ou dit explicitement « Première publication ».
  // Rédaction tout juste créée ici (« Ma rédaction ne publie pas encore ») et jamais publiée : aucun fichier n'existe,
  // la question ne se pose pas ; le résumé, puis la fenêtre d'enregistrement. Clé restaurée, autre ordinateur, fichier
  // perdu : la question reste (jamais le sélecteur d'enregistrement sur un fichier publié).
  if (inPlace.first && admin.fresh === true && !(Number(admin.lastPublished) > 0)) { await showSummary({ first: true, version: 0 }); return; }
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
$("pubPickInPlace").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", () => pickInPlace()));
async function pickInPlace() {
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
  // Le fichier choisi a une version plus récente : la reprendre d'abord (mes changements s'y ajoutent), puis partager.
  if (!inPlace.error && !inPlace.first && inPlace.version > (Number(admin.lastPublished) || 0) && inPlace.text) {
    await startTake(inPlace.text, { thenShare: true });
    return;
  }
  const refused = inPlace.error === "unreadable" || inPlace.error === "foreign" || inPlace.first || !inPlaceAllows(inPlace, admin, { elsewhere: false });
  if (refused && api) await RedactionFile.forget("write"); // fichier refusé : son descripteur n'est pas gardé
  if (inPlace.error === "unreadable" || inPlace.error === "foreign" || inPlace.first) { adminSay($("pubMsg"), t("admin.pub.pickBad"), "err"); return; }
  if (refused) { closePublish(); return; }
  await showSummary(api ? inPlace : { ...inPlace, first: true });
}
$("pubSkipInPlace").addEventListener("click", () => { if (adminPending) { $("pubMsg").textContent = ""; showSummary({ first: true, version: 0 }).catch(() => {}); } });

// Parties publiées, gardées pour compter les changements suivants : celles de cette version, les autres comme avant.
function publishedParts(prev, config, parts) {
  const out = { ...(prev && typeof prev === "object" ? prev : {}) };
  for (const part of parts) if (part !== "carnet" && part in config) out[part] = config[part];
  return out;
}

async function confirmPublish({ picked = null } = {}) {
  const msg = pubMsg();
  if (!adminPending || !adminPending.inPlace) return;
  // Dans le geste du clic, avant tout le reste : l'emplacement (première publication) ou l'autorisation d'écrire.
  // Chrome n'ouvre ces fenêtres que peu après un clic. picked : fichier déjà créé sous un autre nom (pubNameBox).
  let target = "write";
  if (picked) target = picked;
  else if (adminPending.inPlace.first) { // seulement après « Première publication » dans ce même parcours (ou sans l'API)
    $("pubPersonal").hidden = true;
    target = await RedactionFile.pickSave(REDACTION_FILE_NAME);
    // Dossier qui semble personnel (Téléchargements, Bureau…) : une ligne le dit avant de continuer, sans bloquer.
    if (target && target.personal) { showPersonal(); return; }
    // Un fichier de ce nom existe déjà dans le dossier : jamais écrasé ; ce qu'il est se dit, et la suite est proposée.
    if (target && target.exists) { await existsAtFirst(target.exists); return; }
    // Fermé sans dossier (Chrome refuse Bureau, Documents, Téléchargements) : la ligne au-dessus dit quoi choisir.
    if (!target) { adminSay(msg, t("admin.pub.noFolder"), "info"); return; }
    if (target.failed) { adminSay(msg, t("admin.pub.notSaved"), "err"); return; }
  } else {
    const allowed = await RedactionFile.askWrite();
    if (!allowed.ok) {
      if (allowed.reason !== "none") { pubError(["denied", "offline"].includes(allowed.reason) ? allowed.reason : "missing"); return; }
      // Descripteur perdu entre le résumé et la confirmation (autre onglet) : jamais le sélecteur d'enregistrement ici
      // (il viderait le fichier publié s'il était choisi) ; retour au choix du fichier publié ou « Première publication ».
      await startPublish();
      adminSay(msg, t("admin.pub.lost"), "err");
      return;
    }
  }
  // Emplacement choisi pour rien (carnet verrouillé, publication arrêtée) : oublié, la prochaine fois le redemande.
  const dropPicked = () => (target === "picked" ? RedactionFile.forget("write") : null);
  const admin = await adminGet();
  if (!admin) return;
  adminSay(msg, t("admin.working"), "info");
  // Clé et carnet de la rédaction : dans le carnet personnel, qui doit être ouvert.
  let sec;
  try { sec = await secretsOf(admin); } catch (err) { await dropPicked(); throw err; }
  if (!sec) { await dropPicked(); await render(); return; }
  const priv = base64ToBytes(sec.priv);
  const pubReadKey = sec.readKey; // clé de lecture de cette publication : le code d'invitation qui va avec
  const now = Date.now(), publishedAt = new Date(now).toISOString();
  let text, version, keys, carnet = null, writtenName = null;
  try {
    // Clés ajoutées endossées par la clé de ce poste ; carnet de la rédaction scellé par la clé de lecture.
    try {
      keys = await publishKeys(admin, priv);
      if (adminPending.parts.includes("carnet")) carnet = await publishCarnet(sec, now);
    } catch (err) { await dropPicked(); throw err; }
    // Relu juste avant d'écrire : un autre admin a pu publier depuis le résumé, et l'emplacement tout juste choisi
    // peut être le fichier déjà publié (nouveau poste, autre emplacement, descripteur perdu). Sans l'API : le fichier
    // choisi à la main (ou rien) tient lieu de fichier en place.
    const inPlace = target === "download" ? adminPending.inPlace : await readInPlace(admin);
    if (!inPlaceAllows(inPlace, admin)) { await dropPicked(); closePublish(); return; }
    writtenName = inPlace.name || null;
    version = Math.max(Number(admin.lastPublished) || 0, inPlace.version || 0) + 1;
    const payload = { newsroom: admin.newsroom, version, publishedAt, keys, config: adminPending.config };
    if (carnet) payload.carnet = carnet.env;
    text = JSON.stringify(await redactionSign(payload, priv, admin.myPub));
  } finally { priv.fill(0); }

  if (target === "download") {
    if (!(await RedactionFile.saveAs(text, REDACTION_FILE_NAME))) { adminSay(msg, t("admin.pub.notSaved"), "err"); return; }
  } else {
    const res = await RedactionFile.write(text, { ask: true });
    if (!res.ok) {
      pubError(["denied", "offline"].includes(res.reason) ? res.reason : "missing");
      return;
    }
  }
  // Publié : les clés endossées remplacent les entrées en attente ; le carnet de la rédaction garde les dates des
  // révisions publiées (revAt) et les révisions publiées (compte des changements suivants) ; l'ancienne clé de lecture
  // n'a plus d'usage. Le fichier est écrit : la version publiée est notée d'abord, quoi qu'il arrive ensuite (carnet
  // verrouillé entre-temps, écriture des secrets qui échoue). Une panne de cette tenue de compte n'est jamais dite
  // « Rien n'a été publié » : « Version N publiée, mais… ».
  const { config, parts, moved } = adminPending;
  closePublish();
  let localFail = false;
  const next = await adminQueue(async () => {
    const now2 = await adminGet();
    if (!now2) return null;
    const out = { ...now2, lastPublished: version, lastPublishedAt: now, keys: mergePublishedKeys(now2.keys, keys),
      publishedConfig: publishedParts(now2.publishedConfig, config, parts), fileName: writtenName || REDACTION_FILE_NAME };
    // Nouvel emplacement après un partage déjà fait : l'équipe est reliée à l'ancien fichier (rappel jusqu'à la copie du
    // message). Nouveau code d'invitation (changé, ou nouveaux droits) : il vaut maintenant, à envoyer à toute l'équipe.
    if (moved && Number(now2.lastPublished) > 0) out.fileMoved = true;
    if (now2.newCode || now2.inviteChanged) out.newCode = { shared: true, kind: (now2.newCode && now2.newCode.kind) || "read" };
    delete out.fresh;
    delete out.needsTake;
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: out });
    try {
      const cur = await secretsOf(now2);
      // Code d'invitation publié (pas changé de nouveau entre-temps) : l'ancienne clé de lecture n'a plus d'usage.
      if (!cur || cur.readKey === pubReadKey) delete out.inviteChanged;
      if (cur) {
        const s2 = { ...cur };
        if (cur.readKey === pubReadKey) delete s2.prevReadKey;
        if (carnet) {
          const dated = new Map(carnet.people.map((x) => [x.id, x.revAt]));
          const people = cur.book.people.map((x) => (dated.has(x.id) && carnet.revs[x.id] === (Number(x.rev) || 0) ? { ...x, revAt: dated.get(x.id) } : x));
          s2.book = { ...cur.book, people };
          s2.bookPublished = carnet.revs;
          out.bookChanges = bookChanges({ people, published: carnet.revs });
        }
        await Carnet.adminSet(s2);
        if (carnet && book && book.myPub === now2.myPub) { book.people = s2.book.people; book.published = carnet.revs; book.known = JSON.stringify(s2.book); }
      }
      await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: out });
    } catch (err) {
      // La version publiée est notée (plus haut) ; le reste (secrets, compte des changements) n'a pas suivi.
      if (!lockedError(err)) { console.error("Page Rédaction (après la publication) :", err); localFail = true; }
      return (await adminGet()) || null;
    }
    return out;
  }).catch((err) => { console.error("Page Rédaction (après la publication) :", err); localFail = true; return null; });
  if (!Carnet.isUnlocked()) { onCarnetLocked(t("admin.lock.published", { n: version })); return; }
  if (localFail) adminSay(msg, t("admin.pub.doneButLocal", { n: version }), "err");
  if (!next) return;
  await renderAdmins(next);
  await renderParts();
  // « À transmettre à l'équipe » : après le premier partage, un nouveau code, un fichier déplacé ou téléchargé. Un partage
  // ordinaire n'a rien à envoyer : l'équipe reçoit la nouvelle version d'elle-même (le message reste dans Équipe).
  const tell = !(Number(admin.lastPublished) > 0) || Boolean(next.newCode) || Boolean(next.fileMoved) || target === "download" || !next.teamPlace;
  if (!localFail) adminSay(msg, t(tell ? "admin.pub.done" : "admin.pub.doneRoutine", { n: version }), "ok");
  if (tell) await showDone(next, { downloaded: target === "download" });
  else $("pubDone").hidden = true;
  if (pageMode === "guide") { await guideStep("team"); return; } // le guide passe à Équipe
  $("publishBtn").focus();
}

// Premier partage dans un dossier qui a déjà un fichier de ce nom (non vide) : il n'est jamais remplacé. Le fichier de
// cette rédaction : le reprendre d'abord (mes changements s'y ajoutent) ; celui d'une autre rédaction, ou un autre
// fichier : un autre nom, créé dans le même dossier (pubNameBox), ou un autre dossier (Partager de nouveau).
async function existsAtFirst({ text, name }) {
  const admin = await adminGet();
  const read = redactionRead(text);
  const msg = pubMsg();
  if (read.ok && admin && read.payload.newsroom.id === admin.newsroom.id && pageMode === "admin") {
    holdError(msg, t("admin.pub.existsMine", { name: read.payload.newsroom.name || admin.newsroom.name, n: read.payload.version }));
    await RedactionFile.keepExisting(); // c'est le fichier de la rédaction : il le reste pour la suite
    conflictText = text;
    $("pubTakeNewerLine").hidden = false;
    return;
  }
  // Même nom de rédaction, autre rédaction : sans doute la sienne, déjà partagée par un autre admin (« Lancer le partage »
  // choisi au lieu de « Rejoindre les admins ») ; le dire.
  const same = read.ok && admin && String(read.payload.newsroom.name || "").trim().toLowerCase() === String(admin.newsroom.name || "").trim().toLowerCase();
  holdError(msg, !read.ok ? t("admin.pub.existsForeign", { file: name })
    : t(same ? "admin.pub.existsSameName" : "admin.pub.existsOther", { file: name, name: read.payload.newsroom.name || "?" }));
  const slug = String((admin && admin.newsroom.name) || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  $("pubNameIn").value = `tabulapix-${slug || "redaction-2"}.tabulapix`;
  if (pageMode === "guide") guideBorrow($("pubNameBox"), $("gNameSlot"));
  $("pubNameBox").hidden = false;
  $("pubNameIn").focus();
  $("pubNameIn").select();
}
$("pubNameBox").addEventListener("submit", (e) => {
  e.preventDefault();
  adminRun(pubMsg(), "admin.pub.error", async () => {
    let name = $("pubNameIn").value.trim().replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120);
    if (!name || name === ".tabulapix") { adminSay(pubMsg(), t("admin.pub.nameBad"), "err"); $("pubNameIn").focus(); return; }
    if (!/\.tabulapix$/i.test(name)) name += ".tabulapix";
    const r = await RedactionFile.saveIn(name);
    if (r && r.exists) { await existsAtFirst(r.exists); return; }
    if (!r) { adminSay(pubMsg(), t("admin.pub.notSaved"), "err"); return; }
    $("pubNameBox").hidden = true;
    await confirmPublish({ picked: r });
  });
});
$("pubNameCancel").addEventListener("click", () => { $("pubNameBox").hidden = true; pubMsg().textContent = ""; });

// Premier partage dans un dossier qui semble personnel : « Choisir un autre dossier » (le sélecteur, de nouveau), ou
// « Continuer quand même » (le fichier est créé dans ce dossier, avec les mêmes règles).
function showPersonal() {
  pubMsg().textContent = "";
  if (pageMode === "guide") guideBorrow($("pubPersonal"), $("gNameSlot"));
  $("pubPersonal").hidden = false;
  focusLater($("pubPersonalOther"));
}
$("pubPersonalOther").addEventListener("click", () => adminRun(pubMsg(), "admin.pub.error", () => confirmPublish()));
$("pubPersonalGo").addEventListener("click", () => adminRun(pubMsg(), "admin.pub.error", async () => {
  $("pubPersonal").hidden = true;
  const r = await RedactionFile.saveIn(REDACTION_FILE_NAME);
  if (r && r.exists) { await existsAtFirst(r.exists); return; }
  if (!r) { adminSay(pubMsg(), t("admin.pub.notSaved"), "err"); return; }
  await confirmPublish({ picked: r });
}));

// Message pour l'équipe, en lignes numérotées : la rédaction et la version, les Options, le code d'invitation, le
// fichier et son emplacement (redactionAdmin.teamPlace ; sans lui, « le dossier partagé de la rédaction »). null si le
// code n'est pas connu ici (nouvel admin) ou rien n'est publié.
async function teamMessage(admin) {
  if (!admin || !(Number(admin.lastPublished) > 0)) return null;
  const sec = await secretsOf(admin);
  if (!sec || !sec.readKey) return null;
  return teamMessageWith(admin, await inviteOf(admin, sec));
}
function teamMessageWith(admin, code) {
  const file = admin.fileName || REDACTION_FILE_NAME, place = String(admin.teamPlace || "").trim();
  // Nouveau code ou fichier déplacé : une ligne dit d'abord ce que chaque personne déjà reliée doit refaire.
  const nc = admin.newCode && admin.newCode.shared ? admin.newCode : null;
  const again = nc ? [t(nc.kind === "key" ? "admin.done.newKey" : "admin.done.newCode")] : admin.fileMoved ? [t("admin.done.moved")] : [];
  return [t("admin.done.head", { name: admin.newsroom.name, n: admin.lastPublished }), ...again, t("admin.done.step1"), t("admin.done.step2"),
    code, place ? t("admin.done.step3", { file, place }) : t("admin.done.step3Shared", { file })].join("\n");
}
// Rappel qui reste (Partage) tant que le message n'a pas été copié : nouveau code d'invitation (chaque personne doit le
// coller), ou fichier déplacé (chaque personne doit le choisir de nouveau). Avant le partage, il dit d'abord de partager.
function renderTeamNotice(admin) {
  const nc = admin.newCode, key = nc ? (nc.shared ? "admin.notice.newCode" : "admin.notice.newCodeWait") : admin.fileMoved ? "admin.notice.moved" : "";
  $("teamNotice").hidden = !key;
  if (key) $("teamNotice").textContent = t(key);
  if (key && key !== "admin.notice.newCodeWait" && $("pubDone").hidden && readKnown) showDone(admin).catch(() => {});
}
// Message pour l'équipe, permanent (Équipe) : le code d'invitation et le message à jour (code, nom du fichier,
// emplacement) ; avant le premier partage, une ligne dit qu'il sera prêt après. sec null : code inconnu ici.
async function renderTeam(admin, sec) {
  const code = admin && sec && sec.readKey ? await inviteOf(admin, sec) : "";
  $("inviteCode").textContent = code;
  const text = code && Number(admin.lastPublished) > 0 ? teamMessageWith(admin, code) : "";
  if (text) showMessage($("teamText"), text); else $("teamText").replaceChildren();
  $("teamText").hidden = !text;
  $("teamActs").hidden = !text;
  $("teamHelp").hidden = !text;
  $("teamNotYet").hidden = Boolean(text) || !code;
}
function clearTeam() {
  $("inviteCode").textContent = "";
  $("teamText").replaceChildren();
  for (const id of ["teamText", "teamActs", "teamHelp", "teamNotYet"]) $(id).hidden = true;
}
// « À transmettre à l'équipe », après une publication : le message ; l'emplacement demandé une fois s'il manque ; un
// fichier téléchargé se dit à l'admin seul (à déposer), jamais dans le message.
let doneDownloaded = false;
async function showDone(admin, { downloaded = doneDownloaded } = {}) {
  const text = await teamMessage(admin);
  if (!text) return;
  doneDownloaded = downloaded;
  showMessage($("pubDoneText"), text);
  $("pubDoneFile").hidden = !downloaded;
  // Emplacement demandé une fois ; de nouveau quand le fichier a changé de place (l'ancien est prérempli).
  $("placeAsk").hidden = Boolean(admin.teamPlace) && !admin.fileMoved;
  if (admin.fileMoved && document.activeElement !== $("placeAskIn")) $("placeAskIn").value = admin.teamPlace || "";
  $("pubDoneMsg").textContent = "";
  $("pubDone").hidden = false;
  renderSteps(admin); // « Copier le message » est maintenant juste au-dessus
}
// Le message tel qu'il sera copié, ligne à ligne ; la ligne du code d'invitation en caractères à chasse fixe, coupée
// n'importe où (jamais à son tiret, qui ferait croire à deux morceaux).
function showMessage(el, text) {
  el.replaceChildren(...String(text).split("\n").flatMap((line, i) => {
    const span = document.createElement("span");
    span.textContent = line;
    if (line.startsWith(REDACTION_INVITE_PREFIX)) span.className = "adm-done-code";
    return i ? ["\n", span] : [span];
  }));
}
// Copie le message pour l'équipe (bouton de « À transmettre à l'équipe », ou étape « Inviter l'équipe »).
async function copyTeamMessage(msgEl) {
  const admin = await adminGet();
  const text = await teamMessage(admin);
  if (!text) return;
  const ok = await copyText(text, { timeout: 1000 });
  adminSay(msgEl, t(ok ? "admin.done.copied" : "admin.done.copyFail"), ok ? "ok" : "err");
  if (ok) { markStep("invite"); await teamToldAll(); } // le message contient le code d'invitation
}
// Message copié après un nouveau code partagé ou un fichier déplacé : le rappel s'en va.
async function teamToldAll() {
  const next = await adminUpdate((cur) => {
    if (!(cur.newCode && cur.newCode.shared) && !cur.fileMoved) return null;
    const out = { ...cur };
    if (out.newCode && out.newCode.shared) delete out.newCode;
    delete out.fileMoved;
    return out;
  });
  if (next) { renderEdition(next); if (!$("pubDone").hidden) await showDone(next); if (readKnown) await renderTeam(next, await secretsOf(next)); }
}
$("pubDoneCopy").addEventListener("click", () => copyTeamMessage($("pubDoneMsg")));
$("teamCopy").addEventListener("click", () => copyTeamMessage($("inviteMsg")));

// Emplacement pour l'équipe (rien de secret) : demandé une fois après la première publication, modifiable dans Clé et
// équipe ; le message suit.
const PLACE_MAX = 200;
async function savePlace(value, msgEl) {
  const place = String(value || "").replace(/\s+/g, " ").trim().slice(0, PLACE_MAX);
  const next = await adminUpdate((cur) => {
    const out = { ...cur };
    if (place) out.teamPlace = place; else delete out.teamPlace;
    return out;
  });
  if (!next) return;
  $("placeIn").value = next.teamPlace || "";
  if (!$("pubDone").hidden) await showDone(next);
  if (readKnown) await renderTeam(next, await secretsOf(next));
  if (msgEl) adminSay(msgEl, t("admin.place.saved"), "ok");
}
$("placeAsk").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!$("placeAskIn").value.trim()) { $("placeAskIn").focus(); return; }
  adminRun($("pubDoneMsg"), "admin.err.generic", async () => { await savePlace($("placeAskIn").value, $("pubDoneMsg")); $("pubDoneCopy").focus(); });
});
$("placeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  adminRun($("placeMsg"), "admin.err.generic", () => savePlace($("placeIn").value, $("placeMsg")));
});

$("publishBtn").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", startPublish));
$("publishBox").addEventListener("submit", (e) => { e.preventDefault(); adminRun($("pubMsg"), "admin.pub.error", confirmPublish); });
$("publishCancel").addEventListener("click", () => { closePublish(); $("pubMsg").textContent = ""; $("publishBtn").focus(); });
$("publishBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("publishCancel").click(); } });
// Fichier en place introuvable, refusé ou d'une autre rédaction : choisir un nouvel emplacement (le suivant oublié).
// L'équipe reste reliée à l'ancien fichier : le partage suivant le dit (fileMoved), jusqu'à la copie du message.
$("pubElsewhere").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", async () => {
  await RedactionFile.forget("write");
  await startPublish({ moved: true });
}));
// Réessayer : la même lecture, dans ce clic (l'autorisation de Chrome est redemandée au besoin).
$("pubRetry").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", () => startPublish()));
// Choisir de nouveau le fichier : le fichier de la rédaction, là où il est maintenant (vérifié, puis réécrit) ; rien
// d'autre n'est oublié. Choisi après « introuvable » ou « pas le bon fichier » : l'équipe aura à le choisir aussi.
$("pubRepick").addEventListener("click", () => adminRun($("pubMsg"), "admin.pub.error", async () => {
  const moved = ["missing", "offline", "foreign", "newsroom", "unreadable"].includes(pubFixReason);
  const admin = await adminGet();
  const parts = checkedParts();
  if (!admin || !parts.length) return;
  closePublish();
  clearPubLines();
  adminPending = { config: shareConfigOf(admin, await buildConfigExport(parts.filter((x) => x !== "carnet"))), parts, manual: true, moved };
  $("publishBox").hidden = false;
  showPublishBtn();
  await pickInPlace();
  if (adminPending && !adminPending.inPlace && $("pubMsg").textContent === "") closePublish(); // sélecteur annulé
}));
// Version plus récente en place : la reprendre, depuis le texte déjà lu.
$("pubTakeNewer").addEventListener("click", () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  const text = conflictText;
  if (!text) return;
  $("pubMsg").textContent = "";
  clearPubLines();
  await startTake(text, { thenShare: true });
}));

/* ---------- Admins : mon code, ajouter, retirer ---------- */
const ADMIN_CODE_PREFIX = "TabulaPix-admin:1";
const ADMIN_LABEL_MAX = 80;
const myCodeOf = (admin) => {
  const mine = admin.keys.find((k) => k.pub === admin.myPub);
  return `${ADMIN_CODE_PREFIX}:${admin.myPub}:${encodeURIComponent((mine && mine.label) || "Admin")}`;
};
// Mon code d'admin à l'écran : le nom en clair (« Zoé Laurentin », pas « Zo%C3%A9%20Laurentin ») ; « Copier » prend le
// code encodé, gardé dans data-code (c'est lui que lit « Ajouter un admin »).
function showAdminCode(el, admin) {
  const mine = admin.keys.find((k) => k.pub === admin.myPub);
  el.dataset.code = myCodeOf(admin);
  el.textContent = `${ADMIN_CODE_PREFIX}:${admin.myPub}:${(mine && mine.label) || "Admin"}`;
}

// Code d'un autre admin, lu sans confiance : { pub, label } ou null (clé publique Ed25519 de 32 octets exigée).
async function readAdminCode(text) {
  // Forme actuelle « TabulaPix-admin:1:… », et l'ancienne « tabulapix-admin:… » (codes déjà envoyés), casse ignorée
  // dans le préfixe seulement.
  const m = /^tabulapix-admin:(?:1:)?([A-Za-z0-9+/]{43}=):(.*)$/i.exec(String(text || "").trim());
  if (!m || !(await redactionImportPub(m[1]))) return null;
  let label;
  try { label = decodeURIComponent(m[2]); } catch (_) { return null; }
  return { pub: m[1], label: label.replace(/\s+/g, " ").trim().slice(0, ADMIN_LABEL_MAX) || "Admin" };
}

// Retrait pas encore publié (annulable) : revoking, ou, pour un retrait noté avant ce marqueur, daté d'après la
// dernière publication.
const revokePending = (k, admin) => Boolean(k.revokedAt) && (k.revoking === true || k.revokedAt > (Number(admin.lastPublishedAt) || 0));
// Liste des admins de la chaîne : nom, état ; « Retirer » (avec confirmation)
// sauf pour sa clé, « Annuler le retrait » tant que le retrait n'est pas publié.
async function renderAdmins(admin) {
  // Chaîne changée (retrait, reprise) : le code d'invitation suit sa clé d'ancrage.
  if (pageMode === "admin" && readKnown && !$("inviteHave").hidden) {
    try { const sec = await secretsOf(admin); if (sec && sec.readKey) await renderTeam(admin, sec); } catch (_) { /* carnet verrouillé : la page suit */ }
  }
  const items = await Promise.all(admin.keys.map(async (k) => {
    const li = document.createElement("li");
    li.dataset.pub = k.pub;
    const label = k.label || "Admin";
    const name = document.createElement("strong");
    name.textContent = label;
    const state = document.createElement("span");
    state.className = "help small";
    const undoable = revokePending(k, admin);
    if (k.pub === admin.myPub) state.textContent = t("admin.admins.me");
    else if (k.revokedAt) state.textContent = undoable ? t("admin.admins.revoking") : t("admin.admins.revoked", { date: formatDay(k.revokedAt) });
    else if (k.pending) state.textContent = t("admin.admins.pending");
    li.append(name, " ", state);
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
      const open = action("adm-revoke", t("admin.admins.revoke"), t("admin.admins.revokeAria", { label }), () => askRevoke(li, k, label, open));
    } else if (k.pub !== admin.myPub && undoable) {
      action("adm-unrevoke", t("admin.admins.unrevoke"), t("admin.admins.unrevokeAria", { label }), () => adminRun($("adminMsg"), "admin.err.generic", () => unrevokeAdmin(k.pub)));
    }
    return li;
  }));
  $("adminList").replaceChildren(...items);
}

// Confirmation d'un retrait, dans la ligne : le nom de la personne.
function askRevoke(li, k, label, opener) {
  const had = li.querySelector(".adm-confirm");
  if (had) { had.querySelector("button").focus(); return; }
  const box = document.createElement("div");
  box.className = "adm-sub pix-box adm-confirm";
  box.setAttribute("role", "group");
  const text = document.createElement("p");
  text.className = "adm-confirm-text";
  text.textContent = t("admin.admins.revokeAsk", { label });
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

// « Ajouter un admin… » : le champ du code s'ouvre sous la liste.
function closeAddAdmin() { $("addAdminForm").reset(); $("addAdminForm").hidden = true; $("addAdminOpen").setAttribute("aria-expanded", "false"); }
$("addAdminOpen").addEventListener("click", () => {
  if (!$("addAdminForm").hidden) { closeAddAdmin(); return; }
  $("addAdminForm").hidden = false; $("addAdminOpen").setAttribute("aria-expanded", "true"); $("addAdminCode").focus();
});
$("addAdminCancel").addEventListener("click", () => { closeAddAdmin(); $("adminMsg").textContent = ""; $("addAdminOpen").focus(); });
$("addAdminForm").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("addAdminCancel").click(); } });
// Clé ajoutée : en attente, endossée par la clé de cet ordinateur à la publication suivante (publishKeys).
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
    closeAddAdmin();
    await renderAdmins(next);
    renderEdition(next); // un changement à publier
    adminSay(msg, t("admin.admins.added", { label: code.label }), "ok");
    $("addAdminOpen").focus();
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
  renderEdition(next); // un changement à publier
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
  renderEdition(next);
  adminSay($("adminMsg"), t("admin.admins.unrevoked", { label }), "ok");
  const again = $("adminList").querySelector(`li[data-pub="${pub}"] .adm-revoke`);
  if (again) again.focus();
}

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
// book : null (fermé) ou { myPub, known (JSON du carnet de la rédaction tel que la page l'a lu ou écrit en dernier),
// people, dismissed, published (bookPublished des secrets) }. Ouvert avec la page (carnet personnel déverrouillé). Les
// modifications changent book tout de suite, puis les secrets sont réécrits (persistBook) dans la file des écritures.
let book = null;
let bookSort = { key: null, dir: 1 };
let askTask = null; // phrase demandée (code chiffré, export de carnet) : la suite à lancer
let mineCache = null; // fiches du carnet personnel proposées à la copie
const BOOK_FROM = ["code", "vcf", "file", "mine", "published", "typed"];

const bookData = (b) => ({ people: b.people, ...(b.dismissed.length ? { dismissed: b.dismissed } : {}) });
function openBook(admin, sec) {
  const d = sec.book && typeof sec.book === "object" ? sec.book : {};
  const pub = sec.bookPublished;
  book = {
    myPub: admin.myPub, known: JSON.stringify(sec.book),
    people: Array.isArray(d.people) ? d.people.filter((p) => p && typeof p.id === "string") : [],
    dismissed: Array.isArray(d.dismissed) ? d.dismissed.filter((x) => typeof x === "string") : [],
    published: pub && typeof pub === "object" && !Array.isArray(pub) ? pub : null,
  };
}
// Révisions des fiches publiées : { rid: rev }.
const revsOf = (people) => Object.fromEntries(people.map((p) => [p.id, Number(p.rev) || 0]));
// Fiches ajoutées, modifiées (rev différente) et retirées depuis la dernière version publiée ou reprise (b.published ;
// rien de publié encore : tout est ajouté).
function bookChanges(b) {
  const pub = b.published || {};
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
  $("bookOpenView").hidden = true;
  $("bookStaleMsg").textContent = "";
  clearUndo();
  if ($("bookMsg").querySelector(".adm-undo")) $("bookMsg").textContent = "";
}

// Secrets réécrits à partir de book tel qu'il est au moment de l'écriture. Carnet de la rédaction changé ailleurs
// (autre onglet) depuis que la page l'a lu : rien n'est écrit, la version enregistrée est rouverte, et la page le dit.
// Carnet personnel relu entre-temps (carnetChanged) : l'écriture attend la relecture ; carnet de la rédaction rouvert
// par elle sans cette modification : elle le dit aussi. Carnet verrouillé : rien n'est écrit, la page revient à la boîte.
const bookUnsaved = (b) => JSON.stringify(bookData(b)) !== b.known;
const sayBookStale = () => adminSay($("bookStaleMsg"), t("admin.book.stale"), "err");
function persistBook() {
  const b = book;
  if (!b) return Promise.resolve();
  return adminQueue(async () => {
    if (rereadDone) await rereadDone;
    if (book !== b) { if (book && bookUnsaved(b)) sayBookStale(); return; }
    const cur = await adminGet();
    const sec = await secretsOf(cur);
    if (!sec || JSON.stringify(sec.book) !== b.known) {
      closeBook();
      if (sec) { openBook(cur, sec); renderBookView(cur); }
      sayBookStale();
      return;
    }
    const data = bookData(b);
    await Carnet.adminSet({ ...sec, book: data });
    b.known = JSON.stringify(data);
    const next = { ...cur, bookChanges: bookChanges(b) }; // un compte seulement, pas les fiches
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: next });
    renderParts().catch(() => {}); // première fiche : la partie Carnet apparaît
  }).catch((e) => {
    if (lockedError(e)) { onCarnetLocked(t("admin.lock.midway")); return; }
    console.error("Page Rédaction :", e);
    bookSay(t("admin.book.saveFailed"), "err");
  });
}

function renderBookView(admin) {
  const open = Boolean(book) && book.myPub === admin.myPub;
  if (book && !open) closeBook();
  $("bookOpenView").hidden = !open;
  if (open) renderBook();
}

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
async function addEntries(list, from, msgEl = $("collectMsg")) {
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
  const text = (added ? "✓ " + tn("admin.book.added", added, { n: added }) : t("admin.book.addedNone")) + (rest.length ? " (" + rest.join(", ") + ")" : "") + ".";
  adminSay(msgEl, text, added ? "ok" : "info");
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
    if (!pass) { adminSay(msg, t("admin.book.passEmpty"), "err"); $("askPass").focus(); return; }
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

// « Importer… » : un petit menu (fichiers, depuis mon carnet, tout mon carnet). Flèches haut et bas, Échap le ferme
// (le focus revient au bouton), un clic ailleurs aussi ; un choix le ferme avant de s'ouvrir.
const importItems = () => [...$("importMenu").querySelectorAll("button")];
function closeImportMenu(focus = false) {
  if ($("importMenu").hidden) return;
  $("importMenu").hidden = true;
  $("importBtn").setAttribute("aria-expanded", "false");
  if (focus) $("importBtn").focus();
}
$("importBtn").addEventListener("click", () => {
  if (!$("importMenu").hidden) { closeImportMenu(); return; }
  $("importMenu").hidden = false;
  $("importBtn").setAttribute("aria-expanded", "true");
  importItems()[0].focus();
});
$("importMenu").addEventListener("click", (e) => { if (e.target.closest("button")) closeImportMenu(); });
$("importMenu").addEventListener("keydown", (e) => {
  const items = importItems(), i = items.indexOf(document.activeElement);
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeImportMenu(true); return; }
  if (e.key === "Tab") { closeImportMenu(); return; }
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  items[(to + items.length) % items.length].focus();
});
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".adm-menu-wrap")) closeImportMenu(); });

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

// Importer depuis mon carnet : il est ouvert avec la page ; ses fiches personnelles (jamais celles de la rédaction),
// une liste à cases avec « Tout sélectionner » (« Tout mon carnet » : la même liste, tout coché). Les notes
// personnelles ne partent pas, sauf « Inclure mes notes » coché (une ligne dit alors que toute l'équipe les lira).
const minePeople = () => Carnet.list().filter((p) => !p.redaction);
const mineEntry = (p, notes) => {
  const { origin: _o, ...x } = p;
  if (!notes) delete x.notes;
  return x;
};
for (const [box, warn] of [["mineNotes", "mineNotesWarn"], ["gBookNotes", "gBookNotesWarn"]]) {
  $(box).addEventListener("change", () => { $(warn).hidden = !$(box).checked; });
}
$("mineBtn").addEventListener("click", () => adminRun($("collectMsg"), "admin.err.generic", async () => {
  if (!book) return;
  $("collectMsg").textContent = "";
  closeAsk();
  showMine();
}));
$("mineAllBtn").addEventListener("click", () => adminRun($("collectMsg"), "admin.err.generic", async () => {
  if (!book) return;
  $("collectMsg").textContent = "";
  closeAsk();
  showMine({ all: true });
}));
function showMine({ all = false } = {}) {
  const list = minePeople();
  if (!list.length) { adminSay($("collectMsg"), t("admin.book.mineEmpty"), "info"); return; }
  mineCache = list;
  $("mineList").replaceChildren(...list.map((p, i) => {
    const row = document.createElement("label");
    row.className = "import-part";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = String(i);
    box.checked = all;
    const place = (Array.isArray(p.places) && p.places[0] && (p.places[0].city || p.places[0].country)) || "";
    row.append(box, " ", [p.firstName, p.lastName].filter(Boolean).join(" ") + (place ? " · " + place : ""));
    return row;
  }));
  $("askPassBox").hidden = true;
  $("mineSelAll").checked = all;
  $("mineSelAll").indeterminate = false;
  $("mineNotes").checked = false;
  $("mineNotesWarn").hidden = true;
  $("mineBox").hidden = false;
  if (all) focusLater($("mineGo")); else $("mineSelAll").focus(); // un bouton : une fois les boutons réactivés
}
function closeMine() { mineCache = null; $("mineList").replaceChildren(); $("mineBox").hidden = true; $("mineNotes").checked = false; $("mineNotesWarn").hidden = true; }
// « Tout sélectionner » coche ou décoche toute la liste ; il suit les cases cochées une à une.
$("mineSelAll").addEventListener("change", () => {
  for (const b of $("mineList").querySelectorAll("input")) b.checked = $("mineSelAll").checked;
});
$("mineList").addEventListener("change", () => {
  const boxes = [...$("mineList").querySelectorAll("input")], on = boxes.filter((b) => b.checked).length;
  $("mineSelAll").checked = on > 0 && on === boxes.length;
  $("mineSelAll").indeterminate = on > 0 && on < boxes.length;
});
$("mineBox").addEventListener("submit", (e) => {
  e.preventDefault();
  adminRun($("collectMsg"), "admin.err.generic", async () => {
    if (!book || !mineCache) return;
    const picked = [...$("mineList").querySelectorAll("input:checked")].map((b) => mineCache[Number(b.value)]).filter(Boolean);
    if (!picked.length) { adminSay($("collectMsg"), t("admin.book.mineNothing"), "err"); return; }
    const notes = $("mineNotes").checked;
    closeMine();
    await addEntries(picked.map((p) => mineEntry(p, notes)), "mine");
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
  if (f === "places") return (Array.isArray(p.places) ? p.places : []).map(placeText).join(punct(";"));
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
  const hit = document.createElement("label"); // cible de 24 px autour de la case
  hit.className = "adm-hit";
  hit.append(box);
  sel.append(hit);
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
  $("bookCount").textContent = !n ? "" : shown !== null ? t("admin.book.countFiltered", { shown, n }) : tn("admin.config.count.carnet", n, { n });
  $("bookCount").hidden = !n;
  $("bookNone").hidden = Boolean(n); // carnet vide : quoi faire, au lieu de « 0 fiche »
  syncDelete();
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
  syncDelete();
}
// « Supprimer la sélection » n'apparaît qu'avec au moins une fiche cochée.
function syncDelete() { $("bookDelete").hidden = !$("bookTable").tBodies[0].querySelector(".row-sel:checked"); }
$("bookTable").tBodies[0].addEventListener("change", (e) => { if (e.target.classList && e.target.classList.contains("row-sel")) syncDelete(); });
$("bookFilter").addEventListener("input", applyFilter);
$("bookTable").tHead.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-sort]");
  if (!b || !book) return;
  bookSort = { key: b.dataset.sort, dir: bookSort.key === b.dataset.sort ? -bookSort.dir : 1 };
  renderBook();
});
$("bookSelAll").addEventListener("change", () => {
  for (const tr of entryRows()) if (!tr.hidden) tr.querySelector(".row-sel").checked = $("bookSelAll").checked;
  syncDelete();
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

// Partie Carnet d'une publication : { people: [{ id, rev, revAt, … }] } (sans la provenance), scellé par la clé de
// lecture (enveloppe v3, iv neuf). Une fiche dont la rev a changé depuis la publication précédente (ou jamais publiée)
// reçoit revAt = la date de cette publication ; les autres gardent la leur. Rend { env, people, revs }.
async function publishCarnet(sec, publishedAt) {
  const snap = book && book.myPub === sec.pub ? book.people : (sec.book && Array.isArray(sec.book.people) ? sec.book.people : []);
  const before = sec.bookPublished && typeof sec.bookPublished === "object" ? sec.bookPublished : {};
  const people = snap.map(({ from: _f, ...p }) => {
    const rev = Number(p.rev) || 0;
    return before[p.id] === rev && Number.isFinite(p.revAt) ? p : { ...p, revAt: publishedAt };
  });
  const readKey = fromB64url(sec.readKey);
  try {
    return { env: await redactionSealBook({ people }, readKey), people, revs: revsOf(people) };
  } finally { readKey.fill(0); }
}

/* ---------- Reprendre depuis le fichier publié ---------- */
// « Reprendre la dernière version… » se tait pour l'admin seul qui a déjà partagé d'ici : personne d'autre ne peut avoir
// partagé plus récent (une version plus récente trouvée en partageant propose de toute façon « Reprendre cette version »).
let takeLineQuiet = false;
// Un admin retiré mais pas encore partagé (annulable) peut encore partager ; un admin ajouté pas encore partagé, non.
const soleAdminPublished = (admin) => published(admin) && admin.keys.filter((k) => !k.pending && (!k.revokedAt || revokePending(k, admin))).length <= 1;
let takeFile = null; // { payload, data? } : fichier vérifié (data : son carnet, ouvert avec la clé de ce poste), en attente de la confirmation

function closeTake() {
  takeFile = null;
  $("takeBox").reset();
  $("takeBox").hidden = true;
  $("takePlan").replaceChildren();
  $("takeNewer").hidden = true;
  $("joinTake").hidden = false;
  $("takeLine").hidden = takeLineQuiet && !needsTake();
  showPublishBtn();
}

/* ---------- Configuration reprise sur cet ordinateur ----------
   Reprendre (et Repartir) applique ici la configuration du fichier, par le même chemin que l'iconographe
   (redactionPlan, redaction-apply.js) : fusion à trois points depuis la dernière version partagée ou reprise d'ici
   (redactionAdmin.publishedConfig), ou, la première fois, sans base (un élément touché ici qui diffère est un conflit).
   L'état d'affichage personnel ne change jamais ; un conflit décoché garde la version d'ici, qui partira au prochain
   partage. Réglages : personnels, décochés par défaut ; non repris, ceux d'ici sont notés (settingsMine) pour que le
   partage suivant garde ceux de l'équipe tant qu'ils ne sont pas modifiés ici (shareSettings). */
const fileParts = (config) => {
  const contains = Array.isArray(config.contains) ? config.contains : null;
  return EXPORT_PARTS.filter((part) => (!contains || contains.includes(part)) && part in config);
};
async function takePlanOf(config, { base, take = {}, settings = false }) {
  const current = await chrome.storage.local.get(null);
  const local = await buildConfigExport(EXPORT_PARTS);
  const all = fileParts(config);
  const parts = all.filter((part) => part !== "settings" || settings);
  const plan = await redactionPlan({ current, local, base: base || {}, next: config, parts, take, options: redactionObj(current[OPTIONS_KEY]) });
  return { ...plan, local, all };
}
// Réglages partagés : ceux de l'équipe pour chaque réglage pas modifié ici depuis la reprise (settingsMine), sinon ceux d'ici.
function shareSettings(admin, local) {
  const mine = admin && admin.settingsMine, team = admin && admin.publishedConfig && admin.publishedConfig.settings;
  if (!redactionIsObj(mine) || !redactionIsObj(team) || !redactionIsObj(local)) return local;
  const out = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(team)])) {
    const v = redactionStable(local[k]) === redactionStable(mine[k]) ? team[k] : local[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}
const shareConfigOf = (admin, c) => (c && c.settings ? { ...c, settings: shareSettings(admin, c.settings) } : c);

// Ce que la reprise change ici : une ligne par partie, la case des Réglages (décochée), les conflits (une case chacun,
// décochée : la version d'ici reste), la ligne des fiches. Un clic sur une case recalcule (rien n'est écrit).
function renderPlan(box, plan, config, { carnet = false } = {}) {
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
  const prevSettings = box.querySelector("input[data-role=settings]");
  const settingsOn = Boolean(prevSettings && prevSettings.checked);
  const rows = [];
  for (const part of plan.all) {
    if (part === "settings") continue;
    const text = part === "folders" ? redactionFolderEffectText(plan.effect.folders)
      : redactionCountText(part, plan.local[part] || [], plan.result[part] || []);
    if (!text || text === t("redaction.apply.none")) continue;
    const li = el("li");
    li.append(el("strong", "", t("redaction.apply.part." + part)), " ", text);
    rows.push(li);
  }
  if (carnet) { const li = el("li"); li.append(el("strong", "", t("admin.book.title")), " ", t("redaction.apply.carnet")); rows.push(li); }
  const out = [el("p", "adm-sub-title", t("admin.take.here"))];
  if (rows.length) { const ul = el("ul", "adm-summary"); ul.append(...rows); out.push(ul); } else out.push(el("p", "help small", t("admin.take.nothingHere")));
  if (plan.all.includes("settings")) {
    const diff = redactionCountText("settings", plan.local.settings, redactionObj(config).settings);
    if (diff !== t("redaction.apply.none") || settingsOn) {
      const box2 = el("input"); box2.type = "checkbox"; box2.dataset.role = "settings"; box2.checked = settingsOn;
      out.push(redactionRowAdmin(box2, t("redaction.apply.part.settings"), diff + " · " + t("admin.take.settingsHelp")));
    }
  }
  if (plan.conflicts.length) {
    const prev = new Set([...box.querySelectorAll("input[data-id]:checked")].map((b) => b.dataset.part + "\n" + b.dataset.id));
    out.push(el("p", "help", t("admin.take.conflicts")));
    for (const c of plan.conflicts) {
      const b = el("input"); b.type = "checkbox"; b.dataset.part = c.part; b.dataset.id = c.id; b.checked = prev.has(c.part + "\n" + c.id);
      out.push(redactionRowAdmin(b, redactionConflictName(c), t(c.kind === "removed" ? "admin.take.conflict.removed" : "admin.take.conflict.changed", { part: t("redaction.apply.part." + c.part) })));
    }
  }
  box.replaceChildren(...out);
}
// Choix faits dans la liste : conflits repris (take) et Réglages.
function planChoices(box) {
  const take = {};
  for (const b of box.querySelectorAll("input[data-id]:checked")) (take[b.dataset.part] = take[b.dataset.part] || new Set()).add(b.dataset.id);
  const s = box.querySelector("input[data-role=settings]");
  return { take, settings: Boolean(s && s.checked) };
}
function redactionRowAdmin(input, label, detail) {
  const row = document.createElement("label");
  row.className = "import-part";
  const text = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = label;
  const d = document.createElement("span");
  d.className = "help small";
  d.textContent = detail;
  text.append(name, " ", d);
  row.append(input, " ", text);
  return row;
}
// Écritures d'une reprise, à ajouter à redactionAdmin : base des partages suivants, réglages d'ici gardés ou non.
function takenAdminFields(out, plan, config, settingsTaken) {
  out.publishedConfig = publishedParts(null, config, plan.all);
  if (plan.all.includes("settings") && !settingsTaken) out.settingsMine = plan.local.settings;
  else delete out.settingsMine;
  delete out.needsTake;
  delete out.removedAt;
  return out;
}

// Fichier choisi (ou version plus récente lue par Partager…) : où figure la clé de ce poste (non retirée). Poste qui a
// déjà publié ou repris : signé par une clé qu'il connaît (ou endossée par elles), de la même rédaction. Première
// reprise (nouvel admin, clé restaurée, rien publié encore) : signé par une clé de sa propre chaîne, l'admin compare
// l'empreinte affichée. Une version plus ancienne que la dernière publiée d'ici, jamais.
// thenShare : lancé par Partager… (un autre admin a partagé entre-temps) ; la reprise faite, le partage continue avec
// le résumé de mes changements. Sans code à coller ni conflit, elle se fait d'elle-même.
async function startTake(text, { thenShare = false } = {}) {
  const msg = $("takeMsg");
  closeTake();
  closePublish();
  showRub("partage"); // la récupération se fait sous la ligne d'édition
  msg.textContent = "";
  const admin = await adminGet();
  if (!admin) return;
  // Retrait publié : définitif ; retrait pas encore publié (annulable) : la clé reste de confiance d'ici là.
  const known = (Number(admin.lastPublished) || 0) > 0;
  const gone = (k) => Boolean(k.revokedAt) && !revokePending(k, admin);
  const trust = known ? { newsroomId: admin.newsroom.id, keys: admin.keys.filter((k) => !gone(k)).map((k) => k.pub),
    revoked: admin.keys.filter(gone).map((k) => k.pub), lastVersion: 0 } : null;
  const read = redactionRead(text);
  const res = read.ok ? await redactionVerify(read.file, trust) : read;
  if (!res.ok) {
    const key = { newsroom: "admin.take.otherNewsroom", "unknown-key": "admin.take.unknownKey", newer: "admin.take.newer", foreign: "admin.take.foreign" }[res.reason] || "admin.take.bad";
    adminSay(msg, t(key), "err");
    return;
  }
  const p = res.payload;
  if (!res.keys.includes(admin.myPub)) {
    // Retirée par un autre admin (sa révocation est dans le fichier), ou absente d'une chaîne où ce poste a déjà partagé.
    const removed = p.keys.some((k) => k.pub === admin.myPub && k.revokedAt !== undefined && k.revokedAt !== null) || (known && p.newsroom.id === admin.newsroom.id);
    if (removed) {
      const next = await adminUpdate((cur) => ({ ...cur, removedAt: Date.now() }));
      if (next) renderEdition(next);
      adminSay(msg, t("admin.take.removed", { name: p.newsroom.name || admin.newsroom.name }), "err");
      return;
    }
    adminSay(msg, t("admin.take.notInChain"), "err");
    return;
  }
  if (p.newsroom.id !== admin.newsroom.id && (Number(admin.lastPublished) || 0) > 0) { adminSay(msg, t("admin.take.otherNewsroom"), "err"); return; }
  if (p.version < (Number(admin.lastPublished) || 0)) { adminSay(msg, t("admin.take.older", { n: admin.lastPublished }), "err"); return; }
  const info = await inPlaceFromText(text, { newsroom: p.newsroom });
  // Première reprise (aucune clé connue ici) : le code d'invitation est exigé, et le fichier n'est repris que s'il
  // vient de la clé du code ou d'un admin endossé en dessous (redactionVerify épinglé, à la confirmation).
  takeFile = { payload: p, keys: res.keys, file: read.file, firstTake: !known, thenShare, label: info.label };
  // Le nom, le libellé et la version viennent du fichier lui-même. Première récupération seulement : l'empreinte de la
  // clé qui signe, à comparer à celle d'un admin connu (la confiance vient aussi du code d'invitation exigé).
  const line = t("admin.take.info", { name: p.newsroom.name, n: p.version, label: info.label, date: formatDay(p.publishedAt) });
  if (takeFile.firstTake) {
    const fp = document.createElement("strong");
    fp.className = "adm-take-fp";
    fp.textContent = res.fingerprint;
    // Ce qu'on en fait, en une ligne (le mot ne parle pas de lui-même).
    const help = document.createElement("span");
    help.className = "adm-fp-help";
    help.textContent = t("admin.take.fpHelp");
    $("takeInfo").replaceChildren(line + " ", t("admin.key.fp") + " ", fp, help);
  } else $("takeInfo").replaceChildren(line);
  $("takeNewer").hidden = !thenShare;
  // Un autre admin a partagé depuis ma dernière version ; ou cet ordinateur n'a encore rien repris (droits récupérés).
  if (thenShare) $("takeNewer").textContent = known ? t("admin.take.newerLead", { label: info.label, n: p.version }) : t("admin.take.firstLead", { n: p.version });
  // Ce qui change sur cet ordinateur (rien n'est écrit avant Reprendre).
  const config = redactionObj(p.config);
  const plan = await takePlanOf(config, { base: known ? admin.publishedConfig : null });
  renderPlan($("takePlan"), plan, config, { carnet: Boolean(p.carnet) });
  // Carnet du fichier : ouvert avec la clé de lecture de ce poste (ou celle d'avant « Changer le code d'invitation ») ;
  // sinon (nouvel admin, clé restaurée d'une autre époque) le code d'invitation est demandé. Nouvel admin qui ne connaît pas
  // encore la clé de lecture de l'équipe : le code est demandé même sans carnet dans le fichier (il l'apprend ici).
  const sec = await secretsOf(admin);
  takeFile.noRead = !(sec && sec.readKey);
  // Droits récupérés d'une sauvegarde récente : l'empreinte d'ancrage qu'elle portait vérifie la première reprise, sans
  // code à coller.
  takeFile.anchor = takeFile.firstTake && !takeFile.noRead && typeof sec.anchorFp === "string" ? sec.anchorFp : null;
  if (p.carnet) takeFile.data = await openWithMine(p.carnet, sec);
  takeFile.needCode = (takeFile.firstTake && !takeFile.anchor) || takeFile.noRead || (Boolean(p.carnet) && !takeFile.data);
  $("takeCodeRow").hidden = !takeFile.needCode;
  // Droits récupérés d'une sauvegarde ancienne (sans empreinte d'ancrage) : une ligne dit d'abord pourquoi le code.
  $("takeCodeWhy").hidden = !(takeFile.needCode && takeFile.firstTake && !takeFile.noRead && admin.backupAt && !takeFile.anchor);
  $("takeGo").textContent = t(thenShare ? "admin.take.goShare" : "admin.take.go");
  // Partage interrompu par une version plus récente, sans rien à demander : la reprise se fait d'elle-même, puis le résumé.
  if (thenShare && $("takeCodeRow").hidden && !plan.conflicts.length) { await confirmTake(); return; }
  $("takeBox").hidden = false;
  $("publishBtn").hidden = true; // une seule action principale : Reprendre
  $("joinTake").hidden = true;
  $("takeLine").hidden = true;
  ($("takeCodeRow").hidden ? $("takeGo") : $("takeCode")).focus();
}
$("takePlan").addEventListener("change", () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  if (!takeFile) return;
  const admin = await adminGet();
  const config = redactionObj(takeFile.payload.config);
  const { take, settings } = planChoices($("takePlan"));
  renderPlan($("takePlan"), await takePlanOf(config, { base: takeFile.firstTake ? null : admin.publishedConfig, take, settings }), config, { carnet: Boolean(takeFile.payload.carnet) });
}));
// Carnet d'un fichier publié ouvert avec une clé de lecture des secrets : ses données, ou null.
async function openWithMine(env, sec) {
  for (const k of sec ? [sec.readKey, sec.prevReadKey] : []) {
    const key = redactionReadKeyFrom(k);
    if (!key) continue;
    try { return await redactionOpenBook(env, key); } catch (_) { /* pas cette clé */ } finally { key.fill(0); }
  }
  return null;
}
$("takeBtn").addEventListener("click", () => { showRub("partage"); pickTake(); });
const pickTake = () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  $("takeMsg").textContent = "";
  const text = await RedactionFile.pickText();
  if (text !== null) await startTake(text);
});
$("joinTake").addEventListener("click", pickTake);
$("takeCancel").addEventListener("click", () => {
  closeTake();
  $("takeMsg").textContent = "";
  (adminGet().then((a) => (a && a.joining ? $("joinTake") : needsTake(a) ? $("takeBtn") : $("publishBtn")).focus()).catch(() => {}));
});

// Chaîne reprise : celle du fichier, plus ce que ce poste n'a pas encore publié (clés ajoutées en attente, retraits),
// qui partira à la publication suivante. Un retrait local n'est jamais perdu par une reprise. Seules les entrées de la
// chaîne vérifiée (trusted : clés de confiance du fichier) sont gardées, avec les retraits (la chaîne est cumulative) ;
// une entrée non vérifiée n'apporte aucun lien (inviteAnchor ne remonte que par celles-ci).
function takenKeys(fileKeys, localKeys, trusted) {
  const ok = new Set(trusted);
  const out = fileKeys.filter((k) => ok.has(k.pub) || (k.revokedAt !== undefined && k.revokedAt !== null)).map((k) => {
    const mine = localKeys.find((x) => x.pub === k.pub);
    return mine && mine.revokedAt && !k.revokedAt ? { ...k, revokedAt: mine.revokedAt, revoking: true } : { ...k };
  });
  for (const k of localKeys) if (k.pending && !out.some((x) => x.pub === k.pub)) out.push({ ...k });
  return out;
}

// Fiches du carnet publié : { people: [{ id, rev, revAt?, … }] } ; rid, rev et revAt gardés, provenance « fichier publié ».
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
    out.push({ ...f, id: raw.id, rev: Number.isInteger(raw.rev) && raw.rev >= 0 ? raw.rev : 0, ...(Number.isFinite(raw.revAt) && raw.revAt > 0 ? { revAt: raw.revAt } : {}),
      created: ts(raw.created), modified: ts(raw.modified), from: "published" });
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

// Reprendre : la chaîne, la version, le carnet de la rédaction et la configuration, appliquée ici (renderPlan). Après
// une reprise lancée par Partager…, le partage continue (résumé de mes changements, par-dessus la version reprise).
async function confirmTake() {
  const msg = $("takeMsg");
  if (!takeFile) return;
  const p = takeFile.payload;
  let people = null, codeKey = null, kept = 0;
  // Le code d'invitation de la rédaction : de la même rédaction que le fichier (null : message dit, rien ne change).
  const typedCode = () => {
    const typed = $("takeCode").value;
    if (!typed.trim()) { adminSay(msg, t("admin.take.codeEmpty"), "err"); $("takeCode").focus(); return null; }
    const code = redactionInviteDecode(typed);
    if (!code.ok) { adminSay(msg, t(redactionCodeProblem(typed, "admin.take.codeBad")), "err"); $("takeCode").select(); return null; }
    if (code.invite.newsroom.id !== p.newsroom.id) { adminSay(msg, t("admin.take.codeOther"), "err"); $("takeCode").select(); return null; }
    return code;
  };
  let code = null;
  if (takeFile.needCode) { code = typedCode(); if (!code) return; }
  else if (takeFile.firstTake && takeFile.anchor) code = { invite: { newsroom: { id: (await adminGet() || {}).newsroom.id }, fp: takeFile.anchor } }; // sauvegarde récente
  let trusted = takeFile.keys;
  if (takeFile.firstTake) {
    // Première reprise : la confiance vient du code, jamais du fichier seul (une chaîne forgée n'entre pas).
    const pinned = await redactionVerify(takeFile.file, redactionPinnedTrust(code.invite));
    if (!pinned.ok) {
      const other = pinned.reason === "unknown-key" || pinned.reason === "newsroom";
      adminSay(msg, t(other ? "admin.take.codeOther" : "admin.take.bad"), "err");
      if (other) $("takeCode").select();
      return;
    }
    trusted = pinned.keys;
    if (!trusted.includes((await adminGet() || {}).myPub)) { adminSay(msg, t("admin.take.notInChain"), "err"); return; }
  }
  if (!p.carnet && takeFile.noRead) {
    // Pas de carnet pour vérifier le code : il doit au moins venir d'un admin de la chaîne vérifiée.
    if (!(await redactionFindByFingerprint(trusted, code.invite.fp))) { adminSay(msg, t("admin.take.codeOther"), "err"); $("takeCode").select(); return; }
    codeKey = code.invite.readKey;
  }
  if (p.carnet) {
    let data = takeFile.data;
    if (!data) {
      // Le code doit aussi ouvrir le carnet du fichier.
      try { data = await redactionOpenBook(p.carnet, code.invite.readKey); } catch (err) {
        if (err && err.message === "bad-key") { adminSay(msg, t("admin.take.codeOther"), "err"); $("takeCode").select(); return; }
        adminSay(msg, t("admin.take.bad"), "err");
        return;
      }
      codeKey = code.invite.readKey;
    }
    try { people = takenEntries(data); } catch (_) { adminSay(msg, t("admin.take.bad"), "err"); return; }
  }
  adminSay(msg, t("admin.working"), "info");
  const config = redactionObj(p.config);
  const choices = planChoices($("takePlan"));
  const { thenShare, label } = takeFile;
  // Les secrets d'abord (carnet personnel ouvert, sinon rien n'est écrit), puis la configuration d'ici et redactionAdmin
  // en une seule écriture.
  let conflictsKept = 0;
  const next = await adminQueue(async () => {
    const cur = await adminGet();
    const sec = await secretsOf(cur);
    if (!sec) return null;
    // Publié d'ici (ou repris) plus récent entre-temps (autre onglet) : lastPublished ne recule jamais.
    if (p.version < (Number(cur.lastPublished) || 0)) return { older: Number(cur.lastPublished) };
    const known = (Number(cur.lastPublished) || 0) > 0;
    const plan = await takePlanOf(config, { base: known ? cur.publishedConfig : null, take: choices.take, settings: choices.settings });
    conflictsKept = plan.conflicts.length;
    const out = { ...cur, newsroom: { id: p.newsroom.id, name: String(p.newsroom.name || "") }, keys: takenKeys(p.keys, cur.keys, trusted),
      lastPublished: p.version, lastPublishedAt: Date.parse(p.publishedAt) || Date.now() };
    takenAdminFields(out, plan, config, choices.settings);
    delete out.joining; // nouvel admin : la rédaction est rejointe
    const s2 = { ...sec };
    if (codeKey) {
      // Clé de lecture de la rédaction, apprise par le code : c'est désormais la mienne (le code reste le même) ;
      // une sauvegarde de la clé faite avant ne l'a pas.
      s2.readKey = toB64url(codeKey);
      delete s2.prevReadKey;
      delete out.inviteChanged;
      delete out.newCode;
      if (sec.readKey !== s2.readKey) delete out.backupAt;
    }
    if (people) {
      // Le carnet d'ici : celui ouvert dans la page (le plus récent), sinon celui des secrets.
      const here = book && book.myPub === cur.myPub ? book : (sec.book || {});
      const taken = takenBook(people, here.people, Number(cur.lastPublishedAt) || 0);
      kept = taken.kept;
      const rids = new Set(taken.people.map((x) => x.id));
      const dismissed = (Array.isArray(here.dismissed) ? here.dismissed : []).filter((d) => typeof d === "string" && d.split("\n").every((rid) => rids.has(rid)));
      s2.book = { people: taken.people, ...(dismissed.length ? { dismissed } : {}) };
      s2.bookPublished = revsOf(people);
      out.bookChanges = bookChanges({ people: taken.people, published: s2.bookPublished });
    }
    await Carnet.adminSet(s2);
    await chrome.storage.local.set({ ...plan.write, [REDACTION_ADMIN_KEY]: out });
    book = null; // relu depuis les secrets au rendu
    return out;
  });
  if (!next) { await render(); return; }
  if (next.older) { closeTake(); await render(); adminSay(msg, t("admin.take.older", { n: next.older }), "err"); return; }
  await applyNewAgencyDefaults().catch(() => {});
  closeTake();
  await render();
  const bits = [t(thenShare ? "admin.take.doneShare" : "admin.take.done", { n: p.version, next: p.version + 1, label })];
  if (kept) bits.push(t("admin.take.kept", { n: kept }));
  if (conflictsKept) bits.push(tn("admin.take.mineKept", conflictsKept, { n: conflictsKept }));
  if (thenShare) { await startPublish(); if (!pubMsg().textContent) adminSay(pubMsg(), bits.join(" "), "ok"); return; }
  adminSay(msg, bits.join(" "), "ok");
}
$("takeBox").addEventListener("submit", (e) => { e.preventDefault(); adminRun($("takeMsg"), "admin.err.generic", confirmTake); });

// Retiré des admins : recevoir la configuration (Options), ou redevenir admin avec de nouveaux droits (un retrait est
// définitif pour une clé) : « Rejoindre les admins » pour la même rédaction, les fiches pas encore partagées gardées.
// Retiré : l'ordinateur passe à la réception (le même changement que « Ne plus administrer », sans confirmation : il ne
// peut plus partager de toute façon), puis les Options s'ouvrent sur la rédaction reçue.
$("removedOpts").addEventListener("click", () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  const name = await switchToReceive();
  if (name !== null) await afterSwitch(name);
  openSettingsInView().catch(() => {});
}));
$("removedRejoin").addEventListener("click", () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  const admin = await adminGet();
  const sec = await secretsOf(admin);
  if (!admin || !sec || !admin.removedAt) return;
  const mine = admin.keys.find((k) => k.pub === admin.myPub);
  await writeNewKey({ ...admin.newsroom }, (mine && mine.label) || "Admin", { people: (sec.book && sec.book.people) || [], joining: true, noReadKey: true });
  await render();
  focusLater($("copyJoinCode"));
}));
for (const id of ["removedOpts", "switchedOpts"]) $(id).addEventListener("pointerdown", readViewState);

/* ---------- Ne plus administrer sur cet ordinateur ----------
   En bas de Équipe : une boîte dit la situation en une ligne (d'autres admins continuent ; seul admin sans sauvegarde,
   avec « Sauvegarder mes droits d'admin… » ; sauvegarde faite) et ne bloque rien. « Ne plus administrer » fait de cet
   ordinateur un poste relié, comme s'il avait collé le code d'invitation et choisi le fichier (popup-redaction.js) :
   - le fichier partagé d'ici devient le fichier suivi (RedactionFile.adoptWritten) ; sans sélecteur (manual), la
     configuration s'importe ensuite à la main, comme chez l'équipe ;
   - le fichier est lu et vérifié avec la confiance qu'un code d'invitation de cette rédaction donnerait (empreinte de la
     clé d'ancrage, redactionPinnedTrust) ; illisible (hors du bureau, autorisation) : les clés connues d'ici, et les
     Options diront le problème avec leur action habituelle (Réessayer, Autoriser de nouveau, Choisir de nouveau…) ;
   - la dernière version partagée ou reprise d'ici est la version appliquée (lastVersion) et sa configuration la base
     de la fusion (redactionBase) : rien n'est « à appliquer », aucun conflit pour ce que cet ordinateur a partagé. Une
     version plus récente d'un autre admin reste à appliquer, par le dialogue habituel ;
   - la clé de lecture du code va où l'équipe la garde (chrome.storage.session, puis le carnet à la première application
     de la partie Carnet) ; la partie Carnet de la version lue est appliquée tout de suite (Carnet.applyRedaction, le
     chemin de l'équipe) ; fichier illisible : carnetLost, elle sera proposée seule à la prochaine lecture ;
   - puis les secrets d'admin (meta.admin du carnet) et redactionAdmin (guide, premiers pas, rappels compris) partent.
   Agences, dossiers, sélections, réglages et fiches personnelles ne changent pas. Rien n'est partagé : la clé reste dans
   la liste des admins du fichier, un autre admin pourra la retirer. Revenir : « Devenir admin… » (rejoindre, ou
   récupérer les droits avec la sauvegarde). */
const REDACTION_RECEIVE_KEYS = { trust: "redactionTrust", base: "redactionBase", pending: "redactionPendingCarnet", kept: "redactionKept", read: "redactionReadKey", steps: "redactionStepsDraft" };
// Autres admins qui partagent encore (clés publiées, pas retirées ; un retrait pas encore partagé ne compte pas).
const otherAdmins = (admin) => admin.keys.filter((k) => k.pub !== admin.myPub && !k.pending && (!k.revokedAt || revokePending(k, admin))).length;
// Rédaction jamais partagée d'ici, ou nouvel admin en attente : rien à recevoir, la sortie est d'abandonner.
const abandonMode = (admin) => Boolean(admin) && !admin.removedAt && (Boolean(admin.joining) || !published(admin));
function renderStop(admin, sec) {
  const abandon = Boolean(sec) && abandonMode(admin);
  const can = abandon || (Boolean(admin && sec && sec.readKey) && published(admin) && !admin.joining && !admin.removedAt);
  $("stopLine").hidden = !can;
  $("stopOpen").textContent = t(!abandon ? "admin.stop.open" : admin.joining ? "admin.abandon.openJoin" : "admin.abandon.open");
  if (!can) closeStop();
}
function closeStop() { $("stopBox").hidden = true; $("stopOpen").setAttribute("aria-expanded", "false"); }
function syncStopText(admin) {
  if (abandonMode(admin)) {
    const join = Boolean(admin.joining);
    $("stopText").textContent = t(join ? "admin.abandon.textJoin" : "admin.abandon.text");
    $("stopBackupRow").hidden = true;
    $("stopGo").textContent = t(join ? "admin.abandon.goJoin" : "admin.abandon.go");
    $("stopGo").className = "primary";
    return;
  }
  $("stopGo").textContent = t("admin.stop.go");
  const alone = !otherAdmins(admin), saved = Boolean(admin.backupAt);
  $("stopText").textContent = t(!alone ? "admin.stop.others" : saved ? "admin.stop.saved" : "admin.stop.alone");
  $("stopBackupRow").hidden = !(alone && !saved);
  // Seul admin sans sauvegarde : sauvegarder est l'action conseillée, « Ne plus administrer » passe au second plan.
  $("stopBackup").className = alone && !saved ? "primary" : "secondary";
  $("stopGo").className = alone && !saved ? "secondary" : "primary";
}
$("stopOpen").addEventListener("click", async () => {
  if (!$("stopBox").hidden) { closeStop(); return; }
  const admin = await adminGet();
  if (!admin) return;
  $("stopMsg").textContent = "";
  syncStopText(admin);
  $("stopBox").hidden = false;
  $("stopOpen").setAttribute("aria-expanded", "true");
  $("stopCancel").focus();
});
$("stopCancel").addEventListener("click", () => { closeStop(); $("stopOpen").focus(); });
$("stopBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("stopCancel").click(); } });
// Sauvegarder d'abord : la boîte de sauvegarde, plus haut dans Équipe, s'ouvre sous les yeux.
$("stopBackup").addEventListener("click", () => { closeStop(); openBackup(); $("backupBox").scrollIntoView({ block: "center" }); });
$("stopGo").addEventListener("click", () => adminRun($("stopMsg"), "admin.err.generic", async () => {
  if (abandonMode(await adminGet())) { await abandonHere(); return; }
  const name = await switchToReceive();
  if (name !== null) await afterSwitch(name);
}));

// Abandonner (jamais partagée, ou nouvel admin en attente) : les droits préparés ici partent du carnet, puis ce qui
// n'est pas secret (guide, premiers pas). Réglages, agences, fiches et liaison éventuelle ne changent pas.
async function abandonHere() {
  const admin = await adminGet();
  if (!admin || !abandonMode(admin)) return;
  const name = String((admin.newsroom && admin.newsroom.name) || "");
  const join = Boolean(admin.joining);
  await Carnet.adminSet(null);
  await chrome.storage.local.remove([REDACTION_ADMIN_KEY, GUIDE_KEY]);
  book = null;
  closeStop(); closeBackup(); closePublish(); closeTake();
  history.replaceState(null, "", location.pathname);
  await render();
  const text = t(join ? "admin.abandon.doneJoin" : "admin.abandon.done", { name });
  const spot = $("gWelcome").hidden ? $("gSwitched") : $("gAbandoned");
  showStatus(spot, text, "ok");
  focusLater($("gWelcome").hidden ? $("createFormTitle") : $("gWelcomeTitle"));
}

// Le changement lui-même. Rend le nom de la rédaction reçue, ou null (plus de droits d'admin ici : rien à faire).
async function switchToReceive() {
  const admin = await adminGet();
  const sec = admin ? await secretsOf(admin) : null;
  if (!admin || !sec || !sec.readKey) return null;
  const K = REDACTION_RECEIVE_KEYS, newsroom = admin.newsroom;
  const picker = RedactionFile.supported();
  // Lu d'abord, dans le geste du clic (une autorisation peut être demandée) : le fichier partagé d'ici, sinon le fichier
  // déjà suivi par cet ordinateur.
  let read = null;
  if (picker) {
    read = await RedactionFile.readWritten({ ask: true });
    if (!read.ok && read.reason === "none") read = await RedactionFile.read({ ask: true });
  }
  const pinned = redactionPinnedTrust({ newsroom, fp: await redactionFingerprint(inviteAnchor(admin)) });
  const file = read && read.ok ? redactionRead(read.text) : null;
  const res = file && file.ok ? await redactionVerify(file.file, pinned) : null;
  const p = res && res.ok ? res.payload : null;
  const mine = Number(admin.lastPublished) || 0;
  const prev = (await chrome.storage.local.get(K.trust))[K.trust];
  const same = prev && typeof prev === "object" && prev.newsroomId === newsroom.id ? prev : null;
  // Version appliquée : la dernière partagée ou reprise d'ici, ou une plus récente déjà appliquée comme poste relié.
  const keepPrev = same && (Number(same.lastVersion) || 0) >= mine;
  const applied = keepPrev ? Number(same.lastVersion) || 0 : mine;
  const seen = Math.max(applied, p ? p.version : 0, same ? Number(same.lastSeenVersion) || 0 : 0);
  const known = admin.keys.filter((k) => !k.pending && (!k.revokedAt || revokePending(k, admin))).map((k) => k.pub);
  const gone = admin.keys.filter((k) => !k.pending && k.revokedAt && !revokePending(k, admin)).map((k) => k.pub);
  const revoked = [...new Set([...(same && Array.isArray(same.revoked) ? same.revoked : []), ...(p ? res.revoked : gone)])];
  // Base de la fusion : la configuration de la version appliquée (celle du fichier s'il est cette version, sinon celle
  // gardée au dernier partage ou à la dernière reprise).
  const stored = await chrome.storage.local.get([K.base]);
  let base;
  if (keepPrev && same.lastVersion > mine) base = redactionObj(stored[K.base]);
  else if (p && p.version === applied) {
    const c = redactionObj(p.config), listed = Array.isArray(c.contains) ? c.contains : REDACTION_PARTS;
    base = Object.fromEntries(REDACTION_PARTS.filter((part) => listed.includes(part) && c[part] !== undefined).map((part) => [part, c[part]]));
  } else base = { ...redactionObj(admin.publishedConfig) };
  const at = p && p.version === seen ? p.publishedAt : same && Number(same.lastSeenVersion) === seen && same.publishedAt ? same.publishedAt : new Date(Number(admin.lastPublishedAt) || Date.now()).toISOString();
  const trust = {
    ...(same ? { carnetApplied: same.carnetApplied } : {}),
    newsroomId: newsroom.id, name: (p && p.newsroom.name) || newsroom.name || newsroom.id,
    keys: p ? res.keys : [...new Set([...(same && Array.isArray(same.keys) ? same.keys : []), ...known])].filter((pub) => !revoked.includes(pub)),
    revoked, lastVersion: applied, appliedAt: Date.now(), lastSeenVersion: seen, publishedAt: at, mode: picker ? "linked" : "manual",
    // Lu et vérifié : noté comme une lecture ; une version plus récente que celle appliquée se relit à l'ouverture des
    // Options (le dialogue d'application s'ouvre alors).
    ...(p ? { lastCheck: Date.now() } : {}),
    ...(p && p.version === applied && Number.isFinite(read.modified) ? { fileModified: read.modified } : {}),
  };
  if (!trust.carnetApplied) delete trust.carnetApplied;
  // Clé de lecture : celle du dernier fichier partagé (l'ancienne tant qu'un nouveau code n'est pas partagé).
  let keyRaw = sec.prevReadKey || sec.readKey;
  if (p && p.carnet && typeof p.carnet.keyId === "string") {
    for (const k of [sec.readKey, sec.prevReadKey].filter(Boolean)) {
      const bytes = redactionReadKeyFrom(k);
      if (bytes && (await redactionReadKeyId(bytes)) === p.carnet.keyId) { keyRaw = k; break; }
    }
  }
  const keyBytes = redactionReadKeyFrom(keyRaw);
  const keyId = await redactionReadKeyId(keyBytes);
  if (picker) await RedactionFile.adoptWritten();
  await chrome.storage.session.set({ [K.read]: { newsroomId: newsroom.id, keyId, keyRaw } });
  await chrome.storage.session.remove(K.steps).catch(() => {});
  await chrome.storage.local.set({ [K.trust]: trust, [K.base]: base });
  if (!same) await chrome.storage.local.remove([K.pending, K.kept]);
  // Partie Carnet de la version appliquée : reprise tout de suite par le carnet ouvert (chemin de l'équipe). Pas lue :
  // proposée seule à la prochaine lecture (carnetLost ; effacé si cette version n'a pas de carnet).
  let carnetDone = false;
  if (p && p.version === applied && p.carnet) {
    const r = await Carnet.applyRedaction({ newsroomId: newsroom.id, version: p.version, envelope: p.carnet }, keyBytes).catch(() => ({ ok: false }));
    carnetDone = Boolean(r && r.ok);
  }
  keyBytes.fill(0);
  const needCarnet = !carnetDone && (!p || (p.version === applied && p.carnet));
  if (carnetDone || needCarnet) {
    const cur = (await chrome.storage.local.get(K.trust))[K.trust];
    if (cur && cur.newsroomId === newsroom.id) {
      const next = { ...cur };
      if (carnetDone) { next.carnetApplied = true; delete next.carnetLost; } else if (applied > 0) next.carnetLost = true;
      await chrome.storage.local.set({ [K.trust]: next });
    }
  }
  // Les secrets d'admin partent du carnet, puis ce qui n'est pas secret (guide, premiers pas, rappels compris).
  await Carnet.adminSet(null);
  await chrome.storage.local.remove([REDACTION_ADMIN_KEY, GUIDE_KEY]);
  book = null;
  return trust.name;
}
// Après le changement : un écran qui le dit (les Options, ou « Devenir admin… ») ; « Rejoindre les admins de « X » »
// seulement si la personne le demande. Un rechargement de l'onglet montre la page d'un ordinateur relié.
async function afterSwitch(name) {
  closeStop(); closeBackup(); closePublish(); closeTake();
  guideOther = false;
  history.replaceState(null, "", location.pathname); // plus de rubrique : l'adresse de la page seule
  switchedTo = name;
  await render();
  focusLater($("switchedTitle"));
}
$("switchedOpts").addEventListener("click", () => { openSettingsInView().catch(() => {}); });
$("switchedAdmin").addEventListener("click", async () => {
  switchedTo = null;
  await render();
  focusLater($("createFormTitle"));
});
$("takeBox").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("takeCancel").click(); } });

/* ---------- Parcours guidé ---------- */
// La première fois, un écran à la fois. Nouvelle rédaction : Accueil, puis Rédaction · Contenu · Fichier · Équipe ;
// nouvel admin : Accueil, puis Votre nom · Votre code · Ensuite. Avant la clé, l'écran est gardé dans redactionGuide
// (chrome.storage.local, rien de secret) ; ensuite dans redactionAdmin.guide = { step }, puis { done: true }
// avec « Terminer » (ou une récupération lancée par un nouvel admin). « Quitter le guide » retire redactionAdmin.guide : la
// page en rubriques et ses Premiers pas prennent le relais. Une rédaction d'avant le guide n'a pas de guide.
// Le carnet de photographes doit être ouvert pour créer la clé : désactivé, pas créé ou verrouillé, l'écran Rédaction
// (ou « Récupérer… » à l'accueil) le dit d'abord (#gGate). La liste des parties (Configuration) et la sauvegarde de la
// clé (Équipe) sont prêtées au guide le temps de leur écran (guideBorrow), puis rendues.
const GUIDE_STEPS = { new: ["name", "content", "file", "team"], join: ["name", "code", "wait"] };
const GUIDE_LABELS = { name: "guide.prog.name", content: "guide.prog.content", file: "guide.prog.file", team: "guide.prog.team",
  code: "guide.prog.code", wait: "guide.prog.wait" };
const guideOn = (admin) => Boolean(admin && admin.guide && typeof admin.guide === "object" && !admin.guide.done && !admin.guide.paused);
// Guide quitté en cours (« Quitter le guide ») : son écran et ce qui a été tapé restent ; « Reprendre le guide » y ramène,
// tant que le chemin est le même (nouvel admin encore en attente) et que les Premiers pas ne sont pas tous faits.
const guidePaused = (admin) => Boolean(admin && admin.guide && typeof admin.guide === "object" && admin.guide.paused === true && !admin.guide.done);
const guideResumable = (admin) => guidePaused(admin) && !needsTake(admin) && !admin.removedAt
  && (admin.guide.path === "join") === Boolean(admin.joining) && (Boolean(admin.joining) || !stepsOf(admin).done);
let guidePre = {}; // état du guide avant la clé (redactionGuide)
let linkedTo = null; // nom de la rédaction dont cet ordinateur reçoit la configuration (relié, pas admin), sinon null
let guideOther = false; // « Autre rédaction… » choisi : l'accueil ordinaire, le temps de la page
let guideShown = null; // écran affiché : pour ne remplir les champs qu'en y arrivant
const guidePath = () => (pageMode === "guide" ? (guideAdmin && guideAdmin.joining ? "join" : "new") : guidePre.path === "join" ? "join" : "new");
let guideAdmin = null; // redactionAdmin lu au dernier rendu du guide

// Éléments prêtés : rendus à leur place d'origine, sauf ceux que l'écran garde.
const borrowed = [];
function guideBorrow(el, slot) {
  if (el.parentNode === slot) return;
  borrowed.push([el, el.parentNode, el.nextSibling]);
  slot.append(el);
}
function guideReturn(keep = []) {
  for (let i = borrowed.length - 1; i >= 0; i--) {
    const [el, parent, next] = borrowed[i];
    if (keep.includes(el)) continue;
    parent.insertBefore(el, next && next.parentNode === parent ? next : null);
    borrowed.splice(i, 1);
  }
}

// Affiche un écran, l'indicateur d'avancement (sans lui à l'accueil) et « Quitter le guide » (clé créée, avant Équipe).
function guideShow(step, path) {
  for (const el of $("guide").querySelectorAll(".g-screen")) el.hidden = el.dataset.step !== step;
  const steps = GUIDE_STEPS[path], at = steps.indexOf(step);
  $("gProg").hidden = at < 0;
  $("gProg").replaceChildren(...steps.map((id, i) => {
    const li = document.createElement("li");
    li.className = i < at ? "done" : i === at ? "now" : "";
    li.textContent = t(path === "join" && id === "name" ? "guide.prog.you" : GUIDE_LABELS[id]);
    if (i === at) li.setAttribute("aria-current", "step");
    if (i < at) {
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = " " + t("admin.steps.doneSr");
      li.append(sr);
    }
    return li;
  }));
  $("gQuitLine").hidden = pageMode !== "guide" || step === "team";
  const arrived = guideShown !== step + path;
  guideShown = step + path;
  return arrived;
}
// Le premier champ de l'écran affiché (ou son titre) : le focus en y arrivant.
function guideFirstField() {
  const screen = [...$("guide").querySelectorAll(".g-screen")].find((el) => !el.hidden);
  if (!screen) return null;
  const field = [...screen.querySelectorAll("input:not([type=checkbox]), #gUnlockPass, #gCarnetGo")].find((el) => el.checkVisibility());
  return field || screen.querySelector(".g-title");
}
const guideFocus = () => { const el = guideFirstField(); if (el) el.focus(); };

// Le carnet, s'il n'est pas ouvert : un texte, puis sa phrase ou le bouton qui l'active ou le crée.
function renderGate(slot) {
  const need = carnetState !== "open";
  if (need) guideBorrow($("gGate"), slot);
  $("gGate").hidden = !need;
  if (!need) return false;
  $("gGateText").textContent = t("guide.gate." + carnetState);
  $("gUnlock").hidden = carnetState !== "locked";
  $("gCreate").hidden = carnetState !== "new"; // créé ici même
  $("gCarnetGo").hidden = carnetState !== "off"; // activé ici même
  if (carnetState === "off") $("gCarnetGo").textContent = t("guide.gate.offGo");
  return true;
}

// Avant la clé : Accueil, ou Rédaction (le chemin choisi) ; le carnet d'abord s'il n'est pas ouvert.
function renderGuidePre(state) {
  guidePre = state && typeof state === "object" && state.step === "name" ? state : {};
  // Relié à « X » : l'écran « Votre nom » du nouvel admin d'emblée, titré « Rejoindre les admins de « X » ».
  const joinLinked = linkedTo !== null && !guideOther && (!guidePre.step || guidePre.path === "join");
  if (joinLinked) guidePre = { path: "join", step: "name" };
  $("gOtherLine").hidden = !joinLinked;
  const step = guidePre.step === "name" ? "name" : "welcome", path = guidePath();
  const arrived = guideShow(step, path);
  if (step === "welcome") {
    $("recoverWays").hidden = renderGate($("gGateRecover"));
    return;
  }
  const gate = renderGate($("gGateName"));
  $("gNameFields").hidden = gate;
  $("createGo").hidden = gate;
  $("nrNameRow").hidden = path === "join";
  $("createFormTitle").textContent = joinLinked ? t("guide.join.linkedTitle", { name: linkedTo }) : t(path === "join" ? "admin.join.formTitle" : "guide.name.title");
  $("createBack").hidden = joinLinked; // pas d'accueil derrière : « Autre rédaction… » en petit
  if (arrived) {
    $("createMsg").textContent = "";
    // Noms tapés avant la clé (page fermée ou rechargée entre-temps) : retrouvés.
    if (typeof guidePre.name === "string" && !$("nrName").value) $("nrName").value = guidePre.name;
    if (typeof guidePre.label === "string" && !$("nrLabel").value) $("nrLabel").value = guidePre.label;
  }
}
// Avant la clé : les noms tapés sont gardés avec l'écran du guide (redactionGuide, rien de secret).
let guideDraftTimer = 0;
for (const id of ["nrName", "nrLabel"]) $(id).addEventListener("input", () => {
  if (pageMode !== "create" || guidePre.step !== "name") return;
  clearTimeout(guideDraftTimer);
  guideDraftTimer = setTimeout(async () => {
    if (pageMode !== "create" || guidePre.step !== "name" || adminBusy || await adminGet()) return; // clé créée entre-temps
    guidePre = { ...guidePre, name: $("nrName").value.slice(0, 200), label: $("nrLabel").value.slice(0, ADMIN_LABEL_MAX) };
    chrome.storage.local.set({ [GUIDE_KEY]: guidePre }).catch(() => {});
  }, 300);
});

// Après la clé : l'écran gardé, ramené au bon endroit si la rédaction a avancé ailleurs (déjà publiée : Équipe).
// Nouvel admin revenu à l'accueil par Retour (« Rejoindre les admins » choisi par erreur) : l'accueil, sans ce qui sert
// avant la clé (récupérer) ; « Lancer le partage » fait de la clé celle d'une nouvelle rédaction, « Rejoindre » y revient.
let guideWelcomeAgain = false;
function renderGuideWelcome() {
  guideShow("welcome", "join");
  $("gGate").hidden = true;
  for (const el of $("gWelcome").querySelectorAll(":scope > .adm-restore, :scope > #recoverBox, :scope > #orphanNote")) el.hidden = true;
}
function renderGuide(admin) {
  guideAdmin = admin;
  const path = admin.joining ? "join" : "new";
  if (guideWelcomeAgain && path === "join" && !published(admin)) { renderGuideWelcome(); return; }
  guideWelcomeAgain = false;
  for (const el of $("gWelcome").querySelectorAll(":scope > .adm-restore")) el.hidden = false;
  let step = admin.guide.step;
  if (!GUIDE_STEPS[path].includes(step)) step = path === "join" ? "code" : "content";
  if (path === "new" && published(admin)) step = "team";
  else if (step === "team") step = "file";
  const arrived = guideShow(step, path);
  guideReturn(step === "content" ? [$("partList")] : step === "team" ? [$("backupBox"), $("keyMsg")] : step === "file" ? [$("pubNameBox"), $("pubPersonal")] : []);
  $("gGate").hidden = true;
  if (step === "name") {
    $("gNameFields").hidden = false;
    $("createGo").hidden = false;
    // Nouvel admin : Retour ramène à l'accueil (« Rejoindre les admins » choisi par erreur) ; nouvelle rédaction : la clé
    // existe, pas de retour.
    $("createBack").hidden = path !== "join";
    $("nrNameRow").hidden = path === "join";
    $("createFormTitle").textContent = t(path === "join" ? "admin.join.formTitle" : "guide.name.title");
    if (arrived) {
      const mine = admin.keys.find((k) => k.pub === admin.myPub), draft = admin.guide.draft && typeof admin.guide.draft === "object" ? admin.guide.draft : {};
      $("nrName").value = typeof draft.name === "string" ? draft.name : admin.newsroom.name || "";
      $("nrLabel").value = typeof draft.label === "string" ? draft.label : (mine && mine.label) || "";
      $("createMsg").textContent = "";
    }
  } else if (step === "content") {
    guideBorrow($("partList"), $("gParts"));
    renderBookOffer(admin);
    renderMini(admin);
  } else if (step === "file") {
    $("gFileLead").textContent = t(RedactionFile.supported() ? "guide.file.lead" : "guide.file.leadDownload");
    if (arrived) { $("gPlace").value = admin.teamPlace || ""; $("gPubMsg").textContent = ""; $("gElsewhereLine").hidden = true; }
  } else if (step === "team") {
    guideBorrow($("backupBox"), $("gBackupSlot"));
    guideBorrow($("keyMsg"), $("gBackupSlot"));
    $("gTeamFile").hidden = !doneDownloaded;
    teamMessage(admin).then((text) => showMessage($("gTeamText"), text || "")).catch(() => {});
    renderGuideBackup(admin);
  } else if (step === "code") {
    showAdminCode($("gCodeText"), admin);
  }
}
// Sauvegarde de la clé (écran Équipe) : son état.
function renderGuideBackup(admin) {
  $("gBackupState").hidden = !admin.backupAt;
  if (admin.backupAt) $("gBackupState").textContent = t("admin.backup.savedAt", { date: formatDay(admin.backupAt) });
}

// Passe à un écran (clé créée) : noté dans redactionAdmin.guide, puis affiché, le focus sur son premier champ.
async function guideStep(step) {
  bookLaterHere = false; // changer d'écran : « Plus tard » ne vaut plus, la question reviendra à Contenu
  const next = await adminUpdate((cur) => {
    if (!guideOn(cur)) return null;
    const guide = { ...cur.guide, step };
    delete guide.draft; // noms tapés à l'écran Rédaction puis quittés : validés ou abandonnés en changeant d'écran
    delete guide.bookLater; // ancien « Plus tard » gardé : plus utilisé
    return { ...cur, guide };
  });
  if (!next) { await render(); return; }
  renderGuide(next);
  focusLater(guideFirstField());
  if (!adminBusy) guideFocus();
}
// Fin du guide : Terminer ou une récupération ({ done: true }, plus de Premiers pas), ou Quitter (guide en pause :
// son écran, le chemin et les noms tapés à l'écran Rédaction restent ; les Premiers pas et « Reprendre le guide »
// prennent le relais). La page en rubriques s'ouvre sur Partage.
async function guideEnd(quit) {
  const draft = quit && guideShown && guideShown.startsWith("name") && pageMode === "guide"
    ? { name: $("nrName").value.slice(0, 200), label: $("nrLabel").value.slice(0, ADMIN_LABEL_MAX) } : null;
  const next = await adminUpdate((cur) => {
    const out = { ...cur };
    if (!quit) out.guide = { done: true };
    else if (guideOn(cur)) {
      out.guide = { ...cur.guide, paused: true, path: cur.joining ? "join" : "new" };
      if (draft) out.guide.draft = draft; else delete out.guide.draft;
    } else delete out.guide;
    return out;
  });
  guideShown = null; // à la reprise, l'écran est rempli de nouveau (arrived)
  history.replaceState(null, "", "#partage");
  await render();
  return next;
}

// Accueil : le chemin choisi, gardé ; Retour (avant la clé) revient à l'accueil.
async function guideChoose(path) {
  await chrome.storage.local.set({ [GUIDE_KEY]: { path, step: "name" } });
  renderGuidePre({ path, step: "name" });
  guideFocus();
}
$("choiceNew").addEventListener("click", () => {
  if (pageMode === "guide") { guideJoinToNew(); return; }
  guideChoose("new").catch(() => {});
});
// Nouvel admin revenu à l'accueil, « Lancer le partage » : sa clé devient celle d'une nouvelle rédaction (le nom à
// donner à l'écran Rédaction), sa clé de lecture est tirée maintenant (comme « Ma rédaction ne partage pas encore… »).
const guideJoinToNew = () => adminRun($("createMsg"), "admin.err.generic", async () => {
  const next = await adminQueue(async () => {
    const cur = await adminGet();
    if (!cur || !cur.joining || published(cur)) return null;
    const sec = await secretsOf(cur);
    if (!sec) return null;
    const out = { ...cur, newsroom: { ...cur.newsroom, name: "" }, fresh: true, guide: { step: "name" } };
    delete out.joining;
    if (!sec.readKey) {
      const fresh = redactionNewReadKey();
      try { await Carnet.adminSet({ ...sec, readKey: toB64url(fresh) }); } finally { fresh.fill(0); }
      delete out.backupAt;
    }
    await chrome.storage.local.set({ [REDACTION_ADMIN_KEY]: out });
    return out;
  });
  guideWelcomeAgain = false;
  await render();
  if (next) focusLater($("nrName"));
});
// Ordinateur relié : une autre rédaction que celle reçue (rare) ; l'accueil ordinaire.
$("gOther").addEventListener("click", async () => {
  guideOther = true;
  await chrome.storage.local.remove(GUIDE_KEY);
  renderGuidePre(null);
  $("choiceJoin").focus();
});
// Ordinateur relié, ancien admin qui a sauvegardé ses droits : l'accueil, « Récupérer… » ouvert.
$("gRecover").addEventListener("click", async () => {
  guideOther = true;
  await chrome.storage.local.remove(GUIDE_KEY);
  renderGuidePre(null);
  openRecover();
  $("restoreBtn").focus();
});
$("choiceJoin").addEventListener("click", () => {
  if (pageMode === "guide") { guideWelcomeAgain = false; if (guideAdmin) renderGuide(guideAdmin); guideFocus(); return; }
  guideChoose("join").catch(() => {});
});
$("createBack").addEventListener("click", async () => {
  if (pageMode === "guide") { guideWelcomeAgain = true; renderGuideWelcome(); $("choiceJoin").focus(); return; } // nouvel admin, clé créée
  clearTimeout(guideDraftTimer);
  const path = guidePath();
  $("createForm").reset();
  await chrome.storage.local.remove(GUIDE_KEY);
  renderGuidePre(null);
  (path === "join" ? $("choiceJoin") : $("choiceNew")).focus();
});
// Rédaction, revue après la clé : les noms (rien n'est encore publié), puis l'écran suivant.
async function guideRename(msg) {
  const join = guidePath() === "join";
  const name = $("nrName").value.trim(), label = $("nrLabel").value.trim().slice(0, ADMIN_LABEL_MAX);
  if (!join && !name) { adminSay(msg, t("admin.err.name"), "err"); $("nrName").focus(); return; }
  if (!label) { adminSay(msg, t("admin.err.label"), "err"); $("nrLabel").focus(); return; }
  await adminUpdate((cur) => (published(cur) ? null : { ...cur, ...(join ? {} : { newsroom: { ...cur.newsroom, name } }),
    keys: cur.keys.map((k) => (k.pub === cur.myPub ? { ...k, label } : k)) }));
  msg.textContent = "";
  await render(); // le nom suit partout (titre, code d'invitation, code d'admin)
  await guideStep(join ? "code" : "content");
}

// Contenu : les fiches de mon carnet à partager (une fois, si le carnet de la rédaction est vide), l'aperçu.
// « Plus tard » : la question se tait le temps de cet écran seulement ; elle revient en revenant à Contenu (Retour,
// Suivant puis Retour, guide quitté puis repris, page rechargée). Rien n'est gardé (bookLaterHere, en tête).
function renderBookOffer(admin) {
  const mine = Carnet.isUnlocked() ? minePeople().length : 0;
  const show = Boolean(book) && !book.people.length && mine > 0 && !bookLaterHere;
  $("gBookOffer").hidden = !show;
  if (!show) return;
  $("gBookAsk").textContent = tn("guide.content.book", mine, { n: mine });
  $("gBookGo").textContent = tn("guide.content.bookGo", mine); // la réponse à la question : « Oui, les partager »
  $("gBookNotesWarn").hidden = !$("gBookNotes").checked;
}
$("gBookGo").addEventListener("click", () => adminRun($("gBookMsg"), "admin.err.generic", async () => {
  if (!book) return;
  const list = minePeople();
  await addEntries(list.map((p) => mineEntry(p, $("gBookNotes").checked)), "mine", $("gBookMsg"));
  await renderParts();
  if (guideAdmin) renderBookOffer(guideAdmin);
  focusLater($("gContentGo"));
}));
$("gBookLater").addEventListener("click", () => adminRun($("gBookMsg"), "admin.err.generic", async () => {
  bookLaterHere = true;
  if (guideAdmin) renderBookOffer(guideAdmin);
  focusLater($("gContentGo"));
}));
// Aperçu (inerte) de l'encart des Options chez un ou une iconographe reliée, avec la fenêtre « Nouveautés de votre
// rédaction » de sa première version : les parties cochées ici, dans l'ordre des cases, comptées comme là-bas (les
// Réglages, personnels, décochés par défaut ; une partie sans rien de nouveau n'a pas de ligne).
function renderMini(admin) {
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
  const tick = (on) => el("span", on ? "g-mini-box on" : "g-mini-box");
  const c = lastConfig || {};
  const count = (part) => redactionCountText(part, null, c[part], { team: true, entries: part === "carnet" && book ? book.people.length : null });
  const changed = checkedParts().filter((part) => count(part) !== t("redaction.apply.none"));
  const rows = changed.map((part) => {
    const row = el("span", "g-mini-row");
    const text = el("span");
    text.append(el("strong", "", t("redaction.apply.part." + part)), " ", el("span", "g-mini-count", count(part)));
    row.append(tick(part !== "settings"), text);
    return row;
  });
  const dialog = el("span", "g-mini-dialog");
  dialog.append(el("span", "g-mini-dtitle", t("redaction.apply.title")), ...rows);
  dialog.append(el("span", "g-mini-btn go", t("redaction.apply.ok")), el("span", "g-mini-btn", t("redaction.apply.later")));
  const on = el("span", "g-mini-row g-mini-on");
  on.append(tick(true), el("span", "", t("opt.redaction.enable")));
  $("gMini").replaceChildren(el("span", "g-mini-sec", t("backup.title")), on,
    el("span", "g-mini-state", t("opt.redaction.linked", { name: admin.newsroom.name })), dialog);
}
// Carnet décoché dans le guide, avant le premier partage : on revient sur sa décision. Les fiches ajoutées depuis mon
// carnet (from "mine", rien n'est encore partagé) sont retirées et la question revient, avec « Inclure mes notes ».
$("gParts").addEventListener("change", (e) => adminRun($("gBookMsg"), "admin.err.generic", async () => {
  if (!guideAdmin) return;
  const box = e.target;
  if (box && box.value === "carnet" && !box.checked && book && !published(guideAdmin) && book.people.some((p) => p.from === "mine")) {
    book.people = book.people.filter((p) => p.from !== "mine");
    renderBook();
    await persistBook();
    bookLaterHere = false;
    partChoice.delete("carnet"); // un nouvel ajout remet la partie cochée
    await renderParts();
    renderBookOffer(guideAdmin);
    adminSay($("gBookMsg"), t("guide.content.bookUndone"), "info");
  }
  renderMini(guideAdmin);
}));
$("gContentBack").addEventListener("click", () => adminRun($("gBookMsg"), "admin.err.generic", () => guideStep("name")));
$("gContentGo").addEventListener("click", () => adminRun($("gBookMsg"), "admin.err.generic", async () => {
  if (!checkedParts().length) { adminSay($("gBookMsg"), t("admin.pub.noPart"), "err"); return; }
  markStep("config"); // Premiers pas (guide quitté plus loin) : ce qui part a été choisi
  await guideStep("file");
}));

// Fichier : l'emplacement pour l'équipe (gardé pour le message), puis Publier, la fenêtre d'enregistrement ouverte
// dans le clic (startPublish puis confirmPublish, toutes leurs règles comprises). Un emplacement que cet ordinateur ne
// connaît pas (un fichier existe peut-être) : la page en rubriques, sur la question du fichier existant.
$("gFileBack").addEventListener("click", () => adminRun($("gPubMsg"), "admin.err.generic", async () => {
  savePlace($("gPlace").value, null).catch(() => {});
  await guideStep("content");
}));
async function guidePublish() {
  savePlace($("gPlace").value, null).catch(() => {}); // dans la file des écritures, avant la publication
  $("gElsewhereLine").hidden = true;
  await startPublish();
  if (adminPending && adminPending.inPlace) await confirmPublish();
  else if (adminPending && adminPending.manual) { await guideEnd(true); showRub("partage"); focusLater($("pubPickInPlace")); return; }
}
$("gFile").addEventListener("submit", (e) => { e.preventDefault(); adminRun($("gPubMsg"), "admin.pub.error", guidePublish); });
$("gElsewhere").addEventListener("click", () => adminRun($("gPubMsg"), "admin.pub.error", async () => {
  await RedactionFile.forget("write");
  await guidePublish();
}));
$("gRetry").addEventListener("click", () => adminRun($("gPubMsg"), "admin.pub.error", guidePublish));

// Équipe : copier le message, sauvegarder la clé (la boîte de Équipe, prêtée), Terminer.
$("gCopy").addEventListener("click", () => copyTeamMessage($("gCopyMsg")));
$("gBackup").addEventListener("click", openBackup);
$("gFinish").addEventListener("click", () => adminRun($("gCopyMsg"), "admin.err.generic", async () => {
  closeBackup(); // ouverte dans le guide et pas utilisée : elle ne reste pas ouverte dans Équipe
  $("keyMsg").textContent = "";
  const next = await guideEnd(false);
  if (next && published(next)) await showDone(next);
  focusLater($("publishBtn"));
}));
$("guideQuit").addEventListener("click", () => adminRun($("gBookMsg"), "admin.err.generic", async () => {
  closeBackup();
  if (guideShown && guideShown.startsWith("file")) await savePlace($("gPlace").value, null).catch(() => {}); // l'emplacement tapé reste
  const next = await guideEnd(true);
  focusLater(next && next.joining ? $("copyJoinCode") : $("publishBtn"));
}));

// Guide quitté en cours : « Reprendre le guide » (sous la ligne d'édition) le rouvre au même écran.
$("guideResume").addEventListener("click", () => adminRun($("takeMsg"), "admin.err.generic", async () => {
  bookLaterHere = false;
  const next = await adminUpdate((cur) => {
    if (!guideResumable(cur)) return null;
    const guide = { ...cur.guide };
    delete guide.paused;
    delete guide.path;
    return { ...cur, guide };
  });
  history.replaceState(null, "", location.pathname);
  guideShown = null;
  await render();
  if (next) guideFocus();
}));

// Nouvel admin : son code (Copier), ce qui se passe ensuite, puis la récupération : le fichier choisi dans le clic, le guide
// se termine et la récupération continue sous la ligne d'édition (code d'invitation demandé).
$("gCodeCopy").addEventListener("click", async () => {
  const ok = await copyText($("gCodeText").dataset.code || "", { timeout: 1000 });
  adminSay($("gCodeMsg"), t(ok ? "admin.admins.copied" : "admin.admins.copyFail"), ok ? "ok" : "err");
});
$("gCodeBack").addEventListener("click", () => adminRun($("gCodeMsg"), "admin.err.generic", () => guideStep("name")));
$("gCodeGo").addEventListener("click", () => adminRun($("gCodeMsg"), "admin.err.generic", () => guideStep("wait")));
$("gWaitBack").addEventListener("click", () => adminRun($("gWaitMsg"), "admin.err.generic", () => guideStep("code")));
$("gTake").addEventListener("click", () => adminRun($("gWaitMsg"), "admin.err.generic", async () => {
  $("gWaitMsg").textContent = "";
  const text = await RedactionFile.pickText();
  if (text === null) return; // annulé : le guide reste
  await guideEnd(false);
  await startTake(text);
}));

/* ---------- Démarrage ---------- */
// Case décochée, clé créée ou restaurée ailleurs, langue changée : la page suit.
chrome.storage.local.onChanged.addListener((c) => {
  if (c[LANG_KEY]) { loadLang().then(() => { applyI18n(); document.title = t("admin.title"); return render(); }).catch(() => {}); return; }
  if (c[CARNET_LOCK_KEY]) Carnet.setLockMinutes(carnetLockMinutes(c[CARNET_LOCK_KEY].newValue));
  if (c[CARNET_ON_KEY]) { if (c[CARNET_ON_KEY].newValue !== true) onCarnetLocked(); else render().catch(() => {}); return; }
  if (c[CARNET_KEY]) { carnetChanged(c[CARNET_KEY].newValue); return; }
  if (c[REDACTION_ENABLED_KEY]) { render().catch(() => {}); return; }
  if (redactionAdminCame(c)) { render().catch(() => {}); return; }
  // Guide quitté ou repris dans un autre onglet : celui-ci suit (pas pendant une action d'ici, qui fait son propre rendu).
  const ra = c[REDACTION_ADMIN_KEY];
  if (ra && guideOn(ra.oldValue) !== guideOn(ra.newValue) && !adminBusy) render().catch(() => {});
});
// Carnet personnel écrit ailleurs (autre onglet : une fiche personnelle, une autre page Rédaction) : la copie en mémoire
// n'est plus la bonne ; il est relu avec la clé de session gardée. Le carnet de la rédaction ouvert ici reste tel quel
// (modifications en attente comprises, écrites après la relecture) si l'autre onglet n'y a pas touché ; sinon il est
// rouvert depuis le carnet relu, et une modification d'ici pas encore écrite est dite perdue (« modifié dans un autre
// onglet »), jamais en silence. Carnet verrouillé ailleurs, refermé par une autre phrase, ou effacé : la boîte.
let rereading = false, rereadDone = null;
function carnetChanged(env) {
  if (env === undefined) { onCarnetLocked(); return; }
  // Carnet créé (ou rouvert) dans un autre onglet : sa clé de session ouvre la page.
  if (!Carnet.isUnlocked()) { if (pageMode === "carnetNew" || pageMode === "locked" || (pageMode === "create" && carnetState !== "open")) Carnet.resume().then(() => render()).catch(() => {}); return; }
  if (Carnet.isOwnWrite(env) || rereading) return;
  rereading = true;
  const local = book;
  // Relu avec la clé en mémoire, sans verrou entre-temps (délai « à la fermeture de l'onglet » compris, sans clé de
  // session) : une écriture du carnet de la rédaction en attente n'est pas perdue par un verrou de passage.
  rereadDone = Carnet.reload().then(async (ok) => {
    if (!ok) { onCarnetLocked(t("admin.lock.changed")); return; }
    const admin = await adminGet();
    const sec = admin ? await secretsOf(admin) : null;
    if (!(local && book === local && sec && local.myPub === admin.myPub && JSON.stringify(sec.book) === local.known)) {
      if (local && book === local && bookUnsaved(local)) sayBookStale();
      book = null; // relu depuis les secrets au rendu
    }
    closeTake();
    await render();
  }).catch(() => onCarnetLocked(t("admin.lock.changed"))).finally(() => { rereading = false; rereadDone = null; });
}
// Carnet verrouillé dans un autre onglet (Verrouiller, délai) : sa clé de session disparaît, la page se verrouille.
chrome.storage.session.onChanged.addListener((c) => {
  const k = c.carnetSessionKey;
  if (k && k.oldValue && k.newValue === undefined && Carnet.isUnlocked() && !rereading) onCarnetLocked();
});
// Chaque saisie ou clic repousse le verrou d'inactivité du carnet ; un verrou tombé (ou dû, au retour de veille) est
// montré tout de suite.
// Page ouverte par le carnet : l'administration, le guide une fois la clé créée, ou le guide avant la clé, carnet ouvert.
const pageOpen = () => pageMode === "admin" || pageMode === "guide" || (pageMode === "create" && carnetState === "open");
for (const type of ["input", "click", "keydown"]) {
  document.addEventListener(type, () => { Carnet.checkIdle(); if (Carnet.isUnlocked()) Carnet.touch(); }, true);
}
setInterval(() => { Carnet.checkIdle(); if (pageOpen() && !Carnet.isUnlocked() && !rereading) onCarnetLocked(); }, 1000);
addEventListener("pagehide", () => Carnet.lock(true)); // la clé de session reste : un rechargement rouvre la page

// Configuration changée dans la fenêtre pendant que la page est ouverte : les comptes des parties et de la ligne
// d'édition suivent (une fois, après une courte pause).
let configTimer = 0;
chrome.storage.local.onChanged.addListener((c) => {
  if (Object.keys(c).every((k) => [REDACTION_ADMIN_KEY, LANG_KEY, REDACTION_ENABLED_KEY, CARNET_KEY, GUIDE_KEY].includes(k))) return;
  clearTimeout(configTimer);
  configTimer = setTimeout(() => { if ((pageMode === "admin" || pageMode === "guide") && !adminBusy) renderParts().catch(() => {}); }, 300);
});
// Retour sur l'onglet (configuration réglée entre-temps dans la fenêtre) : les comptes des parties suivent.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && (pageMode === "admin" || pageMode === "guide") && !adminBusy) renderParts().catch(() => {});
});

(async () => {
  watchHeldErrors(); // une erreur reste jusqu'à la prochaine action
  await loadLang();
  applyI18n();
  document.title = t("admin.title");
  // Délai du verrou réglé par la personne ; carnet déjà ouvert dans le délai (autre onglet, rechargement) : rouvert.
  Carnet.setLockMinutes(carnetLockMinutes((await chrome.storage.local.get(CARNET_LOCK_KEY))[CARNET_LOCK_KEY]));
  await Carnet.resume();
  await render();
  document.body.dataset.ready = "1";
})();
