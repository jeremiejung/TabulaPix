# Phrase secrète commune — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** la phrase secrète devient une brique facultative de TabulaPix, séparée du carnet. Elle est utilisée par le carnet, la page Rédaction et les fiches reçues, et prête pour de futures parties.

**Architecture :**
- Un nouveau module `Secret` (`extension/secret-store.js`) possède l'espace chiffré. C'est une enveloppe v2 Argon2id/AES-GCM sous une nouvelle clé de stockage, rangée en parties (`fiches`, `admin`). Il possède aussi la session, le verrou glissant partagé, la file d'écriture et la garde entre onglets.
- `Carnet` garde son API publique mais range ses données dans la partie `fiches`.
- Une ancienne enveloppe `carnet` est convertie une fois, au premier déverrouillage.
- Un module `SecretUI` (`extension/secret-ui.js`) fournit l'unique fenêtre de création et l'unique fenêtre de déverrouillage.

**Tech Stack :** extension Chrome MV3 en HTML/CSS/JS sans étape de construction, WebCrypto et Argon2id (`carnet-crypto.js`), tests Playwright (`node tests/run.js <fichier>.test.js`).

**Spec :** `specs/2027-01-02-phrase-secrete-design.md` (approuvée). À lire en entier avant chaque tâche.

## Global Constraints

- Tout reste facultatif et désactivé par défaut. **Aucune phrase, section ni mention de phrase** tant qu'aucune fonction ne l'a demandée (anti-objectif de la spec).
- Premier besoin (déclencheurs) : activer le carnet, devenir admin (créer ou rejoindre), récupérer des droits d'admin. Recevoir des fiches n'en est pas un. Annuler ne change rien.
- Un seul délai, **60 min par défaut**, choix 15, 60, 240, 0 (0 = « à la fermeture de l'onglet »). Le délai est **glissant** sur tout TabulaPix, avec au plus une écriture de l'échéance par minute. La navigation sur les sites d'agence ne compte pas.
- Désactiver le carnet n'efface rien et ne verrouille plus.
- Aucun secret en clair dans chrome.storage.local, les exports ou les fichiers non scellés. La clé tirée vit seulement en mémoire de page et dans chrome.storage.session.
- Méthode de chiffrement inchangée : `sealCarnetWithKey`, `openCarnetWithKey`, `CARNET_ARGON2` (`carnet-crypto.js`). Format des codes et fichiers de fiches partagés inchangé.
- Pas de nouvelle permission, CSP inchangée, aucune requête réseau.
- Textes en français court, exact, épicène, sans métaphore, chacun avec son équivalent EN dans `i18n.js`. Vocabulaire : « votre phrase secrète » / "your passphrase", « phrase de partage » / "sharing passphrase". « ✓ » en tête des confirmations, points de suspension seulement quand une fenêtre s'ouvre.
- Jamais la chaîne "groupe"+"lemonde" (vérifier avec `git grep -l`). Données fictives seulement (example.org, +33 6 39 98 …).
- Chaque commit se termine par ces deux lignes exactes :
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01CeJDTDncjuPL2TNQdTgCcr
  ```
  Aucun identifiant de modèle nulle part. Commit, **sans push**.
- Tests instables connus, à relancer seuls : selections, carnet-share, redaction-admin (« mode colonne », « refusé »), redaction-admin-merge, sirius-article.

## Décisions du plan (non écrites dans la spec)

- **Clés :** `SECRET_KEY = "vault"` (chrome.storage.local), `SECRET_SESSION_KEY = "secretSessionKey"` (chrome.storage.session), `SECRET_LOCK_KEY = "secretLockMinutes"` (chrome.storage.local). Toutes les trois sont déclarées dans `shared.js`.
- **Contenu déchiffré :** `{ vault: 1, parts: { fiches?: { people: [], redaction?: {…} }, admin?: {…} } }`. `fiches.redaction` reprend l'actuel `meta.redaction` et `admin` l'actuel `meta.admin`.
- **Fermer le dernier onglet du carnet ou de la page Rédaction** verrouille toujours (`chrome.tabs.onRemoved`, background.js). La spec n'en dit rien ; c'est le comportement actuel.
- **Import d'une sauvegarde sur un ordinateur sans phrase :** l'enveloppe du fichier est écrite sous l'ancienne clé `carnet`, et la conversion se fait au premier déverrouillage. Aucune phrase n'est demandée à l'import.

## Review Focus

1. Carnet et page Rédaction ouverts dans deux onglets, et déverrouillage d'une ancienne enveloppe : un seul onglet convertit, l'autre relit, aucune fiche ni droit d'admin perdu. → test de la tâche 1.
2. Activité dans la popup, qui ne tient pas la clé, pendant que le carnet est ouvert ailleurs : l'échéance est repoussée et le carnet ne se verrouille pas. → test de la tâche 3.
3. Import d'une sauvegarde complète quand une ancienne enveloppe `carnet` non convertie existe : c'est un import de fiches, jamais un écrasement. → test de la tâche 8.
4. Changement de phrase avec une partie admin présente : les droits d'admin restent lisibles avec la nouvelle phrase. → test de la tâche 1.
5. Carnet désactivé pendant que la page Rédaction est déverrouillée : elle reste ouverte et peut partager. → test de la tâche 5.

---

### Tâche 1 : `Secret`, l'espace chiffré en parties, et la conversion

**Files :**
- Create : `extension/secret-store.js`
- Modify : `extension/shared.js` (les trois clés et `secretLockMinutes(v)`, calqué sur `carnetLockMinutes`) ; charger `secret-store.js` avant `carnet-store.js` dans chaque page qui charge `carnet-store.js` (`grep -l carnet-store.js extension/*.html`)
- Test : `tests/secret-store.test.js`

**Interfaces (Produces) :** objet global `Secret`, toutes ses méthodes passant par une file unique.
- `LOCK_MS: number` et `setLockMinutes(min: number): void`.
- `exists(): Promise<boolean>` : vrai si `vault` ou l'ancienne `carnet` existe.
- `create(pass: string): Promise<void>` : lève `"exists"`.
- `unlock(pass: string): Promise<void>` : lève `"bad-envelope"` ou `"kdf-failed"` ; convertit au besoin.
- `resume(): Promise<boolean>`, `lock(keepSession = false): void`, `isUnlocked(): boolean`, `reload(): Promise<boolean>`.
- `getPart(name: string): Promise<object|null>` : rend une copie.
- `setPart(name: string, value: object|null): Promise<void>` : `null` retire la partie.
- `mutatePart(name: string, fn: (cur: object|null) => { value?: object|null, result?: any }): Promise<any>` : `value` absent = rien à écrire.
- `partsPresent(): string[]` : noms des parties non vides ; déverrouillé seulement.
- `changePassphrase(oldP: string, newP: string): Promise<void>`, `eraseAll(): Promise<void>`.
- `sealKeep(data: object): Promise<object>` : enveloppe scellée avec la clé de session ; reprend l'actuel `Carnet.sealKeep`.
- `touch(): void` et `checkIdle(): Promise<void>` : définis ici, activité glissante à la tâche 3.
- `isOwnWrite(env): boolean` : reprend l'actuel `Carnet.isOwnWrite`.
- Erreurs de garde : `"locked"`, `"stale"`, `"erased"`, identiques à celles de `carnet-store.js`.

**Étapes :**

- [ ] **Étape 1 : écrire `tests/secret-store.test.js`.** Il reprend le lancement de `tests/helpers.js`, ouvre `carnet.html` et appelle `Secret` par `evaluate`. Vérifications :
  - `create` puis `lock` puis `unlock` avec la bonne phrase : `isUnlocked()` vaut vrai. Une mauvaise phrase lève `bad-envelope`.
  - `setPart('admin', {priv:'x'})` et `mutatePart('fiches', …)` sont indépendants : `getPart('admin')` reste `{priv:'x'}` après une écriture de `fiches`.
  - Rien de `'x'` ni de la phrase dans `chrome.storage.local`.
  - `resume()` dans une autre page rouvre sans phrase tant que l'échéance n'est pas passée. Avec l'échéance mise au passé, il rend `false`.
  - **Conversion :**
    - préparer l'ancienne clé `carnet` avec `sealCarnet({people:[fiche], meta:{admin:{priv:'x'}, redaction:{newsroomId:'n'}}}, phrase)` ;
    - après `unlock(phrase)` : `vault` existe, `carnet` est retiré, `getPart('fiches').people.length === 1`, `getPart('fiches').redaction.newsroomId === 'n'`, `getPart('admin').priv === 'x'`.
  - **Conversion interrompue :** `vault` et `carnet` présents ensemble (vault valide). `unlock` ouvre `vault` puis retire `carnet`. Si `vault` ne s'ouvre pas avec la clé, `carnet` reste la source.
  - **Review Focus 1 :** deux pages ouvertes lancent `unlock(phrase)` sur une ancienne enveloppe en même temps. À la fin, une seule `vault` existe, avec 1 fiche et l'admin, et l'autre page a relu (`reload()` vaut vrai) ou s'est verrouillée sans rien écrire.
  - **Review Focus 4 :** `changePassphrase(old, new)` avec une partie admin. Après `lock` puis `unlock(new)`, `getPart('admin').priv === 'x'`, et `unlock(old)` lève `bad-envelope`.
- [ ] **Étape 2 :** lancer `node tests/run.js secret-store.test.js`. Attendu : ÉCHEC (`Secret is not defined`).
- [ ] **Étape 3 : écrire `secret-store.js`.**
  - Déplacer depuis `carnet-store.js` la mécanique générique : session (`newSession`, `envSession`, `saveSession`, `clearSession`), file (`enqueue`), garde (`guard`, `write`, `known`, `written`, la course avec l'effacement), `resume`, `reload`, `changePassphrase`, la migration v1 → v2 (`resealV1`), le minuteur. Ils s'appliquent à la clé `vault` et au contenu `{vault:1, parts}`.
  - **Conversion :**
    1. ouvrir `carnet` (v1 ou v2) ;
    2. sceller `{vault:1, parts}` avec la même session (même sel, même Argon2id) ;
    3. écrire `vault`, le rouvrir avec la clé et comparer au contenu attendu (`JSON.stringify`) ;
    4. retirer `carnet` seulement si tout est égal ; sinon retirer `vault` et lever l'erreur ;
    5. passer par `guard` pour que deux onglets ne convertissent pas deux fois.
  - Le délai lit `SECRET_LOCK_KEY`, puis à défaut `CARNET_LOCK_KEY`, avec 60 par défaut.
- [ ] **Étape 4 :** lancer `node tests/run.js secret-store.test.js`. Attendu : réussite.
- [ ] **Étape 5 :** commit `Secret: one encrypted space in parts, converted once from the address book`.

### Tâche 2 : `Carnet` sur `Secret` (partie `fiches`) et droits d'admin en partie `admin`

**Files :**
- Modify : `extension/carnet-store.js`, `extension/redaction.js` (appels `Carnet.adminGet`, `Carnet.adminSet` et `Carnet.sealKeep`), `extension/background.js`
- Modify (tests) : tout test qui lit ou écrit directement `carnet`, `carnetSessionKey` ou `carnetLockMinutes` (`grep -ln "carnetSessionKey\|'carnet'\|\"carnet\"\|carnetLockMinutes" tests/*.js`). Une enveloppe préparée sous `carnet` reste valable, puisqu'elle est convertie au déverrouillage. Une lecture du résultat passe par `vault`, ou mieux par `Secret.getPart`.
- Test : les tests existants du carnet et de la rédaction, inchangés dans ce qu'ils vérifient.

**Interfaces :**
- **Consumes :** `Secret.*` (tâche 1).
- **Produces :**
  - `Carnet` garde toutes ses méthodes publiques actuelles, avec la même forme de retour. `create`, `unlock`, `resume`, `lock`, `isUnlocked`, `reload`, `changePassphrase`, `setLockMinutes`, `touch`, `checkIdle`, `exists` et `isOwnWrite` délèguent à `Secret`.
  - `Carnet.erase()` retire seulement la partie `fiches` (« Effacer les fiches ») ; `vault` et la phrase restent.
  - `Carnet.adminGet` et `Carnet.adminSet` sont retirés. La page Rédaction utilise `Secret.getPart('admin')` et `Secret.setPart('admin', cleanAdmin(next))`, avec `cleanAdmin` déplacé dans `secret-store.js` et exposé en `Secret.cleanAdmin`.

**Étapes :**

- [ ] **Étape 1 : ajouter à `tests/secret-store.test.js` :**
  - `Carnet.save(fiche)` puis `Secret.getPart('fiches').people.length === 1`, et `Secret.getPart('admin')` inchangé ;
  - `Carnet.erase()` : `Secret.exists()` reste vrai et `getPart('fiches')` vaut `null`.
- [ ] **Étape 2 :** lancer `node tests/run.js secret-store.test.js`. Attendu : ÉCHEC.
- [ ] **Étape 3 : réécrire le stockage de `carnet-store.js`.**
  - `mutate(fn)` passe par `Secret.mutatePart('fiches', …)` et garde sa forme `fn(base, baseMeta)`, avec `baseMeta = { redaction }` venu de `fiches.redaction`.
  - Les fiches en mémoire suivent `Secret.reload`.
  - Dans background.js, `clearCarnetSession` et `onRemoved` utilisent `SECRET_SESSION_KEY` et `SECRET_KEY`.
- [ ] **Étape 4 : mettre à jour les tests** qui lisent les anciennes clés (liste ci-dessus), sans changer ce qu'ils vérifient.
- [ ] **Étape 5 : vérifier.**
  - Lancer `node tests/run.js secret-store.test.js`, puis `node tests/run.js carnet` et `node tests/run.js redaction`. Attendu : tout réussit, à part les tests instables connus, qui passent seuls.
- [ ] **Étape 6 :** commit `Address book and admin rights stored as parts of the shared encrypted space`.

### Tâche 3 : verrou glissant sur tout TabulaPix

**Files :**
- Modify : `extension/secret-store.js` (`touch` et `checkIdle`), `extension/shared.js` (`startSecretActivity()`), `extension/popup-main.js`, `extension/carnet.js`, `extension/redaction.js`
- Test : `tests/secret-activity.test.js`

**Interfaces :**
- **Produces :**
  - `Secret.touch()` : si une entrée `SECRET_SESSION_KEY` existe et que son `exp` n'est pas passé, la repousse à `Date.now() + LOCK_MS`. Cela marche **même si la page ne tient pas la clé**. Au plus une écriture par 60 s et par page.
  - `Secret.checkIdle()` : relit `exp` dans chrome.storage.session. Une échéance passée ou une entrée absente (avec `LOCK_MS > 0`) verrouille la page.
  - `startSecretActivity(): void` : appelle `Secret.touch()` au chargement, puis sur `pointerdown`, `keydown` et `wheel` (écouteurs passifs). Lance `Secret.checkIdle()` toutes les 30 s et sur `visibilitychange`. À appeler une fois par page : popup, panneau latéral et Options (`popup-main.js`), carnet, page Rédaction.

**Étapes :**

- [ ] **Étape 1 : écrire `tests/secret-activity.test.js`.**
  - Une page carnet déverrouillée et une popup (`popup.html`).
  - **Review Focus 2 :** mettre `exp` à `Date.now() + 90 s`. Forcer l'écriture (pas d'écriture dans les 60 s précédentes), puis déclencher un `keydown` dans la popup. `exp` passe au-delà de `Date.now() + LOCK_MS - 5 s`, et `Secret.checkIdle()` dans la page carnet laisse `isUnlocked()` vrai.
  - Sans activité, avec `exp` au passé : `checkIdle()` verrouille la page carnet.
  - Deux `keydown` à moins de 60 s ne font qu'une écriture. Espionner `chrome.storage.session.set` dans la popup.
  - Avec `LOCK_MS = 0` (« à la fermeture de l'onglet ») : aucune entrée de session n'est écrite.
- [ ] **Étape 2 :** lancer `node tests/run.js secret-activity.test.js`. Attendu : ÉCHEC.
- [ ] **Étape 3 :** écrire `touch`, `checkIdle` et `startSecretActivity`, et les brancher dans les trois pages. L'ancien suivi local (`lastActivity` et `arm` par page) ne décide plus du verrou : `exp` partagé fait foi.
- [ ] **Étape 4 :** lancer `node tests/run.js secret-activity.test.js` et `node tests/run.js carnet-lock`. Attendu : réussite.
- [ ] **Étape 5 :** commit `Passphrase lock slides with activity anywhere in TabulaPix`.

### Tâche 4 : les fenêtres communes de création et de déverrouillage

**Files :**
- Create : `extension/secret-ui.js`
- Modify : `extension/i18n.js` (clés ci-dessous), `extension/pix.css` (si un style manque, dans l'identité de DESIGN.md)
- Test : `tests/secret-ui.test.js`

**Interfaces (Produces) :**
- `SecretUI.mountCreate(el: HTMLElement, { reason: "fiches"|"admin", onDone: () => void }): void` : formulaire en place (carnet, page Rédaction, guide). Il reprend les règles actuelles de création : au moins 12 caractères, confirmation, jauge, exemple.
- `SecretUI.mountUnlock(el, { reason: "fiches"|"share"|"receive", onDone }): void`.
- `SecretUI.askCreate({ reason }): Promise<boolean>` et `SecretUI.askUnlock({ reason }): Promise<boolean>` : les mêmes formulaires dans une fenêtre (`<dialog>`). Rendent `false` si la personne annule.
- Textes, à écrire exactement :

| Clé | FR | EN |
|---|---|---|
| `secret.create.title` | Créer votre phrase secrète | Create your passphrase |
| `secret.reason.fiches` | Pour protéger vos fiches sur cet ordinateur. | To protect your entries on this computer. |
| `secret.reason.admin` | Pour protéger vos droits d'admin. | To protect your admin rights. |
| `secret.create.note` | Elle n'est enregistrée nulle part : sans elle, rien ne se récupère. | It is not stored anywhere: without it, nothing can be recovered. |
| `secret.create.go` | Créer | Create |
| `secret.unlock.title` | Déverrouiller TabulaPix | Unlock TabulaPix |
| `secret.unlock.fiches` | Pour ouvrir vos fiches. | To open your entries. |
| `secret.unlock.share` | Pour partager. | To share. |
| `secret.unlock.receive` | Pour recevoir les fiches de la rédaction. | To receive the newsroom's entries. |
| `secret.pass` | Votre phrase secrète | Your passphrase |
| `secret.unlock.go` | Déverrouiller | Unlock |

**Étapes :**

- [ ] **Étape 1 : écrire `tests/secret-ui.test.js`.**
  - `askCreate({reason:'admin'})` : la fenêtre a le titre « Créer votre phrase secrète » et la ligne « Pour protéger vos droits d'admin. ». Une phrase de 11 caractères est refusée avec le message actuel du carnet. « Annuler » rend `false` et `Secret.exists()` reste faux.
  - `askUnlock({reason:'share'})` avec une mauvaise phrase : le message « Phrase secrète incorrecte. » s'affiche et la fenêtre reste ouverte. Avec la bonne : la fonction rend `true`.
  - Le focus arrive dans le champ, et Échap annule.
- [ ] **Étape 2 :** lancer `node tests/run.js secret-ui.test.js`. Attendu : ÉCHEC.
- [ ] **Étape 3 :** écrire `secret-ui.js` et les clés i18n.
- [ ] **Étape 4 :** lancer `node tests/run.js secret-ui.test.js`. Attendu : réussite.
- [ ] **Étape 5 :** commit `One create and one unlock window for the passphrase`.

### Tâche 5 : Options (section « Phrase secrète » et section Photographes) et page du carnet

**Files :**
- Create : `extension/popup-secret.js`
- Modify : `extension/popup.html`, `extension/popup-main.js`, `extension/shared.js` (`mountCarnetSettings` : retirer le délai, le changement de phrase et l'effacement), `extension/carnet.html` et `extension/carnet.js` (écran de verrou par `SecretUI.mountCreate` / `mountUnlock` ; « Phrase secrète oubliée ? Effacer le carnet » renvoie à « Tout effacer… » des Options), `extension/background.js` (`clearCarnetSession` : désactiver le carnet ne retire plus la clé de session ni les attentes), `extension/i18n.js`
- Test : `tests/secret-options.test.js`, et mise à jour de `tests/carnet-*.test.js` et `tests/options-layout.test.js` quand le texte change

**Interfaces :**
- **Consumes :** `Secret`, `SecretUI`.
- **Produces :** section `#secretSection`, placée avant « Sauvegarde et partage » et cachée tant que `Secret.exists()` est faux. Elle contient :
  - la ligne des parties : « Protège vos fiches et vos droits d'admin sur cet ordinateur. » (EN "Protects your entries and your admin rights on this computer."), selon `partsPresent()`. Si la page est verrouillée, les parties sont lues de la dernière liste connue. Si rien n'est actif : « Ne protège plus rien d'actif. » / "No longer protects anything in use." ;
  - l'état « Verrouillé » / « Déverrouillé » avec le bouton « Déverrouiller » / « Verrouiller » ;
  - « Verrouiller sans activité depuis : » / "Lock after no activity for:", avec les mêmes choix qu'aujourd'hui, écrit dans `SECRET_LOCK_KEY` ;
  - « Changer la phrase secrète… » / "Change the passphrase…" : la fenêtre actuelle du carnet, déplacée ici ;
  - « Phrase oubliée ? Tout effacer… » / "Forgot it? Erase everything…" : mot à taper. La fenêtre liste les pertes (« 12 fiches, vos droits d'admin de « X » »), propose d'abord d'exporter ou de sauvegarder, puis appelle `Secret.eraseAll()`.

  Dans la section Photographes, « Effacer le carnet » devient « Effacer les fiches… » / "Erase the entries…" (`Carnet.erase`). Cocher le carnet sans phrase appelle `SecretUI.askCreate({reason:'fiches'})`, et Annuler décoche.

**Étapes :**

- [ ] **Étape 1 : écrire `tests/secret-options.test.js`.**
  - Profil neuf : aucune section `#secretSection` visible, et aucun texte contenant « phrase » dans la popup ni dans les Options.
  - Cocher le carnet ouvre « Créer votre phrase secrète ». Annuler laisse la case décochée et sans phrase. Créer fait apparaître la section avec la ligne « Protège vos fiches sur cet ordinateur. ».
  - Décocher le carnet laisse la session (`SECRET_SESSION_KEY`) et la section, avec la ligne « Ne protège plus rien d'actif. ».
  - « Effacer les fiches… » retire les fiches et garde la phrase.
  - « Tout effacer… » liste les pertes, puis retire `vault` et cache la section.
  - **Review Focus 5 :** page Rédaction déverrouillée avec une partie admin. On décoche le carnet dans les Options. La page reste déverrouillée (`Secret.isUnlocked()`) et « Partager avec l'équipe… » reste actif.
- [ ] **Étape 2 :** lancer le test. Attendu : ÉCHEC.
- [ ] **Étape 3 :** écrire la section, alléger Photographes et le panneau du carnet, passer l'écran de verrou du carnet aux formulaires communs, et corriger `clearCarnetSession`.
- [ ] **Étape 4 :** lancer `node tests/run.js secret-options.test.js`, puis `node tests/run.js carnet` et `node tests/run.js options`. Attendu : réussite.
- [ ] **Étape 5 :** commit `Options: a Passphrase section; the address book only shows entries`.

### Tâche 6 : page Rédaction et guide sans « carnet »

**Files :**
- Modify : `extension/redaction.html`, `extension/redaction.js`, `extension/i18n.js`
- Test : mise à jour de `tests/redaction-*.test.js` (textes et états de porte), plus `tests/redaction-secret.test.js`

**Interfaces :**
- **Consumes :** `Secret`, `SecretUI`.
- **Produces :**
  - les états `carnetOff` et `carnetNew` disparaissent de `render()`. L'admin ne dépend plus de `carnetEnabled` ;
  - sans phrase, là où la clé doit être créée : `SecretUI.mountCreate(…, {reason:'admin'})` avec la ligne « Créez d'abord votre phrase secrète. » / "Create your passphrase first." ;
  - verrouillé : `SecretUI.mountUnlock(…, {reason:'share'})` à la place de `#lockView` et de `#gUnlock` ;
  - `admin.lock.*` et `admin.carnetOff.*` / `admin.carnetNew.*` sont retirés ;
  - les actions sur les droits (ne plus administrer, abandonner, récupérer, rejoindre) écrivent par `Secret.setPart('admin', …)`.

**Étapes :**

- [ ] **Étape 1 : écrire `tests/redaction-secret.test.js`.**
  - Profil avec `redactionEnabled: true`, carnet désactivé et sans phrase. « Lancer le partage », puis l'écran Rédaction : la création commune s'affiche avec la ligne « Pour protéger vos droits d'admin. », sans aucune mention du carnet. Après création, la clé de rédaction est créée et `carnetEnabled` reste faux.
  - Page verrouillée : le titre « Déverrouiller TabulaPix » et la ligne « Pour partager. » s'affichent, et la bonne phrase ouvre la page.
  - `git grep -n "Déverrouillez votre carnet\|Activez votre carnet" extension/` ne rend rien.
- [ ] **Étape 2 :** lancer le test. Attendu : ÉCHEC.
- [ ] **Étape 3 :** faire les changements et mettre à jour les tests `redaction-*` dont le texte ou la porte change.
- [ ] **Étape 4 :** lancer `node tests/run.js redaction`. Attendu : réussite, à part les tests instables connus, qui passent seuls.
- [ ] **Étape 5 :** commit `Newsroom page and guide ask for the passphrase, not the address book`.

### Tâche 7 : fiches reçues de la rédaction

**Files :**
- Modify : `extension/popup-redaction.js`, `extension/i18n.js`
- Test : mise à jour de `tests/carnet-redaction-*.test.js`, plus des vérifications dans `tests/redaction-secret.test.js`

**Interfaces (Produces) :**
- **Carnet désactivé :** la partie attend sans bruit (`redactionPendingCarnet`, comme aujourd'hui), avec la ligne actuelle « Les fiches de la rédaction attendent votre carnet · Activer le carnet ».
- **« Activer le carnet »** sans phrase : `SecretUI.askCreate({reason:'fiches'})`, puis la partie s'applique.
- **Carnet activé et verrouillé :** `SecretUI.askUnlock({reason:'receive'})` au moment d'appliquer.

**Étapes :**

- [ ] **Étape 1 : ajouter les vérifications.**
  - Iconographe relié, carnet désactivé, un fichier avec une partie Carnet : aucune fenêtre de phrase, et la partie est en attente.
  - « Activer le carnet » ouvre la création. Après création, les fiches de la rédaction sont dans `Secret.getPart('fiches')`.
  - Carnet activé et verrouillé : « Appliquer » ouvre « Déverrouiller TabulaPix · Pour recevoir les fiches de la rédaction. ».
- [ ] **Étape 2 :** lancer les tests. Attendu : ÉCHEC.
- [ ] **Étape 3 :** faire les changements.
- [ ] **Étape 4 :** lancer `node tests/run.js carnet-redaction` et `node tests/run.js redaction-secret.test.js`. Attendu : réussite.
- [ ] **Étape 5 :** commit `Received newsroom entries use the shared passphrase`.

### Tâche 8 : sauvegarde, import, export et configuration d'usine

**Files :**
- Modify : `extension/shared.js` (`buildConfigExport`, `carnetExportEnvelope`, import de `file.carnet`), `extension/popup-backup.js`, `extension/i18n.js`
- Test : `tests/secret-backup.test.js`, plus mise à jour des tests `backup-*`, `export-*` et `import-*` touchés

**Interfaces (Produces) :**
- **Export de la partie « Carnet de photographes » :** enveloppe v2 des seules fiches personnelles, scellée avec la clé de session (`Secret.sealKeep({people})`). Même forme que `carnetExportEnvelope` aujourd'hui. Si la page est verrouillée alors que des fiches existent : `Error("carnet-locked")`, comme aujourd'hui. `lockMinutes` est lu de `SECRET_LOCK_KEY`.
- **Import, `Secret.exists()` faux :** l'enveloppe du fichier est écrite sous l'ancienne clé `carnet`, puis `carnetEnabled` et `SECRET_LOCK_KEY` sont écrits. La fenêtre d'import montre la ligne « Votre phrase secrète sera celle de ce fichier. » / "Your passphrase will be this file's.".
- **Import, `Secret.exists()` vrai :** c'est un import de fiches (« Ajouter » / « Remplacer », `Carnet.previewImport` / `applyImport` avec la phrase du fichier). Il demande `SecretUI.askUnlock({reason:'fiches'})` si la page est verrouillée. La phrase et la partie admin ne changent pas, et `showRedactionLoss` n'est plus appelé sur ce chemin.
- **Configuration d'usine :** elle retire `SECRET_KEY`, `CARNET_KEY`, `SECRET_SESSION_KEY` et `SECRET_LOCK_KEY`. Sa liste dit « Phrase secrète et données chiffrées (fiches, droits d'admin) ».

**Étapes :**

- [ ] **Étape 1 : écrire `tests/secret-backup.test.js`.**
  - Export puis import sur un profil neuf : aucune phrase demandée à l'import, et la ligne « Votre phrase secrète sera celle de ce fichier. » s'affiche. `carnet` est écrit, et le premier déverrouillage avec la phrase d'export convertit et ouvre les fiches.
  - Une ancienne sauvegarde au format 9, produite par le code d'avant (un fichier de test sous `tests/fixtures/`), s'importe de la même façon.
  - **Review Focus 3 :** ordinateur avec une ancienne `carnet` non convertie qui contient `meta.admin`. L'import d'une sauvegarde avec carnet propose « Ajouter » / « Remplacer » des fiches. Après « Remplacer », la partie admin est intacte et la phrase locale ouvre toujours.
  - Configuration d'usine : `vault`, `carnet`, `secretSessionKey` et `secretLockMinutes` sont retirés, et la liste affiche la ligne « Phrase secrète et données chiffrées ».
- [ ] **Étape 2 :** lancer le test. Attendu : ÉCHEC.
- [ ] **Étape 3 :** faire les changements.
- [ ] **Étape 4 :** lancer `node tests/run.js secret-backup.test.js`, puis `node tests/run.js backup`, `node tests/run.js export` et `node tests/run.js import`. Attendu : réussite.
- [ ] **Étape 5 :** commit `Backup and import: the passphrase is no longer the address book's`.

### Tâche 9 : documentation et revue des textes

**Files :**
- Modify : `docs/faq/index.html`, `docs/en/faq/index.html` (FAQ et leur JSON-LD), `PRIVACY.md`, `README.md`, `README.fr.md`, `DESIGN.md`, `specs/2026-12-28-configuration-redaction-v2.md`, `CHANGELOG.md`, `tools/video/tutos.js` (si des textes y changent)
- Test : `tests/carnet-docs.test.js`, à mettre à jour si besoin

**Étapes :**

- [ ] **Étape 1 :** `git grep -n -i "phrase secrète du carnet\|phrase de votre carnet\|déverrouillez votre carnet\|address book passphrase\|unlock your address book" extension docs *.md`. Chaque occurrence passe au vocabulaire de la spec.
- [ ] **Étape 2 :**
  - FAQ : une entrée « Phrase secrète » qui explique à quoi elle sert, qu'elle est facultative et demandée seulement au premier besoin, qu'elle se verrouille après 1 h sans activité dans TabulaPix, comment la changer, et ce que « Tout effacer… » retire ;
  - PRIVACY : les clés `vault`, `secretSessionKey` et `secretLockMinutes` ;
  - CHANGELOG ;
  - DESIGN : le vocabulaire.
- [ ] **Étape 3 :** lancer `node tests/run.js carnet-docs.test.js`, puis la suite complète `node tests/run.js`. Attendu : tout réussit, à part les tests instables connus, qui passent seuls. `git grep -l "groupe""lemonde"` ne rend rien.
- [ ] **Étape 4 :** commit `Docs: the shared optional passphrase`.
