// Fichier de rédaction : ce qu'appliquer une configuration écrirait sur cet ordinateur, calculé sans rien écrire. Un
// seul chemin pour les deux côtés : l'iconographe qui applique une version (popup-redaction.js, redactionCompute) et
// l'admin qui reprend la dernière version partagée (redaction.js). Fusion à trois points (redaction-merge.js), puis
// import en mode « remplacer » des parties concernées (mergeConfigImport, shared.js) : l'état d'affichage personnel
// (cases, éléments masqués, dossiers repliés) n'est jamais changé, ni les pastilles « Nouveau ».
//   current : tout chrome.storage.local ; local : buildConfigExport(EXPORT_PARTS) ;
//   base : { agencies?, folders?, selections?, settings?, agencyFolders? } (la version de départ de chaque partie ; {}
//     la première fois : tout est nouveau, et un élément d'ici touché à la main qui diffère est un conflit) ;
//   next : la configuration du fichier (payload.config) ; parts : parties à appliquer (hors carnet) ;
//   take : { partie: Set(ids) } des conflits dont la version de la rédaction est reprise ; options : réglages d'adresse.
// Rend { write, conflicts, effect, renamed, result } : write, les clés de chrome.storage.local à écrire (rien de la
// confiance ni des bases : à l'appelant) ; conflicts : [{ part, id, kind, local, theirs }] ; effect.folders : ce que
// l'application change vraiment dans les dossiers d'ici ; result : la configuration fusionnée, au format du fichier.
async function redactionPlan({ current, local, base = {}, next, parts, take = {}, options = {} }) {
  const config = parts.filter((p) => REDACTION_PARTS.includes(p));
  const nextOf = (part) => redactionObj(next)[part];
  base = { ...redactionObj(base) };
  const conflicts = [];
  const merge = (part, mine) => {
    const m = redactionMerge(mine, base[part] === undefined ? null : base[part], nextOf(part), part, { take: take[part] || new Set(), options });
    for (const c of m.conflicts) conflicts.push({ part, ...c });
    return m;
  };
  const file = { agencies: local.agencies, folders: local.folders, selections: local.selections || [], settings: local.settings };
  let renamed = {};
  // Dossier des agences : la rédaction ne le donne qu'avec sa partie Dossiers. Sans elle, son fichier n'en dit rien et
  // le rangement d'ici reste tel quel (keep). Base sans dossiers (version appliquée sans la partie Dossiers) : le dossier
  // de la base ne dit rien non plus ; celui d'ici y est reporté, pour qu'une agence rangée ici ne compte pas comme touchée.
  const fileFolders = redactionHasFolders(redactionObj(next));
  const nextFolders = fileFolders && config.includes("folders"); // Dossiers décochés : le rangement d'ici reste aussi
  const baseFolders = typeof base.agencyFolders === "boolean" ? base.agencyFolders : redactionHasFolders({ agencies: base.agencies });
  if (config.includes("agencies")) {
    const localFolder = new Map(local.agencies.map((a) => [a.id, a.folder]));
    if (!baseFolders && Array.isArray(base.agencies)) {
      base.agencies = base.agencies.map((b) => { const { folder: _f, ...x } = b; const f = localFolder.get(b.id); return f === undefined ? x : { ...x, folder: f }; });
    }
    // Agence restée hors dossier parce que le dossier de la rédaction n'existe pas ici (Dossiers pas encore appliqué) :
    // comparée avec le dossier de sa base, elle compte comme non touchée ; le rangement se fera avec les dossiers.
    const here = new Set(local.folders.map((f) => f.id));
    const baseAg = new Map(redactionList(base.agencies).map((a) => [a.id, a]));
    const mine = local.agencies.map((a) => {
      const b = baseAg.get(a.id);
      return b && b.folder !== undefined && a.folder === undefined && !here.has(b.folder) ? { ...a, folder: b.folder } : a;
    });
    const m = redactionMerge(mine, base.agencies === undefined ? null : base.agencies, nextOf("agencies"), "agencies",
      { take: take.agencies || new Set(), options, keep: nextFolders ? [] : ["folder"] });
    for (const c of m.conflicts) conflicts.push({ part: "agencies", ...c });
    file.agencies = m.result;
    renamed = m.renamed;
  }
  // Agences reconnues sous l'id de la rédaction : les sélections d'ici suivent avant leur propre fusion.
  file.selections = file.selections.map((s) => ({ ...s, agencies: s.agencies.map((id) => renamed[id] || id) }));
  if (config.includes("folders")) file.folders = merge("folders", local.folders).result;
  if (config.includes("selections")) file.selections = merge("selections", file.selections).result;
  if (config.includes("settings")) {
    const merged = merge("settings", local.settings).result;
    // Options : celles de la rédaction s'ajoutent à celles d'ici (une option qu'elle ne donne pas reste).
    file.settings = { ...merged, options: { ...redactionObj(local.settings.options), ...redactionObj(redactionObj(nextOf("settings")).options) } };
  }

  const write = {};
  // Ce que l'application change vraiment dans les dossiers d'ici : dossiers ajoutés, retirés, renommés ou recolorés, et
  // agences rangées autrement. Comparé à l'état du poste, pas à la version précédente de la rédaction.
  const effect = { folders: { added: 0, removed: 0, changed: 0, moved: 0, out: 0 } };
  if (config.length) {
    // Avec les agences, les dossiers sont repris tels quels (ou fusionnés) pour que le rangement suive chaque agence.
    const importParts = config.includes("agencies") && !config.includes("folders") ? [...config, "folders"] : config;
    const builtins = new Set(file.agencies.filter((a) => a.builtin === true).map((a) => a.id));
    const parsed = parseConfigImport({
      format: CONFIG_FORMAT, formatVersion: CONFIG_FORMAT_VERSION_BASE, minReaderVersion: 2, contains: importParts,
      settings: file.settings, folders: file.folders, agencies: file.agencies, selections: file.selections,
      removedBuiltins: config.includes("agencies") ? AGENCIES.filter((a) => !builtins.has(a.id)).map((a) => a.id) : local.removedBuiltins,
    });
    if (parsed.error) throw new Error("configuration fusionnée illisible : " + parsed.error);
    const cur = redactionRenameIds(current, renamed);
    const { storage } = mergeConfigImport(cur, parsed, { mode: "replace", parts: importParts });
    // Les pastilles « Nouveau » des agences restent : une mise à jour n'est pas un remplacement de la configuration.
    if (cur[NEW_KEY]) storage[NEW_KEY] = cur[NEW_KEY]; else delete storage[NEW_KEY];
    Object.assign(write, storage);
    if (storage[FOLDERS_KEY]) {
      const before = new Map(local.folders.map((f) => [f.id, f]));
      const after = cleanFolders(storage[FOLDERS_KEY]);
      const afterIds = new Set(after.map((f) => f.id));
      const fx = effect.folders;
      fx.added = after.filter((f) => !before.has(f.id)).length;
      fx.removed = [...before.keys()].filter((id) => !afterIds.has(id)).length;
      fx.changed = after.filter((f) => before.has(f.id) && !redactionSame(before.get(f.id), f, "folders")).length;
      const ren = (id) => renamed[id] || id;
      const was = Object.fromEntries(local.agencies.filter((a) => a.folder).map((a) => [ren(a.id), a.folder]));
      const now = Object.fromEntries(Object.entries(redactionObj(storage[FOLDER_OF_KEY])).filter(([, f]) => afterIds.has(f)));
      const kept = new Set(redactionList(file.agencies).map((a) => a.id));
      Object.assign(fx, redactionFolderMoves(was, now, local.agencies.map((a) => ren(a.id)).filter((id) => kept.has(id))));
    }
  }
  return { write, conflicts, effect, renamed, result: file, fileFolders };
}

// Nouvel id des agences reconnues sous un autre id (même site) : dans les cases, l'ordre, les dossiers et les sélections.
function redactionRenameIds(st, renamed) {
  if (!Object.keys(renamed).length) return st;
  const ren = (id) => renamed[id] || id;
  const out = { ...st };
  for (const k of [STORAGE_KEYS.checked, STORAGE_KEYS.order, HIDDEN_KEY]) if (Array.isArray(st[k])) out[k] = st[k].map(ren);
  if (Array.isArray(st[CUSTOM_KEY])) out[CUSTOM_KEY] = st[CUSTOM_KEY].map((a) => (a && renamed[a.id] ? { ...a, id: renamed[a.id] } : a));
  if (redactionIsObj(st[FOLDER_OF_KEY])) out[FOLDER_OF_KEY] = Object.fromEntries(Object.entries(st[FOLDER_OF_KEY]).map(([id, f]) => [ren(id), f]));
  if (Array.isArray(st[SELECTIONS_KEY])) out[SELECTIONS_KEY] = st[SELECTIONS_KEY].map((s) => (s && Array.isArray(s.agencies) ? { ...s, agencies: s.agencies.map(ren) } : s));
  return out;
}

// « Dossiers » : ce que l'application change vraiment ici (effect.folders), dans les mots du dialogue.
function redactionFolderEffectText(fx) {
  return [fx.added && tn("redaction.apply.newM", fx.added, { n: fx.added }), fx.removed && tn("redaction.apply.goneM", fx.removed, { n: fx.removed }),
    fx.changed && tn("redaction.apply.changedM", fx.changed, { n: fx.changed }), ...redactionMovesBits(fx)].filter(Boolean).join(" · ");
}

// Nom affiché d'un conflit : celui de la version d'ici, sinon de la rédaction, sinon de l'agence fournie.
function redactionConflictName(c) {
  const item = c.local || c.theirs || {};
  return String(item.name || (c.part === "agencies" && (AGENCIES.find((a) => a.id === c.id) || {}).name) || c.id);
}
