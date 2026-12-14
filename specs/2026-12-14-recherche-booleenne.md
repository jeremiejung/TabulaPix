# Recherche booléenne — conception courte

## Intention

Certaines agences comprennent les recherches booléennes (`AND`, `OR`, `NOT`, parenthèses), d'autres non. Par défaut, TabulaPix envoie la recherche telle quelle à toutes les agences. On ajoute un réglage par agence, « ne comprend pas le booléen ». Pour ces agences, la recherche est simplifiée avant l'envoi, sans que l'utilisateur ait à écrire deux recherches.

## Comportement

- **Par défaut**, rien ne change : la recherche part telle quelle, booléen compris.
- **Pour une agence marquée** « ne comprend pas le booléen », la recherche est nettoyée (approche A) :
  - les opérateurs `AND`, `OR`, `NOT`, `NEAR` (et `NEAR/n`), leurs équivalents français `ET`, `OU`, `SAUF` et les parenthèses sont retirés, mais seulement en majuscules et hors guillemets ; « or », « ou », « not » dans une phrase ne comptent pas (`SAUF` est un choix de Claude, par symétrie avec `NOT`) ;
  - les jokers `*` et `?` sont retirés des mots (`pollu*` donne `pollu`) ;
  - un terme précédé de `NOT` ou `SAUF` disparaît avec lui (le terme est un mot, une expression entre guillemets ou un groupe entre parenthèses) ; le garder inverserait le sens ;
  - tous les autres mots restent, ainsi que les expressions entre guillemets (choix de Claude : les guillemets sont bien plus souvent compris que le booléen) ;
  - exemple : `"mer baltique" AND (munition OR pollution)` donne `"mer baltique" munition pollution` ;
  - le nettoyage vaut partout où la recherche part vers l'agence : adresse de recherche, champ rempli sur le site, recherche dans l'article Sirius ;
  - il se combine avec « sans accents » : le booléen est d'abord retiré, puis les accents.
- **Une recherche sans booléen** n'est jamais modifiée.
- **Indication dans la popup** : quand la recherche contient du booléen et qu'au moins une agence cochée ne le comprend pas, une ligne discrète sous le champ dit « Booléen simplifié pour N agence(s) ». Le nom des agences concernées apparaît au survol et est lu par les lecteurs d'écran.

## Réglage

- Dans la fiche agence, section « Détails techniques », une case à côté de « sans accents » : « Ne comprend pas la recherche booléenne (AND, OR, NOT, parenthèses) ». Une aide courte donne l'exemple ci-dessus. Le réglage vaut dans les deux modes de recherche, adresse et champ rempli.
- Il suit le même chemin que « sans accents » : stocké sur l'agence (`noBool: true`), exporté, transmis dans les codes de partage, et pour une agence fournie, seul l'écart avec l'original est gardé.
- Agences fournies : celles qui ne comprennent pas le booléen sont marquées d'office. Jérémie fournit la liste.

## Site

Dans la démo en boucle, au troisième exemple, un ou deux onglets montrent la recherche simplifiée.

## Approches envisagées

- **A. Retirer les opérateurs, garder tous les mots** : retenue. Un moteur qui ignore le booléen traite le plus souvent les mots en OU, donc garder tous les mots donne le plus de chances de trouver.
- **B. Garder la première branche de chaque OR** : écartée, elle perd des termes sans le dire.
- **C. Garder seulement la partie obligatoire** : écartée, elle convient mal aux moteurs qui traitent les mots en OU.

## Hors champ

Le `-mot` d'exclusion et une recherche séparée par branche OR.

## Laissé au constructeur

L'emplacement exact de la ligne d'indication dans la popup, la formulation finale des textes FR/EN et les tests (unitaires sur le nettoyage, et de bout en bout sur les deux modes de recherche).
