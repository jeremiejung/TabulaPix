# Tutoriels vidéo

Scripts qui filment les tutoriels de TabulaPix : la vraie extension, chargée dans Chromium, est placée dans un faux navigateur (onglets, barre d'adresse, sites d'agences simulés, fenêtres d'autorisation simulées), avec un curseur, des bulles d'aide et des titres de section.

Cinq vidéos, en français et en anglais :

| Vidéo | Contenu |
|---|---|
| `setup` | Première utilisation 1/2 : ouvrir TabulaPix (popup, puis colonne), autoriser, groupes d'onglets (Options › Recherche), régler Pixpalace et Sirius (Sirius d'abord affiché avec l'œil en mode « Modifier », puis les deux sous-domaines dans Options › Sites d'agences : un champ reste grisé tant que son agence est masquée), ajouter une agence (adresse détectée ou champ repéré sur le site) |
| `organize` | Première utilisation 2/2 : dossiers (glisser une agence dedans), modifier, masquer, supprimer, sélections |
| `daily` | Au quotidien : choisir les agences, lancer la recherche (groupes d'onglets), partager des agences avec un collègue |
| `carnet` | Carnet de photographes, en six étapes : l'activer (Options, autorisation de la carte, bouton « Photographes » de la petite fenêtre ; une bulle cite le clic droit sur l'icône et « Ouvrir le carnet » des Options ; phrase secrète, le carnet est vide), importer des contacts (un fichier .vcf de 8 contacts déposé sur la page, aperçu avec une ville trouvée dans les notes), créer une fiche (« + Ajouter une fiche »), modifier une fiche (« + Ajouter un lieu », une note, montrée dans l'onglet Notes), retrouver un photographe près d'une ville (trait, zoom, itinéraire, onglets Contacts et Réseaux), partager des fiches (code, menu, sélection, code reçu d'un collègue), verrouiller |
| `promo` | Présentation pour le Chrome Web Store (environ 35 s) : une sélection, une recherche, les onglets en groupes, puis le carnet (bouton « Photographes » de la petite fenêtre ; carnet créé et rempli hors caméra, fiches fictives ; une ville tapée, la fiche la plus proche et son trait sur la carte) |

## Fabriquer une vidéo

Il faut Node, Playwright avec Chromium, et ffmpeg. Depuis la racine du dépôt :

```bash
SPEED=1.2 node tools/video/tutos.js setup fr docs/assets/video/setup-fr.mp4
```

`SPEED` accélère le montage (1 par défaut) ; `DARK=1` filme la version sombre (extension et navigateur en thème sombre, fichiers `-dark` sur le site) ; `PHONE=1` filme la version téléphone (fichiers `-phone`, servis sur les écrans de 560 px au plus). Les images sont gardées dans `tools/video/out-<vidéo>-<langue>[-dark][-phone]/` (ignoré par git), avec `state.json` pour refaire le montage sans refilmer. Les tutoriels publiés sont dans `docs/assets/video/`, la promo dans `store/`.

## Mise en forme

- Les étapes de chaque vidéo s'affichent dans une barre de progression sous l'image (ajoutée au montage, à partir des vraies durées).
- Pendant les réglages, un zoom doux suit les bulles (images-clés notées au tournage, transitions de 1,5 s, 1,22 au plus).
- Les vignettes des faux sites sont en camaïeu doux, une teinte par site.
- Chromium est lancé avec `--force-device-scale-factor=1.5` : le screencast donne des images de 1920×1080 (il ignore le `deviceScaleFactor` du contexte).
- Carnet : les Options s'ouvrent dans la petite fenêtre ; le carnet s'ouvre ensuite (bouton « Photographes ») dans l'onglet du faux navigateur (même page Chromium, `carnet.html` à la place de `popup.html`, par une coupe : `S.cut` retire du montage le temps passé hors caméra, comme pour préparer le code reçu d'un collègue). Les contacts du fichier .vcf sont fictifs (e-mails example.org, numéros +33 6 39 98…). Bulles, cadre et curseur passent au-dessus des fenêtres modales du carnet (popover). Les tuiles OpenStreetMap viennent du cache de `store/visuels/capture.js` (`TABULAPIX_TILES`, `/tmp/tabulapix-tiles` par défaut), demandées une fois sinon.
- Version téléphone (4:5, 1080×1350) : bulles plus étroites et texte plus grand, fenêtre de 600×720 px CSS qui garde la bulle et le panneau ensemble (calée à droite quand tout tient, sinon la bulle entière d'abord), barre d'étapes compacte avec le nom de l'étape en cours.
- Carnet, version téléphone : la fenêtre du navigateur fait elle-même 600×720 px CSS (filmée entière, rien n'est rogné). Le carnet prend sa vraie mise en page étroite (moins de 860 px : la liste, puis la carte dessous, la page défile d'un bloc) ; ses fenêtres (import, code reçu) tiennent dans la largeur. Faute de place à côté, une bulle passe sous son élément, sinon au-dessus ; elle s'efface quand son élément sort de l'écran. Un clic sur une fiche amène la carte à l'écran : la bulle du trait rouge et celle du double-clic vont alors sur la carte.

## Fichiers

- `tutos.js` : les scénarios (sections, bulles, actions), FR et EN.
- `stage.js` : lancement de Chromium avec l'extension, curseur, clics, bulles, titres, enregistrement des images.
- `montage.js` : montage ffmpeg (durées réelles des images, accélération, 1920×1080). Encodage H.264 à CRF 30 (variable `CRF` pour un essai) : le texte reste aussi net qu'à CRF 20 sur les images extraites (clair et sombre, bureau et téléphone), pour des fichiers environ deux fois plus légers.
- `browser.js` : le faux navigateur injecté dans la page de l'extension.
- `art.js` : les illustrations stylisées des faux sites d'agences.

Les sites, adresses et agences « Exemple » sont fictifs. Aucune donnée personnelle ne doit apparaître dans les scénarios.
