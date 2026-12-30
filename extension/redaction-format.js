// Fichier de rédaction : format, signature Ed25519, empreinte, chaîne de clés. Fonctions pures + WebCrypto, sans
// interface ni stockage. Dépend de bytesToBase64 / base64ToBytes (shared.js).
//
// Enveloppe : { format, formatVersion, payload: "<chaîne JSON>", sig: { key: <empreinte>, alg: "Ed25519", value } }.
// La signature porte sur les octets UTF-8 exacts de la chaîne payload : rien à canonicaliser. sig.key est l'empreinte
// de la clé qui signe (comme dans la spec) ; elle sert seulement à retrouver la clé parmi celles de confiance, la
// preuve reste la signature vérifiée avec la clé publique de confiance elle-même.
//
// Confiance du poste : { newsroomId, keys: [pub…], revoked: [pub…], lastVersion } (revoked absent = []). Les
// révocations sont définitives : une clé révoquée une fois ne revient jamais, même par un ancien endossement rejoué
// dans un fichier qui omet sa révocation. redactionVerify rend la liste mise à jour (ancienne ∪ celles du fichier).
// Première liaison par un code d'invitation : { newsroomId, keys: [], revoked: [], lastVersion: 0, pinFp } — la
// confiance de départ est la clé du fichier dont l'empreinte vaut pinFp (celle du code), puis sa chaîne.
//
// Code d'invitation : « TabulaPix-redaction:1:<base64url du JSON { v: 1, newsroom: { id, name }, fp, readKey }> ».
// readKey (32 octets aléatoires) ouvre le carnet de la rédaction, scellé dans l'enveloppe v3
// { v: 3, cipher: { name: "AES-GCM", iv }, data, keyId } ; keyId (8 premiers octets de SHA-256(readKey)) permet de
// reconnaître un code qui ne correspond plus au fichier. Dépend aussi de toB64url / fromB64url (shared.js).
const REDACTION_FORMAT = "tabulapix-redaction";
const REDACTION_FORMAT_VERSION = 1;
const REDACTION_FP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31 signes, sans 0/O, 1/I/L
const REDACTION_ALG = { name: "Ed25519" };
const REDACTION_INVITE_PREFIX = "TabulaPix-redaction";
const REDACTION_INVITE_VERSION = 1;
const REDACTION_FP_RE = /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/;

const redactionUtf8 = (s) => new TextEncoder().encode(s);
const redactionIsObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const redactionEndorseText = (newPub, addedAt) => "tabulapix-endorse\n" + newPub + "\n" + addedAt;

// Clé publique brute (32 octets, base64) → CryptoKey ; null si la valeur n'en est pas une.
async function redactionImportPub(pub) {
  try {
    const raw = base64ToBytes(pub);
    if (raw.length !== 32) return null;
    return await crypto.subtle.importKey("raw", raw, REDACTION_ALG, false, ["verify"]);
  } catch (_) { return null; }
}

async function redactionSignBytes(priv, bytes) {
  const key = await crypto.subtle.importKey("pkcs8", priv, REDACTION_ALG, false, ["sign"]);
  return bytesToBase64(new Uint8Array(await crypto.subtle.sign(REDACTION_ALG, key, bytes)));
}

async function redactionVerifyBytes(pub, sigB64, bytes) {
  const key = await redactionImportPub(pub);
  if (!key || typeof sigB64 !== "string") return false;
  try {
    const sig = base64ToBytes(sigB64);
    if (sig.length !== 64) return false;
    return await crypto.subtle.verify(REDACTION_ALG, key, sig, bytes);
  } catch (_) { return false; }
}

async function redactionGenerateKey() {
  const pair = await crypto.subtle.generateKey(REDACTION_ALG, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const priv = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  return { pub: bytesToBase64(raw), priv };
}

// Empreinte : SHA-256 des 32 octets bruts de la clé publique, lu par tranches de 5 bits (0 à 31). L'alphabet a 31
// signes : une tranche qui vaut 31 est sautée (tirage par rejet), ce qui évite le biais d'un simple « % 31 ». Les
// 256 bits donnent 51 tranches pour 16 signes ; si jamais elles ne suffisent pas, on rehache le condensat.
async function redactionFingerprint(pub) {
  let digest = new Uint8Array(await crypto.subtle.digest("SHA-256", base64ToBytes(pub)));
  const chars = [];
  for (;;) {
    let acc = 0, bits = 0;
    for (const b of digest) {
      acc = (acc << 8) | b; bits += 8;
      while (bits >= 5 && chars.length < 16) {
        const v = (acc >> (bits - 5)) & 31; bits -= 5;
        if (v < 31) chars.push(REDACTION_FP_ALPHABET[v]);
      }
      acc &= (1 << bits) - 1;
      if (chars.length === 16) return chars.join("").match(/.{4}/g).join("-");
    }
    digest = new Uint8Array(await crypto.subtle.digest("SHA-256", digest));
  }
}

// Entrée de la chaîne pour une clé ajoutée : la clé `byPub` (déjà présente) signe la clé neuve et sa date d'ajout.
async function redactionEndorse(newPub, label, priv, byPub) {
  const addedAt = Date.now();
  const endorsement = await redactionSignBytes(priv, redactionUtf8(redactionEndorseText(newPub, addedAt)));
  return { pub: newPub, label, addedAt, endorsedBy: byPub, endorsement };
}

// Sérialise payload une seule fois : la chaîne signée est exactement celle écrite dans le fichier.
async function redactionSign(payload, priv, pub) {
  const text = JSON.stringify(payload);
  return {
    format: REDACTION_FORMAT,
    formatVersion: REDACTION_FORMAT_VERSION,
    payload: text,
    sig: { key: await redactionFingerprint(pub), alg: "Ed25519", value: await redactionSignBytes(priv, redactionUtf8(text)) },
  };
}

// Fichier d'une version plus récente de TabulaPix, que celle-ci ne sait pas lire : minReaderVersion (absent : égal à
// formatVersion) plus haut que celle de ce lecteur. Dit à part (« Mettez TabulaPix à jour »), jamais « illisible ».
function redactionTooNew(file) {
  if (!redactionIsObj(file) || file.format !== REDACTION_FORMAT || !Number.isInteger(file.formatVersion) || file.formatVersion < 1) return false;
  const minReader = file.minReaderVersion === undefined ? file.formatVersion : file.minReaderVersion;
  return Number.isInteger(minReader) && minReader > REDACTION_FORMAT_VERSION;
}

// Contrôle de forme, sans aucune confiance : rend le payload lu, ou null. Un formatVersion plus récent n'est lisible
// que si le fichier déclare minReaderVersion ≤ celle de ce lecteur (absent : égal à formatVersion).
function redactionCheckShape(file) {
  if (!redactionIsObj(file) || file.format !== REDACTION_FORMAT) return null;
  if (!Number.isInteger(file.formatVersion) || file.formatVersion < 1) return null;
  const minReader = file.minReaderVersion === undefined ? file.formatVersion : file.minReaderVersion;
  if (!Number.isInteger(minReader) || minReader > REDACTION_FORMAT_VERSION) return null;
  if (typeof file.payload !== "string") return null;
  const sig = file.sig;
  if (!redactionIsObj(sig) || sig.alg !== "Ed25519" || typeof sig.key !== "string" || typeof sig.value !== "string") return null;
  let payload;
  try { payload = JSON.parse(file.payload); } catch (_) { return null; }
  if (!redactionIsObj(payload) || !redactionIsObj(payload.newsroom) || typeof payload.newsroom.id !== "string" || !payload.newsroom.id) return null;
  if (!Number.isInteger(payload.version) || payload.version < 1) return null;
  if (!Array.isArray(payload.keys) || !payload.keys.length) return null;
  if (!payload.keys.every((k) => redactionIsObj(k) && typeof k.pub === "string")) return null;
  if (!redactionIsObj(payload.config)) return null;
  return payload;
}

// Lit le texte d'un fichier (JSON tronqué compris) sans lui faire confiance. Refus : reason "format" (fichier de
// rédaction illisible, vide ou coupé : peut-être en cours d'enregistrement), "foreign" (ce n'est pas un fichier de
// rédaction TabulaPix : export ordinaire, vCard, autre fichier), ou "newer" (version plus récente de TabulaPix).
function redactionRead(text) {
  let file;
  const raw = String(text ?? "");
  try { file = JSON.parse(raw); } catch (_) {
    const t = raw.trim();
    return { ok: false, reason: !t || (t.startsWith("{") && t.includes(REDACTION_FORMAT)) ? "format" : "foreign" };
  }
  if (!redactionIsObj(file) || file.format !== REDACTION_FORMAT) return { ok: false, reason: "foreign" };
  const payload = redactionCheckShape(file);
  return payload ? { ok: true, file, payload } : { ok: false, reason: redactionTooNew(file) ? "newer" : "format" };
}

// Confiance de départ donnée par un code d'invitation : la clé du fichier dont l'empreinte est celle du code, puis sa
// chaîne (redactionVerify épinglé).
const redactionPinnedTrust = (invite) => ({ newsroomId: invite.newsroom.id, keys: [], revoked: [], lastVersion: 0, pinFp: invite.fp });

// Clé d'une entrée dont l'empreinte vaut fp, parmi une liste de clés publiques.
async function redactionFindByFingerprint(pubs, fp) {
  for (const pub of pubs) { try { if ((await redactionFingerprint(pub)) === fp) return pub; } catch (_) { /* clé illisible */ } }
  return null;
}

// Vérification, dans l'ordre : format → clés de confiance après la chaîne → clé inconnue → signature → rédaction →
// version. Rien n'est déchiffré ici ; l'appelant ne déchiffre qu'après un ok.
//   trust = null (première liaison sans code), { newsroomId, keys: [pub…], revoked?: [pub…], lastVersion }, ou, à
//   la liaison par un code, { newsroomId, keys: [], revoked: [], lastVersion: 0, pinFp } (newsroomId du code).
//   ok → { ok: true, payload, keys, revoked, fingerprint } ; sinon { ok: false, reason }.
async function redactionVerify(file, trust) {
  const payload = redactionCheckShape(file);
  if (!payload) return { ok: false, reason: redactionTooNew(file) ? "newer" : "format" };
  const entries = payload.keys;
  const fileRevoked = entries.filter((k) => k.revokedAt !== undefined && k.revokedAt !== null).map((k) => k.pub);
  // Révocations déjà retenues par le poste : jamais réintégrées par la chaîne, jamais acceptées comme signataires.
  const pastRevoked = new Set(trust && Array.isArray(trust.revoked) ? trust.revoked : []);
  const revoked = new Set([...pastRevoked, ...fileRevoked]);

  // Clés de confiance. Première liaison : celles du fichier ; ensuite : celles du poste, puis, tant qu'il en vient,
  // toute entrée endossée par une clé déjà de confiance avec un endossement valide (un poste qui a manqué des
  // versions suit ainsi le relais). Une entrée sans endossement valide n'ajoute rien.
  // Code d'invitation (aucune clé connue, pinFp) : la seule clé de départ est celle du fichier dont l'empreinte est
  // celle du code ; sa chaîne d'endossements s'ajoute ensuite comme d'habitude, vers le bas seulement : un
  // endossement est signé par la clé du dessus, n'importe qui peut donc en fabriquer un « au-dessus » de la clé du
  // code (remonter ferait accepter un fichier forgé qui contient seulement la clé publique du code).
  let trusted;
  if (trust === null || trust === undefined) {
    trusted = new Set(entries.map((k) => k.pub));
  } else {
    const known = Array.isArray(trust.keys) ? trust.keys : [];
    let start = known;
    if (!known.length && typeof trust.pinFp === "string" && trust.pinFp) {
      const pinned = await redactionFindByFingerprint(entries.map((k) => k.pub), trust.pinFp);
      start = pinned ? [pinned] : [];
    }
    trusted = new Set(start.filter((pub) => !pastRevoked.has(pub)));
    let grew = true;
    while (grew) {
      grew = false;
      for (const k of entries) {
        if (trusted.has(k.pub) || pastRevoked.has(k.pub) || !trusted.has(k.endorsedBy) || !Number.isFinite(k.addedAt)) continue;
        if (await redactionVerifyBytes(k.endorsedBy, k.endorsement, redactionUtf8(redactionEndorseText(k.pub, k.addedAt)))) {
          trusted.add(k.pub); grew = true;
        }
      }
    }
  }

  // Clé qui signe : retrouvée par son empreinte parmi les clés de confiance. Une clé révoquée dans ce même fichier
  // ne signe pas (un fichier ne peut pas retirer la clé qui le signe), ni une clé révoquée auparavant. La clé qui
  // signe doit aussi figurer dans payload.keys (chaîne cumulative).
  const signer = await redactionFindByFingerprint([...trusted], file.sig.key);
  if (!signer || revoked.has(signer) || !entries.some((k) => k.pub === signer)) return { ok: false, reason: "unknown-key" };
  if (!(await redactionVerifyBytes(signer, file.sig.value, redactionUtf8(file.payload)))) return { ok: false, reason: "signature" };

  // Signature valide par une clé de confiance : les révocations du fichier s'appliquent.
  const keys = [...trusted].filter((pub) => !revoked.has(pub));
  const fingerprint = file.sig.key;
  if (trust) {
    if (payload.newsroom.id !== trust.newsroomId) return { ok: false, reason: "newsroom" };
    const last = Number.isInteger(trust.lastVersion) ? trust.lastVersion : 0;
    if (payload.version === last) return { ok: false, reason: "same" };
    if (payload.version < last) return { ok: false, reason: "older" };
  }
  return { ok: true, payload, keys, revoked: [...revoked], fingerprint };
}

// --- Code d'invitation et carnet de la rédaction (enveloppe v3) ---

// Clé de lecture en base64url (secrets d'admin, clé collée gardée en session) → 32 octets, ou null.
function redactionReadKeyFrom(text) {
  if (typeof text !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(text)) return null;
  try { const k = fromB64url(text); return k.length === 32 ? k : null; } catch (_) { return null; }
}

// Clé de lecture du carnet de la rédaction : 32 octets aléatoires (AES-256), sans dérivation.
function redactionNewReadKey() {
  return crypto.getRandomValues(new Uint8Array(32));
}

// Identifiant court de la clé de lecture : 8 premiers octets de SHA-256(readKey), en base64url.
async function redactionReadKeyId(readKey) {
  return toB64url(new Uint8Array(await crypto.subtle.digest("SHA-256", readKey)).slice(0, 8));
}

function redactionInviteEncode({ newsroom, fp, readKey }) {
  const obj = { v: REDACTION_INVITE_VERSION, newsroom: { id: newsroom.id, name: newsroom.name }, fp, readKey: toB64url(readKey) };
  return `${REDACTION_INVITE_PREFIX}:${REDACTION_INVITE_VERSION}:${toB64url(redactionUtf8(JSON.stringify(obj)))}`;
}

// Texte collé → { ok: true, invite: { newsroom, fp, readKey } } ou { ok: false, reason: "format" }. Le code est
// cherché dans le texte : collé seul, coupé par des retours à la ligne, ou au milieu d'un message entier, entre
// guillemets, suivi d'un point ; préfixe en majuscules ou minuscules. Chaque candidat est ensuite vérifié strictement :
// version, base64url, UTF-8, JSON, forme de l'empreinte, clé de 32 octets. Un code tronqué ou abîmé échoue ici.
function redactionInviteDecode(text) {
  for (const cand of redactionInviteCandidates(String(text ?? ""))) {
    const res = redactionInviteDecodeOne(cand);
    if (res.ok) return res;
  }
  // Message collé dans un champ d'une ligne : les retours à la ligne disparaissent et le mot suivant se colle au code
  // (« …XyZ3. Choisissez »). Le code est cherché en retirant jusqu'à 16 signes à la fin du morceau qui le porte.
  const m = String(text ?? "").match(/tabulapix-redaction:\d+:[A-Za-z0-9_-]+/i);
  if (m) {
    for (let k = 1; k <= 16 && k < m[0].length; k++) {
      const res = redactionInviteDecodeOne(m[0].slice(0, -k));
      if (res.ok) return res;
    }
  }
  return { ok: false, reason: "format" };
}
// Candidats : le texte entier sans blancs (code coupé par des retours à la ligne), puis, depuis chaque préfixe trouvé,
// les morceaux qui suivent ajoutés un à un (un message garde ses mots après le code), sans ponctuation autour.
function redactionInviteCandidates(raw) {
  const out = [raw.replace(/\s+/g, "")];
  const re = /tabulapix-redaction:/gi;
  let m;
  while ((m = re.exec(raw)) && out.length < 200) {
    const tokens = raw.slice(m.index).split(/\s+/).slice(0, 12);
    let acc = "";
    for (const tok of tokens) {
      acc += tok;
      out.push(acc.replace(/[»"'”’)\].,;:!?…]+$/u, ""));
    }
  }
  return out;
}
function redactionInviteDecodeOne(text) {
  const bad = { ok: false, reason: "format" };
  const m = text.match(/^TabulaPix-redaction:(\d+):([A-Za-z0-9_-]+)$/i);
  if (!m || Number(m[1]) !== REDACTION_INVITE_VERSION) return bad;
  let obj, readKey;
  try {
    obj = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromB64url(m[2])));
    if (!redactionIsObj(obj) || obj.v !== REDACTION_INVITE_VERSION) return bad;
    if (!redactionIsObj(obj.newsroom) || typeof obj.newsroom.id !== "string" || !obj.newsroom.id || typeof obj.newsroom.name !== "string") return bad;
    if (typeof obj.fp !== "string" || !REDACTION_FP_RE.test(obj.fp)) return bad;
    if (typeof obj.readKey !== "string" || !/^[A-Za-z0-9_-]+$/.test(obj.readKey)) return bad;
    readKey = fromB64url(obj.readKey);
  } catch (_) { return bad; }
  if (readKey.length !== 32 || toB64url(readKey) !== obj.readKey) return bad;
  return { ok: true, invite: { newsroom: { id: obj.newsroom.id, name: obj.newsroom.name }, fp: obj.fp, readKey } };
}
// Texte refusé comme code d'invitation : un autre code de TabulaPix (code d'admin, code d'agences, code de fiches) se
// dit comme tel ; sinon la clé de message donnée (« code incomplet »…). Rend une clé de traduction.
function redactionCodeProblem(text, fallback) {
  const s = String(text ?? "");
  if (/tabulapix-admin:/i.test(s)) return "redaction.code.isAdmin";
  if (/tabulapix-carnet:\d+:/i.test(s)) return "redaction.code.isCarnet";
  if (/tabulapix:\d+:/i.test(s)) return "redaction.code.isShare";
  return fallback;
}

const redactionBookKey = (readKey, usage) => crypto.subtle.importKey("raw", readKey, { name: "AES-GCM" }, false, [usage]);

// Carnet de la rédaction → enveloppe v3, iv neuf à chaque appel.
async function redactionSealBook(data, readKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await redactionBookKey(readKey, "encrypt");
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, redactionUtf8(JSON.stringify(data))));
  return { v: 3, cipher: { name: "AES-GCM", iv: bytesToBase64(iv) }, data: bytesToBase64(cipher), keyId: await redactionReadKeyId(readKey) };
}

// Enveloppe v3 → données. Lève Error("bad-key") si le keyId n'est pas celui de cette clé (code d'une autre
// rédaction, ou code changé depuis), Error("bad-envelope") si l'enveloppe est mal formée ou altérée.
async function redactionOpenBook(env, readKey) {
  if (!redactionIsObj(env) || env.v !== 3 || !redactionIsObj(env.cipher) || env.cipher.name !== "AES-GCM"
    || typeof env.cipher.iv !== "string" || typeof env.data !== "string" || typeof env.keyId !== "string") throw new Error("bad-envelope");
  if (env.keyId !== (await redactionReadKeyId(readKey))) throw new Error("bad-key");
  const iv = base64ToBytes(env.cipher.iv), data = base64ToBytes(env.data); // lèvent bad-envelope
  if (iv.length !== 12) throw new Error("bad-envelope");
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await redactionBookKey(readKey, "decrypt"), data); } catch (_) { throw new Error("bad-envelope"); }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain)); } catch (_) { throw new Error("bad-envelope"); }
}
