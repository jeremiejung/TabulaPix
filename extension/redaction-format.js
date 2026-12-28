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
const REDACTION_FORMAT = "tabulapix-redaction";
const REDACTION_FORMAT_VERSION = 1;
const REDACTION_FP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31 signes, sans 0/O, 1/I/L
const REDACTION_ALG = { name: "Ed25519" };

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

// Lit le texte d'un fichier (JSON tronqué compris) sans lui faire confiance.
function redactionRead(text) {
  let file;
  try { file = JSON.parse(text); } catch (_) { return { ok: false, reason: "format" }; }
  const payload = redactionCheckShape(file);
  return payload ? { ok: true, file, payload } : { ok: false, reason: "format" };
}

// Clé d'une entrée dont l'empreinte vaut fp, parmi une liste de clés publiques.
async function redactionFindByFingerprint(pubs, fp) {
  for (const pub of pubs) { try { if ((await redactionFingerprint(pub)) === fp) return pub; } catch (_) { /* clé illisible */ } }
  return null;
}

// Vérification, dans l'ordre : format → clés de confiance après la chaîne → clé inconnue → signature → rédaction →
// version. Rien n'est déchiffré ici ; l'appelant ne déchiffre qu'après un ok.
//   trust = null (première liaison) ou { newsroomId, keys: [pub…], revoked?: [pub…], lastVersion }.
//   ok → { ok: true, payload, keys, revoked, fingerprint } ; sinon { ok: false, reason }.
async function redactionVerify(file, trust) {
  const payload = redactionCheckShape(file);
  if (!payload) return { ok: false, reason: "format" };
  const entries = payload.keys;
  const fileRevoked = entries.filter((k) => k.revokedAt !== undefined && k.revokedAt !== null).map((k) => k.pub);
  // Révocations déjà retenues par le poste : jamais réintégrées par la chaîne, jamais acceptées comme signataires.
  const pastRevoked = new Set(trust && Array.isArray(trust.revoked) ? trust.revoked : []);
  const revoked = new Set([...pastRevoked, ...fileRevoked]);

  // Clés de confiance. Première liaison : celles du fichier ; ensuite : celles du poste, puis, tant qu'il en vient,
  // toute entrée endossée par une clé déjà de confiance avec un endossement valide (un poste qui a manqué des
  // versions suit ainsi le relais). Une entrée sans endossement valide n'ajoute rien.
  let trusted;
  if (trust === null || trust === undefined) {
    trusted = new Set(entries.map((k) => k.pub));
  } else {
    trusted = new Set((Array.isArray(trust.keys) ? trust.keys : []).filter((pub) => !pastRevoked.has(pub)));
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
