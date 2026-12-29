# Configuration de rédaction — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** un fichier de rédaction signé, publié par un admin sur un lecteur réseau, auquel un TabulaPix peut se relier (facultatif, désactivé par défaut) pour recevoir la configuration et le carnet commun de la rédaction, en choisissant ce qu'il applique.

**Architecture :**
- Trois modules sans interface, chargés là où il faut :
  - `redaction-format.js` : format, signature Ed25519, empreinte, chaîne de clés, contrôle de version ;
  - `redaction-file.js` : accès au fichier par `showOpenFilePicker`, descripteur gardé dans IndexedDB, avec une doublure pour les tests ;
  - `redaction-merge.js` : différences et fusion à trois points des agences, dossiers et sélections.
- Côté iconographe, `popup-redaction.js` gère l'encart des Options, la liaison, la détection quotidienne, le bandeau et le dialogue d'application. Le carnet de la rédaction passe par `carnet-store.js` (stockage, masquage, liens) et `carnet.js` (affichage).
- Côté admin, une page `redaction.html` avec `redaction.js` (clé, carnet de la rédaction, publication).

**Tech Stack :**
- Chrome MV3, HTML/JS sans compilation.
- WebCrypto : Ed25519, AES-GCM, SHA-256.
- Argon2id via `vendor/hash-wasm`, réutilisé tel quel par `carnet-crypto.js`.
- File System Access API.
- Tests Playwright : `node tests/run.js <fichier>`, puis la suite complète.

**Spec :** `specs/2026-12-28-configuration-redaction.md` (validée, à lire avec ce plan).

## Global Constraints

- **Branche :** `claude/config-redaction`. Commits avec les deux lignes de fin habituelles (`Co-Authored-By: …`, `Claude-Session: …`), poussés sur cette branche seulement.
- **Désactivée par défaut.** La clé `redactionEnabled` est absente ou `false`. Tant que la case est décochée : aucun encart, bandeau ni mode admin, et aucune lecture de fichier. Rien à l'installation ni au premier lancement.
- **Manifeste et sécurité :**
  - aucune permission nouvelle dans le manifeste ;
  - la règle `content_security_policy` reste inchangée (`connect-src 'none'`) ;
  - aucune requête réseau nouvelle.
- **Fichier refusé :** un fichier non signé, signé par une clé inconnue, modifié, d'une autre rédaction ou d'une version inférieure n'est jamais appliqué, même en partie. La vérification se fait avant tout déchiffrement.
- **Format :**
  - enveloppe `{ format: "tabulapix-redaction", formatVersion: 1, payload: "<chaîne JSON>", sig: { key, alg: "Ed25519", value } }` ;
  - la signature porte sur les octets UTF-8 exacts de `payload` ;
  - `payload` vaut `{ newsroom: { id, name }, version, publishedAt, keys: [...], config, carnet? }`.
- **Empreinte :** SHA-256 de la clé publique brute, 16 caractères en 4 groupes de 4 séparés par « - », alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789`.
- **Carnet de la rédaction :**
  - chiffré AES-256-GCM, clé tirée de la phrase de lecture par Argon2id avec `CARNET_ARGON2`, enveloppe `sealCarnet` existante ;
  - jamais en clair, ni sur le disque ni dans `chrome.storage` ;
  - jamais dans les exports et sauvegardes de l'iconographe.
- **Données personnelles :** jamais modifiées sans choix explicite de l'iconographe (fiches, agences ajoutées, cases cochées dans la liste).
- **Textes :** FR et EN dans `i18n.js`, sobres, factuels, épicènes. Le test `i18n-keys.test.js` doit passer.
- **Tests, captures, vidéos :** données fictives seulement (example.org, téléphones « +33 6 39 98 … »).
- **Interdit dans tout le dépôt :** la chaîne « groupe »+« lemonde ». Vérifier avec `git grep -l` avant chaque commit de documentation.

## Review Focus

1. **Fichier lu pendant que l'admin l'écrit** (JSON tronqué) : refus `format`, rien n'est appliqué, nouvel essai au créneau suivant, sans message alarmant. → Tâche 1 (test `tronqué`) et tâche 5 (test `lecture partielle`).
2. **Phrase de lecture erronée** : message clair, le carnet ne change pas, et les parties de configuration restent applicables. → Tâche 6 (test `phrase de lecture fausse`).
3. **Carnet non activé ou verrouillé à l'arrivée d'une version** : la partie Carnet attend et s'applique au déverrouillage ; la configuration s'applique tout de suite. → Tâche 6 (test `en attente au déverrouillage`).
4. **Agence de la rédaction déjà ajoutée par l'iconographe sous un autre identifiant** (même site) : pas de doublon. À la première liaison, elle est reconnue par la règle « même site » de l'import existant et traitée comme déjà présente. → Tâche 3 (test `même site`).
5. **Popup ouvert plusieurs fois par jour** : une seule lecture automatique par 24 h, et « Vérifier maintenant » lit toujours. → Tâche 5 (test `une lecture par jour`).

---

### Task 1 : format, signature, empreinte, chaîne de clés

**Files :**
- Create : `extension/redaction-format.js`
- Modify : `extension/popup.html`, `extension/carnet.html` (balise `<script src="redaction-format.js">` après `shared.js`)
- Test : `tests/redaction-format.test.js` (évalué dans `carnet.html`, contexte sûr, comme `carnet-crypto.test.js`)

**Interfaces :**
- Consumes : `bytesToBase64`, `base64ToBytes` (`shared.js`).
- Produces (fonctions globales) :
  - `REDACTION_FORMAT = "tabulapix-redaction"` et `REDACTION_FORMAT_VERSION = 1` ;
  - `redactionGenerateKey() → Promise<{ pub: string /*base64 brut 32 o*/, priv: Uint8Array /*pkcs8*/ }>` ;
  - `redactionFingerprint(pub) → Promise<string>`, au format `"ABCD-EFGH-JKMN-PQRS"` ;
  - `redactionEndorse(newPub, label, priv, byPub) → Promise<KeyEntry>`, où `KeyEntry` vaut `{ pub, label, addedAt, endorsedBy?, endorsement?, revokedAt? }` ;
  - `redactionSign(payload: object, priv, pub) → Promise<object /*fichier*/>`, qui sérialise `payload` une seule fois ;
  - `redactionRead(text) → { ok: true, file, payload } | { ok: false, reason: "format" }`, qui parse sans faire confiance ;
  - `redactionVerify(file, trust) → Promise<{ ok: true, payload, keys: string[], fingerprint } | { ok: false, reason }>`.
    - `trust` vaut `null` (première liaison) ou `{ newsroomId, keys: string[], lastVersion }`.
    - `reason` vaut l'un de : `"format" | "unknown-key" | "signature" | "newsroom" | "older" | "same"`.
    - `keys` est la liste de confiance mise à jour en suivant la chaîne depuis `trust.keys`.
    - Avec `trust === null`, la clé qui signe doit figurer dans `payload.keys` et ne pas être révoquée ; `fingerprint` est celle de cette clé.

- [ ] **Step 1 : écrire les tests qui échouent** (`tests/redaction-format.test.js`)
  - `aller-retour` : générer une clé, signer `{ newsroom:{id:"n1",name:"Ex"}, version:1, publishedAt:"2026-12-28T10:00:00Z", keys:[{pub,label:"Camille Martin",addedAt:1}], config:{} }`, puis `redactionVerify(f, null)` donne `ok:true`, `payload.version === 1` et `fingerprint` conforme à `/^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/`.
  - `empreinte stable` : la même `pub` donne deux fois la même empreinte, deux clés donnent deux empreintes différentes.
  - `un octet changé` : un caractère de `payload` modifié donne `reason === "signature"`.
  - `tronqué` : `redactionRead(text.slice(0, text.length/2))` donne `reason === "format"`.
  - `clé inconnue` : un fichier signé par une autre clé, avec `trust.keys = [pubA]`, donne `"unknown-key"`.
  - `autre rédaction` : `newsroom.id "n2"` avec `trust.newsroomId "n1"` donne `"newsroom"`.
  - `version` : `version 3` avec `lastVersion 3` donne `"same"` ; `version 2` avec `lastVersion 3` donne `"older"` ; `version 4` donne `ok`.
  - `relais` : B est endossée par A dans la v2 et la v3 est signée par B. Avec `trust.keys=[A]`, la v3 seule (v2 jamais vue) donne `ok` et `keys` contient A et B.
  - `relais forgé` : un endossement de B signé par une clé hors de la confiance donne `"unknown-key"` pour un fichier signé par B.
  - `révoquée` : A est révoquée (`revokedAt`) dans le fichier et le fichier est signé par A : `"unknown-key"`. Un fichier signé par B qui révoque A donne `ok`, et `keys` ne contient plus A.
  - `format inconnu` : `formatVersion: 2` avec `minReaderVersion: 2` donne `"format"`.
- [ ] **Step 2 : lancer** `node tests/run.js redaction-format`. Résultat attendu : ÉCHEC (`redactionGenerateKey is not defined`).
- [ ] **Step 3 : écrire `extension/redaction-format.js`** avec les signatures ci-dessus.
  - Ed25519 par `crypto.subtle` (`{ name: "Ed25519" }`) ; `endorsement` signe la chaîne `"tabulapix-endorse\n" + newPub + "\n" + addedAt`.
  - Ordre de vérification : `format` → clés de confiance après la chaîne → `unknown-key` → `signature` → `newsroom` → version.
  - Chaîne : partir de `trust.keys` et ajouter répétitivement toute entrée dont `endorsedBy` est déjà de confiance et dont l'endossement est valide ; retirer les entrées révoquées par une clé de confiance.
  - Une version ne peut pas révoquer la clé qui la signe : `"unknown-key"`.
- [ ] **Step 4 : lancer** `node tests/run.js redaction-format`. Résultat attendu : tous OK.
- [ ] **Step 5 : commit** « Newsroom file: format, Ed25519 signature, fingerprint, key chain ».

### Task 2 : accès au fichier, avec une doublure pour les tests

**Files :**
- Create : `extension/redaction-file.js`
- Modify : `extension/popup.html`, `extension/redaction.html` (à la tâche 8)
- Test : `tests/redaction-file.test.js`

**Interfaces :**
- Produces : l'objet global `RedactionFile` :
  - `supported() → boolean` (`typeof showOpenFilePicker === "function"`) ;
  - `pick() → Promise<{ name } | null>` : choisit un fichier et garde le descripteur dans IndexedDB (base `tabulapix-redaction`, magasin `h`, clé `read`) ; `null` si l'utilisateur annule ;
  - `state() → Promise<"none" | "granted" | "prompt" | "denied">` : `queryPermission({ mode: "read" })` sans rien demander ;
  - `read({ ask }) → Promise<{ ok: true, text, name, modified } | { ok: false, reason: "none" | "denied" | "missing" }>` : avec `ask: true`, appelle `requestPermission` si besoin ; `NotFoundError` donne `"missing"` ;
  - `pickText() → Promise<string | null>` : repli avec `<input type="file">` (aucun descripteur gardé) ;
  - `saveAs(text, suggestedName) → Promise<boolean>` : `showSaveFilePicker`, descripteur gardé sous la clé `write` ; sans l'API, télécharge via un lien `blob:` ;
  - `write(text, { ask }) → Promise<{ ok: true } | { ok: false, reason }>` : réécrit le fichier de la clé `write` ;
  - `readWritten({ ask })` : relit ce même fichier, pour la vérification avant publication ;
  - `forget(which: "read" | "write") → Promise<void>`.
- Doublure : si `globalThis.__redactionFileDouble` existe à l'appel, chaque méthode lui est déléguée sous le même nom. Les tests l'installent par `addInitScript`.

- [ ] **Step 1 : écrire les tests qui échouent.** Ils sont évalués dans `popup.html` avec une doublure en mémoire :
  - `délégation` : `RedactionFile.read({ask:false})` rend le texte de la doublure ;
  - `sans API` : `supported()` vaut `false` quand la doublure le dit, et `pickText` est appelé ;
  - `vrai module sans descripteur` : sans doublure, `state()` vaut `"none"` et `read({ask:false})` donne `reason === "none"`.
- [ ] **Step 2 : lancer** `node tests/run.js redaction-file`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire `extension/redaction-file.js`.** Toute erreur DOM est convertie en `reason` (`NotFoundError` → `missing`, `NotAllowedError` → `denied`, annulation → `null`).
- [ ] **Step 4 : lancer le test.** Résultat attendu : OK.
- [ ] **Step 5 : commit** « Newsroom file: file access module with a test double ».

### Task 3 : différences et fusion à trois points

**Files :**
- Create : `extension/redaction-merge.js` (chargé dans `popup.html`)
- Test : `tests/redaction-merge.test.js` (fonctions pures, évaluées dans `popup.html`)

**Interfaces :**
- Consumes : la forme des agences, dossiers et sélections du format de configuration (`shared.js`, bloc « Fichier de configuration ») et la règle « même site » de `mergeConfigImport` (à extraire en `sameAgencySite(a, b)` dans `shared.js` si elle n'est pas déjà isolée).
- Produces :
  - `REDACTION_PARTS = ["agencies", "folders", "selections", "settings"]` ;
  - `redactionDiff(base, next, part) → { added: Item[], removed: Item[], changed: Item[] }`, où `base` vaut `null` à la première liaison (tout est ajouté) ;
  - `redactionMerge(local, base, next, part, { take: Set<id> }) → { result: Item[] | object, conflicts: Conflict[] }`, où `Conflict` vaut `{ id, kind: "changed" | "removed", local, theirs }`.
- Règles, copiées du spec :
  - un élément non touché (local identique à `base`, sans tenir compte de `checked`) suit `next`, y compris le retrait ;
  - un élément touché garde la version locale et produit un `Conflict`, sauf si son `id` est dans `take` ;
  - `checked` local n'est jamais modifié ; un élément ajouté prend le `checked` de `next` ;
  - à la première liaison, un élément de `next` qui correspond à un élément local (même `id`, ou même site pour une agence) est considéré comme non touché et reçoit l'identifiant de la rédaction ;
  - `settings` : remplace les clés fournies par `next`, seulement si la partie est cochée.

- [ ] **Step 1 : écrire les tests qui échouent :**
  - `ajout` : `next` a une agence en plus, qui est ajoutée avec son `checked` ;
  - `modif non touchée` : base A(url1), local A(url1), next A(url2) donne A(url2) sans conflit ;
  - `modif touchée` : base A(url1), local A(url3), next A(url2) donne A(url3) et 1 conflit `changed` ; avec `take={A}`, donne A(url2) ;
  - `retrait non touché` : retiré ; `retrait touché` : gardé, 1 conflit `removed` ;
  - `case cochée` : local A `checked:false` (base `true`), next A modifié : A suit `next` mais garde `checked:false`, sans conflit ;
  - `même site` : première liaison, local « Photothèque Exemple » ajoutée par l'iconographe (id `c-1`, même site que l'agence de la rédaction `r-9`) : une seule agence au résultat, d'id `r-9` ;
  - `ajout personnel` : agence locale absente de base et de next, gardée telle quelle ;
  - `dossiers et sélections` : renommage non touché appliqué, renommage touché en conflit ;
  - `diff` : comptes `added`, `removed` et `changed` justes pour l'exemple du bandeau (+3, −1, 2 modifiées).
- [ ] **Step 2 : lancer** `node tests/run.js redaction-merge`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire `extension/redaction-merge.js`.** L'égalité porte sur les champs exportés par le format de configuration pour chaque type, hors `checked` et l'ordre.
- [ ] **Step 4 : lancer** le test, puis `node tests/run.js import-add-selections` et `node tests/run.js export-parts` (non-régression si `sameAgencySite` a été extrait). Résultat attendu : OK.
- [ ] **Step 5 : commit** « Newsroom file: three-way merge of agencies, folders and selections ».

### Task 4 : case des Options, liaison, confiance

**Files :**
- Create : `extension/popup-redaction.js` (chargé dans `popup.html` après `popup-backup.js`)
- Modify : `extension/popup.html` (case et encart dans la section Sauvegarde et partage de `#settingsView`), `extension/i18n.js`, `extension/pix.css` (si besoin)
- Test : `tests/redaction-link.test.js`

**Interfaces :**
- Consumes : `RedactionFile` (tâche 2), `redactionRead` / `redactionVerify` / `redactionFingerprint` (tâche 1).
- Produces :
  - clés `chrome.storage.local` :
    - `redactionEnabled: boolean` ;
    - `redactionTrust: { newsroomId, name, keys: string[], lastVersion, appliedAt, lastCheck, lastSeenVersion, mode: "linked" | "manual" }` ;
    - `redactionBase: { agencies?, folders?, selections?, settings?, carnetVersion? }`, la dernière version appliquée de chaque partie ;
  - `redactionOpenApply(payload, { first })` : ouvre le dialogue d'application (écrit à la tâche 5 ; ici, un simple point d'entrée appelé après la confirmation de l'empreinte).
- Comportement et textes (FR, avec la clé EN équivalente) :
  - case « Configuration de la rédaction » (`opt.redaction.enable`), décochée par défaut ;
  - **Relier…** (`opt.redaction.link`) ; sans `supported()`, « Importer la configuration de la rédaction… » (`opt.redaction.import`) ;
  - confirmation : « Rédaction : {name}. Empreinte de la clé : {fp}. Vérifiez qu'elle correspond à celle donnée par votre admin. » avec **C'est la bonne** / **Annuler** ;
  - une fois relié : ligne d'état « {name} · version {n} du {date} · vérifiée {quand} », plus **Vérifier maintenant** et **Délier** ;
  - raisons de refus (`opt.redaction.refused.<reason>`), par exemple `unknown-key` : « Ce fichier est signé par une clé que ce poste ne connaît pas. Si votre rédaction a changé de clé, reliez-vous à nouveau. » ;
  - `missing` : « Lecteur de la rédaction introuvable (pas sur le réseau du bureau ?). Votre configuration actuelle reste en place. »

- [ ] **Step 1 : écrire les tests qui échouent** (popup, doublure installée) :
  - `désactivée par défaut` : profil neuf, aucun élément `[data-redaction]` visible hors de la case, et la doublure ne reçoit aucun appel en 2 s ;
  - `relier` : cocher, cliquer Relier ; la doublure rend un fichier signé valide ; l'empreinte affichée égale `redactionFingerprint(pub)` ; « C'est la bonne » écrit `redactionTrust` (`newsroomId`, `keys`, `mode:"linked"`) et appelle `redactionOpenApply` ;
  - `annuler` : « Annuler » n'écrit rien ;
  - `refus` : un fichier modifié d'un octet affiche le texte `opt.redaction.refused.signature`, et `redactionTrust` reste absent ;
  - `sans API` : `supported()` à `false`, le bouton s'appelle « Importer la configuration de la rédaction… », `mode:"manual"` ;
  - `délier` : `redactionTrust` est supprimé, `forget("read")` est appelé, et agences et réglages restent inchangés ;
  - `décocher` : l'encart disparaît, et `redactionTrust` est gardé pour un retour.
- [ ] **Step 2 : lancer** `node tests/run.js redaction-link`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire le code** (encart dans le style des autres blocs des Options ; voir DESIGN.md et `options-layout.test.js`).
- [ ] **Step 4 : lancer** `redaction-link`, `options-layout`, `i18n-keys` et `first-run`. Résultat attendu : OK. Si la hauteur d'Options dépasse la limite actuelle d'`options-layout`, relever la limite et noter pourquoi dans le commit.
- [ ] **Step 5 : commit** « Newsroom file: Settings checkbox, linking and fingerprint confirmation ».

### Task 5 : détection quotidienne, bandeau, dialogue d'application

**Files :**
- Modify : `extension/popup-redaction.js`, `extension/popup.html`, `extension/i18n.js`, `extension/popup-status.js` (bandeau dans la liste de messages existante)
- Test : `tests/redaction-apply.test.js`

**Interfaces :**
- Consumes : `redactionDiff` / `redactionMerge` (tâche 3), l'état et les fonctions d'application de la configuration existante (`mergeConfigImport`, `importEffects` pour les effets de bord comme les permissions et les groupes d'onglets), `redactionTrust` / `redactionBase` (tâche 4).
- Produces :
  - `redactionCheck({ manual }) → Promise<"none" | "same" | "new" | "refused" | "missing" | "prompt">`, qui écrit `lastCheck` et `lastSeenVersion` ;
  - clé `redactionPendingCarnet: { newsroomId, version, envelope }` quand la partie Carnet est cochée (consommée à la tâche 6).
- Règles :
  - **Lecture automatique** à l'ouverture du popup si `redactionEnabled`, `mode === "linked"`, `Date.now() - lastCheck ≥ 86_400_000` et `state() === "granted"`. Sinon, aucune lecture.
  - **État `prompt`** : la ligne d'état propose « Vérifier la configuration de la rédaction » (`read({ ask: true })`).
  - **Bandeau** : « Configuration de la rédaction : version {n} du {date} » avec **Voir** et **Plus tard** ; « Plus tard » le masque jusqu'à la prochaine ouverture.
  - **Dialogue** : une ligne par partie présente, avec ses comptes (`redactionDiff` par rapport à `redactionBase`) ; Réglages décochés par défaut ; liste des conflits avec une case chacun, décochée par défaut ; **Appliquer** et **Plus tard**.
  - **Appliquer** : fusionne chaque partie cochée, met à jour `redactionBase[part]` pour ces parties seulement, `lastVersion = version` et `keys` depuis `redactionVerify`. Une partie décochée garde sa base, donc ses changements reviennent à la version suivante.

- [ ] **Step 1 : écrire les tests qui échouent :**
  - `une lecture par jour` : deux ouvertures du popup donnent 1 appel `read` ; `lastCheck` reculé de 25 h donne 2 appels ; « Vérifier maintenant » lit toujours ;
  - `pas de lecture sans accord` : `state()` à `"prompt"` donne 0 appel `read`, et le lien « Vérifier la configuration de la rédaction » est visible ;
  - `lecture partielle` : la doublure rend un JSON tronqué ; aucun bandeau, aucune écriture, état `refused` discret ;
  - `bandeau et comptes` : v2 avec +3 agences, −1, 2 modifiées et un nouveau dossier donne le bandeau, puis Voir affiche « + 3 · − 1 · 2 modifiées » et « 1 nouveau » ;
  - `réglages décochés` : Appliquer laisse la langue inchangée ; cocher Réglages la change ;
  - `partie décochée revient` : Dossiers décoché à la v2, puis v3 sans changement de dossiers : le dialogue de la v3 propose encore le nouveau dossier ;
  - `conflit` : une agence modifiée localement apparaît en conflit, décochée ; Appliquer garde la version locale, cocher prend celle de la rédaction ;
  - `version plus ancienne` : v1 après la v2 appliquée : rien, état `refused` (`older`) ;
  - `introuvable` : `read` donne `missing`, la ligne d'état affiche le texte `missing`, sans bandeau ;
  - `carnet en attente` : Carnet coché écrit `redactionPendingCarnet` avec l'enveloppe du fichier.
- [ ] **Step 2 : lancer** `node tests/run.js redaction-apply`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire le code.**
- [ ] **Step 4 : lancer** `redaction-apply`, `redaction-link`, `import-permissions`, `import-tabgroups` et `messages-fold`. Résultat attendu : OK.
- [ ] **Step 5 : commit** « Newsroom file: daily check, banner and apply dialog ».

### Task 6 : carnet de la rédaction dans le stockage du carnet

**Files :**
- Modify : `extension/carnet-store.js`, `extension/carnet-share.js` (filtre à l'export), `extension/shared.js` (filtre dans `buildConfigExport`)
- Test : `tests/carnet-redaction-store.test.js`

**Interfaces :**
- Consumes : `redactionPendingCarnet` (tâche 5), `openCarnet` / `carnetArgon2Raw` / `carnetImportKey` (`carnet-crypto.js`).
- Produces (méthodes de `Carnet`) :
  - `applyRedaction(pending, readPass?) → Promise<{ ok: true, added, updated, removed, links: Match[] } | { ok: false, reason: "locked" | "need-pass" | "bad-pass" }>` :
    - sans `readPass`, utilise la clé de lecture gardée si son sel correspond à celui de l'enveloppe, sinon renvoie `need-pass` ;
    - remplace tout l'ensemble `source: "redaction"`, efface `redactionPendingCarnet` en cas de succès, et garde la clé de lecture dans les métadonnées chiffrées du carnet (`meta.redaction = { newsroomId, salt, kdf, keyRaw }`) ;
  - `list()` : les fiches `source:"redaction"` masquées par une fiche personnelle portant `origin.id` égal à leur `rid` n'y figurent pas ; chaque fiche porte `redaction: true` ou `origin` ;
  - `copyFromRedaction(rid) → Promise<Person>` : crée la version personnelle avec `origin: { newsroom, id: rid, rev }` ;
  - `redactionUpdates() → Array<{ personalId, rid, rev }>` : versions personnelles dont la `rev` d'origine est dépassée ;
  - `takeRedaction(personalId) → Promise<void>` : remplace la version personnelle par la fiche de la rédaction (supprime la copie) ;
  - `keepMine(personalId) → Promise<void>` : met `origin.rev` à jour sans rien changer d'autre ;
  - `redactionMatches() → Match[]`, où `Match` vaut `{ personalId, rid, diffs: string[] }`, avec la même correspondance que côté admin : e-mail en minuscules, téléphone normalisé E.164 par `carnet-fields.js`, ou prénom et nom sans casse ni accents ;
  - `link(personalId, rid)` et `dismissLink(personalId, rid)`, refus gardé dans `meta.redaction.dismissed` ;
  - `removeRedaction() → Promise<void>` : retire l'ensemble et les métadonnées.
  - Exports : `exportKeep`, `exportSealed`, l'enveloppe de `buildConfigExport` et « tout partager » excluent les fiches `source:"redaction"` ; un import « Remplacer » les garde.

- [ ] **Step 1 : écrire les tests qui échouent** (dans `carnet.html`) :
  - `application` : une enveloppe de 3 fiches avec la bonne phrase donne `added:3`, `list()` en contient 3 avec `redaction:true`, et `redactionPendingCarnet` est effacé ;
  - `phrase de lecture fausse` : `bad-pass`, `list()` inchangée, l'attente gardée ;
  - `sans retaper` : une 2e version au même sel s'applique sans `readPass` ; un sel différent donne `need-pass` ;
  - `en attente au déverrouillage` : carnet verrouillé donne `locked` ; après `unlock`, l'application réussit ;
  - `remplacement` : une v2 sans la fiche R2 la retire ; les fiches personnelles restent identiques à l'octet ;
  - `version personnelle masque` : `copyFromRedaction("R1")` donne une seule ligne pour ce photographe, avec `origin` ;
  - `mise à jour` : v3 avec R1 `rev` 2 donne `redactionUpdates()` avec une entrée ; `keepMine` la vide ; `takeRedaction` revient à la fiche de la rédaction ;
  - `doublons` : une fiche personnelle avec le même e-mail en majuscules, ou le même téléphone saisi « 06 39 98 00 11 » face à « +33639980011 », donne un `Match` avec `diffs` ; `link` masque R ; `dismissLink` ne le repropose plus ;
  - `exports sans rédaction` : `exportKeep` déchiffré ne contient aucune fiche `source:"redaction"` ; idem pour `buildConfigExport` ;
  - `remplacer garde` : `applyImport(..., "replace")` garde l'ensemble Rédaction ;
  - `jamais en clair` : `chrome.storage.local` sérialisé ne contient aucun nom de fiche de la rédaction.
- [ ] **Step 2 : lancer** `node tests/run.js carnet-redaction-store`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire le code.** Les fiches de la rédaction vivent dans les mêmes données chiffrées que les personnelles (`source`, `rid`, `rev`), pas dans un second magasin.
- [ ] **Step 4 : lancer** `carnet-redaction-store`, `carnet-store`, `config-carnet`, `config-carnet-roundtrip` et `carnet-share-entries`. Résultat attendu : OK.
- [ ] **Step 5 : commit** « Address book: newsroom entries, personal versions, links, excluded from exports ».

### Task 7 : carnet de la rédaction dans l'interface du carnet

**Files :**
- Modify : `extension/carnet.js`, `extension/carnet.html`, `extension/i18n.js`, `extension/pix.css`
- Test : `tests/carnet-redaction-ui.test.js`

**Interfaces :**
- Consumes : les méthodes de `Carnet` de la tâche 6.
- Comportement :
  - **Au déverrouillage**, si `redactionPendingCarnet` existe : `applyRedaction`. En cas de `need-pass`, une fenêtre « Phrase de lecture de la rédaction » (`carnet.redaction.pass`) s'ouvre. Ensuite, si `links` n'est pas vide, une liste « Ces fiches semblent déjà dans votre carnet » propose, pour chacune, les différences et **Lier** / **Ce n'est pas la même personne**.
  - **Fiche de la rédaction** : marqueur « Rédaction » (`carnet.redaction.badge`) ; **Modifier** crée la version personnelle, puis ouvre l'édition habituelle.
  - **Version personnelle** : « votre version » ; si une mise à jour existe, « La rédaction a mis à jour cette fiche · Voir ». Voir montre les deux versions, avec **Garder la mienne** et **Reprendre celle de la rédaction**.
  - **Réglages du carnet** : **Retirer les fiches de la rédaction**, en lien discret, avec confirmation.

- [ ] **Step 1 : écrire les tests qui échouent :**
  - `marqueur` : une fiche de la rédaction affiche le badge, une fiche personnelle non ;
  - `modifier crée la copie` : Modifier, changer les notes, Enregistrer donne une seule ligne pour ce photographe, avec « votre version » ;
  - `mise à jour visible` : avec `redactionUpdates` non vide, le texte de mise à jour est présent ; « Garder la mienne » le fait disparaître ;
  - `phrase de lecture au déverrouillage` : `need-pass` ouvre la fenêtre, la bonne phrase applique ;
  - `liens proposés` : un doublon donne une proposition avec les différences ; « Ce n'est pas la même personne » garde deux lignes et ne repropose plus ;
  - `retirer` : après confirmation, plus aucun badge.
- [ ] **Step 2 : lancer** `node tests/run.js carnet-redaction-ui`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire le code** (marqueurs et liens discrets dans le système de DESIGN.md).
- [ ] **Step 4 : lancer** `carnet-redaction-ui`, `carnet-cards`, `carnet-ui` et `carnet-actions`. Résultat attendu : OK.
- [ ] **Step 5 : commit** « Address book: newsroom badge, your version, updates and links in the interface ».

### Task 8 : page admin, clé et publication de la configuration

**Files :**
- Create : `extension/redaction.html`, `extension/redaction.js`
- Modify : `extension/popup-redaction.js` (bouton « Je publie la configuration de ma rédaction… » quand la case est cochée), `extension/i18n.js`, `extension/pix.css`
- Test : `tests/redaction-admin.test.js`

**Interfaces :**
- Consumes : `redactionGenerateKey`, `redactionEndorse`, `redactionSign`, `redactionRead`, `redactionVerify`, `redactionFingerprint` (tâche 1) ; `RedactionFile.saveAs` / `write` / `readWritten` (tâche 2) ; `buildConfigExport([...EXPORT_PARTS])` (`shared.js`, sans le carnet) ; `sealCarnet` / `openCarnet` (`carnet-crypto.js`).
- Produces :
  - clé `redactionAdmin: { newsroom: { id, name }, keys: KeyEntry[], myPub, privSealed /*sealCarnet({ priv }, phraseAdmin)*/, lastPublished: number, carnetSealed? /*tâche 9*/, readKdf? }` ;
  - fichier de sauvegarde de clé `tabulapix-cle-redaction.json` = `{ kind: "tabulapix-redaction-key", newsroom, pub, privSealed }`.
- Comportement :
  - **Créer** : nom de la rédaction, phrase d'admin deux fois, empreinte affichée avec « Communiquez cette empreinte à votre équipe de vive voix ou par écrit », sauvegarde de clé proposée avec l'avertissement « Phrase oubliée = clé perdue ».
  - **Restaurer une clé** : depuis le fichier de sauvegarde.
  - **Publier…** :
    1. phrase d'admin ;
    2. `readWritten` : si la `version` en place dépasse `lastPublished`, arrêt avec « Une version plus récente a été publiée par {label} le {date}. Reprenez-la d'abord. » (la reprise vient à la tâche 9) ;
    3. `payload` avec `version = max(lastPublished, version en place) + 1`, `config` = `buildConfigExport` des parties cochées ;
    4. signature, `write` (ou `saveAs` la première fois, ou téléchargement sans API) ;
    5. résumé des changements affiché avant d'écrire (`redactionDiff` contre la version en place).

- [ ] **Step 1 : écrire les tests qui échouent** (page `redaction.html`, doublure) :
  - `créer` : `redactionAdmin` écrit, `privSealed` ne contient pas la clé en clair, empreinte affichée conforme ;
  - `publier et relire` : Publier écrit un fichier, que `redactionVerify(file, {keys:[myPub], newsroomId, lastVersion:0})` donne `ok`, avec `version:1` et `config.agencies` égal à la liste de l'admin ;
  - `jamais la dernière recherche ni le carnet` : le `payload` ne contient pas la dernière recherche, et ne contient `carnet` que s'il est fourni (tâche 9) ;
  - `mauvaise phrase d'admin` : message, rien n'est écrit ;
  - `pas d'écrasement` : le fichier en place porte `version:5` et `lastPublished` vaut 3 : arrêt avec le message, rien n'est écrit ;
  - `sans API` : `saveAs` télécharge, le contenu se vérifie ;
  - `de bout en bout` : publier sur la doublure, puis dans un second contexte (iconographe), relier, confirmer l'empreinte, appliquer : agences identiques à celles de l'admin.
- [ ] **Step 2 : lancer** `node tests/run.js redaction-admin`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire le code.**
- [ ] **Step 4 : lancer** `redaction-admin`, `redaction-link`, `redaction-apply` et `security`. Résultat attendu : OK.
- [ ] **Step 5 : commit** « Newsroom admin page: key, backup and publishing the configuration ».

### Task 9 : carnet de la rédaction côté admin, reprise, ajout d'un admin

**Files :**
- Modify : `extension/redaction.html`, `extension/redaction.js`, `extension/i18n.js`, `extension/pix.css`
- Test : `tests/redaction-admin-carnet.test.js`

**Interfaces :**
- Consumes : les lecteurs existants de codes de partage, .vcf et exports de carnet (`carnet-share.js`, `carnet-vcard.js`, `Carnet.previewImport`) ; la normalisation des champs (`carnet-fields.js`) ; la même correspondance de doublons que `Carnet.redactionMatches` (factoriser une fonction pure `carnetSamePerson(a, b) → string[] | null` dans `carnet-fields.js`, utilisée des deux côtés).
- Comportement :
  - Le carnet de la rédaction est gardé dans `redactionAdmin.carnetSealed` (`sealCarnet` avec la phrase d'admin) ; chaque fiche a un `rid` stable et une `rev` qui augmente à chaque modification.
  - **Collecter** : coller un code, importer .vcf et exports, copier depuis le carnet personnel.
  - **Fusionner** : liste des doublons proposés, champ par champ.
  - **Tableau** : colonnes nom, prénom, lieu principal, téléphone, e-mail, notes, provenance ; édition dans la cellule, tri, filtre, sélection multiple pour supprimer.
  - **Phrase de lecture** : choisie à la première publication avec carnet (deux fois), puis « Changer la phrase de lecture » (nouveau sel).
  - **Publier** ajoute `payload.carnet = sealCarnet(fiches, phraseLecture)`.
  - **Reprendre depuis le fichier publié** : la clé doit être dans la chaîne ; choisir le fichier, phrase de lecture ; reprend `config` (affichée pour information), le carnet (`rid` et `rev` compris), `lastPublished = version` et `keys`.
  - **Ajouter un admin** : coller le code `tabulapix-admin:<pub>:<label>` produit par « Mon code d'admin » chez le nouvel admin ; l'entrée est endossée à la publication suivante. **Retirer un admin** : `revokedAt`.

- [ ] **Step 1 : écrire les tests qui échouent :**
  - `collecter` : un code de partage et un .vcf de 2 contacts donnent 3 fiches avec `rid` ;
  - `doublons` : deux fiches au même téléphone sont proposées ; fusionner en garde une seule, avec les champs choisis ;
  - `rev` : modifier une cellule fait passer `rev` de 1 à 2 ;
  - `publier le carnet` : chez un iconographe, `applyRedaction` avec la phrase de lecture donne les fiches de l'admin ;
  - `changer la phrase de lecture` : la publication suivante a un autre sel ; l'iconographe reçoit `need-pass` ;
  - `reprendre` : dans un second contexte admin (clé restaurée), reprendre depuis le fichier donne le même carnet, et la publication suivante porte `version + 1` ;
  - `ajouter un admin` : B ajouté, publié par A, puis une version publiée par B est acceptée par un poste qui ne connaissait que A ;
  - `retirer un admin` : A retiré par B ; une version ensuite signée par A est refusée (`unknown-key`).
- [ ] **Step 2 : lancer** `node tests/run.js redaction-admin-carnet`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 : écrire le code.**
- [ ] **Step 4 : lancer** `redaction-admin-carnet`, `carnet-redaction-store` et `carnet-vcard`. Résultat attendu : OK.
- [ ] **Step 5 : commit** « Newsroom admin page: newsroom address book, take over, add an admin ».

### Task 10 : documentation et suite complète

**Files :**
- Modify : `PRIVACY.md` (et sa version EN si elle existe), `README.md`, `README.fr.md`, `docs/faq/index.html`, `docs/en/faq/index.html`, `store/fiche-chrome-web-store.md`, `DESIGN.md`, `CHANGELOG.md`, `CHANGELOG.fr.md` (sous [Unreleased] / [Non publié]), `ROADMAP.md`, `ROADMAP.fr.md`
- Test : `tests/carnet-docs.test.js` (s'il vérifie des phrases de la FAQ, l'ajuster)

- [ ] **Step 1 : rédiger les textes.**
  - Confidentialité : TabulaPix lit un fichier choisi par l'utilisateur, sur son ordinateur ou un lecteur réseau, sans rien envoyer ; fonction désactivée par défaut.
  - FAQ : une question « Partager la configuration de la rédaction ? » dans le groupe adapté.
  - CHANGELOG FR/EN : une entrée.
  - ROADMAP : le coffre des identifiants renvoie au fichier de rédaction pour la liaison (deuxième étape du spec).
- [ ] **Step 2 : lancer** `git grep -l "groupe""lemonde"`. Résultat attendu : aucun fichier.
- [ ] **Step 3 : lancer la suite complète** `node tests/run.js`. Résultat attendu : « N/N fichiers réussis ».
- [ ] **Step 4 : commit** « Newsroom file: privacy policy, FAQ, README, store listing, changelog ».
