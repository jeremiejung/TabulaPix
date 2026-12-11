# Tutoriels vidéo

Scripts qui filment les tutoriels de TabulaPix : la vraie extension, chargée dans Chromium, est placée dans un faux navigateur (onglets, barre d'adresse, sites d'agences simulés, fenêtres d'autorisation simulées), avec un curseur, des bulles d'aide et des titres de section.

Quatre vidéos, en français et en anglais :

| Vidéo | Contenu |
|---|---|
| `setup` | Première utilisation 1/2 : ouvrir TabulaPix (popup, puis colonne), autoriser, régler Pixpalace et Sirius, ajouter une agence (adresse détectée ou champ repéré sur le site) |
| `organize` | Première utilisation 2/2 : dossiers (glisser une agence dedans), modifier, masquer, supprimer, sélections |
| `daily` | Au quotidien : choisir les agences, lancer la recherche (groupes d'onglets), partager des agences avec un collègue |
| `promo` | Présentation pour le Chrome Web Store (environ 30 s) : une sélection, une recherche, les onglets en groupes |

## Fabriquer une vidéo

Il faut Node, Playwright avec Chromium, et ffmpeg. Depuis la racine du dépôt :

```bash
SPEED=1.2 node tools/video/tutos.js setup fr docs/assets/video/setup-fr.mp4
```

`SPEED` accélère le montage (1 par défaut) ; `DARK=1` filme la version sombre (extension et navigateur en thème sombre, fichiers `-dark` sur le site). Les images sont gardées dans `tools/video/out-<vidéo>-<langue>/` (ignoré par git). Les tutoriels publiés sont dans `docs/assets/video/`, la promo dans `store/`.

## Mise en forme

- Les étapes de chaque vidéo s'affichent dans une barre de progression sous l'image (ajoutée au montage, à partir des vraies durées).
- Pendant les réglages, un zoom doux suit les bulles (images-clés notées au tournage, transitions de 1,5 s, 1,22 au plus).
- Les vignettes des faux sites sont en camaïeu doux, une teinte par site.

## Fichiers

- `tutos.js` : les scénarios (sections, bulles, actions), FR et EN.
- `stage.js` : lancement de Chromium avec l'extension, curseur, clics, bulles, titres, enregistrement des images.
- `montage.js` : montage ffmpeg (durées réelles des images, accélération, 1920×1080).
- `browser.js` : le faux navigateur injecté dans la page de l'extension.
- `art.js` : les illustrations stylisées des faux sites d'agences.

Les sites, adresses et agences « Exemple » sont fictifs. Aucune donnée personnelle ne doit apparaître dans les scénarios.
