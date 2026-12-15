# Carnet de photographes — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** ajouter à TabulaPix un carnet de photographes chiffré, avec une carte du monde et une recherche de lieu locale, activable dans les Options.

**Architecture :**
- Une page à part, `carnet.html`, ouverte dans un onglet. Elle charge des modules séparés : `carnet-crypto.js` (WebCrypto), `carnet-store.js` (fiches, verrou, stockage), `carnet-geo.js` (lieux, distances) et `carnet.js` (interface), plus Leaflet copié dans `extension/vendor/leaflet/`.
- Les lieux viennent d'un fichier de script embarqué, `extension/data/places.js`, produit par un script de `tools/geo/`. Un `fetch` serait bloqué par `connect-src 'none'`.
- La fenêtre principale n'y gagne qu'un bouton et des réglages dans les Options.

**Tech Stack :**
- Chrome MV3, HTML/JS sans compilation.
- WebCrypto : AES-GCM et PBKDF2.
- Leaflet 1.9.4 (BSD-2), copié tel quel.
- Données GeoNames cities1000 (CC BY 4.0), via le paquet npm `all-the-cities` 3.1.0, utilisé seulement au moment de construire la liste.
- Tests Playwright : `node tests/run.js`.

**Spec :** `specs/2026-12-15-carnet-photographes.md` (à lire avec ce plan).

## Global Constraints

- **Branche** : tout se fait sur `claude/carnet-photographes`, jamais fusionné dans `main` sans décision de Jérémie. Les corrections de `main` y sont reportées par fusion.
- **Sécurité de l'extension** : la règle reste `script-src 'self'; object-src 'self'; connect-src 'none'`, inchangée. Aucun `fetch` ni XHR. Seules les tuiles sont chargées, comme images.
- **Mise en route** : le carnet est désactivé par défaut. Sans activation, aucune tuile n'est chargée et aucun bouton « Photographes » n'apparaît.
- **Chiffrement** :
  - AES-256-GCM, IV de 12 octets tiré à chaque enregistrement ;
  - clé dérivée par PBKDF2-SHA-256, au moins 600 000 itérations, sel de 16 octets ;
  - enveloppe versionnée `{ v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt }, cipher: { name: "AES-GCM", iv }, data }`, les champs binaires en base64.
- **Fiches en clair** : jamais dans `chrome.storage`, jamais dans un fichier, jamais dans un code de partage ni dans l'export de configuration.
- **Verrouillage** : après 15 minutes d'inactivité, et à la fermeture de l'onglet.
- **Fiche** :
  - champs `id`, `firstName`, `lastName`, `email`, `phone`, `city`, `country`, `lat`, `lon`, `notes`, `created`, `modified` ;
  - seul `lastName` est obligatoire ;
  - `created` et `modified` sont des horodatages en millisecondes.
- **Import en mode « Ajouter »** :
  - doublon : même `id`, ou à défaut même nom (prénom et nom, sans tenir compte de la casse) et même email ;
  - entre deux doublons, la fiche dont le `modified` est le plus récent l'emporte ;
  - l'aperçu nomme les mises à jour avant confirmation.
- **Tuiles** :
  - adresse par défaut `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, réglable dans les Options ;
  - mention visible « © contributeurs OpenStreetMap » (« © OpenStreetMap contributors ») ;
  - mention des lieux : « Lieux : GeoNames (CC BY 4.0) ».
- **Textes** :
  - FR et EN dans `i18n.js` ;
  - français neutre ;
  - mêmes mots que l'interface existante (« Options » en FR, « Settings » en EN pour le bouton).
- **Promesse publique** : elle devient « aucune requête réseau, sauf les fonds de carte quand vous utilisez le carnet de photographes ». À reporter dans PRIVACY.md, les README FR/EN, la FAQ FR/EN, la fiche du Store et DESIGN.md.

## Review Focus

1. **Mauvaise phrase secrète, ou enveloppe abîmée** : un message clair (« Phrase secrète incorrecte »), aucune donnée écrasée, nouvel essai possible. → Tâche 2 et tâche 3.
2. **Fichier importé qui n'est pas un carnet, d'une version inconnue ou chiffré avec une autre phrase** : refus net, sans effet sur le carnet. → Tâche 6.
3. **Lieux avec accents, tirets, homonymes** : « saint etienne » trouve « Saint-Étienne ». « Paris » propose d'abord Paris (France), avec le pays affiché pour chaque homonyme. → Tâche 4.
4. **Fonds de carte indisponibles (hors ligne, serveur refusant)** : la liste, la recherche et le tri par distance marchent sans la carte, et un message discret le signale. → Tâche 5.
5. **Verrouillage automatique pendant une modification** : chaque modification est enregistrée chiffrée dès sa validation, et le verrou n'efface que la mémoire. Aucune fiche validée n'est perdue. → Tâche 3.

---

### Task 1 : Leaflet et la page carnet minimale, avec la vérification des tuiles

**Files :**
- Create : `extension/vendor/leaflet/leaflet.js`, `leaflet.css`, `images/*` (depuis le paquet npm `leaflet@1.9.4`, dossier `dist/`), `extension/vendor/leaflet/LICENSE`
- Create : `extension/carnet.html`, `extension/carnet.css`, `extension/carnet.js`
- Test : `tests/carnet-page.test.js`

**Interfaces :**
- Produces :
  - page `carnet.html`, qui charge dans l'ordre `config.js`, `i18n.js`, `shared.js`, `vendor/leaflet/leaflet.js`, `carnet-crypto.js`, `carnet-store.js`, `data/places.js`, `carnet-geo.js`, `carnet.js` (des fichiers vides en attendant les tâches suivantes) ;
  - élément `#map` ;
  - fonction `initMap(el: HTMLElement, tileUrl: string): L.Map` dans `carnet.js`.

- [ ] **Step 1 : écrire le test `tests/carnet-page.test.js`**
  - Il ouvre `chrome-extension://ID/carnet.html` après avoir intercepté avec `context.route('https://tile.openstreetmap.org/**', …)` une tuile PNG de 1×1 renvoyée localement.
  - Il vérifie :
    - `document.querySelector('#map .leaflet-tile-loaded')` existe ;
    - l'attribution contient « OpenStreetMap » ;
    - aucune erreur de page ;
    - aucune requête n'est partie vers un autre hôte que `tile.openstreetmap.org` (relevé des `request`).
- [ ] **Step 2 : lancer `node tests/run.js carnet-page`.** Attendu : ÉCHEC (page absente).
- [ ] **Step 3 : copier Leaflet, puis écrire `carnet.html`, `carnet.css` et `initMap`.**
  - La carte est centrée sur l'Europe, zoom 4.
  - L'attribution est celle des Global Constraints.
  - Le style suit `DESIGN.md` (papier, encre, filets).
- [ ] **Step 4 : relancer.** Attendu : réussite.
- [ ] **Step 5 : vérification manuelle par Jérémie** (impossible ici, le réseau du conteneur bloque OSM).
  - Charger l'extension de la branche et ouvrir `carnet.html` : les tuiles OSM doivent s'afficher.
  - **Si elles sont refusées, s'arrêter** et revenir vers Jérémie (spec, « Serveur de tuiles »).
- [ ] **Step 6 : commit** `Carnet: page with a Leaflet map (vendored Leaflet 1.9.4)`.

### Task 2 : chiffrement (`carnet-crypto.js`)

**Files :**
- Create : `extension/carnet-crypto.js`
- Test : `tests/carnet-crypto.test.js` (évalué dans la page `carnet.html`)

**Interfaces :**
- Produces :
  - `async function sealCarnet(data: object, passphrase: string, iterations = 600000): Promise<Envelope>` ;
  - `async function openCarnet(env: Envelope, passphrase: string): Promise<object>`, qui rejette avec `Error("bad-passphrase")` si le déchiffrement échoue, et avec `Error("bad-envelope")` si `v !== 1` ou si un champ manque.
  - `Envelope` est le format des Global Constraints.

- [ ] **Step 1 : tests.**
  - `aller-retour` : `openCarnet(await sealCarnet({a:1}, 'phrase longue'), 'phrase longue')` vaut `{a:1}`.
  - `mauvaise phrase` : rejet `bad-passphrase`.
  - `iv neuf` : deux `sealCarnet` du même objet donnent des `cipher.iv` et `data` différents.
  - `enveloppe inconnue` : `{v:2}` rejeté avec `bad-envelope`.
  - `itérations` : `env.kdf.iterations >= 600000` par défaut.
  - `rien en clair` : `JSON.stringify(env)` ne contient pas le texte « secret-fiche » mis dans les données.
- [ ] **Step 2 : lancer.** Attendu : ÉCHEC.
- [ ] **Step 3 : implémenter** avec `crypto.subtle.importKey` (PBKDF2), `deriveKey` (AES-GCM 256), `encrypt` et `decrypt`. Le base64 se fait sans bibliothèque.
- [ ] **Step 4 : relancer.** Attendu : réussite. Mesurer le temps de `openCarnet` (cible : moins d'une seconde) et relever les itérations si la machine le permet.
- [ ] **Step 5 : commit** `Carnet: AES-256-GCM sealing with a PBKDF2 passphrase key`.

### Task 3 : fiches, verrou et stockage (`carnet-store.js`)

**Files :**
- Create : `extension/carnet-store.js`
- Modify : `extension/shared.js` (clés `CARNET_KEY = "carnet"`, `CARNET_ON_KEY = "carnetEnabled"`, `CARNET_TILES_KEY = "carnetTiles"`)
- Test : `tests/carnet-store.test.js`

**Interfaces :**
- Consumes : `sealCarnet` et `openCarnet` (tâche 2).
- Produces (objet global `Carnet`) :
  - `Carnet.exists(): Promise<boolean>` ;
  - `Carnet.create(passphrase): Promise<void>` (carnet vide) ;
  - `Carnet.unlock(passphrase): Promise<void>` (rejette `bad-passphrase`) ;
  - `Carnet.lock(): void` ;
  - `Carnet.isUnlocked(): boolean` ;
  - `Carnet.list(): Person[]` ;
  - `Carnet.save(person: Partial<Person>): Promise<Person>` (crée ou met à jour, fixe `id`, `created`, `modified`, rejette `Error("name-required")` sans `lastName`) ;
  - `Carnet.remove(id): Promise<Person>` (renvoie la fiche, pour l'annulation) ;
  - `Carnet.restore(person): Promise<void>` ;
  - `Carnet.changePassphrase(oldP, newP): Promise<void>` ;
  - `Carnet.erase(): Promise<void>` ;
  - `Carnet.touch(): void` (réarme le minuteur d'inactivité) ;
  - `Carnet.LOCK_MS = 15 * 60 * 1000`.
  - `Person` : les champs des Global Constraints.

- [ ] **Step 1 : tests.**
  - `create puis unlock` : une fiche enregistrée se retrouve après `lock()` puis `unlock()`.
  - `stockage chiffré` : `chrome.storage.local.get('carnet')` ne contient ni « Dupont » ni « 06 12 ».
  - `nom obligatoire` : rejet `name-required`.
  - `modified` augmente à chaque `save`.
  - `verrou` : après `Carnet.LOCK_MS = 200` et une attente de 400 ms sans `touch()`, `isUnlocked()` vaut `false` et `list()` lève une erreur. Puis `unlock()` retrouve la fiche enregistrée juste avant (Review Focus 5).
  - `mauvaise phrase` : `unlock('faux')` rejette sans modifier la clé `carnet` stockée (Review Focus 1).
  - `changer la phrase` : l'ancienne ne marche plus, la nouvelle si.
  - `erase` : `exists()` vaut `false`.
- [ ] **Step 2 : lancer.** Attendu : ÉCHEC.
- [ ] **Step 3 : implémenter.**
  - Clé et données gardées en mémoire de la page seulement.
  - Chaque `save`, `remove` ou `restore` re-scelle tout le carnet.
  - `id` : `"p-" + Date.now().toString(36) + aléatoire`, comme `newFolderId()`.
- [ ] **Step 4 : relancer.** Attendu : réussite.
- [ ] **Step 5 : commit** `Carnet: encrypted store with auto-lock`.

### Task 4 : lieux embarqués et recherche (`places.js`, `carnet-geo.js`)

**Files :**
- Create : `tools/geo/build-places.js` (lit `all-the-cities`, installé seulement dans `tools/geo/` avec son propre `package.json` ; jamais livré dans `extension/`)
- Create : `extension/data/places.js` (généré : `const PLACES = "…";`, une chaîne compacte, une ligne par lieu `nom|noms alternatifs FR/EN séparés par ;|pays ISO2|lat|lon|population`, latitude et longitude à 4 décimales)
- Create : `extension/carnet-geo.js`
- Test : `tests/carnet-geo.test.js`

**Interfaces :**
- Produces :
  - `function searchPlaces(query: string, limit = 8): Place[]` avec `Place = { name, country, lat, lon, population }` ;
  - `function distanceKm(a: {lat, lon}, b: {lat, lon}): number` (haversine, rayon 6 371 km) ;
  - `function sortByDistance(people: Person[], from: {lat, lon}): Array<Person & {km: number}>` (les fiches sans coordonnées vont à la fin) ;
  - `function countryName(code: string, lang: string): string` (via `Intl.DisplayNames`).

- [ ] **Step 1 : tests.**
  - `accents` : `searchPlaces('saint etienne')[0].name` vaut `Saint-Étienne` (Review Focus 3).
  - `homonymes` : `searchPlaces('paris')[0].country` vaut `'FR'`, et un autre résultat a `'US'`.
  - `noms alternatifs` : `searchPlaces('londres')[0].name` vaut `'London'`.
  - `petite commune` : `searchPlaces('Barcelonnette').length >= 1`.
  - `distance` : `distanceKm(Paris, Strasbourg)` entre 390 et 410.
  - `tri` : `sortByDistance` met une fiche de Colmar avant une fiche de Lyon depuis Strasbourg, et une fiche sans lieu à la fin.
  - `taille` : `extension/data/places.js` fait moins de 4 Mo (vérifié par `fs.statSync` dans le test).
- [ ] **Step 2 : lancer.** Attendu : ÉCHEC.
- [ ] **Step 3 : écrire `build-places.js`, générer `places.js`, puis implémenter `carnet-geo.js`.**
  - Le texte est normalisé par NFD, sans diacritiques, en minuscules, et avec tirets et apostrophes changés en espaces.
  - La correspondance porte sur le début du nom ou d'un nom alternatif.
  - Les résultats sont triés par population décroissante.
  - L'index est construit une fois, au premier appel.
- [ ] **Step 4 : relancer.** Attendu : réussite. Noter la taille réelle de `places.js` dans le message du commit.
- [ ] **Step 5 : commit** `Carnet: offline places (GeoNames cities1000) and distance search`.

### Task 5 : l'interface du carnet

**Files :**
- Modify : `extension/carnet.html`, `carnet.css`, `carnet.js`, `extension/i18n.js` (clés `carnet.*` FR et EN)
- Test : `tests/carnet-ui.test.js`

**Interfaces :**
- Consumes : `Carnet` (tâche 3), `searchPlaces`, `sortByDistance` et `countryName` (tâche 4), `initMap` (tâche 1).
- Produces :
  - écrans `#lockView` (créer ou déverrouiller) et `#bookView` (liste et carte) ;
  - champ `#where` ;
  - liste `#people` (un `li[data-id]` par fiche) ;
  - panneau `#personForm` ;
  - bouton `#searchHere` (dans la bulle Leaflet après un clic sur la carte) ;
  - ligne `#mapStatus`.

- [ ] **Step 1 : tests** (tuiles interceptées comme à la tâche 1).
  - `premier usage` : `#lockView` demande de créer une phrase. Une phrase de moins de 12 caractères est refusée avec un message. Le texte dit qu'aucune récupération n'est possible.
  - `ajouter` : une fiche « Martin Durand, Colmar » apparaît dans `#people` et un marqueur est sur la carte.
  - `chercher un lieu` : taper « Strasbourg » et choisir la proposition affiche la fiche de Colmar avec « km » et la trie avant une fiche de Lyon.
  - `filtrer` : taper « Durand » ne garde que cette fiche.
  - `copier` : le bouton « Copier le téléphone » met le numéro dans le presse-papiers.
  - `supprimer et annuler` : la ligne disparaît, « Annuler » la rétablit dans le délai.
  - `chercher ici` : un clic sur la carte puis `#searchHere` trie la liste depuis ce point.
  - `sans tuiles` : avec la route qui fait échouer les tuiles, la liste et le tri marchent toujours et `#mapStatus` affiche « Fond de carte indisponible » (Review Focus 4).
  - `clavier` : Tab atteint `#where`, puis la liste ; chaque fiche a un nom accessible « Prénom Nom, Ville ».
  - `point précis` : dans `#personForm`, le marqueur de la fiche se déplace par glisser ; après enregistrement, `lat` et `lon` de la fiche ont changé et la ville reste.
  - `changer la phrase` : le bouton « Changer la phrase secrète » demande l'ancienne et la nouvelle ; ensuite seule la nouvelle déverrouille.
- [ ] **Step 2 : lancer.** Attendu : ÉCHEC.
- [ ] **Step 3 : implémenter.**
  - Disposition de la spec : liste à gauche, carte à droite, liste au-dessus en dessous de 860 px.
  - Annulation au délai de `UNDO_DELAY_KEY`.
  - `Carnet.touch()` sur chaque saisie et chaque clic.
  - Verrou à `pagehide`.
  - Mentions OSM et GeoNames sous la carte.
- [ ] **Step 4 : relancer.** Attendu : réussite. Faire des captures en clair et en sombre pour Jérémie.
- [ ] **Step 5 : commit** `Carnet: list, place search, map markers, search here`.

### Task 6 : export et import chiffrés

**Files :**
- Modify : `extension/carnet.js`, `extension/carnet-store.js`, `extension/i18n.js`
- Test : `tests/carnet-share.test.js`

**Interfaces :**
- Consumes : `sealCarnet` et `openCarnet` (tâche 2), `Carnet` (tâche 3).
- Produces :
  - `Carnet.exportSealed(filePassphrase): Promise<Envelope & { kind: "tabulapix-carnet" }>` ;
  - `Carnet.previewImport(env, filePassphrase): Promise<{ added: Person[], updated: Person[], unchanged: number }>` ;
  - `Carnet.applyImport(env, filePassphrase, mode: "add" | "replace"): Promise<void>`.

- [ ] **Step 1 : tests.**
  - `aller-retour` : un export avec la phrase « fichier » s'importe dans un carnet vide (mode `replace`).
  - `ajouter, la plus récente gagne` :
    - fichier : Durand avec un téléphone A, `modified` à 100 ;
    - local : Durand avec un téléphone B, `modified` à 200 ;
    - après `applyImport(..., 'add')`, le téléphone reste B ;
    - avec `modified` à 300 dans le fichier, il devient A ;
    - l'aperçu le place dans `updated`.
  - `doublon sans id` : même prénom, nom et email, mais `id` différents : l'import compte un doublon, pas deux fiches.
  - `mauvais fichier` : un JSON de configuration TabulaPix, une `kind` absente ou `v: 2` est refusé (`bad-envelope`) et le carnet ne change pas (Review Focus 2).
  - `mauvaise phrase de fichier` : rejet `bad-passphrase`, le carnet ne change pas.
  - `fichier chiffré` : le fichier téléchargé ne contient ni nom ni téléphone en clair.
- [ ] **Step 2 : lancer.** Attendu : ÉCHEC.
- [ ] **Step 3 : implémenter.**
  - Export par téléchargement d'un `.json`, comme `exportConfig()`, nommé `tabulapix-carnet-AAAA-MM-JJ.json`.
  - Import par `<input type=file>`.
  - Écran d'aperçu « à ajouter : n (noms) · mises à jour : n (noms) · déjà présentes : n », avec « Ajouter » (par défaut) et « Remplacer ».
- [ ] **Step 4 : relancer.** Attendu : réussite.
- [ ] **Step 5 : commit** `Carnet: encrypted export and import with newest-wins merge`.

### Task 7 : intégration dans TabulaPix (Options, bouton, remise à zéro)

**Files :**
- Modify : `extension/popup.html`, `popup-base.js`, `popup.css`, `popup-backup.js`, `i18n.js`
- Test : `tests/carnet-options.test.js`

**Interfaces :**
- Consumes : `CARNET_ON_KEY`, `CARNET_TILES_KEY` et `CARNET_KEY` (tâche 3).
- Produces :
  - section d'Options « Photographes » avec la case `#carnetOn`, le champ `#carnetTiles` et le bouton `#carnetErase` ;
  - bouton d'en-tête `#carnetBtn`, masqué si `carnetEnabled` est faux.

- [ ] **Step 1 : tests.**
  - `désactivé par défaut` : pas de `#carnetBtn` visible et `carnetEnabled` absent.
  - `activation` : la case affiche la phrase sur les fonds de carte (« la carte charge des fonds de carte depuis un serveur de cartes ; il voit la zone affichée, jamais vos fiches »). Cochée, `#carnetBtn` apparaît.
  - `bouton` : un clic ouvre `carnet.html` dans un onglet. Un second clic réutilise cet onglet (un seul onglet `carnet.html`).
  - `désactiver garde` : décocher masque le bouton, et la clé `carnet` est toujours là.
  - `effacer` : `#carnetErase` puis confirmation supprime la clé `carnet` et ne touche à aucune autre clé.
  - `tuiles réglables` : la valeur de `#carnetTiles` est reprise par la carte. Une adresse sans `{z}`, `{x}` et `{y}`, ou qui n'est pas en https, est refusée avec un message.
  - `remise à zéro` : la boîte « Configuration d'usine » mentionne le carnet de photographes.
  - `export de configuration` : un export complet ne contient pas la clé `carnet`.
- [ ] **Step 2 : lancer.** Attendu : ÉCHEC.
- [ ] **Step 3 : implémenter.**
  - Bouton d'en-tête dans le style de `#pin` et `#settings` : icône « personne et repère », titre « Photographes ».
  - Ouverture par `chrome.tabs.query({ url: chrome.runtime.getURL('carnet.html') })`, puis `update` ou `create`.
- [ ] **Step 4 : `node tests/run.js` complet.** Attendu : tous les tests réussis (les 44 existants et les nouveaux).
- [ ] **Step 5 : commit** `Carnet: option, header button, erase, factory reset`.

### Task 8 : documents et promesse publique

**Files :**
- Modify : `PRIVACY.md`, `README.md`, `README.fr.md`, `DESIGN.md`, `store/fiche-chrome-web-store.md`, `CHANGELOG.md`, `CHANGELOG.fr.md` (sous « Non publié »), `docs/faq/index.html`, `docs/en/faq/index.html`
- Test : `tests/carnet-docs.test.js`

- [ ] **Step 1 : test.**
  - Aucun fichier de la liste ne contient encore « aucune requête réseau » ni « no network request » sans la réserve sur les fonds de carte.
  - PRIVACY.md mentionne le chiffrement AES-256-GCM et l'absence de récupération de la phrase.
  - Aucun nom d'agence n'apparaît dans les ajouts au site.
- [ ] **Step 2 : lancer.** Attendu : ÉCHEC.
- [ ] **Step 3 : rédiger**, avec les formulations des Global Constraints. Dans la FAQ, la question « Qu'est-ce qui quitte mon ordinateur ? » gagne la réserve sur la carte, et une question « Où sont gardées les fiches de mes photographes ? » est ajoutée.
- [ ] **Step 4 : `node tests/run.js` complet.** Attendu : tout réussit.
- [ ] **Step 5 : commit** `Carnet: privacy, README, FAQ, store listing and design notes`.
