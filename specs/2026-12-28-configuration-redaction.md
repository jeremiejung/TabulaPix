# Configuration de rédaction — conception

> **Amendée par [la deuxième passe](2026-12-28-configuration-redaction-v2.md)** : un code d'invitation et la phrase du carnet personnel remplacent la phrase d'admin, la phrase de lecture et la confirmation de l'empreinte décrites ci-dessous.

Branche : `claude/config-redaction` (partie de `main` après la 4.0.3 ; `claude/sharp-tesla-wp5ca7` reste libre pour les petites corrections).

## Intention

Dans un service photo, chaque iconographe installe TabulaPix lui-même et refait la même configuration que ses collègues : agences, dossiers, sous-domaines Pixpalace et Sirius, réglages. Les photographes de confiance sont éparpillés dans les carnets d'adresses des téléphones ; quand on cherche quelqu'un à Lyon, on demande à la cantonade, ou on fouille les archives pour voir qui a photographié là-bas. Les accès aux agences dorment souvent dans un Excel en clair sur un lecteur partagé.

L'**admin** de la rédaction publie un **fichier de rédaction** sur le lecteur réseau : toute la configuration de la rédaction et le carnet commun des photographes. Un TabulaPix fraîchement installé s'y **relie** une fois ; ensuite il voit les nouvelles versions et l'iconographe choisit ce qu'il applique. Le fichier est **signé** par l'admin (personne d'autre ne peut publier une version acceptée) et le carnet y est **chiffré** par une phrase de lecture commune à la rédaction.

## Objectifs

- Un fichier unique, sur un lecteur réseau, qui contient toute la configuration de la rédaction (tout ce que contient l'export de configuration actuel) et le carnet de la rédaction.
- Une fonction **facultative et désactivée par défaut** : TabulaPix reste simple et rapide à mettre en route ; qui veut la liaison l'active dans les Options, sans jamais quitter TabulaPix (pas de passage par `chrome://extensions`).
- Dans Chrome, une fois l'accès accordé « à chaque visite », la détection des nouvelles versions est silencieuse ; l'iconographe décide de ce qu'il applique, ses ajouts personnels restent.
- Partout ailleurs (Brave par défaut, autres navigateurs sans l'accès au système de fichiers), l'import manuel du même fichier, avec la même vérification.
- Une vraie lecture seule : seul un fichier signé par une clé d'admin reconnue est accepté, et une version plus ancienne que celle déjà appliquée est refusée.
- Côté admin : composer la configuration comme d'habitude, rassembler les fiches de l'équipe dans le carnet de la rédaction, repérer les doublons, publier en un clic.

## Hors champ (cette version)

- **Identifiants d'agences** (deuxième étape, voir plus bas) : la première version ne contient aucun identifiant ni mot de passe.
- **Remontée automatique** des fiches des iconographes vers la rédaction (bouton « Proposer à la rédaction », dossier de propositions) : en première version, les fiches remontent par les codes de partage existants, envoyés à l'admin.
- Tout serveur, compte, URL intranet ou requête réseau supplémentaire.
- La configuration poussée par stratégie Chrome (GPO) : les iconographes installent TabulaPix eux-mêmes.
- L'édition dans Excel : le fichier ne passe jamais en clair sur le disque.

## Ce qui serait un échec même si ça marche

- Un fichier non signé, signé par une clé inconnue, ou modifié à la main, appliqué ne serait-ce qu'en partie.
- Une fiche personnelle, une agence ajoutée ou un réglage personnel perdu ou écrasé sans que l'iconographe l'ait choisi.
- Un photographe affiché deux fois chez un iconographe (une fois depuis la rédaction, une fois depuis son carnet).
- Une question d'autorisation à chaque lancement, ou un bandeau insistant.
- Une fiche du carnet de la rédaction en clair, sur le lecteur réseau ou dans le stockage de l'extension.
- Une requête réseau nouvelle, ou une permission nouvelle dans le manifeste.
- Un iconographe qui n'utilise pas la liaison et voit son TabulaPix changer.

## Ce que l'essai a établi (Chrome 159, macOS, 27–28 décembre 2026)

Essai jetable : `spikes/acces-fichier/` sur `claude/sharp-tesla-wp5ca7`.

- `showOpenFilePicker` marche depuis le popup de l'icône comme depuis un onglet d'extension ; le popup ne se ferme pas.
- Le descripteur de fichier gardé dans IndexedDB survit au redémarrage de Chrome. Au premier redémarrage, `queryPermission` donne `prompt` et `requestPermission` montre « Autoriser ? » (deux boutons) ; au suivant, Chrome propose « Autoriser cette fois-ci / Autoriser à chaque visite / Ne pas autoriser ». Après « à chaque visite », `queryPermission` donne `granted` au lancement, sans aucune fenêtre.
- Cette autorisation vaut pour l'extension (l'origine) : un autre fichier choisi ensuite est `granted` tout de suite, et elle survit à une désinstallation-réinstallation (même identifiant d'extension).
- Fichier sur un partage réseau monté (testé par FTP monté dans le Finder) : lecture normale. Partage éjecté : `NotFoundError`, l'autorisation reste `granted`. Partage remonté : relecture sans erreur avec le même descripteur.
- Brave retire `showOpenFilePicker` par défaut (`brave://flags/#file-system-access-api`). Le bouton de fichier classique (`<input type="file">`) marche partout.
- Reste à confirmer en vraie rédaction : partage SMB Windows, et Chrome sous Windows. Rien n'indique une différence (Chrome retient un chemin, pas un protocole).

## Approches considérées

- **A. Liaison avec mise à jour proposée.** TabulaPix retient le fichier et propose les nouvelles versions ; l'iconographe coche ce qu'il applique. Pour : « lui laisser décider » tel quel, peu de changements au cœur de l'extension. Contre : un poste qui ignore le bandeau reste sur l'ancienne version ; dépend de l'accès au système de fichiers.
- **B. Deux couches permanentes** (référence + surcharges personnelles, élément par élément). Pour : postes toujours à jour. Contre : refonte du stockage de toute l'extension, conflits fins. Écartée pour cette version.
- **C. Import manuel signé.** Pour : marche partout, presque rien de nouveau. Contre : aucune détection des nouvelles versions.

**Retenu par Jérémie : C comme base, A en plus là où le navigateur le permet** (Chrome). Les deux partagent le même fichier, la même vérification et le même dialogue d'application.

## Le fichier de rédaction

Extension `.tabulapix` (choix du constructeur pour le nom exact ; l'import accepte aussi `.json`). JSON :

```
{
  "format": "tabulapix-redaction",
  "formatVersion": 1,
  "payload": "<chaîne JSON, voir ci-dessous>",
  "sig": { "key": "<empreinte de la clé qui signe>", "alg": "Ed25519", "value": "<base64>" }
}
```

La signature porte sur **les octets UTF-8 exacts de la chaîne `payload`** (pas de canonicalisation JSON à reproduire). `payload`, une fois lu :

```
{
  "newsroom": { "id": "<identifiant aléatoire stable>", "name": "Service photo — Exemple" },
  "version": 12,                       // entier qui ne fait que monter
  "publishedAt": "2026-12-28T10:00:00Z",
  "keys": [ { "pub": "<clé publique Ed25519, base64>", "label": "Camille Martin" }, … ],
  "config": { … objet "tabulapix-config" tel qu'exporté aujourd'hui, sans la partie carnet … },
  "carnet": { … enveloppe chiffrée, voir plus bas … } | absent
}
```

- `config` reprend le format versionné existant (`extension/shared.js`, bloc « Fichier de configuration ») avec `contains` : réglages, agences, dossiers, sélections. Il ne contient jamais la dernière recherche ni le carnet personnel de l'admin.
- `carnet` : fiches de la rédaction, chiffrées en AES-256-GCM avec une clé tirée de la **phrase de lecture** par Argon2id (mêmes réglages que le carnet), sel et réglages dans l'en-tête, iv neuf à chaque publication. Chaque fiche a un identifiant stable et un compteur de révision `rev` (incrémenté quand l'admin la modifie).
- Le fichier de rédaction n'est **pas** un fichier de configuration ordinaire : l'import de configuration existant le reconnaît et le renvoie vers le parcours de liaison ou d'import de rédaction.

## Confiance : clés, empreinte, changements

- **Clé d'admin** : paire Ed25519 (WebCrypto) créée dans le TabulaPix de l'admin. La clé privée est stockée chiffrée (Argon2id + AES-GCM, **phrase d'admin**) ; elle n'existe en clair qu'en mémoire, le temps de publier. Une **sauvegarde de clé** (fichier chiffré par la phrase d'admin) est proposée à la création, avec le même avertissement que le carnet : phrase oubliée = clé perdue.
- **Empreinte** : SHA-256 de la clé publique, affichée en 4 groupes de 4 caractères faciles à dicter (alphabet sans 0/O ni 1/l). L'admin la communique de vive voix ou par écrit, hors du fichier.
- **À la liaison** (ou au premier import manuel), TabulaPix affiche l'empreinte et le nom de la rédaction ; l'iconographe confirme qu'elle correspond. Le poste retient alors : `newsroom.id`, la liste des clés de confiance (celles de `keys`), la dernière `version` appliquée.
- **Vérification de chaque fichier**, dans cet ordre, avant tout déchiffrement : format connu → `sig.key` est une clé de confiance → signature valide sur `payload` → `newsroom.id` identique → `version` ≥ dernière vue (égale : rien de nouveau ; inférieure : refusée, « version plus ancienne que celle déjà appliquée »).
- **Plusieurs admins** : `keys` peut lister plusieurs clés (un admin par personne qui publie) ; n'importe laquelle signe. *(Choix de conception)* Le nouvel admin crée sa clé dans son TabulaPix et transmet son empreinte et sa clé publique (un court code à coller) ; l'admin l'ajoute (« Ajouter un admin »), ce qui l'endosse dans la chaîne à la publication suivante.
- **Passage de relais** *(choix de conception)* : `payload.keys` est une **chaîne cumulative** : chaque clé ajoutée porte la signature, par une clé déjà présente, de sa clé publique et de sa date d'ajout (`endorsedBy`, `endorsement`) ; une clé retirée reste listée avec `revokedAt`. Le poste met à jour sa liste de confiance **dès qu'il lit un fichier valide**, sans attendre qu'une version soit appliquée, en suivant la chaîne depuis une clé qu'il connaît : un poste qui a manqué des versions suit donc le relais. Une version ne peut pas retirer la clé qui la signe.
- **Clé perdue ou volée** sans autre clé de confiance : l'admin crée une clé neuve ; chaque poste refait la liaison en confirmant la nouvelle empreinte (« Ce fichier est signé par une clé que ce poste ne connaît pas. Si votre rédaction a changé de clé, reliez-vous à nouveau. »). Jamais d'acceptation silencieuse.

## Côté iconographe

### Liaison

- **Désactivée par défaut**, comme le carnet : rien à l'installation ni à la première ouverture. Dans les Options, section Sauvegarde et partage, une case **Configuration de la rédaction** (décochée). Décochée, aucune trace de la fonction ailleurs dans l'interface (ni bandeau, ni encart, ni mode admin) et aucune lecture de fichier.
- **Case cochée** : un encart « Configuration de la rédaction » avec **Relier…**, puis, une fois relié, une ligne d'état (« Service photo — Exemple · version 12 du 28/12 · vérifiée il y a 2 h »), **Vérifier maintenant**, **Délier**.
- **Relier…** ouvre `showOpenFilePicker` (depuis le popup, l'essai l'a montré) ; le descripteur est gardé dans IndexedDB. Puis : vérification, empreinte à confirmer, dialogue d'application.
- **Sans `showOpenFilePicker`** (Brave par défaut) : le bouton devient **Importer la configuration de la rédaction…** (`<input type="file">`). Même vérification, même confiance retenue, même dialogue ; pas de détection automatique, et l'encart rappelle d'importer à nouveau quand l'admin annonce une nouvelle version.
- **Délier** oublie le descripteur et la confiance. Ce qui a été appliqué reste ; le carnet de la rédaction reste visible jusqu'à ce que l'iconographe l'enlève (« Retirer les fiches de la rédaction »).

### Détection des nouvelles versions

- À l'ouverture du popup, **au plus une fois par 24 h**, et seulement si `queryPermission` donne `granted` : relecture silencieuse, vérification.
- Sinon (`prompt`), rien d'automatique : l'encart affiche « Vérifier la configuration de la rédaction », et c'est ce clic qui déclenche la question de Chrome. Chrome propose de lui-même « à chaque visite » après une première autorisation renouvelée ; TabulaPix ne l'explique pas plus qu'une ligne.
- `NotFoundError` ou lecteur absent : ligne d'état calme, « Lecteur de la rédaction introuvable (pas sur le réseau du bureau ?). Votre configuration actuelle reste en place. », nouvel essai au prochain créneau. Aucun bandeau.
- Fichier refusé (signature, clé, rédaction, version) : ligne d'état avec la raison ; rien n'est appliqué.

### Bandeau et dialogue d'application

Nouvelle version valide → un bandeau discret dans la liste des messages du popup :

```
Configuration de la rédaction : version 13 du 2 janvier   [Voir]   [Plus tard]
```

**Voir** ouvre le dialogue d'application. Les changements sont comptés **par rapport à la dernière version appliquée** (pas par rapport à l'état du poste) :

```
☑ Agences      + 3 · − 1 · 2 modifiées
☑ Dossiers     1 nouveau
☐ Réglages     langue, délai pour annuler
☑ Carnet       + 5 fiches · 12 mises à jour
                                 [Appliquer]  [Plus tard]
```

- Chaque partie se coche séparément ; tout est coché sauf **Réglages** à la première mise à jour et ensuite (les réglages sont personnels par nature : choix du constructeur de les laisser décochés par défaut).
- Agences, dossiers, sélections (**décidé par Jérémie**) : fusion à trois points, entre la dernière version appliquée (gardée par partie), la nouvelle version et l'état du poste.
  - Élément que l'iconographe **n'a pas touché** depuis la dernière application : il suit la rédaction (ajout, modification, retrait).
  - Élément qu'il **a modifié** lui-même (ou ajouté) : sa version reste ; le changement de la rédaction est listé dans le dialogue, élément par élément, avec une case pour le reprendre (décochée par défaut).
  - Ses choix de cases cochées dans la liste ne sont jamais modifiés par une mise à jour.
  - **Partie décochée** : ses changements ne sont pas perdus ; la référence de cette partie reste à l'ancienne version appliquée, donc ils sont proposés de nouveau avec la version suivante.
- **Plus tard** garde le bandeau jusqu'à la prochaine ouverture du popup, sans plus.
- La première liaison utilise le même dialogue, avec tout compté comme nouveau.

### Le carnet de la rédaction chez l'iconographe

- Les fiches de la rédaction forment un **ensemble à part, en lecture seule**, affiché dans la même liste et sur la même carte que le carnet personnel, avec un petit marqueur « Rédaction ».
- **Phrase de lecture** : demandée à la première application de la partie Carnet. La clé qui en est tirée est gardée **dans le carnet personnel chiffré** (donc protégée par la phrase de l'iconographe), pour que les versions suivantes s'appliquent sans retaper la phrase. Si l'admin change la phrase de lecture (sel différent), elle est redemandée.
- Il faut un carnet personnel : si le carnet n'est pas activé, appliquer la partie Carnet propose de l'activer et de choisir sa phrase (parcours existant). Si le carnet est verrouillé au moment d'appliquer, la partie Carnet attend le prochain déverrouillage (« Carnet de la rédaction : à appliquer au déverrouillage »).
- Les fiches de la rédaction sont stockées comme les fiches personnelles : chiffrées avec la clé du carnet personnel, marquées `source: rédaction`, avec leur identifiant et leur `rev` d'origine. Une nouvelle version remplace tout l'ensemble « Rédaction » ; les fiches personnelles ne sont jamais touchées.
- **Un photographe, une ligne** :
  - **Modifier** une fiche de la rédaction crée une **version personnelle** qui retient `origin: { newsroom, id, rev }`. Chez cet iconographe, la fiche de la rédaction est masquée ; sa version s'affiche avec « votre version ».
  - Si la rédaction publie une `rev` plus récente de cette fiche : sur la version personnelle, « La rédaction a mis à jour cette fiche · Voir » ; comparer, garder la sienne ou reprendre celle de la rédaction.
  - **Doublons existants** : à l'application, une fiche de la rédaction qui correspond à une fiche personnelle (même e-mail, même téléphone normalisé, ou même nom et prénom) est proposée au **lien** ; liée, la fiche personnelle reste affichée et celle de la rédaction est masquée. Même règle de correspondance que la fusion côté admin.
  - Une fiche retirée par la rédaction disparaît de l'ensemble ; une version personnelle qui en venait reste, sans lien.
- Partager **une fiche** de la rédaction choisie (code, fichier, .vcf) marche comme pour une fiche personnelle.
- *(Choix de conception)* Les fiches de la rédaction **ne partent pas** dans les exports et sauvegardes de l'iconographe (export du carnet, export de configuration avec carnet, « tout partager ») : elles viennent du fichier de rédaction et s'y reprennent. Un import « Remplacer » du carnet personnel les garde ; « Retirer les fiches de la rédaction » est le seul moyen de les enlever. Elles restent dans l'enveloppe chiffrée du carnet, marquées, et filtrées à l'export.
- *(Choix de conception)* **Lien proposé et refusé** : les deux lignes restent (homonymes possibles), le refus est retenu pour ne pas reproposer ce lien ; c'est un choix explicite de l'iconographe, pas l'échec visé plus haut. **Lien accepté avec des valeurs différentes** : la proposition montre les différences champ par champ ; une fiche liée se comporte ensuite comme une version personnelle (`origin` + `rev`), avec « La rédaction a mis à jour cette fiche » quand la `rev` monte.

## Côté admin

### Activer le mode admin

- Options › Configuration de la rédaction (case cochée) › **Je publie la configuration de ma rédaction…** : nom de la rédaction, phrase d'admin (deux fois), création de la clé, sauvegarde de la clé proposée, empreinte affichée à communiquer.
- Le mode admin ouvre une page d'extension dans un onglet (comme le carnet), **Rédaction**, avec trois temps : Configuration, Carnet de la rédaction, Publier.

### Configuration

- La configuration publiée est **celle du TabulaPix de l'admin**, réglée comme d'habitude dans le popup. La page montre ce qui partira (comptes par partie) et laisse décocher des parties.
- L'admin garde la main sur ce qu'il ou elle publie : la dernière recherche et son carnet personnel ne partent jamais.

### Carnet de la rédaction

- Stocké chez l'admin, chiffré par la clé tirée de sa phrase d'admin ; distinct de son carnet personnel.
- **Collecter** : coller des codes de partage, importer des .vcf, des exports de carnet, ou **copier depuis son carnet personnel** (sélection). Tous ces formats s'importent déjà dans le carnet ; la page les réutilise.
- **Fusionner** : la page repère les doublons (e-mail, téléphone normalisé, nom et prénom) et propose de les réunir, champ par champ quand ils diffèrent.
- **Relire et corriger vite** : un tableau dense (nom, prénom, lieu principal, téléphone, e-mail, notes, provenance), édition dans la cellule, tri, filtre, sélection multiple pour supprimer ou corriger. Les lieux passent par la recherche de lieux du carnet.
- **Phrase de lecture** : choisie à la première publication (deux fois) ; **Changer la phrase de lecture** chiffre la publication suivante avec la nouvelle (les postes la redemandent alors).

### Publier

- **Publier…** : à la première publication, `showSaveFilePicker` pour choisir l'emplacement sur le lecteur ; le descripteur est gardé pour les suivantes (même logique d'autorisation que la lecture, en écriture). Sans cette fonction (Brave par défaut) : téléchargement du fichier, que l'admin dépose lui-même sur le lecteur.
- Phrase d'admin demandée (clé privée déchiffrée en mémoire le temps de signer), `version` + 1, signature, écriture.
- Avant d'écrire, la page affiche le résumé des changements depuis la version précédente (le même calcul que chez l'iconographe).
- L'admin est aussi un poste : il voit son propre fichier comme les autres s'il s'y relie ; il peut aussi s'en passer.
- **Reprendre depuis le fichier publié** *(choix de conception)* : un admin dont la clé est dans la chaîne (nouvel admin, nouvel ordinateur après restauration de la clé) choisit le fichier publié et tape la phrase de lecture ; la page reprend tout l'état nécessaire (configuration publiée, carnet de la rédaction avec identifiants et `rev`, numéro de version). Il n'y a donc pas d'état d'admin qui ne puisse se reconstruire depuis le fichier, sauf la clé privée (sauvegarde de clé).
- **Pas d'écrasement entre admins** *(choix de conception)* : avant d'écrire, la page relit le fichier en place ; si sa `version` dépasse la dernière publiée depuis ce poste, la publication s'arrête (« Une version plus récente a été publiée par Zoé Laurentin le 3 janvier. Reprenez-la d'abord. »). Sans accès au fichier en place (Brave), l'admin le choisit à la main pour cette vérification.

## Deuxième étape : identifiants d'agences

Reprend le « Coffre chiffré des identifiants d'agence » de `ROADMAP.fr.md`, avec ces ajustements :

- Les identifiants **ne vont pas dans le fichier de rédaction** (la feuille de route : « le fichier de configuration habituel ne contient jamais d'identifiants »). Un second fichier, le **coffre de la rédaction**, est signé par la même clé et relié de la même façon (une liaison, deux fichiers).
- Chiffrement aligné sur le carnet (Argon2id), pas PBKDF2 comme l'envisageait la feuille de route.
- Saisie côté admin : pas d'import (les accès sont rarement dans un format prévisible : Excel, Word, note Slack). Une ligne par agence de la liste, deux cases (identifiant, mot de passe), copier-coller depuis l'ancien document, qui est ensuite supprimé.
- Limite à annoncer : quiconque a le coffre et sa phrase a tous les accès ; au départ d'une personne, changer la phrase et les mots de passe. Une phrase par personne (enveloppes individuelles) éviterait de tout changer à chaque départ ; à étudier à cette étape.
- Déclaration Chrome Web Store, audit, politique de confidentialité : comme prévu dans la feuille de route.

## Contraintes

- Aucune permission nouvelle dans le manifeste ; aucune requête réseau nouvelle. La lecture et l'écriture du fichier passent par le système de fichiers de l'ordinateur.
- Format de rédaction versionné comme le format de configuration (ajouts facultatifs seulement ; `minReaderVersion` pour un changement incompatible).
- Le bouton de fichier classique reste disponible partout (import manuel), même quand la liaison est possible.
- Textes sobres, factuels, épicènes, FR et EN, comme le reste de l'interface.
- Données fictives seulement dans les tests, captures et vidéos (example.org, +33 6 39 98 …).
- Politique de confidentialité, FAQ, fiche du Chrome Web Store : mentionner la lecture d'un fichier choisi par l'utilisateur, sans envoi.

## Tests

- L'accès au fichier passe par un petit module (choisir, relire, état de l'autorisation, écrire) remplaçable par un double dans les tests Playwright : l'essai a montré que les fenêtres d'autorisation de Chrome ne se testent pas en automatique.
- À couvrir : refus d'un fichier non signé, signé par une clé inconnue, modifié d'un octet, d'une autre rédaction, d'une version inférieure ; passage de relais ; dialogue d'application (parties cochées, sémantique Ajouter, réglages décochés) ; carnet de la rédaction à part, version personnelle qui masque, « mise à jour » sur `rev` plus récente, lien des doublons ; lecteur introuvable ; parcours sans `showOpenFilePicker`.

## Laissé au constructeur

- Nom et extension exacts du fichier, emplacement précis des encarts et du bandeau dans l'interface existante, détails visuels du tableau admin (dans le système de DESIGN.md).
- Découpage du travail en étapes livrables (par exemple : format et signature, puis liaison et application, puis carnet de la rédaction, puis page admin).
- Choix d'algorithme si Ed25519 manquait dans une version de Chrome encore supportée (ECDSA P-256 en repli), en le notant dans le format (`alg`).
