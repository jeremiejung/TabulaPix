// Chiffrement du carnet : AES-256-GCM, avec une clé tirée de la phrase secrète.
// Enveloppe v2 (écrite aujourd'hui) : clé tirée par Argon2id (hash-wasm, vendor/hash-wasm), coûteuse en mémoire,
//   { v: 2, kdf: { name: "Argon2id", m, t, p, salt }, cipher: { name, iv }, data } (m en Kio ; binaire en base64).
// Enveloppe v1 (lue seulement, anciens carnets et fichiers) : clé tirée par PBKDF2-SHA-256,
//   { v: 1, kdf: { name: "PBKDF2", hash, iterations, salt }, cipher: { name, iv }, data }.
// Forme vérifiée avant tout calcul (carnetEnvelopeParts, shared.js), avec des plafonds pour m, t, p et les itérations.
// Erreurs : Error("bad-passphrase") si le déchiffrement échoue, Error("bad-envelope") si l'enveloppe est abîmée,
// Error("kdf-failed") si le calcul de la clé n'a pas pu se faire (WebAssembly indisponible, mémoire insuffisante).

// Réglages Argon2id : 64 Mio de mémoire, 3 passes, 1 voie ; sel de 16 octets, clé de 32 octets (AES-256).
const CARNET_ARGON2 = { m: 65536, t: 3, p: 1 };

function carnetB64Encode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function carnetB64Decode(str) {
  if (typeof str !== "string") throw new Error("bad-envelope");
  let bin;
  try { bin = atob(str); } catch (e) { throw new Error("bad-envelope"); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function carnetDeriveKey(passphrase, salt, iterations, usage) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base, { name: "AES-GCM", length: 256 }, false, [usage]);
}

// Argon2id : 32 octets tirés de la phrase, importés comme clé AES-256-GCM (non extractible).
// Échec du calcul lui-même (WebAssembly, mémoire) : Error("kdf-failed"), jamais « abîmé ».
async function carnetArgon2Raw(passphrase, salt, { m, t, p }) {
  try { return await hashwasm.argon2id({ password: passphrase, salt, parallelism: p, iterations: t, memorySize: m, hashLength: 32, outputType: "binary" }); } catch (e) { throw new Error("kdf-failed"); }
}
async function carnetArgon2Key(passphrase, salt, kdf, usage) {
  const raw = await carnetArgon2Raw(passphrase, salt, kdf);
  try { return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [usage]); } finally { raw.fill(0); }
}

// Clé de session du carnet ouvert (carnet-store.js) : les 32 octets tirés par Argon2id, importés une fois
// (non extractible, chiffrer et déchiffrer) ; les écritures de la session gardent le sel et changent d'iv.
const carnetImportKey = (raw) => crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
async function sealCarnetWithKey(data, key, salt, { m, t, p }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(data))));
  return { v: 2, kdf: { name: "Argon2id", m, t, p, salt: carnetB64Encode(salt) }, cipher: { name: "AES-GCM", iv: carnetB64Encode(iv) }, data: carnetB64Encode(cipher) };
}
async function openCarnetWithKey(env, key) {
  const { iv, data } = carnetEnvelopeParts(env);
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data); } catch (e) { throw new Error("bad-passphrase"); }
  try { return JSON.parse(new TextDecoder().decode(plain)); } catch (e) { throw new Error("bad-envelope"); }
}

// kdf : absent, la v2 avec CARNET_ARGON2 ; un objet { m, t, p }, la v2 avec ces réglages ;
// un nombre, la v1 (PBKDF2, ce nombre d'itérations : tests et lecture des anciens formats seulement).
async function sealCarnet(data, passphrase, kdf = CARNET_ARGON2) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const v1 = typeof kdf === "number";
  const key = v1 ? await carnetDeriveKey(passphrase, salt, kdf, "encrypt") : await carnetArgon2Key(passphrase, salt, kdf, "encrypt");
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  return {
    v: v1 ? 1 : 2,
    kdf: v1 ? { name: "PBKDF2", hash: "SHA-256", iterations: kdf, salt: carnetB64Encode(salt) }
      : { name: "Argon2id", m: kdf.m, t: kdf.t, p: kdf.p, salt: carnetB64Encode(salt) },
    cipher: { name: "AES-GCM", iv: carnetB64Encode(iv) },
    data: carnetB64Encode(cipher),
  };
}

async function openCarnet(env, passphrase) {
  const bad = () => new Error("bad-envelope");
  // Forme de l'enveloppe : la même vérification que l'import de configuration (carnetEnvelopeParts, shared.js).
  const { salt, iv, data } = carnetEnvelopeParts(env);
  const { kdf } = env;
  let key;
  try {
    key = env.v === 1 ? await carnetDeriveKey(passphrase, salt, kdf.iterations, "decrypt") : await carnetArgon2Key(passphrase, salt, kdf, "decrypt");
  } catch (e) { throw e && e.message === "kdf-failed" ? e : bad(); }
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data); } catch (e) { throw new Error("bad-passphrase"); }
  try { return JSON.parse(new TextDecoder().decode(plain)); } catch (e) { throw bad(); }
}
