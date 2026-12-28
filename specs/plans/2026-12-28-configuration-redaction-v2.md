# Configuration de rédaction, deuxième passe : plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** remplacer la phrase d'admin, la phrase de lecture et la comparaison d'empreinte par une seule phrase (celle du carnet personnel) et un code d'invitation collé une fois, et réorganiser la page d'administration en rubriques, avec des premiers pas.

**Architecture :**
- `redaction-format.js` gagne le code d'invitation, l'enveloppe v3 du carnet de la rédaction (clé de lecture aléatoire, sans Argon2id) et la confiance de départ donnée par l'empreinte du code.
- Les secrets de l'admin (clé privée, clé de lecture, carnet de la rédaction) vont dans les métadonnées chiffrées du carnet personnel (`meta.admin`). Déverrouiller son carnet ouvre donc l'administration.
- Côté iconographe, la clé de lecture va dans `meta.redaction` du carnet, ou dans `chrome.storage.session` tant que le carnet n'est pas disponible.
- La page `redaction.html` est restructurée en quatre rubriques.

**Tech Stack :** Chrome MV3, HTML/JS sans compilation, WebCrypto (Ed25519, AES-GCM, SHA-256), Argon2id (hash-wasm) seulement pour le carnet personnel et le fichier de sauvegarde, tests Playwright (`node tests/run.js <fichier>`).

**Spec :** `specs/2026-12-28-configuration-redaction-v2.md` (validée). Elle amende `specs/2026-12-28-configuration-redaction.md` : lire les deux.

## Global Constraints

- **Branche** `claude/config-redaction`. Chaque commit se termine exactement par :
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01CeJDTDncjuPL2TNQdTgCcr
  ```
  Ne pas pousser.
- **Aucune migration** : rien n'est publié. Les tests existants qui supposent une phrase d'admin ou une phrase de lecture sont réécrits, jamais supprimés sans remplaçant.
- **Un seul secret par personne** : la phrase de son carnet. Plus aucune phrase d'admin ni phrase de lecture dans l'interface. Seul le fichier de sauvegarde de la clé garde une phrase propre, demandée seulement pour sauvegarder ou restaurer.
- **Code d'invitation** :
  - une ligne `TabulaPix-redaction:1:<base64url>` ;
  - contenu JSON `{ v: 1, newsroom: { id, name }, fp, readKey }` ;
  - `fp` = empreinte de la clé qui signe (format existant `XXXX-XXXX-XXXX-XXXX`) ;
  - `readKey` = 32 octets aléatoires en base64url.
- **Enveloppe v3 du carnet de la rédaction** : `{ v: 3, cipher: { name: "AES-GCM", iv }, data, keyId }`.
  - Clé AES-256 brute, iv neuf à chaque publication.
  - `keyId` = les 8 premiers octets de SHA-256(readKey), en base64url.
- **Rien en clair** :
  - aucune fiche, ni la clé de lecture, ni la clé privée dans `chrome.storage.local` ou un fichier ;
  - la clé de lecture n'existe en clair que dans `chrome.storage.session` (côté iconographe sans carnet) ou en mémoire.
- **Système visuel** : celui de DESIGN.md (filets, coins pixel, boîtes carrées à escalier `pix-box`, rouge en simple touche).
- **Textes** :
  - FR et EN dans `i18n.js`, sobres et épicènes ;
  - aucun terme de cryptographie dans le parcours principal (empreinte, clé, signature restent dans « Clé et équipe ») ;
  - le test `i18n-keys` doit passer.
- **Sécurité inchangée** :
  - signature, chaîne de clés, révocation permanente, refus des versions plus anciennes ;
  - pas d'écrasement d'une version publiée plus récente, sélecteur d'enregistrement seulement après « Première publication ».
- **Données** : fictives seulement (example.org, `+33 6 39 98 …`). Jamais la chaîne « groupe »+« lemonde ». Utiliser `git grep`, pas `grep -r`.
- **Fin de chaque tâche** : la suite complète `node tests/run.js` est lancée une fois. `carnet-share` et `selections` sont connus pour être sensibles au temps : les relancer seuls s'ils échouent.

## Review Focus

1. **Code d'invitation tronqué, mal collé ou d'une autre rédaction que le fichier** : message clair (« Ce code ne correspond pas à ce fichier »), rien n'est enregistré. → Tâche 5 (test `code d'une autre rédaction`).
2. **Code changé par l'admin** (keyId différent) : la configuration continue de s'appliquer ; seule la partie Carnet demande le nouveau code. → Tâche 5 (test `code changé`).
3. **Carnet de l'admin verrouillé pendant qu'il administre** (délai de verrouillage, autre onglet) : la page passe en boîte de déverrouillage, rien de ce qui était en cours n'est écrit à moitié. → Tâche 3 (test `verrouillé en cours de route`).
4. **Admin qui change la phrase de son carnet** : la clé et le carnet de la rédaction restent accessibles avec la nouvelle phrase. → Tâche 2 (test `changement de phrase`).
5. **Export ou partage du carnet personnel de l'admin** : `meta.admin` n'y est jamais, ni la clé privée, ni la clé de lecture, ni les fiches de la rédaction. → Tâche 2 (test `exports sans admin`).

---

### Task 1 : code d'invitation, enveloppe v3, confiance par l'empreinte

**Files :** Modify `extension/redaction-format.js` ; Test `tests/redaction-format.test.js` (étendu).

**Interfaces :**
- Produces :
  - `redactionNewReadKey() → Uint8Array(32)` ;
  - `redactionReadKeyId(readKey: Uint8Array) → Promise<string>` ;
  - `redactionInviteEncode({ newsroom, fp, readKey }) → string` ;
  - `redactionInviteDecode(text) → { ok: true, invite: { newsroom, fp, readKey: Uint8Array } } | { ok: false, reason: "format" }` : tolère les espaces et retours à la ligne autour du code ;
  - `redactionSealBook(data: object, readKey) → Promise<object /*enveloppe v3*/>` ;
  - `redactionOpenBook(env, readKey) → Promise<object>` : lève `"bad-key"` si le keyId diffère, `"bad-envelope"` si l'enveloppe est mal formée ;
  - `redactionVerify(file, trust)` accepte `trust = { newsroomId, keys: [], revoked: [], lastVersion: 0, pinFp }` : sans clés connues, la clé qui signe doit avoir l'empreinte `pinFp` et figurer dans `payload.keys`, sinon `"unknown-key"`. Avec `pinFp`, un `newsroom.id` différent de celui du code donne `"newsroom"`. Le comportement actuel avec `trust` (clés connues) ou `null` reste inchangé.

- [ ] **Step 1 : tests** (dans `redaction-format.test.js`) :
  - `invitation aller-retour` : encoder puis décoder rend les mêmes `newsroom`, `fp` et octets de `readKey` ; le code commence par `TabulaPix-redaction:1:` ;
  - `invitation abîmée` : un caractère retiré, un autre préfixe ou un JSON incomplet donnent `"format"` ;
  - `enveloppe v3 aller-retour` : sceller puis ouvrir rend les données ; deux sceaux du même contenu ont des iv différents ; `keyId` correct ;
  - `mauvaise clé` : ouvrir avec une autre clé de lecture donne `"bad-key"` ;
  - `épinglage` : `trust` avec `pinFp` de A et un fichier signé par A donne `ok` et `keys` contenant A ; signé par B (inconnu) donne `"unknown-key"` ; `newsroom.id` différent donne `"newsroom"`.
- [ ] **Step 2 :** `node tests/run.js redaction-format`. Résultat attendu : ÉCHEC.
- [ ] **Step 3 :** implémenter dans `redaction-format.js`. base64url sans remplissage ; `fp` comparé tel quel.
- [ ] **Step 4 :** relancer le test. Résultat attendu : OK.
- [ ] **Step 5 :** commit « Newsroom file: invitation code, v3 newsroom book envelope, fingerprint pinning ».

### Task 2 : secrets d'admin et clé de lecture dans le carnet personnel

**Files :** Modify `extension/carnet-store.js`, `extension/shared.js` (exports), `extension/carnet-share.js` si besoin ; Test `tests/carnet-redaction-store.test.js` (réécrit pour la clé de lecture brute), `tests/carnet-admin-meta.test.js` (nouveau).

**Interfaces :**
- Consumes : `redactionOpenBook`, `redactionReadKeyId` (tâche 1).
- Produces (méthodes de `Carnet`) :
  - `adminGet() → Promise<null | { priv: string /*b64 pkcs8*/, readKey: string /*b64url*/, book: { people: [...] }, bookPublished?: {...} }>` : lève `"locked"` si le carnet est verrouillé ;
  - `adminSet(next | null) → Promise<void>` : écrit `meta.admin` dans les données chiffrées, avec le même chemin d'écriture que les fiches ;
  - `applyRedaction(pending, readKey?: Uint8Array)` :
    - utilise la clé passée, sinon `meta.redaction.keyRaw` si son `keyId` correspond à `pending.envelope.keyId`, sinon la clé de `chrome.storage.session["redactionReadKey"]` avec le même contrôle ;
    - à défaut, rend `{ ok: false, reason: "need-code" }` ;
    - une clé qui ne correspond pas au keyId rend `"code-changed"` ;
    - une clé valable est gardée dans `meta.redaction = { newsroomId, keyId, keyRaw, dismissed }`, et l'entrée de session est effacée ;
  - `revertToRedaction(personalId) → Promise<void>` : supprime la version personnelle, la fiche de la rédaction réapparaît ;
  - `origin.kind: "copy" | "link"` : `copyFromRedaction` écrit `"copy"`, `link` écrit `"link"`, une origine sans `kind` vaut `"copy"` ;
  - les fiches de la rédaction gardent `revAt` (date de publication de leur dernière `rev`) si le fichier la fournit.
- Exports et sauvegardes (`exportKeep`, `exportSealed`, enveloppe de `buildConfigExport`, partages) : `meta.admin` en est exclu, comme les fiches de la rédaction. Un import « Remplacer » du carnet garde `meta.admin` et `meta.redaction`. `changePassphrase` les rechiffre avec le reste.

- [ ] **Step 1 : tests.**
  - `carnet-admin-meta.test.js` :
    - `adminSet/adminGet aller-retour` ;
    - `verrouillé` donne `"locked"` ;
    - `changement de phrase` : après `changePassphrase`, `adminGet` rend la même chose ;
    - `exports sans admin` : `exportKeep` déchiffré, l'enveloppe de `buildConfigExport` et un code de partage ne contiennent ni `priv`, ni `readKey`, ni les noms du `book` ;
    - `remplacer garde` : `applyImport(..., "replace")` garde `meta.admin` ;
    - `jamais en clair` : `chrome.storage.local` sérialisé ne contient ni `priv`, ni `readKey`, ni un nom du `book`.
  - `carnet-redaction-store.test.js` :
    - adapté à l'enveloppe v3 (sceller avec `redactionSealBook`) ;
    - `clé en session` : la clé dans `chrome.storage.session` s'applique puis passe dans `meta.redaction`, et l'entrée de session disparaît ;
    - `need-code` sans aucune clé ;
    - `code changé` : keyId différent donne `"code-changed"` ;
    - `revenir` : `revertToRedaction` fait réapparaître la fiche de la rédaction ;
    - `kind` : copie ou lien.
- [ ] **Step 2 :** lancer les deux tests. Résultat attendu : ÉCHEC.
- [ ] **Step 3 :** implémenter dans `carnet-store.js`, avec les filtres d'export de `shared.js` et `carnet-share.js`. Retirer le chemin Argon2id de la phrase de lecture.
- [ ] **Step 4 :** relancer les deux tests, puis `carnet-store`, `config-carnet`, `config-carnet-roundtrip`, `carnet-share-entries`. Résultat attendu : OK.
- [ ] **Step 5 :** commit « Address book: admin secrets and newsroom read key inside the encrypted personal book ».

### Task 3 : page d'administration, cœur sans phrase d'admin

**Files :** Modify `extension/redaction.js`, `extension/redaction.html`, `extension/i18n.js` ; Test `tests/redaction-admin.test.js`, `tests/redaction-admin-carnet.test.js` (réécrits sur le nouveau modèle).

**Interfaces :**
- Consumes : `Carnet.adminGet/adminSet`, `Carnet.unlock/lock/isUnlocked/resume` (tâche 2) ; `redactionNewReadKey`, `redactionSealBook`, `redactionInviteEncode`, `redactionReadKeyId` (tâche 1).
- `redactionAdmin` en clair ne garde que du non-secret : `{ newsroom, keys, myPub, lastPublished, lastPublishedAt, bookChanges, backupAt, inviteKeyId }`.
- Fichier de sauvegarde v2 : `{ kind: "tabulapix-redaction-key", v: 2, newsroom, pub, sealed }`, où `sealed = sealCarnet({ priv, readKey }, phraseDuFichier)`. La restauration accepte seulement v2.
- Comportement :
  - **Page verrouillée** (carnet verrouillé) : une boîte « Déverrouillez votre carnet pour administrer la rédaction » avec la phrase du carnet, qui appelle `Carnet.unlock`.
  - **Carnet désactivé** : « Activez votre carnet de photographes » et un lien vers les Options.
  - « Verrouiller » (bandeau) appelle `Carnet.lock()` et ramène la boîte de déverrouillage.
  - Si le carnet est verrouillé ailleurs pendant l'administration, la page revient à la boîte (écoute de stockage existante), sans écriture partielle.
  - **Création de la clé** : sans phrase. Une clé de lecture est tirée et `adminSet({ priv, readKey, book: { people: [] } })` est écrit.
  - **Publication** : le carnet de la rédaction est scellé avec `redactionSealBook(book, readKey)`. Chaque fiche dont la `rev` a changé depuis la publication précédente reçoit `revAt = publishedAt`. Le reste des règles de publication est inchangé.
  - **Code d'invitation** : `redactionInviteEncode({ newsroom, fp: fingerprint(myPub), readKey })`. « Changer le code d'invitation » tire une nouvelle clé de lecture, utilisée à la publication suivante, et met à jour `inviteKeyId`.
  - **Reprendre** :
    - avec une clé de la chaîne, le fichier publié s'ouvre avec la `readKey` de `meta.admin` ;
    - si la clé de lecture manque ou ne correspond pas, le code d'invitation est demandé ;
    - le cas « seul admin sans sauvegarde » de la spec : « Repartir du fichier publié » lit la configuration et le carnet avec le code d'invitation, sans confiance de signature, sous une nouvelle clé.
- [ ] **Step 1 : tests réécrits.**
  - Création sans phrase d'admin ; page verrouillée puis déverrouillée avec la phrase du carnet ; `verrouillé en cours de route` ; Verrouiller.
  - Publication v3 lisible par `redactionOpenBook` avec la clé du code ; `revAt` posé sur les fiches modifiées seulement.
  - Code d'invitation décodable, avec la bonne empreinte et une clé qui ouvre le carnet publié ; changer le code donne un nouveau keyId à la publication suivante.
  - Sauvegarde v2, puis restauration sur un second profil (avec carnet), Reprendre, publication suivante possible et même code d'invitation.
  - Repartir du fichier avec le code seul.
  - Tous les cas de sûreté de publication déjà testés restent verts.
- [ ] **Step 2 :** lancer les deux tests. Résultat attendu : ÉCHEC.
- [ ] **Step 3 :** implémenter. Retirer `privSealed`, `carnetSealed`, `readSalt`, la phrase d'admin et la phrase de lecture.
- [ ] **Step 4 :** relancer les deux tests et `i18n-keys`. Résultat attendu : OK.
- [ ] **Step 5 :** commit « Newsroom admin page: unlocked by the personal address book, invitation code, backup v2 ».

### Task 4 : page d'administration, rubriques et premiers pas

**Files :** Modify `extension/redaction.html`, `extension/redaction.js`, `extension/pix.css`, `extension/i18n.js`, `DESIGN.md` ; Test `tests/redaction-admin-ui.test.js` (nouveau).

**Interfaces :**
- Consumes : le cœur de la tâche 3.
- Comportement, d'après le « Brief d'écrans » de la spec :
  - **Rubriques** Publication · Carnet de la rédaction · Configuration · Clé et équipe, en liens sous le bandeau, la rubrique ouverte soulignée d'un trait d'encre.
    - `aria-current="page"` sur la rubrique ouverte.
    - Un point discret (`.rub-dot`, avec un texte caché « à faire ») sur Publication quand il y a des changements à publier, et sur Clé et équipe tant que `backupAt` est absent.
    - Hash d'URL `#publication`, `#carnet`, `#configuration`, `#cle` ; flèches gauche et droite entre les rubriques.
  - **Publication** :
    - la ligne d'édition ;
    - **Premiers pas** (5 lignes : clé créée, ce qui part (rubrique Configuration ouverte une fois), publié, code d'invitation copié une fois, clé sauvegardée), chaque ligne cochée ou avec son action ; la liste est cachée quand tout est fait, état gardé dans `redactionAdmin.firstSteps` ;
    - après publication, « À transmettre à l'équipe » avec le code d'invitation et Copier.
  - **Carnet de la rédaction** : Collecter (code de fiches, .vcf ou export, **Importer depuis mon carnet** avec une liste à cases et « Tout sélectionner », **Importer tout mon carnet**), doublons, tableau.
  - **Configuration** : les parties avec leurs comptes.
  - **Clé et équipe** : code d'invitation (Copier, Changer…), admins, sauvegarde (avec son état), reprendre, empreinte.
- [ ] **Step 1 : tests** :
  - quatre rubriques, une seule visible, hash et flèches ;
  - points présents et absents selon l'état ;
  - Premiers pas : cinq lignes, cochées au fil des actions, disparues à la fin ;
  - Importer tout mon carnet (3 fiches personnelles donnent 3 fiches avec `rid`) ; Tout sélectionner puis Importer ;
  - le message à l'équipe contient le code d'invitation ;
  - aucun texte visible de Publication ni de Carnet ne contient « empreinte », « signature » ni « clé de lecture ».
- [ ] **Step 2 :** lancer le test. Résultat attendu : ÉCHEC.
- [ ] **Step 3 :** implémenter, puis mettre à jour la description de la page Rédaction dans DESIGN.md.
- [ ] **Step 4 :** lancer `redaction-admin-ui`, `redaction-admin`, `redaction-admin-carnet` et `i18n-keys`. Résultat attendu : OK. Faire 6 captures à `deviceScaleFactor: 2` dans `/tmp/claude-0/s/673551795879/scratchpad/v2/` : premier départ, verrouillé, Publication avec premiers pas, Carnet (import depuis mon carnet), Clé et équipe, sombre.
- [ ] **Step 5 :** commit « Newsroom admin page: sections under the masthead, first steps, import from my address book ».

### Task 5 : côté iconographe, le code d'abord puis le fichier

**Files :** Modify `extension/popup-redaction.js`, `extension/popup.html`, `extension/i18n.js`, `extension/carnet.js` (demande du code) ; Test `tests/redaction-link.test.js`, `tests/redaction-apply.test.js` (adaptés), `tests/carnet-redaction-ui.test.js` (adapté).

**Interfaces :**
- Consumes : `redactionInviteDecode`, épinglage de `redactionVerify` (tâche 1) ; `Carnet.applyRedaction` avec `"need-code"` / `"code-changed"` (tâche 2).
- Comportement :
  - **Encart des Options, case cochée et pas encore relié** :
    - étape 1 « Code d'invitation » : un champ ; quand le code est reconnu, « ✓ {nom de la rédaction} » ;
    - étape 2 « Fichier de la rédaction » : [Choisir le fichier…], ou Importer… sans le sélecteur.
  - **Vérification** : `trust = { newsroomId: invite.newsroom.id, keys: [], revoked: [], lastVersion: 0, pinFp: invite.fp }`, sans confirmation à l'œil. Un fichier d'une autre rédaction ou d'une autre clé est refusé avec « Ce code ne correspond pas à ce fichier ».
  - **Clé de lecture** : rangée dans `meta.redaction` si le carnet est ouvert, sinon dans `chrome.storage.session["redactionReadKey"] = { newsroomId, keyId, keyRaw }`. Dans ce cas, « Activer le carnet pour recevoir les fiches de la rédaction » est proposé.
  - **Page carnet** : quand `applyRedaction` rend `"need-code"` ou `"code-changed"`, une fenêtre « Collez le code d'invitation de votre rédaction pour recevoir ses fiches. » s'ouvre. Pour `"code-changed"`, le texte devient « Votre rédaction a changé son code d'invitation. Collez le nouveau code. ». Elle remplace l'ancienne fenêtre de phrase de lecture.
  - **Import ordinaire d'un fichier de rédaction** : il ouvre l'encart à l'étape du code s'il n'est pas relié.
- [ ] **Step 1 : tests adaptés** :
  - relier = code puis fichier, `trust.pinFp` puis `keys` après vérification ;
  - `code d'une autre rédaction` : refus, rien n'est enregistré ;
  - code abîmé : message de format ;
  - sans carnet : la configuration s'applique, la clé est en session, puis proposition d'activer le carnet ;
  - carnet activé plus tard sans clé en session : la fenêtre « Collez le code… » s'ouvre, puis l'application se fait ;
  - `code changé` : la configuration s'applique, la fenêtre « a changé son code » s'ouvre ;
  - Brave (sans API) : code puis Importer….
- [ ] **Step 2 :** lancer les trois tests. Résultat attendu : ÉCHEC.
- [ ] **Step 3 :** implémenter. Retirer la confirmation d'empreinte et la fenêtre de phrase de lecture.
- [ ] **Step 4 :** lancer `redaction-link`, `redaction-apply`, `redaction-apply-race`, `carnet-redaction-ui`, `carnet-redaction-links` et `i18n-keys`. Résultat attendu : OK. Faire 2 captures (encart à l'étape 1 et à l'étape 2) dans le même dossier.
- [ ] **Step 5 :** commit « Newsroom file: link with the invitation code first, then the file ».

### Task 6 : revenir à la version de la rédaction, mise à jour datée

**Files :** Modify `extension/carnet.js`, `extension/carnet.html`, `extension/i18n.js`, `extension/pix.css` ; Test `tests/carnet-redaction-ui.test.js`.

**Interfaces :**
- Consumes : `revertToRedaction`, `origin.kind`, `revAt`, `takeRedaction`, `keepMine` (tâche 2).
- Comportement :
  - une version personnelle de `kind: "copy"` propose **Revenir à la version de la rédaction**, avec la confirmation « Votre version sera remplacée par celle de la rédaction. » ;
  - une version de `kind: "link"` propose **Utiliser la fiche de la rédaction**, avec la confirmation « Votre fiche et ses notes seront supprimées ; la fiche de la rédaction la remplace. » ;
  - la ligne de mise à jour devient visible, au-dessus des actions et pas en note : « La rédaction a mis à jour cette fiche le JJ/MM · Comparer » (date tirée de `revAt` ; sans `revAt`, sans date).
- [ ] **Step 1 : tests** :
  - copie : Revenir puis confirmer, la fiche de la rédaction est affichée et la copie a disparu ;
  - lien : texte « Utiliser… », confirmation avec « notes » ;
  - mise à jour : date affichée au format JJ/MM ; Comparer ouvre la comparaison.
- [ ] **Step 2 :** lancer le test. Résultat attendu : ÉCHEC.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** lancer `carnet-redaction-ui`, `carnet-cards` et `i18n-keys`. Résultat attendu : OK. Faire 1 capture.
- [ ] **Step 5 :** commit « Address book: back to the newsroom version, dated update line ».

### Task 7 : avertissements de perte, accès à l'administration

**Files :** Modify `extension/popup-backup.js` (configuration d'usine, import qui remplace le carnet), `extension/carnet.js` et `extension/shared.js` (Effacer le carnet, aux deux endroits), `extension/popup-redaction.js`, `extension/popup.html`, `extension/background.js` (menu), `extension/i18n.js` ; Test `tests/redaction-access.test.js` (nouveau), `tests/factory-reset.test.js` (étendu).

**Interfaces :**
- Consumes : `redactionAdmin` (tâche 3), `Carnet.adminGet` (tâche 2).
- Comportement :
  - **Avertissement de perte** : quand `redactionAdmin` existe, les confirmations d'« Effacer le carnet » (Options et carnet), de « Rétablir la configuration d'usine… » et d'un import de configuration qui remplace le carnet ajoutent « Votre clé de rédaction sera aussi effacée, ainsi que N fiches de la rédaction pas encore publiées. » (N d'après `bookChanges` ; sans changement en attente, la seconde moitié est omise), avec le bouton **Sauvegarder la clé d'abord**, qui ouvre `redaction.html#cle`.
  - **Options** : quand `redactionAdmin` existe, l'encart montre **Administrer la rédaction** (bouton secondaire) au lieu du lien « Je publie… ».
  - **Menu du clic droit sur l'icône** : l'entrée « Administrer la rédaction » apparaît quand `redactionEnabled` et `redactionAdmin` existent, à côté de l'entrée du carnet. Gérer plusieurs entrées dans `background.js` (aujourd'hui `removeAll` puis une seule entrée).
- [ ] **Step 1 : tests** :
  - les trois confirmations contiennent la ligne et le bouton quand `redactionAdmin` existe, et ne les contiennent pas sinon ;
  - le bouton Options « Administrer la rédaction » ouvre `redaction.html` ;
  - le menu contient les deux entrées quand les deux options sont actives (le vérifier via `chrome.contextMenus` dans le service worker, ou une fonction exposée qui rend la liste).
- [ ] **Step 2 :** lancer les tests. Résultat attendu : ÉCHEC.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** lancer `redaction-access`, `factory-reset`, `carnet-options`, `options-layout` et `i18n-keys`. Résultat attendu : OK.
- [ ] **Step 5 :** commit « Newsroom file: loss warnings, Administer the newsroom in the Options and the icon menu ».

### Task 8 : documentation

**Files :** Modify `PRIVACY.md`, `README.md`, `README.fr.md`, `docs/faq/index.html`, `docs/en/faq/index.html`, `store/fiche-chrome-web-store.md` (si concerné), `CHANGELOG.md`, `CHANGELOG.fr.md`, `DESIGN.md` (vérifier), spec v1 (renvoi vers la v2 en tête).

- [ ] **Step 1 :** remplacer partout la phrase d'admin, la phrase de lecture et la confirmation d'empreinte par le modèle du code d'invitation. Reprendre « Rôle des clés » de la spec v2 (la configuration publiée n'est pas chiffrée, seul le carnet de la rédaction l'est, la signature garantit l'authenticité, aucune phrase n'est récupérable). Textes sobres, FR et EN, et la FAQ garde sa structure et son JSON-LD.
- [ ] **Step 2 :** lancer `git grep -n -i "phrase d'admin\|phrase de lecture\|admin passphrase\|reading passphrase" -- extension docs *.md`. Résultat attendu : aucune occurrence, sauf l'historique de CHANGELOG et les specs. Lancer aussi `git grep -l "groupe""lemonde"`. Résultat attendu : rien.
- [ ] **Step 3 :** lancer `carnet-docs`, puis la suite complète.
- [ ] **Step 4 :** commit « Newsroom file: documentation for the invitation code model ».
