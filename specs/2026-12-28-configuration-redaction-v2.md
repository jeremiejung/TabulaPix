# Configuration de rédaction, deuxième passe : un seul secret, une page en sections

Branche : `claude/config-redaction`. Ce document complète `specs/2026-12-28-configuration-redaction.md` et remplace ses passages sur la phrase d'admin, la phrase de lecture et la confirmation de l'empreinte. Rien n'est encore publié : aucune migration n'est nécessaire.

## Intention

Après les premiers essais de Jérémie, tout fonctionne, mais un chef ou une cheffe photo qui découvre l'outil s'y perd. Les principales difficultés :

- **Trop de secrets à retenir** : la phrase de son carnet, la phrase d'admin, la phrase de lecture et l'empreinte.
- **Une page d'administration qui montre tout à la fois.**
- **Un bouton « Verrouiller » en haut de page** qui ne verrouille qu'une section au milieu.
- **Une page d'administration difficile à retrouver.**
- **Un import depuis son propre carnet trop lent.**
- **Pas de retour simple à la version de la rédaction** d'une fiche, côté iconographe.

But : la technique devient transparente. Chaque personne a **un seul secret, la phrase de son propre carnet**, et l'équipe reçoit **un code d'invitation à coller une fois**.

## Décidé avec Jérémie

1. **Plus de phrase d'admin.** La clé de signature et le carnet de la rédaction sont scellés avec la clé du carnet personnel de l'admin. Déverrouiller son carnet suffit pour administrer et publier. L'admin doit donc avoir activé son carnet : la page le propose si ce n'est pas le cas.
2. **Plus de phrase de lecture ni d'empreinte à comparer.** Elles sont remplacées par un **code d'invitation**, à envoyer à l'équipe séparément du fichier. Il contient la clé de lecture et l'empreinte de la clé qui signe. Côté iconographe, le parcours devient : **Relier… → choisir le fichier → coller le code**.
   - **Sécurité :** le fichier seul ne suffit pas, le code est un secret au même titre qu'une phrase, et l'empreinte est vérifiée par la machine, ce qui est plus sûr qu'une comparaison à l'œil.
   - **Empreinte :** elle reste visible pour qui veut vérifier, mais ne fait plus partie du parcours.
3. **Une page en sections, avec un menu en haut** : **Publication**, **Carnet de la rédaction**, **Configuration**, **Clé et équipe**. Une seule section affichée à la fois.
4. **« Verrouiller » verrouille toute la page** : clé et carnet de la rédaction. C'est le même déverrouillage que le carnet personnel.
5. **Import depuis son carnet** : « Tout sélectionner » dans la liste, et un bouton direct « Importer tout mon carnet ». Les doublons sont repérés comme d'habitude.
6. **Retour à la version de la rédaction, côté iconographe** :
   - toute version personnelle propose **« Revenir à la version de la rédaction »**, même sans mise à jour ;
   - l'indication « La rédaction a mis à jour cette fiche » devient plus visible et donne la date de la mise à jour.
7. **Trouver la page d'administration** :
   - une fois une clé créée, l'encart des Options montre un vrai bouton **« Administrer la rédaction »** ;
   - une entrée est ajoutée au clic droit sur l'icône, comme pour le carnet ;
   - « Je publie la configuration de ma rédaction… » ne sert qu'au premier départ.

## Le code d'invitation

- **Forme** : une ligne à coller, sur le modèle des codes de partage existants, par exemple `TabulaPix-redaction:1:<base64url>`. Le contenu est versionné :
  `{ v: 1, newsroom: { id, name }, fp, readKey }`
  - `fp` est l'empreinte de la clé qui signe ;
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
  - « Code d'invitation » est dans **Clé et équipe**, avec **Copier** ;
  - il est rappelé dans le message « À transmettre à l'équipe » après publication ;
  - **« Changer le code d'invitation »** tire une nouvelle clé de lecture : la publication suivante l'utilise, et chaque poste doit coller le nouveau code (message clair : « Votre rédaction a changé son code d'invitation. Collez le nouveau code. »).
- **Ordre libre** : coller le code avant ou après le choix du fichier. Le bouton **Relier…** accepte les deux ordres.
- **Sans showOpenFilePicker** (Brave) : même chose avec l'import manuel.

## La page d'administration

**Bandeau** : « TabulaPix · Rédaction », « Verrouiller » à droite. Il verrouille toute la page ; déverrouillée, la page entière est accessible.

**Premier départ** : le choix actuel est gardé.
- **« Ma rédaction ne publie pas encore »** : nom de la rédaction, puis création de la clé (sans phrase), scellée avec le carnet. Si le carnet est désactivé ou verrouillé, la page le dit et propose de l'activer ou de le déverrouiller.
- **« Je rejoins une rédaction qui publie déjà »** : la clé est créée, « Mon code d'admin » s'affiche, puis **Reprendre**.

**Menu en haut**, quatre sections :
- **Publication** (section ouverte par défaut) :
  - la ligne d'édition : version, date, changements à publier, **Publier…** ;
  - le résumé avant publication ;
  - après publication, « À transmettre à l'équipe » : fichier, comment relier, **code d'invitation** et Copier ;
  - en cas de conflit : « Reprendre cette version… ».
- **Carnet de la rédaction** :
  - collecter : code, .vcf ou export, **« Importer depuis mon carnet »** avec Tout sélectionner, et **« Importer tout mon carnet »** ;
  - doublons ;
  - tableau (lieux multiples, ajout rapide).
- **Configuration** : les parties qui partiront, avec leurs comptes.
- **Clé et équipe** :
  - sauvegarde de la clé (fichier chiffré par une phrase choisie au moment de sauvegarder, la seule phrase qui reste, et seulement pour ce fichier de secours) ;
  - code d'invitation, et « Changer le code d'invitation » ;
  - admins (mon code d'admin, ajouter, retirer) ;
  - empreinte pour qui veut vérifier ;
  - reprendre depuis le fichier publié.

**Le menu indique un état** : un point près de **Publication** quand il y a des changements à publier, et près de **Clé et équipe** tant que la clé n'est pas sauvegardée.

## Côté iconographe : version personnelle d'une fiche

- Toute fiche marquée « votre version » propose **« Revenir à la version de la rédaction »**, avec confirmation : votre version est remplacée.
- Quand la rédaction a modifié la fiche après la copie (`rev` plus récente), la fiche l'indique de façon visible : « La rédaction a mis à jour cette fiche le JJ/MM · Comparer ».
  - La date est celle de la publication qui a apporté la nouvelle `rev`. Il faut donc garder, pour chaque fiche de la rédaction, la date de publication de sa dernière `rev`.

## Sécurité, ce qui change

- **Clé privée de l'admin** : sa sûreté devient celle du carnet personnel (Argon2id, même phrase). C'est acceptable : la même personne détient les deux, et c'est ce qui réduit le nombre de secrets.
- **Code d'invitation** : c'est le secret partagé de l'équipe, comme l'était la phrase de lecture. À envoyer séparément du fichier. Au départ d'une personne, « Changer le code d'invitation ».
- **Clé de lecture** : elle n'est plus dérivée d'une phrase. Elle ne craint donc plus les phrases faibles : c'est une clé aléatoire de 256 bits.
- **Vérification de l'empreinte par le code** : elle se fait avant toute confiance. Un fichier signé par une clé qui n'est ni celle du code ni dans sa chaîne est refusé, comme aujourd'hui.
- **Fichier de sauvegarde de la clé** : il garde une phrase propre, demandée seulement au moment de sauvegarder ou de restaurer.

## Hors champ

- Les identifiants d'agences (deuxième étape inchangée).
- La synchronisation automatique des fiches des iconographes vers la rédaction.

## Laissé au constructeur

- Le nom et l'en-tête exacts du code d'invitation, dans la famille des codes existants.
- Le rendu du menu en sections : onglets du bandeau, dans le système de DESIGN.md. Il sera dessiné avec impeccable « shape » avant d'être codé.
- La reprise des tests existants qui supposaient une phrase d'admin et une phrase de lecture.
