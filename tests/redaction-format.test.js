// Fichier de rédaction : format, signature Ed25519, empreinte, chaîne de clés. Évalué dans carnet.html (WebCrypto
// n'est disponible qu'en contexte sécurisé). Clés et rédactions fictives.
const { launch, routeTiles } = require('./helpers');
const [EXT] = process.argv.slice(2);
let failed = 0;
const check = (l, c, x) => { if (!c) failed++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? '')); };
(async () => {
  const { ctx, sw, id } = await launch(EXT);
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
  await routeTiles(ctx);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/carnet.html`);

  const r = await p.evaluate(async () => {
    const out = {};
    const base = (keys, extra = {}) => ({ newsroom: { id: 'n1', name: 'Ex' }, version: 1, publishedAt: '2026-12-28T10:00:00Z', keys, config: {}, ...extra });
    const A = await redactionGenerateKey(), B = await redactionGenerateKey(), C = await redactionGenerateKey();
    const eA = { pub: A.pub, label: 'Camille Martin', addedAt: 1 };
    const trustA = (lastVersion = 0) => ({ newsroomId: 'n1', keys: [A.pub], lastVersion });

    // aller-retour
    out.constants = [REDACTION_FORMAT, REDACTION_FORMAT_VERSION];
    out.keyShape = [atob(A.pub).length, A.priv instanceof Uint8Array];
    const f1 = await redactionSign(base([eA]), A.priv, A.pub);
    out.f1Shape = [f1.format, f1.formatVersion, typeof f1.payload, f1.sig && f1.sig.alg];
    const v1 = await redactionVerify(f1, null);
    out.rt = { ok: v1.ok, version: v1.payload && v1.payload.version, fingerprint: v1.fingerprint, keys: v1.keys };
    out.fpA = await redactionFingerprint(A.pub);
    out.pubA = A.pub;
    const text = JSON.stringify(f1);
    const rd = redactionRead(text);
    out.read = [rd.ok, rd.payload && rd.payload.newsroom.id, rd.file && rd.file.payload === f1.payload];

    // empreinte stable
    out.fp = [await redactionFingerprint(A.pub), await redactionFingerprint(A.pub), await redactionFingerprint(B.pub)];

    // un octet changé : la chaîne payload reste un JSON valide, seule la signature est fausse
    const tampered = { ...f1, payload: f1.payload.replace('"name":"Ex"', '"name":"Ey"') };
    out.tamper = [tampered.payload !== f1.payload, (await redactionVerify(tampered, null)).reason, (await redactionVerify(tampered, trustA())).reason];

    // tronqué
    out.trunc = redactionRead(text.slice(0, text.length / 2));
    out.junk = [redactionRead('').reason, redactionRead('null').reason, redactionRead('{"format":"autre"}').reason, redactionRead(JSON.stringify({ ...f1, payload: '{' })).reason];

    // clé inconnue
    const fB = await redactionSign(base([{ pub: B.pub, label: 'Autre', addedAt: 1 }], { version: 2 }), B.priv, B.pub);
    out.unknown = (await redactionVerify(fB, trustA(1))).reason;

    // autre rédaction
    const fN2 = await redactionSign(base([eA], { newsroom: { id: 'n2', name: 'Autre' }, version: 5 }), A.priv, A.pub);
    out.newsroom = (await redactionVerify(fN2, trustA(1))).reason;

    // version
    const fv = async (v) => redactionVerify(await redactionSign(base([eA], { version: v }), A.priv, A.pub), trustA(3));
    out.version = [(await fv(3)).reason, (await fv(2)).reason, (await fv(4)).ok];

    // relais : B endossée par A dans la v2, v3 signée par B, v2 jamais vue
    const eB = await redactionEndorse(B.pub, 'Adjoint', A.priv, A.pub);
    out.endorseShape = [eB.pub === B.pub, eB.label, typeof eB.addedAt, eB.endorsedBy === A.pub, typeof eB.endorsement];
    const f3 = await redactionSign(base([eA, eB], { version: 3 }), B.priv, B.pub);
    const v3 = await redactionVerify(f3, trustA(1));
    out.relay = { ok: v3.ok, reason: v3.reason, hasA: (v3.keys || []).includes(A.pub), hasB: (v3.keys || []).includes(B.pub), fp: v3.fingerprint === await redactionFingerprint(B.pub) };

    // relais forgé : endossement de B signé par C (hors confiance)
    const eBbyC = await redactionEndorse(B.pub, 'Adjoint', C.priv, C.pub);
    const fForged = await redactionSign(base([eA, eBbyC], { version: 3 }), B.priv, B.pub);
    const eBlie = { ...eBbyC, endorsedBy: A.pub }; // prétend venir de A, signé par C
    const fLie = await redactionSign(base([eA, eBlie], { version: 3 }), B.priv, B.pub);
    const eBdate = { ...eB, addedAt: eB.addedAt + 1 }; // date changée après endossement
    const fDate = await redactionSign(base([eA, eBdate], { version: 3 }), B.priv, B.pub);
    out.forged = [(await redactionVerify(fForged, trustA(1))).reason, (await redactionVerify(fLie, trustA(1))).reason, (await redactionVerify(fDate, trustA(1))).reason];

    // révoquée
    const eArev = { ...eA, revokedAt: 5 };
    const fSelf = await redactionSign(base([eArev, eB], { version: 4 }), A.priv, A.pub);
    const fByB = await redactionSign(base([eArev, eB], { version: 4 }), B.priv, B.pub);
    const vByB = await redactionVerify(fByB, trustA(1));
    out.revoked = [(await redactionVerify(fSelf, trustA(1))).reason, (await redactionVerify(fSelf, null)).reason, vByB.ok, (vByB.keys || []).includes(A.pub), (vByB.keys || []).includes(B.pub)];
    // révocation dans un fichier mal signé : ignorée (fichier refusé)
    const fByBbad = { ...fByB, sig: { ...fByB.sig, value: f1.sig.value } };
    out.revokedBad = (await redactionVerify(fByBbad, trustA(1))).reason;

    // révoquée puis rejouée : A endossée par B, révoquée en v4 ; v5 signée par la clé A volée rejoue l'ancien endossement
    const eAbyB = await redactionEndorse(A.pub, 'Adjoint', B.priv, B.pub);
    const fRev = await redactionSign(base([{ pub: B.pub, label: 'Camille Martin', addedAt: 1 }, { ...eAbyB, revokedAt: 9 }], { version: 4 }), B.priv, B.pub);
    const vRev = await redactionVerify(fRev, { newsroomId: 'n1', keys: [B.pub, A.pub], lastVersion: 3 });
    const trustAfter = { newsroomId: 'n1', keys: vRev.keys, revoked: vRev.revoked, lastVersion: 4 };
    const fReplay = await redactionSign(base([{ pub: B.pub, label: 'Camille Martin', addedAt: 1 }, eAbyB], { version: 5 }), A.priv, A.pub);
    const vReplay = await redactionVerify(fReplay, trustAfter);
    // même rejeu si le poste a encore A dans keys par erreur : revoked l'emporte
    const vReplay2 = await redactionVerify(fReplay, { ...trustAfter, keys: [B.pub, A.pub] });
    out.replay = { revOk: vRev.ok, revKeys: vRev.keys, revRevoked: vRev.revoked, replay: vReplay.reason, replay2: vReplay2.reason, pubA: A.pub, pubB: B.pub };
    out.revokedList = [v1.revoked, (await fv(4)).revoked];

    // la clé qui signe doit figurer dans payload.keys
    const fAbsent = await redactionSign(base([{ pub: B.pub, label: 'Autre', addedAt: 1 }], { version: 5 }), A.priv, A.pub);
    out.absent = [(await redactionVerify(fAbsent, trustA(1))).reason, (await redactionVerify(fAbsent, null)).reason];

    // format inconnu
    const f2 = { ...f1, formatVersion: 2, minReaderVersion: 2 };
    out.fmt = [(await redactionVerify(f2, null)).reason, redactionRead(JSON.stringify(f2)).reason, redactionRead(JSON.stringify({ ...f1, formatVersion: 2, minReaderVersion: 1 })).ok, (await redactionVerify({ ...f1, sig: { ...f1.sig, alg: 'RSA' } }, null)).reason];

    // --- deuxième passe : code d'invitation, enveloppe v3, confiance par l'empreinte ---
    out.v2fns = ['redactionNewReadKey', 'redactionReadKeyId', 'redactionInviteEncode', 'redactionInviteDecode', 'redactionSealBook', 'redactionOpenBook'].filter((n) => typeof globalThis[n] !== 'function');
    if (out.v2fns.length) return out;
    const rk = redactionNewReadKey(), rk2 = redactionNewReadKey();
    out.rk = [rk instanceof Uint8Array, rk.length, rk.some((b, i) => b !== rk2[i])];
    const nr = { id: 'n1', name: 'Rédaction exemple' };
    const code = redactionInviteEncode({ newsroom: nr, fp: out.fpA, readKey: rk });
    const dec = redactionInviteDecode('  \n' + code + '\n  ');
    out.invite = {
      prefix: code.startsWith('TabulaPix-redaction:1:'), oneLine: !/\s/.test(code), ok: dec.ok,
      newsroom: dec.ok && JSON.stringify(dec.invite.newsroom) === JSON.stringify(nr), fp: dec.ok && dec.invite.fp === out.fpA,
      key: dec.ok && dec.invite.readKey instanceof Uint8Array && dec.invite.readKey.length === 32 && dec.invite.readKey.every((b, i) => b === rk[i]),
    };
    const body = code.slice('TabulaPix-redaction:1:'.length);
    const b64 = (o) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    out.inviteBad = [
      redactionInviteDecode(code.slice(0, 22 + Math.floor(body.length / 2)) + code.slice(23 + Math.floor(body.length / 2))),
      redactionInviteDecode(code.slice(0, -1)),
      redactionInviteDecode('TabulaPix-carnet:1:' + body),
      redactionInviteDecode('TabulaPix-redaction:2:' + body),
      redactionInviteDecode('TabulaPix-redaction:1:' + b64({ v: 1, newsroom: nr }).slice(0, 20)),
      redactionInviteDecode('TabulaPix-redaction:1:' + b64({ v: 1, newsroom: nr, fp: out.fpA, readKey: 'AAAA' })),
      redactionInviteDecode(''), redactionInviteDecode(null),
    ].map((x) => x.ok === false && x.reason);

    // enveloppe v3
    const book = { entries: [{ id: 'e1', name: 'Photographe Exemple', phone: '+33 6 39 98 00 01', email: 'p@example.org' }] };
    const env1 = await redactionSealBook(book, rk), env2 = await redactionSealBook(book, rk);
    const opened = await redactionOpenBook(env1, rk);
    const dig = new Uint8Array(await crypto.subtle.digest('SHA-256', rk)).slice(0, 8);
    const expId = btoa(String.fromCharCode(...dig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    out.v3 = {
      shape: [env1.v, env1.cipher && env1.cipher.name, typeof env1.cipher.iv, typeof env1.data, env1.keyId],
      expId, keyIdFn: await redactionReadKeyId(rk), same: JSON.stringify(opened) === JSON.stringify(book),
      ivDiff: env1.cipher.iv !== env2.cipher.iv, plain: JSON.stringify(env1).includes('example.org'),
    };
    const err = async (f) => { try { await f(); return 'pas d\'erreur'; } catch (e) { return e.message; } };
    out.badKey = await err(() => redactionOpenBook(env1, rk2));
    out.badEnv = [
      await err(() => redactionOpenBook(null, rk)),
      await err(() => redactionOpenBook({ ...env1, v: 2 }, rk)),
      await err(() => redactionOpenBook({ ...env1, data: env1.data.slice(0, 8) }, rk)),
      await err(() => redactionOpenBook({ ...env1, cipher: {} }, rk)),
    ];

    // épinglage : confiance de départ donnée par l'empreinte du code
    const pin = (fp, extra = {}) => ({ newsroomId: 'n1', keys: [], revoked: [], lastVersion: 0, pinFp: fp, ...extra });
    const vPin = await redactionVerify(f1, pin(out.fpA));
    out.pin = { ok: vPin.ok, reason: vPin.reason, keys: vPin.keys };
    const fBonly = await redactionSign(base([{ pub: B.pub, label: 'Autre', addedAt: 1 }]), B.priv, B.pub);
    const fBwithA = await redactionSign(base([eA, { pub: B.pub, label: 'Autre', addedAt: 1 }]), B.priv, B.pub);
    out.pinUnknown = [(await redactionVerify(fB, pin(out.fpA))).reason, (await redactionVerify(fBonly, pin(out.fpA))).reason, (await redactionVerify(fBwithA, pin(out.fpA))).reason];
    out.pinNewsroom = (await redactionVerify(fN2, pin(out.fpA))).reason;
    // relais depuis la clé du code : B endossée par A, fichier signé par B
    const vPinRelay = await redactionVerify(f3, pin(out.fpA));
    out.pinRelay = [vPinRelay.ok, (vPinRelay.keys || []).includes(A.pub), (vPinRelay.keys || []).includes(B.pub)];
    // A absente de payload.keys : refus ; empreinte du code révoquée dans le fichier : refus
    out.pinAbsent = (await redactionVerify(fAbsent, pin(out.fpA))).reason;
    out.pinSelfRevoked = (await redactionVerify(fSelf, pin(out.fpA))).reason;
    // pinFp ignoré quand des clés sont déjà connues
    out.pinIgnored = (await redactionVerify(fB, { ...trustA(0), pinFp: await redactionFingerprint(B.pub) })).reason;
    // fichier forgé : la clé publique du code (B) « endossée » par une clé quelconque (C) qui signe ; jamais accepté
    const eBbyCpin = await redactionEndorse(B.pub, 'Adjoint', C.priv, C.pub);
    const fForgedUp = await redactionSign(base([eBbyCpin, { pub: C.pub, label: 'Sans lien', addedAt: 1 }], { version: 3 }), C.priv, C.pub);
    out.pinForgedUp = (await redactionVerify(fForgedUp, pin(await redactionFingerprint(B.pub)))).reason;
    // clé de lecture en base64url → octets (aide partagée)
    const rkText = toB64url(new Uint8Array(32).fill(7));
    out.rkFrom = [redactionReadKeyFrom(rkText)?.length, redactionReadKeyFrom('court'), redactionReadKeyFrom(undefined), redactionReadKeyFrom(rkText + 'A')];
    return out;
  });

  check('constantes', JSON.stringify(r.constants) === '["tabulapix-redaction",1]', JSON.stringify(r.constants));
  check('clé : publique brute 32 octets en base64, privée pkcs8 en octets', r.keyShape[0] === 32 && r.keyShape[1], JSON.stringify(r.keyShape));
  check('enveloppe : format, formatVersion, payload en chaîne, Ed25519', JSON.stringify(r.f1Shape) === '["tabulapix-redaction",1,"string","Ed25519"]', JSON.stringify(r.f1Shape));
  check('aller-retour', r.rt.ok === true && r.rt.version === 1 && /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/.test(r.rt.fingerprint) && r.rt.fingerprint === r.fpA, JSON.stringify(r.rt));
  check('aller-retour : liste de confiance = clés du fichier', JSON.stringify(r.rt.keys) === JSON.stringify([r.pubA]), JSON.stringify(r.rt.keys));
  check('lecture sans confiance', r.read.every(Boolean), JSON.stringify(r.read));
  check('empreinte stable', r.fp[0] === r.fp[1] && r.fp[0] !== r.fp[2], JSON.stringify(r.fp));
  check('un octet changé', r.tamper[0] && r.tamper[1] === 'signature' && r.tamper[2] === 'signature', JSON.stringify(r.tamper));
  check('tronqué', r.trunc.ok === false && r.trunc.reason === 'format', JSON.stringify(r.trunc));
  check('texte vide, payload illisible : format (peut-être en cours d’écriture) ; null, autre format : foreign (pas un fichier de rédaction)', JSON.stringify(r.junk) === '["format","foreign","foreign","format"]', JSON.stringify(r.junk));
  check('clé inconnue', r.unknown === 'unknown-key', r.unknown);
  check('autre rédaction', r.newsroom === 'newsroom', r.newsroom);
  check('version : égale « same », inférieure « older », supérieure ok', JSON.stringify(r.version) === '["same","older",true]', JSON.stringify(r.version));
  check('endossement : forme', r.endorseShape[0] && r.endorseShape[1] === 'Adjoint' && r.endorseShape[2] === 'number' && r.endorseShape[3] && r.endorseShape[4] === 'string', JSON.stringify(r.endorseShape));
  check('relais', r.relay.ok === true && r.relay.hasA && r.relay.hasB && r.relay.fp, JSON.stringify(r.relay));
  check('relais forgé (endossé par une clé hors confiance, faux endosseur, date changée)', r.forged.every((x) => x === 'unknown-key'), JSON.stringify(r.forged));
  check('révoquée : un fichier ne retire pas sa propre clé', r.revoked[0] === 'unknown-key' && r.revoked[1] === 'unknown-key', JSON.stringify(r.revoked));
  check('révoquée : retirée par une autre clé de confiance', r.revoked[2] === true && r.revoked[3] === false && r.revoked[4] === true, JSON.stringify(r.revoked));
  check('révocation dans un fichier mal signé : fichier refusé', r.revokedBad === 'signature', r.revokedBad);
  check('révoquée puis rejouée : la v4 retient la révocation', r.replay.revOk === true && JSON.stringify(r.replay.revKeys) === JSON.stringify([r.replay.pubB]) && JSON.stringify(r.replay.revRevoked) === JSON.stringify([r.replay.pubA]), JSON.stringify(r.replay));
  check('révoquée puis rejouée : endossement ancien d\'une clé révoquée → unknown-key', r.replay.replay === 'unknown-key' && r.replay.replay2 === 'unknown-key', JSON.stringify(r.replay));
  check('liste revoked rendue (vide sans révocation)', JSON.stringify(r.revokedList) === '[[],[]]', JSON.stringify(r.revokedList));
  check('clé qui signe absente de payload.keys → unknown-key', JSON.stringify(r.absent) === '["unknown-key","unknown-key"]', JSON.stringify(r.absent));
  check('version plus récente de TabulaPix (minReaderVersion trop haut) : « newer », pas « format » ; minReaderVersion lisible : accepté ; signature d’un autre algorithme : format',
    r.fmt[0] === 'newer' && r.fmt[1] === 'newer' && r.fmt[2] === true && r.fmt[3] === 'format', JSON.stringify(r.fmt));
  check('deuxième passe : fonctions présentes', !r.v2fns.length, JSON.stringify(r.v2fns));
  if (!r.v2fns.length) {
    check('clé de lecture : 32 octets aléatoires', r.rk[0] && r.rk[1] === 32 && r.rk[2], JSON.stringify(r.rk));
    check('invitation aller-retour', Object.values(r.invite).every(Boolean), JSON.stringify(r.invite));
    check('invitation abîmée (caractère retiré, fin coupée, autre préfixe, autre version, JSON incomplet, clé courte, vide)', r.inviteBad.every((x) => x === 'format'), JSON.stringify(r.inviteBad));
    check('enveloppe v3 : forme et keyId', r.v3.shape[0] === 3 && r.v3.shape[1] === 'AES-GCM' && r.v3.shape[2] === 'string' && r.v3.shape[3] === 'string' && r.v3.shape[4] === r.v3.expId && r.v3.keyIdFn === r.v3.expId, JSON.stringify(r.v3));
    check('enveloppe v3 aller-retour, iv neuf, rien en clair', r.v3.same && r.v3.ivDiff && !r.v3.plain, JSON.stringify(r.v3));
    check('mauvaise clé → bad-key', r.badKey === 'bad-key', r.badKey);
    check('enveloppe mal formée → bad-envelope', r.badEnv.every((x) => x === 'bad-envelope'), JSON.stringify(r.badEnv));
    check('épinglage : fichier signé par la clé du code', r.pin.ok === true && JSON.stringify(r.pin.keys) === JSON.stringify([r.pubA]), JSON.stringify(r.pin));
    check('épinglage : signé par une autre clé → unknown-key', r.pinUnknown.every((x) => x === 'unknown-key'), JSON.stringify(r.pinUnknown));
    check('épinglage : autre rédaction que le code → newsroom', r.pinNewsroom === 'newsroom', r.pinNewsroom);
    check('épinglage : relais endossé par la clé du code', r.pinRelay.every(Boolean), JSON.stringify(r.pinRelay));
    check('épinglage : clé du code absente ou révoquée → unknown-key', r.pinAbsent === 'unknown-key' && r.pinSelfRevoked === 'unknown-key', JSON.stringify([r.pinAbsent, r.pinSelfRevoked]));
    check('épinglage : ignoré quand des clés sont connues', r.pinIgnored === 'unknown-key', r.pinIgnored);
    check('épinglage : clé du code « endossée » par une clé sans lien → unknown-key', r.pinForgedUp === 'unknown-key', r.pinForgedUp);
    check('redactionReadKeyFrom : 32 octets, sinon null', r.rkFrom[0] === 32 && r.rkFrom.slice(1).every((x) => x === null), JSON.stringify(r.rkFrom));
  }
  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
  if (failed) process.exitCode = 1;
})();
