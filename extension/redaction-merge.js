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

// Même contenu pour cette partie (sans tenir compte de l'état personnel ni de l'ordre) ?
function redactionSame(a, b, part) {
  const pick = (x) => {
    const out = {};
    for (const k of REDACTION_FIELDS[part]) {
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

// Changements de la rédaction entre base et next (base null à la première liaison : tout est ajouté).
// Listes : { added, removed, changed } en éléments (ceux de next, ou de base pour un retrait).
// Réglages : added et removed vides, changed = noms des clés de next dont la valeur diffère de base.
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
    else if (!redactionSame(b, n, part)) changed.push(n);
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
//     pour une agence) est considéré comme non touché et reçoit l'id de la rédaction ;
//   - plus tard, une agence ajoutée par la rédaction qui a le même site qu'une agence personnelle (absente de base)
//     est traitée de même : pas de doublon ;
//   - même site (première liaison ou plus tard) mais champs différents : la version locale reste sous l'id de la
//     rédaction, avec un conflit « changed » (take : la version de la rédaction) ; sauf agence fournie (builtin) ;
//   - élément local absent de base et de next (ajout personnel) : gardé tel quel.
// Ordre : celui du poste ; un élément ajouté par la rédaction se place juste après son voisin précédent dans next
// s'il figure au résultat, sinon juste avant son voisin suivant, sinon à la fin.
function redactionMerge(local, base, next, part, { take = new Set(), options = {} } = {}) {
  if (part === "settings") return { result: { ...redactionObj(local), ...redactionObj(next) }, conflicts: [], renamed: {} };

  const localList = redactionList(local), nextList = redactionList(next);
  const first = base == null;
  const baseById = new Map(redactionList(base).map((x) => [x.id, x]));
  const nextIds = new Set(nextList.map((x) => x.id));
  const localById = new Map(localList.map((x) => [x.id, x]));
  const conflicts = [], renamed = {};
  // Version de la rédaction avec l'état d'affichage personnel de l'élément du poste.
  const withChecked = (item, l) => {
    const out = { ...item };
    for (const k of REDACTION_PERSONAL) { if (k in l) out[k] = l[k]; else delete out[k]; }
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
    if (adopted.has(n.id) && n.builtin !== true && !redactionSame(l, n, part) && !take.has(n.id)) {
      merged.set(l.id, { ...l, id: n.id });
      conflicts.push({ id: n.id, kind: "changed", local: l, theirs: n });
      continue;
    }
    if (first || adopted.has(n.id)) {
      if (l) merged.set(l.id, withChecked(n, l));
      else additions.push(n);
      continue;
    }
    if (l) {
      if (b && redactionSame(l, b, part)) merged.set(l.id, withChecked(n, l));       // non touché : suit next
      else if (redactionSame(l, n, part) || (b && redactionSame(b, n, part))) merged.set(l.id, l); // rien à reprendre
      else if (take.has(n.id)) merged.set(l.id, withChecked(n, l));
      else { merged.set(l.id, l); conflicts.push({ id: n.id, kind: "changed", local: l, theirs: n }); }
    } else if (!b) additions.push(n);                                                 // ajout de la rédaction
    else if (!redactionSame(b, n, part)) {                                            // retiré sur le poste, modifié par la rédaction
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
      if (redactionSame(l, b, part) || take.has(id)) merged.set(id, null);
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
const REDACTION_SETTING_NAMES = ["language", "options", "tabGroups", "undoSeconds"];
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
// « 3 agences ajoutées ou modifiées », ou « agences fournies par TabulaPix » : le compte montré la première fois
// (Configuration, résumé de la première publication, aperçu et dialogue d'une première version).
function redactionAgenciesText(list) {
  const n = redactionOwnAgencies(list);
  return n ? tn("admin.config.count.agenciesOwn", n, { n }) : t("admin.config.count.agenciesBuiltin");
}

function redactionCountText(part, base, next) {
  if (part === "carnet") return t("redaction.apply.carnet");
  if (part === "agencies" && (base === undefined || base === null)) return redactionAgenciesText(next); // première fois
  const d = redactionDiff(base === undefined ? null : base, next, part);
  if (part === "settings") {
    const emptyOptions = !Object.keys(redactionObj(redactionObj(next).options)).length; // rien à régler
    const names = d.changed.filter((k) => REDACTION_SETTING_NAMES.includes(k) && !(k === "options" && emptyOptions)).map((k) => t("redaction.apply.set." + k));
    return names.join(", ") || t("redaction.apply.none");
  }
  const [a, r, c] = [d.added.length, d.removed.length, d.changed.length];
  const bits = part === "folders"
    ? [a && tn("redaction.apply.newM", a, { n: a }), r && tn("redaction.apply.goneM", r, { n: r }), c && tn("redaction.apply.changedM", c, { n: c })]
    : [a && t("redaction.apply.added", { n: a }), r && t("redaction.apply.removed", { n: r }), c && tn("redaction.apply.changedF", c, { n: c })];
  return bits.filter(Boolean).join(" · ") || t("redaction.apply.none");
}
