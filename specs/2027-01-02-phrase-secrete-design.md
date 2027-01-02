# Phrase secrète commune et facultative — conception

Date : 2 janvier 2027 · Branche : claude/config-redaction · Statut : à approuver

## Intention

- **Aujourd'hui**, la phrase secrète appartient au carnet de photographes. Elle protège pourtant déjà autre chose : les droits d'admin d'une rédaction (meta.admin), rangés dans la même enveloppe.
- **Ce que cela donne :**
  - il faut « Activer le carnet » pour devenir admin, même sans vouloir de carnet ;
  - on « déverrouille son carnet » pour ouvrir la page Rédaction ;
  - « Phrase oubliée ? Effacer le carnet » efface aussi les droits d'admin, sans le dire.
- **Ce qui est voulu :** la phrase devient une brique commune de TabulaPix. Le carnet, la configuration de la rédaction et des fonctions à venir l'utilisent sans parler du carnet, la première prévue étant la gestion des mots de passe d'agence. Une personne qui n'a rien de secret ne croise jamais ce sujet. Celle qui en a ne gère qu'une phrase, à un seul endroit.

## Objectifs

- **Une phrase pour tout ce qui reste sur l'ordinateur** (« votre phrase secrète »), gérée dans une section « Phrase secrète » des Options.
- **Une seule fenêtre de création et une seule fenêtre de déverrouillage**, avec le même libellé partout. Seul le motif change (« pour ouvrir vos fiches », « pour partager »).
- **Un espace chiffré indépendant du carnet**, rangé en parties : fiches, droits d'admin, et plus tard mots de passe d'agence. Une fonction ne lit que sa partie.
- **Le carnet désactivé ne touche ni à la phrase ni aux droits d'admin.** La case « Carnet de photographes » ne commande plus que l'affichage des fiches.
- **Une conversion unique, sans perte**, de l'enveloppe actuelle vers le nouvel espace.

## Non-objectifs

- La gestion des mots de passe d'agence elle-même : elle n'est pas construite ici. On prévoit seulement sa place (une partie de plus).
- Un cadenas permanent dans la popup : il n'est utile qu'avec une fonction servie à chaque recherche.
- Changer la « phrase de partage » : codes et fichiers envoyés à quelqu'un, à transmettre à part. Elle reste distincte et inchangée.
- Changer la méthode de chiffrement (AES-256-GCM, Argon2id 64 Mio) ou le format des fichiers de fiches partagés.

## Anti-objectifs (échec même si « ça marche »)

- Une phrase demandée, ou même évoquée, à une personne qui n'utilise ni le carnet ni la rédaction. Cela vaut à l'installation, dans la popup et dans les Options : aucune section ne s'affiche tant qu'aucune phrase n'existe.
- Une donnée chiffrée existante perdue ou illisible après la mise à jour, y compris si la conversion est interrompue.
- Une sauvegarde, un export ou un code déjà en circulation qui ne s'ouvre plus.
- Une case à cocher « Protéger par une phrase secrète », ou une notion technique de plus pour les iconographes.

## Contraintes (inchangées, contraignantes)

- **Tout reste facultatif et désactivé par défaut.** TabulaPix fonctionne entièrement sans phrase.
- **Aucun secret en clair** dans chrome.storage.local, les exports ou les fichiers non scellés. La clé tirée vit seulement en mémoire et dans chrome.storage.session, comme aujourd'hui.
- Pas de nouvelle permission, CSP inchangée, aucune requête réseau.
- **Textes :**
  - français court, exact, épicène, sans métaphore, avec un équivalent anglais ;
  - « votre phrase secrète » (EN « your passphrase ») et « phrase de partage » (EN « sharing passphrase ») ;
  - « ✓ » en tête des confirmations, points de suspension seulement quand une fenêtre s'ouvre.
- Jamais la chaîne « groupe"+"lemonde ». Données fictives seulement.

## Façons envisagées

1. **Une couche commune par-dessus l'enveloppe actuelle.** Aucune conversion ; le stockage garde son nom historique « carnet ».
2. **Un nouvel espace chiffré séparé, rangé en parties, avec une conversion unique de l'enveloppe actuelle.** L'intérieur est aussi propre que l'extérieur. Il faut convertir les données et relire les anciens fichiers.
3. **Changer seulement les mots.** Écartée : la phrase resterait réglée dans la section du carnet.

**Choix de l'auteur : la façon 2.** Le carnet est sorti le 23 décembre 2026 et a encore peu d'utilisateurs : le risque de conversion est au plus bas maintenant et grandira ensuite. Le besoin futur (mots de passe d'agence) justifie un espace qui ne s'appelle pas « carnet ». La compatibilité avec les fichiers déjà en circulation est due dans tous les cas.

## Décisions de l'auteur

- **Apparition au premier besoin, sans case à cocher.** La phrase est proposée quand une fonction en a besoin : activer le carnet, devenir admin (créer ou rejoindre une rédaction), récupérer des droits d'admin. Annuler ne change rien : la fonction ne démarre pas. *Choix du concepteur :* recevoir des fiches de la rédaction n'est pas un déclencheur à lui seul (voir « Fiches reçues »).
- **La section « Phrase secrète » des Options** n'apparaît qu'une fois la phrase créée.
- **Délai de verrouillage :** un seul pour tout, 1 h par défaut (comme aujourd'hui). Les choix restent 15 min, 1 h, 4 h, « à la fermeture de l'onglet ».
- **Délai glissant sur tout TabulaPix :** le délai compte depuis la dernière activité dans TabulaPix, pas depuis la saisie de la phrase. Chaque usage repousse l'échéance, quelle que soit la page.
- **Désactiver n'efface jamais.** Seul « Tout effacer… » supprime, en listant ce qui sera perdu.
- **Piste future :** gestion des mots de passe d'agence, comme une partie de plus de l'espace chiffré.

## Conception

### Ce que la personne voit

- **Fenêtre de création (commune)**, ouverte au premier besoin :
  - titre « Créer votre phrase secrète » ;
  - motif d'une ligne, par exemple « Pour protéger vos fiches sur cet ordinateur. » ou « Pour protéger vos droits d'admin. » ;
  - phrase, confirmation et jauge de longueur, avec les règles et l'exemple actuels (12 caractères au moins) ;
  - la ligne « Elle n'est enregistrée nulle part : sans elle, rien ne se récupère. » ;
  - boutons « Créer » et « Annuler ».
- **Fenêtre de déverrouillage (commune)** : titre « Déverrouiller TabulaPix », motif d'une ligne, champ « Votre phrase secrète », boutons « Déverrouiller » et « Annuler ». Elle sert :
  - dans le carnet ;
  - dans la page Rédaction ;
  - aux fiches reçues de la rédaction (Options) ;
  - plus tard, à toute fonction qui en a besoin, popup comprise.
- **Section « Phrase secrète » des Options**, placée avant « Sauvegarde et partage », visible seulement si la phrase existe :
  ```
  Phrase secrète
  Protège vos fiches et vos droits d'admin sur cet ordinateur.   ← la ligne nomme les parties présentes
  ✓ Créée · Verrouillé                         [ Déverrouiller ]   (ou « Déverrouillé » · [ Verrouiller ])
  Verrouiller après 1 h sans activité : [ 1 h ▾ ]
  Changer la phrase secrète…
  Phrase oubliée ? Tout effacer…
  ```
  Si plus aucune partie n'est active (carnet désactivé, plus admin), la ligne devient « Ne protège plus rien d'actif. ». La section reste, avec « Tout effacer… ».
- **Section Photographes :** « Carnet de photographes » (afficher ou masquer), les réglages d'affichage et « Ouvrir le carnet ». Plus de délai, de changement de phrase ni d'effacement. « Effacer le carnet » devient « Effacer les fiches… » : les fiches partent, la phrase et les autres parties restent. Le panneau Réglages du carnet suit la même règle et renvoie à la section « Phrase secrète » pour la phrase.
- **« Tout effacer… »** demande de taper le mot du bouton, comme aujourd'hui. La fenêtre liste ce qui sera perdu (« 12 fiches, vos droits d'admin de « Service photo » ») et propose d'abord d'exporter ou de sauvegarder.
- **Verrouiller :**
  - les boutons « Verrouiller » du carnet et de la page Rédaction restent, et verrouillent tout ;
  - **délai glissant** (décision de l'auteur) :
    - compte comme activité : ouvrir la popup, le panneau latéral, les Options, le carnet ou la page Rédaction, et tout clic, frappe ou défilement dans l'une de ces pages. La navigation sur les sites d'agence ne compte pas ;
    - l'échéance gardée avec la clé dans chrome.storage.session (aujourd'hui l'heure d'expiration de la session du carnet) est repoussée à chaque activité, au plus une écriture par minute, pour ne pas écrire à chaque frappe ;
    - chaque page qui tient l'espace ouvert la relit et verrouille à l'échéance. Une activité dans une page repousse donc le verrou des autres ;
    - aujourd'hui, l'inactivité n'est mesurée que dans la page qui a l'espace ouvert (`lastActivity`, `touch`, `checkIdle` dans carnet-store.js) : c'est ce qui change ;
  - *choix du concepteur :* « à la fermeture de l'onglet » (valeur 0) garde le comportement actuel. La clé ne va jamais dans chrome.storage.session, chaque page la demande et l'oublie en se fermant. Aucun suivi des onglets n'est ajouté ;
  - *choix du concepteur :* désactiver le carnet ne verrouille plus l'espace et ne retire ni la clé de session, ni les fiches ou la clé de lecture en attente (aujourd'hui `clearCarnetSession` dans background.js). Seuls le verrou, le délai, « Tout effacer… » et la configuration d'usine les retirent. Sinon, un admin serait mis dehors de la page Rédaction, ou des fiches reçues perdues ;
  - le verrou d'inactivité ne dépend plus d'un onglet du carnet ouvert. C'est à vérifier et ajuster par l'équipe : aujourd'hui, le minuteur vit dans la page.
- **Page Rédaction et guide :**
  - « Activez votre carnet » et « Créez votre carnet » disparaissent ;
  - sans phrase, l'écran dit « Créez d'abord votre phrase secrète » et ouvre la fenêtre commune ;
  - verrouillé, c'est la fenêtre de déverrouillage commune ;
  - la proposition de partager ses fiches dans le guide n'apparaît que si le carnet a des fiches.
- **Fiches reçues de la rédaction (iconographe)** (*choix du concepteur*, pour respecter l'anti-objectif « rien demandé sans fonction active ») :
  - **carnet désactivé :** la partie Carnet attend sans bruit, comme aujourd'hui (`redactionPendingCarnet`), avec la ligne discrète « Les fiches de la rédaction attendent votre carnet · Activer le carnet ». Aucune phrase n'est demandée ;
  - **activer le carnet** demande alors de créer la phrase, ou de déverrouiller, avec la fenêtre commune ; la partie en attente s'applique ensuite ;
  - **carnet activé, verrouillé :** la partie attend le déverrouillage, via la fenêtre commune, comme aujourd'hui ;
  - **fiches déjà reçues :** elles restent dans l'espace chiffré même si le carnet est ensuite désactivé.

### Données

- **Nouvel espace** (clé de stockage à nommer par l'équipe, par exemple `vault`) :
  - une enveloppe chiffrée unique, même méthode qu'aujourd'hui ;
  - contenu : `{ version, parts: { fiches: { people, redaction? }, admin?: {…}, … } }` ;
  - chaque partie a sa forme, vérifiée à l'ouverture ;
  - une future partie `passwords` s'ajoute sans changer les autres.
- **API commune** (un module, par exemple `secret-store.js`) :
  - `exists`, `create(pass)`, `unlock(pass)`, `resume`, `lock`, `isUnlocked`, `changePassphrase`, `eraseAll`, `partsPresent` ;
  - lecture et écriture par partie, derrière la file unique d'écriture et la garde anti-écrasement entre onglets, qui existent déjà.
- **`Carnet`** devient un client de cette API pour la partie fiches (liste, fiches, import, partage, fiches de la rédaction). La page Rédaction lit et écrit la partie admin.
- **Réglages non secrets :**
  - délai de verrouillage : nouvelle clé commune, reprise telle quelle depuis `carnetLockMinutes`. Une valeur absente prend le défaut, inchangé : 1 h ;
  - `carnetEnabled` garde son sens (affichage du carnet).

### Conversion (une fois, sans perte)

1. **Déclenchement :** au premier déverrouillage réussi d'une ancienne enveloppe `carnet`, sans nouvel espace.
2. **Écriture :** les fiches vont dans la partie fiches, meta.redaction dans la partie fiches (fiches de la rédaction), meta.admin dans la partie admin. Le nouvel espace est scellé avec la clé déjà tirée : même phrase, pas de nouvelle saisie.
3. **Vérification :** le nouvel espace est écrit, puis relu et comparé avant de continuer.
4. **Retrait :** l'ancienne enveloppe n'est retirée qu'après une relecture réussie.
5. **Interruption :** rien n'est perdu. L'ancienne enveloppe reste la source, et la conversion recommence à la prochaine ouverture.
6. **Deux onglets :** la garde existante s'applique, un seul convertit.

### Compatibilité des fichiers

- **Sauvegarde complète de TabulaPix (format 9, `file.carnet.envelope`)** (*choix du concepteur* pour l'import) :
  - **aucune phrase sur cet ordinateur :** restaurer la partie carnet installe l'espace avec la phrase du fichier, qui devient « votre phrase secrète » (c'était la vôtre à l'export). La fenêtre d'import le dit en une ligne : « Votre phrase secrète sera celle de ce fichier. » Pas de fenêtre de création ;
  - **une phrase existe déjà :** l'import ne touche qu'à la partie fiches, par « Ajouter » ou « Remplacer », comme aujourd'hui pour les fiches personnelles. Il faut l'espace déverrouillé et la phrase du fichier. Les fiches sont rescellées avec votre phrase, et la partie admin et la phrase restent. Fini l'écrasement de toute l'enveloppe, et avec lui la perte des droits d'admin prévenue par `showRedactionLoss` : cet avertissement n'a plus lieu d'être pour l'import ;
  - une ancienne enveloppe est acceptée et lue comme un fichier de fiches ;
  - à l'export, la partie « Carnet de photographes » ne contient que les fiches personnelles, comme aujourd'hui (jamais la partie admin ni les fiches de la rédaction) ;
  - un nouveau format de fichier est créé si nécessaire. Les anciens restent lisibles et le format 8 sans carnet ne change pas.
- **Exports du carnet, fichiers et codes de fiches partagés :** format inchangé.
- **Sauvegarde des droits d'admin :** elle s'ouvre avec la phrase en usage au moment de la sauvegarde, comme aujourd'hui. Les anciennes continuent de s'ouvrir.
- **Configuration d'usine :** elle liste « Phrase secrète et données chiffrées (fiches, droits d'admin) » au lieu de « carnet ».

### Documentation

FAQ FR et EN, PRIVACY, README FR et EN, DESIGN.md (vocabulaire), spec v2 de la rédaction, CHANGELOG. Les textes qui affirment qu'aucun mot de passe d'agence n'est gardé restent vrais, et seront à revoir avec la future fonction.

## Laissé à l'équipe

- Le nom des clés de stockage et des modules, le découpage en fichiers, la forme exacte des parties.
- Le mécanisme du verrou d'inactivité sans onglet du carnet (service worker, alarme ou vérification à chaque ouverture), tant que le comportement visible est respecté.
- La place exacte de la section dans les Options, et le composant des fenêtres communes (boîte existante `replace-box` ou équivalent), dans l'identité de DESIGN.md.
- Les tests : conversion (réussie, interrompue, deux onglets), anciens fichiers (sauvegarde format 9, exports, codes), toutes les entrées « premier besoin », rien demandé sans fonction active, verrou partagé, « Effacer les fiches… » et « Tout effacer… ».
