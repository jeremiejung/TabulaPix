// Chiffrement du carnet : AES-256-GCM, clé dérivée de la phrase secrète par PBKDF2-SHA-256.
// Enveloppe : { v: 1, kdf: { name, hash, iterations, salt }, cipher: { name, iv }, data } (binaire en base64).
// Erreurs : Error("bad-passphrase") si le déchiffrement échoue, Error("bad-envelope") si l'enveloppe est abîmée.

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

async function sealCarnet(data, passphrase, iterations = 600000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await carnetDeriveKey(passphrase, salt, iterations, "encrypt");
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  return {
    v: 1,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: carnetB64Encode(salt) },
    cipher: { name: "AES-GCM", iv: carnetB64Encode(iv) },
    data: carnetB64Encode(cipher),
  };
}

async function openCarnet(env, passphrase) {
  const bad = () => new Error("bad-envelope");
  if (!env || typeof env !== "object" || env.v !== 1) throw bad();
  const { kdf, cipher } = env;
  if (!kdf || !cipher || kdf.name !== "PBKDF2" || kdf.hash !== "SHA-256" || cipher.name !== "AES-GCM") throw bad();
  if (!Number.isInteger(kdf.iterations) || kdf.iterations < 1 || kdf.iterations > 10000000) throw bad();
  const salt = carnetB64Decode(kdf.salt), iv = carnetB64Decode(cipher.iv), data = carnetB64Decode(env.data);
  if (salt.length !== 16 || iv.length !== 12 || data.length < 16) throw bad();
  let key;
  try { key = await carnetDeriveKey(passphrase, salt, kdf.iterations, "decrypt"); } catch (e) { throw bad(); }
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data); } catch (e) { throw new Error("bad-passphrase"); }
  try { return JSON.parse(new TextDecoder().decode(plain)); } catch (e) { throw bad(); }
}
