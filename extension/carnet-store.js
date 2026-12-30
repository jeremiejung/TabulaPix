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
 * Carnet de la rédaction : ses fiches vivent dans les mêmes données chiffrées, marquées source "redaction", avec leur
 * identifiant d'origine (rid), leur révision (rev) et, si le fichier la donne, la date de publication de cette
 * révision (revAt) ; la clé de lecture du code d'invitation (32 octets bruts, pas de phrase) est gardée dans les
 * métadonnées chiffrées (meta.redaction). Elles sont en lecture seule, n'entrent dans aucun export ni aucune opération
 * sur les fiches personnelles (imports, contacts), et une nouvelle version les remplace toutes. Une fiche personnelle
 * qui porte `origin` (version personnelle, kind "copy", ou fiche liée, kind "link") masque la fiche de la rédaction
 * dont elle vient.
 * Secrets de l'admin d'une rédaction : meta.admin = { priv, readKey, book, bookPublished? } (clé privée de signature,
 * clé de lecture, carnet de la rédaction), dans les mêmes données chiffrées. Déverrouiller son carnet ouvre donc
 * l'administration ; changer de phrase les rechiffre avec le reste. meta n'entre dans aucun export ni partage.
 */

const Carnet = (() => {
  let sess = null; // null = verrouillé ; sinon { key, raw, salt, kdf } : la clé de la session et ce qui la décrit
  const SESSION_KEY = "carnetSessionKey"; // dans chrome.storage.session
  let savedAt = 0;
  let people = null;
  let meta = null; // métadonnées chiffrées avec les fiches ({ redaction?, admin? }) ; null = verrouillé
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
  // Origine d'une version personnelle (ou d'une fiche liée) : la rédaction, l'identifiant de sa fiche, la révision vue
  // (et quiet) et d'où vient la version : kind "copy" (copie modifiée) ou "link" (fiche personnelle liée) ; sans kind : "copy".
  function cleanOrigin(o) {
    if (!o || typeof o !== "object") return null;
    const newsroom = str(o.newsroom).slice(0, 100), id = str(o.id);
    if (!id || id.length > 100) return null;
    // quiet : révision de la rédaction pour laquelle la différence n'est plus signalée (fermée, ou « Garder ma version »).
    const quiet = Number.isInteger(o.quiet) && o.quiet >= 0 ? { quiet: o.quiet } : {};
    return { newsroom, id, rev: Number.isInteger(o.rev) && o.rev >= 0 ? o.rev : 0, kind: o.kind === "link" ? "link" : "copy", ...quiet };
  }
  // Date de publication de la révision d'une fiche de la rédaction (ms) : gardée seulement si c'est un nombre valable.
  const cleanRevAt = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? { revAt: v } : {});
  function normalize(src, phones = "entry") {
    const s = src || {};
    const cap = phones === "entry" ? (v, n) => v.slice(0, FIELD_MAX[n]) : (v) => v;
    const lastName = cap(str(s.lastName), "name");
    if (!lastName) throw new Error("name-required");
    const places = normPlaces(s);
    const main = places[0] || { city: "", country: "", lat: null, lon: null };
    const { website, links } = cleanLinks(s.website, s.links); // https seulement ; le reste est écarté
    const origin = cleanOrigin(s.origin);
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
      ...(origin ? { origin } : {}),
    };
  }
  // Fiche lue dans le carnet enregistré : mise à la forme du jour en mémoire seulement (la prochaine
  // écriture l'enregistre). id, created et modified sont gardés tels quels ; une fiche illisible reste telle quelle.
  // Fiche de la rédaction : source, rid et rev gardés (jamais d'origin).
  function migrate(raw) {
    try {
      const f = { ...normalize(raw, "keep"), id: raw.id, created: raw.created, modified: raw.modified };
      if (!isRed(raw)) return f;
      delete f.origin;
      return { ...f, source: CARNET_REDACTION_SOURCE, rid: raw.rid, rev: raw.rev, ...cleanRevAt(raw.revAt) };
    } catch { return raw; }
  }
  const isRed = (p) => Boolean(p) && p.source === CARNET_REDACTION_SOURCE;
  const personalOf = (list) => list.filter((p) => !isRed(p));
  const redactionOf = (list) => list.filter(isRed);
  const cleanMeta = (m) => (m && typeof m === "object" && !Array.isArray(m) ? m : {});
  const withoutOrigin = (p) => { const { origin: _o, ...rest } = p; return rest; };
  // Fiche qui sort du carnet (export, partage d'une fiche choisie) : sans les marques internes de la rédaction.
  const outward = (p) => { const { source: _s, rid: _r, rev: _v, revAt: _t, redaction: _x, ...rest } = p; return rest; };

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
  // L'enveloppe d'un carnet qui contient la rédaction (fiches, clé de lecture ou secrets d'admin) porte redaction: true,
  // seule chose dite en clair : l'export de configuration sait qu'il doit la déchiffrer pour les retirer
  // (carnetExportEnvelope, shared.js).
  async function seal(data, s) {
    const env = await sealCarnetWithKey(data, s.key, s.salt, s.kdf);
    if ((Array.isArray(data.people) && data.people.some(isRed)) || (data.meta && (data.meta.redaction || data.meta.admin))) env.redaction = true;
    return env;
  }
  const sealData = (list, m, s) => seal(m && Object.keys(m).length ? { people: list, meta: m } : { people: list }, s);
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
  async function openData(env, pass) {
    const data = await openCarnet(env, pass);
    if (!data || !Array.isArray(data.people)) throw new Error("bad-envelope");
    return { people: data.people.map(migrate), meta: cleanMeta(data.meta) };
  }
  async function openDataKey(env, s) {
    const data = await openCarnetWithKey(env, s.key);
    if (!data || !Array.isArray(data.people)) throw new Error("bad-envelope");
    return { people: data.people.map(migrate), meta: cleanMeta(data.meta) };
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
  // `fn(base, baseMeta)` renvoie { next, result, meta? } (meta absent : inchangées ; next === base sans meta : rien à écrire). L'écriture a lieu même si le verrou d'inactivité est
  // tombé entre-temps, mais seulement si le carnet enregistré n'a pas changé ailleurs (guard) ;
  // la mémoire n'est mise à jour que si rien n'a verrouillé.
  function mutate(fn) {
    requireUnlocked();
    const myGen = gen, mySess = sess;
    return enqueue(async () => {
      const sameSession = gen === myGen && sess !== null;
      const s = sameSession ? sess : mySess;
      const expect = known;
      let base, baseMeta;
      if (sameSession && people) { base = people; baseMeta = meta; }
      else {
        const env = await readEnvelope();
        if (!env) throw new Error("erased");
        if (dataOf(env) !== expect) { api.lock(); throw new Error("stale"); }
        ({ people: base, meta: baseMeta } = await openDataKey(env, s));
      }
      const out = fn(base, baseMeta);
      const { next, result } = out;
      const nextMeta = out.meta || baseMeta;
      if (next === base && nextMeta === baseMeta) return result;
      const env = await sealData(next, nextMeta, s);
      await guard(expect);
      await write(env);
      if (gen === myGen && sess !== null) { people = next; meta = nextMeta; arm(); }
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
      if (!id || seen.has(id) || id.startsWith("r-")) id = newPersonId(); // « r- » : réservé aux fiches de la rédaction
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

  // Fiches d'un export : tout le carnet (ids null) = les fiches personnelles seules ; des fiches choisies : celles-là
  // (une fiche de la rédaction choisie se partage), sans les marques internes.
  // Fiches choisies (partage, code) : sans origin non plus ; le carnet entier (sauvegarde) garde le lien.
  const exportList = (ids) => (ids ? people.filter((p) => ids.includes(p.id)).map((p) => withoutOrigin(outward(p))) : personalOf(people).map(outward));

  // Fiches de la rédaction lues dans l'enveloppe déchiffrée : { people: [...] }, chacune avec son identifiant `id`
  // (devient rid) et sa révision `rev`. Une fiche sans nom, sans identifiant ou en double est laissée de côté.
  function readRedactionEntries(data) {
    const list = data && Array.isArray(data.people) ? data.people : null;
    if (!list) throw new Error("bad-envelope");
    const out = [], seen = new Set();
    for (const raw of list) {
      if (!raw || typeof raw !== "object") continue;
      const rid = str(raw.id);
      if (!rid || rid.length > 100 || seen.has(rid)) continue;
      let f;
      try { f = normalize(raw); } catch { continue; }
      delete f.origin;
      seen.add(rid);
      const modified = ts(raw.modified, 0);
      out.push({ ...f, id: "r-" + rid, created: ts(raw.created, modified), modified, source: CARNET_REDACTION_SOURCE, rid, rev: Number.isInteger(raw.rev) && raw.rev >= 0 ? raw.rev : 0, ...cleanRevAt(raw.revAt) });
    }
    return out;
  }
  const REDACTION_PENDING_KEY = "redactionPendingCarnet"; // écrit par popup-redaction.js (partie Carnet cochée)
  // Clé de lecture collée sans carnet ouvert : { newsroomId, keyId, keyRaw (base64url) } dans chrome.storage.session
  // (mémoire de Chrome, jamais sur le disque). Passée dans meta.redaction à la première application réussie.
  const REDACTION_SESSION_KEY = "redactionReadKey";
  // Secrets d'admin : forme vérifiée avant d'écrire (clé privée en base64, clé de lecture en base64url — absente chez
  // un nouvel admin qui ne l'a pas encore apprise —, carnet).
  function cleanAdmin(a) {
    if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error("bad-admin");
    if (typeof a.priv !== "string" || !a.priv || (a.readKey !== undefined && !redactionReadKeyFrom(a.readKey))) throw new Error("bad-admin");
    if (!a.book || typeof a.book !== "object" || !Array.isArray(a.book.people)) throw new Error("bad-admin");
    if (a.bookPublished !== undefined && (!a.bookPublished || typeof a.bookPublished !== "object")) throw new Error("bad-admin");
    return JSON.parse(JSON.stringify(a)); // copie : rien de la page appelante n'est gardé par référence
  }
  const findRed = (list, rid) => list.find((p) => isRed(p) && p.rid === rid);
  const findPersonal = (list, id) => list.find((p) => !isRed(p) && p.id === id);
  // rid des fiches de la rédaction masquées par une fiche personnelle (version personnelle ou fiche liée).
  const maskedRids = (list) => new Set(list.filter((p) => !isRed(p) && p.origin).map((p) => p.origin.id));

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
        const env = await seal({ people: exportList(ids) }, sess);
        return { kind: CARNET_FILE_KIND, ...env };
      });
    },

    // Données quelconques (sauvegarde des droits d'admin) scellées avec la clé de la session : elles s'ouvrent avec la
    // phrase du carnet (openCarnet), comme exportKeep. Rien n'est écrit.
    sealKeep(data) {
      requireUnlocked();
      return enqueue(async () => { requireUnlocked(); return sealCarnetWithKey(data, sess.key, sess.salt, sess.kdf); });
    },

    // Fichier à sa propre phrase : tout le carnet (ou les fiches `ids`), scellé avec la phrase du fichier (sel neuf).
    exportSealed(filePass, ids = null) {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        const env = await sealCarnet({ people: exportList(ids) }, filePass);
        return { kind: CARNET_FILE_KIND, ...env };
      });
    },

    // Ce qu'un import changerait, sans rien écrire. Pour « remplacer » (le carnet devient le fichier), les fiches
    // sont rapprochées comme pour « ajouter » (même id, sinon même e-mail et même nom), l'id d'abord :
    // `removed` / `lost` : fiches locales absentes du fichier ; `reverted` : rapprochées mais différentes ;
    // `brought` : nombre de fiches du fichier qui n'existent pas ici ; `total` : fiches du fichier ; `personal` : fiches
    // personnelles d'ici (0 : carnet vide, « Remplacer » n'a pas lieu d'être).
    previewImport(env, filePass) {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        const incoming = await openShared(env, filePass);
        requireUnlocked();
        const mine = personalOf(people); // les fiches de la rédaction ne sont ni rapprochées ni retirées
        const { added, updated, unchanged } = mergeAdd(mine, incoming);
        const match = new Map(), rest = []; // rang local → fiche du fichier
        for (const p of incoming) {
          const i = mine.findIndex((x) => x.id === p.id);
          if (i >= 0 && !match.has(i)) match.set(i, p); else rest.push(p);
        }
        let brought = 0;
        for (const p of rest) {
          const i = findDuplicate(mine, p);
          if (i >= 0 && !match.has(i)) match.set(i, p); else brought++;
        }
        const lost = mine.filter((_, i) => !match.has(i)).map((p) => ({ ...p }));
        const reverted = mine.filter((p, i) => match.has(i) && !sameFields(p, match.get(i))).map((p) => ({ ...p }));
        return { added, updated, unchanged, removed: lost.length, lost, reverted, brought, total: incoming.length, personal: mine.length };
      });
    },

    // « add » : fusion ; « replace » : le carnet devient exactement le fichier. Dans les deux cas
    // la file d'écriture, normalize et la phrase de l'utilisateur sont ceux d'une modification ordinaire.
    async applyImport(env, filePass, mode) {
      if (mode !== "add" && mode !== "replace") throw new Error("bad-mode");
      requireUnlocked();
      const incoming = await openShared(env, filePass);
      // Les fiches de la rédaction restent, dans les deux cas (même « Remplacer »).
      return mutate((base) => ({ next: [...(mode === "replace" ? incoming : mergeAdd(personalOf(base), incoming).next), ...redactionOf(base)], result: undefined }));
    },

    // Aperçu d'un import de contacts : ce qui serait ajouté, ce qui est déjà présent. N'écrit rien.
    previewContacts(list) {
      requireUnlocked();
      const incoming = normalizeContacts(list);
      return enqueue(async () => {
        requireUnlocked();
        const { added, duplicates, inFile } = splitContacts(personalOf(people), incoming);
        return { added: added.map((p) => ({ ...p })), duplicates: duplicates.map((p) => ({ ...p })), inFile };
      });
    },

    // Ajoute des contacts (vCard) en une seule écriture, par la file ordinaire : normalize, doublons
    // laissés de côté (rien de local n'est modifié), id, created et modified neufs pour chaque fiche.
    async addMany(list) {
      requireUnlocked();
      const incoming = normalizeContacts(list);
      return mutate((base) => {
        const { added, duplicates } = splitContacts(personalOf(base), incoming);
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
        meta = {};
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
        meta = cleanMeta(raw.meta);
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
      meta = null;
      if (!keepSession) clearSession();
    },

    isUnlocked() { return sess !== null; },

    // Carnet écrit ailleurs (autre onglet : la page Rédaction, un autre carnet) : relu avec la clé en mémoire, sans
    // verrou. false, sans rien changer : verrouillé depuis (la clé de session n'est plus là ; délai « onglet » : aucune
    // n'est gardée), effacé, autre phrase (autre sel) ou enveloppe illisible. La page verrouille alors.
    reload() {
      return enqueue(async () => {
        const s = sess, myGen = gen;
        if (s === null) return false;
        try {
          if (api.LOCK_MS > 0 && !(await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY]) return false;
          const env = await readEnvelope();
          if (!env || env.v !== 2 || env.kdf.salt !== bytesToBase64(s.salt)) return false;
          const d = await openDataKey(env, s);
          if (gen !== myGen) return false;
          people = d.people; meta = d.meta; known = dataOf(env);
          return true;
        } catch { return false; }
      });
    },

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
          const d = await openDataKey(env, s);
          if (sess !== null) return true;
          sess = s; people = d.people; meta = d.meta; known = dataOf(env);
          arm();
          saveSession(true);
          return true;
        } catch { await clearSession(); return false; }
      });
    },

    // Une ligne par photographe : une fiche de la rédaction masquée par une fiche personnelle (origin.id = son rid)
    // n'y est pas. Les fiches de la rédaction portent redaction: true ; les versions personnelles et fiches liées, origin.
    list() {
      requireUnlocked();
      const masked = maskedRids(people);
      return people.filter((p) => !(isRed(p) && masked.has(p.rid))).map((p) => (isRed(p) ? { ...p, redaction: true } : { ...p }));
    },

    async save(input) {
      const f = normalize(input);
      return mutate((base) => {
        const prev = f.id ? base.find((p) => p.id === f.id) : null;
        if (isRed(prev)) throw new Error("read-only"); // fiche de la rédaction : copyFromRedaction d'abord
        const now = Date.now();
        const person = {
          ...withoutOrigin(f),
          id: prev ? prev.id : (f.id || newPersonId()),
          created: prev ? prev.created : now,
          modified: prev ? Math.max(now, prev.modified + 1) : now,
        };
        const origin = prev ? prev.origin : f.origin; // le formulaire ne la connaît pas : celle de la fiche reste
        if (origin) person.origin = origin;
        const next = prev ? base.map((p) => (p.id === prev.id ? person : p)) : [...base, person];
        return { next, result: { ...person } };
      });
    },

    async remove(id) {
      return mutate((base) => {
        const found = base.find((p) => p.id === id);
        if (!found) throw new Error("not-found");
        if (isRed(found)) throw new Error("read-only");
        return { next: base.filter((p) => p.id !== id), result: { ...found } };
      });
    },

    async restore(person) {
      const f = normalize(person, "keep"); // fiche déjà enregistrée : son numéro n'est pas relu
      if (!f.id) throw new Error("bad-person");
      const now = Date.now();
      const full = { ...f, created: ts(person.created, now), modified: ts(person.modified, now) };
      return mutate((base) => {
        if (isRed(base.find((p) => p.id === full.id))) throw new Error("read-only");
        return { next: [...base.filter((p) => p.id !== full.id), full], result: undefined };
      });
    },

    // Carnet ouvert : la phrase change sur l'enveloppe que la page connaît, sinon stale.
    changePassphrase(oldP, newP) {
      const myGen = gen;
      return enqueue(async () => {
        const env = await readEnvelope();
        if (!env) throw new Error(sess !== null || known !== null ? "erased" : "bad-envelope");
        const open = gen === myGen && sess !== null;
        if (open && dataOf(env) !== known) { api.lock(); throw new Error("stale"); }
        const d = await openData(env, oldP);
        const ns = await newSession(newP);
        const sealed = await sealData(d.people, d.meta, ns); // la clé de lecture de la rédaction reste (elle ne dépend pas de cette phrase)
        await guard(dataOf(env));
        await write(sealed);
        if (gen === myGen && sess !== null) { sess = ns; people = d.people; meta = d.meta; arm(); saveSession(true); } // la nouvelle clé gardée à la place
      });
    },

    erase() {
      return enqueue(async () => {
        await chrome.storage.local.remove(CARNET_KEY);
        known = null;
        api.lock();
      });
    },

    /* ---------- Secrets de l'admin d'une rédaction (meta.admin) ---------- */

    // { priv, readKey, book, bookPublished? } (copie), ou null ; carnet verrouillé : Error("locked").
    async adminGet() {
      requireUnlocked();
      return enqueue(async () => {
        requireUnlocked();
        return meta.admin ? JSON.parse(JSON.stringify(meta.admin)) : null;
      });
    },

    // Écrit (ou retire, null) les secrets de l'admin, par la file ordinaire : même scellement, même garde que les fiches.
    // Forme vérifiée (bad-admin) ; carnet verrouillé : Error("locked").
    async adminSet(next) {
      const admin = next === null ? null : cleanAdmin(next);
      return mutate((base, m) => {
        const { admin: _a, ...rest } = m;
        return { next: base, meta: admin ? { ...rest, admin } : rest, result: undefined };
      });
    },

    /* ---------- Carnet de la rédaction ---------- */

    // Applique la partie Carnet d'un fichier de rédaction (`pending` : { newsroomId, version, envelope v3 } ; absent :
    // celle en attente dans chrome.storage.local). Clé de lecture : `readKey` (Uint8Array de 32 octets, tirée du code
    // d'invitation) si elle est passée ; sinon celle de meta.redaction, puis celle de chrome.storage.session, chacune
    // seulement pour la même rédaction et si son keyId est celui de l'enveloppe. Aucune clé : need-code ; une clé qui ne
    // correspond pas (code changé par l'admin) : code-changed ; dans les deux cas rien ne change et l'attente reste.
    // Carnet verrouillé : locked, rien n'est lu (la partie attend le déverrouillage).
    // Attente d'une autre rédaction que celle de redactionTrust : other-newsroom, l'attente est retirée. Poste délié
    // (plus de redactionTrust) : unlinked, l'attente est retirée aussi, rien n'est appliqué sans confiance.
    // Succès : tout l'ensemble « Rédaction » est remplacé (les fiches personnelles ne changent pas, sauf une version
    // personnelle dont la fiche d'origine a disparu, qui perd son lien), la clé est gardée dans meta.redaction
    // ({ newsroomId, keyId, keyRaw, dismissed }), l'entrée de session (si c'est la même clé) et l'attente sont effacées ; links : les doublons
    // à proposer au lien (redactionMatches).
    async applyRedaction(pending, readKey) {
      if (pending === undefined || pending === null) pending = (await chrome.storage.local.get(REDACTION_PENDING_KEY))[REDACTION_PENDING_KEY];
      if (sess === null) return { ok: false, reason: "locked" };
      if (!pending || typeof pending !== "object" || typeof pending.newsroomId !== "string" || !pending.newsroomId) throw new Error("bad-envelope");
      // Attente laissée par une autre rédaction (poste relié depuis à une autre), ou par un poste délié depuis : retirée,
      // jamais appliquée.
      const trustNow = (await chrome.storage.local.get("redactionTrust")).redactionTrust;
      if (!trustNow || trustNow.newsroomId !== pending.newsroomId) {
        const cur = (await chrome.storage.local.get(REDACTION_PENDING_KEY))[REDACTION_PENDING_KEY];
        if (cur && cur.newsroomId === pending.newsroomId && cur.version === pending.version) await chrome.storage.local.remove(REDACTION_PENDING_KEY);
        return { ok: false, reason: trustNow ? "other-newsroom" : "unlinked" };
      }
      const env = pending.envelope, newsroomId = pending.newsroomId;
      if (!env || typeof env !== "object" || env.v !== 3 || typeof env.keyId !== "string") throw new Error("bad-envelope");
      // Clés candidates, dans l'ordre : passée (seule si elle l'est), gardée, en session.
      let candidates;
      if (readKey instanceof Uint8Array && readKey.length === 32) candidates = [readKey];
      else {
        const kept = meta && meta.redaction;
        let st = null;
        try { st = (await chrome.storage.session.get(REDACTION_SESSION_KEY))[REDACTION_SESSION_KEY]; } catch { st = null; }
        candidates = [kept, st].filter((x) => x && typeof x === "object" && x.newsroomId === newsroomId).map((x) => redactionReadKeyFrom(x.keyRaw)).filter(Boolean);
      }
      if (!candidates.length) return { ok: false, reason: "need-code" };
      let key = null;
      for (const k of candidates) if ((await redactionReadKeyId(k)) === env.keyId) { key = k; break; }
      if (!key) return { ok: false, reason: "code-changed" };
      let data;
      try { data = await redactionOpenBook(env, key); } catch (e) {
        if (e && e.message === "bad-key") return { ok: false, reason: "code-changed" };
        throw e; // bad-envelope : enveloppe abîmée ou altérée
      }
      const entries = readRedactionEntries(data);
      const keyRaw = toB64url(key), keyId = env.keyId;
      let counts;
      try {
        counts = await mutate((base, m) => {
          const old = new Map(redactionOf(base).map((p) => [p.rid, p]));
          const rids = new Set(entries.map((e) => e.rid));
          let added = 0, updated = 0;
          for (const e of entries) {
            const o = old.get(e.rid);
            if (!o) added++; else if (o.rev !== e.rev || !sameFields(o, e)) updated++;
          }
          const removed = [...old.keys()].filter((r) => !rids.has(r)).length;
          // Fiche d'origine retirée (ou autre rédaction) : la version personnelle reste, sans lien.
          const mine = personalOf(base).map((p) => (p.origin && (!rids.has(p.origin.id) || p.origin.newsroom !== newsroomId) ? withoutOrigin(p) : p));
          const prev = m.redaction && m.redaction.newsroomId === newsroomId ? m.redaction : null;
          const dismissed = (prev && Array.isArray(prev.dismissed) ? prev.dismissed : []).filter((d) => d && rids.has(d.rid) && mine.some((p) => p.id === d.personalId));
          const redaction = { newsroomId, keyId, keyRaw, dismissed };
          return { next: [...mine, ...entries], meta: { ...m, redaction }, result: { added, updated, removed } };
        });
      } catch (e) {
        if (e && e.message === "locked") return { ok: false, reason: "locked" };
        throw e;
      }
      // La clé est désormais dans le carnet : l'entrée de session part, seulement si c'est cette clé (un code collé
      // entre-temps dans les Options, pour une autre clé, reste). L'attente appliquée est effacée (pas une version
      // arrivée entre-temps).
      try {
        const st = (await chrome.storage.session.get(REDACTION_SESSION_KEY))[REDACTION_SESSION_KEY];
        if (st && typeof st === "object" && st.keyId === keyId) await chrome.storage.session.remove(REDACTION_SESSION_KEY);
      } catch { /* mémoire de session indisponible : rien à retirer */ }
      const cur = (await chrome.storage.local.get(REDACTION_PENDING_KEY))[REDACTION_PENDING_KEY];
      if (cur && cur.newsroomId === newsroomId && cur.version === pending.version) await chrome.storage.local.remove(REDACTION_PENDING_KEY);
      return { ok: true, ...counts, links: sess !== null ? api.redactionMatches() : [] };
    },

    // Modifier une fiche de la rédaction : sa version personnelle, qui retient origin { newsroom, id, rev } et la masque.
    // Une version existe déjà : elle est rendue telle quelle.
    copyFromRedaction(rid) {
      return mutate((base, m) => {
        const r = findRed(base, rid);
        if (!r) throw new Error("not-found");
        const mineAlready = base.find((p) => !isRed(p) && p.origin && p.origin.id === rid);
        if (mineAlready) return { next: base, result: { ...mineAlready } };
        const ids = new Set(base.map((p) => p.id));
        let id;
        do id = newPersonId(); while (ids.has(id));
        const now = Date.now();
        const person = { ...outward(r), id, created: now, modified: now, origin: { newsroom: m.redaction ? m.redaction.newsroomId : "", id: rid, rev: r.rev, kind: "copy" } };
        return { next: [...base, person], result: { ...person } };
      });
    },

    // Versions personnelles (ou fiches liées) dont la fiche de la rédaction a une révision plus récente.
    redactionUpdates() {
      requireUnlocked();
      const out = [];
      for (const p of personalOf(people)) {
        const r = p.origin && findRed(people, p.origin.id);
        if (r && r.rev > p.origin.rev) out.push({ personalId: p.id, rid: r.rid, rev: r.rev });
      }
      return out;
    },

    // Une fiche de la rédaction, même masquée (pour comparer avec la version personnelle) ; null si elle n'existe pas.
    redactionEntry(rid) {
      requireUnlocked();
      const r = findRed(people, rid);
      return r ? { ...r, redaction: true } : null;
    },

    // Revenir à la version de la rédaction (copie, kind "copy") ou utiliser la fiche de la rédaction (fiche liée, kind
    // "link"), avec ou sans mise à jour : la version personnelle est supprimée, la fiche de la rédaction réapparaît.
    revertToRedaction(personalId) {
      return mutate((base) => {
        const p = findPersonal(base, personalId);
        if (!p || !p.origin || !findRed(base, p.origin.id)) throw new Error("not-found");
        return { next: base.filter((x) => x !== p), result: undefined };
      });
    },
    // Reprendre la fiche de la rédaction mise à jour (comparaison) : même chose.
    takeRedaction(personalId) { return api.revertToRedaction(personalId); },

    // Prendre seulement certains champs de la fiche de la rédaction (comparaison, cases cochées) : la version personnelle
    // reste, avec ces champs repris ; les autres, notes comprises, ne changent pas. La révision vue suit la rédaction.
    takeRedactionFields(personalId, fields) {
      return mutate((base) => {
        const p = findPersonal(base, personalId);
        const r = p && p.origin && findRed(base, p.origin.id);
        if (!r) throw new Error("not-found");
        const theirs = outward(r);
        const next = { ...p, origin: { ...p.origin, rev: r.rev }, modified: Date.now() };
        for (const f of fields) {
          if (!["firstName", "lastName", "email", "phone", "places", "website", "links", "notes"].includes(f)) continue;
          if (theirs[f] === undefined) delete next[f]; else next[f] = JSON.parse(JSON.stringify(theirs[f]));
        }
        return { next: base.map((x) => (x === p ? next : x)), result: undefined };
      });
    },

    // Garder la sienne : la révision vue suit celle de la rédaction, rien d'autre ne change. La différence n'est plus
    // signalée pour cette révision (origin.quiet) : elle ne revient qu'avec une nouvelle révision de la rédaction.
    keepMine(personalId) {
      return mutate((base) => {
        const p = findPersonal(base, personalId);
        const r = p && p.origin && findRed(base, p.origin.id);
        if (!r) throw new Error("not-found");
        return { next: base.map((x) => (x === p ? { ...p, origin: { ...p.origin, rev: r.rev, quiet: r.rev } } : x)), result: undefined };
      });
    },
    // « La rédaction a d'autres informations » fermé (×) : plus dit pour cette révision de la fiche de la rédaction.
    quietOther(personalId) {
      return mutate((base) => {
        const p = findPersonal(base, personalId);
        const r = p && p.origin && findRed(base, p.origin.id);
        if (!r) throw new Error("not-found");
        return { next: base.map((x) => (x === p ? { ...p, origin: { ...p.origin, quiet: r.rev } } : x)), result: undefined };
      });
    },

    // Doublons à proposer au lien : une fiche de la rédaction visible et une fiche personnelle sans origine qui décrivent
    // la même personne (carnetSamePerson, carnet-fields.js), hors liens refusés. diffs : les champs qui diffèrent.
    redactionMatches() {
      requireUnlocked();
      const masked = maskedRids(people);
      const dismissed = new Set((meta.redaction && Array.isArray(meta.redaction.dismissed) ? meta.redaction.dismissed : []).map((d) => d.personalId + "\n" + d.rid));
      const mine = personalOf(people).filter((p) => !p.origin);
      const out = [];
      for (const r of redactionOf(people)) {
        if (masked.has(r.rid)) continue;
        for (const p of mine) {
          if (dismissed.has(p.id + "\n" + r.rid)) continue;
          const diffs = carnetSamePerson(p, r);
          if (diffs) out.push({ personalId: p.id, rid: r.rid, diffs });
        }
      }
      return out;
    },

    // Lier : la fiche personnelle reste, avec origin (comme une version personnelle) ; celle de la rédaction est masquée.
    link(personalId, rid) {
      return mutate((base, m) => {
        const p = findPersonal(base, personalId), r = findRed(base, rid);
        if (!p || !r) throw new Error("not-found");
        const origin = { newsroom: m.redaction ? m.redaction.newsroomId : "", id: rid, rev: r.rev, kind: "link" };
        return { next: base.map((x) => (x === p ? { ...p, origin } : x)), result: undefined };
      });
    },

    // Refuser le lien : les deux lignes restent, le refus est retenu (meta.redaction.dismissed) pour ne plus le proposer.
    dismissLink(personalId, rid) {
      return mutate((base, m) => {
        if (!m.redaction || !findPersonal(base, personalId) || !findRed(base, rid)) throw new Error("not-found");
        const list = Array.isArray(m.redaction.dismissed) ? m.redaction.dismissed : [];
        if (list.some((d) => d.personalId === personalId && d.rid === rid)) return { next: base, result: undefined };
        return { next: base, meta: { ...m, redaction: { ...m.redaction, dismissed: [...list, { personalId, rid }] } }, result: undefined };
      });
    },

    // « Retirer les fiches de la rédaction » : l'ensemble et la clé de lecture ; les versions personnelles restent, sans lien.
    removeRedaction() {
      return mutate((base, m) => {
        const { redaction: _r, ...rest } = m;
        return { next: personalOf(base).map((p) => (p.origin ? withoutOrigin(p) : p)), meta: rest, result: undefined };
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
