# Configuration de rédaction — bilan de construction

Branche `claude/config-redaction`. Les 10 étapes du plan sont faites. Chaque étape a été relue par un agent indépendant, puis toute la branche a été relue une dernière fois. La suite complète passe : 98/98.

## Décisions prises pendant la construction

Elles complètent le document de conception. Pour chacune : ce qui a été décidé, puis ce que cela coûte si c'est faux.

1. **`redaction.html`** est créé à l'étape 8 seulement.
   *Coût :* aucun.
2. **Correspondance des doublons** : une seule fonction, `carnetSamePerson` (e-mail, téléphone normalisé, ou prénom et nom), sert côté iconographe et côté admin.
   *Coût :* une petite reprise si l'admin a besoin d'une autre règle.
3. **Fichier refusé** (même version, plus ancienne, ou autre rédaction) : la liste de confiance n'est pas mise à jour. Chaque publication augmente la version, donc un changement de clé arrive toujours avec une nouvelle version.
   *Coût :* une nouvelle liaison si un admin republiait un jour la même version avec une nouvelle clé.
4. **« Masqué » et « replié »** restent personnels, comme les cases cochées : une mise à jour n'y touche jamais.
   *Coût :* la rédaction ne peut pas masquer une agence pour tout le monde. Elle peut seulement la retirer.
5. **Agence de la rédaction déjà ajoutée par l'iconographe** (même site) : pas de doublon, à la première liaison comme ensuite.
   *Coût :* faible.
6. **Ligne d'explication sous la case décochée des Options** : elle est gardée, comme pour le carnet.
   *Coût :* 73 px de hauteur dans les Options.
7. **Lecteur absent ou fichier tronqué** : rien n'est écrit, et la lecture est retentée en silence à l'ouverture suivante.
   *Coût :* une lecture locale ratée à chaque ouverture tant que le lecteur est absent.
8. **Marqueur en clair** `redaction: true` sur le carnet stocké (jamais exporté). Il ne dit rien de plus que la liaison elle-même.
   *Coût :* aucun.
9. **Export de configuration « garder la phrase du carnet »** : il est refusé quand le carnet est verrouillé et contient des fiches de la rédaction.
   *Coût :* il faut déverrouiller d'abord.
10. **Import de configuration qui remplace le carnet** : les fiches de la rédaction sont reproposées à la vérification suivante.
    *Coût :* la phrase de lecture est redemandée.
11. **Version de la rédaction reçue pendant que le carnet est ouvert** : elle est appliquée tout de suite.
    *Coût :* aucun.
12. **Fiches de la rédaction déjà appliquées** : elles gardent leurs badges même si la case des Options est décochée (Délier garde ce qui a été appliqué).
    *Coût :* aucun.
13. **Première publication** : l'emplacement et l'autorisation d'écrire sont demandés dans le clic, avant le calcul de la clé (sinon Chrome peut bloquer la fenêtre).
    *Coût :* aucun.
14. **Sans accès au fichier (Brave)** : l'admin choisit le fichier publié pour la vérification, ou passe explicitement cette étape.
    *Coût :* une étape de plus.
15. **Fichier en place** : sa forme est lue, pas sa signature, pour la vérification avant écriture. En cas de doute, la publication s'arrête.
    *Coût :* un faux fichier de version élevée bloquerait la publication sans rien abîmer.
16. **Fichier en place illisible** : il est refusé, rien n'est écrit.
    *Coût :* l'admin doit publier ailleurs si le fichier est corrompu.
17. **Emplacement inconnu** : on ne passe jamais par « Enregistrer sous » d'abord, car Chrome vide le fichier choisi. L'admin choisit le fichier publié, qui est vérifié puis réécrit. « Enregistrer sous » ne sert qu'après « Première publication ».
    *Coût :* une étape de plus pour l'admin.
18. **Reprise par un admin** : elle fait confiance à la chaîne du fichier choisi, après confirmation du nom, de l'empreinte de la clé qui signe et de la version.
    *Coût :* un adjoint pourrait reprendre un fichier piégé, mais les postes refuseraient ses publications.
19. **Lecteurs des codes et des .vcf** : ils sont déplacés sans changement dans `carnet-read.js`, pour les réutiliser sur la page admin.
    *Coût :* aucun.
20. **Reprise par un admin, changements d'admins non publiés** : les ajouts et les révocations de ce poste sont gardés.
    *Coût :* aucun.
21. **Politique de confidentialité** : tous les points d'exactitude relevés sont corrigés.
    *Coût :* aucun.
22. **Agence personnelle reconnue comme celle de la rédaction, avec des champs différents** : la version de l'iconographe reste, et un conflit décoché est proposé.
    *Coût :* une ligne de conflit de plus.
23. **Reprise par un admin, fiches locales absentes du fichier** : elles sont gardées seulement si elles ont été modifiées après la dernière publication de ce poste. Sinon, une fiche supprimée par un autre admin reviendrait.
    *Coût :* aucun en pratique.
24. **Agence fournie par TabulaPix reconnue par le site** : elle suit toujours la rédaction.
    *Coût :* une copie personnelle d'une agence fournie est remplacée.
25. **Avertissement de « Reprendre celle de la rédaction »** : il est toujours affiché.
    *Coût :* un texte un peu prudent.
26. **Carnet de la rédaction en attente** : il est abandonné seulement si la liaison actuelle concerne une autre rédaction.
    *Coût :* faible.

## Point laissé ouvert

**Import ordinaire d'un fichier de rédaction sur un poste déjà relié mais dont la case est décochée.** Le dialogue s'ouvre puis disparaît aussitôt, et l'import ne fait rien (`popup-redaction.js` vers la ligne 543). Le cas est rare.
*Correction proposée :* quand une liaison existe, l'import ordinaire recoche la case, comme avant.

## Petits points notés, non corrigés

- **Étape 1** :
  - les champs d'en-tête non signés (à documenter comme de simples indications) ;
  - pas de limite au nombre de clés d'un fichier.
- **Étape 2** : messages peu précis quand une écriture échoue, et pas de test d'écriture ratée.
- **Étape 3** :
  - un test de renommage de dossier trop faible ;
  - des valeurs indéfinies copiées par la fusion des réglages.
- **Étape 4** :
  - descripteur de fichier gardé sans confiance quand la confirmation est fermée autrement ;
  - texte « Déliez, puis reliez-vous » ;
  - texte de repli du titre ;
  - confiance écrasée depuis une autre fenêtre ;
  - un test incomplet.
- **Étape 5** :
  - lectures automatique et manuelle qui peuvent se chevaucher ;
  - badges « nouveau » non renommés ;
  - message affiché dans l'ancienne langue après un changement de langue ;
  - test « introuvable » incomplet ;
  - espace en trop dans un libellé de test.
- **Étape 6** :
  - cas limite « À jour » quand le carnet a été perdu ;
  - version re-signée sous le même numéro acceptée dans ce cas ;
  - vérification de clé de session dupliquée ;
  - code de nettoyage dupliqué ;
  - export impossible avec le verrouillage « à la fermeture de l'onglet » ;
  - sélection vide sans message ;
  - lien sur une fiche déjà liée ;
  - attentes fixes dans un test.
- **Étape 7** :
  - attente invalide laissée en stockage ;
  - copie de « Modifier » qui survit à un verrouillage ;
  - versions arrivant en même temps ignorées ;
  - fenêtres qui peuvent se superposer ;
  - « Plus tard » cliquable pendant la vérification ;
  - différences d'apparence identique dans la liste des liens ;
  - quelques tests manquants.
- **Étape 8** :
  - descripteur gardé si la signature échoue ;
  - libellé « Admin » d'une clé restaurée ;
  - erreurs de page non vérifiées dans un test ;
  - descripteur gardé après Annuler ;
  - message « emplacement perdu » qui en remplace un autre.
- **Étape 9** :
  - reprise qui pourrait se vérifier avec la chaîne locale ;
  - réécriture après publication sans contrôle de fraîcheur ;
  - carnet ouvert par la publication ;
  - fichiers illisibles non signalés parmi des fichiers valides ;
  - « Supprimer la sélection » sans confirmation ;
  - fichier `redaction.js` volumineux ;
  - libellé de révocation après reprise.
- **Étape 10** : une exception à la phrase sur les nouvelles tentatives.
- **Relecture finale** : une modification locale de même révision qu'un autre admin est perdue à la reprise, et l'heure de coupure vient de l'horloge d'un autre ordinateur.
- **Tests sensibles au temps** (déjà présents avant ce chantier) : `carnet-share`, `selections`.
