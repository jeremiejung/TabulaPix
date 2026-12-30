# Politique de confidentialité — TabulaPix

*English version below.*

Dernière mise à jour : 28 décembre 2026

TabulaPix est une extension Chrome qui lance une même recherche sur plusieurs sites d'agences photo, en ouvrant un onglet par agence.

## Aucune collecte de données

- TabulaPix **ne collecte, ne transmet et ne vend aucune donnée**. L'extension n'a ni serveur, ni compte, ni outil de mesure d'audience.
- L'extension **ne fait aucune requête réseau, sauf les fonds de carte quand vous utilisez le carnet de photographes** (voir « Carnet de photographes » ci-dessous) : sa politique de sécurité interdit toute requête de script (`connect-src 'none'`). Elle se contente d'ouvrir des onglets vers les sites des agences que vous avez choisies, comme si vous tapiez leur adresse vous-même.
- TabulaPix **ne lit pas le contenu des pages** que vous visitez, ni vos mots de passe, ni vos cookies.

## Ce qui est enregistré, et où

Les éléments suivants sont enregistrés **uniquement dans Chrome, sur votre ordinateur** (`chrome.storage.local`), pour que TabulaPix se souvienne de vos réglages. Ils ne quittent jamais votre ordinateur :

- les agences cochées, leur ordre, les agences masquées, les sélections enregistrées (un nom et une liste d'agences) ;
- les agences que vous avez ajoutées ou modifiées (nom, adresse de recherche, emplacement du champ et du bouton de recherche sur leur site) ;
- votre dernière recherche (une seule, pas d'historique) ;
- vos réglages (langue, sous-domaine Pixpalace).

Pendant une recherche, les mots-clés à taper dans le champ d'un site sont gardés en mémoire de session (effacée à la fermeture de Chrome).

Désinstaller TabulaPix efface toutes ces données.

**Fichier de configuration** : le bouton « Exporter » enregistre ces réglages (sans vos recherches) dans un fichier, à l'endroit que vous choisissez sur votre ordinateur. TabulaPix ne l'envoie nulle part ; c'est vous qui décidez de le conserver ou de le partager. « Importer » lit un tel fichier localement.

## Carnet de photographes (facultatif)

Le carnet est **désactivé par défaut** : tant que vous ne l'activez pas dans les options, TabulaPix n'affiche pas son bouton et ne charge aucun fond de carte.

- **Contenu** : pour chaque photographe, nom, prénom, email, téléphone, jusqu'à 5 lieux, un site web, jusqu'à 5 liens et des notes (texte libre). Un lieu est une ville et son pays, ou un pays entier ; son point sur la carte est celui de la ville, sauf s'il a été placé à la main ou importé d'une fiche contact qui contenait des coordonnées. Il n'y a pas de champ pour l'adresse postale.
- **Chiffrement** : les fiches sont chiffrées sur votre ordinateur en **AES-256-GCM**, avec une clé tirée de votre phrase secrète par **Argon2id** (64 Mio de mémoire, 3 passes, sel aléatoire), un calcul volontairement lent et gourmand en mémoire qui rend coûteux l'essai de phrases en masse. Un carnet plus ancien (clé tirée par PBKDF2-SHA-256) reste lisible et passe à Argon2id au premier déverrouillage. Seule l'enveloppe chiffrée est enregistrée, dans `chrome.storage.local` ; les fiches ne sont jamais enregistrées en clair, ni envoyées nulle part.
- **Phrase secrète** : elle n'est enregistrée nulle part. **Il n'existe aucune récupération** : sans la phrase secrète, les fiches sont perdues. « Effacer le carnet » permet de repartir de zéro.
- **Verrouillage** : le carnet se verrouille après 1 heure d'inactivité (réglable : 15 minutes, 1 heure, 4 heures, ou seulement à la fermeture de l'onglet, dans les Options et dans les Réglages du carnet) et à la fermeture de son onglet. Les fiches en clair ne vivent qu'en mémoire, dans la page du carnet. Pendant ce délai, recharger la page ne redemande pas la phrase : la clé tirée (jamais la phrase) reste dans la mémoire de session de Chrome (`chrome.storage.session`, réservée aux pages de l'extension), jamais sur le disque, jusqu'au verrouillage, à l'expiration du délai ou à la fermeture du navigateur ; avec « À la fermeture de l'onglet », rien n'y est gardé. Un code de fiches collé dans les Options y attend seulement le temps d'ouvrir le carnet : il est oublié au bout de 10 minutes, ou dès que le carnet est désactivé ou effacé. De même, le carnet chiffré d'un fichier de configuration importé en « Ajouter » y attend d'être ouvert dans le carnet (retiré après l'ajout ou l'annulation), et un code d'agences collé dans le carnet y attend d'être repris par TabulaPix (oublié au bout de 10 minutes) ; tous deux sont retirés quand le carnet est désactivé ou effacé.
- **Fonds de carte** : c'est la seule requête réseau de TabulaPix. La carte charge des images depuis `tile.openstreetmap.org` par défaut (l'adresse se change dans les options). Les images peuvent se charger dès l'ouverture de la page du carnet, avant même le déverrouillage ; seule la vue par défaut (monde ou Europe) est alors demandée. Le serveur reçoit les images demandées, donc la zone affichée, ainsi que l'adresse IP et les informations habituelles d'une requête ; il ne reçoit jamais les fiches. Ouvrir une fiche centre la carte sur son lieu : le serveur peut donc voir à peu près quels lieux vous consultez. La carte affiche la mention « © contributeurs OpenStreetMap ». Les requêtes de tuiles vers `tile.openstreetmap.org` portent l'en-tête `Referer: https://tabulapix.com/`, pour qu'OpenStreetMap puisse reconnaître TabulaPix, comme le demande sa politique d'usage des tuiles ; rien d'autre n'est ajouté. Cela demande une autorisation facultative, proposée seulement quand vous activez le carnet (voir « Autorisations »). Le serveur de fonds de carte (OpenStreetMap par défaut, ou celui réglé dans les options) applique ses propres conditions d'usage et sa propre politique de confidentialité. Tout le reste (la liste, la recherche d'un lieu, le tri par distance) fonctionne sans réseau : les lieux viennent d'une liste embarquée, GeoNames « cities500 » (lieux de plus de 500 habitants, CC BY 4.0).
- **Itinéraire** : quand un lieu de départ est choisi, chaque fiche placée sur la carte a un bouton « Itinéraire ». Il ouvre openstreetmap.org dans un onglet, avec le point de départ et le point le plus proche de la fiche ; rien n'est envoyé sans ce clic. L'adresse ne porte que ces deux points, ni nom ni autre champ de la fiche. C'est une page web ouverte à votre demande, comme un lien : elle relève de la politique de confidentialité d'OpenStreetMap, et l'extension elle-même ne fait aucune requête.
- **Site web et liens d'une fiche** : ils s'affichent comme de simples liens, en https seulement. Rien n'est chargé ni vérifié en ligne : un lien s'ouvre dans un onglet seulement quand vous cliquez dessus, sans indiquer de quelle page il vient (`rel="noopener noreferrer"`). Le site ouvert relève alors de sa propre politique de confidentialité.
- **Export et import** : « Exporter » enregistre un fichier `.json` chiffré, qui s'ouvre avec la phrase secrète du carnet ou avec une autre phrase, à transmettre séparément du fichier. « Importer » le lit localement ; TabulaPix ne l'envoie nulle part.
- **Partage d'une fiche** : une « Fiche contact (.vcf) » est **en clair** ; elle n'est créée que si vous la choisissez, et enregistrée sur votre ordinateur. TabulaPix ne l'envoie nulle part : c'est vous qui la transmettez.
- **Code à coller** : un code de fiches **non chiffré** (« Chiffrer avec une phrase » décoché) est **lisible par toute personne qui le voit** ; chiffré, il ne s'ouvre qu'avec sa phrase. TabulaPix ne l'envoie nulle part : il n'est pas affiché, et n'est copié dans le presse-papiers que si vous cliquez sur « Copier le code ».
- **Contacts vCard** : un fichier `.vcf` choisi avec « Importer… » ou déposé sur la page du carnet est lu localement et n'est jamais envoyé.
- **Sauvegarde** : l'export complet de la configuration peut inclure le carnet, toujours chiffré (l'enveloppe telle qu'elle est enregistrée, jamais les fiches en clair ni la phrase secrète), avec l'état d'activation du carnet et l'adresse du serveur de cartes ; il se rouvre avec la phrase secrète utilisée lors de l'export. Les codes de partage ne contiennent jamais le carnet.
- **Effacement** : décocher l'option dans les options masque le carnet mais **le conserve** (chiffré). « Effacer le carnet » le supprime définitivement ; « Rétablir la configuration d'usine » l'efface aussi.

AES-256 est un chiffrement symétrique : on estime que les ordinateurs quantiques connus ou prévisibles en réduisent la sécurité sans la ruiner (de l'ordre de 128 bits). Cela ne dispense pas de choisir une phrase secrète longue, qui reste le point faible.

## Configuration de la rédaction (facultative)

Cette fonction est **désactivée par défaut** : tant que la case « Configuration de la rédaction » n'est pas cochée dans les options, TabulaPix ne lit aucun fichier.

- **Lecture** : TabulaPix lit un fichier que vous choisissez, sur votre ordinateur ou dans un dossier partagé (lecteur réseau), et **n'envoie rien**. La fonction n'ajoute aucune autorisation à l'extension ; Chrome peut vous demander d'autoriser l'accès à ce fichier.
- **Quand** : fichier relié, il est relu à chaque ouverture de TabulaPix ou de ses Options (sur le disque ou le lecteur réseau, aucun réseau), seulement si Chrome l'autorise sans rien demander, et n'est vérifié que si sa date de modification a changé ; ou quand vous cliquez sur « Vérifier maintenant ». Quand le navigateur ne permet pas de relier un fichier (Brave par défaut), vous l'importez à la main. Si le fichier ne peut pas être lu (dossier partagé non connecté, par exemple), la lecture est retentée à l'ouverture suivante ; le message ne s'affiche qu'une fois par jour.
- **Code d'invitation** : votre rédaction l'envoie à part du fichier, et vous le collez une fois. Il contient l'empreinte de la clé de la rédaction (la plus haute de sa chaîne d'admins) et la clé de lecture du carnet de la rédaction : c'est un secret partagé par l'équipe. Tant que l'ordinateur n'est pas relié, le code collé et le fichier choisi attendent dans la mémoire de session de Chrome (jamais sur le disque), pour qu'une fenêtre fermée en route ne les perde pas ; ils en sont retirés une fois relié, à « Annuler », à « Délier », case décochée ou à la fermeture de Chrome.
- **Vérification** : le fichier est signé (Ed25519), et TabulaPix contrôle lui-même que la clé qui signe est celle de l'empreinte du code, ou un admin ajouté par elle. Un fichier non signé, modifié, signé par une clé inconnue, d'une autre rédaction ou plus ancien n'est pas appliqué. La signature garantit d'où vient le fichier ; elle ne cache pas son contenu.
- **Ce qui est gardé sur votre ordinateur** : une référence au fichier relié, le nom et l'identifiant de la rédaction, les clés publiques de confiance, le numéro de version, la date de la dernière vérification et la dernière configuration appliquée, pour comparer avec la suivante.
- **Carnet de la rédaction** : il est chiffré dans le fichier, et s'ouvre avec la clé de lecture du code d'invitation. Cette clé reste dans la mémoire de session de Chrome jusqu'à la première application des fiches de la rédaction, puis elle est gardée dans votre carnet chiffré ; si Chrome se ferme avant, le code est à coller de nouveau. Appliquées, les fiches sont rangées dans votre carnet chiffré ; TabulaPix ne les enregistre pas en clair ; elles ne partent pas dans vos exports complets ni vos sauvegardes. Une fiche que vous choisissez de partager seule part comme une fiche personnelle (un code non chiffré ou une fiche contact .vcf sont en clair).
- **Délier** oublie le fichier, les clés de confiance, la clé de lecture en mémoire de session, les fiches de la rédaction pas encore reprises par le carnet et la dernière configuration gardée pour comparer ; ce qui a été appliqué reste. « Retirer les fiches de la rédaction » enlève les fiches de la rédaction de votre carnet, avec la clé de lecture gardée.
- **« Rétablir la configuration d'usine… »** efface aussi la liaison avec la rédaction et, pour un admin, la clé de signature et le carnet de la rédaction : gardez une sauvegarde de vos droits d'admin.
- **Si vous partagez la configuration de votre rédaction** : la clé de signature est créée sur votre ordinateur. Elle est gardée, avec la clé de lecture et le carnet de la rédaction, dans votre carnet de photographes chiffré, sous la phrase secrète de ce carnet ; ils ne partent ni dans ses exports ni dans ses partages. Le fichier est écrit à l'emplacement que vous choisissez, ou téléchargé. Au premier partage, vous choisissez un dossier : TabulaPix y regarde seulement si un fichier du nom proposé existe déjà (il n'est alors jamais remplacé), puis y crée le sien. Reprendre la dernière version partagée applique sa configuration sur votre ordinateur, comme chez l'équipe (vos cases cochées, éléments masqués et dossiers repliés restent les vôtres) ; la dernière version partagée ou reprise est gardée, sans chiffrement, pour compter vos changements et les ajouter à la version d'un autre admin. **La configuration partagée n'est pas chiffrée** : elle est lisible par qui a accès au fichier (agences et leurs adresses, dossiers, sélections, réglages, noms des signataires), et ne peut pas être modifiée sans que la signature le montre. Seules les fiches y sont chiffrées, avec la clé de lecture. La sauvegarde des droits d'admin est un fichier chiffré par une phrase choisie au moment de sauvegarder ; elle contient la clé de signature (et la clé de lecture, avec l'empreinte de la clé du code d'invitation), pour partager encore depuis un autre ordinateur sans autre secret. Au premier partage, seul le nom du dossier choisi est regardé, pour signaler un dossier qui semble personnel. L'emplacement du fichier que vous indiquez pour l'équipe (par exemple « Partage réseau › Photo › TabulaPix ») est gardé sur votre ordinateur, sans chiffrement, et écrit dans le message à copier pour l'équipe.
- **Effacer ou remplacer le carnet de photographes** efface aussi ce qu'il contient pour la rédaction : « Effacer le carnet » (y compris après une phrase oubliée) ou un import qui remplace le carnet font perdre vos droits d'admin et les fiches pas encore partagées, et TabulaPix le signale avant : sauvegardez vos droits d'admin (« Sauvegarder mes droits d'admin… »).
- **Aucune phrase secrète n'est récupérable**, ni celle du carnet ni celle du fichier de sauvegarde. Le code d'invitation, lui, reste affiché à l'admin, qui peut le redonner ou le changer (au départ d'une personne, par exemple) ; un changement vaut à partir du partage suivant. **Après le retrait d'un admin, changez le code d'invitation** : l'admin retiré ne pourra plus lire les fiches partagées ensuite. Les ordinateurs déjà reliés refusent ses fichiers dès le partage qui contient le retrait ; un ordinateur qui se relie pour la première fois, lui, fait confiance à la chaîne d'admins du fichier qu'on lui indique : indiquez toujours le fichier à son emplacement habituel.
- Le fichier de la rédaction ne contient aucun identifiant ni mot de passe d'agence.

## Sites des agences

Les recherches s'ouvrent sur les sites des agences, avec vos propres comptes : ces sites reçoivent vos mots-clés comme pour toute recherche faite à la main, et appliquent leur propre politique de confidentialité.

## Autorisations

- **Onglets** (`tabs`) : ouvrir les recherches et réutiliser l'onglet d'une agence déjà ouverte. Les adresses des onglets sont lues au moment de la recherche, jamais enregistrées ni transmises. Pour les agences qui le prévoient (Sipa), le titre de l'onglet de l'agence est lu à la fin du chargement de la recherche, pour reconnaître une page affichée sans session et ouvrir la page de connexion ; il n'est ni enregistré ni transmis.
- **Groupes d'onglets** (`tabGroups`, facultative) : demandée seulement quand vous activez l'option, pour ranger les onglets de chaque dossier dans un groupe d'onglets nommé. Rien n'est lu ni transmis.
- **Accès à certains sites** (`scripting` et accès facultatif, demandé site par site) : uniquement pour les agences dont il faut remplir le champ de recherche (Bloomberg, Abacapress, Pixpalace… ou une agence que vous ajoutez), pour y taper les mots-clés et cliquer sur leur bouton. Retiré quand vous supprimez l'agence.
- **Fonds de carte du carnet** (`declarativeNetRequestWithHostAccess` et accès facultatif à `tile.openstreetmap.org`) : l'accès est demandé seulement quand vous activez le carnet de photographes. Il sert uniquement à ajouter l'en-tête `Referer: https://tabulapix.com/` aux images de carte que les pages de TabulaPix demandent à `tile.openstreetmap.org` ; les pages que vous visitez ne sont jamais modifiées, et rien d'autre n'est ajouté ni lu. Sans cet accès, OpenStreetMap refuse les fonds de carte et la carte les affiche comme bloqués ; la liste, la recherche et les distances fonctionnent quand même. Décocher le carnet rend cet accès ; « Rétablir la configuration d'usine » le retire aussi.
- **Menu de l'icône** (`contextMenus`) : ajouter « Carnet de photographes » au clic droit sur l'icône de TabulaPix, seulement quand le carnet est activé. Rien n'est lu.
- **Stockage** (`storage`), **panneau latéral** (`sidePanel`) : vos réglages, afficher TabulaPix dans la colonne latérale. La copie des mots-clés pour les sites où il faut les coller se fait au clic, sans autorisation particulière.

## Contact

Jérémie Jung — https://www.jeremie.eu/ — code source et signalements : https://github.com/jeremiejung/TabulaPix

---

# Privacy policy — TabulaPix

Last updated: 28 December 2026

TabulaPix is a Chrome extension that runs the same search on several picture agency websites, opening one tab per agency.

## No data collection

- TabulaPix **does not collect, transmit or sell any data**. The extension has no server, no account and no analytics.
- The extension **makes no network requests, except for map tiles when you use the photographer address book** (see “Photographer address book” below): its security policy forbids any script request (`connect-src 'none'`). It only opens tabs to the agency websites you selected, as if you typed their address yourself.
- TabulaPix **does not read the content of the pages** you visit, nor your passwords or cookies.

## What is stored, and where

The following is stored **only in Chrome, on your computer** (`chrome.storage.local`), so that TabulaPix remembers your settings. It never leaves your computer:

- ticked agencies, their order, hidden agencies, saved selections (a name and a list of agencies);
- agencies you added or edited (name, search address, location of the search field and button on their site);
- your last search (only one, no history);
- your preferences (language, Pixpalace subdomain).

During a search, the keywords to type into a site's field are kept in session memory (cleared when Chrome closes).

Uninstalling TabulaPix deletes all of this data.

**Configuration file**: the “Export” button saves these settings (without your searches) to a file, wherever you choose on your computer. TabulaPix never sends it anywhere; you decide whether to keep or share it. “Import” reads such a file locally.

## Photographer address book (optional)

The address book is **off by default**: until you turn it on in the Options, TabulaPix shows no button for it and loads no map tiles.

- **Content**: for each photographer, last name, first name, email, phone, up to 5 places, a website, up to 5 links and notes (free text). A place is a city and its country, or a whole country; its point on the map is the city's, unless it was placed by hand or imported from a contact card that held coordinates. There is no field for a postal address.
- **Encryption**: entries are encrypted on your computer with **AES-256-GCM**, using a key derived from your passphrase by **Argon2id** (64 MiB of memory, 3 passes, random salt), a deliberately slow, memory-hungry computation that makes trying passphrases in bulk costly. An older address book (key derived by PBKDF2-SHA-256) can still be read and switches to Argon2id on its first unlock. Only the encrypted envelope is stored, in `chrome.storage.local`; entries are never stored in clear or sent anywhere.
- **Passphrase**: it is stored nowhere. **There is no recovery**: without the passphrase, the entries are lost. “Erase the address book” lets you start again from zero.
- **Locking**: the address book locks after 1 hour of inactivity (adjustable: 15 minutes, 1 hour, 4 hours, or only when the tab is closed, in the Options and in the address book Settings) and when its tab is closed. Entries in clear live only in memory, in the address book page. Within this delay, reloading the page does not ask for the passphrase again: the derived key (never the passphrase) stays in Chrome's session memory (`chrome.storage.session`, reserved to the extension's pages), never on disk, until locking, the delay expires or the browser closes; with “When the tab closes”, nothing is kept there. An entries code pasted in Settings waits there only for the time it takes to open the address book: it is dropped after 10 minutes, or as soon as the address book is turned off or erased. Likewise, the encrypted address book of a configuration file imported with “Add” waits there to be opened in the address book (removed after adding or cancelling), and an agency code pasted into the address book waits there to be picked up by TabulaPix (dropped after 10 minutes); both are removed when the address book is turned off or erased.
- **Map tiles**: this is TabulaPix's only network request. The map loads images from `tile.openstreetmap.org` by default (the address can be changed in the Options). Tiles may load as soon as the address book page opens, even before it is unlocked; only the default view (world or Europe) is requested then. The server receives the images requested, so the area displayed, along with the IP address and the usual details of a request; it never receives the entries. Opening an entry zooms the map on its place, so the tile server can see roughly which places you look at. The map shows the “© OpenStreetMap contributors” attribution. Tile requests to `tile.openstreetmap.org` carry the header `Referer: https://tabulapix.com/`, so that OpenStreetMap can identify TabulaPix, as its tile usage policy asks; nothing else is added. This needs an optional permission, offered only when you turn the address book on (see “Permissions”). The tile server (OpenStreetMap by default, or the one set in the settings) applies its own usage and privacy rules. Everything else (the list, place search, sorting by distance) works offline: places come from an embedded list, GeoNames “cities500” (places with more than 500 inhabitants, CC BY 4.0).
- **Directions**: when a starting place is chosen, each entry placed on the map has a “Directions” button. It opens openstreetmap.org in a tab, with the starting point and the entry's nearest point; nothing is sent without that click. The address holds only these two points, no name or other field of the entry. It is a web page opened at your request, like a link: OpenStreetMap's privacy policy applies to it, and the extension itself makes no request.
- **An entry's website and links**: they are shown as plain links, https only. Nothing is loaded or checked online: a link opens in a tab only when you click it, without telling the site which page it came from (`rel="noopener noreferrer"`). The site opened is then covered by its own privacy policy.
- **Export and import**: “Export” saves an encrypted `.json` file, which opens with the address book passphrase or with another passphrase, to be sent separately from the file. “Import” reads it locally; TabulaPix never sends it anywhere.
- **Sharing an entry**: a “Contact card (.vcf)” is **plain text**; it is created only when you choose it, and saved on your computer. TabulaPix sends it nowhere: you are the one who passes it on.
- **Code to paste**: an entries code that is **not encrypted** (“Encrypt with a passphrase” unticked) is **readable by anyone who sees it**; encrypted, it opens only with its passphrase. TabulaPix sends it nowhere: it is not displayed, and is copied to the clipboard only when you click “Copy the code”.
- **vCard contacts**: a `.vcf` file chosen with “Import…” or dropped on the address book page is read locally and never sent.
- **Backup**: the full configuration export can include the address book, still encrypted (the envelope as it is stored, never the entries in clear nor the passphrase), along with whether the address book is on and the map server address; it opens again with the passphrase used at export. Share codes never contain the address book.
- **Erasing**: unticking the option in the Options hides the address book but **keeps it** (encrypted). “Erase the address book” deletes it for good; “Restore factory settings” erases it too.

AES-256 is symmetric encryption: known or foreseeable quantum computers are estimated to reduce its security without destroying it (around 128 bits). That does not replace choosing a long passphrase, which remains the weak point.

## Newsroom configuration (optional)

This feature is **off by default**: until the “Newsroom configuration” box is ticked in the Options, TabulaPix reads no file.

- **Reading**: TabulaPix reads a file you choose, on your computer or in a shared folder (network drive), and **sends nothing**. The feature adds no permission to the extension; Chrome may ask you to allow access to that file.
- **When**: a linked file is read again each time TabulaPix or its Options open (on the disk or network drive, no network), only if Chrome allows it without asking, and checked only when its modification date changed; or when you click “Check now”. Where the browser cannot link a file (Brave by default), you import it by hand. If the file cannot be read (shared folder not connected, for instance), it is tried again the next time TabulaPix is opened; the message shows at most once a day.
- **Invitation code**: your newsroom sends it separately from the file, and you paste it once. It contains the fingerprint of the newsroom's key (the highest in its chain of admins) and the reading key of the newsroom address book: it is a secret shared by the team. Until the computer is linked, the pasted code and the chosen file wait in Chrome's session memory (never on disk), so that a window closed halfway does not lose them; they are removed once linked, on “Cancel”, on “Unlink”, when the box is unticked or when Chrome closes.
- **Verification**: the file is signed (Ed25519), and TabulaPix itself checks that the signing key is the one of the fingerprint in the code, or an admin added by it. A file that is unsigned, modified, signed with an unknown key, from another newsroom or older is not applied. The signature guarantees where the file comes from; it does not hide its content.
- **What is kept on your computer**: a reference to the linked file, the newsroom's name and identifier, the trusted public keys, the version number, the date of the last check and the last configuration applied, to compare with the next one.
- **Newsroom address book**: it is encrypted in the file, and opens with the reading key in the invitation code. That key stays in Chrome's session memory until the newsroom entries are first applied, then it is kept in your encrypted address book; if Chrome closes before that, the code has to be pasted again. Once applied, the entries are stored in your encrypted address book; TabulaPix does not store them in clear; they do not go into your full exports or backups. An entry you choose to share on its own goes like a personal entry (an unencrypted code or a .vcf contact card is plain text).
- **Unlink** forgets the file, the trusted keys, the reading key in session memory, the newsroom entries not yet taken by the address book and the last configuration kept for comparison; what was applied stays. “Remove the newsroom entries” takes the newsroom entries out of your address book, along with the saved reading key.
- **“Restore factory settings…”** also erases the newsroom linking and, for an admin, the signing key and the newsroom address book: save your admin rights first.
- **If you share your newsroom's configuration**: the signing key is created on your computer. It is kept, with the reading key and the newsroom address book, in your encrypted photographer address book, under that address book's passphrase; they go neither into its exports nor into its shares. The file is written where you choose, or downloaded. On the first share you choose a folder: TabulaPix only looks there for a file with the suggested name (if there is one, it is never replaced), then creates its own. Getting the latest shared version applies its configuration on your computer, as for the team (your ticked boxes, hidden items and folded folders stay yours); the last version shared or taken is kept, unencrypted, to count your changes and add them on top of another admin's version. **The shared configuration is not encrypted**: it can be read by anyone with access to the file (agencies and their addresses, folders, selections, settings, signers' names), and cannot be modified without the signature showing it. Only the entries are encrypted, with the reading key. The admin rights backup is a file encrypted with a passphrase chosen when backing up; it holds the signing key (and the reading key, with the fingerprint of the invitation code's key), to keep sharing from another computer with no other secret. On the first share, only the chosen folder's name is looked at, to point out a folder that looks personal. The file location you give for the team (for example “Network share › Photo › TabulaPix”) is kept on your computer, unencrypted, and written into the message to copy for the team.
- **Erasing or replacing the photographer address book** also erases what it holds for the newsroom: “Erase the address book” (including after a forgotten passphrase), or an import that replaces the address book, loses your admin rights and the entries not shared yet, and TabulaPix warns you first: save your admin rights (“Save my admin rights…”).
- **No passphrase can be recovered**, neither the address book's nor the backup file's. The invitation code stays visible to the admin, who can give it again or change it (when someone leaves, for example); a change applies from the next share. **After removing an admin, change the invitation code**: the removed admin can then no longer read the entries shared afterwards. Computers already linked refuse their files from the share that contains the removal; a computer linking for the first time trusts the chain of admins of the file it is given: always point to the file in its usual location.
- The newsroom file holds no agency login or password.

## Agency websites

Searches open on the agencies' websites, with your own accounts: these sites receive your keywords as for any search typed by hand, and apply their own privacy policies.

## Permissions

- **Tabs** (`tabs`): open the searches and reuse an agency's tab that is already open. Tab addresses are read at search time, never stored or transmitted. For agencies that provide for it (Sipa), the title of the agency's tab is read when the search finishes loading, to recognise a page shown without a session and open the sign-in page; it is neither stored nor transmitted.
- **Tab groups** (`tabGroups`, optional): requested only when you turn the option on, to put each folder's tabs in a named tab group. Nothing is read or transmitted.
- **Access to some sites** (`scripting` and optional access, requested one site at a time): only for agencies whose search field must be filled in (Bloomberg, Abacapress, Pixpalace… or an agency you add), to type the keywords there and click their button. Removed when you delete the agency.
- **Address book map tiles** (`declarativeNetRequestWithHostAccess` and optional access to `tile.openstreetmap.org`): the access is requested only when you turn the photographer address book on. It is used only to add the header `Referer: https://tabulapix.com/` to the map images that TabulaPix's own pages request from `tile.openstreetmap.org`; the pages you visit are never changed, and nothing else is added or read. Without this access, OpenStreetMap refuses the map tiles and the map shows them as blocked; the list, the search and the distances still work. Unticking the address book gives this access back; “Restore factory settings” removes it too.
- **Icon menu** (`contextMenus`): add “Photographer address book” to the right-click menu of the TabulaPix icon, only while the address book is on. Nothing is read.
- **Storage** (`storage`), **side panel** (`sidePanel`): your settings, showing TabulaPix in the side panel. Copying the keywords for sites where they must be pasted happens on your click, with no specific permission.

## Contact

Jérémie Jung — https://www.jeremie.eu/ — source code and issues: https://github.com/jeremiejung/TabulaPix
