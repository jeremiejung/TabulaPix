// Fichier de rédaction : différences et fusion à trois points des agences, dossiers et sélections (et réglages).
// Fonctions pures, sans stockage ni interface. Les éléments ont la forme du fichier de configuration (shared.js,
// bloc « Fichier de configuration ») :
//   agences : { id, builtin, name, checked, hidden, folder?, url?, payload?, encode?, fill?, login?, ascii? }
//   dossiers : { id, name, color?, collapsed?, hidden? }
//   sélections : { id, name, agencies: [ids], hidden? }
//   réglages : objet { language, options, tabGroups?, undoSeconds? }
// Trois points : local (l'état du poste), base (la dernière version appliquée pour cette partie, null à la première
// liaison) et next (la nouvelle version de la rédaction).
const REDACTION_PARTS = ["agencies", "folders", "selections", "settings"];

// Champs comparés pour chaque type : ceux du fichier de configuration, hors l'ordre de la liste et hors l'état
// d'affichage personnel (REDACTION_PERSONAL). Les agences d'une sélection sont comparées comme un ensemble.
const REDACTION_FIELDS = {
  agencies: ["builtin", "name", "folder", "url", "payload", "encode", "fill", "login", "ascii"],
  folders: ["name", "color"],
  selections: ["name", "agencies"]
};
// État d'affichage personnel : case cochée, élément masqué, dossier replié. Jamais modifié par une mise à jour sur un
// élément du poste ; un élément ajouté par la rédaction prend les valeurs de next.
const REDACTION_PERSONAL = ["checked", "hidden", "collapsed"];

// Texte stable d'une valeur (clés triées) : deux valeurs égales donnent le même texte. undefined = absent.
function redactionStable(v) {
  if (Array.isArray(v)) return "[" + v.map(redactionStable).join(",") + "]";
  if (v && typeof v === "object") {
    return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort()
      .map((k) => JSON.stringify(k) + ":" + redactionStable(v[k])).join(",") + "}";
  }
  return v === undefined ? "null" : JSON.stringify(v);
}

// Même contenu pour cette partie (sans tenir compte de l'état personnel ni de l'ordre) ? ignore : champs non comparés
// (le dossier d'une agence, quand la rédaction ne partage pas ses dossiers ou pour compter les agences changées).
function redactionSame(a, b, part, ignore = []) {
  const pick = (x) => {
    const out = {};
    for (const k of REDACTION_FIELDS[part]) {
      if (ignore.includes(k)) continue;
      let v = x[k];
      if (part === "selections" && k === "agencies" && Array.isArray(v)) v = [...v].map(String).sort();
      if (part === "agencies" && k === "builtin") v = v === true; // absent = agence ajoutée
      out[k] = v;
    }
    return out;
  };
  return redactionStable(pick(a)) === redactionStable(pick(b));
}

const redactionList = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && x.id != null) : []);
const redactionObj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

// Adresse d'une agence pour la règle « même site » : la sienne, sinon celle de l'agence fournie de même id.
function redactionAgencyForSite(a) {
  if (a.url) return a;
  const builtin = a.builtin && typeof AGENCIES !== "undefined" ? AGENCIES.find((x) => x.id === a.id) : null;
  return builtin ? { ...a, url: builtin.url, name: a.name || builtin.name } : a;
}
function redactionSameSite(a, b, options) {
  const x = redactionAgencyForSite(a), y = redactionAgencyForSite(b);
  return Boolean(x.url && y.url) && sameAgencySite(x, y, options);
}

// Élément tel que TabulaPix le fournit (jamais touché ici) : agence fournie sans réglage propre, dans son dossier
// d'origine ; dossier fourni avec son nom (dans l'une des langues) et sa couleur d'origine. keep : champs ignorés.
function redactionPristine(item, part, keep = []) {
  if (part === "agencies") {
    const ship = item.builtin === true && typeof AGENCIES !== "undefined" ? AGENCIES.find((a) => a.id === item.id) : null;
    if (!ship || REDACTION_AGENCY_EDITS.some((k) => item[k] !== undefined)) return false;
    if (item.name !== undefined && item.name !== ship.name) return false;
    return keep.includes("folder") || item.folder === undefined || item.folder === ship.folder;
  }
  if (part === "folders") {
    const ship = typeof FOLDERS !== "undefined" ? FOLDERS.find((f) => f.id === item.id) : null;
    return Boolean(ship) && Object.values(ship.name || {}).includes(item.name) && (item.color === undefined || item.color === ship.color);
  }
  return false;
}

// Changements de la rédaction entre base et next (base null à la première liaison : tout est ajouté).
// Listes : { added, removed, changed } en éléments (ceux de next, ou de base pour un retrait).
// Réglages : added et removed vides, changed = noms des clés de next dont la valeur diffère de base.
// Agences : le dossier n'est pas comparé (un changement de dossier se compte avec les Dossiers, redactionFolderMoves).
function redactionDiff(base, next, part) {
  if (part === "settings") {
    const b = redactionObj(base), n = redactionObj(next);
    const changed = Object.keys(n).filter((k) => n[k] !== undefined && (!base || redactionStable(n[k]) !== redactionStable(b[k])));
    return { added: [], removed: [], changed };
  }
  const nextList = redactionList(next), baseList = redactionList(base);
  const baseById = new Map(baseList.map((x) => [x.id, x]));
  const nextIds = new Set(nextList.map((x) => x.id));
  const added = [], changed = [];
  for (const n of nextList) {
    const b = baseById.get(n.id);
    if (!b) added.push(n);
    else if (!redactionSame(b, n, part, part === "agencies" ? ["folder"] : [])) changed.push(n);
  }
  const removed = baseList.filter((b) => !nextIds.has(b.id));
  return { added, removed, changed };
}

// Fusion à trois points d'une partie. take : ids des changements de la rédaction que l'iconographe reprend malgré
// ses propres modifications (cases du dialogue). options : réglages d'adresse ({lang} etc.) pour la règle « même site ».
// Renvoie { result, conflicts, renamed } :
//   result : la liste fusionnée (ou l'objet de réglages) ;
//   conflicts : [{ id, kind: "changed" | "removed", local, theirs }] — changements de la rédaction non appliqués
//     parce que l'élément a été touché sur le poste (local null : retiré sur le poste ; theirs null : retiré par la
//     rédaction) ;
//   renamed : { idLocal: idRédaction } pour les agences personnelles reconnues sous un autre id (même site) :
//     l'appelant reporte le nouvel id dans les cases, dossiers et sélections.
// Règles :
//   - élément non touché (local identique à base, hors état personnel) : suit next (ajout, modification, retrait) ;
//   - élément touché : la version locale reste, avec un conflit, sauf si son id est dans take ;
//   - état personnel local (`checked`, `hidden`, `collapsed`) jamais modifié ; un élément ajouté prend celui de next ;
//   - première liaison (base null) : un élément de next qui correspond à un élément local (même id, ou même site
//     pour une agence) est considéré comme non touché et reçoit l'id de la rédaction, sauf un élément d'ici touché
//     à la main (redactionPristine faux) dont les champs diffèrent : il reste, avec un conflit ;
//   - plus tard, une agence ajoutée par la rédaction qui a le même site qu'une agence personnelle (absente de base)
//     est traitée de même : pas de doublon ;
//   - même site (première liaison ou plus tard) mais champs différents : la version locale reste sous l'id de la
//     rédaction, avec un conflit « changed » (take : la version de la rédaction) ; sauf agence fournie (builtin) ;
//   - élément local absent de base et de next (ajout personnel) : gardé tel quel ;
//   - keep : champs traités comme l'état personnel (jamais comparés, valeur locale gardée). Le dossier d'une agence
//     quand la rédaction ne partage pas ses dossiers : son fichier n'en dit rien, le rangement d'ici reste.
// Ordre : celui du poste ; un élément ajouté par la rédaction se place juste après son voisin précédent dans next
// s'il figure au résultat, sinon juste avant son voisin suivant, sinon à la fin.
function redactionMerge(local, base, next, part, { take = new Set(), options = {}, keep = [] } = {}) {
  if (part === "settings") return { result: { ...redactionObj(local), ...redactionObj(next) }, conflicts: [], renamed: {} };

  const localList = redactionList(local), nextList = redactionList(next);
  const first = base == null;
  const baseById = new Map(redactionList(base).map((x) => [x.id, x]));
  const nextIds = new Set(nextList.map((x) => x.id));
  const localById = new Map(localList.map((x) => [x.id, x]));
  const conflicts = [], renamed = {};
  const personal = [...REDACTION_PERSONAL, ...keep];
  const same = (a, b) => redactionSame(a, b, part, keep);
  // Version de la rédaction avec l'état d'affichage personnel de l'élément du poste.
  const withChecked = (item, l) => {
    const out = { ...item };
    for (const k of personal) { if (k in l) out[k] = l[k]; else delete out[k]; }
    return out;
  };

  // Correspondances : même id ; puis, pour une agence ajoutée par la rédaction (absente de base, et toutes à la
  // première liaison), même site qu'une agence personnelle du poste (absente de base et de next). Reconnue ainsi,
  // elle est traitée comme non touchée (pas de doublon) et prend l'id de la rédaction.
  const match = new Map(); // id de next → élément local
  const adopted = new Set(); // ids de next reconnus par le même site
  const used = new Set();
  for (const n of nextList) if (localById.has(n.id)) { match.set(n.id, localById.get(n.id)); used.add(n.id); }
  if (part === "agencies") {
    for (const n of nextList) {
      if (match.has(n.id) || baseById.has(n.id)) continue;
      const l = localList.find((x) => !used.has(x.id) && !nextIds.has(x.id) && !baseById.has(x.id) && redactionSameSite(x, n, options));
      if (l) { match.set(n.id, l); used.add(l.id); adopted.add(n.id); renamed[l.id] = n.id; }
    }
  }

  // Version fusionnée de chaque élément local (null = retiré), et éléments de next à ajouter.
  const merged = new Map(); // id local → élément ou null
  const additions = [];
  for (const n of nextList) {
    const l = match.get(n.id), b = baseById.get(n.id);
    // Reconnue par le même site, avec d'autres champs que ceux de la rédaction : la version d'ici reste (sous l'id
    // de la rédaction, sans doublon), avec un conflit « changed » décoché par défaut (take : la version de la
    // rédaction). Exception : une agence fournie par TabulaPix (builtin) suit la rédaction, la copie d'ici n'en étant
    // qu'un double.
    if (adopted.has(n.id) && n.builtin !== true && !same(l, n) && !take.has(n.id)) {
      merged.set(l.id, { ...l, id: n.id });
      conflicts.push({ id: n.id, kind: "changed", local: l, theirs: n });
      continue;
    }
    // Première fois (base null), même id : un élément d'ici touché à la main (pas tel que TabulaPix le fournit) qui
    // diffère de la version de la rédaction reste, avec un conflit « changed » (take : celle de la rédaction). Ainsi une
    // nouvelle liaison, ou la première reprise d'un admin, ne remplace jamais en silence ce qui a été modifié ici.
    if (first && l && !adopted.has(n.id) && !same(l, n) && !redactionPristine(l, part, keep) && !take.has(n.id)) {
      merged.set(l.id, l);
      conflicts.push({ id: n.id, kind: "changed", local: l, theirs: n });
      continue;
    }
    if (first || adopted.has(n.id)) {
      if (l) merged.set(l.id, withChecked(n, l));
      else additions.push(n);
      continue;
    }
    if (l) {
      if (b && same(l, b)) merged.set(l.id, withChecked(n, l));       // non touché : suit next
      else if (same(l, n) || (b && same(b, n))) merged.set(l.id, l); // rien à reprendre
      else if (take.has(n.id)) merged.set(l.id, withChecked(n, l));
      else { merged.set(l.id, l); conflicts.push({ id: n.id, kind: "changed", local: l, theirs: n }); }
    } else if (!b) additions.push(n);                                                 // ajout de la rédaction
    else if (!same(b, n)) {                                            // retiré sur le poste, modifié par la rédaction
      if (take.has(n.id)) additions.push(n);
      else conflicts.push({ id: n.id, kind: "changed", local: null, theirs: n });
    }
    // retiré sur le poste et inchangé par la rédaction : reste retiré
  }
  // Retraits de la rédaction.
  if (!first) {
    for (const [id, b] of baseById) {
      if (nextIds.has(id) || !localById.has(id)) continue;
      const l = localById.get(id);
      if (same(l, b) || take.has(id)) merged.set(id, null);
      else { merged.set(id, l); conflicts.push({ id, kind: "removed", local: l, theirs: null }); }
    }
  }

  // Ordre du poste, puis les ajouts placés près de leurs voisins dans next.
  const result = [];
  for (const l of localList) {
    if (!merged.has(l.id)) { result.push(l); continue; } // ajout personnel ou élément sans changement
    const m = merged.get(l.id);
    if (m) result.push(m);
  }
  for (const n of additions) {
    const item = { ...n }; // ajout : le `checked` de next
    const at = nextList.indexOf(n);
    const ids = result.map((x) => x.id);
    let pos = -1;
    for (let i = at - 1; i >= 0 && pos < 0; i--) { const k = ids.indexOf(nextList[i].id); if (k >= 0) pos = k + 1; }
    for (let i = at + 1; i < nextList.length && pos < 0; i++) { const k = ids.indexOf(nextList[i].id); if (k >= 0) pos = k; }
    if (pos < 0) pos = result.length;
    result.splice(pos, 0, item);
  }
  return { result, conflicts, renamed };
}

// Texte des changements d'une partie (dialogue d'application de l'iconographe, résumé avant publication de l'admin) :
// « + 3 · − 1 · 2 modifiées », « 1 nouveau », « langue, délai pour annuler ». base absent : tout est nouveau.
// Seule fonction de ce fichier qui dépend des traductions (t, tn : i18n.js).
// Agences d'une configuration qui diffèrent des agences fournies par TabulaPix : ajoutées, ou fournies et modifiées
// (adresse, nom, remplissage, connexion…). Les cases, l'ordre et les agences masquées ne comptent pas ici.
const REDACTION_AGENCY_EDITS = ["url", "payload", "encode", "fill", "login", "ascii"];
function redactionOwnAgencies(list) {
  const shipped = new Map(AGENCIES.map((a) => [a.id, a]));
  return redactionList(list).filter((a) => {
    if (a.builtin !== true) return true;
    const ship = shipped.get(a.id);
    return !ship || (a.name !== undefined && a.name !== ship.name) || REDACTION_AGENCY_EDITS.some((k) => a[k] !== undefined);
  }).length;
}
// « 3 ajoutées ou modifiées » (sous « Agences »), ou « aucune ajoutée ni modifiée » : le compte montré la première fois
// (Contenu, résumé du premier partage). team : côté équipe (aperçu du guide, dialogue d'une première version), seules
// les agences fournies → « ordre et cases de la rédaction », ce qui change vraiment chez la personne.
function redactionAgenciesText(list, { team = false } = {}) {
  const n = redactionOwnAgencies(list);
  return n ? tn("admin.config.count.agenciesOwn", n, { n }) : t(team ? "redaction.apply.agencyOrder" : "admin.config.count.agenciesBuiltin");
}

// La configuration donne-t-elle le dossier de ses agences ? Oui si elle contient la partie Dossiers (buildConfigExport
// n'écrit le dossier d'une agence qu'avec elle) ; config sans « contains » (ancienne base) : si une agence en a un.
function redactionHasFolders(config) {
  const c = redactionObj(config);
  if (Array.isArray(c.contains)) return c.contains.includes("folders");
  return redactionList(c.agencies).some((a) => a.folder !== undefined);
}
// Agences rangées autrement entre deux états { idAgence: idDossier } (dossier absent = hors dossier), parmi ids :
// { moved: changent de dossier (ou y entrent), out: sortent de leur dossier }.
function redactionFolderMoves(before, after, ids) {
  let moved = 0, out = 0;
  for (const id of ids) {
    const a = before[id] || "", b = after[id] || "";
    if (a === b) continue;
    if (a && !b) out++; else moved++;
  }
  return { moved, out };
}
// Dossier de chaque agence d'une liste au format du fichier : { idAgence: idDossier }.
const redactionFolderOf = (list) => Object.fromEntries(redactionList(list).filter((a) => a.folder).map((a) => [a.id, a.folder]));
// Agences rangées autrement entre deux configurations (les deux donnent leurs dossiers ; sinon rien à comparer).
function redactionConfigMoves(before, after) {
  if (!redactionHasFolders(before) || !redactionHasFolders(after)) return { moved: 0, out: 0 };
  const b = redactionList(redactionObj(before).agencies), n = redactionList(redactionObj(after).agencies);
  const here = new Set(n.map((a) => a.id));
  return redactionFolderMoves(redactionFolderOf(b), redactionFolderOf(n), b.map((a) => a.id).filter((id) => here.has(id)));
}

// moves (Dossiers) : agences rangées autrement, { moved, out } (redactionFolderMoves) ; ajouté au compte des dossiers.
// entries (Fiches) : nombre de fiches, s'il est connu (« 2 fiches, dans votre carnet de photographes »).
// Une seule forme pour toutes les parties : « + 3 · − 1 · 2 modifiées » (dossiers : « 2 modifiés »).
function redactionCountText(part, base, next, { moves = null, entries = null, team = false } = {}) {
  if (part === "carnet") return Number.isInteger(entries) && entries > 0 ? t("redaction.apply.carnetN", { n: entries }) : t("redaction.apply.carnet");
  if (part === "agencies" && (base === undefined || base === null)) { // première fois : ajoutées, et fournies modifiées
    const list = redactionList(next), own = redactionOwnAgencies(list);
    if (!own) return t(team ? "redaction.apply.agencyOrder" : "admin.config.count.agenciesBuiltin");
    const added = list.filter((a) => a.builtin !== true || !AGENCIES.some((x) => x.id === a.id)).length, changed = own - added;
    return [added && t("redaction.apply.added", { n: added }), changed && tn("redaction.apply.changedF", changed, { n: changed })].filter(Boolean).join(" · ");
  }
  const d = redactionDiff(base === undefined ? null : base, next, part);
  if (part === "settings") {
    // Toujours avec les valeurs : « Langue : français → English » (la première fois : « Langue : français »).
    const lines = base === undefined || base === null ? redactionSettingValues(next) : redactionSettingLines(base, next, base);
    // Un libellé ne se coupe pas en fin de ligne (« Délai pour / annuler ») : ses espaces sont insécables.
    return lines.map((l) => t("redaction.apply.settingLine", { label: l.label.replace(/ /g, "\u00a0") }) + " " + (base === undefined || base === null ? l.value : l.text)).join(" · ") || t("redaction.apply.none");
  }
  const [a, r, c] = [d.added.length, d.removed.length, d.changed.length];
  const bits = [a && t("redaction.apply.added", { n: a }), r && t("redaction.apply.removed", { n: r }),
    c && tn(part === "folders" ? "redaction.apply.changedM" : "redaction.apply.changedF", c, { n: c })];
  if (part === "folders" && moves) bits.push(...redactionMovesBits(moves));
  return bits.filter(Boolean).join(" · ") || t("redaction.apply.none");
}

// « 2 agences changent de dossier · 1 agence sort de son dossier ».
function redactionMovesBits({ moved = 0, out = 0 } = {}) {
  return [moved && tn("redaction.apply.moved", moved, { n: moved }), out && tn("redaction.apply.out", out, { n: out })].filter(Boolean);
}

// Réglages du fichier qui diffèrent d'ici, une ligne chacun, toujours avec les valeurs : « Langue : français → English ».
// Ids comme ceux de l'import : language, opt:<id> (options des sites), tabGroups, undoSeconds. base : les réglages de la
// dernière version appliquée (null : tout est nouveau) ; un réglage que la rédaction n'a pas changé depuis n'a pas de
// ligne. Un réglage sans valeur lisible n'a pas de ligne non plus. Rend [{ id, label, from, to, text }].
const REDACTION_LANG_NAMES = { fr: "français", en: "English" }; // chaque langue dans la sienne : on la reconnaît
function redactionSettingValue(id, v) {
  if (v === null || v === undefined || v === "") return "";
  if (id === "language") return REDACTION_LANG_NAMES[v] || (v === "auto" ? t("backup.lang.auto") : "");
  if (id === "undoSeconds") return Number.isFinite(v) ? t("backup.undo.value", { n: v }) : "";
  if (id === "tabGroups") return redactionIsObj(v) ? t(v.enabled ? "backup.tg.on" : "backup.tg.off") + (v.enabled && v.collapsed ? t("backup.tg.collapsed") : "") : "";
  const opt = OPTIONS.find((o) => "opt:" + o.id === id);
  if (opt && opt.type === "check") return t(v === "on" ? "backup.check.on" : "backup.check.off");
  return typeof v === "string" ? v : "";
}
function redactionSettingLines(local, next, base = null) {
  const l = redactionObj(local), n = redactionObj(next), b = base === null || base === undefined ? null : redactionObj(base);
  const tg = (v) => (redactionIsObj(v) ? { enabled: v.enabled === true, collapsed: v.collapsed === true } : undefined);
  const get = {
    language: (s) => s.language, tabGroups: (s) => tg(s.tabGroups), undoSeconds: (s) => s.undoSeconds,
    ...Object.fromEntries(OPTIONS.map((o) => ["opt:" + o.id, (s) => redactionObj(s.options)[o.id]])),
  };
  const def = (id) => { const o = OPTIONS.find((x) => "opt:" + x.id === id); return o ? o.default : id === "tabGroups" ? { enabled: false, collapsed: false } : undefined; };
  const out = [];
  for (const id of ["language", ...OPTIONS.map((o) => "opt:" + o.id), "tabGroups", "undoSeconds"]) {
    const to = get[id](n);
    if (to === undefined) continue;
    if (b && redactionStable(get[id](b)) === redactionStable(to)) continue; // pas changé par la rédaction depuis
    const mine = get[id](l), from = mine === undefined ? def(id) : mine;
    if (redactionStable(from) === redactionStable(to)) continue; // déjà la même valeur ici
    const a = redactionSettingValue(id, from), z = redactionSettingValue(id, to);
    if (!z) continue; // jamais de ligne sans valeur
    const label = t(id.startsWith("opt:") ? "backup.set." + id.slice(4) : "backup.set." + id);
    out.push({ id, label, from, to, text: (a || "—") + " → " + z });
  }
  return out;
}
// Réglages d'une configuration, avec leur valeur (ce qui partira la première fois) : [{ id, label, value }].
function redactionSettingValues(settings) {
  const n = redactionObj(settings), out = [];
  const add = (id, v) => { const value = redactionSettingValue(id, v); if (value) out.push({ id, label: t(id.startsWith("opt:") ? "backup.set." + id.slice(4) : "backup.set." + id), value }); };
  add("language", n.language);
  for (const o of OPTIONS) if (redactionObj(n.options)[o.id] !== undefined) add("opt:" + o.id, n.options[o.id]);
  if (n.tabGroups !== undefined) add("tabGroups", n.tabGroups);
  if (n.undoSeconds !== undefined) add("undoSeconds", n.undoSeconds);
  return out;
}
// Réglages du fichier réduits à ceux choisis (ids de redactionSettingLines) ; les autres gardent ceux de other.
function redactionPickSettings(next, other, ids) {
  const n = redactionObj(next), o = redactionObj(other);
  const out = { ...o, options: { ...redactionObj(o.options) } };
  for (const id of ids) {
    if (id.startsWith("opt:")) { const k = id.slice(4); if (redactionObj(n.options)[k] !== undefined) out.options[k] = n.options[k]; }
    else if (n[id] !== undefined) out[id] = n[id];
  }
  return out;
}
