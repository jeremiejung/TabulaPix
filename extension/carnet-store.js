"use strict";
/*
 * Carnet de photographes : fiches, verrou et stockage.
 * Seule l'enveloppe chiffrée va dans chrome.storage.local (clé CARNET_KEY).
 * La phrase secrète et la liste déchiffrée ne vivent qu'en mémoire de la page,
 * le temps du déverrouillage ; lock() les efface. Chaque modification re-scelle
 * tout le carnet, donc un verrou automatique ne perd aucune fiche validée.
 */

const Carnet = (() => {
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

  const api = {
    LOCK_MS: 15 * 60 * 1000,

    async exists() { return (await readEnvelope()) !== null; },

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
