"use strict";
/*
 * Carnet de photographes : fiches, verrou et stockage.
 * Seule l'enveloppe chiffrée va dans chrome.storage.local (clé CARNET_KEY).
 * La phrase secrète ne sert qu'au déverrouillage : la page garde en mémoire la clé tirée (Argon2id, 32 octets)
 * et la liste déchiffrée, le temps du déverrouillage ; lock() les efface.
 * Clé de session : tant que le carnet est ouvert (délai d'inactivité réglé), les 32 octets de la clé, son sel et
 * l'heure d'expiration sont aussi gardés dans chrome.storage.session (mémoire de Chrome, jamais sur le disque,
 * accès réservé aux pages de l'extension : niveau d'accès par défaut, TRUSTED_CONTEXTS) ; un rechargement de la
 * page rouvre alors le carnet sans la phrase (resume). Effacée au verrou, à l'expiration, à l'effacement, quand
 * le carnet change ailleurs ou est désactivé ; rien n'est gardé avec « À la fermeture de l'onglet ». Chaque modification re-scelle
 * tout le carnet, donc un verrou automatique ne perd aucune fiche validée.
 * Deux écrivains (deux onglets, les Options) : juste avant d'écrire, la file relit le stockage et
 * n'écrit que si l'enveloppe est encore celle que cette page a lue ou écrite en dernier ; sinon
 * rien n'est écrit (stale, ou erased si le carnet a été effacé) et le carnet se verrouille.
 */

const Carnet = (() => {
  let sess = null; // null = verrouillé ; sinon { key, raw, salt, kdf } : la clé de la session et ce qui la décrit
  const SESSION_KEY = "carnetSessionKey"; // dans chrome.storage.session
  let savedAt = 0;
  let people = null;
  let timer = null;
  let gen = 0; // incrémenté à chaque lock() : une écriture lancée avant ne repeuple pas la mémoire
  let chain = Promise.resolve(); // file unique : toutes les écritures passent l'une après l'autre
  let known = null; // champ `data` de l'enveloppe que cette page a lue ou écrite en dernier
  const written = []; // `data` des dernières enveloppes écrites par cette page (avis de stockage)
  let lastActivity = Date.now(); // dernière action : le verrou d'inactivité tient même après une mise en veille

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
  const inRange = (lat, lon) => lat !== null && lon !== null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  const ts = (v, dflt) => (typeof v === "number" && Number.isFinite(v) ? v : dflt);

  const MAX_PLACES = 5;
  // Un lieu : ville, pays et point (lat et lon ensemble, ou ni l'un ni l'autre). Sans ville ni point : null.
  // Un pays entier (« tout le pays ») : whole: true (strictement), sans ville, avec un code pays ISO2 ; son point est
  // celui de la capitale, indicatif. whole absent veut dire faux (anciennes fiches inchangées).
  function normPlace(src) {
    const s = src && typeof src === "object" ? src : {};
    let lat = num(s.lat), lon = num(s.lon);
    if (!inRange(lat, lon)) lat = lon = null; // hors limites (ou à moitié) : le lieu n'a pas de point
    const country = str(s.country);
    if (s.whole === true && /^[A-Za-z]{2}$/.test(country)) return { city: "", country: country.toUpperCase(), lat, lon, whole: true };
    const city = str(s.city);
    return city || lat !== null ? { city, country, lat, lon } : null;
  }
  // Lieux d'une fiche, le principal d'abord. Sans `places` (ou liste vide : anciennes fiches, anciens
  // fichiers), le lieu vient des champs city, country, lat, lon. Au plus MAX_PLACES, doublons exacts retirés.
  // Une liste `places` non vide mais sans aucun lieu valable compte aussi comme absente. Si les champs à plat
  // et places[0] diffèrent, places[0] l'emporte (les champs à plat n'en sont que la copie).
  function normPlaces(s) {
    const listed = Array.isArray(s.places) && s.places.length ? collectPlaces(s.places) : [];
    return listed.length ? listed : collectPlaces([s]);
  }
  function collectPlaces(raw) {
    const out = [], seen = new Set();
    for (const r of raw) {
      const pl = normPlace(r);
      if (!pl) continue;
      const k = pl.whole ? "whole|" + pl.country : [pl.city.toLowerCase(), pl.country.toUpperCase(), pl.lat, pl.lon].join("|"); // un pays entier une fois
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(pl);
      if (out.length === MAX_PLACES) break;
    }
    return out;
  }

  // Seuls les champs de la fiche sont gardés, texte nettoyé. Sans nom : name-required.
  // city, country, lat, lon restent à plat, copie du lieu principal (places[0]) : une version
  // antérieure qui lit la fiche garde au moins ce lieu.
  // Téléphone, `phones` : "entry" (formulaire, import vCard ou d'un fichier : la fiche entre) lit un numéro
  // national avec un pays par défaut ; "keep" (lecture du carnet, annulation d'une suppression) ne met en forme
  // qu'un numéro déjà international (+ ou 00) et garde tout autre numéro tel qu'enregistré, sans deviner de pays.
  // Fiche qui entre (formulaire, fichier, code) : longueurs plafonnées comme à l'import vCard, pour qu'aucune
  // entrée n'apporte un texte démesuré. Une fiche déjà enregistrée ("keep") n'est jamais rognée.
  const FIELD_MAX = { name: 200, email: 200, phone: 50, notes: 10000 };
  function normalize(src, phones = "entry") {
    const s = src || {};
    const cap = phones === "entry" ? (v, n) => v.slice(0, FIELD_MAX[n]) : (v) => v;
    const lastName = cap(str(s.lastName), "name");
    if (!lastName) throw new Error("name-required");
    const places = normPlaces(s);
    const main = places[0] || { city: "", country: "", lat: null, lon: null };
    const { website, links } = cleanLinks(s.website, s.links); // https seulement ; le reste est écarté
    return {
      id: str(s.id),
      firstName: cap(str(s.firstName), "name"),
      lastName,
      email: cap(str(s.email), "email"),
      // Numéro valable : format international ; sinon tel que tapé. Pays par défaut (entrée seulement) :
      // `phoneRegion` (indice d'un import, non gardé), sinon le lieu principal, sinon la langue de l'interface.
      phone: phones === "entry" ? phoneInfo(cap(str(s.phone), "phone"), str(s.phoneRegion) || main.country).text : phoneIntl(str(s.phone)),
      city: main.city,
      country: main.country,
      lat: main.lat,
      lon: main.lon,
      places: places.map((pl) => ({ ...pl })),
      website,
      links,
      notes: typeof s.notes === "string" ? cap(s.notes.trim(), "notes") : "",
    };
  }
  // Fiche lue dans le carnet enregistré : mise à la forme du jour en mémoire seulement (la prochaine
  // écriture l'enregistre). id, created et modified sont gardés tels quels ; une fiche illisible reste telle quelle.
  function migrate(raw) {
    try { return { ...normalize(raw, "keep"), id: raw.id, created: raw.created, modified: raw.modified }; } catch { return raw; }
  }

  function arm() {
    lastActivity = Date.now();
    clearTimeout(timer);
    timer = api.LOCK_MS > 0 ? setTimeout(() => api.lock(), api.LOCK_MS) : null; // 0 : seulement à la fermeture de l'onglet
    saveSession(false);
  }
  function requireUnlocked() {
    if (sess === null) throw new Error("locked");
  }
  // Clé de session dans chrome.storage.session, l'expiration repoussée avec l'activité (au plus toutes les 15 s).
  function saveSession(force) {
    if (!sess) return;
    if (api.LOCK_MS <= 0) { clearSession(); return; } // « À la fermeture de l'onglet » : rien n'est gardé
    const now = Date.now();
    if (!force && savedAt && now - savedAt < 15000) return;
    savedAt = now;
    const { m, t, p } = sess.kdf;
    chrome.storage.session.set({ [SESSION_KEY]: { k: bytesToBase64(sess.raw), salt: bytesToBase64(sess.salt), m, t, p, exp: lastActivity + api.LOCK_MS } }).catch(() => {});
  }
  function clearSession() {
    savedAt = 0;
    return chrome.storage.session.remove(SESSION_KEY).catch(() => {});
  }
  // Nouvelle clé (création, nouvelle phrase, ancien format) : sel neuf, réglages du jour.
  async function newSession(pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const raw = await carnetArgon2Raw(pass, salt, CARNET_ARGON2);
    return { key: await carnetImportKey(raw), raw, salt, kdf: { ...CARNET_ARGON2 } };
  }
  // Clé de l'enveloppe v2 lue (sel et réglages de l'enveloppe).
  async function envSession(env, pass) {
    const { salt } = carnetEnvelopeParts(env);
    const kdf = { m: env.kdf.m, t: env.kdf.t, p: env.kdf.p };
    const raw = await carnetArgon2Raw(pass, salt, kdf);
    return { key: await carnetImportKey(raw), raw, salt, kdf };
  }
  const seal = (data, s) => sealCarnetWithKey(data, s.key, s.salt, s.kdf);
  async function readEnvelope() {
    const data = await chrome.storage.local.get(CARNET_KEY);
    return data[CARNET_KEY] || null;
  }
  const dataOf = (env) => (env && typeof env.data === "string" ? env.data : null);
  // Juste avant d'écrire (dans la file) : le stockage est-il encore ce que cette page connaît ?
  // `expect` : le `data` attendu. Carnet effacé : erased ; changé ailleurs : stale. Dans les deux
  // cas rien n'est écrit et le carnet se verrouille.
  async function guard(expect) {
    const cur = dataOf(await readEnvelope());
    if (cur === null) { api.lock(); throw new Error("erased"); }
    if (cur !== expect) { api.lock(); throw new Error("stale"); }
  }
  // Effacement (Options, configuration d'usine) arrivé entre la vérification et la fin de l'écriture : sans cela,
  // l'écriture recréerait le carnet effacé. L'effacement l'emporte : si le stockage tient encore ce que cette page
  // vient d'écrire, il est retiré de nouveau, et l'écriture finit en « erased » comme si elle était arrivée après.
  let writeInFlight = false, erasedInFlight = false;
  chrome.storage.local.onChanged.addListener((c) => { if (writeInFlight && c[CARNET_KEY] && c[CARNET_KEY].newValue === undefined) erasedInFlight = true; });
  async function write(env) {
    written.push(env.data); // avant l'écriture : l'avis de stockage peut arriver avant la fin de set()
    if (written.length > 20) written.shift();
    writeInFlight = true; erasedInFlight = false;
    try { await chrome.storage.local.set({ [CARNET_KEY]: env }); } finally { writeInFlight = false; }
    if (erasedInFlight) {
      erasedInFlight = false;
      if (dataOf(await readEnvelope()) === env.data) await chrome.storage.local.remove(CARNET_KEY);
      known = null;
      api.lock();
      throw new Error("erased");
    }
    known = env.data;
  }
  async function openList(env, pass) {
    const data = await openCarnet(env, pass);
    if (!data || !Array.isArray(data.people)) throw new Error("bad-envelope");
    return data.people;
  }
  const openPeople = async (env, pass) => (await openList(env, pass)).map(migrate);
  async function openPeopleKey(env, s) {
    const data = await openCarnetWithKey(env, s.key);
    if (!data || !Array.isArray(data.people)) throw new Error("bad-envelope");
    return data.people.map(migrate);
  }
  // Migration v1 → v2 : seulement si le carnet est toujours ouvert dans la même session et inchangé ailleurs (guard).
  // Re-scelle le contenu déchiffré tel quel (`raw`), pas la liste mise à la forme du jour : déverrouiller seul ne
  // change aucune fiche (une fiche illisible ou un champ inconnu restent tels quels).
  async function resealV1(myGen, raw) {
    if (gen !== myGen || sess === null) return;
    const s = sess, expect = known;
    const env = await seal(raw, s);
    if (gen !== myGen || sess === null) return;
    await guard(expect);
    await write(env);
  }

  // Modification validée : exécutée dans la file, à partir de la liste à jour.
  // `fn(base)` renvoie { next, result }. L'écriture a lieu même si le verrou d'inactivité est
  // tombé entre-temps, mais seulement si le carnet enregistré n'a pas changé ailleurs (guard) ;
  // la mémoire n'est mise à jour que si rien n'a verrouillé.
  function mutate(fn) {
    requireUnlocked();
    const myGen = gen, mySess = sess;
    return enqueue(async () => {
      const sameSession = gen === myGen && sess !== null;
      const s = sameSession ? sess : mySess;
      const expect = known;
      let base;
      if (sameSession && people) base = people;
      else {
        const env = await readEnvelope();
        if (!env) throw new Error("erased");
        if (dataOf(env) !== expect) { api.lock(); throw new Error("stale"); }
        base = await openPeopleKey(env, s);
      }
      const { next, result } = fn(base);
      const env = await seal({ people: next }, s);
      await guard(expect);
      await write(env);
      if (gen === myGen && sess !== null) { people = next; arm(); }
      return result;
    });
  }

  // Import : le fichier doit être un carnet TabulaPix (kind) avant tout déchiffrement,
  // et son contenu une liste de fiches valables. Tout défaut : bad-envelope.
  async function openShared(env, filePass) {
    if (!env || typeof env !== "object" || (env.kind !== CARNET_FILE_KIND && env.kind !== CARNET_PLAIN_KIND)) throw new Error("bad-envelope");
    // Code en clair (carnet-share.js, parseCarnetCode) : les fiches telles quelles, passées par normalize comme le reste.
    const list = env.kind === CARNET_PLAIN_KIND ? (Array.isArray(env.people) ? env.people : null) : await openList(env, filePass);
    if (!list) throw new Error("bad-envelope");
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
  const SAME_KEYS = ["firstName", "lastName", "email", "phone", "city", "country", "lat", "lon", "places", "website", "links", "notes"];
  const sameFields = (a, b) => SAME_KEYS.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));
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

  // Contacts venus d'ailleurs (vCard). Même nom (prénom et nom, sans tenir compte de la casse, nameKey), et :
  //  (a) même email non vide (sans tenir compte de la casse) ;
  //  (b) ou même clé de téléphone : les chiffres seuls, les 9 derniers s'il y en a 9 ou plus, tous de 6 à 8,
  //      aucune clé en dessous de 6 (« +33 6 12 34 56 78 » = « 06 12 34 56 78 ») ; des emails différents
  //      n'empêchent pas (b) ;
  //  (c) ou ni email ni téléphone des deux côtés.
  function phoneKey(s) {
    const d = s.replace(/[^0-9]/g, "");
    return d.length >= 9 ? d.slice(-9) : d.length >= 6 ? d : "";
  }
  function isContactDup(x, p) {
    if (p.email && x.email && p.email.toLowerCase() === x.email.toLowerCase()) return true;
    const kp = phoneKey(p.phone), kx = phoneKey(x.phone);
    if (kp && kp === kx) return true;
    return !p.email && !x.email && !p.phone && !x.phone;
  }
  // Partage `incoming` (déjà normalisées) entre nouvelles et doublons, contre `base` et les nouvelles déjà
  // retenues du même import (index par nom). Rien n'est fusionné : un doublon est laissé de côté.
  // `inFile` : doublons d'une autre carte des fichiers, pas d'une fiche locale.
  function splitContacts(base, incoming) {
    const byName = new Map();
    const index = (p, local) => { const k = nameKey(p), l = byName.get(k); if (l) l.push({ p, local }); else byName.set(k, [{ p, local }]); };
    for (const p of base) index(p, true);
    const added = [], duplicates = [];
    let inFile = 0;
    for (const p of incoming) {
      const hit = (byName.get(nameKey(p)) || []).find((x) => isContactDup(x.p, p));
      if (hit) { duplicates.push(p); if (!hit.local) inFile++; } else { added.push(p); index(p, false); }
    }
    return { added, duplicates, inFile };
  }
  const normalizeContacts = (list) => {
    if (!Array.isArray(list)) throw new Error("bad-person");
    return list.map((raw) => { const f = normalize(raw); return { ...f, id: "" }; });
  };

  const api = {
    LOCK_MS: CARNET_LOCK_DEFAULT * 60 * 1000, // réglable (carnetLockMinutes) : setLockMinutes ; 0 = jamais par inactivité

    // Nouveau délai (Options ou bandeau du carnet) : pris tout de suite, compté depuis la dernière action.
    setLockMinutes(min) {
      api.LOCK_MS = carnetLockMinutes(min) * 60 * 1000;
      if (sess === null) return;
      saveSession(true); // délai changé : l'expiration gardée suit (0 : la clé gardée est effacée)
      clearTimeout(timer);
      timer = api.LOCK_MS > 0 ? setTimeout(() => api.lock(), Math.max(0, lastActivity + api.LOCK_MS - Date.now())) : null;
    },
    MAX_PLACES,
    normalize, // pour les tests et l'aperçu : la fiche telle qu'elle serait enregistrée

    async exists() { return (await readEnvelope()) !== null; },

    // Fichier qui s'ouvre avec la phrase du carnet : scellé avec la clé de la session (aucune phrase demandée), le sel
    // et les réglages Argon2id du carnet dans son en-tête, un iv neuf. Même format qu'un fichier à sa propre phrase :
    // à l'import, la phrase du carnet retrouve la même clé. Après un changement de phrase, il s'ouvre toujours avec l'ancienne.
    exportKeep(ids = null) {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        const env = await seal({ people: people.filter((p) => !ids || ids.includes(p.id)).map((p) => ({ ...p })) }, sess);
        return { kind: CARNET_FILE_KIND, ...env };
      });
    },

    // Fichier à sa propre phrase : tout le carnet (ou les fiches `ids`), scellé avec la phrase du fichier (sel neuf).
    exportSealed(filePass, ids = null) {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        const env = await sealCarnet({ people: people.filter((p) => !ids || ids.includes(p.id)).map((p) => ({ ...p })) }, filePass);
        return { kind: CARNET_FILE_KIND, ...env };
      });
    },

    // Ce qu'un import changerait, sans rien écrire. Pour « remplacer » (le carnet devient le fichier), les fiches
    // sont rapprochées comme pour « ajouter » (même id, sinon même e-mail et même nom), l'id d'abord :
    // `removed` / `lost` : fiches locales absentes du fichier ; `reverted` : rapprochées mais différentes ;
    // `brought` : nombre de fiches du fichier qui n'existent pas ici ; `total` : fiches du fichier.
    previewImport(env, filePass) {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        const incoming = await openShared(env, filePass);
        requireUnlocked();
        const { added, updated, unchanged } = mergeAdd(people, incoming);
        const match = new Map(), rest = []; // rang local → fiche du fichier
        for (const p of incoming) {
          const i = people.findIndex((x) => x.id === p.id);
          if (i >= 0 && !match.has(i)) match.set(i, p); else rest.push(p);
        }
        let brought = 0;
        for (const p of rest) {
          const i = findDuplicate(people, p);
          if (i >= 0 && !match.has(i)) match.set(i, p); else brought++;
        }
        const lost = people.filter((_, i) => !match.has(i)).map((p) => ({ ...p }));
        const reverted = people.filter((p, i) => match.has(i) && !sameFields(p, match.get(i))).map((p) => ({ ...p }));
        return { added, updated, unchanged, removed: lost.length, lost, reverted, brought, total: incoming.length };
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

    // Aperçu d'un import de contacts : ce qui serait ajouté, ce qui est déjà présent. N'écrit rien.
    previewContacts(list) {
      requireUnlocked();
      const incoming = normalizeContacts(list);
      return enqueue(async () => {
        requireUnlocked();
        const { added, duplicates, inFile } = splitContacts(people, incoming);
        return { added: added.map((p) => ({ ...p })), duplicates: duplicates.map((p) => ({ ...p })), inFile };
      });
    },

    // Ajoute des contacts (vCard) en une seule écriture, par la file ordinaire : normalize, doublons
    // laissés de côté (rien de local n'est modifié), id, created et modified neufs pour chaque fiche.
    async addMany(list) {
      requireUnlocked();
      const incoming = normalizeContacts(list);
      return mutate((base) => {
        const { added, duplicates } = splitContacts(base, incoming);
        const now = Date.now();
        const ids = new Set(base.map((p) => p.id));
        const fresh = added.map((p) => {
          let id;
          do id = newPersonId(); while (ids.has(id)); // plusieurs fiches dans la même milliseconde
          ids.add(id);
          return { ...p, id, created: now, modified: now };
        });
        return { next: [...base, ...fresh], result: { added: fresh.map((p) => ({ ...p })), duplicates: duplicates.length } };
      });
    },

    create(pass) {
      return enqueue(async () => {
        if (await readEnvelope()) throw new Error("exists");
        const s = await newSession(pass);
        const env = await seal({ people: [] }, s);
        if (await readEnvelope()) throw new Error("exists"); // créé ailleurs pendant le chiffrement
        await write(env);
        sess = s;
        people = [];
        arm();
        saveSession(true);
      });
    },

    unlock(pass) {
      return enqueue(async () => {
        const env = await readEnvelope();
        if (!env) throw new Error("bad-envelope");
        let raw, s;
        if (env.v === 2) {
          try { s = await envSession(env, pass); } catch (e) { throw e && e.message === "kdf-failed" ? e : new Error("bad-envelope"); }
          raw = await openCarnetWithKey(env, s.key);
        } else {
          raw = await openCarnet(env, pass); // v1 (PBKDF2) : réécrit tout de suite en v2, avec une clé neuve
          s = await newSession(pass);
        }
        if (!raw || !Array.isArray(raw.people)) throw new Error("bad-envelope");
        sess = s;
        people = raw.people.map(migrate); // fiches mises à la forme du jour en mémoire seulement
        known = dataOf(env);
        arm();
        saveSession(true);
        // Ancien carnet (v1, PBKDF2) : re-scellé une fois en v2 (Argon2id), par la file, juste après le déverrouillage.
        const g = gen; // la session de ce déverrouillage : un verrou entre-temps annule la migration
        if (env.v === 1) enqueue(() => resealV1(g, raw)).catch(() => {}); // échec : il reste en v1, réessayé au prochain déverrouillage
      });
    },

    // keepSession : la page s'en va (rechargement, fermeture de l'onglet) ; la clé de session reste pour un rechargement.
    lock(keepSession = false) {
      gen++;
      clearTimeout(timer);
      timer = null;
      sess = null;
      people = null;
      if (!keepSession) clearSession();
    },

    isUnlocked() { return sess !== null; },

    // Au chargement de la page : une clé de session gardée, non expirée, qui ouvre l'enveloppe enregistrée,
    // rouvre le carnet sans la phrase. Sinon (expirée, enveloppe changée, délai « onglet ») : effacée, false.
    resume() {
      if (sess !== null) return Promise.resolve(true);
      return enqueue(async () => {
        let st;
        try { st = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY]; } catch { return false; }
        if (!st) return false;
        try {
          if (api.LOCK_MS <= 0 || !(st.exp > Date.now())) throw new Error("expired");
          const env = await readEnvelope();
          if (!env || env.v !== 2 || env.kdf.salt !== st.salt || env.kdf.m !== st.m || env.kdf.t !== st.t || env.kdf.p !== st.p) throw new Error("stale");
          const raw = base64ToBytes(st.k);
          if (raw.length !== 32) throw new Error("bad");
          const s = { key: await carnetImportKey(raw), raw, salt: base64ToBytes(st.salt), kdf: { m: st.m, t: st.t, p: st.p } };
          const list = await openPeopleKey(env, s);
          if (sess !== null) return true;
          sess = s; people = list; known = dataOf(env);
          arm();
          saveSession(true);
          return true;
        } catch { await clearSession(); return false; }
      });
    },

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
      const f = normalize(person, "keep"); // fiche déjà enregistrée : son numéro n'est pas relu
      if (!f.id) throw new Error("bad-person");
      const now = Date.now();
      const full = { ...f, created: ts(person.created, now), modified: ts(person.modified, now) };
      return mutate((base) => ({ next: [...base.filter((p) => p.id !== full.id), full], result: undefined }));
    },

    // Carnet ouvert : la phrase change sur l'enveloppe que la page connaît, sinon stale.
    changePassphrase(oldP, newP) {
      const myGen = gen;
      return enqueue(async () => {
        const env = await readEnvelope();
        if (!env) throw new Error(sess !== null || known !== null ? "erased" : "bad-envelope");
        const open = gen === myGen && sess !== null;
        if (open && dataOf(env) !== known) { api.lock(); throw new Error("stale"); }
        const list = await openPeople(env, oldP);
        const ns = await newSession(newP);
        const sealed = await seal({ people: list }, ns);
        await guard(dataOf(env));
        await write(sealed);
        if (gen === myGen && sess !== null) { sess = ns; people = list; arm(); saveSession(true); } // la nouvelle clé gardée à la place
      });
    },

    erase() {
      return enqueue(async () => {
        await chrome.storage.local.remove(CARNET_KEY);
        known = null;
        api.lock();
      });
    },

    touch() { if (sess !== null) arm(); },

    // Verrou d'inactivité vérifié à l'horloge (appelé chaque seconde par la page) : un minuteur
    // suspendu pendant la mise en veille ne retarde pas le verrou.
    checkIdle() { if (sess !== null && api.LOCK_MS > 0 && Date.now() - lastActivity >= api.LOCK_MS) api.lock(); },

    // L'enveloppe `newValue` d'un avis de stockage vient-elle de cette page (écrite, ou déjà lue) ?
    isOwnWrite(env) { const d = dataOf(env); return d !== null && (d === known || written.includes(d)); },
  };
  return api;
})();
