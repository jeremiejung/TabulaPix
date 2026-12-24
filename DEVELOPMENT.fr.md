# Développer TabulaPix

*[English](DEVELOPMENT.md) · **Français***

Pour travailler sur le code de l'extension : agences fournies, format du fichier de configuration, icône, versions et publication. L'utilisation de TabulaPix est décrite dans le [README](README.fr.md).

## Organisation du dépôt

TabulaPix est une extension Chrome (Manifest V3) en HTML/JavaScript simple : aucune dépendance, aucune compilation. Le dossier `extension/` est chargé tel quel par Chrome.

- `extension/manifest.json` : nom, version, autorisations.
- `extension/config.js` : agences fournies (`AGENCIES`), dossiers livrés (`FOLDERS`) et options propres à une rédaction (`OPTIONS`) ; les champs sont décrits dans les commentaires en tête du fichier.
- `extension/pix.css` : le coin en pixels (escalier, pixels rouges, boîtes découpées), la sélection de texte et la croix de recherche neutres, partagés par `popup.html` et `carnet.html` et chargés après leur propre feuille.
- `extension/popup.html`, `popup.css` et les scripts `popup-*.js` : l'interface (popup et colonne latérale), éditeur et options compris. Les scripts se partagent les mêmes variables globales et sont chargés dans l'ordre de `popup.html` : `popup-base.js` (éléments communs, langue, vue Options, messages, suppression annulable), `popup-editor.js` (éditeur d'agence), `popup-folders.js` (dossiers), `popup-backup.js` (sauvegarde, import et sa confirmation, codes de partage, configuration d'usine), `popup-status.js` (lignes sous la recherche, groupes d'onglets), `popup-urls.js` (adresses de recherche, ordre, icônes), `popup-rows.js` (mode Modifier, ligne d'une agence), `popup-permissions.js` (autorisations de sites), `popup-list.js` (dossiers, rendu de la liste, glisser-déposer, cases), `popup-selections.js` (sélections enregistrées), `popup-main.js` (recherche et démarrage, en dernier). Un fichier ne doit rien exécuter au chargement qui dépende d'un fichier chargé après lui.
- `extension/background.js` : ouverture des onglets, remplissage des champs de recherche, bandeau de repérage, connexion aux agences, groupes d'onglets.
- `extension/shared.js` : partagé par les deux (vérification des agences, modifications appliquées aux agences fournies, fichier de configuration).
- `extension/detect.js` : détection d'une adresse de recherche à partir d'une page de résultats, faite localement.
- `extension/i18n.js` : textes de l'interface en français et en anglais (mêmes clés dans les deux langues) ; `extension/_locales/` : nom et description affichés par Chrome.
- `extension/icons/` : icônes (sources SVG et exports PNG).
- `store/` : éléments de la fiche du Chrome Web Store.
- `docs/` : le site [tabulapix.com](https://tabulapix.com), en HTML/CSS statique servi par GitHub Pages (français à `/`, anglais à `/en/`, polices hébergées avec le site, ni statistiques ni cookies). Son système visuel est décrit dans `DESIGN.md`, les faits produit dans `PRODUCT.md`. On y trouve aussi `robots.txt`, `sitemap.xml` (les deux pages, avec leurs équivalents dans l'autre langue) et `404.html`.
- `tests/` : tests Playwright de l'extension (voir « Tests » plus bas).
- `tools/geo/` : construit `extension/data/places.js` (lieux du carnet) depuis GeoNames « cities500 » (CC BY 4.0) : `cd tools/geo && node build-places.js`. Le fichier source est épinglé par son SHA-256 dans `tools/geo/cities500.sha256` et téléchargé dans `tools/geo/.cache/` (ignoré par git). GeoNames régénère ce fichier chaque jour : reconstruire à partir d'un nouveau téléchargement demande de mettre à jour le hash (le script indique la marche à suivre), puis de relire le diff et de lancer `node tests/run.js carnet-geo`. Pour forcer un nouveau téléchargement, supprimez `tools/geo/.cache/cities500.zip` et relancez. Le zip épinglé ne peut pas être téléchargé une seconde fois (GeoNames ne garde que la version du jour) : gardez une copie du cache pour reconstruire exactement le même `places.js`. Les exonymes FR/EN sont dans `tools/geo/exonyms.js`.
- `tools/phone/` : copie `libphonenumber-js` (MIT ; ses données de numéros viennent de libphonenumber de Google, Apache 2.0), version épinglée exactement dans `tools/phone/package.json`, dans `extension/vendor/libphonenumber/` (`libphonenumber-min.js`, le paquet « min » pour navigateur qui expose le global `libphonenumber`, environ 175 Ko, avec `LICENSE` et `VERSION`), chargé seulement par la page du carnet : `cd tools/phone && npm ci --ignore-scripts && node vendor-phone.js`. Le fichier copié est épinglé par son SHA-256 dans `tools/phone/libphonenumber-min.sha256` ; pour changer de version, modifiez `package.json`, lancez `npm install --ignore-scripts`, puis `node vendor-phone.js --update-hash`, relisez le diff et lancez `node tests/run.js carnet-phone`.
- `tools/og-image.html` : gabarit des images d'aperçu de lien `docs/assets/og-fr.png` et `og-en.png` (1200 × 630). Il n'est pas publié. Pour les refaire, ouvrez-le dans Chrome en 1200 × 630 (ajoutez `?lang=en` pour l'anglais) et faites une capture d'écran, par exemple avec Playwright.
- Documentation, en anglais et en français : `README`, `CHANGELOG` (toujours un titre **[Non publié]** en tête), `ROADMAP`, ce fichier ; politique de confidentialité dans `PRIVACY.md`.

Pour essayer une modification : chargez le dossier `extension` avec **Charger l'extension non empaquetée** dans `chrome://extensions`, puis **↻** sur la carte TabulaPix après chaque modification.

## Fichier de configuration

Le fichier créé par **Exporter** est du JSON lisible et modifiable :

```json
{
  "format": "tabulapix-config",
  "formatVersion": 8,
  "minReaderVersion": 1,
  "contains": ["settings", "agencies", "folders", "selections"],
  "exportedAt": "2026-11-06T10:00:00.000Z",
  "app": { "name": "TabulaPix", "version": "4.0.1" },
  "settings": { "language": "auto", "options": { "pixpalaceSubdomain": "www" }, "tabGroups": { "enabled": false, "collapsed": false } },
  "folders": [{ "id": "f-wire", "name": "Agences filaires", "color": "blue" }],
  "agencies": [
    { "id": "reuters", "builtin": true, "name": "Reuters (points)", "folder": "f-wire", "checked": true, "hidden": false },
    { "id": "custom-abc123", "builtin": false, "name": "Alamy", "url": "https://www.alamy.com/search.html?qt={q}", "checked": true, "hidden": false }
  ],
  "selections": [{ "id": "s-actu", "name": "Actu", "agencies": ["reuters", "custom-abc123"] }],
  "removedBuiltins": ["afp-forum"]
}
```

- `agencies` suit l'ordre de la liste. Les agences fournies ne portent `name`, `url`, `payload`, `encode`, `fill` ou `login` que si elles ont été modifiées (`login` : page de connexion, `false` si celle livrée a été retirée) ; les agences ajoutées portent toujours leur adresse (et `fill` quand elles remplissent un champ de recherche, `login` quand elles ont une page de connexion).
- `selections` (format 6) : chacune peut porter `"hidden": true` (format 7 : masquée, sans pastille) ; les sélections enregistrées, dans l'ordre des pastilles ; chacune a un nom unique et la liste des agences qu'elle coche (les agences inconnues sont retirées à l'import). Importées avec la partie « Sélections » (les cases cochées et les agences masquées vont avec « Agences ») ; un fichier sans `selections` laisse celles de l'utilisateur. Jamais dans un code de partage.
- `settings.tabGroups` (format 5) : l'option des groupes d'onglets, exportée désactivée quand l'autorisation de Chrome n'est pas accordée. Un fichier qui ne l'a pas laisse l'option telle quelle.
- **Codes de partage** (`TabulaPix:1:…`, `buildShareCode` / `parseShareCode` dans `shared.js`) : un petit fichier de configuration du même format avec `"share": true`, qui ne contient que les agences partagées (cochées, jamais masquées) et, pour un dossier, le dossier lui-même ; compressé en gzip, puis en base64 « URL ». À l'arrivée, il passe par `parseConfigImport` comme un fichier (décompression limitée à 1 Mo) et il est toujours fusionné en mode **Ajouter** ; une agence fournie que le destinataire n'a pas modifiée prend les réglages du code. Un code dont le numéro dépasse `SHARE_VERSION` est refusé, avec un message demandant une mise à jour.
- Les **choix d'import** (quoi et comment) se font dans TabulaPix, pas dans le fichier : le format est le même quoi qu'on importe ensuite.
- `contains` (format 8) : les parties du fichier, choisies à l'export parmi `settings`, `agencies`, `folders`, `selections` (`EXPORT_PARTS`). Une partie absente n'est jamais importée (grisée, « absent du fichier »). Sans `agencies`, `agencies` ne contient que les agences fournies réduites à `{ id, builtin, folder? }` (de quoi ranger les dossiers et relire les sélections), ou rien si seules les options sont exportées. Un fichier partiel porte `minReaderVersion: 2` : une version qui ne connaît pas `contains` le refuse au lieu de mal l'importer. Un export complet garde `minReaderVersion: 1`. Un fichier sans `contains` (plus ancien) contient tout.
- **Compatibilité entre versions** : une nouvelle version ne fait qu'*ajouter* des champs facultatifs, jamais changer le sens d'un champ existant (`formatVersion` augmente). Une version plus récente de TabulaPix lit donc les anciens fichiers (les champs absents prennent leur valeur par défaut), et une version plus ancienne lit les fichiers plus récents en ignorant ce qu'elle ne connaît pas encore (le récapitulatif d'import le signale ; les agences fournies qu'elle ne connaît pas sont comptées à part). Seul un changement incompatible, à éviter, augmenterait `minReaderVersion` : une version plus ancienne refuse alors le fichier et demande une mise à jour.
- **Dossiers** (`folders: [{ "id", "name", "color", "collapsed", "hidden" }]`, et un champ `folder` sur chaque agence) : exportés et importés avec le reste, y compris la couleur de chaque dossier (`blue`, `teal`, `green`, `amber`, `orange`, `red`, `pink`, `violet`, `gray`) son état replié et s'il est masqué. La case d'un dossier n'est pas enregistrée : elle se déduit de ses agences.

## Modifier les agences fournies

Tout se trouve dans **`extension/config.js`**. Chaque agence a un nom et une adresse où le mot-clé est remplacé par `{q}` :

```js
{
  id: "getty-actu",
  name: "Getty Actu",
  url: "https://www.gettyimages.fr/search/2/image?family=editorial&phrase={q}"
}
```

Champs facultatifs :

- `defaultChecked: false` : décochée lors d'une première installation. `defaultHidden: true` : masquée (à réafficher avec son œil en mode Modifier), appliqué la première fois que l'agence apparaît, y compris lors d'une mise à jour (AFP (forum), Reuters (standard)).
- `folder` : son dossier, parmi ceux déclarés dans `FOLDERS` (`id` fixe, noms en français et en anglais, couleur). Les dossiers livrés sont créés à une première installation (ou chez un utilisateur qui n'a encore aucun dossier) ; ensuite, ils appartiennent à l'utilisateur : une mise à jour n'en crée, n'en renomme ni n'en supprime aucun.
- `login` : sa page de connexion (l'icône **Se connecter**) et, avec elle, `loggedOutTitle` : le titre exact de l'onglet quand une recherche s'affiche sans session (Sipa : `Sipa Press`). TabulaPix ouvre alors la page de connexion dans cet onglet et relance la recherche une fois l'utilisateur connecté.
- `revised` : la version de TabulaPix où sa façon de chercher a changé (ex. `"3.10.1"`). À mettre à chaque correction de l'adresse ou du remplissage : chez qui a modifié cette agence avant cette version, une pastille **Mise à jour** et un encadré dans ses réglages proposent de reprendre la version livrée ou de garder la sienne (la version enregistrée par l'utilisateur est retenue dans `overrideSeen`).

Une nouvelle agence fournie va dans son dossier si l'utilisateur l'a encore (même renommé), sinon hors dossier ; chez les utilisateurs existants, elle arrive décochée, en fin de liste, avec une pastille « Nouveau » pendant cinq ouvertures (jusqu'à ce qu'on la coche ou la déplace). Si un utilisateur avait déjà ajouté la même agence à la main (même adresse, paramètres compris hors mots-clés, ou même site et même nom), la sienne est gardée et celle fournie est mise de côté comme une agence supprimée (**Restaurer** dans les options la fait revenir). Un import respecte le fichier tel quel.

Astuce pour trouver l'adresse : faites une recherche sur le site avec des mots faciles à repérer (ex. `midterms texas democrats`), copiez l'URL de la page de résultats et remplacez les mots par `{q}`. Selon le site, les espaces y apparaissent sous la forme `%20` ou `+` : remplacez l'ensemble, séparateurs compris.

Les valeurs propres à une rédaction ne s'écrivent pas en dur : elles passent par une option, insérée dans l'adresse avec `{opt:nom}` (voir `OPTIONS` en bas de `config.js`).

Certains sites (AFP news, Sipa, Rea, AgencesONline, Gamma-Rapho) « emballent » la recherche dans l'URL (hexadécimal, ou gzip + base64). Pour eux, on décrit le contenu dans `payload` et les étapes d'encodage dans `encode` — voir les commentaires en tête de `config.js`.

Pour les sites dont l'adresse ne peut pas contenir la recherche, on indique plutôt le champ à remplir et le bouton à cliquer (`fill`), sous forme de sélecteurs CSS. Un tel site a besoin de l'autorisation de Chrome, que l'utilisateur accorde à la demande : une pastille « à autoriser » apparaît quand l'agence est cochée. Ne pas l'ajouter aux `host_permissions` du fichier `extension/manifest.json` : Chrome l'annoncerait à l'installation, et en ajouter un désactive l'extension chez les utilisateurs existants jusqu'à ce qu'ils l'acceptent.

Après toute modification : `chrome://extensions` → bouton **↻** (recharger) sur TabulaPix.

## Icône

Un curseur de texte dans un cadre à fond blanc (lisible en thème sombre), arrondi à gauche, à angle droit en bas à droite et en escalier de pixels en haut à droite (avec un pixel rouge), et une loupe rouge en bas à droite. Sources dans `extension/icons/`, dessinées sur une grille de pixels entiers pour chaque taille : `icon.svg` (128 px), `icon-48.svg`, `icon-32.svg` et `icon-16.svg` (pixel par pixel), plus les variantes sombres `icon-16-dark.svg` et `icon-32-dark.svg` (en-tête de la fenêtre et site en mode sombre). Le site en garde des copies (`docs/assets/tabulapix*.svg`). Les PNG `icon-16/32/48/128.png` (et `icon-16/32-dark.png`) en sont l'export à taille réelle, sur fond transparent. Depuis l'angle droit en bas à droite, seul `icon-128.png` a été réexporté : aux autres tailles, la différence est cachée par la loupe ; réexportez-les tous à la prochaine modification de l'icône.

## Tests

Les tests chargent l'extension (dossier `extension/`) dans Chromium avec [Playwright](https://playwright.dev/), dans un profil neuf, et vérifient le comportement dans la vraie popup ou la vraie colonne :

```bash
node tests/run.js              # tous les tests
node tests/run.js selections   # seulement les fichiers dont le nom contient « selections »
node tests/run.js --serial     # un fichier après l'autre (par défaut, jusqu'à 4 fichiers en parallèle)
```

Il faut Node.js et Playwright avec son Chromium (`npm i -g playwright && npx playwright install chromium`). Un test échoue s'il affiche une ligne « ÉCHEC » ou si la page a des erreurs. Les plus anciens (premier lancement, réouverture, import…) servent surtout de non-régression : ils rejouent un parcours et vérifient qu'aucune erreur n'apparaît. À lancer avant chaque version.

## Numéros de version

Le numéro de version (`version` dans `extension/manifest.json`) ne change **qu'au moment d'un envoi au Chrome Web Store**, une seule fois par envoi, quel que soit le nombre de modifications intégrées entre-temps :

- **correction ou amélioration** : dernier chiffre (3.2.0 → 3.2.1) ;
- **nouveauté** : chiffre du milieu (3.2.x → 3.3.0) ;
- **changement majeur** : premier chiffre.

Le store refuse un numéro inférieur ou égal à la version publiée : on ne peut jamais revenir en arrière.

L'historique des versions est tenu dans [`CHANGELOG.fr.md`](CHANGELOG.fr.md).

## Chrome Web Store

Les éléments de la fiche (descriptions, justifications des autorisations, instructions pour l'examen) sont dans [`store/fiche-chrome-web-store.md`](store/fiche-chrome-web-store.md), les captures d'écran et la tuile promotionnelle dans [`store/images/`](store/images/) (faites à partir de l'interface réelle, en français et en anglais, avec les images d'aperçu du site `docs/assets/og-*.png` : `node store/visuels/make.js`), et la politique de confidentialité dans [`PRIVACY.md`](PRIVACY.md). Ne jamais citer de noms d'agences dans les descriptions du store.

## Publier une version

1. Choisissez le numéro (voir « Numéros de version ») et inscrivez-le dans `extension/manifest.json`.
2. Dans `CHANGELOG.md` et `CHANGELOG.fr.md`, ajoutez le titre de la version (numéro, date, « Chrome Web Store ») sous **[Non publié]**, qui reste en tête, vide.
3. Mettez à jour la version dans l'exemple de fichier de configuration (« Fichier de configuration » plus haut), le nom du paquet dans `store/fiche-chrome-web-store.md`, et, dans `docs/index.html` et `docs/en/index.html`, la version affichée en pied de page et `softwareVersion` dans les données structurées (`application/ld+json`) à la fin du `<head>`, et la version en pied de page de `docs/faq/index.html` et `docs/en/faq/index.html`.
4. Fabriquez le paquet depuis le dossier `extension`, sans les sources SVG ni les images par défaut de Leaflet (marqueurs, calques), que le carnet n'utilise pas (49 fichiers) :

   ```bash
   cd extension && zip -q -X -D -r ../TabulaPix-X.Y.Z.zip . -x '*.svg' 'vendor/leaflet/images/*'
   ```

   Les fichiers `.zip` sont ignorés par git (`.gitignore`).
5. Chargez le paquet décompressé dans Chrome et essayez-le, puis envoyez-le au Chrome Web Store. Si les autorisations ont changé, mettez à jour leurs justifications dans la console développeur (textes dans le fichier de la fiche). Envoyez le paquet seul : un nouveau paquet est en général examiné en quelques minutes, alors que de nouvelles captures ou images promotionnelles demandent environ 12 à 24 heures. Une fois le paquet en ligne, envoyez les nouvelles images dans un envoi séparé.
6. Sur GitHub, publiez une release `vX.Y.Z` avec le paquet en pièce jointe.
