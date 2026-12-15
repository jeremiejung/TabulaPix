"use strict";
/*
 * Carnet de photographes : fiches, verrou et stockage.
 * Seule l'enveloppe chiffrée va dans chrome.storage.local (clé CARNET_KEY).
 * La phrase secrète et la liste déchiffrée ne vivent qu'en mémoire de la page,
 * le temps du déverrouillage ; lock() les efface. Chaque modification re-scelle
 * tout le carnet, donc un verrou automatique ne perd aucune fiche validée.
 */

const Carnet = (() => {
  const SHARE_KIND = "tabulapix-carnet"; // marque des fichiers exportés
  let passphrase = null; // null = verrouillé
  let people = null;
  let timer = null;
  let gen = 0; // incrémenté à chaque lock() : une écriture lancée avant ne repeuple pas la mémoire
  let chain = Promise.resolve(); // file unique : toutes les écritures passent l'une après l'autre

  const enqueue = (fn) => {
    const r = chain.then(fn);
    chain = r.catch(() => {}); // un échec ne bloque pas la file
    return r;
  };

  const newPersonId = () => "p-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const str = (v) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
  const num = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const ts = (v, dflt) => (typeof v === "number" && Number.isFinite(v) ? v : dflt);

  // Seuls les champs de la fiche sont gardés, texte nettoyé. Sans nom : name-required.
  function normalize(src) {
    const s = src || {};
    const lastName = str(s.lastName);
    if (!lastName) throw new Error("name-required");
    return {
      id: str(s.id),
      firstName: str(s.firstName),
      lastName,
      email: str(s.email),
      phone: str(s.phone),
      city: str(s.city),
      country: str(s.country),
      lat: num(s.lat),
      lon: num(s.lon),
      notes: typeof s.notes === "string" ? s.notes.trim() : "",
    };
  }

  function arm() {
    clearTimeout(timer);
    timer = setTimeout(() => api.lock(), api.LOCK_MS);
  }
  function requireUnlocked() {
    if (passphrase === null) throw new Error("locked");
  }
  async function readEnvelope() {
    const data = await chrome.storage.local.get(CARNET_KEY);
    return data[CARNET_KEY] || null;
  }
  async function openList(env, pass) {
    const data = await openCarnet(env, pass);
    if (!data || !Array.isArray(data.people)) throw new Error("bad-envelope");
    return data.people;
  }

  // Modification validée : exécutée dans la file, à partir de la liste à jour.
  // `fn(base)` renvoie { next, result }. L'écriture a toujours lieu, même si le
  // verrou est tombé entre-temps ; la mémoire n'est mise à jour que si rien n'a verrouillé.
  function mutate(fn) {
    requireUnlocked();
    const myGen = gen, myPass = passphrase;
    return enqueue(async () => {
      const sameSession = gen === myGen && passphrase !== null;
      const pass = sameSession ? passphrase : myPass;
      let base;
      if (sameSession && people) base = people;
      else {
        const env = await readEnvelope();
        if (!env) throw new Error("locked");
        base = await openList(env, pass);
      }
      const { next, result } = fn(base);
      const env = await sealCarnet({ people: next }, pass);
      await chrome.storage.local.set({ [CARNET_KEY]: env });
      if (gen === myGen && passphrase !== null) { people = next; arm(); }
      return result;
    });
  }

  // Import : le fichier doit être un carnet TabulaPix (kind) avant tout déchiffrement,
  // et son contenu une liste de fiches valables. Tout défaut : bad-envelope.
  async function openShared(env, filePass) {
    if (!env || typeof env !== "object" || env.kind !== SHARE_KIND) throw new Error("bad-envelope");
    const list = await openList(env, filePass);
    const seen = new Set();
    return list.map((raw) => {
      let f;
      try { f = normalize(raw); } catch { throw new Error("bad-envelope"); }
      const modified = ts(raw.modified, 0);
      let id = f.id;
      if (!id || seen.has(id)) id = newPersonId();
      seen.add(id);
      return { ...f, id, created: ts(raw.created, modified), modified };
    });
  }

  const nameKey = (p) => (p.firstName + "\n" + p.lastName).toLowerCase();
  const sameFields = (a, b) => ["firstName", "lastName", "email", "phone", "city", "country", "lat", "lon", "notes"].every((k) => a[k] === b[k]);
  // Doublon : même id, sinon même nom ET même email (non vide).
  function findDuplicate(list, p) { // `list` : le carnet local d'origine seulement
    const byId = list.findIndex((x) => x.id === p.id);
    if (byId >= 0) return byId;
    if (!p.email) return -1;
    return list.findIndex((x) => x.email && x.email.toLowerCase() === p.email.toLowerCase() && nameKey(x) === nameKey(p));
  }
  // La plus récente l'emporte, le local à égalité ; la gagnante garde l'id local.
  function mergeAdd(local, incoming) {
    const next = local.map((p) => ({ ...p }));
    const added = [], updated = [];
    let unchanged = 0;
    for (const p of incoming) {
      const i = findDuplicate(local, p); // jamais parmi les fiches déjà venues du même fichier
      if (i < 0) { next.push({ ...p }); added.push({ ...p }); continue; }
      const cur = next[i];
      if (p.modified > cur.modified && !sameFields(p, cur)) {
        next[i] = { ...p, id: cur.id, created: cur.created };
        updated.push({ ...next[i] });
      } else unchanged++;
    }
    return { next, added, updated, unchanged };
  }

  const api = {
    LOCK_MS: 15 * 60 * 1000,

    async exists() { return (await readEnvelope()) !== null; },

    // Fichier à partager : tout le carnet, scellé avec la phrase du fichier (pas celle du carnet).
    exportSealed(filePass) {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        const env = await sealCarnet({ people: people.map((p) => ({ ...p })) }, filePass);
        return { kind: SHARE_KIND, ...env };
      });
    },

    // Ce qu'un import changerait, sans rien écrire. `removed` : fiches locales que « remplacer » retirerait.
    previewImport(env, filePass) {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        const incoming = await openShared(env, filePass);
        requireUnlocked();
        const { added, updated, unchanged } = mergeAdd(people, incoming);
        const ids = new Set(incoming.map((p) => p.id));
        return { added, updated, unchanged, removed: people.filter((p) => !ids.has(p.id)).length };
      });
    },

    // « add » : fusion ; « replace » : le carnet devient exactement le fichier. Dans les deux cas
    // la file d'écriture, normalize et la phrase de l'utilisateur sont ceux d'une modification ordinaire.
    async applyImport(env, filePass, mode) {
      if (mode !== "add" && mode !== "replace") throw new Error("bad-mode");
      requireUnlocked();
      const incoming = await openShared(env, filePass);
      return mutate((base) => ({ next: mode === "replace" ? incoming : mergeAdd(base, incoming).next, result: undefined }));
    },

    create(pass) {
      return enqueue(async () => {
        if (await readEnvelope()) throw new Error("exists");
        const env = await sealCarnet({ people: [] }, pass);
        await chrome.storage.local.set({ [CARNET_KEY]: env });
        passphrase = pass;
        people = [];
        arm();
      });
    },

    unlock(pass) {
      return enqueue(async () => {
        const env = await readEnvelope();
        if (!env) throw new Error("bad-envelope");
        const list = await openList(env, pass);
        passphrase = pass;
        people = list;
        arm();
      });
    },

    lock() {
      gen++;
      clearTimeout(timer);
      timer = null;
      passphrase = null;
      people = null;
    },

    isUnlocked() { return passphrase !== null; },

    list() {
      requireUnlocked();
      return people.map((p) => ({ ...p }));
    },

    async save(input) {
      const f = normalize(input);
      return mutate((base) => {
        const prev = f.id ? base.find((p) => p.id === f.id) : null;
        const now = Date.now();
        const person = {
          ...f,
          id: prev ? prev.id : (f.id || newPersonId()),
          created: prev ? prev.created : now,
          modified: prev ? Math.max(now, prev.modified + 1) : now,
        };
        const next = prev ? base.map((p) => (p.id === prev.id ? person : p)) : [...base, person];
        return { next, result: { ...person } };
      });
    },

    async remove(id) {
      return mutate((base) => {
        const found = base.find((p) => p.id === id);
        if (!found) throw new Error("not-found");
        return { next: base.filter((p) => p.id !== id), result: { ...found } };
      });
    },

    async restore(person) {
      const f = normalize(person);
      if (!f.id) throw new Error("bad-person");
      const now = Date.now();
      const full = { ...f, created: ts(person.created, now), modified: ts(person.modified, now) };
      return mutate((base) => ({ next: [...base.filter((p) => p.id !== full.id), full], result: undefined }));
    },

    changePassphrase(oldP, newP) {
      return enqueue(async () => {
        const env = await readEnvelope();
        if (!env) throw new Error("bad-envelope");
        const list = await openList(env, oldP);
        const sealed = await sealCarnet({ people: list }, newP);
        await chrome.storage.local.set({ [CARNET_KEY]: sealed });
        if (passphrase !== null) { passphrase = newP; people = list; arm(); }
      });
    },

    erase() {
      return enqueue(async () => {
        await chrome.storage.local.remove(CARNET_KEY);
        api.lock();
      });
    },

    touch() { if (passphrase !== null) arm(); },
  };
  return api;
})();
