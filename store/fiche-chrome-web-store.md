# Fiche Chrome Web Store — TabulaPix

Tout ce qu'il faut pour remplir le tableau de bord du Chrome Web Store (https://chrome.google.com/webstore/devconsole), dans l'ordre des onglets. Chaque texte est dans un bloc à copier-coller.

Paquet à envoyer : `TabulaPix-4.0.3.zip` (ou plus récent).

---

## 1. Fiche du Store (*Store listing*)

### Nom et résumé

Lus automatiquement dans le paquet (fichiers `_locales`) :

- **Nom** : TabulaPix
- **Résumé** (français) : Une recherche, toutes vos agences photo : TabulaPix ouvre un onglet par agence avec vos résultats.
- **Résumé** (anglais) : One search, all your picture agencies: TabulaPix opens one tab per agency with your results.

> **Ne listez pas les noms des agences dans les descriptions** : le Chrome Web Store les considère comme du « bourrage de mots-clés » (refus « Yellow Argon » au premier envoi).

### Description détaillée — français

Même ton que le site (tabulapix.com), en plus court.

```text
Une recherche, toutes vos agences photo.

Vous tapez vos mots-clés une fois, TabulaPix ouvre chaque agence dans son onglet, avec vos propres comptes.

Une cinquantaine d'agences photo, de services presse et de moteurs de recherche sont déjà réglés et rangés en dossiers, à renommer, réordonner ou masquer. Celles qui manquent s'ajoutent en quelques clics.

Vos agences peuvent aussi être regroupées en sélections, par exemple selon les forfaits négociés par votre service photo.

Une agence ou un dossier se partage par un code court ; la configuration entière s'exporte dans un fichier.

Un carnet de photographes facultatif, désactivé par défaut, garde vos contacts (nom, e-mail, téléphone, jusqu'à 5 lieux, site web et liens, notes) chiffrés sur votre ordinateur, avec une carte et une recherche de lieu qui trie par distance. Le bouton « Itinéraire » d'une fiche ouvre openstreetmap.org dans un onglet, avec le point de départ et le lieu de la fiche le plus proche ; rien n'est envoyé sans ce clic. Les contacts d'un carnet d'adresses peuvent y être importés depuis des fichiers vCard (.vcf), lus sur l'ordinateur. Sans la phrase secrète, aucune récupération n'est possible. L'export complet de la configuration peut inclure le carnet, toujours chiffré ; les codes de partage ne le contiennent jamais.

Une rédaction peut aussi partager sa configuration par un fichier signé, posé sur un lecteur réseau (facultatif, désactivé par défaut) : TabulaPix lit ce fichier choisi par vous, sans rien envoyer, et vous choisissez ce que vous appliquez.

TabulaPix fonctionne sur votre ordinateur, sans serveur ni compte : vos réglages restent dans Chrome. Aucune requête réseau, sauf les fonds de carte quand vous utilisez le carnet de photographes. L'accès à l'« historique de navigation » sert seulement à retrouver l'onglet d'une agence déjà ouvert.

Gratuit et open source (licence MIT). Vos abonnements aux agences restent nécessaires.
```

### Description détaillée — anglais

```text
One search, all your picture agencies.

You type your keywords once, TabulaPix opens each agency in its own tab, with your own accounts.

About fifty photo agencies, press services and search engines come ready, sorted into folders you can rename, reorder or hide. Missing ones are added in a few clicks.

Your agencies can also be grouped into selections, for example matching the plans your photo desk has negotiated.

An agency or a folder is shared with a short code; the whole configuration exports to a file.

An optional photographer address book, off by default, keeps your contacts (name, email, phone, up to 5 places, website and links, notes) encrypted on your computer, with a map and a place search that sorts by distance. The “Directions” button of an entry opens openstreetmap.org in a tab, with the starting point and the entry's nearest place; nothing is sent without that click. Contacts from an address book can be imported from vCard (.vcf) files, read on the computer. Without the passphrase, there is no recovery. The full configuration export can include the address book, still encrypted; share codes never contain it.

A newsroom can also share its configuration through a signed file on a network drive (optional, off by default): TabulaPix reads that file, chosen by you, sends nothing, and you choose what to apply.

TabulaPix works on your computer, with no server or account: your settings stay in Chrome. No network request, except for map tiles when you use the photographer address book. Access to your “browsing history” is only used to find an agency tab that is already open.

Free and open source (MIT licence). You still need your agency subscriptions.
```

### Autres champs

| Champ | Valeur |
|---|---|
| Catégorie | Productivité (*Productivity*) — ou Outils (*Tools*) |
| Langue principale | Français (ajoutez l'anglais comme seconde langue de la fiche) |
| Icône du Store (128 × 128) | `extension/icons/icon-128.png` |
| Format des images | Toutes en PNG 24 bits sans transparence, comme exigé |
| Refaire les images | `node store/visuels/make.js` : captures de l'interface réelle en français et en anglais, mises en page avec la police du site (Libre Franklin) ; les textes sont dans `store/visuels/compose.js` |
| Captures d'écran (1280 × 800) | `store/images/capture-1-fr.png` à `capture-5-fr.png`, à déposer dans cet ordre (recherche, dossiers et sélections, ajout d'agence, repérage du champ, carnet de photographes avec des fiches fictives) — versions `-en` pour la fiche anglaise ; 5 captures, le maximum du Store |
| Petite image promotionnelle (440 × 280) | `store/images/tuile-440x280-fr.png` — `-en` pour la fiche anglaise |
| Image promotionnelle en haut de la page (1 400 × 560) | `store/images/banniere-1400x560-fr.png` — `-en` pour la fiche anglaise |
| Site web officiel | https://tabulapix.com |
| URL d'assistance | https://github.com/jeremiejung/TabulaPix/issues |

---

## 2. Pratiques de confidentialité (*Privacy practices*)

Les examinateurs lisent l'anglais : les textes anglais sont recommandés (traduction française en dessous de chacun, pour information).

### Objectif unique (*Single purpose*)

```text
TabulaPix lets picture editors run the same keyword search on several news picture agency websites at once, opening one tab per agency with the results, using the user's own accounts.
```

> TabulaPix permet aux iconographes de lancer la même recherche par mots-clés sur plusieurs sites d'agences photo à la fois, en ouvrant un onglet par agence avec les résultats, avec leurs propres comptes.

### Justification des autorisations

**storage**

```text
Stores the user's settings locally (chrome.storage.local): ticked agencies and their order, saved selections, hidden, added or edited agencies, the last search, the interface language and the Pixpalace subdomain. If the user turns on the optional photographer address book, also stores its entries, encrypted (AES-256-GCM) with a key derived from the user's passphrase by Argon2id; the passphrase is never stored. If the user turns on the optional newsroom configuration (off by default), also stores what is needed to check and compare the newsroom file the user chose (its trusted public keys, version and last applied configuration) and, for its address book, the reading key from the newsroom's invitation code (in the encrypted address book, or in session memory until it is available); for the person publishing it, the signing key, encrypted in their address book. Nothing is transmitted by the extension.
```

**tabs**

```text
Opens one tab per agency in the background when the user launches a search, and reads the addresses of open tabs to reuse the tab already open on an agency's site instead of opening duplicates. Tab addresses are only read at search time; they are never stored or transmitted. For agencies whose search shows an empty page when signed out, the title of the agency's tab is read when the search finishes loading, to recognise that page and open the agency's sign-in page instead; the title is neither stored nor transmitted.
```

**scripting**

```text
On agency sites the extension is allowed to access, injects a small function that types the user's keywords into the site's own search field and clicks its search button (for agencies whose search cannot be passed in the URL). Also shows a banner on a site when the user adds such an agency, so the user can point at the search field and button. No page content is read or collected.
```

**sidePanel**

```text
Lets the user keep TabulaPix open in Chrome's side panel ("Keep open" button) to chain several searches.
```

**contextMenus**

```text
Adds one item, "Photographer address book", to the menu shown when the user right-clicks the TabulaPix toolbar icon, only while the optional address book is turned on. It opens the address book page. Nothing is read.
```

**declarativeNetRequestWithHostAccess**

```text
Installs one dynamic rule that sets the header "Referer: https://tabulapix.com/" on image requests to tile.openstreetmap.org made by the extension's own pages (initiatorDomains: the extension's ID), so that OpenStreetMap can identify TabulaPix, as its tile usage policy asks (extension pages send no Referer, and OSM refuses such requests). It acts only with the optional host permission for tile.openstreetmap.org. Web pages are never touched; nothing else is changed or read.
```

**tabGroups**

```text
Optional permission, never requested at install. Optional feature, off by default: only when the user turns on "Open tabs in groups, one per folder", the tabs opened by a search are placed in Chrome tab groups named and coloured after the user's agency folders (and optionally collapsed). Nothing is read or transmitted.
```

**Justification de l'autorisation d'accès à l'hôte** (899 caractères sur 1000)

```text
https://*/* (optional host permissions only; no host permission is requested at install)
Requested at runtime, for one single site at a time, only for agencies whose search cannot be passed in their URL, so TabulaPix types the keywords into the site's search field and clicks its search button (see "scripting"): when the user ticks such a built-in agency, or adds such a custom agency. Chrome shows its permission prompt for that exact site. Used only on that site, only after the user launches a search. The permission is removed when the user deletes that agency.

https://tile.openstreetmap.org/* (optional host permission)
Requested only when the user turns on the optional photographer address book, so the declarativeNetRequest rule can add "Referer: https://tabulapix.com/" to the map tiles the extension's own map page loads from this server. Given back when the address book is turned off.
```

### Code distant (*Remote code*)

Réponse : **Non, je n'utilise pas de code distant.**

```text
All JavaScript is included in the package. The extension's content security policy (script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; connect-src 'none') forbids remote scripts and script network requests. The only network traffic the extension makes is map tiles (images), loaded from tile.openstreetmap.org (address changeable) when the user turns on the optional photographer address book and opens it; no script fetches anything, and the extension sends no address book entry, except the entry's point (no name, no other field), placed with the starting point in the address of the openstreetmap.org tab opened when the user clicks an entry's "Directions" button (shown only once a starting place is chosen). An entry's website and links (https only) are plain links: nothing is loaded before the user clicks one, and it opens in a tab with rel="noopener noreferrer". Opening an entry zooms the map on its place, so the tile server can see roughly which places are looked at. These tile requests carry "Referer: https://tabulapix.com/" (set by a declarativeNetRequest rule) so OpenStreetMap can identify the extension. 'wasm-unsafe-eval' is only there for the bundled Argon2id (hash-wasm, in vendor/hash-wasm/argon2.umd.min.js), which runs as WebAssembly; no remote code is loaded.
```

### Utilisation des données (*Data usage*)

- Ne cochez **aucune** catégorie de données collectées (informations personnelles, santé, finances, authentification, communications personnelles, localisation, historique web, activité de l'utilisateur, contenu des sites) : TabulaPix n'en collecte aucune. Les fiches du carnet de photographes facultatif restent chiffrées sur l'ordinateur de la personne et l'extension n'en transmet aucune. Seule exception : quand la personne clique sur « Itinéraire », le point de la fiche (ni nom ni autre champ) figure, avec le point de départ, dans l'adresse openstreetmap.org ouverte dans un onglet. Il ne s'agit pas d'une collecte.
- Cochez les trois certifications :
  - je ne vends ni ne transfère les données des utilisateurs à des tiers, en dehors des cas d'utilisation approuvés ;
  - je n'utilise ni ne transfère les données des utilisateurs à des fins sans rapport avec la fonctionnalité principale de mon article ;
  - je n'utilise ni ne transfère les données des utilisateurs pour déterminer leur solvabilité ou à des fins de prêt.

### Règles de confidentialité (*Privacy policy URL*)

```text
https://github.com/jeremiejung/TabulaPix/blob/main/PRIVACY.md
```

---

## 3. Distribution

- **Visibilité** : Public (ou Non répertorié pour commencer avec un cercle restreint).
- **Pays** : tous, ou ceux de votre choix.
- **Prix** : gratuit.

---

## 4. Instructions pour l'examen (*Test instructions*)

À coller dans le champ prévu pour l'équipe d'examen (500 caractères au plus ; ce texte en fait 498) :

```text
No account needed; most agencies need a subscription, so test with public sites:
1. Type "Estonia border", click None, tick Getty Creative, Shutterstock, Adobe Stock, click Search: one tab per agency.
2. Click Edit, then "+ Add an agency": paste an alamy.com results URL and its keywords, click Detect, then Add the agency.
3. Same with https://www.alamy.com/ and "estonia border": Detect, then "Locate the field on the site", accept Chrome's prompt, click the search box then its button, then Add.
```

---

## 5. Après la publication

Pour chaque mise à jour : augmenter `version` dans `extension/manifest.json`, refaire le ZIP, l'envoyer dans l'onglet **Paquet** (*Package*) puis **Envoyer pour examen**.
