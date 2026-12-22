# Carnet de photographes avec carte — conception

Branche : `claude/carnet-photographes` (indépendante de `main` jusqu'à décision de Jérémie).

## Intention

Un iconographe doit souvent mettre un photographe en commande, parfois en urgence, sur le lieu d'un reportage, en France ou ailleurs dans le monde. Aujourd'hui, il cherche dans un tableur ou dans sa mémoire. Le carnet donne la réponse en quelques secondes : je tape « Strasbourg », je vois sur une carte et dans une liste les photographes avec qui la rédaction travaille, du plus proche au plus lointain, avec de quoi les joindre.

## Objectifs

- Tenir son carnet de photographes dans TabulaPix : nom, prénom, email, téléphone, localisation, notes.
- Chercher un lieu n'importe où dans le monde et voir les photographes autour, sur une carte de type OpenStreetMap et dans une liste triée par distance.
- Joindre un photographe en un clic (copier l'email ou le téléphone, ouvrir le courrier ou l'appel).
- Garder le carnet chiffré, avec une protection considérée comme sûre face aux ordinateurs quantiques.
- Partager son carnet avec un collègue par fichier, comme la configuration.

## Hors champ (pour cette version)

- Tout serveur, compte ou synchronisation en ligne.
- Le partage d'un carnet commun du service relié à un fichier partagé (piste pour une étape suivante, voir plus bas).
- Le chiffrement à clé publique pour un collègue précis (ML-KEM) : pas encore dans Chrome.
- La recherche de lieux en ligne (géocodage) : elle reste locale.
- Le suivi des commandes, des disponibilités ou des tarifs.

## Ce qui serait un échec même si ça marche

- Une fiche de photographe qui quitte l'ordinateur, ou qui y reste en clair (stockage, fichier exporté).
- Une requête réseau autre que les fonds de carte, ou des fonds de carte chargés sans que la personne ait activé le carnet.
- Une recherche d'agences ralentie ou modifiée pour qui n'utilise pas le carnet.
- Une phrase secrète oubliée présentée comme récupérable : elle ne l'est pas, et il faut le dire.

## Contraintes

- Extension Chrome MV3 en HTML/JavaScript simple, sans étape de compilation (voir `DEVELOPMENT.fr.md`).
- Politique de sécurité de l'extension : `script-src 'self'; object-src 'self'; connect-src 'none'`. Elle reste telle quelle. Les fonds de carte sont des images, que cette règle n'interdit pas. Aucune donnée n'est envoyée par script.
- Interface en français et en anglais (`i18n.js`). Rédaction neutre en français. Aucun nom d'agence dans les textes du site.
- Promesse publique actuelle : « aucune requête réseau ». Elle devient : « aucune, sauf les fonds de carte quand vous utilisez le carnet de photographes ». Il faut mettre à jour le site, la FAQ, la fiche du Store, `PRIVACY.md` et le README.
- Conditions d'usage des serveurs de cartes OpenStreetMap : mention « © contributeurs OpenStreetMap », usage léger. Un fournisseur doit pouvoir être remplacé.

## Approches envisagées

- **A. Dans TabulaPix, sur une page à part (retenue).** Un bouton « Photographes » ouvre une page pleine dans un onglet. Avantages : un seul outil, et les mêmes habitudes d'export et de partage. Inconvénient : la promesse et la fiche du Store changent.
- **B. Une extension compagnon.** TabulaPix restait intact, mais il y avait deux installations, du code en double et aucun passage de l'un à l'autre.
- **C. Une page autonome sur disque.** Moins pratique, et limitée par Chrome.

Jérémie a choisi A : c'est une fonction de TabulaPix, au plus près de l'usage quotidien.

## Ce qui est décidé

### Activation

- Le carnet est désactivé par défaut. Une case dans les Options, section « Agences » ou nouvelle section « Photographes », l'active.
- Avant d'activer, une phrase explique que la carte charge des fonds de carte depuis un serveur de cartes. Ce serveur voit la zone affichée, jamais les fiches.
- Une fois le carnet activé, un bouton « Photographes » apparaît dans l'en-tête de la fenêtre et de la colonne. Il ouvre `carnet.html` dans un onglet, ou bascule vers cet onglet s'il est déjà ouvert.

### La fiche

- **Champs** : prénom, nom, email, téléphone, localisation (ville et pays), notes libres. Seul le nom est obligatoire.
- **Localisation** : ville choisie dans la liste de villes embarquée, ce qui donne latitude et longitude. Le point peut ensuite être déplacé sur la carte pour être précis. On garde la ville, le pays, la latitude et la longitude.
- **Champs techniques** : un identifiant stable, plus les dates de création et de modification.

### La page carnet

- **Disposition** : une liste à gauche, la carte à droite. Sur un écran étroit, la liste passe au-dessus.
- **Recherche d'un lieu** : un seul champ. Taper un lieu propose les villes correspondantes. En choisir une centre la carte et trie la liste par distance, avec les kilomètres affichés. Le même champ filtre aussi par nom ou par mot des notes.
- **Résultat d'une fiche** : le nom, la ville, la distance, et des boutons « Copier l'email », « Copier le téléphone », `mailto:` et `tel:`. La fiche ouvre un panneau de modification.
- **Ajouter une fiche** : un bouton en haut de la liste.
- **Supprimer une fiche** : avec annulation pendant le délai réglé, comme ailleurs dans TabulaPix.
- **Hiérarchie** : la liste est l'outil principal, utilisable au clavier et par les lecteurs d'écran. La carte est un complément visuel.

### Recherche de lieux locale

- Une liste de lieux du monde est embarquée dans l'extension : GeoNames « cities500 », les lieux de plus de 500 habitants (237 760 lieux), licence CC BY 4.0, à citer (décision de Jérémie : les petites communes comptent pour un reportage ; d'abord cities1000, 135 233 lieux, 3,98 Mo, puis cities500 accepté le 16 décembre 2026). Taille embarquée : 7 068 829 octets, chargée seulement dans la page carnet. Les quartiers (code GeoNames PPLX) viennent après tous les autres lieux dans les résultats. L'index de recherche est préparé par morceaux, sur le temps libre de la page.
- En complément, un clic sur la carte propose « Chercher ici » : n'importe quel point devient le lieu de recherche.
- Elle est réduite à ce qui sert : nom, noms alternatifs utiles (au moins français et anglais), pays, latitude, longitude, population pour trier les homonymes.
- Aucun service de géocodage en ligne.

### Carte

- Leaflet (licence BSD-2), copié dans l'extension : c'est la première bibliothèque tierce de TabulaPix.
- Les fonds de carte viennent par défaut du serveur standard d'OpenStreetMap, avec la mention obligatoire.
- L'adresse du fournisseur de tuiles est réglable dans les Options, pour respecter leurs conditions ou utiliser celui de la rédaction.
- Les points sont dessinés localement à partir des fiches.

### Chiffrement

- Le chiffrement utilise WebCrypto, intégré à Chrome : AES-256-GCM, avec une clé de 32 octets tirée de la phrase secrète par Argon2id (hash-wasm 4.13.0, MIT, copié dans `extension/vendor/hash-wasm/`, SHA-256 épinglé dans `tools/argon2/`) : m = 65 536 Kio, t = 3, p = 1, sel aléatoire de 16 octets. Un IV neuf est tiré à chaque enregistrement. Enveloppe `v: 2`, `kdf: { name: "Argon2id", m, t, p, salt }` ; bornes à la lecture : m ≤ 262 144, t ≤ 10, p ≤ 4. WebAssembly demande `'wasm-unsafe-eval'` dans le `script-src` des pages de l'extension, et rien d'autre.
  - Enveloppe `v: 1` (PBKDF2-SHA-256, 600 000 itérations) : lue seulement ; un carnet v1 est re-scellé en v2 une fois, au premier déverrouillage réussi, par la file d'écriture. Les fichiers v1 (export du carnet, configuration) s'importent toujours. Les versions antérieures de cette branche ne lisent pas la v2.
  - C'est du chiffrement symétrique : face à un ordinateur quantique, AES-256 garde l'équivalent de 128 bits de sécurité, ce qui est considéré comme sûr.
- **Phrase secrète** : elle est choisie à la première utilisation et n'est jamais enregistrée. Une phrase longue est recommandée, avec une indication de solidité. Il n'existe aucune récupération possible, et c'est dit clairement.
- **Stockage** : `chrome.storage.local` ne contient que l'enveloppe chiffrée. Format versionné, par exemple `{ v: 1, kdf: { name, hash, iterations, salt }, cipher: { name, iv }, data }`, en base64.
- **Déverrouillage** : le carnet se déverrouille une fois par ouverture de la page. Il se reverrouille après un délai d'inactivité réglable (`carnetLockMinutes` : 15 min, 1 h par défaut, 4 h, ou 0 = seulement à la fermeture de l'onglet ; absent = 60), réglé dans les Options et à côté de « Verrouiller », vérifié à l'horloge (mise en veille comprise), et à la fermeture de l'onglet. Les données en clair ne vivent qu'en mémoire, dans la page carnet.
- **Changer la phrase secrète** : possible depuis le carnet. Il faut l'ancienne phrase.

### Partage et sauvegarde

- **Export** : il crée un fichier chiffré `.json`. On choisit la phrase du fichier, qui peut différer de la sienne, et on la transmet à part, jamais avec le fichier.
- **Import** : on donne la phrase du fichier, puis on choisit « Ajouter » (ce qui manque arrive, rien n'est retiré) ou « Remplacer ».
  - On voit d'abord ce qui va changer, avec les noms.
  - Doublons : même identifiant, ou à défaut même nom et même email.
  - En mode « Ajouter », si un doublon diffère, la fiche la plus récemment modifiée l'emporte (décision de Jérémie). L'aperçu la nomme (« mises à jour : 2 (…) ») avant confirmation, et on peut encore annuler.
- **Export de configuration** (décision de Jérémie, qui remplace « jamais dans l'export de configuration ») : l'export complet de la configuration peut inclure le carnet, toujours chiffré. Il n'emporte que l'enveloppe enregistrée (clé `carnet`), avec `carnetEnabled` et `carnetTiles` ; jamais les fiches en clair ni la phrase secrète. C'est une partie facultative « Carnet de photographes (chiffré) », cochée d'office quand un carnet existe, absente sinon.
  - Import sans carnet sur l'ordinateur : l'enveloppe est restaurée, avec l'activation et le serveur de cartes ; message « Carnet de photographes restauré : il s'ouvre avec la phrase secrète utilisée lors de l'export. ».
  - Import avec un carnet sur l'ordinateur : option non cochée « Remplacer le carnet de cet ordinateur » (« il faudra la phrase secrète du carnet exporté ; celui d'ici sera remplacé ») ; sans elle, le carnet d'ici est gardé.
  - L'enveloppe est vérifiée avant d'être écrite (forme seulement, sans déchiffrer : version, dérivation, chiffrement, longueurs du sel et du vecteur, plafond d'itérations) ; abîmée, elle est écartée avec un message et le reste s'importe.
  - Un onglet du carnet ouvert se verrouille (l'enveloppe change sous lui).
- **Codes de partage** : ils ne contiennent jamais le carnet ; une enveloppe glissée dans un code est ignorée.
- **Remise à zéro de TabulaPix** : elle efface aussi le carnet. La boîte de confirmation le dit.

### Placement sur demande (décision de Jérémie)

- Pendant la modification d'une fiche, la carte ne place aucun point par simple clic : les marqueurs des autres fiches sont inertes (ni clic, ni focus) et un clic sur la carte ne fait rien. On évite ainsi de déplacer un lieu par mégarde.
- Chaque lieu a « Placer sur la carte ». Le bouton arme ce lieu : un repère sur sa ligne, un curseur en croix, la consigne « Cliquez sur la carte pour placer ce lieu (au clavier : Entrée sur la carte place son centre) — Échap pour annuler ». Le clic suivant place le point, puis tout redevient inerte. Au clavier, Entrée sur la carte place son centre.
- Échap, ou le même bouton, annule. Un seul lieu est armé à la fois. Retirer le lieu, fermer la fiche ou verrouiller le carnet désarme.
- Les points de la fiche ouverte restent déplaçables à la souris. Sans fiche ouverte, rien ne change : un clic sur un marqueur ouvre sa fiche, un clic sur la carte propose « Chercher ici ».

### Pays entier (décision de Jérémie)

- Un lieu peut être un pays entier, « Lettonie (tout le pays) », pour une personne installée dans un petit pays.
- Forme enregistrée : `{ city: "", country: "LV", lat, lon, whole: true }`. `whole` est strictement booléen ; absent, il vaut faux, et les anciennes fiches ne changent pas. Un pays entier n'est gardé qu'une fois par fiche.
- Point indicatif : la capitale (GeoNames PPLC), à défaut la ville principale (lieu le plus peuplé hors quartiers). Quelques pays sont fixés à la main (Guinée équatoriale : Malabo ; Palestine : Ramallah). Les données sont dans `data/countries.js`, générées avec places.js.
- Saisie : un nom de pays exact (français, anglais ou autre nom courant) propose « <Pays> (tout le pays) » en tête de liste. Un pays qui commence seulement par la frappe vient après les villes. « Tout le pays » transforme une ville dont le pays est connu.
- Affichage : distance « ≈ … km » (jusqu'à la capitale), « dans le pays » si le lieu de départ est dans ce pays (classé à 0 km), marqueur creux en tirets, pas d'« Itinéraire ». Le nom du pays filtre la liste, pour toutes les fiches qui ont un lieu dans ce pays.
- vCard : une adresse avec un pays mais sans ville donne un pays entier, sauf si une ville de ce pays est déjà là.
- Compatibilité : une version précédente lit ce lieu comme un lieu sans ville, avec son pays et son point. Elle ignore `whole` et le perd si elle réenregistre la fiche ; le lieu redevient alors le point de la capitale.

### Désactiver, effacer, phrase oubliée (choix de Claude)

- **Décocher le carnet dans les Options** : la page et le bouton disparaissent, mais l'enveloppe chiffrée est **conservée**. Le recocher retrouve le carnet, après saisie de la phrase. Le texte de la case le dit.
- **Effacer le carnet seul** : un bouton « Effacer le carnet », dans le carnet et dans les Options, le supprime définitivement après confirmation. On propose d'exporter d'abord. C'est le chemin prévu en cas de phrase oubliée : on repart de zéro sans toucher à la configuration des agences. Le message dit clairement que sans la phrase, les fiches sont perdues.

### Serveur de tuiles (à vérifier en premier)

Les conditions d'OpenStreetMap demandent une application identifiable. La première tâche du plan est de vérifier que les tuiles du serveur standard s'affichent depuis une page `chrome-extension://`, avec la mention exigée.

- **Si elles s'affichent** : on garde le serveur standard par défaut.
- **Si elles sont refusées** : on n'ajoute aucune autorisation sans accord. Le choix du remplaçant revient à Jérémie : autre fournisseur, aucun fournisseur par défaut, ou en-tête posé via une nouvelle autorisation.

**Constat (16 décembre 2026, Brave et Chrome sur macOS)** : depuis `carnet.html`, `tile.openstreetmap.org` répond 403 avec une tuile « Access blocked » et l'en-tête `X-Blocked: No referer sent`. Une page `chrome-extension://` n'envoie pas de Referer vers le web, et la politique d'usage des tuiles demande un Referer valable qui identifie l'application.

**Décision (Jérémie)** : envoyer `Referer: https://tabulapix.com/`, le site de TabulaPix, sur les seules requêtes d'images vers `tile.openstreetmap.org` faites par les pages de l'extension. Une règle dynamique `declarativeNetRequest` (numéro fixe `CARNET_REFERER_RULE_ID`, `initiatorDomains` = l'identifiant de l'extension) pose l'en-tête ; le User-Agent n'est pas touché. Autorisations : `declarativeNetRequestWithHostAccess` (sans avertissement) et `https://tile.openstreetmap.org/*` en autorisation d'hôte facultative, demandée en cochant le carnet. Refusée, OpenStreetMap continue de renvoyer des tuiles « bloquées » ; le reste du carnet marche, avec une phrase et un bouton « Autoriser » sous la case, et, sur la page du carnet, une ligne d'état et un bouton « Autoriser les fonds de carte » affichés dès l'ouverture (le 403 d'OSM arrive comme une image, sans erreur de tuile). Décocher le carnet rend l'autorisation. Un autre serveur de tuiles choisi dans les options ne reçoit aucun en-tête ajouté. La configuration d'usine retire l'autorisation.

### Étape suivante possible (hors de cette version)

Un carnet commun du service : un fichier chiffré posé sur un dossier partagé (réseau, Drive ou Teams synchronisé). Il serait relié par la fonction de Chrome qui garde l'accès à un fichier choisi (File System Access) et relu à chaque ouverture. Une seule personne modifie, les autres consultent.

## Laissé au constructeur

- Le détail de la mise en page, des états vides, des messages et des icônes, dans l'identité de TabulaPix (`DESIGN.md`).
- La réduction exacte de la liste de villes, et son format compact pour un chargement rapide.
- Le regroupement des points proches sur la carte, si nécessaire. Sans nouvelle bibliothèque de préférence.
- Réglages Argon2id selon le temps de déverrouillage mesuré (cible : moins de 1,5 s ; mesuré à environ 0,27 s en Chromium sans affichage, 4 cœurs).
- Le découpage du code (par exemple `carnet.html`, `carnet.js`, `carnet-crypto.js`, `carnet-geo.js`) et les tests, à ajouter dans `tests/`.

## Évolutions

Décisions de Jérémie du 16 décembre 2026, après la première version.

- **Plusieurs lieux par fiche** : jusqu'à 5, dans `places: [{ city, country, lat, lon }]`, le premier étant le lieu principal. Les champs `city`, `country`, `lat`, `lon` restent à plat, copie de `places[0]` : une version antérieure qui lit une fiche ou un fichier plus récent garde au moins le lieu principal. Les anciennes fiches et les anciens fichiers sans `places` sont repris à la lecture (leur lieu à plat devient `places[0]`) ; la reprise est enregistrée à la prochaine écriture, jamais au seul déverrouillage. Doublons exacts (ville, pays, point) retirés. Avec un lieu de départ, le tri, la distance affichée et « Itinéraire » utilisent le lieu le plus proche de chaque fiche. La carte montre un point par lieu ; un clic ouvre la fiche. À l'import vCard, chaque adresse devient un lieu (la préférée d'abord).
- **Site web et liens** : `website` (une adresse) et `links` (5 au plus), en `https:` seulement (« instagram.com/nom » ou « www.site.fr » reçoivent https:// ; `http:`, `javascript:`, `data:` et ce qui ne se lit pas sont refusés dans le formulaire, écartés à l'import ; 300 caractères au plus). Le nom affiché vient du nom d'hôte (Instagram, LinkedIn, Bluesky, X, Mastodon…), avec le profil quand le chemin en est un. Liens en petit sur la ligne, `target="_blank" rel="noopener noreferrer"` : rien n'est chargé avant le clic. vCard : URL devient le site, les autres adresses et profils en https des liens ; le reste est écarté et compté dans l'aperçu.
- **Téléphone au format international** : libphonenumber-js (MIT), version exacte épinglée, paquet « min » copié dans `extension/vendor/libphonenumber/` (SHA-256 dans `tools/phone/`), chargé seulement par la page du carnet ; c'est la deuxième bibliothèque tierce. À l'enregistrement (formulaire, import vCard, import d'un fichier), le numéro est lu avec le pays du lieu principal (vCard : le premier pays trouvé sur la carte), sinon celui de la langue (fr → FR, en : aucun). Valable : format international ; sinon gardé tel que tapé et signalé (« numéro à vérifier »), jamais refusé. `tel:` en E.164 ; « Copier le téléphone » copie le numéro mis en forme. La clé de doublon des contacts (9 derniers chiffres) est inchangée.
- **Compatibilité et révision** : si les champs à plat et `places[0]` diffèrent, `places[0]` l'emporte ; une liste `places` sans aucun lieu valable compte comme absente. Une fiche modifiée dans une version antérieure perd ses lieux en plus, son site et ses liens (seuls les champs qu'elle connaît sont gardés). Les numéros déjà enregistrés ne sont relus qu'à leur entrée (formulaire de cette fiche, import vCard ou d'un fichier) : à la lecture du carnet, seul un numéro déjà international (+ ou 00) est mis en forme, sans pays deviné ; un numéro national reste tel qu'enregistré, quelle que soit la langue. Un clic sur un marqueur pendant une modification place le point du lieu actif, comme un clic sur la carte.
