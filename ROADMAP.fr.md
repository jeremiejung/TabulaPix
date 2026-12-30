# Idées pour TabulaPix

*[English](ROADMAP.md) · **Français***

Pistes envisagées pour de futures versions, avec ce qui a déjà été décidé. Rien n'est encore programmé.

---

## 1. Coffre chiffré des identifiants d'agence (facultatif)

**Besoin.** Dans beaucoup de services photo, les identifiants des comptes d'agence (souvent partagés) circulent **en clair** dans un tableur ou un document du Drive, accessible à tout le service. Un coffre chiffré dans TabulaPix serait un vrai progrès, à condition de régler aussi le **partage** au sein de l'équipe.

**Première version envisagée (sans connexion automatique).**
- Dans le crayon d'une agence, une section facultative **Identifiants** (identifiant, mot de passe).
- Dans la liste : **Copier l'identifiant** / **Copier le mot de passe** ; le presse-papiers est vidé au bout de 30 secondes. Aucun remplissage de page dans un premier temps.
- **Chiffrement** : AES-GCM (WebCrypto, intégré à Chrome), clé dérivée d'une **phrase secrète** avec Argon2id (comme le carnet de photographes) et un sel aléatoire. Seul le texte chiffré est enregistré ; la phrase secrète ne l'est jamais.
- **Déverrouillage** une fois par session, verrouillage automatique (ex. 15 minutes, ou à la fermeture de Chrome).
- **Coffre d'équipe** (deuxième étape de la configuration de la rédaction) : le partage passera par la liaison du fichier de la rédaction. Les identifiants ne vont pas dans ce fichier mais dans un **coffre de la rédaction** séparé, signé par la même clé et relié de la même façon (une liaison, deux fichiers), **toujours chiffré** avec une phrase secrète d'équipe, transmise à part (jamais avec le fichier). Le fichier de configuration habituel ne contient jamais d'identifiants.
- Aucune autorisation supplémentaire, rien ne part sur le réseau.

**Limites à annoncer clairement.**
- Phrase secrète oubliée : coffre illisible, sans récupération possible.
- Quiconque a le fichier **et** la phrase a tous les accès (comme le tableur aujourd'hui — mais le fichier seul ne suffit plus). Au départ d'un membre de l'équipe : changer la phrase et les mots de passe.
- TabulaPix n'est pas audité comme un gestionnaire de mots de passe professionnel.

**À prévoir.**
- Déclarer au Chrome Web Store la gestion d'« informations d'authentification » ; adapter la fiche (« aucun mot de passe enregistré **en clair**, ni transmis ») et la politique de confidentialité.
- Audit de sécurité spécifique avant publication ; version dédiée.

**Alternative éprouvée à mentionner aux utilisateurs.** KeePassXC (gratuit, audité) avec un fichier `.kdbx` sur le Drive du service : même principe, si la rédaction accepte d'installer un logiciel.

---

## 2. Recherche booléenne selon l'agence

**Besoin.** Certaines agences comprennent les recherches booléennes (`AND`, `OR`, `NOT`, parenthèses…), d'autres non. Aujourd'hui, la recherche part telle quelle partout.

**Envisagé** (conception détaillée : [specs/2026-12-14-recherche-booleenne.md](specs/2026-12-14-recherche-booleenne.md)).
- Par défaut, rien ne change.
- Une case par agence, « ne comprend pas la recherche booléenne », dans les détails techniques.
- Pour ces agences, la recherche est nettoyée : opérateurs (`AND`, `OR`, `NOT`, `NEAR`, `ET`, `OU`, `SAUF`, en majuscules et hors guillemets), parenthèses et jokers (`*`, `?`) sont retirés ; un terme précédé de `NOT` disparaît avec lui ; les autres mots et les expressions entre guillemets restent. Exemple : `"mer baltique" AND (munition OR pollution)` donne `"mer baltique" munition pollution`.
- Dans la popup, une ligne discrète « Booléen simplifié pour N agences ».

**À faire avant.** Tester les agences fournies (recherches `Macron`, `Macron AND Paris`, `Macron NOT Paris`, `Macron AND (Paris OR Bruxelles)`, `manifest*`) pour marquer d'office celles qui ne comprennent pas le booléen.
