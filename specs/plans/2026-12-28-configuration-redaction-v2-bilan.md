# Configuration de rédaction, deuxième passe : bilan de construction

Branche `claude/config-redaction`. Les 8 étapes sont faites et chacune a été relue. La relecture finale a été suivie d'une vague de corrections, puis d'une correction de sécurité, elle-même relue. La suite complète passe : 101/101.

## Décisions prises pendant la construction

Pour chaque décision : ce qui a été tranché, puis ce que cela coûte si c'est faux.

1. **Tests du carnet à l'étape 2** : le chemin de la phrase de lecture est retiré dès l'étape 2. Les tests de la page carnet sont adaptés provisoirement, puis réécrits à l'étape 5.
   *Coût :* aucun.
2. **Code et chaîne de clés** : le code d'invitation fait confiance à sa clé et aux clés qu'elle a validées.
   *Coût :* aucun.
3. **Garder le carnet déverrouillé pendant l'administration**, ce qui a demandé trois retouches :
   - un changement venu d'un autre onglet ne vide plus la clé de session ;
   - la clé de session reste tant qu'un onglet carnet ou rédaction est ouvert ;
   - `popup.html#settings` ouvre les Options.

   *Coût :* aucun.
4. **Message à l'équipe** : il contient le code et le *nom* du fichier, jamais le fichier lui-même.
   *Coût :* aucun.
5. **Après une publication**, le bloc « À transmettre à l'équipe » s'affiche avant les Premiers pas.
   *Coût :* aucun.
6. **Clé de lecture côté iconographe** : le popup ne peut pas joindre le carnet, donc la clé reste en mémoire du navigateur jusqu'à la première application de la partie Carnet. Elle est ensuite rangée dans le carnet chiffré.
   *Coût :* si Chrome est fermé avant cette première application, le code est redemandé une fois.
7. **Ancien code et fichier** :
   - l'étape 2 donne une indication générale sur le fichier, car le code ne contient pas de nom de fichier ;
   - un ancien code permet encore de se relier, et le carnet demande ensuite le nouveau.

   *Coût :* un collage de plus.
8. **Textes publics** : toutes les précisions de la relecture de la documentation sont intégrées.
   *Coût :* aucun.
9. **Retirée.** J'avais d'abord demandé que la confiance remonte la chaîne. Ce n'était pas sûr : un faussaire pouvait « valider » la clé du code. L'agent l'a démontré par un test et la règle a été annulée.
10. **« Changer le code d'invitation »** compte comme un changement à publier. Le nouveau code ne vaut qu'après la prochaine publication (« Publiez, puis envoyez le nouveau code »).
    *Coût :* aucun.
11. **Clé de lecture d'un nouvel admin** : il l'apprend de la rédaction, il ne l'invente jamais. Tant qu'il ne l'a pas apprise, son code et le carnet de la rédaction restent cachés, et une reprise lui demande le code.
    *Coût :* une étape de plus pour le nouvel admin.
12. **Reprise par un admin qui a déjà publié** : il vérifie avec les clés qu'il connaît déjà.
    *Coût :* aucun.
13. **Empreinte portée par le code** : celle de la clé la plus haute, non retirée, de la chaîne de la rédaction. En pratique, tous les admins donnent le même code, et il marche quel que soit l'admin qui a publié.
    *Coût :* le code change si une clé du chemin est retirée.
14. **Sécurité, première reprise** (nouvel admin, ou clé restaurée sur un nouvel ordinateur) :
    - elle exige le code d'invitation et vérifie le fichier avec lui ;
    - seules les clés vérifiées sont retenues ;
    - un retrait pas encore publié ne déplace pas l'empreinte du code.

    *Coût :* toute première reprise demande le code.

## Petits points notés, non corrigés

- **Étape 1** :
  - l'identifiant de clé et l'iv ne sont pas liés au chiffrement (seul le message d'erreur pourrait changer) ;
  - pas de contrôle de longueur de la clé au scellement ;
  - pas de limite de taille au collage du code ;
  - version « 01 » acceptée.
- **Étape 2** : tests de forme des données d'admin peu nombreux.
- **Étape 3** :
  - écrasement théorique des secrets d'admin ;
  - pas de test de verrouillage pendant une publication en cours ;
  - un onglet admin garde la clé de session.
- **Étape 4** :
  - « Publier le fichier » coché après « Repartir » ;
  - une vérification qui affirme `true` ;
  - erreurs de page non vérifiées dans un test ;
  - lien de l'étape 3 actif pendant la publication ;
  - historique du navigateur incohérent entre rubriques ;
  - pas de test de la vue du nouvel admin.
- **Étape 5** :
  - clé de session écrite avant la confiance ;
  - un descripteur d'une autre fenêtre peut être oublié ;
  - code corrigé ignoré pendant un traitement ;
  - fichier refusé gardé jusqu'à Annuler ;
  - tests chronométrés.
- **Étape 6** :
  - ligne d'annulation qui survit à une relecture ;
  - formulaire fermé qui perd la saisie (c'est annoncé) ;
  - enregistrement en concurrence avec une relecture ;
  - tests multi-onglets peu stricts.
- **Étape 7** :
  - avertissement affiché alors que la clé est déjà perdue ;
  - logique d'apparition de l'admin dupliquée.
- **Relecture finale** :
  - un retrait gardé avec un champ `revoking` venu du fichier ;
  - comparaison d'horloges entre admins pour dire si un retrait est publié.

## Limites connues, inhérentes au modèle

- Un poste qui se relie pour la première fois ne peut pas connaître un retrait qu'un fichier forgé par un admin retiré omettrait. Les postes déjà reliés, eux, gardent la mémoire des retraits. C'est déjà le cas dans la première passe.
- La configuration publiée n'est pas chiffrée : elle est lisible par qui a accès au lecteur, mais elle n'est pas modifiable sans casser la signature.
