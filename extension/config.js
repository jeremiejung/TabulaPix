/*
 * TabulaPix — configuration des agences
 * ======================================
 *
 * Pour ajouter, retirer ou modifier une agence, éditez uniquement ce fichier,
 * puis rechargez l'extension (chrome://extensions → bouton ↻ de TabulaPix).
 *
 * Champs d'une agence :
 *   id       identifiant unique, sans espace (sert à mémoriser la case cochée)
 *   name     nom affiché dans la popup
 *   folder   (facultatif) identifiant d'un dossier de FOLDERS (ci-dessous) :
 *            rangement proposé à l'installation, et dossier d'une agence
 *            ajoutée plus tard si l'utilisateur a encore ce dossier
 *   defaultChecked  (facultatif) false = décochée au premier lancement
 *   defaultHidden   (facultatif) true = masquée la première fois qu'elle
 *                   apparaît (à réafficher avec son œil, mode Organiser)
 *   login    (facultatif) page de connexion du site : l'icône « Se connecter »
 *            de la liste l'ouvre (dans l'onglet de l'agence s'il existe)
 *   loggedOutTitle  (facultatif, avec login) titre exact de l'onglet quand
 *            la recherche s'affiche sans session (page vide) : TabulaPix
 *            ouvre alors la page de connexion, puis relance la recherche
 *            une fois l'utilisateur connecté
 *   url      adresse de recherche. Marqueurs possibles :
 *              {q}        → les mots-clés, encodés pour une URL (cas le plus courant)
 *              {payload}  → le résultat du champ « payload » ci-dessous
 *              {opt:xxx}  → la valeur de l'option « xxx » (voir OPTIONS en bas
 *                           du fichier), réglable par chacun via le bouton ⚙
 *            Sans {q} ni {payload} (et sans « fill »), la page est simplement
 *            ouverte et les mots-clés sont copiés dans le presse-papiers.
 *   ascii    (facultatif) true = mots-clés sans accents ni caractères spéciaux
 *            (é → e, à → a, œ → oe, ’ → ', etc.) : pour les sites qui
 *            refusent ces caractères dans l'adresse (erreur 403) alors que
 *            leur recherche ne tient pas compte des accents.
 *
 * Champs avancés (pour les sites qui « emballent » la recherche dans l'URL) :
 *   payload  texte modèle (souvent du JSON) contenant {q}. Ici {q} est inséré
 *            tel quel, avec juste l'échappement JSON des guillemets.
 *   encode   liste d'étapes appliquées au payload, dans l'ordre :
 *              "uri"    → encodage URL (encodeURIComponent)
 *              "hex"    → hexadécimal majuscule (UTF-8)
 *              "gzip"   → compression gzip (faite localement, sans réseau)
 *              "base64" → base64
 *
 * Pour les sites dont l'adresse ne peut pas contenir la recherche :
 *   fill     { input: "sélecteur CSS du champ", submit: "sélecteur CSS du bouton" }
 *            L'extension ouvre la page, tape les mots-clés dans le champ puis
 *            clique sur le bouton (« submit » est facultatif : sinon, Entrée).
 *            « delay » (facultatif, en millisecondes, 300 par défaut) : pause
 *            avant de taper puis avant de cliquer, pour les sites lents.
 *            Chrome doit autoriser le site : l'utilisateur l'autorise à la
 *            demande (pastille « à autoriser » quand l'agence est cochée).
 *            Ne pas l'ajouter aux "host_permissions" de manifest.json :
 *            Chrome l'annoncerait à l'installation, et en ajouter un
 *            désactiverait l'extension chez les utilisateurs jusqu'à ce
 *            qu'ils l'acceptent.
 *            Pour trouver un sélecteur : clic droit sur le champ → Inspecter →
 *            clic droit sur la ligne surlignée → Copier → Copier le sélecteur.
 */
/*
 * Dossiers livrés : rangement proposé à l'installation (et à la première
 * ouverture de cette version chez qui n'a encore créé aucun dossier).
 * Ensuite, les dossiers appartiennent à l'utilisateur : une mise à jour ne
 * les crée, ne les renomme ni ne les supprime plus. Ne jamais changer un id.
 *   id     identifiant fixe (lettres, chiffres, tirets)
 *   name   nom en français et en anglais (pris dans la langue de l'utilisateur)
 *   color  blue, teal, green, amber, orange, red, pink, violet ou gray
 */
const FOLDERS = [
  { id: "tp-actu", name: { fr: "Actualité", en: "News" }, color: "blue" },
  { id: "tp-reportage", name: { fr: "Reportage & auteurs", en: "Documentary" }, color: "violet" },
  { id: "tp-agregateurs", name: { fr: "Agrégateurs", en: "Aggregators" }, color: "teal" },
  { id: "tp-stock", name: { fr: "Stock", en: "Stock" }, color: "green" },
  { id: "tp-people", name: { fr: "People", en: "Celebrity" }, color: "pink" },
  { id: "tp-presse", name: { fr: "Services presse", en: "Press services" }, color: "orange" },
  { id: "tp-archives", name: { fr: "Archives", en: "Archives" }, color: "amber" },
  { id: "tp-moteurs", name: { fr: "Moteurs de recherche", en: "Search engines" }, color: "gray" }
];

const AGENCIES = [
  /* ---------- Actualité ---------- */
  {
    id: "reuters-standard",
    name: "Reuters (standard)",
    folder: "tp-actu",
    defaultChecked: false,
    defaultHidden: true,
    // Interface « app » des comptes sans points (téléchargement libre).
    url: "https://www.reutersconnect.com/app/feed/pictures?query={q}"
  },
  {
    id: "reuters",
    name: "Reuters (points)",
    folder: "tp-actu",
    // Interface des comptes au crédit de points (affiche le solde de points).
    url: "https://www.reutersconnect.com/all?media-types=pic&search=all%3A{q}"
  },
  {
    id: "afp-forum",
    name: "AFP (forum)",
    folder: "tp-actu",
    defaultChecked: false,
    defaultHidden: true,
    // Les paramètres sont répétés après le « # » : la page les relit de là.
    url: "https://www.afpforum.com/AFPForum/Search/Results.aspx?pn=1&smd=8&mui=3&fst={q}&fto=3&t=2#pn=1&smd=8&mui=3&fst={q}&fto=3&t=2"
  },
  {
    id: "afp",
    name: "AFP (news)",
    folder: "tp-actu",
    url: "https://news.afp.com/#/c/main/search/photos?search={payload}",
    payload: '{"languages":["fr"],"sortOrder":"desc","searchTab":"photos","keywords":{"value":"{q}","lang":"fr"}}',
    encode: ["uri", "gzip", "base64", "uri"]
  },
  {
    id: "ap",
    name: "AP",
    folder: "tp-actu",
    url: "https://newsroom.ap.org/home/search?query={q}&mediaType=photo"
  },
  {
    id: "sipa",
    name: "Sipa",
    folder: "tp-actu",
    url: "https://www.sipa.com/search/fr/1/0x{payload}",
    payload: '{"searchbar":"{q}","is_searchandgo":"false","ordermode":"2","orderby":"1","folding":"0"}',
    encode: ["hex"],
    // Sans session, la recherche s'affiche en page noire, titrée « Sipa Press »
    // (connecté : « Sipa Press > Recherche: … »).
    login: "https://www.sipa.com/login",
    loggedOutTitle: "Sipa Press"
  },
  {
    id: "abacapress",
    name: "Abacapress",
    folder: "tp-actu",
    defaultChecked: false, // autorisation de site : demandée quand on la coche
    url: "https://search.abacapress.com/recherche",
    fill: {
      input: "#fullTextInput",
      submit: "#simpleSearchForm button[type=submit]"
    }
  },
  {
    id: "getty-actu",
    name: "Getty Actu",
    folder: "tp-actu",
    url: "https://www.gettyimages.fr/search/2/image?family=editorial&phrase={q}&sort=best&phraseprocessing=default&groupbyevent=false"
  },
  {
    id: "maxppp",
    name: "MaxPPP",
    folder: "tp-actu",
    url: "https://maxppp.com/search?p_p_id=listenersearchresults_WAR_searchportlet&p_p_lifecycle=0&p_p_state=normal&p_p_mode=view&_listenersearchresults_WAR_searchportlet_search={q}&_listenersearchresults_WAR_searchportlet_match=a&_listenersearchresults_WAR_searchportlet_sort=d&_listenersearchresults_WAR_searchportlet_struts.portlet.action=%2Fview%2FdisplaySearchResults"
    // Si cette adresse ne marche pas, remplacez la ligne « url » ci-dessus par :
    // url: "https://maxppp.com/search",
    // fill: { input: "#search" }
  },
  {
    id: "bloomberg",
    name: "Bloomberg",
    folder: "tp-actu",
    defaultChecked: false, // autorisation de site : demandée quand on la coche
    url: "https://mercury.bloomberg.com/search",
    fill: {
      input: "form.searchbar input.react-autosuggest__input",
      submit: ".search-go-button",
      delay: 1200
    }
  },

  /* ---------- Reportage & auteurs ---------- */
  {
    id: "divergence",
    name: "Divergence",
    folder: "tp-reportage",
    url: "https://www.divergence-images.com/recherche/{q}/"
  },
  {
    id: "hans-lucas",
    name: "Hans Lucas",
    folder: "tp-reportage",
    defaultChecked: false, // remplit le champ : autorisation demandée quand on la coche
    url: "https://search.odyssey.photo/search",
    fill: { input: "#kw1", submit: "#adv_search_submit" }
  },
  {
    id: "magnum",
    name: "Magnum",
    folder: "tp-reportage",
    defaultChecked: false, // remplit le champ : autorisation demandée quand on la coche
    url: "https://pro.magnumphotos.com/CS.aspx?VP3=DamView",
    // L'identifiant du champ est généré par le site (« a4.1.6.14.4.2:MainAutoComp ») :
    // on ne garde que sa fin, stable, pour survivre à une renumérotation de la page.
    fill: { input: '[id$=":MainAutoComp"]', submit: 'a[aria-label="Search"]' }
  },
  {
    id: "myop",
    name: "Myop",
    folder: "tp-reportage",
    defaultChecked: false,
    url: "https://myop.pixtech.fr/home",
    fill: { input: "#search-field", submit: "input.btn-search" }
  },
  {
    id: "rea",
    name: "Rea",
    folder: "tp-reportage",
    url: "https://search.reaphoto.com/search/fr/1/0x{payload}",
    payload: '{"searchbar":"{q}","folding":"0"}',
    encode: ["hex"]
  },
  {
    id: "signatures",
    name: "Signatures",
    folder: "tp-reportage",
    defaultChecked: false,
    // Champ rempli depuis l'accueil. Le site plante (« PDO … Base table or view not
    // found ») si sa première page de la session est une recherche sans résultat, et
    // la page /recherche seule réaffiche une ancienne recherche parfois expirée :
    // l'accueil ouvre la session sans rien réafficher, puis la recherche part du formulaire.
    revised: "3.10.1", // dernière version où la recherche a changé (signalée à qui l'a modifiée)
    url: "https://recherche.signatures-photographies.com/",
    fill: { input: "#fullTextInput", submit: "button[type=\"submit\"]" },
    // La connexion s'ouvre dans une fenêtre de la page d'accueil (pas de page à part) :
    // l'icône « Se connecter » ouvre l'accueil ; la recherche n'est pas relancée d'elle-même.
    login: "https://recherche.signatures-photographies.com/"
  },
  {
    id: "vu",
    name: "Vu'",
    folder: "tp-reportage",
    defaultChecked: false,
    // Champ rempli sur la page de recherche du site (pas l'accueil : la loupe de
    // l'accueil est une recherche repliée, son bouton ne fait que la déplier).
    // La page de recherche demande d'être connecté (sinon : page de connexion).
    revised: "3.10.9",
    url: "https://archive.agencevu.com/?63149406310410637290",
    fill: { input: "form[role=\"search\"] input.text", submit: "form[role=\"search\"] button[type=\"submit\"]" },
    login: "https://archive.agencevu.com/?10022059844841750281"
  },

  /* ---------- Agrégateurs ---------- */
  {
    id: "agencesonline",
    name: "AgencesONline",
    folder: "tp-agregateurs",
    url: "https://www.agencesonline.com/search/fr/1/0x{payload}",
    payload: '{"searchbar":"{q}","category":"DFL","ordermode":"2"}',
    encode: ["hex"]
  },
  {
    id: "pixpalace",
    name: "Pixpalace",
    folder: "tp-agregateurs",
    defaultChecked: false, // autorisation de site : demandée quand on la coche
    url: "https://{opt:pixpalaceSubdomain}.pixpalace.com/home",
    login: "https://{opt:pixpalaceSubdomain}.pixpalace.com/", // votre espace, avec le sous-domaine réglé dans ⚙
    fill: {
      input: "#search-field",
      submit: "#pw_search_form input[type=submit]"
    }
  },
  {
    // Sirius : CMS de presse (circuit copie) avec un moteur d'images (fil AFP, productions
    // maison…). Sous-domaine propre à chaque rédaction, réglé dans ⚙ (www par défaut).
    // Onglet actif sur un article Sirius : la recherche s'ouvre dans le panneau de
    // l'article, sans recharger la page (autorisation du site : demandée quand on la coche).
    id: "sirius",
    name: "Sirius",
    folder: "tp-agregateurs",
    defaultChecked: false,
    defaultHidden: true,
    url: "https://{opt:siriusSubdomain}.sirius.press/search/images?search={q}",
    login: "https://{opt:siriusSubdomain}.sirius.press/login",
    article: {
      path: "^/articles/(\\d+)(?:/|$)",
      url: "https://{opt:siriusSubdomain}.sirius.press/articles/{article}/medias/search/images?search={q}",
      option: "siriusInArticle" // désactivable dans ⚙ (petit écran : le panneau de l'article est à l'étroit)
    }
  },

  /* ---------- People ---------- */
  {
    id: "bestimage",
    name: "Bestimage",
    folder: "tp-people",
    defaultChecked: false,
    url: "https://www.bestimage.fr/recherche",
    fill: { input: "input.min-w-0", submit: "button.left-0" }
  },
  {
    id: "bureau233",
    name: "Bureau 233",
    folder: "tp-people",
    defaultChecked: false,
    url: "https://www.bureau233.com/?idPageWeb=95",
    fill: { input: "input.formulaire2", submit: "input[name=\"Submit\"]" }
  },
  {
    id: "phototele",
    name: "Phototélé",
    folder: "tp-people",
    defaultChecked: false,
    url: "https://www.phototele.com/prod/",
    fill: { input: "#EDIT_query", submit: "form#searchForm button.btn" }
  },
  {
    id: "starface",
    name: "Starface",
    folder: "tp-people",
    defaultChecked: false,
    url: "https://www.starfacephoto.com/recherche",
    fill: { input: "#fullTextInput", submit: "#simpleSearchForm > button" }
  },

  /* ---------- Stock ---------- */
  {
    id: "adobe-stock",
    name: "Adobe Stock",
    folder: "tp-stock",
    defaultChecked: false,
    url: "https://stock.adobe.com/fr/search?k={q}"
  },
  {
    id: "alamy",
    name: "Alamy",
    folder: "tp-stock",
    defaultChecked: false,
    url: "https://www.alamyimages.fr/photos-images/{q:slug}.html?sortBy=relevant"
  },
  {
    id: "getty-creative",
    name: "Getty Creative",
    folder: "tp-stock",
    defaultChecked: false,
    url: "https://www.gettyimages.fr/search/2/image-film?family=creative&phrase={q}&sort=best&phraseprocessing=default&excludenudity=false&suppressfamilycorrection=true"
  },
  {
    id: "shutterstock",
    name: "Shutterstock",
    folder: "tp-stock",
    defaultChecked: false,
    url: "https://www.shutterstock.com/fr/search/{q}?image_type=photo"
  },
  {
    id: "unsplash",
    name: "Unsplash",
    folder: "tp-stock",
    defaultChecked: false,
    url: "https://unsplash.com/fr/s/photos/{q}"
  },
  {
    id: "connected-archives",
    name: "Connected Archives",
    folder: "tp-stock",
    defaultChecked: false,
    url: "https://www.connected-archives.com/?search={q}"
  },

  /* ---------- Archives ---------- */
  {
    id: "gamma-rapho",
    name: "Gamma-Rapho",
    folder: "tp-archives",
    defaultChecked: false,
    url: "https://www.gamma-rapho.com/search/fr/1/0x{payload}",
    payload: '{"searchbar":"{q}","ordermode":"2"}',
    encode: ["hex"]
  },
  {
    id: "photo12",
    name: "Photo12",
    folder: "tp-archives",
    defaultChecked: false,
    url: "https://www.photo12.com/fr/images?search={q}"
  },
  {
    // Le formulaire du site envoie la recherche en POST, mais recherche.php accepte aussi
    // l'adresse (?s=) et ouvre la même page de résultats : pas de champ à remplir.
    id: "roger-viollet",
    name: "Roger-Viollet",
    folder: "tp-archives",
    defaultChecked: false,
    url: "https://www.roger-viollet.fr/recherche.php?s={q}"
  },

  /* ---------- Services presse ---------- */
  /* Espaces presse des diffuseurs et des studios : décochés à l'installation. */
  {
    id: "m6",
    name: "M6 Groupe",
    folder: "tp-presse",
    defaultChecked: false,
    url: "https://www.cipem6.com/SEARCH/0/{q}"
  },
  {
    id: "studiocanal",
    name: "StudioCanal",
    folder: "tp-presse",
    defaultChecked: false,
    url: "https://screeningroom.studiocanal.com/espace-pro/search?searchStr={q}",
    login: "https://screeningroom.studiocanal.com/"
  },
  {
    id: "netflix",
    name: "Netflix",
    folder: "tp-presse",
    defaultChecked: false,
    url: "https://media.netflix.com/fr/search?term={q}",
    login: "https://media.netflix.com/fr/signin"
  },
  {
    id: "disney",
    name: "Disney",
    folder: "tp-presse",
    defaultChecked: false,
    url: "https://newsroom.disney.fr/s?query={q}"
  },
  {
    id: "wbd",
    name: "Warner Bros. Discovery",
    folder: "tp-presse",
    defaultChecked: false,
    // Le pare-feu du site refuse tout caractère accentué dans l'adresse (erreur 403) ;
    // sa recherche ignore les accents (« cafe » = « café ») : on les retire.
    ascii: true,
    url: "https://press.wbd.com/fr-fr/search?search_api_fulltext={q}&type=image"
  },
  {
    id: "greenpeace",
    name: "Greenpeace",
    folder: "tp-presse",
    defaultChecked: false, // autorisation de site : demandée quand on la coche
    // Le champ a un identifiant généré par le site (« a4.1.6.11.2.2:MainAutoComp ») dont
    // le début change : on le repère par sa fin, qui reste la même.
    url: "https://media.greenpeace.org/CS.aspx?VP3=DamView",
    fill: {
      input: "input[id$=\":MainAutoComp\"]"
      // Pas de bouton : le site lance la recherche sur Entrée (un clic sur la loupe
      // ne partait pas, le champ à suggestions n'ayant pas encore pris le texte).
    }
  },

  /* ---------- Moteurs de recherche ---------- */
  /* Recherche d'images, adresses réduites à l'essentiel (sans paramètres de session) ;
     décochés à l'installation. Code du pays entre parenthèses pour les moteurs locaux. */
  {
    id: "google-images",
    name: "Google Images",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://www.google.com/search?q={q}&udm=2"
  },
  {
    id: "qwant-images",
    name: "Qwant Images (FR)",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://www.qwant.com/?t=images&q={q}"
  },
  {
    id: "yandex-images",
    name: "Yandex Images (RU)",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://yandex.ru/images/search?text={q}"
  },
  {
    id: "baidu-images",
    name: "Baidu Images (CN)",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://image.baidu.com/search/index?tn=baiduimage&word={q}"
  },
  {
    id: "sogou-images",
    name: "Sogou Images (CN)",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://pic.sogou.com/pics?query={q}"
  },
  {
    id: "naver-images",
    name: "Naver Images (KR)",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://search.naver.com/search.naver?where=image&query={q}"
  },
  {
    id: "seznam-images",
    name: "Seznam Images (CZ)",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://search.seznam.cz/obrazky/?q={q}"
  },
  {
    id: "bing-images",
    name: "Bing Images",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://www.bing.com/images/search?q={q}"
  },
  {
    id: "brave-images",
    name: "Brave Images",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://search.brave.com/images?q={q}"
  },
  {
    id: "ecosia-images",
    name: "Ecosia Images",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://www.ecosia.org/images?q={q}"
  },
  {
    id: "mojeek-images",
    name: "Mojeek Images (GB)",
    folder: "tp-moteurs",
    defaultChecked: false,
    url: "https://www.mojeek.com/search?q={q}&fmt=images"
  }
];

/*
 * Ordre de la liste dans la version 3.4.1 (avant les dossiers livrés) :
 * gardé tel quel chez les utilisateurs qui n'avaient jamais réordonné.
 */
const LEGACY_ORDER = ["reuters", "reuters-standard", "afp", "afp-forum", "bloomberg", "sipa", "getty-creative", "getty-actu", "shutterstock", "adobe-stock", "abacapress", "rea", "pixpalace", "maxppp"];

/*
 * Options réglables par chaque utilisateur (bouton ⚙ de la popup),
 * pour les valeurs propres à une rédaction. Elles s'insèrent dans les
 * adresses ci-dessus avec {opt:id}.
 *   id        nom utilisé dans {opt:id}
 *   label     intitulé dans la page Options
 *   help      explication affichée sous le champ
 *   default   valeur par défaut
 *   pattern   valeurs autorisées (expression régulière) ; sinon : défaut
 */
const OPTIONS = [
  {
    id: "pixpalaceSubdomain",
    label: "Sous-domaine Pixpalace",
    help: "La partie avant « .pixpalace.com » dans l'adresse de votre espace Pixpalace (ex. « www » ou le nom de votre rédaction).",
    default: "www",
    pattern: "^[a-z0-9]([a-z0-9\\-]{0,61}[a-z0-9])?$"
  },
  {
    id: "siriusSubdomain",
    label: "Sous-domaine Sirius",
    help: "La partie avant « .sirius.press » dans l'adresse de votre Sirius (ex. « www » ou le nom de votre rédaction).",
    default: "www",
    pattern: "^[a-z0-9]([a-z0-9\\-]{0,61}[a-z0-9])?$"
  },
  {
    // Case à cocher (valeur « on » / « off ») : rechercher dans l'article Sirius affiché.
    id: "siriusInArticle",
    type: "check",
    label: "Chercher dans l'article Sirius affiché",
    help: "Si l'onglet affiché est un article Sirius, la recherche s'ouvre dans son panneau d'images. Décochée : elle s'ouvre toujours dans un onglet à part.",
    default: "on",
    pattern: "^(on|off)$"
  }
];
