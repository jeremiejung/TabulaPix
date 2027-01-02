# Configuration de rédaction, deuxième passe : un seul secret, une page en sections

Branche : `claude/config-redaction`. Ce document complète `specs/2026-12-28-configuration-redaction.md` et remplace ses passages sur la phrase d'admin, la phrase de lecture et la confirmation de l'empreinte. Rien n'est encore publié : aucune migration n'est nécessaire.

Vocabulaire : partager, pas publier. Dans l'interface, les rubriques s'appellent « Partage », « Carnet », « Contenu » et « Équipe » (adresses #partage, #carnet, #contenu, #equipe ; les anciennes #publication, #configuration, #agences, #cle y mènent), et le bouton « Partager avec l'équipe… ». La clé de l'admin se dit « droits d'admin » (« Sauvegarder mes droits d'admin… », « Récupérer mes droits d'admin… ») ; reprendre le fichier partagé se dit « Reprendre la dernière version… ». Les noms internes (lastPublished, redactionAdmin…) ne changent pas.

## Intention

Après les premiers essais de Jérémie, tout fonctionne, mais l'admin d'une rédaction qui découvre l'outil s'y perd. Les principales difficultés :

- **Trop de secrets à retenir** : la phrase de son carnet, la phrase d'admin, la phrase de lecture et l'empreinte.
- **Une page d'administration qui montre tout à la fois.**
- **Un bouton « Verrouiller » en haut de page** qui ne verrouille qu'une section au milieu.
- **Une page d'administration difficile à retrouver.**
- **Un import depuis son propre carnet trop lent.**
- **Pas de retour simple à la version de la rédaction** d'une fiche, côté iconographe.

But : la technique devient transparente. Chaque personne a **un seul secret, la phrase de son propre carnet**, et l'équipe reçoit **un code d'invitation à coller une fois**.

## Décidé avec Jérémie

1. **Plus de phrase d'admin.** La clé de signature et le carnet de la rédaction sont scellés avec la clé du carnet personnel de l'admin. Déverrouiller son carnet suffit pour administrer et publier. L'admin doit donc avoir activé son carnet : la page le propose si ce n'est pas le cas.
2. **Plus de phrase de lecture ni d'empreinte à comparer.** Elles sont remplacées par un **code d'invitation**, à envoyer à l'équipe séparément du fichier. Il contient la clé de lecture et l'empreinte de la clé la plus haute non retirée de la chaîne de la rédaction. Côté iconographe, le parcours devient : **Relier… → choisir le fichier → coller le code**.
   - **Sécurité :** le fichier seul ne suffit pas, le code est un secret au même titre qu'une phrase, et l'empreinte est vérifiée par la machine, ce qui est plus sûr qu'une comparaison à l'œil.
   - **Empreinte :** elle reste visible pour qui veut vérifier, mais ne fait plus partie du parcours.
3. **Une page en sections, avec un menu en haut** : **Partage**, **Carnet**, **Contenu**, **Équipe**. Une seule section affichée à la fois.
4. **« Verrouiller » verrouille toute la page** : clé et carnet de la rédaction. C'est le même déverrouillage que le carnet personnel.
5. **Import depuis son carnet** : « Tout cocher » dans la liste, et une entrée directe « Tout mon carnet ». Les doublons sont repérés comme d'habitude.
6. **Retour à la version de la rédaction, côté iconographe** :
   - toute version personnelle propose **« Prendre la version de la rédaction »**, même sans mise à jour ;
   - l'indication « La rédaction a mis à jour cette fiche » devient plus visible et donne la date de la mise à jour.
7. **Trouver la page d'administration** :
   - une fois une clé créée, l'encart des Options montre un vrai bouton **« Administrer la rédaction »** ;
   - une entrée est ajoutée au clic droit sur l'icône, comme pour le carnet ;
   - « Je publie la configuration de ma rédaction… » ne sert qu'au premier départ.

## Le code d'invitation

- **Forme** : une ligne à coller, sur le modèle des codes de partage existants, par exemple `TabulaPix-redaction:1:<base64url>`. Le contenu est versionné :
  `{ v: 1, newsroom: { id, name }, fp, readKey }`
  - `fp` est l'empreinte de la clé la plus haute non retirée de la chaîne de la rédaction : en remontant les endossements depuis la clé de l'admin qui donne le code, sans passer par une clé retirée (la racine en pratique). La vérification ne fait que descendre la chaîne depuis cette clé : le code de n'importe quel admin ouvre les fichiers signés par tout admin endossé en dessous, et les admins d'une même chaîne donnent le même code. Jamais de confiance qui remonte : un endossement est signé par la clé du dessus, n'importe qui pourrait en fabriquer un au-dessus de la clé du code ;
  - `readKey` est la clé AES-256 de lecture du carnet de la rédaction, 32 octets bruts.
- **Pas de dérivation Argon2id** pour la clé de lecture : c'est une clé aléatoire, pas une phrase. L'enveloppe du carnet de la rédaction dans le fichier devient `{ v: 3, cipher: { iv }, data, keyId }`.
  - `keyId` est un court identifiant (8 octets) de la clé de lecture. Il permet de reconnaître qu'une invitation ne correspond plus au fichier.
  - Le format reste versionné.
- **Côté iconographe** :
  - le code est collé une seule fois ;
  - la clé de lecture est gardée dans les métadonnées chiffrées du carnet personnel (comme `meta.redaction` aujourd'hui) ;
  - l'empreinte devient la confiance de départ (elle remplace la confirmation à l'œil) ;
  - sans carnet activé, la configuration s'applique déjà, et la partie Carnet propose d'activer le carnet.
- **Côté admin** :
  - « Code d'invitation » est dans **Équipe**, avec **Copier** ;
  - il est rappelé dans le message « À transmettre à l'équipe » après publication ;
  - **« Changer le code d'invitation »** tire une nouvelle clé de lecture : la publication suivante l'utilise, et chaque poste doit coller le nouveau code (message clair : « Votre rédaction a changé son code d'invitation. Collez le nouveau code. »).
- **Ordre libre** : coller le code avant ou après le choix du fichier. Les deux étapes (code, fichier) acceptent les deux ordres.
- **Sans showOpenFilePicker** (Brave) : même chose avec l'import manuel.

## La page d'administration

**Bandeau** : « TabulaPix · Rédaction », « Verrouiller » à droite. Il verrouille toute la page ; déverrouillée, la page entière est accessible.

**Premier départ** : le choix actuel est gardé.
- **« Ma rédaction ne publie pas encore »** : nom de la rédaction, puis création de la clé (sans phrase), scellée avec le carnet. Si le carnet est désactivé ou verrouillé, la page le dit et propose de l'activer ou de le déverrouiller.
- **« Rejoindre les admins »** (la rédaction publie déjà) : la clé est créée, « Mon code d'admin » s'affiche, puis **Reprendre**.

**Menu en haut**, quatre sections :
- **Publication** (section ouverte par défaut) :
  - la ligne d'édition : version, date, changements à publier, **Publier…** ;
  - le résumé avant publication ;
  - après publication, « À transmettre à l'équipe » : fichier, comment relier, **code d'invitation** et Copier ;
  - en cas de conflit : « Reprendre cette version… ».
- **Carnet de la rédaction** :
  - collecter : code, .vcf ou export, **« Depuis mon carnet… »** avec Tout cocher, et **« Tout mon carnet »** ;
  - doublons ;
  - tableau (lieux multiples, ajout rapide).
- **Configuration** : les parties qui partiront, avec leurs comptes.
- **Équipe** :
  - sauvegarde de la clé (fichier chiffré par une phrase choisie au moment de sauvegarder, la seule phrase qui reste, et seulement pour ce fichier de secours) ;
  - code d'invitation, et « Changer le code d'invitation » ;
  - admins (mon code d'admin, ajouter, retirer) ;
  - empreinte pour qui veut vérifier ;
  - reprendre depuis le fichier publié.

**Le menu indique un état** : un point près de **Partage** quand il y a des changements à partager, et près de **Équipe** tant que les droits d'admin ne sont pas sauvegardés.

## Côté iconographe : version personnelle d'une fiche

- Toute fiche marquée « votre version » propose **« Prendre la version de la rédaction »**, avec confirmation : votre version est remplacée.
- Quand la rédaction a modifié la fiche après la copie (`rev` plus récente), la fiche l'indique de façon visible : « La rédaction a mis à jour cette fiche le JJ/MM · Comparer ».
  - La date est celle de la publication qui a apporté la nouvelle `rev`. Il faut donc garder, pour chaque fiche de la rédaction, la date de publication de sa dernière `rev`.

## Sécurité, ce qui change

- **Clé privée de l'admin** : sa sûreté devient celle du carnet personnel (Argon2id, même phrase). C'est acceptable : la même personne détient les deux, et c'est ce qui réduit le nombre de secrets.
- **Code d'invitation** : c'est le secret partagé de l'équipe, comme l'était la phrase de lecture. À envoyer séparément du fichier. Au départ d'une personne, « Changer le code d'invitation ».
- **Clé de lecture** : elle n'est plus dérivée d'une phrase. Elle ne craint donc plus les phrases faibles : c'est une clé aléatoire de 256 bits.
- **Vérification de l'empreinte par le code** : elle se fait avant toute confiance. Un fichier signé par une clé qui n'est ni celle du code ni endossée en dessous d'elle est refusé, comme aujourd'hui.
- **Fichier de sauvegarde de la clé** : il garde une phrase propre, demandée seulement au moment de sauvegarder ou de restaurer.

## Hors champ

- Les identifiants d'agences (deuxième étape inchangée).
- La synchronisation automatique des fiches des iconographes vers la rédaction.

## Laissé au constructeur

- Le nom et l'en-tête exacts du code d'invitation, dans la famille des codes existants.
- Le rendu du menu en sections : onglets du bandeau, dans le système de DESIGN.md. Il sera dessiné avec impeccable « shape » avant d'être codé.
- La reprise des tests existants qui supposaient une phrase d'admin et une phrase de lecture.

## Décisions complémentaires (Jérémie, 28 décembre)

1. **Carnet personnel de l'admin effacé ou remplacé** (« Effacer le carnet », configuration d'usine, import de configuration qui remplace le carnet) : avant de confirmer, la fenêtre ajoute « Votre clé de rédaction sera aussi effacée, ainsi que N fiches de la rédaction pas encore publiées. » avec **Sauvegarder la clé d'abord**. Rien n'est bloqué.
   - **Avec sauvegarde** : restaurer la clé, puis **Reprendre depuis le fichier publié**. Seules les modifications non publiées sont perdues ; l'équipe ne voit rien.
   - **Sans sauvegarde, avec un autre admin** : l'autre admin continue et rajoute une nouvelle clé.
   - **Sans sauvegarde, seul admin** : nouvelle clé. Si l'admin a encore le code d'invitation, il récupère la configuration et les fiches publiées depuis le fichier (lecture avec la clé de lecture, sans confiance de signature). Chaque poste devra se relier avec le nouveau code.
   - **Changer la phrase de son carnet** rechiffre tout, sans perte.
2. **Code collé sans carnet personnel activé ou déverrouillé** : la configuration s'applique, et la confiance (empreinte) est enregistrée comme d'habitude. La clé de lecture reste en mémoire du navigateur seulement (`chrome.storage.session`, effacée à la fermeture de Chrome), et TabulaPix propose aussitôt « Activer le carnet pour recevoir les fiches de la rédaction ».
   - **Plus tard**, à l'activation ou au déverrouillage du carnet, si la clé n'est plus en mémoire : « Collez le code d'invitation de votre rédaction pour recevoir ses fiches. »
   - **Code perdu** : l'admin redonne le même code, toujours affiché dans « Équipe ». Le code n'est pas à usage unique ; il ne change qu'avec « Changer le code d'invitation ».
3. **Fichier de sauvegarde de l'admin** : il contient la clé de signature **et** la clé de lecture, chiffrées par la phrase propre à ce fichier. Après restauration, l'admin peut publier, relire le carnet de la rédaction et redonner le même code d'invitation.
4. **Fiche liée (choix de conception)** : pour une fiche que l'iconographe avait déjà et qu'il a liée à celle de la rédaction, l'action s'appelle « Utiliser la fiche de la rédaction », et la confirmation dit que sa fiche et ses notes seront supprimées. Pour une copie modifiée, l'action s'appelle « Revenir à la version de la rédaction ». La version personnelle retient désormais si elle vient d'une copie ou d'une liaison (`origin.kind: "copy" | "link"` ; les anciennes valent « copy »).
5. **Rôle des clés, pour la documentation** :
   - la clé d'admin ne fait que signer (authenticité) ; sa moitié publique vérifie ;
   - la configuration publiée n'est pas chiffrée (lisible par qui a accès au lecteur, non modifiable sans casser la signature) ;
   - seul le carnet de la rédaction est chiffré, avec la clé de lecture du code d'invitation ;
   - aucune phrase n'est récupérable.

## Brief d'écrans (impeccable « shape », validé par Jérémie sur trois choix)

**Public et situation.**
- **L'admin de la rédaction** (souvent au service photo, pas forcément à sa tête) découvre la page une fois, puis y revient de temps en temps : ajouter des fiches, publier, inviter quelqu'un. C'est quelqu'un d'à l'aise avec l'outil, pas un ou une informaticienne.
- **L'iconographe** se relie une fois, en quelques secondes, à partir d'un message reçu.

**Résultat attendu.**
- **Côté admin :** en moins de cinq minutes la première fois, une rédaction publiée et un message prêt à envoyer à l'équipe.
- **Côté iconographe :** coller un code, choisir un fichier, c'est fait.
- **Partout :** aucun mot de cryptographie dans le parcours principal. Empreinte, clé de lecture et signature restent dans « Équipe » (volet « Vérification »), pour qui veut vérifier.

**Page d'administration.**
- **En-tête :** le bandeau habituel (filet épais, « TabulaPix · Rédaction », « Verrouiller » à droite, qui verrouille toute la page). Juste en dessous, une **ligne de rubriques** comme dans un journal : Publication · Carnet de la rédaction · Configuration · Clé et équipe. La rubrique ouverte est soulignée d'un trait d'encre ; un point discret signale ce qui demande une action (changements à publier, clé non sauvegardée). Une seule rubrique est affichée à la fois, et l'URL garde la rubrique (`#publication`…), pour qu'un rechargement y revienne.
- **Publication**, ouverte par défaut :
  - la ligne d'édition (« Version N publiée le … · K changements à publier · [Publier…] ») ;
  - tant que la mise en route n'est pas finie, une liste **Premiers pas** cochée au fil de l'eau : 1 Clé de la rédaction · 2 Choisir ce qui part · 3 Publier le fichier · 4 Inviter l'équipe · 5 Sauvegarder mes droits d'admin. Chaque ligne mène à sa rubrique ou à son action. La liste disparaît quand tout est fait ;
  - après publication, « À transmettre à l'équipe » : un message prêt à copier, avec le code d'invitation, le nom du fichier et comment se relier.
- **Carnet de la rédaction :**
  - « Collecter » regroupe : coller un code, importer des .vcf ou un export, **Depuis mon carnet…** (liste avec Tout cocher) et **Tout mon carnet** ;
  - puis les doublons, s'il y en a ;
  - puis le tableau (lieux multiples, ajout rapide).
- **Configuration :** les parties qui partiront, avec leurs comptes. Les parties vides sont décochées.
- **Équipe**, dans l'ordre d'utilité :
  - le code d'invitation (Copier, Changer le code d'invitation) ;
  - les admins (ajouter, retirer avec confirmation ; mon code d'admin seulement en attente d'ajout) ;
  - la sauvegarde des droits d'admin (avec son état) ;
  - reprendre depuis le fichier publié ;
  - l'empreinte pour vérification.

**Déverrouillage.** Page verrouillée : une seule boîte carrée à escalier, « Déverrouillez votre carnet pour administrer la rédaction », avec la phrase du carnet. Carnet désactivé : « Activez votre carnet de photographes » et le lien vers les Options.

**Premier départ.** Les deux choix restent (« Lancer le partage » / « Rejoindre les admins »), dans la même boîte carrée. Il n'y a plus de phrase d'admin à choisir.

**Côté iconographe**, dans l'encart des Options, une fois la case cochée :
1. **« Code d'invitation »** : un champ pour coller le code ; une fois reconnu, « ✓ Service photo — Exemple ».
2. **« Fichier de la rédaction »** : le nom attendu est rappelé, puis [Choisir le fichier…] (ou l'import sans le sélecteur, dans Brave).

Une fois relié, l'encart garde la ligne d'état, Vérifier maintenant et Délier, comme aujourd'hui.

**États à couvrir.**
- Page verrouillée ; carnet désactivé ; premier départ ; premiers pas en cours ; rien à publier ; changements à publier ; conflit de version ; clé non sauvegardée ; nouvel admin pas encore repris ; aucun doublon ou plusieurs ; carnet de la rédaction vide.
- Côté iconographe : code invalide ; code d'une autre rédaction que le fichier ; code changé par l'admin.

**Limites.**
- Système visuel de DESIGN.md (filets, coins pixel, boîtes carrées à escalier, rouge en simple touche), textes sobres et épicènes, FR et EN, clavier partout, thèmes clair et sombre.
- Ne pas toucher au popup en dehors de l'encart de la rédaction.
- Le tableau garde son fonctionnement actuel (lieux multiples, ajout rapide, Échap, suggestions obligatoires).

## Parcours guidé (Jérémie, 29 décembre)

Pour ne pas rebuter l'admin d'une rédaction, la première mise en route devient un parcours guidé, chaleureux et sobre, avec un vocabulaire juste.

- **Quand :** la première fois (aucune rédaction sur cet ordinateur, ou une clé créée par le guide et jamais publiée). Il remplace l'ancien premier départ et, pour une rédaction mise en route par lui, les Premiers pas. Ensuite, la page en quatre rubriques reste la vue de tous les jours.
- **Forme :** un écran à la fois, dans la boîte carrée à escalier. Au-dessus, l'avancement : « Rédaction · Contenu · Fichier · Équipe » (nouvel admin d'une rédaction qui publie déjà : « Votre nom · Votre code · Ensuite »). En bas, Retour et l'action de l'écran. Entrée fait avancer. L'écran est gardé : fermer la page et revenir y ramène.
- **Écrans :**
  1. **Accueil** : « Partagez vos agences et vos fiches avec votre équipe. », un petit dessin au trait (coins en pixels, un pixel rouge), deux choix : « Lancer le partage » (« Personne ne publie encore pour votre rédaction. ») / « Rejoindre les admins » (« Votre rédaction publie déjà : un admin vous ajoute. »), puis « Pour seulement recevoir la configuration : Options » (les Options dans TabulaPix). « Vous aviez déjà une rédaction ? Récupérer… » reste.
  2. **Rédaction** : nom de la rédaction et « Votre nom » (« Votre nom est visible par les autres admins seulement. »). Carnet désactivé, pas créé ou verrouillé : l'écran le dit d'abord et propose « Activer le carnet » (les Options dans TabulaPix), « Créer le carnet » ou la phrase du carnet. « Suivant » crée la clé.
  3. **Contenu** : les parties avec leurs comptes, « Importer mon carnet » ou « Plus tard », avec « Inclure mes notes » décochée (cochée : « Vos notes partent aussi : toute l'équipe les lira. »), et l'aperçu des Options d'un ou une iconographe reliée, dans l'ordre des cases, qui les suit (« Les réglages arrivent décochés : chacun choisit de les prendre. »). Les parties vides tiennent en une ligne (« Rien à partager : dossiers, sélections ») ; les agences comptent ce qui diffère des agences fournies par TabulaPix.
  4. **Fichier** : « Publier ouvre une fenêtre : enregistrez le fichier dans un dossier que toute l'équipe peut ouvrir. », « Où se trouve ce dossier (facultatif) » (« Écrit dans le message pour l'équipe. »), « Publier ». La fenêtre d'enregistrement s'ouvre dans le clic ; toutes les règles de publication restent.
  5. **Équipe** : « C'est partagé. Envoyez ce message à l'équipe. », le message, « Copier le message », puis « Dernière étape conseillée : sauvegarder vos droits d'admin », et « Terminer ».
- **Nouvel admin :** « Devenir admin » (son nom), puis « Envoyez ce code à l'admin de votre rédaction » avec « Copier », puis « En attente d'ajout » (l'admin ajoute le code et publie ; quand il ou elle prévient, « Choisir le fichier de la rédaction… »).
- **Sortie :** une fois la clé créée, « Quitter le guide » mène à la page en rubriques, où les Premiers pas prennent le relais. Le guide n'est pas terminé pour autant : il est mis en pause, avec son écran, le chemin, l'emplacement tapé (écran Fichier) et les noms tapés mais pas validés (écran Rédaction).
- **Reprise (30 décembre) :** sous la ligne d'édition, au-dessus des Premiers pas, un lien « Reprendre le guide » (EN « Resume the guide ») le rouvre au même écran. C'est là que l'on regarde après l'avoir quitté (le focus va au bouton Partager, juste au-dessus), sans boîte ni bandeau ; pour un nouvel admin en attente, sous son code. Il marche dans un nouvel onglet, après Verrouiller ou le carnet fermé, et un autre onglet ouvert suit. Il disparaît avec « Terminer » ou une récupération (`done`), quand les Premiers pas sont tous faits, quand les droits sont à reprendre ou retirés, et pour un nouvel admin qui a rejoint entre-temps. Une rédaction déjà partagée reprend à l'écran Équipe.
- **Côté iconographe :** « Relié à « … » ✓ » dans l'encart des Options ; le dialogue d'application s'intitule « Nouveautés de votre rédaction ».
- **Stockage :** `redactionGuide` (avant la clé : chemin et écran) et `redactionAdmin.guide` (écran ; en pause `{ step, paused: true, path, draft? }`, `draft` = noms tapés ; puis `{ done: true }`). Rien de secret.

## Partage à plusieurs admins (30 décembre, après la simulation)

Partager part de la dernière version de l'équipe, jamais seulement de mon ordinateur.

- **Reprendre la dernière version** applique sa configuration ici, par le même chemin que l'iconographe (`redactionPlan`, `redaction-apply.js`) : l'état personnel (cases, masqués, dossiers repliés) ne change pas, ce qui change ici est listé, chaque conflit a sa case (décochée : ma version reste et partira au prochain partage). Les réglages arrivent décochés ; non repris, ceux d'ici sont notés (`settingsMine`) et le partage garde ceux de l'équipe tant qu'ils ne sont pas modifiés ici. Même chose pour « Repartir du fichier » (liste d'abord, puis un second clic) et pour un nouvel admin qui rejoint.
- **Base** : `redactionAdmin.publishedConfig`, la dernière version partagée ou reprise d'ici (rien de secret). Première fois (pas de base) : un élément d'ici touché à la main qui diffère est un conflit, jamais remplacé en silence ; une agence ou un dossier tels que TabulaPix les fournit suivent la rédaction. La même règle vaut pour un iconographe qui se relie de nouveau.
- **Partager après un autre admin** : la version en place, vérifiée avec les clés connues d'ici, est reprise d'abord (clés, fiches, configuration), puis mes changements partent par-dessus. Sans conflit ni code à coller, d'elle-même ; sinon la boîte de reprise s'ouvre (« Reprendre et continuer »). Les changements de l'autre admin ne sont jamais retirés en silence.
- **Droits récupérés** (sauvegarde) : `needsTake` ; « Reprendre la dernière version… » est l'action principale, la ligne d'édition le dit, pas de Premiers pas.
- **Admin retiré** : « Vous n'êtes plus admin de « X » », plus de Partager ; recevoir dans les Options, ou « Redevenir admin… » (de nouveaux droits, à faire ajouter).
- **Premier partage** : un dossier est choisi (`showDirectoryPicker`), le fichier y est cherché par son nom avant d'être créé. Un fichier de ce nom déjà là n'est jamais remplacé : le sien, à reprendre ; un autre, un autre nom dans le même dossier.
- **Rappels qui restent** jusqu'à la copie du message pour l'équipe : nouveau code d'invitation (`newCode`), fichier déplacé (`fileMoved`). Le message dit alors ce que chaque personne déjà reliée doit refaire.

### Erreurs du fichier partagé : une cause, un message, une première action

| Cause | Admin (Partager) | Équipe (Options) |
|---|---|---|
| Dossier inaccessible (`offline`) | Réessayer · Choisir de nouveau le fichier | Réessayer |
| Fichier introuvable (`missing`) | Réessayer · Choisir de nouveau le fichier · Partager à un autre emplacement | Réessayer · Choisir de nouveau le fichier |
| Accès refusé par Chrome (`denied`) | Réessayer (puis Autoriser) · Choisir de nouveau le fichier | Autoriser de nouveau · Choisir de nouveau le fichier ; dit aussi à l'ouverture |
| Fichier perdu par le navigateur (`none`) | (Choisir le fichier existant, ou en créer un) | Choisir de nouveau le fichier (la liaison reste) |
| En cours d'enregistrement (`format`) | Réessayer · Choisir de nouveau le fichier · Autre emplacement | Réessayer |
| Pas un fichier de rédaction (`foreign`) | Choisir de nouveau le fichier · Autre emplacement | « Ce n'est pas le fichier de la rédaction » |
| Fichier d'une autre rédaction | Choisir de nouveau le fichier · Autre emplacement (jamais remplacé) | refusé |
| Plus admin | « Vous n'êtes plus admin de « X » » | — |

Jamais « Déliez » pour un problème de fichier. Le code d'invitation est cherché dans un message entier, entre guillemets, suivi d'un point ; un code d'admin, d'agences ou de fiches est nommé. Collé dans « Coller un code de partage », il passe dans l'encart de la rédaction. Le code et le fichier en cours restent en mémoire de session si la fenêtre se ferme. « Devenir admin… » sur un ordinateur relié ouvre « Rejoindre les admins de « X » ».

## Hésitations et détails (simulation de décembre 2026, troisième passe)

**Côté équipe (Options, fenêtre)**

- **Lecture** : le fichier est lu à chaque ouverture de la fenêtre ou des Options (accès local, aucun réseau) et n'est vérifié que si sa date de modification a changé (`redactionTrust.fileModified`), ou une fois par 24 h au plus. Un fichier qu'on n'atteint pas (dossier inaccessible, introuvable, lecture bloquée, descripteur perdu) se dit à l'ouverture au plus une fois par jour (`problemAt`) ; « Vérifier maintenant » le dit toujours.
- **« version N à appliquer »** a son bouton « Appliquer… », qui ouvre le dialogue habituel.
- **Deux fenêtres** : une version égale ou plus ancienne que celle appliquée entre-temps ailleurs se dit « ✓ À jour : version N. ». Le refus reste pour un fichier en place plus ancien que la version appliquée.
- **Code et fichier** : un fichier d'une autre rédaction que le code nomme les deux (« fichier de « X », code de « Y » ») et dit quoi faire ; un code de la même rédaction qui ne va plus avec le fichier dit d'en demander un à jour.
- **Réglages** : une ligne par réglage qui change ici, toujours avec ses valeurs (« Langue : français → English »), décochée ; jamais de ligne sans valeur. Un réglage non coché garde sa base d'avant : il sera proposé de nouveau.
- **Comptes** : une seule forme dans le dialogue, « + 3 · − 1 · 2 modifiées » (Fiches : « + 2 · dans votre carnet de photographes »).
- **Conflit gardé** : un conflit laissé décoché est noté (`redactionKept`, rien de secret). L'élément le dit ensuite, discrètement : « « A — mon nom » · Différent de la version de la rédaction · Comparer… » dans l'encart des Options, et « Différent de la version de la rédaction · Comparer… » dans l'éditeur de l'agence. Comparer… montre les champs qui diffèrent (le vôtre → celui de la rédaction) : « Prendre la version de la rédaction » l'applique par le même chemin qu'une version (l'état personnel reste), « Garder la mienne » le note. La ligne part quand l'élément redevient identique ou que la personne a choisi. Un conflit d'une partie décochée garde son texte, avec « cochez « Dossiers » pour choisir ».
- **Une chose à la fois** : pas d'invitation à activer le carnet pendant le dialogue (après Appliquer seulement) ; à l'étape du fichier, un seul message (« ✓ Fichier reçu. Collez maintenant le code »).
- **Carnet** : « La rédaction a d'autres informations » se ferme (×) et ne revient qu'avec une nouvelle révision de la fiche de la rédaction (`origin.quiet`, aussi posé par « Garder ma version »). Carnet ouvert ailleurs : « Les fiches sont dans votre carnet. »
- Configuration d'usine : « agences ajoutées : 4, dont 2 venues de la rédaction ». Délier, après une partie Carnet : les fiches de la rédaction restent dans le carnet (Réglages du carnet pour les retirer).

**Côté admin (page Rédaction)**

- **Dossier personnel** : au premier partage, un dossier dont le nom semble personnel (Téléchargements, Downloads, Bureau, Desktop, Documents, Images, Pictures ; seul le nom du dossier est connu) donne une ligne calme, « Ce dossier semble personnel : l'équipe n'y aura pas accès. », avec « Choisir un autre dossier » (principal) et « Continuer quand même ». Jamais bloquant.
- **Export** : « Les droits d'admin ne sont pas inclus : utilisez « Sauvegarder mes droits d'admin… ». » (lien vers la page, sauvegarde ouverte, `#sauvegarde`). Même adresse pour « Sauvegarder mes droits d'admin d'abord ».
- **Sauvegarde des droits** : elle scelle aussi l'empreinte de la clé d'ancrage du code d'invitation (`anchor`). Restaurée, cette empreinte va dans le carnet chiffré (`anchorFp`) et vérifie la première reprise : aucun second secret. Une sauvegarde ancienne (sans elle) dit pourquoi le code est demandé, avant le champ. La clé de lecture ne va jamais dans `chrome.storage.local`.
- **Changer le code** : un seul code à l'écran (Équipe et « À transmettre » prennent le nouveau) ; le résumé liste « Nouveau code d'invitation », compté comme dans la ligne d'édition. Un admin retiré sans nouveau code : le rappel revient dans le résumé.
- **Rejoindre par erreur** : « Votre nom » d'un nouvel admin a son Retour vers l'accueil ; « Lancer le partage » fait alors de la clé celle d'une nouvelle rédaction (sa clé de lecture tirée à ce moment).
- **Carnet** : depuis le guide, « Activer le carnet » l'active ici même (l'accès au serveur de cartes demandé dans le clic, comme la case des Options), puis le carnet se crée ici même (sa phrase, deux fois). L'onglet du carnet ouvert depuis la page (`carnet.html#redaction`) dit « Revenez à l'onglet Rédaction pour continuer », avec un bouton qui met cet onglet devant.
- **Partage ordinaire** : « ✓ Version N partagée. Rien à envoyer : l'équipe la reçoit d'elle-même. » ; « À transmettre à l'équipe » seulement au premier partage, après un nouveau code, un fichier déplacé ou téléchargé, ou tant que l'emplacement manque. Rien de nouveau : « Partager quand même ».
- **Détails** : Premiers pas a « Choisir ce qui part » (Contenu ouvert une fois) ; pas de « Reprendre la dernière version… » pour une rédaction créée ici et jamais partagée ; les noms tapés avant la clé restent au rechargement (`redactionGuide`) ; « Code de vérification » a sa ligne (à comparer avec celui affiché dans Équipe chez l'admin qui a partagé) ; le titre « Créez votre carnet de photographes » suit son texte ; « Retirer des admins » dans la confirmation ; la phrase de sauvegarde fausse dit que ce n'est pas celle du carnet.

## Deux phrases, et moins de texte (30 décembre, vague 5)

Décision de l'auteur : deux termes seulement, partout (FR et EN).

- **« votre phrase secrète »** (EN « your passphrase ») : le seul secret personnel, pour tout ce qui reste chez vous. Elle ouvre le carnet et la page Rédaction (« Votre phrase secrète », sans la ligne « La même phrase que votre carnet de photographes »). Elle scelle par défaut la **sauvegarde des droits d'admin** : « Utiliser votre phrase secrète » (coché) ou « Choisir une autre phrase » (deux fois, « Notez-la : elle sera demandée pour récupérer vos droits d'admin. »), comme l'export du carnet. Par défaut, la sauvegarde est scellée avec la clé du carnet ouvert (son sel et ses réglages Argon2id dans l'en-tête, `Carnet.sealKeep`) : elle s'ouvre avec la phrase secrète du moment de la sauvegarde (« Elle s'ouvrira avec votre phrase secrète actuelle. »). Récupérer demande « Phrase utilisée pour la sauvegarde » ; erreur : « Phrase incorrecte : celle choisie au moment de la sauvegarde. ». Les sauvegardes anciennes (phrase à part) s'ouvrent comme avant : même format, même lecture (`openCarnet`).
- **« phrase de partage »** (EN « sharing passphrase ») : ce qui protège un code ou un fichier envoyé à quelqu'un, à transmettre à part (codes chiffrés du carnet, fichiers partagés et exportés, leur import dans le carnet de la rédaction). L'export garde son choix : « Utiliser votre phrase secrète » (par défaut) ou « Choisir une autre phrase ».
- Rien d'autre ne change dans le chiffrement ; rien de secret dans `storage.local`.
- **Bruit textuel** : une ligne par écran qui dit ce qui se passe et quoi faire ; les parenthèses qui redisent et les phrases qui répètent les boutons sont retirées (« Un autre admin vous a retiré » ne liste plus les deux boutons placés dessous ; la comparaison du carnet ne redit plus le nom des boutons). Termes unifiés : « Hors du bureau ? Réessayez une fois sur le réseau. » pour tout fichier ou dossier inaccessible, côté admin et côté équipe ; « fichier nommé dans le message » ; « fichier de rédaction TabulaPix ».
- **Options** : pendant que « Nouveautés de votre rédaction » est ouvert, la ligne d'état ne répète plus « · Appliquer… ».

## Ne plus administrer sur cet ordinateur (2 janvier, vague 6)

Constat : un ordinateur d'admin ne pouvait jamais redevenir un simple poste relié. Les Options cachaient les étapes dès que `redactionAdmin` existait ; un admin retiré lisait « Recevoir dans les Options », mais les Options ne montraient que « Administrer la rédaction » (impasse, vérifiée par test) ; seule la configuration d'usine en sortait.

- **Où** : en bas de la rubrique Équipe, le lien « Ne plus administrer sur cet ordinateur… » (EN « Stop administering on this computer… »). Il ouvre une boîte de confirmation du même modèle que « Changer le code d'invitation… ». Il est caché pour un admin retiré (il a « Recevoir dans les Options »). Pour une rédaction jamais partagée et un nouvel admin en attente (rien à recevoir), le même lien devient « Abandonner cette rédaction… » / « Ne plus rejoindre les admins… » : la boîte dit que rien n'a été partagé (ou que le code d'admin n'a pas encore été ajouté), puis ce qui a été préparé ici est effacé (droits dans le carnet, redactionAdmin, guide) ; réglages, agences, fiches et liaison éventuelle ne changent pas ; la page revient à l'accueil avec « ✓ Rédaction « X » abandonnée. » ou « ✓ Vous ne rejoignez plus les admins. »
- **La boîte dit la situation en une ligne et ne bloque rien** : d'autres admins actifs, « Les autres admins continuent de partager. » ; seul admin sans sauvegarde, « Personne ne pourra plus partager de nouvelle version. Sauvegardez d'abord vos droits d'admin pour pouvoir revenir. », avec « Sauvegarder mes droits d'admin… » (ouvre la sauvegarde, plus haut) ; sauvegarde faite, « Vous pourrez redevenir admin avec votre sauvegarde. ». Boutons : « Ne plus administrer » (principal) et « Annuler ».
- **Le changement** (`switchToReceive`, redaction.js), sans code ni fichier à choisir :
  - le fichier partagé d'ici devient le fichier suivi (`RedactionFile.adoptWritten`, « write » → « read ») ; sans sélecteur, mode manuel, comme l'équipe ;
  - il est lu et vérifié avec la confiance que donnerait le code d'invitation de la rédaction (empreinte de la clé d'ancrage, `redactionPinnedTrust`) ; illisible, la confiance part des clés connues d'ici ;
  - `redactionTrust` : version appliquée = la dernière partagée ou reprise d'ici (`lastPublished`, ou une plus récente déjà appliquée comme poste relié) ; `redactionBase` = la configuration de cette version (celle du fichier, sinon `publishedConfig`) : rien « à appliquer », aucun conflit pour ce que cet ordinateur a partagé. Une version plus récente d'un autre admin reste « à appliquer », par le dialogue habituel ;
  - clé de lecture : celle du dernier fichier partagé (l'ancienne tant qu'un nouveau code n'est pas partagé), dans `chrome.storage.session` comme pour l'équipe ; la partie Carnet de la version appliquée est reprise tout de suite par `Carnet.applyRedaction` (le carnet garde alors la clé, chiffrée). Fichier illisible : `carnetLost`, la partie Carnet sera proposée seule à la prochaine lecture ;
  - puis `meta.admin` est retiré du carnet, et `redactionAdmin` (guide, premiers pas, rappels compris) et `redactionGuide` de `storage.local`.
  - Agences, dossiers, sélections, réglages et fiches personnelles ne changent pas. Rien n'est partagé : la clé reste dans la liste des admins du fichier, un autre admin pourra la retirer.
- **Fichier inaccessible** au moment du changement : le changement se fait ; les Options disent le problème avec leur action habituelle (« Réessayer », « Autoriser de nouveau », « Choisir de nouveau le fichier… »).
- **Après** : la page montre l'état d'un ordinateur relié (« Rejoindre les admins de « X » », « Autre rédaction… · Récupérer mes droits d'admin… ») avec « ✓ Cet ordinateur reçoit maintenant la configuration de « X ». » ; les Options, « ✓ Relié à « X » », « Vérifier maintenant », « Devenir admin… ». Le menu de l'icône ne dépend que de la case : il ne change pas.
- **Admin retiré** : « Recevoir dans les Options » fait le même changement, sans confirmation, puis ouvre les Options.
- **Revenir** : « Devenir admin… », puis « Récupérer mes droits d'admin… » (sauvegarde, puis Reprendre) ou « Rejoindre les admins de « X » » (un admin ajoute le nouveau code). Vérifié par test après le changement.

### Code collé dans « Coller un code de partage » selon l'état de l'ordinateur

Rien n'est porté ni ouvert hors du poste neuf ; le champ est toujours vidé.

| État | Code collé | Ligne |
|---|---|---|
| admin | invitation de sa rédaction | « C'est le code d'invitation de « X », à envoyer à l'équipe. Cet ordinateur l'administre déjà : rien à faire ici. » |
| admin | invitation d'une autre | « C'est le code d'invitation d'une autre rédaction. Cet ordinateur administre « X » : pour la recevoir, choisissez d'abord « Ne plus administrer sur cet ordinateur… » dans la page Rédaction. » (le texte entre guillemets ouvre Équipe) |
| admin retiré | invitation | « Cet ordinateur n'est plus admin de « X » : choisissez d'abord « Recevoir dans les Options » dans la page Rédaction. » (lien) |
| nouvel admin en attente | invitation | « C'est un code d'invitation. Cet ordinateur attend d'être ajouté aux admins : la page Rédaction le demandera ensuite. » |
| relié | la même rédaction | « Cet ordinateur reçoit déjà « X » : rien à faire ici. » |
| relié | une autre | « C'est le code d'invitation de « Y ». Cet ordinateur reçoit « X » : pour recevoir « Y », choisissez d'abord « Délier » dans « Configuration de la rédaction », plus bas. » |
| ni admin ni relié | invitation | porté dans « Configuration de la rédaction » (inchangé) |
| admin | son code d'admin | « C'est votre code d'admin, à envoyer à un admin de la rédaction : rien à faire ici. » |
| admin (qui peut ajouter) | code d'admin d'un autre | « C'est un code d'admin : il se colle dans Équipe › Ajouter un admin. » (lien) |
| autre | code d'admin | « C'est un code d'admin : il se colle dans la page Rédaction de l'admin (Équipe › Ajouter un admin), pas ici. » (inchangé) |
