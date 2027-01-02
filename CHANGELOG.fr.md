# Journal des versions

*[English](CHANGELOG.md) · **Français***

Les versions publiées sur le [Chrome Web Store](https://chromewebstore.google.com/detail/gdggcpmgjoaobfjlnbfmgfnjfgodgikp) sont signalées. Le numéro de version ne change qu'à un envoi au store (voir « Numéros de version » dans [DEVELOPMENT.fr.md](DEVELOPMENT.fr.md)).

## [Non publié]

- Nouvelle **configuration de la rédaction**, facultative et désactivée par défaut (à cocher dans les Options, section « Sauvegarde et partage »). TabulaPix se relie à un fichier signé que votre rédaction partage dans un dossier partagé (ou l'importe à la main, dans Brave par défaut) avec un code d'invitation collé une fois, puis propose les nouvelles versions ; vous choisissez ce que vous appliquez (agences, dossiers, sélections, réglages, carnet de photographes de la rédaction), et vos propres changements sont gardés. La page **Rédaction**, ouverte avec la phrase secrète de son carnet de photographes, permet à un admin, guidé en quatre étapes, de créer ses droits d'admin, de rassembler les fiches de la rédaction et de tout partager avec l'équipe ; un ou une iconographe déjà reliée peut devenir admin sans délier. La configuration partagée est signée mais n'est pas chiffrée ; seul le carnet de la rédaction l'est. TabulaPix lit le fichier choisi et n'envoie rien ; aucune autorisation nouvelle. Le fichier ne contient aucun identifiant ni mot de passe d'agence.
  - TabulaPix lit le fichier de la rédaction à chaque ouverture de la fenêtre ou des Options, et ne le vérifie que s'il a changé ; hors du bureau, « Dossier partagé inaccessible » s'affiche au plus une fois par jour. Chaque réglage a sa ligne, décochée, avec ses valeurs (« Langue : français → English »). Une version gardée contre celle de la rédaction le dit (« Différent de la version de la rédaction · Comparer… »), dans les Options et dans l'éditeur de l'agence. La sauvegarde des droits d'admin contient désormais tout ce qu'il faut pour reprendre la dernière version, sans second secret ; un dossier qui semble personnel (Téléchargements, Bureau…) est signalé avant le premier partage ; l'export dit que les droits d'admin n'y sont pas.
  - Le guide de la page Rédaction peut être quitté en cours puis repris au même écran, avec ce qui a été tapé : « Reprendre le guide », sous la ligne d'édition.
  - Deux phrases seulement : « votre phrase secrète » pour tout ce qui reste chez vous (carnet, page Rédaction, et par défaut la sauvegarde des droits d'admin, une autre phrase restant possible) et « phrase de partage » pour ce que vous envoyez. Les anciennes sauvegardes s'ouvrent toujours. Textes plus courts dans la configuration de la rédaction.
  - **Ne plus administrer sur cet ordinateur…** (page Rédaction, Équipe) : l'ordinateur passe directement à la réception de sa rédaction, sans code à coller ni fichier à choisir ; rien n'est partagé et vos propres données ne changent pas. Un admin retiré fait de même avec « Recevoir dans les Options ». Un code d'invitation ou d'admin collé dans « Coller un code de partage » dit maintenant quoi faire selon l'état de cet ordinateur (admin, relié, ou ni l'un ni l'autre).
  - Petites corrections visuelles : « 10 s » ne se coupe plus, la boîte de déverrouillage ne répète plus son titre, « Aucun changement. » sans redite.
- Textes harmonisés partout : une seule forme de date (« 29 déc. », avec l'année quand ce n'est pas l'année en cours), les espaces insécables de la typographie française, « ✓ » en tête des confirmations, et les mêmes mots pour les mêmes choses (« Tout cocher », « + Ajouter une fiche », « phrase secrète », « Mettez TabulaPix à jour »). Le message « Groupes d'onglets activés » renvoie à la bonne section (Options › Recherche).
- L'export et l'import présentent leurs parties dans un seul ordre, celui de la configuration de la rédaction : Agences, Dossiers, Sélections, le carnet de photographes, puis les Réglages en dernier.

## 4.0.3 — 25 décembre 2026 (Chrome Web Store)

- Les options sont plus courtes et dans un nouvel ordre : Recherche, Photographes, Sauvegarde et partage, Sites d'agences, Général (langue, délai pour annuler, raccourcis). La plupart des explications tiennent en une ligne courte, ou disparaissent quand le réglage parle de lui-même ; aucun réglage n'est retiré. Dans **Sites d'agences**, la fin de l'adresse suit chaque champ de sous-domaine. **Ouvrir le carnet** est juste sous sa case. Décocher le carnet affiche « ✓ Masqué, rien n'est effacé. ». **Rétablir la configuration d'usine…** devient un lien discret tout en bas ; sa confirmation dit toujours ce qui sera effacé. Dans les **Réglages** du carnet, la ligne d'aide de la sauvegarde disparaît et **Effacer le carnet** devient le même lien discret, au bout du panneau.
- Quand la carte n'est pas autorisée, la ligne sous la case le dit simplement : « Carte non autorisée. La liste et les distances marchent sans elle. »
- L'export du carnet de photographes demande d'abord la **Phrase secrète du fichier** : **Garder la phrase secrète du carnet** (par défaut) ou **Choisir une autre phrase** (tapée deux fois, comme avant). Gardée, le fichier s'ouvre avec la phrase du carnet en usage à l'export, sans rien taper. La même fenêtre s'affiche dans les **Réglages** du carnet et dans les options de TabulaPix quand **Exporter** comprend le carnet ; là, une autre phrase passe par le carnet ouvert, ou demande sa phrase actuelle s'il est verrouillé. Le partage de fiches choisies en fichier l'utilise aussi, une autre phrase cochée d'abord. Le format des fichiers ne change pas : les anciens fichiers s'importent toujours.
- **Sites d'agences** : les champs des sous-domaines Pixpalace et Sirius, et **Chercher dans l'article Sirius affiché**, restent affichés mais grisés et désactivés tant qu'aucune agence de votre liste ne s'en sert (masquée en mode **Modifier** ou retirée), avec la raison en infobulle (« Aucune agence Pixpalace dans votre liste »). Ils suivent la liste en direct.

## 4.0.2 — 24 décembre 2026 (Chrome Web Store)

- Carnet de photographes : un second double-clic sur la même fiche ou son point (ou Entrée de nouveau) recule pour montrer ensemble le lieu cherché et le photographe, avec la ligne. Si la carte a bougé entre-temps, il zoome de nouveau.

## 4.0.1 — 24 décembre 2026 (Chrome Web Store)

- Carnet de photographes : chaque fiche montre d'abord le lieu, avec à droite la distance et **Itinéraire** ; le partage et **Modifier** passent dessous. Ces boutons sont discrets et s'affirment au survol. Un clic (ou Entrée) sur une fiche ou son point la sélectionne : elle se détache de la liste, plus claire et cernée d'un trait, son point reste rouge sur la carte, avec la ligne et la distance jusqu'au lieu cherché, et la carte cadre la fiche et ce lieu ensemble ; un nouveau clic, un clic sur la carte ou Échap la désélectionne. Un double-clic sur une fiche ou son point (ou Entrée sur une fiche sélectionnée) zoome sur sa ville. Une fiche sans lieu affiche « Aucun lieu ». Les onglets Contacts, Réseaux et Notes ajoutent leur mot à leur icône sur chaque fiche où ils tiennent sans couper le nom, en icônes seules sinon. Dans l'en-tête de la liste, un filet sépare **Sélectionner** de **+ Ajouter une fiche**.

## 4.0.0 — 23 décembre 2026 (Chrome Web Store)

- Nouveau **carnet de photographes**, facultatif et désactivé par défaut (à cocher dans les options, section « Photographes »). Il s'ouvre par le bouton **Photographes** de l'en-tête, par **Carnet de photographes** au clic droit sur l'icône, par un raccourci clavier facultatif ou par **Ouvrir le carnet** dans les options. Une carte du monde et une recherche de lieu qui fonctionne hors ligne (liste GeoNames « cities500 » embarquée : environ 238 000 lieux de plus de 500 habitants, CC BY 4.0, environ 7 Mo) montrent d'abord les photographes les plus proches, triés par distance, en kilomètres, miles ou milles marins.
- Les fiches sont chiffrées sur votre ordinateur (AES-256-GCM, clé tirée de votre phrase secrète par Argon2id, 64 Mio de mémoire) et enregistrées uniquement chiffrées. Aucune récupération n'est possible sans la phrase secrète. Le carnet se verrouille après 1 heure d'inactivité (réglable, ou seulement à la fermeture de l'onglet), à la fermeture de son onglet et par **Verrouiller** dans son bandeau. Pendant ce délai, recharger la page ne redemande pas la phrase : la clé tirée reste dans la mémoire de session de Chrome, jamais sur le disque.
- Une fiche contient nom, prénom, email, téléphone, jusqu'à 5 lieux (le premier est le lieu principal), un site web, jusqu'à 5 autres liens et des notes. Les liens sont en https seulement (« instagram.com/nom » ou « www.site.fr » reçoivent https:// ; une adresse en http est refusée avec un message) ; ils apparaissent sous le nom avec le pictogramme de leur réseau (Simple Icons, CC0), rien n'est chargé avant le clic, et ils s'ouvrent dans un onglet sans transmettre la page d'origine. Un numéro de téléphone valable est enregistré au format international (« +33 6 12 34 56 78 ») ; un numéro national se lit avec le pays du lieu principal, sinon avec la langue de l'interface ; un numéro qui ne se lit pas est gardé tel que tapé, signalé par « numéro à vérifier ». La mise en forme vient de libphonenumber-js (MIT), copiée dans l'extension.
- Un lieu peut être un pays entier (« Lettonie (tout le pays) »), utile pour une personne installée dans un petit pays : point à la capitale, distance indicative (« ≈ 1 700 km »), marqueur creux, sans itinéraire. Pendant la modification d'une fiche, un point ne se place que sur demande (**Placer sur la carte**, puis un clic ; Échap annule).
- Liste et carte : le champ de recherche accepte une ville, un nom, un mot des notes ou un code de partage. Avec un lieu de départ, la liste est triée par le lieu le plus proche de chaque fiche, la ligne montre ce lieu (« aussi : » cite les autres), la distance suit la ligne droite tracée sur la carte, et **Itinéraire** ouvre l'itinéraire en voiture sur openstreetmap.org dans un onglet ; seuls les deux points figurent dans l'adresse, et rien n'est envoyé sans ce clic. La carte montre un point par lieu ; survoler une fiche met ses points en avant, et l'inverse. L'email et le téléphone sont des liens, avec un bouton pour les copier. La colonne de la liste s'élargit en tirant sa bordure ; sous 860 px, la liste vient d'abord, puis la carte, repliable (**Masquer la carte**).
- Partage : **Partager** sur une fiche (ou sur plusieurs avec **Sélectionner**) copie un code à envoyer par messagerie ; son menu propose aussi un code chiffré, un fichier chiffré ou une fiche contact (.vcf). Collé dans un carnet, un code n'ajoute que ce qui manque ; collé dans la fenêtre de TabulaPix, il propose **Ouvrir le carnet**. Un code d'agences collé dans le carnet propose **Ouvrir les agences**, qui ouvre la colonne TabulaPix (ou sa fenêtre dans un onglet) sur l'import de ce code.
- Import : un seul **Importer…**, dans les Réglages du carnet, reconnaît le fichier à son contenu : export du carnet, fichier de configuration, ou un ou plusieurs contacts .vcf. Les fichiers peuvent aussi être déposés sur la page. Un carnet vide guide l'import (où trouver le .vcf dans Contacts, Google Contacts, Outlook) avec **Importer des contacts…**, que propose aussi le chevron de **+ Ajouter une fiche**, avec **Coller un code de partage…**.
- Contacts (.vcf, versions 2.1, 3.0 et 4.0), lus sur votre ordinateur sans rien envoyer : nom, prénom, email, téléphone, chaque adresse comme un lieu (placé grâce à la liste de lieux ou aux coordonnées du contact ; un pays sans ville donne un pays entier), URL comme site web, les autres adresses et profils en https comme liens, et organisation, fonction et note dans les notes. Pour un contact sans ville, une ville citée dans ses notes, sa société ou sa fonction (« basée à Lyon », « Studio Marseille ») est proposée, cochée. Un aperçu précède l'ajout ; les fiches déjà présentes ne sont pas modifiées.
- Sauvegarde : **Exporter…** crée un fichier chiffré avec sa propre phrase secrète, à transmettre séparément ; l'import peut **Ajouter** (la version modifiée le plus récemment l'emporte) ou **Remplacer**, après une seconde étape qui dit ce qui sera perdu. L'export complet de la configuration peut inclure le carnet, toujours chiffré, avec ses réglages ; à l'import, sans carnet sur l'ordinateur, il est installé, sinon **Ajouter** ne perd rien et **Remplacer** met le carnet et les réglages du fichier à la place. Les codes de partage des agences ne le contiennent jamais. **Rétablir la configuration d'usine** l'efface ; décocher l'option le conserve ; **Effacer le carnet** le supprime, après avoir tapé « EFFACER ». Le délai de verrouillage, l'unité de distance et le serveur de cartes se règlent de la même façon dans les Réglages du carnet et dans les options.
- Le carnet a l'allure de TabulaPix : bandeau avec le logo, coin en pixels sur l'action principale de chaque écran et sur son champ de recherche, marqueurs carrés lisibles en clair comme en sombre, en-tête de liste fixe avec ses messages, comme dans la fenêtre.
- Compatibilité : une version précédente lit un lieu « tout le pays » comme un lieu sans ville, avec son pays et le point de sa capitale ; elle ignore `whole` et le perd si elle réenregistre la fiche.
- La promesse sur la confidentialité change : aucune requête réseau, sauf les fonds de carte quand vous utilisez le carnet de photographes. Le serveur de cartes (OpenStreetMap par défaut, modifiable dans les options) voit la zone affichée, jamais les fiches ; comme ouvrir une fiche centre la carte sur son lieu, il peut voir à peu près quels lieux vous consultez. README, politique de confidentialité, FAQ et fiche du Store sont mis à jour.
- Les fonds de carte d'OpenStreetMap portent `Referer: https://tabulapix.com/`, comme le demande sa politique d'usage des tuiles. Il faut pour cela un accès facultatif à `tile.openstreetmap.org`, demandé seulement en cochant le carnet ; refusé, la carte affiche les fonds comme bloqués, et **Autoriser la carte** le redemande. Décocher le carnet rend cet accès.

## 3.11.20 — 15 décembre 2026 (Chrome Web Store)

- Mode sombre : dans la colonne, le bouton « colonne » enfoncé est d'un gris plus clair, son état se voit nettement.
- Fenêtre ou colonne : la colonne est désormais bien retenue. En 3.11.19, le choix était enregistré par la fenêtre, que Chrome ferme dès que la colonne s'ouvre : il se perdait. C'est maintenant la colonne qui l'enregistre en s'ouvrant, et le mode retenu s'applique dès le démarrage de Chrome.

## 3.11.19 — 15 décembre 2026 (Chrome Web Store)

- Fenêtre ou colonne : le dernier mode choisi est retenu sur cet ordinateur. Après « Garder dans une colonne », l'icône de l'extension (et son raccourci) rouvre la colonne ; dans la colonne, le même bouton, enfoncé, ramène la fenêtre. Pratique quand l'écran change entre le bureau et le télétravail.
- Ligne des sélections : le même écart sous le bouton de recherche qu'entre le champ et le bouton, et moins de vide dessous ; « + Sélection » reste en toutes lettres tant que la place le permet (il ne devient « + » que si la ligne est pleine).

## 3.11.18 — 14 décembre 2026 (Chrome Web Store)

- La ligne des sélections (**Tout**, **Aucune**, vos sélections) reste en haut avec le champ et le bouton quand la liste défile : la portée de la recherche et le compte à rebours d'annulation restent à portée.
- Mode **Modifier** : les noms des sélections prennent toute la place ; la corbeille et l'œil apparaissent au survol.
- Éditeur d'agence : en modification, le bouton « Annuler » disparaît (« Retour » en haut fait la même chose) ; l'aide de la page de connexion est plus courte.
- Options : « Annulation » et « Langue » ne répètent plus leur titre au-dessus du menu.

## 3.11.17 — 14 décembre 2026 (Chrome Web Store)

- Ajout d'une agence : après le repérage du champ et du bouton sur le site, le menu **Dossier** proposait seulement « Aucun » (les dossiers n'étaient pas encore chargés à la réouverture) ; tous les dossiers sont de nouveau là, avec celui choisi avant le repérage.
- Tout / Aucune : à la fin du compte à rebours d'annulation, la liste ne remonte plus tout en haut si on l'avait fait défiler.

## 3.11.16 — 12 décembre 2026 (Chrome Web Store)

- Tout / Aucune : pendant le compte à rebours d'annulation, le survol du bouton n'affiche plus par-dessus une étiquette noire avec le seul chiffre (la flèche disparaissait) ; le bouton garde son aspect. Cela arrivait quand la police du système est un peu plus large, par exemple sur macOS.

## 3.11.15 — 9 décembre 2026 (Chrome Web Store)

- Lecteurs d'écran : l'annonce d'une annulation possible donne le délai réellement réglé dans les options (5, 10, 15 ou 20 secondes), au lieu de toujours dire « quinze secondes ». Même chose pour l'annonce de **Tout** et **Aucune**.
- Éditeur d'agence : le titre « Réglages de « … » » passe à la ligne au lieu de couper le nom de l'agence.

## 3.11.14 — 9 décembre 2026 (Chrome Web Store)

- Sécurité : un fichier de configuration ou un code de partage piégé (une valeur d'un type inattendu, par exemple) est refusé proprement, avec le message habituel du fichier ou du code non reconnu, au lieu d'interrompre l'import sans rien dire.
- Sécurité : pendant le repérage du champ de recherche sur un site, seuls les vrais clics de l'utilisateur comptent ; un clic simulé par le script de la page ne choisit plus rien.

## 3.11.13 — 9 décembre 2026 (Chrome Web Store)

- Nouvelle agence livrée : **Roger-Viollet**, dans le dossier Archives (décochée à l'installation). Si vous l'aviez déjà ajoutée vous-même, elle est rattachée à l'agence livrée, sans doublon et avec vos réglages.
- Warner Bros. Discovery : une recherche avec des accents ne donne plus d'erreur 403. Le site refuse tout caractère accentué dans l'adresse, alors que sa recherche n'en tient pas compte : les mots-clés y partent sans accents (é devient e, à devient a, etc.), et œ, ’ ou « » sont remplacés par oe, ' et ". Les autres agences reçoivent toujours les accents.
- Nouveau réglage d'agence, dans ses **Détails techniques** : **Mots-clés sans accents ni caractères spéciaux** (décoché par défaut, coché pour Warner Bros. Discovery). Il permet de corriger soi-même une agence ajoutée qui répond par une erreur dès qu'un mot-clé contient un accent. Il suit l'agence dans l'export, l'import et le code de partage.

## 3.11.12 — 9 décembre 2026 (Chrome Web Store)

- Nouvelle option dans ⚙, sous le sous-domaine Sirius : **Chercher dans l'article Sirius affiché** (cochée par défaut). Décochée, la recherche Sirius s'ouvre toujours dans un onglet à part, même depuis un article, ce qui est plus pratique sur un petit écran. Elle fait partie des réglages exportés et importés.
- Taper des mots-clés alors que la liste est défilée jusqu'en bas ne la fait plus remonter à chaque frappe.

## 3.11.11 — 9 décembre 2026 (Chrome Web Store)

- Le compte à rebours d'annulation est une jauge qui se vide dans le bouton, au lieu d'un fond foncé qui pâlit. Quand **Tout** et **Aucune** sont réduits à des icônes (colonne étroite), le bouton montre seulement la flèche d'annulation : la jauge dit le temps restant, et rien ne dépasse plus du bouton.

## 3.11.10 — 8 décembre 2026 (Chrome Web Store)

- La flèche d'annulation (↶) est désormais dessinée par TabulaPix au lieu d'être un caractère de police : elle a le même aspect sur macOS, Windows, Linux et ChromeOS, et elle est posée sur la ligne de base du texte, à la hauteur des chiffres du compte à rebours.
- Le délai pour annuler (Tout, Aucune, suppressions) se règle dans les options, section **Annulation** : 5, 10, 15 ou 20 secondes. Il passe à 10 secondes par défaut (au lieu de 15). Il fait partie des réglages exportés et importés.

## 3.11.9 — 8 décembre 2026 (Chrome Web Store)

- **Tout** et **Aucune** s'annulent : après un clic, le bouton affiche un compte à rebours (↶ 15) sur fond foncé qui pâlit ; un nouveau clic rétablit les cases d'avant. Cocher une case, appliquer une sélection ou lancer une recherche garde la nouvelle situation.
- Les annulations de suppression (agence, dossier, sélection) montrent le même compte à rebours : « ↶ Annuler · 15 ». Le décompte attend tant que la souris est dessus ou que le bouton a le focus clavier.

## 3.11.8 — 8 décembre 2026 (Chrome Web Store)

- Sirius : dans un article, la recherche part du premier coup. Sirius ouvrait le panneau de recherche mais effaçait les mots-clés de l'adresse ; TabulaPix les renvoie une fois le panneau ouvert (et, au besoin, les tape dans son champ).
- Fermer l'onglet d'une agence avec sa croix décoche aussi l'agence : on ne cherche a priori plus là. Cochez-la pour la reprendre.

## 3.11.7 — 8 décembre 2026 (Chrome Web Store)

- Nouvelle agence fournie, masquée par défaut, dans Agrégateurs : **Sirius**, le système éditorial de presse (fil AFP et productions maison). Son sous-domaine se règle dans ⚙ › Options (`www` par défaut). Si l'onglet affiché est un article Sirius, la recherche s'ouvre dans le panneau de recherche d'images de l'article, sans recharger la page ; sinon, dans la page de recherche d'images. Un onglet d'article n'est jamais réutilisé pour une autre recherche.

## 3.11.6 — 8 décembre 2026 (Chrome Web Store)

- Retour à la liste (crayon d'une agence, options) : la liste reste là où vous l'aviez laissée au lieu de remonter tout en haut, et l'agence modifiée reste à l'écran. Quitter le mode Modifier ne fait plus remonter la liste non plus.

## 3.11.5 — 7 décembre 2026 (Chrome Web Store)

- Agence fournie que vous aviez déjà ajoutée vous-même : votre version lui est désormais rattachée, au lieu de rester une agence ajoutée à côté de l'agence fournie mise de côté. Vos réglages deviennent une modification de l'agence fournie (même nom, adresse, dossier, case, sélections), avec **Rétablir l'original** et les futures mises à jour signalées. Les agences mises de côté par la 3.11.4 sont rattachées à la première ouverture ; elles n'apparaissent plus dans « Agences supprimées », où certaines auraient fait un doublon.
- Sécurité : le bouton qu'une agence clique après avoir rempli le champ doit être près du champ. Ce n'est jamais un lien qui quitte la page ni le bouton d'un autre formulaire : un code de partage piégé ne peut plus faire cliquer « Se déconnecter » ou un autre bouton du compte. Dans ces cas, la recherche part avec Entrée.
- Agences à autoriser : le bandeau jaune a une croix pour le fermer ; il revient si une autre agence est à autoriser. Après une recherche, c'est lui qui nomme les agences sautées (plus de second message sous le bouton).
- « Tapez au moins un mot-clé » et « Cochez au moins une agence » restent affichés jusqu'à la correction ; les autres messages se replient toujours après 15 s.
- Clavier : dans la liste, ↑ / ↓ passent d'une case à l'autre, Début / Fin vont aux extrémités, ← / → replient ou déplient un dossier (← depuis une agence remonte à son dossier).
- Accessibilité : le champ des mots-clés a un vrai nom pour les lecteurs d'écran ; en mode sombre, le ♡ et le point rouges du pied de page sont éclaircis pour rester lisibles.
- Colonne très étroite ou zoom fort (200 %) : « Modifier » et « Options » passent en icônes au lieu de chevaucher le nom, et les noms de dossiers se resserrent.
- Première installation : les dossiers sans agence cochée arrivent repliés ; la liste montre d'abord ce qui sert.

## 3.11.4 — 7 décembre 2026 (Chrome Web Store)

- Nouvelles agences fournies (décochées, avec la pastille « Nouveau ») : Connected Archives dans Stock ; un dossier **Services presse** (M6, StudioCanal, Netflix, Disney, Warner Bros. Discovery, Greenpeace) et un dossier **Moteurs de recherche** (Google, Bing, Brave, Ecosia, Qwant, Yandex, Baidu, Sogou, Naver, Seznam, Mojeek ; recherche d'images).
- Mise à jour : un nouveau dossier fourni est créé chez vous avec ses agences (ou elles vont dans votre dossier du même nom) ; un dossier fourni que vous avez supprimé n'est pas recréé. Si vous aviez déjà ajouté vous-même une de ces agences (même sous un autre domaine du site, au singulier ou avec un drapeau, par ex. « Qwant Image 🇫🇷 »), la vôtre est gardée et rangée dans le nouveau dossier, sans doublon.
- Couleurs des dossiers fournis revues, sans rouge (nouvelle installation seulement : vos dossiers gardent leurs couleurs).
- Pixpalace : page de connexion fournie, sur votre sous-domaine (celui réglé dans ⚙ › Options).
- Agences qui remplissent un champ : la saisie est suivie d'une touche simulée, comme une vraie frappe (certains champs à suggestions ne prenaient pas le texte : Greenpeace remplissait le champ sans lancer la recherche). « Pas de bouton : utiliser Entrée » envoie vraiment la touche Entrée ; le formulaire ne part que si le site ne la traite pas lui-même.
- Repérage du champ d'une agence ajoutée : un identifiant dont le début est généré par le site (« a4.1.6:MainAutoComp ») est repéré par sa fin, qui ne change pas ; un début trop court (« a4. ») n'est plus pris pour un repère.
- Pied de la fenêtre : le lien « Code source sur GitHub » devient **tabulapix.com** (le site, dans la langue de l'interface ; le code source y est en lien).

## 3.11.3 — 7 décembre 2026 (Chrome Web Store)

- Import d'un fichier : la case « Ouvrir les onglets en groupes » (et « Replier ») s'affiche tout de suite comme dans le fichier, sans avoir à quitter puis rouvrir les options.

## 3.11.2 — 5 décembre 2026 (Chrome Web Store)

- Messages : en passant de la recherche aux options (ou à l'écran d'ajout) et inversement, les messages de la vue quittée sont tenus pour lus et ne reviennent pas au retour.

## 3.11.1 — 4 décembre 2026 (Chrome Web Store)

- Mode Modifier : la case « Recherche en pause » garde le coin en escalier du bouton, en pointillé et sans pixel rouge ; la bande « Modification de « … » » prend le même contour (escalier, coin bas-droit droit), en trait plein.
- Messages : le bilan d'un import, la confirmation d'un export, les erreurs de fichier ou de code de partage, « Agences restaurées » et les messages de l'écran d'ajout disparaissent après un moment, comme celui du champ de recherche (un peu plus longtemps quand le texte est long).

## 3.11.0 — 4 décembre 2026 (Chrome Web Store)

- **Fermer un onglet** : un petit × à gauche de la case d'une agence dont l'onglet ouvert par TabulaPix est encore ouvert ; un clic le ferme. Jamais un onglet ouvert à la main ni emmené sur un autre site.

## 3.10.14 — 4 décembre 2026 (Chrome Web Store)

- Icône 16 px (barre d'outils, en-tête de la fenêtre, site) : coins gauches plus doux, arrondis par des pixels gris à l'extérieur comme à l'intérieur ; variante sombre comprise.

## 3.10.13 — 4 décembre 2026 (Chrome Web Store)

- Import en mode Remplacer : le détail des options (langue, sous-domaine Pixpalace, groupes d'onglets) s'affiche sous « Options », et non plus sous « Sélections ».

## 3.10.12 — 4 décembre 2026 (Chrome Web Store)

- « Mise à jour disponible » : message plus court (« … a changé la façon de chercher sur Vu'. Que voulez-vous faire ? ») et boutons **Mettre à jour** / **Garder mes réglages**.
- Icône : le coin bas droit du cadre est à angle droit (visible sur l'icône de 128 px, celle de l'extension et du Chrome Web Store).

## 3.10.11 — 3 décembre 2026 (Chrome Web Store)

- Pied de page (extension et site) : le ♡, le point final de la signature et les points du numéro de version prennent le rouge des pixels.
- Site : texte de « Dossiers et partage » (les sélections, par exemple selon les forfaits négociés) et de « Confidentialité » revu, en français et en anglais.

## 3.10.10 — 3 décembre 2026 (Chrome Web Store)

- Deux recherches lancées coup sur coup (double clic sur « Lancer la recherche ») n'ouvrent plus deux onglets par agence : la seconde attend que la première ait ouvert les siens, puis les reprend avec les nouveaux mots-clés.

## 3.10.9 — 3 décembre 2026 (Chrome Web Store)

- **Vu'** : la recherche part de la page de recherche du site (son bouton a changé et la loupe de l'accueil ne faisait plus que se déplier). Cette page demande d'être connecté : l'icône « Se connecter » ouvre la page de connexion de Vu'. Si vous aviez modifié Vu' vous-même, la pastille « Mise à jour » le signale.

## 3.10.8 — 3 décembre 2026 (Chrome Web Store)

- Dossiers : les deux pixels rouges de l'en-tête s'allument aussi au survol de l'une de ses agences.

## 3.10.7 — 3 décembre 2026 (Chrome Web Store)

- Agence fournie que vous avez modifiée : si TabulaPix change ensuite sa façon de chercher (comme Signatures en 3.10.1), une pastille **Mise à jour** le signale ; ses réglages proposent de reprendre la version de TabulaPix ou de garder la vôtre.

## 3.10.6 — 3 décembre 2026 (Chrome Web Store)

- Angles : le coin bas-droit du bouton de recherche et des dossiers devient droit. Le champ des mots-clés prend un bord de l'épaisseur d'un pixel et le coin en escalier du logo, avec son pixel rouge ; au focus, son bord passe à l'encre. Au survol, le bouton perd ses deux pixels rouges et l'en-tête d'un dossier les gagne. Le site suit : bouton « Ajouter à Chrome », champ, bouton et dossiers de la démonstration.

## 3.10.5 — 2 décembre 2026 (Chrome Web Store)

- **Exporter** : vous choisissez ce que contient le fichier : Options, Agences, Dossiers, Sélections (le dernier choix est repris). « Exporter d'abord » enregistre toujours tout. Un fichier partiel n'est lisible qu'à partir de cette version.
- Import : mêmes quatre parties qu'à l'export. Les cases cochées et les agences masquées vont avec **Agences** (et non plus avec les sélections) ; **Sélections** ne contient que les sélections enregistrées. Ce qu'un fichier ne contient pas est grisé, « absent du fichier ».
- Nouvelle agence **AP** (Associated Press) dans le dossier Actualité. Si vous l'aviez déjà ajoutée vous-même, la vôtre est gardée.
- Mode Modifier : l'aide s'intitule « Aide » et décrit les gestes actuels, une action par ligne (renommer en cliquant sur un nom, crayon, corbeille, œil, clavier) ; la ligne sur les sélections n'apparaît que s'il y en a.
- Mode Modifier : la rangée de sélections, inutilisable pendant le rangement, est masquée ; sans sélection, le bloc « Sélections » et sa consigne disparaissent.
- Site : plus de filet entre la démonstration et la barre d'onglets qu'elle ouvre.

## 3.10.4 — 2 décembre 2026 (Chrome Web Store)

- Mode sombre : l'icône de l'en-tête de la fenêtre et du site a une variante sombre (contour clair, intérieur sombre, curseur blanc) au lieu d'un carré blanc.

## 3.10.3 — 2 décembre 2026 (Chrome Web Store)

- Bouton de recherche : survol plus marqué, léger enfoncement au clic et ombre très légère ; même effet pour le bouton « Ajouter à Chrome » du site.
- Site : le lien vers le code source reste seulement dans le pied de page.
- Visuels du Chrome Web Store et images d'aperçu du site : même phrase d'introduction que le site.

## 3.10.2 — 2 décembre 2026 (Chrome Web Store)

- Site : page raccourcie (une phrase d'introduction, deux sections, plus de mode d'emploi détaillé) ; la démonstration ouvre les mêmes 6 onglets que la capture ; page 404 au style du site.
- Options : les lignes d'aide sous les rubriques sont retirées.

## 3.10.1 — 2 décembre 2026 (Chrome Web Store)

- **Signatures** : la recherche est tapée dans le champ de la page d'accueil du site. Le site affichait une erreur « PDO … Base table or view not found » quand la première page ouverte dans la session était une recherche sans résultat. Chrome redemande une fois l'autorisation pour ce site.
- Agences qui remplissent le champ : sur un onglet réutilisé, la recherche n'était plus tapée si le site redirigeait sa page d'accueil vers une autre adresse (depuis la 3.9.0).

## 3.10.0 — 2 décembre 2026 (Chrome Web Store)

- **Site et visuels du Chrome Web Store** refaits avec la nouvelle identité : une page sobre façon journal (filets, titres en Libre Franklin), sans étapes numérotées ni coches, avec des textes plus courts ; le bouton d'installation reprend le bouton de recherche de l'extension. Les images d'aperçu des liens suivent.
- **Nouvelle identité visuelle.** Le logo garde son cadre, sa loupe et son curseur, mais le coin en haut à droite passe en gros pixels, avec un pixel rouge ; le curseur devient un curseur de texte en pixels, plus fin ; la loupe prend un rouge plus sourd. Le bouton de recherche passe au gris sombre, avec le même coin en pixels et deux pixels rouges ; les autres boutons et pastilles pleins prennent ce gris, et les titres de dossiers ont le même coin. Le rouge vif reste réservé aux erreurs et aux actions sans retour.
- **Options réordonnées** : Onglets, Accès rapide, Sauvegarde et partage, Agences (sous-domaine Pixpalace et agences retirées), Langue, puis Configuration d'usine en dernier.
- **Configuration d'usine** : au lieu de la fenêtre de Chrome, une boîte dit ce qui sera effacé (agences ajoutées, modifiées, retirées, sélections, autorisations de sites), avec **Exporter d'abord**, **Tout effacer** et **Annuler** (ou Échap).
- **Importer en mode Remplacer** : bouton **Exporter d'abord** dans la boîte ; depuis les options, la boîte s'affiche seule, en haut, et le bilan apparaît ensuite à sa place.
- **Modifier** est écrit en toutes lettres dans le popup aussi ; les icônes des boutons ne s'écrasent plus dans une colonne étroite.
- Le contour du focus clavier est à la couleur du texte (plus de rouge) ; les messages d'erreur ont une icône.
- **Signatures** : icône **Se connecter** au survol de l'agence. Elle ouvre la page d'accueil du site, où la connexion se fait dans une fenêtre ; relancez ensuite la recherche.

## 3.9.1 — 1er décembre 2026 (Chrome Web Store)

- Import en mode Ajouter : l'aperçu des sélections tient compte des agences qui arrivent avec le fichier (une sélection faite de ces agences n'est plus annoncée comme « sans aucune de vos agences ») ; une sélection ignorée est nommée, avec la raison.

## 3.9.0 — 1er décembre 2026 (Chrome Web Store)

- **Signatures** : la recherche passe désormais par une adresse de recherche, sans remplir le champ ni demander d'autorisation de site. La page de recherche ouverte seule réaffichait la recherche précédente de la session, et le site répondait parfois par une erreur « PDO … Base table or view not found ».
- **Importer les sélections en mode Ajouter.** Une nouvelle case « Sélections enregistrées », non cochée d'emblée, ajoute les sélections du fichier qui vous manquent. Une sélection du même nom que l'une des vôtres n'est pas touchée, et seules les agences que vous avez y entrent. L'aperçu et le bilan de l'import les citent.
- **Sécurité des codes de partage.** L'écran d'un code collé indique les sites où partiront les recherches. Un code ne peut plus envoyer une agence fournie (Reuters…) sur un autre site sous son nom : ce réglage n'est pas repris, et l'écran le dit. Une page de connexion doit être sur le site de l'agence (l'éditeur le vérifie, et une page ailleurs venue d'un code ou d'un fichier est ignorée).
- Détection d'une adresse de recherche : quand les mots-clés apparaissent à plusieurs endroits (« /news/search?section=news&q=news »), seul le paramètre de recherche est remplacé.
- **Agences qui remplissent le champ :** les mots-clés sont notés avant que la page puisse finir de charger (une page en cache ne les manque plus) ; un site qui passe de « www. » au domaine nu, ou l'inverse, est accepté (l'autorisation demandée couvre les deux) ; si le bouton repéré a disparu, un vrai bouton de validation est cherché avant la touche Entrée simulée, et un formulaire qui refuse de partir compte comme un échec.
- Un bouton de la page de l'agence n'est jamais cliqué à la place du bon : avec « Pas de bouton : utiliser Entrée », c'est bien Entrée ; si le bouton repéré a disparu, seul un bouton du même formulaire peut le remplacer. Une saisie qui n'a pas pu se faire est oubliée au bout de 10 minutes, assez pour se connecter (elle ne part plus sur une page ouverte plus tard). Sur un onglet réutilisé, la saisie attend la nouvelle page.
- Un fichier de configuration ne peut pas non plus envoyer une agence fournie sur un autre site sous son nom (sauf si vous l'aviez déjà déplacée là) ; l'aperçu et le bilan de l'import le disent. Sur un hébergement partagé (github.io, blogspot, Amazon S3…), une page de connexion sur un autre sous-domaine est refusée.
- **« Essayer »**, dans l'éditeur d'agence, ouvre toujours son propre onglet : il ne prend plus un onglet déjà ouvert sur le même site.
- Détection d'une adresse « emballée » en gzip puis base64 : elle est maintenant reconnue même quand le base64 contient « / » ou se termine par « = ».
- Un message n'est plus replié par le minuteur d'un message précédent ; l'erreur du bouton colonne se replie comme les autres ; un nom contenant « {name} » ne déforme plus les textes.
- Une agence (ou un dossier) tout juste ajoutée ne clignote plus en vert à chaque déplacement : le surlignage d'ajout s'arrête à la fin de son animation, et dès qu'on la déplace.

## 3.8.2 — 30 novembre 2026 (Chrome Web Store)

- **Messages sous le bouton de recherche** (informations et erreurs) : ils se déroulent en arrivant et se replient d'eux-mêmes après 15 secondes.
- **Même allure pour tous les messages**, sous la recherche, dans l'éditeur d'agence et dans les options : rouge pour une erreur, vert pour une action réussie, gris pour une information. Les messages brefs se déroulent et se replient partout de la même façon ; une erreur de champ reste jusqu'à sa correction, un bilan d'import jusqu'à l'action suivante. Dans l'éditeur, les erreurs (autorisation refusée, adresse invalide…) s'affichent bien en rouge.
- Message de copie d'un code plus court : « Code du dossier « Actualité » (7 agences) copié. Votre destinataire le colle dans le champ des mots-clés de TabulaPix. »

## 3.8.1 — 30 novembre 2026 (Chrome Web Store)

- **Masquer une sélection.** En mode Modifier, l'œil d'une sélection la masque comme une agence : sa pastille n'apparaît plus, ni sur la ligne ni dans le menu **Plus**, et elle reste prête à revenir. Le fichier de configuration le garde (format 7).
- Popup : dès que la ligne est pleine (menu **Plus** visible), **Tout** et **Aucune** restent en icônes, pour laisser la place aux sélections.

## 3.8.0 — 30 novembre 2026 (Chrome Web Store)

- **Sélections enregistrées.** Cochez les agences d'un sujet, puis **+ Sélection** et donnez-lui un nom (« Actu », « People »…) : elle devient une pastille sous le bouton de recherche, après **Tout** et **Aucune**. Un clic coche exactement ses agences ; la pastille reste allumée tant que les cases cochées sont les siennes. Un nouveau clic sur la pastille allumée revient aux cases d'avant, même après être passé d'une pastille à l'autre. Cocher ou décocher à la main éteint la pastille.
- **Place sur la ligne.** Quand elle manque, **Tout** et **Aucune** passent en icônes (case cochée, case vide), puis les noms longs sont raccourcis (nom entier au survol ou au focus clavier), puis les sélections en trop vont dans le menu **Plus (n)**, avec **Enregistrer les cases cochées…**. Les boutons « Tout » et « Aucune » deviennent ces pastilles.
- **Mode Modifier.** Un bloc **Sélections** en tête de liste : un clic sur une sélection l'ouvre, la liste montre ses cases, et cocher ou décocher la modifie ; un bandeau en haut rappelle laquelle, avec **Annuler** et **Refermer**. On la renomme une fois ouverte, on la supprime (avec **Annuler**) et on la range (poignée, ou Alt + ↑ / ↓). À **Terminé**, on retrouve la pastille allumée d'avant, modifiée s'il y a lieu, ou ses cases d'avant.
- Le fichier de configuration comprend les sélections (format 6), importées avec « Cases cochées, sélections et agences masquées » en mode Remplacer. Les codes de partage ne les contiennent pas.

## 3.7.9 — 29 novembre 2026 (Chrome Web Store)

- Au survol, le nom d'un dossier ou d'une agence reste sur une ligne, raccourci par « … », pour laisser la place à l'avion d'envoi : la ligne ne change plus de hauteur. Le paquet 3.7.8 publié sur le Chrome Web Store n'avait pas ce correctif ; la 3.7.9 l'apporte.

## 3.7.8 — 29 novembre 2026 (Chrome Web Store)

- **Colonne : plus de message après chaque recherche.** Les onglets qui s'ouvrent suffisent ; une ligne ne s'affiche que pour nommer les agences sautées parce qu'elles sont encore à autoriser (« Non cherchées, à autoriser : Abacapress. »). La ligne d'état à hauteur réservée de la 3.7.7 est retirée : les messages se déroulent à nouveau en arrivant, et la proposition des groupes d'onglets vient directement après la recherche.
- **Mots-clés manquants : le message s'affiche sous le bouton, en rouge** (« Tapez au moins un mot-clé. »), comme les autres erreurs de la recherche, au lieu de la bulle de Chrome ; il s'efface dès qu'on tape.
- **Le crayon d'une agence s'appelle « Réglages »** (« Réglages de « Sipa » »), pour ne pas se confondre avec le mode « Modifier ».
- **Le mode « Organiser » s'appelle désormais « Modifier »** (infobulle : « Modifier la liste : ranger, renommer, masquer, supprimer »).
- Options : le réglage **Pixpalace** est descendu entre **Onglets** et **Sauvegarde et partage** ; la langue vient en premier.
- En-tête plus serré : moins d'espace entre le bouton de recherche et « Tout / Aucune ».

## 3.7.7 — 28 novembre 2026 (Chrome Web Store)

- **Import d'un code ou d'un fichier : plus de fenêtre de Chrome d'emblée.** Les agences qui remplissent un champ arrivent cochées, avec la pastille « à autoriser » et le bandeau **Autoriser**, comme toute agence à autoriser ; la recherche les saute en attendant. (Seule l'option des groupes d'onglets d'un fichier est encore demandée tout de suite.)
- **Où coller un code de partage, plus clair.** Le message de copie dit maintenant de le coller dans le champ des mots-clés de TabulaPix (toujours visible, toujours vide). L'écran « + Ajouter une agence » l'indique aussi (« Collez-le dans « Page de résultats », même si elle est déjà remplie »), et un code collé dans « Mots-clés cherchés » est reconnu.
- **Colonne : une ligne d'état qui ne fait plus bouger la liste.** La confirmation (« 8 onglets ouverts. ») et la proposition des groupes d'onglets partagent une ligne de hauteur réservée ; la proposition vient à la place de la confirmation quand celle-ci s'efface, après 15 secondes. Les agences sautées sont nommées plus court (« À autoriser : Abacapress. »).
- **Le champ de recherche indique « Mots-clés… ou code de partage »**, pour la personne qui reçoit un code.
- **Dossiers : le compteur reste près du bord et ne bouge plus.** L'avion d'envoi ne prend pas de place au repos et apparaît, au survol, à gauche du compteur.
- Petites corrections : la consigne clavier « Alt + ↑ / ↓ » n'est plus relue par les lecteurs d'écran sur chaque case (annoncée une fois) ; la consigne du champ de recherche reste lisible en mode Organiser ; plus de filet pointillé sous le titre d'une agence en modification ; la consigne de la saisie manuelle n'est plus en vert ; « 4 agences sont déjà chez vous, inchangées. » sur l'écran du code de partage.

## 3.7.6 — 27 novembre 2026 (Chrome Web Store)

- **Groupes d'onglets proposés au bon moment.** Après une recherche qui ouvre des onglets de plusieurs dossiers, une ligne discrète propose « Regrouper les onglets par dossier ? **Activer** · **Non merci** » (dans la popup, à l'ouverture suivante). **Activer** demande l'autorisation à Chrome et coche l'option ; la proposition s'arrête après trois fois, **Non merci** ou un réglage dans ⚙ › Onglets. L'option n'est pas cochée d'office : l'autorisation qu'elle demande ne peut l'être qu'au clic, et la rendre obligatoire ajouterait un avertissement à l'installation et désactiverait l'extension chez les utilisateurs actuels jusqu'à leur accord.
- Colonne : la ligne « 8 recherches lancées. » se déroule en arrivant et se replie d'elle-même après 15 secondes (ou dès qu'on tape la recherche suivante) ; la proposition des groupes d'onglets se déroule de la même façon. Sans effet si le système demande de réduire les animations.

## 3.7.5 — 27 novembre 2026 (Chrome Web Store)

- **Envoyer une agence ou un dossier : un avion en papier, hors du mode Organiser.** L'icône de partage devient un avion en papier (infobulle « Envoyer ») ; elle apparaît au survol dans la liste habituelle, sur le titre des dossiers et sur les agences ajoutées ou modifiées, et n'est plus dans le mode Organiser (qui garde crayon, corbeille et œil).
- **Mode Organiser : plus de pointillés sous les noms.** Un nom modifiable a l'air d'un texte normal ; un cadre de champ apparaît au survol, et le champ s'ouvre au clic.
- **Page de connexion d'une agence : sortie des « Détails techniques ».** Le champ (facultatif) est maintenant sous l'adresse de recherche, avec une aide qui dit à quoi il sert. Il était aussi inaccessible pour une agence dont le champ de recherche restait à repérer.
- Textes de l'interface en rédaction épicène (« une ou un collègue », « après la connexion »), sans point médian.
- Message après une restauration d'agences plus court (« ✓ 2 agences restaurées. »).

## 3.7.4 — 26 novembre 2026 (Chrome Web Store)

- **Mode Organiser : après un clic sur l'œil**, la corbeille, le crayon et l'icône partager ne restent plus affichés une fois la souris partie (au clavier, ils restent là tant que le focus est sur la ligne).
- **Une agence masquée garde sa case cochée**, grisée, au lieu de paraître décochée puis recochée : sa coche n'a jamais changé, elle reprend effet quand l'agence est réaffichée. Cocher une autre case en mode Organiser n'efface plus la coche des agences masquées.

## 3.7.3 — 26 novembre 2026 (Chrome Web Store)

- **Code de partage : un écran à part.** Un code collé ouvre un écran « Code de partage » qui ne montre plus le formulaire d'ajout d'agence (adresse, mots-clés, **Détecter**). Il dit ce que contient le code, avec les noms (« Dossier « People » et ses 4 agences : … »), puis ce qui va se passer (« À ajouter, cochées : 1 (Bestimage). Le dossier « People » sera créé. »), sans cases à cocher ni compteurs. **Ajouter** ou **Annuler** ; si vous avez déjà tout, un seul bouton **Retour à la liste** au lieu d'un **Ajouter** grisé. L'import d'un fichier ne change pas.

## 3.7.2 — 26 novembre 2026 (Chrome Web Store)

- **Colonne : une ligne discrète confirme la recherche** (« 8 recherches lancées. »), avec les agences sautées parce qu'elles sont encore à autoriser (« À autoriser, non cherchées : 1 (Abacapress). »). Elle s'efface dès qu'on tape la recherche suivante. La popup, elle, se ferme comme avant.
- **Mode Organiser dans la colonne : outils au survol.** Comme dans la popup, les outils d'une ligne (partager, crayon, corbeille, œil) n'apparaissent qu'au survol ou au focus clavier de cette ligne, au lieu d'être affichés sur toutes les lignes ; l'œil barré d'une agence ou d'un dossier masqué reste visible. L'œil montre désormais toujours l'état (ouvert : affichée, barré : masquée) et ne change plus d'icône au survol ; son infobulle dit ce que fait le clic.
- **Plus de demande d'autorisation au premier lancement.** Abacapress, Bloomberg et Pixpalace, qui remplissent le champ de recherche de leur site et demandent donc une autorisation de Chrome, ne sont plus cochées à l'installation : le premier écran mène directement à la recherche. L'autorisation est demandée quand on coche l'une d'elles. Rien ne change pour les utilisateurs actuels : leurs cases restent telles quelles.
- **Une agence pas encore autorisée n'ouvre plus d'onglet vide.** Tant que son site attend l'autorisation (pastille « à autoriser »), la recherche la saute et le bouton ne la compte pas ; si seules des agences à autoriser sont cochées, un message le dit.

## 3.7.1 — 26 novembre 2026 (Chrome Web Store)

- **Où coller un code de partage.** **+ Ajouter une agence** est désormais aussi en bas de la liste hors du mode Organiser (c'est là que le message de partage envoie votre collègue), et un code collé dans le champ des mots-clés ouvre directement l'écran d'ajout. Un code incomplet ou abîmé est signalé au lieu d'être ignoré.
- **Mode Organiser : la corbeille n'est plus collée au nom.** Les outils sont dans le même ordre sur les agences et les dossiers : partager, crayon, corbeille, puis l'œil, qui reste à sa place contre la poignée. La ligne **Annuler** reste quinze secondes au lieu de six, et l'infobulle de la corbeille d'un dossier précise que ses agences restent.
- **Import d'un fichier : « Ajouter » est choisi par défaut**, le mode qui ne retire ni ne modifie rien. Quand il n'y a rien à remplacer, le bouton **Remplacer** apparaît bien désactivé.
- **Bandeau d'autorisation sur une ligne** (« 3 agences sont à autoriser. » + **Autoriser**) ; la liste des agences est dans l'infobulle et sur les pastilles « à autoriser ».
- **Colonne : « Organiser » et « Options » écrits en toutes lettres** à côté de leur icône (la popup garde les icônes seules).
- **Clavier, mode Organiser dans la popup :** le crayon, la corbeille et l'œil d'une agence sont de nouveau atteignables avec Tab (ils disparaissaient pendant que le nom avait le focus, depuis la 3.7.0).
- **Bilan d'un ajout en phrases**, avec les noms et sans compteurs à zéro (ex. « Dossiers ajoutés : 1 (People). ») ; pour un code de partage, la boîte parle de « ce code » et non plus de « ce fichier ».
- Les noms de dossier longs passent à la ligne au lieu d'être coupés, et la ligne d'annulation garde « supprimée » en entier.
- « Cochez au moins une agence. » et les autres erreurs de la recherche s'affichent en rouge ; le nom d'une agence en cours de modification a un anneau de focus visible au clavier.

## 3.7.0 — 25 novembre 2026 (Chrome Web Store)

- **Partager une agence ou un dossier par copier / coller.** En mode Organiser, une icône **partager** sur les agences ajoutées, les agences fournies modifiées et les titres de dossier (et un bouton **Partager** dans le crayon d’une agence) copie un court code (`TabulaPix:1:…`) à coller dans Slack, Teams ou un e-mail. Votre collègue le colle dans **+ Ajouter une agence** ou dans **⚙ › Sauvegarde et partage** : la boîte d’import s’ouvre en mode Ajouter, avec ce qui sera réellement ajouté (arrivé coché, dans le dossier partagé). Jamais vos cases cochées, réglages ni recherches ; aucun réseau, c’est la messagerie de la rédaction qui sert de transport. Une agence fournie que le destinataire n’a pas modifiée prend les réglages partagés (ex. une page de connexion).
- **Renommer une agence directement dans la liste** (mode Organiser), comme un dossier. Dans ce mode, une agence se glisse désormais par sa poignée seulement, pour qu’un clic sur son nom permette de le taper.

## 3.6.13 — 25 novembre 2026 (Chrome Web Store)

- Groupes d’onglets : un groupe que vous avez replié dans Chrome reste replié aux recherches suivantes (ses onglets se chargent quand même). Avant, chaque recherche le redépliait. TabulaPix ne déplie plus jamais un groupe de lui-même ; « Replier les groupes après la recherche » les referme toujours tous.

## 3.6.12 — 24 novembre 2026 (Chrome Web Store)

- Aperçu de l’import : réimporter son propre export n’annonce plus « réglages remplacés par ceux du fichier » pour les agences fournies que vous aviez modifiées (ex. page de connexion ajoutée à Pixpalace) : les réglages étaient identiques, seulement enregistrés dans un autre ordre. L’import lui-même ne changeait rien.

## 3.6.11 — 24 novembre 2026 (Chrome Web Store)

- **L’import montre ce qui va changer.** En face de chaque élément, la confirmation compare désormais le fichier à votre configuration au lieu de décrire le fichier : juste après un export, le réimporter affiche « à ajouter : 0 · déjà présentes : 31 » et le bouton reste désactivé. En mode Remplacer, elle nomme les agences qui arrivent, celles qui sont retirées et celles dont les réglages (adresse, champ repéré…) seraient remplacés par ceux du fichier, et montre chaque réglage sous la forme « actuel → fichier ».
- **Le mode Ajouter rétablit les agences fournies que vous aviez supprimées** quand le fichier les a encore (avec la case, le dossier et les réglages qu’elles ont dans le fichier).
- **Réglages un par un** : langue, sous-domaine Pixpalace et groupes d’onglets se décochent séparément à l’import (tous cochés par défaut).
- Le **numéro de version** s’affiche en bas de la fenêtre, avant le lien vers le code source.

## 3.6.10 — 24 novembre 2026 (Chrome Web Store)

- **Choisir quoi importer, et comment.** Importer un fichier de configuration ne remplace plus forcément tout :
  - **quoi** : Agences, Cases cochées et agences masquées, Dossiers (avec leurs couleurs), Réglages — chacun avec ce que contient le fichier ;
  - **comment** : **Remplacer** (ce que vous cochez remplace le vôtre, le reste ne change pas ; tout coché = comme avant) ou **Ajouter** (seulement ce qui vous manque : les agences ajoutées du fichier que vous n’avez pas encore, ses dossiers, et un dossier pour vos agences qui n’en ont pas — rien de chez vous n’est retiré ni modifié).
- Le fichier de configuration comprend désormais l’option des groupes d’onglets (format 5).

## 3.6.9 — 23 novembre 2026 (Chrome Web Store)

- Mode Organiser : les pastilles de couleur d’un dossier replié s’affichent désormais sous son titre quand on clique sur sa couleur, au lieu de rester cachées dans le dossier replié ; le dossier reste replié.

## 3.6.8 — 22 novembre 2026 (Chrome Web Store)

- En faisant glisser une agence ou un dossier, la liste défile désormais d’elle-même pour atteindre une place hors de l’écran : près du bas de la fenêtre, ou vers le haut (sur l’en-tête qui reste en place), d’autant plus vite qu’on s’approche du bord. Vers le haut, la liste ne défilait plus du tout depuis que l’en-tête reste en haut (3.6.7), et dans la popup Chrome ne la faisait défiler dans aucun sens.

## 3.6.7 — 22 novembre 2026 (Chrome Web Store)

- Le haut de la fenêtre (mots-clés, bouton **Lancer la recherche**, boutons Organiser et Options) reste visible quand la liste des agences défile ; un filet le sépare de la liste dès qu’elle passe dessous.

## 3.6.6 — 22 novembre 2026 (Chrome Web Store)

- **Moins d’autorisations à l’installation** : Chrome n’annonce plus que « Consulter votre historique de navigation » (`tabs`, nécessaire pour réutiliser les onglets des agences).
  - Bloomberg, Abacapress et Pixpalace sont autorisées à la demande, comme les autres agences dont on remplit le champ de recherche (pastille et bandeau « à autoriser »). Les utilisateurs actuels gardent Bloomberg et Abacapress ; Pixpalace est à autoriser de nouveau, une fois, pour votre seul sous-domaine.
  - Les groupes d’onglets (`tabGroups`) ne sont demandés qu’en activant l’option, et rendus en la désactivant. Contrairement à ce qu’indiquait la 3.6.0, Chrome affichait bien un avertissement (« Afficher et gérer vos groupes d’onglets »). Si vous utilisiez déjà l’option, elle continue de fonctionner.
  - `clipboardWrite` est retiré : les mots-clés des agences « à coller » sont copiés dès le clic sur **Rechercher**, ce qui ne demande aucune autorisation.

## 3.6.5 — 21 novembre 2026 (Chrome Web Store)

- **Se connecter à une agence** : pour les agences qui ont une page de connexion (Sipa, livrée ainsi), une icône « Se connecter » apparaît au survol dans la liste, à côté de la poignée. Elle ouvre la page de connexion dans l’onglet de l’agence s’il est ouvert (et relance la dernière recherche de cet onglet une fois connecté), sinon dans un nouvel onglet, qui devient celui de l’agence. Toute agence peut recevoir une page de connexion dans son crayon (Détails techniques › Page de connexion), ou la perdre ; elle est gardée dans le fichier de configuration (format 4).
- **Sipa sans session** : une recherche ouverte sans être connecté à Sipa affichait une page noire. TabulaPix la reconnaît désormais au titre de l’onglet (« Sipa Press », sans « > Recherche »), ouvre la page de connexion de Sipa dans le même onglet et, dès que vous êtes connecté, relance la recherche. Une seule fois par recherche, et oublié au bout de 10 minutes ; une page de mot de passe oublié ou de création de compte en chemin n’est pas interrompue.

## 3.6.0 — 20 novembre 2026 (Chrome Web Store)

- **Groupes d’onglets par dossier** (option, désactivée par défaut, dans Options › Onglets) : les onglets de chaque dossier s’ouvrent dans un groupe d’onglets Chrome, au nom et à la couleur du dossier ; les agences sans dossier restent hors groupe ; une recherche suivante reprend le groupe du dossier s’il est encore ouvert (même renommé). Une seconde option replie les groupes après la recherche. Nouvelle autorisation `tabGroups`, pour laquelle Chrome n’affiche aucun avertissement. Les onglets d’agence épinglés restent épinglés, hors groupe, et un groupe qui contient l’onglet affiché n’est jamais replié.

## 3.5.8 — 19 novembre 2026 (Chrome Web Store)

- Le repérage du champ de recherche d’un site est plus robuste sur les sites « applications » modernes (ex. les bibliothèques spécialisées de la Ville de Paris) : les identifiants à petit compteur (`searchTextField_13`) et les classes générées courtes (`jss313`) ne sont plus enregistrés tels quels, car ils changent à chaque chargement ; TabulaPix utilise une description stable (ex. `input[type="search"]`, ou « identifiant qui commence par `searchTextField_` »). Les agences déjà repérées avec un tel identifiant remarchent : si `#nom_13` est introuvable, le champ dont l’identifiant commence par `nom_` est utilisé.

## 3.5.7 — 19 novembre 2026 (Chrome Web Store)

- Mode Organiser : au survol (ou au focus) d’un œil, l’icône montre l’état qu’on obtiendra en cliquant — œil barré pour masquer, œil ouvert pour réafficher. Juste après un clic, l’œil montre le nouvel état jusqu’à ce que la souris (ou le focus clavier) le quitte.

## 3.5.6 — 19 novembre 2026 (Chrome Web Store)

- **Nouvelle agence : Magnum** (dossier Reportage, décochée). Elle remplit le champ de recherche de son site : Chrome demande l’autorisation pour le site quand on la coche. Les utilisateurs existants la reçoivent avec la pastille « Nouveau », et si vous aviez déjà ajouté Magnum vous-même, c’est la vôtre qui est gardée.
- Mode Organiser : l’œil est maintenant contre la poignée (corbeille · crayon · œil) ; il ne bouge plus quand les autres outils apparaissent au survol dans la popup — la corbeille venait se placer sous la souris quand on voulait réafficher une agence masquée. Même ordre sur les titres de dossier.
- L’info-bulle du bouton Organiser dit maintenant « Organiser et modifier », puisqu’on y modifie, masque et supprime aussi les agences ; mode actif, les lecteurs d’écran entendent aussi le « Terminé » affiché.

## 3.5.5 — 13 novembre 2026 (Chrome Web Store)

- Quand le site d’une agence renvoie l’onglet ouvert par TabulaPix vers sa page de connexion sur une autre adresse (Hans Lucas, par exemple), une nouvelle recherche réutilise maintenant cet onglet au lieu d’en ouvrir un à chaque fois. Seules comptent les redirections juste après l’ouverture : un onglet que vous emmenez vous-même vers un autre site n’est jamais repris.
- Le script d’arrière-plan ne réécrit plus son stockage de session à chaque chargement de page dans des onglets sans rapport.

## 3.5.4 — 13 novembre 2026 (Chrome Web Store)

- Options : les agences fournies mises de côté parce que vous aviez déjà la même (ajoutée à la main) ne sont plus listées dans « Agences retirées de la liste », et **Restaurer** ne les fait plus revenir en doublon ; si vous supprimez la vôtre, celle fournie redevient restaurable. Le récapitulatif d’import ne les compte plus non plus comme supprimées.

## 3.5.3 — 13 novembre 2026 (Chrome Web Store)

- **Masquer un dossier** avec son œil en mode Organiser, comme une agence : le dossier et ses agences disparaissent de la liste et ne sont jamais cherchés, leurs cases cochées étant gardées pour quand on le réaffiche. Les dossiers masqués n’apparaissent, grisés, qu’en mode Organiser, et gardent leur place dans l’ordre des dossiers.
- Un dossier dont toutes les agences sont masquées n’apparaît plus en usage courant (il reste visible en mode Organiser) ; un dossier vraiment vide reste affiché, pour y déposer des agences.
- Dans l’éditeur d’agence, les dossiers masqués sont signalés « (masqué) » dans le menu Dossier.
- Fichier de configuration, format version 3 : les dossiers portent `hidden` (les versions plus anciennes l’ignorent).

## 3.5.2 — 12 novembre 2026 (Chrome Web Store)

- Les dossiers livrés jamais renommés suivent désormais la langue de l’interface (Actualité ↔ News…) ; un nom choisi par l’utilisateur reste tel quel.
- Corrections (audit du code) : une future agence fournie ne mélangera plus la liste de qui a installé la 3.5 sans jamais réordonner (l’ordre de la 3.4.1 ne sert qu’aux utilisateurs venant d’avant les dossiers livrés) ; « Essayer » dans l’éditeur d’agence demande l’autorisation du site quand une agence qui remplit un champ ne l’a pas encore, au lieu d’échouer ; glisser un dossier n’affiche plus la zone vide « Sans dossier » ; le compteur de la pastille « Nouveau » n’est plus réécrit à chaque ouverture quand il est vide ; la ligne d’aide du mode Organiser a une zone cliquable de 24 px.

## 3.5.1 — 12 novembre 2026 (Chrome Web Store)

- **Pastille « Nouveau »** sur les agences arrivées avec une mise à jour (pas à la première installation), dans la couleur de leur dossier : elle reste cinq ouvertures de TabulaPix et disparaît dès qu’on coche ou déplace l’agence.

## 3.5.0 — 12 novembre 2026 (Chrome Web Store)

- **14 nouvelles agences** : Divergence, Hans Lucas, Myop, Signatures, Vu', AgencesONline, Bestimage, Bureau 233, Phototélé, Starface, Alamy, Unsplash, Gamma-Rapho, Photo12. Celles qui remplissent le champ de recherche de leur site demandent l’autorisation de Chrome quand on les coche : aucune nouvelle autorisation n’est demandée à l’installation ni à la mise à jour.
- **Dossiers livrés** : à l’installation, les agences arrivent rangées dans Actualité, Reportage & auteurs, Agrégateurs, People, Stock et Archives. Qui n’a encore créé aucun dossier reçoit une fois ce même rangement, en gardant ses cases, ses agences masquées et son ordre ; qui a déjà ses dossiers les garde intacts, et les nouvelles agences arrivent décochées en fin de liste.
- Les sites à autoriser (bandeau, pastilles, « À régler ») ne concernent plus que les agences cochées.
- « Sans dossier » n’est plus affiché quand il est vide, sauf pendant un glisser (pour y déposer une agence) ; un nom de dossier trop long pour la popup s’affiche en entier au survol.
- Une agence fournie arrivant avec une mise à jour ne fait plus doublon avec une agence que l’utilisateur avait déjà ajoutée à la main (même adresse, paramètres compris hors mots-clés, ou même site et même nom) : la sienne est gardée, et celle fournie est mise de côté comme une agence supprimée (Restaurer dans les options).

## 3.4.1 — 11 novembre 2026 (Chrome Web Store)

- **Réordonner à tout moment**, sans passer par le mode Organiser : au survol d’une agence ou d’un dossier, sa poignée apparaît pour le faire glisser ; Alt + ↑ / ↓ sur une case marche aussi à tout moment.
- Un clic sur le titre d’un dossier le replie ou le déplie ; seule sa case coche ou décoche ses agences (plus de « tout coché » par mégarde).
- Le survol d’une agence surligne sa ligne aussi en mode normal, comme en mode Organiser.
- Pendant un glisser, la ligne reste saisie là où on l’a prise, au lieu de sauter pour placer sa case sous le pointeur.
- Import : la confirmation est maintenant un encadré d’avertissement bien visible dans la page (au lieu d’une fenêtre du navigateur), qui précise que la configuration actuelle sera entièrement remplacée et détaille le contenu du fichier, nombre de dossiers compris.
- Changer de langue dans les options traduit aussi le bloc « À régler », la ligne du raccourci clavier et une confirmation d’import ouverte.
- Dossier vide : la même indication dans les deux modes (« Glissez une agence sur le titre du dossier. »).
- Pied de page : les deux lignes de la signature sont rapprochées, avec les mêmes zones cliquables.
- Mode Organiser : la ligne d’aide est allégée (« Glissez pour ranger · Échap ») ; le raccourci clavier Alt + ↑ / ↓ reste expliqué dans l’aide dépliable, et il est désormais annoncé par les lecteurs d’écran sur chaque case.

## 3.4.0 — 10 novembre 2026 (Chrome Web Store)

- **Dossiers d'agences** (agences filaires, agences d'auteurs, agences de service de presse…), affichés en blocs chacun dans sa couleur (9 couleurs). La case d'un dossier coche ou décoche toutes ses agences, et est à moitié cochée quand seules certaines le sont ; le compteur ressort quand un dossier replié contient des agences cochées. Les dossiers se replient et se réordonnent ; tout est conservé dans le fichier de configuration exporté (format version 2, toujours lisible par la 3.3.0, qui garde les dossiers mais pas leur couleur).
- **Mode Organiser** (icône liste en haut) : poignées de glisser-déposer, dossiers renommés sur place, couleur, suppression, création en bas de la liste. En usage courant, la liste ne montre que les noms et les cases. Une agence est rangée dans un dossier quand on la lâche sur son titre (surligné), Échap annule un glisser, et Alt + ↑ / ↓ fait aussi passer une agence d'un dossier à l'autre et déplace les dossiers.
- **Tout ce qui concerne les agences se fait dans la liste**, en mode Organiser : masquer ou réafficher (œil ; les agences masquées y apparaissent grisées), modifier (crayon), supprimer (corbeille), **+ Ajouter une agence** en bas de la liste, qui ouvre l'écran d'ajout et de modification (← Retour revient à la liste). Les dossiers ne se gèrent plus que là. Les options (⚙) ne gardent que la langue, le sous-domaine Pixpalace, la sauvegarde et l'import, la restauration des agences fournies supprimées et la configuration d'usine.
- **Les agences fournies se modifient comme les autres** : en modification, le formulaire vient d'abord et la détection est repliée en « Re-détecter l'adresse » ; Bloomberg, Abacapress et Pixpalace peuvent maintenant aussi être re-détectées, passer à une adresse de recherche ou changer de site (leur champ y est alors repéré à nouveau). Exporté en `fill: false` pour une agence passée à une adresse de recherche.
- **Bouton de recherche juste sous les mots-clés**, avec le nombre d'onglets.
- **Sites encore à autoriser détectés** : une agence qui remplit le champ de recherche de son site sans l'autorisation de Chrome (configuration importée, autorisation refusée ou retirée) est signalée par un bandeau au-dessus de la liste et une pastille « à autoriser », avec un bouton **Autoriser** ; le bouton des options reste aussi disponible. À l'import, l'autorisation est demandée tout de suite quand Chrome le permet. La confirmation d'import est plus courte.
- Liste redessinée : hiérarchie typographique plus nette, cases alignées, icônes dessinées, cibles de clic agrandies, petits textes agrandis.
- Corrections (audit du code) : une recherche lancée depuis l'onglet ouvert pour un import n'échoue plus en silence ; la détection ne remplace plus des mots-clés présents dans le nom du site (ex. « photos » sur photos.example.net) ; une agence ajoutée supprimée ne laisse plus de traces (case, ordre, dossier) ; les autorisations de sites devenues inutiles sont retirées après chaque changement (suppression, passage à une adresse de recherche, retour à l'original, import), et un import demande aussi les sites des agences fournies déplacées ; une autorisation refusée ne déclenche plus le repérage plus tard.
- Couleurs alignées sur l’icône : le même rouge signal pour le bouton de recherche, le focus et le bandeau de repérage sur les sites (il différait légèrement) ; l’icône à côté du nom en haut ; cases hors dossier en noir d’encre au lieu du bleu du navigateur ; thème sombre avec un focus et des couleurs d’état éclaircis.
- Mise en page : en mode Organiser dans la popup, les outils d’une ligne (œil, crayon, corbeille) apparaissent au survol ou au focus de cette ligne, et les noms ne sont plus tronqués (les agences masquées gardent leur œil barré ; la colonne, plus large, affiche tout) ; une seule colonne de cases pour les agences dans et hors dossier ; Tout / Aucune rapprochés de la liste plutôt que du bouton de recherche.
- Finitions : l’éditeur d’agence et les options utilisent les mêmes champs et boutons que la liste (plus de contrôles au style par défaut du navigateur) ; icônes dessinées au lieu de ✓ / ○ pour le repérage (état aussi lu par les lecteurs d’écran) ; zones cliquables agrandies pour les liens et sections repliables ; petits textes passés à 12 px ; plus de trous laissés par les zones de message vides ; deux arrondis (contrôles, blocs) plus les pastilles ; icônes dessinées pour les avertissements de la détection et « Retour » ; le lien vers le code source du pied de page a une zone cliquable de 24 px ; espaces insécables avant « : », « ? », « ! », « ; » et dans les guillemets.
- Bandeau de repérage sur les sites : se fait glisser n’importe où à la souris (⇅ le déplace toujours en haut / en bas) ; liseré blanc pour bien le distinguer sur une page sombre.
- Surbrillance après l’ajout ou la modification d’une agence ou la création d’un dossier : quatre éclats verts brefs et secs, le dernier tenu puis estompé (seulement le fondu si le système demande moins d’animations) ; le rythme ne se casse plus quand la liste est reconstruite plusieurs fois de suite.
- Robustesse et accessibilité : contrastes suffisants en thème sombre partout (exemples dans les champs, messages de réussite et d’erreur, « Rétablir la configuration d’usine ») ; lisible en mode contraste élevé de Windows (contours des dossiers, bouton « Terminé », pastilles de couleur) ; noms en écriture de droite à gauche affichés correctement ; message quand toutes les agences sont masquées ; message au lieu d’un échec silencieux si les onglets ne peuvent pas s’ouvrir (extension en cours de rechargement) ; une double Entrée ne crée qu’un dossier ; zone principale et formulaire de recherche nommés pour les lecteurs d’écran.
- Après la troisième critique de design : l’ajout d’une agence résume l’étape 1 en une ligne une fois la détection faite, avec un seul bouton principal à la fois (Repérer, puis Ajouter) et la mention « mots-clés absents de l’adresse » en avertissement ; le mode Organiser a sa propre icône (liste), le crayon ne sert plus qu’à modifier une agence ; supprimer une agence ou un dossier est immédiat, avec une ligne **Annuler** à sa place pendant quelques secondes, au lieu d’une fenêtre de confirmation ; noms de dossier en entier en mode Organiser, pastille de couleur devant le nom ; Échap revient en arrière depuis l’éditeur et les options ; chaque liste d’agences porte le nom de son dossier pour les lecteurs d’écran ; sélection de texte neutre et croix d’effacement à l’encre dans le champ de recherche.
- Après la deuxième critique de design : l’ajout d’une agence part de l’onglet ouvert (adresse, et mots-clés s’ils correspondent à votre dernière recherche ou au paramètre de recherche de l’adresse) ; les titres de dossier gardent leur apparence en mode Organiser (majuscules, pastille de couleur toujours visible, nom visiblement modifiable) ; rouge réservé au bouton de recherche (œil des agences masquées en gris, cadre « remplir le champ » neutre, bouton « Recherche en pause » neutre pendant l’organisation, survol « danger » dans la couleur d’erreur) ; **Alt + Maj + Y** ouvre TabulaPix ; Alt + ↑ / ↓ ne déplace les agences qu’en mode Organiser, avec annonces pour lecteurs d’écran ; aide du mode Organiser sur une ligne, détail à la demande ; compteurs de dossier lus « 2 sur 3 cochées » ; champs dans la police de l’interface.
- Chaque message s’affiche maintenant à côté de sa cause : erreurs de nom de dossier sous le champ (nouveau dossier) ou sur le champ lui-même (renommage) ; erreurs de saisie de l’éditeur d’agence (nom, adresse, modèle, encodage) sous le champ en cause dès qu’il a été modifié, au lieu de seulement dans l’info-bulle du bouton grisé ; messages du repérage sous « Repérer le champ sur le site » au lieu du bas de l’éditeur ; résultat de la re-détection sous « Re-détecter » en modification ; erreurs du bouton colonne juste sous l’en-tête. Les champs de saisie montrent leur focus à l’encre plutôt qu’en rouge, pour ne pas le confondre avec une erreur.
- Barre latérale : la colonne ne garde plus de connexion permanente avec le script d’arrière-plan (source de l’erreur « Receiving end does not exist » dans chrome://extensions) ; elle signale son ouverture, et la fermeture est détectée par Chrome ou au changement d’onglet ou de fenêtre suivant.
- Barre latérale : le bouton « Garder ouvert » devient une icône comme les autres ; tant que la colonne est ouverte, l'icône de la barre d'outils agit sur elle au lieu d'ouvrir une popup par-dessus.
- Autorisations de sites : le site dont le champ vient d'être repéré pour une agence en cours d'ajout n'est plus retiré avant l'enregistrement de cette agence ; les autorisations devenues inutiles après une suppression dont le délai d'annulation a été interrompu (popup fermée) sont retirées à l'ouverture suivante de TabulaPix.
- Barre latérale : le pied de page (liens vers jeremie.eu et le code source) reste désormais collé au bas de la fenêtre.
- Après la critique de design des options : chaque réglage est enregistré dès qu'on quitte le champ ou qu'on appuie sur Entrée (« ✓ Enregistré » à côté du libellé ; plus de bouton Enregistrer), et changer de langue ne perd plus une valeur en cours de saisie ; un sous-domaine Pixpalace invalide est signalé sous le champ ; un bloc **À régler** en haut nomme les agences dont le site reste à autoriser, avec **Autoriser ces sites** ; nouvelle section **Accès rapide** (raccourci clavier et lien pour le changer, bouton colonne) ; les agences fournies supprimées sont nommées ; hiérarchie plus nette (titres de section au-dessus des libellés) et textes raccourcis.

## 3.3.0 — 7 novembre 2026 (Chrome Web Store)

- **Supprimer n'importe quelle agence**, y compris celles fournies ; les agences fournies supprimées peuvent être restaurées.
- **Renommer n'importe quelle agence**, y compris celles fournies (« Rétablir l'original » remet le nom d'origine).
- **Exporter / importer la configuration** dans un fichier JSON, pour la garder hors de l'extension ou la partager entre collègues ; chaque agence importée est vérifiée, avec un récapitulatif avant de remplacer ; un bouton autorise les sites nécessaires aux agences importées qui remplissent un champ. Le format est versionné et compatible dans les deux sens (les versions plus anciennes et plus récentes lisent les fichiers les unes des autres, en ignorant ce qu'elles ne connaissent pas) ; les dossiers d'agences (`folders`, `folder`) sont déjà conservés à l'import et à l'export, en vue de la fonction de dossiers prévue.
- Bouton **Rétablir la configuration d'usine**.
- Documentation : README et journal des versions en anglais (`README.md`, `CHANGELOG.md`) et en français (`README.fr.md`, `CHANGELOG.fr.md`) ; règle de numérotation des versions.

## 3.2.0 — 6 novembre 2026 (Chrome Web Store)

- **Reuters en deux versions**, selon le contrat Reuters Connect :
  - **Reuters (points)** : l'ancienne agence « Reuters », renommée (cases et ordre conservés). Interface classique, qui affiche le solde des comptes au crédit de points.
  - **Reuters (standard)** : nouvelle agence pour les comptes sans points (téléchargement libre, paiement à la publication), interface « app ».
- **Agences masquées par défaut** : Reuters (standard) et AFP (forum) sont masquées à l'installation comme lors de la mise à jour ; elles s'affichent dans ⚙ → Agences affichées. Le choix de l'utilisateur est ensuite respecté.
- Lien vers la fiche du Chrome Web Store dans le README.

## 3.1.1 — 5 novembre 2026 (Chrome Web Store, première publication)

Première version publiée sur le Chrome Web Store.

- Une recherche, toutes vos agences photo : un onglet par agence, ouvert en arrière-plan, avec vos propres comptes ; réutilisation de l'onglet d'une agence déjà ouverte ; dernière recherche mémorisée.
- Agences fournies : Reuters, AFP (news et forum), Bloomberg, Sipa, Getty Images (Creative et Actu), Shutterstock, Adobe Stock, Abacapress, Rea, Pixpalace, MaxPPP. Ordre personnalisable par glisser-déposer, agences masquables.
- Remplissage automatique du champ de recherche pour les sites dont l'adresse ne contient pas la recherche (Bloomberg, Abacapress, Pixpalace), avec possibilité de **refaire le repérage** si un site change sa page.
- **Ajout d'agences** guidé : détection automatique des mots-clés dans l'adresse (en clair, avec des tirets, ou encodés : URL, hexadécimal, base64, gzip), ou repérage du champ de recherche directement sur le site ; bouton « Essayer ». Agences fournies modifiables, avec retour à l'original.
- Colonne latérale (« Garder ouvert ») pour enchaîner les recherches.
- Interface en **français et en anglais**, selon la langue du navigateur ou au choix.
- Aucune collecte de données, aucune requête réseau ; autorisation d'accès à un site supplémentaire demandée au cas par cas.

## Versions de développement (non publiées)

Avant la première publication, les versions se sont succédé rapidement (une par modification) :

- **3.0.x – 3.1.0** (5 novembre 2026) : traduction anglaise et choix de la langue, audit du code et corrections (dont le délai de Bloomberg), lien vers le code source, nouveau repérage des agences fournies.
- **2.x** (4–5 novembre 2026) : réglages complets dans l'extension (agences masquées, modifiées, ajoutées), détection automatique, repérage du champ sur site, parcours d'ajout guidé, nouveau nom **TabulaPix** (anciennement Wire Sweep).
- **1.x** (4 novembre 2026) : premières versions (Wire Sweep) — recherche sur une douzaine d'agences, remplissage de champ pour Bloomberg, Abacapress et Pixpalace, réutilisation des onglets, colonne latérale, icône, réglage du sous-domaine Pixpalace.
