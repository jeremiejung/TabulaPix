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

  const newPersonId = () => "p-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const str = (v) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
  const num = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };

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
  async function persist(list) {
    const env = await sealCarnet({ people: list }, passphrase);
    await chrome.storage.local.set({ [CARNET_KEY]: env });
  }
  // Applique une modification de la liste, la scelle, puis ne l'adopte qu'une fois écrite.
  async function commit(next) {
    requireUnlocked();
    await persist(next);
    if (passphrase === null) return; // verrouillé pendant l'écriture : l'écriture a eu lieu, la mémoire reste vide
    people = next;
    arm();
  }

  const api = {
    LOCK_MS: 15 * 60 * 1000,

    async exists() { return (await readEnvelope()) !== null; },

    async create(pass) {
      if (await api.exists()) throw new Error("exists");
      const env = await sealCarnet({ people: [] }, pass);
      await chrome.storage.local.set({ [CARNET_KEY]: env });
      passphrase = pass;
      people = [];
      arm();
    },

    async unlock(pass) {
      const env = await readEnvelope();
      if (!env) throw new Error("bad-envelope");
      const data = await openCarnet(env, pass);
      passphrase = pass;
      people = Array.isArray(data && data.people) ? data.people : [];
      arm();
    },

    lock() {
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
      requireUnlocked();
      const src = input || {};
      const lastName = str(src.lastName);
      if (!lastName) throw new Error("name-required");
      const prev = src.id ? people.find((p) => p.id === src.id) : null;
      const now = Date.now();
      const person = {
        id: prev ? prev.id : (src.id ? str(src.id) : newPersonId()),
        firstName: str(src.firstName),
        lastName,
        email: str(src.email),
        phone: str(src.phone),
        city: str(src.city),
        country: str(src.country),
        lat: num(src.lat),
        lon: num(src.lon),
        notes: typeof src.notes === "string" ? src.notes.trim() : "",
        created: prev ? prev.created : now,
        modified: prev ? Math.max(now, prev.modified + 1) : now,
      };
      const next = prev ? people.map((p) => (p.id === prev.id ? person : p)) : [...people, person];
      await commit(next);
      return { ...person };
    },

    async remove(id) {
      requireUnlocked();
      const found = people.find((p) => p.id === id);
      if (!found) throw new Error("not-found");
      await commit(people.filter((p) => p.id !== id));
      return { ...found };
    },

    async restore(person) {
      requireUnlocked();
      if (!person || !person.id) throw new Error("bad-person");
      await commit([...people.filter((p) => p.id !== person.id), { ...person }]);
    },

    async changePassphrase(oldP, newP) {
      const env = await readEnvelope();
      if (!env) throw new Error("bad-envelope");
      const data = await openCarnet(env, oldP);
      const list = Array.isArray(data && data.people) ? data.people : [];
      const sealed = await sealCarnet({ people: list }, newP);
      await chrome.storage.local.set({ [CARNET_KEY]: sealed });
      if (passphrase !== null) { passphrase = newP; people = list; arm(); }
    },

    async erase() {
      await chrome.storage.local.remove(CARNET_KEY);
      api.lock();
    },

    touch() { if (passphrase !== null) arm(); },
  };
  return api;
})();
