---
name: tabulapix.com
description: Website of the TabulaPix extension. A sober newspaper page (rules, Libre Franklin headlines) that shows the extension as it is — its window, coloured folders and dark-grey search button with the pixel corner. Scope: docs/ (the extension's interface is documented by its code in extension/, and shares the identity below).
colors:
  paper: "#f6f5f1"
  card: "#ffffff"
  ink: "#141414"
  ink-2: "#3d3d3d"
  muted: "#5f5f5f"
  rule: "#141414"
  hair: "#cfcdc6"
  btn: "#3a3b3e"
  btn-hover: "#1f2022"
  pix: "#a8302c"
  tabbar: "#e3e2dd"
  tab: "#ecebe6"
  folder-blue: "#2f6fd0"
  folder-green: "#2f8a4c"
  folder-amber: "#b98900"
  folder-pink: "#c43f86"
  folder-violet: "#7b52c7"
  folder-teal: "#17908b"
  folder-orange: "#d0661c"
  folder-gray: "#7b8089"
  dark-paper: "#141516"
  dark-card: "#1d1e20"
  dark-ink: "#ecebe7"
  dark-ink-2: "#c9c8c3"
  dark-muted: "#a3a29d"
  dark-hair: "#3a3b3d"
  dark-btn: "#4a4c50"
  dark-btn-hover: "#64666b"
  dark-tabbar: "#0c0d0e"
  dark-tab: "#26272a"
  dark-pix: "#c8463f"
  dark-pix-text: "#d65a52"
  err: "#c62828"
  dark-err: "#ff8a80"
  err-muted: "#8f3a36"
  dark-err-muted: "#d98a84"
  pin-ink: "#141414"
  pin-halo: "#ffffff"
typography:
  display:
    fontFamily: Libre Franklin
    fontWeight: 850
    fontSize: clamp(2.75rem, 6.6vw, 5.25rem)
    lineHeight: 0.98
    letterSpacing: -0.035em
  headline:
    fontFamily: Libre Franklin
    fontWeight: 800
    fontSize: clamp(1.6rem, 2.6vw, 1.9rem)
    lineHeight: 1.1
    letterSpacing: -0.02em
  subhead:
    fontFamily: Libre Franklin
    fontWeight: 750
    fontSize: 1.0625rem
  body:
    fontFamily: Libre Franklin
    fontWeight: 400
    fontSize: 1.0625rem
    lineHeight: 1.6
  caption:
    fontFamily: Libre Franklin
    fontStyle: italic
    fontSize: 0.84rem
  code:
    fontFamily: ui-monospace
    fontWeight: 500
    fontSize: 0.86rem
rounded:
  button: 8px (top-right corner in pixels)
  folder: 9px (top-right corner in pixels)
  tab: 8px 8px 0 0
  input: 7px (top-right corner in pixels)
  control: 7px (the extension's buttons and fields; its search button keeps its pixel corner)
  box: 0 (the address book's dialogs and lock box: square, top-right corner cut as a staircase)
  count: 999px (pill)
  tab-icon: 3px
spacing:
  gutter: clamp(16px, 4vw, 48px)
  page: 1136px
  section: 30px 0 34px, between rules
components:
  button-install:
    backgroundColor: "{colors.btn}"
    textColor: "#ffffff"
    height: 50px
    corner: pixel corner (3 px cells, transparent gap, two {colors.pix} pixels)
  popup:
    backgroundColor: "{colors.card}"
    border: 1px solid {colors.hair}
    padding: 14px
  folder-row:
    rounded: "{rounded.folder}"
    height: 30px
  tab:
    backgroundColor: "{colors.tab}"
    textColor: "{colors.ink-2}"
    height: 36px
  tab-current:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
---

# Design System: tabulapix.com

## Identity (shared with the extension)

- **Logo**: a frame rounded on the left and square at the bottom right, whose top-right corner is drawn in big pixels (two steps the width of the stroke), with that corner pixel in red `#a8302c`; a thin pixel text cursor (split bars) inside; a magnifier in the same red at the bottom right. The 16 px icon is drawn pixel by pixel (`extension/icons/icon-16.svg`); larger sizes come from `icon.svg`. In dark mode, the extension's header and the site (masthead, demo) show a dark variant (`icon-{16,32}-dark`, `tabulapix-{16,32}-dark.svg`): light outline, dark inside, white cursor, the dark-mode red. The toolbar icon, the store and the favicon keep the light icon, which reads on both backgrounds (Chrome's theme is not the system's).
- **Search button**: dark grey `#3a3b3e` (`#4a4c50` in dark), white text; its top-right corner is a pixel staircase, then a transparent gap, then two red pixels; its bottom-right corner is square. The two red pixels go away on hover (the staircase stays), in the extension and on the site. The site's install button is the same button.
- **Keyword field** (extension): a border one pixel thick (3 px), the top-right corner as a staircase with the logo's red pixel on the step, the bottom-right corner square; on focus the border turns to ink.
- **Pixel corners elsewhere**: folder titles and blocks in the extension (the button's staircase, bottom-right corner square; the two red pixels appear when the folder — its title or one of its agencies — is hovered), the demo's folder rows on the site. In the photographer address book (`carnet.html`): the primary action of each screen and dialog (Créer le carnet / Déverrouiller, Enregistrer, Exporter…) is the search button, two red pixels included; the address book's search field is the keyword field; dialogs and the lock box are square boxes whose top-right corner is cut as the staircase, without red. The list itself has no pixel object besides its field (adding an entry is occasional). Nothing else gets one. The tokens and rules live in `extension/pix.css`, shared by both pages.
- **Red**: only in touches — the logo's pixel and magnifier, the button's two pixels. Bright red (`err`) stays for errors and irreversible actions in the extension, never as a fill for an ordinary action; a muted red (`err-muted`) marks an irreversible action that is kept out of the way (« Effacer le carnet » at the end of the address book's tools and of its Options section, « Rétablir la configuration d'usine… » at the very end of the Options). Every erase confirmation has the same order: [Exporter d'abord / Ouvrir le carnet pour exporter] [Effacer] [Annuler], with Annuler focused. Replace confirmations have the same order and shape, [Exporter d'abord] [Remplacer le carnet] [Annuler] (« Annuler », never « Retour », for the safe exit); in the address book the erase and replace dialogs share one width (460 px) so the three buttons sit on one line in both languages, stacked full width under 480 px. The signature's ♡ and dots use the pixels' red, lightened in dark mode (`dark-pix-text`) so 11 px text reads at 4.5:1.

## Overview

The page reads like a sober newspaper front page and shows the product itself, briefly. A masthead (thick rule, logo, name, language link, thin rule), the main title, one lede sentence under a rule, the install button, and the extension's window as a working demo — no caption, no instructions. Then four short sections only: "Vos agences" (a capture and three short paragraphs), "Carnet de photographes" (the same layout, capture on the right), "Prise en main" (four tutorial videos, played on demand) and "Confidentialité" (two paragraphs: the tool, then the address book). No shadows (except the extension's own one-pixel press shadow under its grey buttons, and a soft one under the Watch button laid on a picture), no cards, no décor that does not belong to the tool. The visitor is a professional: say each thing once, never guide them step by step in the text — the step-by-step lives in the opt-in videos. Light by default with a dark theme; no request beyond the page's own files.

## Colors

- **Paper / ink**: `paper` ground, `ink` text and rules, `ink-2` body text, `muted` fine print (6:1), `hair` for thin rules and around screenshots.
- **btn / pix**: the extension's button grey and the red of its two pixels.
- **Folder colours**, copied from the extension: blue (Actualité / News), violet (Reportage & auteurs / Documentary), teal (Agrégateurs / Aggregators), green (Stock), pink (People / Celebrity), orange (Services presse / Press services), amber (Archives), gray (Moteurs de recherche / Search engines). They appear only where a folder or its tab is shown.

### Named Rules
- **Red is a touch, never a field.** Logo and the button's two pixels only.
- **Colour means folder.**

## Typography

One self-hosted OFL variable face, **Libre Franklin** (`docs/assets/fonts/`, roman and italic), for everything.

- **Display** (h1): 850, very tight, at most 11 characters per line wide.
- **Headline** (h2): 800.
- **Lede**: 650 in ink, one sentence under a rule.
- Standard typographic rules: no numbered steps, no check icons, no badges, no run-in bold leads, no three-column feature grids. Two exceptions: the four "Prise en main" videos carry a muted numeral (1 to 4), because they are a sequence (first use 1/2, 2/2, daily use, then the photographer address book); and the FAQ answers of the « Carnet de photographes » group open with a bold sentence (see FAQ below).

## Layout

- Page width 1136px, gutter `clamp(16px, 4vw, 48px)`.
- Hero: text column + demo column (300px), with the browser strip across both underneath; stacked below 700px. On phones (560 px or less) the order becomes title, lede, demo, browser strip, then the button and its fine print: nobody installs from a phone, so the demo convinces first.
- "Vos agences" / "Your agencies": a real capture of the window in normal mode, a selection lit and the first folder open (light and dark, `popup-{fr,en}[-dark].png`, 360 px wide so all selection pills show), text beside it, no caption (the text names the lit selection) The capture is cut at 520 px high with a fade (420 px below 860px, where the text comes first).
- "Carnet de photographes" / "Photographer address book" (`#carnet`, after "Vos agences"): the same split, mirrored (`.split.wide`): text left, capture right (up to 420 px, `clamp(360px, 36vw, 420px)`), shown whole, no cut or fade, so the map's OpenStreetMap attribution stays visible; in the code the figure comes after the heading and text (reading order), and under 860px the text comes first. The capture is the real address book (`carnet-{fr,en}[-dark].webp`, WebP at quality 0.85, made by `store/visuels/site.js` with the store's made-up entries and its tile cache): starting place Strasbourg, the list column and part of the map, the first entry (Colmar) hovered with its red line and distance. Under 560px a `<source>` swaps in the list column alone at its real size (`carnet-{fr,en}-mobile[-dark].webp`, 299 px), so the text stays readable on a phone. Two short paragraphs: the use (finding someone near a place for a job on the spot) with where to turn it on (optional, off by default, Options « Photographes »), then filling and sharing; encryption is said once, in Confidentialité. No link under it (the FAQ has its own group for the address book). The hero does not mention it.
- Sections are separated by full-width ink rules. No rule between the hero and the browser strip: the strip is the demo's result, read as its lower deck.

## Components

- **Masthead**: thick top rule, logo + "TabulaPix", language link, thin bottom rule. Nothing else in it. The extension's secondary pages (the photographer address book) use the same masthead: thick rule, the 16 px icon, « TabulaPix · Photographes », thin rule, then, at the right, a gear button « Réglages » (the popup's settings button style) and the page's one global action, « Verrouiller ». « Réglages » opens a side panel (a modal drawer on the right) that starts with the settings block shared with the Options page (`mountCarnetSettings` in `shared.js`: the auto-lock delay as a select, the distance unit, the map tiles; the same controls, labels and « Enregistré » in both places), then two blocks: « Sauvegarde et partage » (Exporter…, Importer…, Contacts (.vcf)…; no help line: the passphrase choice is in the export dialog) and « Sécurité » (Phrase secrète…), and at the very end, with no heading, the muted red link « Effacer le carnet », as in the Options; its messages, import errors included, show at its top with the popup's error icon. Both buttons are hidden while locked, their place kept; « Réglages » is disabled while an entry is being edited. Address book entries are folder cards like the extension's agency folders: one neutral grey folder colour for every card (no colour cycling: the colours would suggest categories that do not exist and compete with the map), a tab row tinted at 20 % with the staircase at its right edge (no red), the body at 7 %, the open tab taking the body's tint. The folder look is shared with the popup through `pix-folder` / `pix-folder-head` in `extension/pix.css`. The tab row is for reading only, at every width: the name tab and the three content tabs, nothing else. Tabs, always on one line: the name (places: always ink and bold, followed by a small pin glyph, accessible name « Lieux »; a long name is cut with an ellipsis and shown whole in its tooltip; the card's name is also a visually hidden h3), then « Contacts », « Réseaux », « Notes » as icon tabs; links under « Contacts » and « Réseaux » share the same ink and underline, each social link led by its network's monochrome icon (Simple Icons, CC0) or a link icon, all shown; a tab switch animates the card's height like an agency folder opening (`animateHeight`, `--pix-grow`) (envelope, link, note; the word in the tooltip and the accessible name. On each card whose tab row holds the three words without cutting the name, each icon is followed by its word, else icons only, checked card by card on every render and list resize); an empty tab is dimmed and skipped. In the sticky list header, « Sélectionner » and the dashed « + Ajouter une fiche » pill are separated by the popup's thin vertical divider (`.sel-sep`, shared in `extension/pix.css`), so the add pill does not read as part of the selection controls. The list column is `clamp(300px, 28vw, 380px)` wide, padding included, so the map keeps its room (the list itself measures about 268 px at a 1072 px window, 326 px at 1280 px, 348 px from 1360 px; the column can be dragged wider). The card body reads place first: row 1 is the open panel (the place « ville · pays » in ink and semi-bold, « aussi : … » under it) with, at its right, the distance in bold then « Itinéraire » (the two wrap together under the place when the list is narrow); row 2, under the place, holds the share split button and « Modifier »; all three are quiet buttons (`pix-quiet` in `extension/pix.css`: no background or border at rest, muted icon and label, at least 3:1 on the folder in both themes; the usual control border, background and ink on hover, keyboard focus or open menu; 26 px high, the caret 24 px wide, its divider faint until hover). Share is one click: the paper-plane half copies the plain code at once (like an agency's share), and the caret half (24 px wide, a visible divider between the two) opens a menu « Code chiffré… », « Fichier chiffré… », « Fiche contact (.vcf)… »; Tab out of the menu goes on to the next control, Shift+Tab back to the caret. « Modifier » is a pencil (the popup's pencil) followed by the word, the pencil alone when the list is under 300 px, always with its accessible name « Modifier la fiche de … »; it is the only way into the form. Keyboard: the list is a single Tab stop (a roving tabindex at card level: Tab enters on the last focused card, goes through that card's controls, then leaves the list; up and down arrows, Home and End move between cards, left and right between tabs). Hovering or focusing a card lights the two red pixels at its tab row's corner (as hovering an agency folder) and turns its map pins the pixel red (square, both themes); hovering a pin does the same to its card. Clicking a card (outside tabs, buttons and links; Enter or Space on its name tab) selects it (`aria-current`): the card lifts, like a sheet pulled out of the pile: it takes the box colour (`card`; in dark mode 8 % of the folder grey over it), its tab row 20 % of the folder grey over that, no shadow, text colours unchanged (contrast rises), and a 2 px ink outline that follows the folder, staircase included, its two red corner pixels stay lit outside it, its pins stay red and the dashed line to the searched place stays drawn; hovering another card previews that card, and the selection comes back when the hover ends; clicking it again, clicking an empty map area, Escape (no menu or dialog open) or a filter that hides it releases it, and clicking a pin selects its card. Selecting also frames the map: with a searched place, that place and the entry's nearest place (the distance's, a whole country's capital) with room for the line's label, never closer than city zoom; otherwise its places (city zoom 10, country zoom 5 for a whole country, or all places framed); the pins pulse red briefly. A double-click on a card (outside its buttons, links and tabs) or on a pin, or Enter or Space on a selected card's name tab, zooms in on that place (zoom 12, 6 for a whole country: the pin's place, else the nearest, else the main one) and keeps the card selected; the same gesture again on the same card or pin, the map untouched since, steps back to the selection framing (the searched place and the entry, with the line; else its places), and a single click on the zoomed pin leaves the view as it is; a moved map makes the gesture zoom in again; a pin's tooltip says « Double-clic pour zoomer », and the map's own double-click zoom stays everywhere else. Under reduced motion the map jumps, never glides; below 860 px the list comes first and the map below it (40 % of the height, foldable), and the map scrolls into view. In the form, each place shows a one-word state badge (« Ville », « Pays », « À la main »), « Placer sur la carte », and at most one more link (« Tout le pays » for a city, « Revenir à la ville / à la capitale » for a manual point). When another tab changes the address book (often the Rédaction page), the page re-reads it silently: filter, selection, chosen card and scroll stay, and a message appears only where something open was out of date (the entry being edited, a comparison). The lock screen shows only when the address book is really locked (including by another passphrase) or erased, or when a write here was under way and is refused.
- **Extension Options** (`#settingsView` in `popup.html`, 260 px wide): six blocks, by how often they are used: « À régler » (only when something needs attention), « Recherche » (tab groups, then the Sirius article box), « Photographes » (the box, then « Ouvrir le carnet » right under it, the settings block shared with the address book, the OpenStreetMap line, « Effacer le carnet »), « Sauvegarde et partage » (which ends with the « Configuration de la rédaction » box, off by default: unticked, one help line and nothing else of the feature anywhere; ticked and not yet linked, two numbered steps, « Code d'invitation » (a field; once recognised, « ✓ » and the newsroom name) then « Fichier de la rédaction » (« Choisir le fichier… », or « Importer le fichier… » without the file picker); once linked, a quiet block with the state line, « Vérifier maintenant » and « Délier » (a post linked by import shows « Importer la configuration de la rédaction… » and a reminder line instead of « Vérifier maintenant »); under it the link « Je publie la configuration de ma rédaction… » (a secondary button « Administrer la rédaction » once a key exists), which opens the « Rédaction » page in a tab, under the same masthead as the address book), « Sites d'agences » (the subdomain fields, each followed by its address suffix « .pixpalace.com » / « .sirius.press », both always shown; a field no agency of the list uses — Pixpalace or Sirius hidden or removed — is greyed out and disabled: muted label and suffix, faded field, the reason « Aucune agence Pixpalace dans votre liste » as a tooltip and read with the field; the Sirius article box follows the same rule), « Général » (Langue and Délai pour annuler are one row each, label left, select right, the two selects sharing one 7.5rem column; Raccourcis stacks under its label, values left-aligned in ink, then « Modifier dans Chrome »). Then, with no heading, the muted red link « Rétablir la configuration d'usine… »; its confirmation lists what will be erased. Help text is one short clause at most, and only where the control does not say it already: the address book's description shows only while its box is unticked, and unticking says « ✓ Masqué, rien n'est effacé. » under the box. Section titles are 14 px, weight 700, with 20 px above the rule; field labels are lighter (12.5 px, weight 500) so they never read as a new section. Carnet off, the view fits in about 1.7 popup screens.
- **Rédaction page** (`redaction.html`, admin side, in a tab under the address book masthead; opened by the personal address book's passphrase, « Verrouiller » at the right locks the address book, hence the whole page): a 560 px reading column. Locked: one pix-box « Déverrouillez votre carnet pour administrer la rédaction » with the address book passphrase; address book off: « Activez votre carnet de photographes » and a link to the Options. With no key, one pix-box: a choice between two large cases, « Ma rédaction ne publie pas encore » (newsroom name, signer, « Créer la clé ») and « Je rejoins une rédaction qui publie déjà » (signer only, « Créer ma clé »), with « Restaurer une clé… » and « Repartir du fichier publié… » under them; no passphrase to choose. With a key, right under the masthead a **line of sections** like a newspaper's rubrics, aligned on the column over a hair rule: Publication · Carnet de la rédaction · Configuration · Clé et équipe (13 px, 600; the open one in ink with a 3 px ink underline and `aria-current="page"`; a 5 px square in the pixel red, with hidden text « à faire », on Publication while something is unpublished and on Clé et équipe while the key is not backed up). One section shows at a time; the URL keeps it (`#publication`, `#carnet`, `#configuration`, `#cle`), left and right arrows (Home, End) move between them. A deputy who joined sees only Publication and Clé et équipe until a takeover. **Publication** (default): the edition line (newsroom name 20 px 800, « Version N publiée le JJ/MM · K changements à publier » or « Pas encore publiée » / « rien à publier », « Publier… » at its right, the section's one pix-go, an ink rule under it); after publishing, « À transmettre à l'équipe » (the message with the invitation code, the file name and how to link, « Copier le message »); then, until all is done, « Premiers pas »: five numbered lines (Clé de la rédaction, Choisir ce qui part, Publier le fichier, Inviter l'équipe, Sauvegarder la clé), the number in a small ink square, a muted ✓ when done, otherwise a link to its section or action at the right; the list goes away for good once all five are done. A deputy sees instead « Mon code d'admin » with Copier, one line of instruction, and « Reprendre depuis le fichier publié… » as the pix-go. **Carnet de la rédaction**: « Collecter » (code of entries, .vcf or export, « Importer depuis mon carnet… » with a checkbox list headed by « Tout sélectionner », « Importer tout mon carnet »), duplicates, then the wide table. **Configuration**: the parts that will go out with their counts, an empty part unticked. **Clé et équipe**, by usefulness: the invitation code (Copier, « Changer le code d'invitation… »; a changed code shows « Valable après la prochaine publication. Publiez, puis envoyez le nouveau code. » and counts as a change to publish; a deputy who has not taken over yet sees one line saying the code comes with the takeover, and no address book part), admins (list with fingerprints, add, remove with confirmation, my admin code), « Sauvegarde de la clé » with its state (« Clé non sauvegardée » led by the red pixel, or « ✓ Sauvegarde faite le … »), « Reprendre » (the takeover box, also opened by « Reprendre cette version… »), and the key's fingerprint for whoever wants to check. Words of cryptography (empreinte, clé de lecture, signature) appear only in this section. Sub-forms (publish, take over, passphrases, removing an admin) are square pix-boxes; while one is open its action is the only pix-go. The publish summary lists only parts that changed, the address book as « + 5 fiches · 2 modifiées · 1 retirée ». A newer version in place stops with « Reprendre cette version… ». Removing an admin stays « Annuler le retrait » until published; deleting entries shows « N fiches supprimées · Annuler » for 8 s. The table is wider than the column; when narrow it scrolls (focusable, a shadow at the hidden edge), cells carry a faint border at rest, place buttons are at least 24 px.
- **File passphrase dialog** (`openFilePass`, `shared.js`): one dialog for every encrypted export, in the address book Settings and in the Options (« Exporter » with the address book): title « Phrase secrète du fichier », two radios, « Garder la phrase secrète du carnet » (checked for a whole export) and « Choisir une autre phrase » (checked first when sharing selected entries), the new passphrase and its confirmation indented under the second radio, then one muted clause « À transmettre à part. ». In the Options, with the address book locked, « Phrase secrète actuelle du carnet » comes first. Square box with the staircase corner (pix-box), [Exporter] (pix-go) [Annuler], stacked below 380 px. Nothing typed stays in the page once it closes.
- **Map pins** (address book): small square pixels in ink (`pin-ink`) with a white halo (`pin-halo`) in both themes, so they read on light tiles; a 24 px transparent box around each is the click target. The pin of a hovered or focused entry grows and gets an ink ring, and the two red pixels light at the entry's corner, both ways. The starting place is an ink cross with a white halo and a hollow pixel at its centre; the pin being placed is a hollow square; a whole-country place (point at its capital, approximate) is a hollow square too, smaller. The map tiles are shown in their own colours, unfiltered, in both themes (the pins keep their ink, halo and a short drop shadow so they stand out from coloured roads and parks); the zoom + / − are square cells with an ink border and a hair rule between them; the attribution (with Leaflet's flag) stays.
- **Install button**: the extension's search button (grey, pixel corner, two red pixels), "Ajouter à Chrome" / "Add to Chrome", alone (the source code link is in the footer only); clearly larger than the demo's button (56 px against 38 px: it is the page's only real action); under it the fine print (free, for Chrome on a computer; about fifty agencies, press services and search engines come ready; agency subscriptions still needed). On touch devices without a mouse (`(hover: none) and (pointer: coarse)`, where the store cannot install), the same button reads "Recevoir le lien sur mon ordinateur" / "Send the link to my computer": it opens the phone's share sheet with the site's address, or a prefilled mail without it (also without JavaScript); the fine print says it installs in Chrome on a computer. CSS picks the version, so nothing jumps; nothing is sent by the site.
- **Demo popup**: icon + name, keywords input (pixel-thick border, staircase corner with the red pixel, as in the extension), the grey search button with the tab count, eight tinted folder rows with pixel corners and the same counts as the capture (6 tabs; People, Services presse, Archives and Moteurs de recherche at 0), no checkbox glyph. Each row is a toggle button, as the folder checkbox of the extension: a click ticks all its agencies (from none or some) or none (from all), with `aria-pressed` true / mixed / false; the count and the button's tab count follow, and the tabs open at the next search (narrower when there are many, as in Chrome). The demo button never disables: a new search restarts the opening and keeps focus (`aria-busy` while tabs open); an empty field puts the example back in the field. While nobody touches it, the demo plays by itself when in view: five example searches of a picture desk (one of them boolean) come in a random order — each comes back only once all the others have been shown, never twice in a row — the query is typed letter by letter, the button presses, the tabs open, a 5 s pause, the field is erased and it starts again. On arrival the field starts empty and the first example is typed too (without JavaScript or under reduced motion, the page keeps the first example and its tabs already shown); the tabs of a search stay until the next one is launched (the strip is never empty during the loop; with no tab at all, on arrival, the frame under the strip is transparent, a browser at rest), and if the visitor takes over mid-typing, the tabs catch up with the field; the status line keeps its place (hidden, never emptied: no layout jump), the live region stays silent during autoplay, and the first focus or pointer on the form hands control to the visitor for good. No autoplay under `prefers-reduced-motion`.
- **Browser strip**: rounded tabs; "Page en cours" / "Current page" then one tab per agency with a small icon in the folder's colour (a white abstract shape, different on each tab, never an agency logo) and the keywords as the title (folder name as screen-reader text); one row on phones, the last tabs fading out; a line under it with the count only.
- **Prise en main**: the h2 alone, then four videos, two rows of two (one column on phones). Under each (above it on phones, read before playing): a muted numeral, the title and the duration — no description line. Each video shows a poster taken from the video and framed tight on the panel and its bubble, so it reads at thumbnail size, under a paper veil before playback (50 %, 25 % in dark mode over darker captures; it lifts on hover or focus), and the site's grey button ("Regarder" / "Watch", a staircase corner cut through to the poster, two red pixels that go away on hover; accessible name with the title and duration). Nothing loads before the click (`preload="none"`); the browser's controls appear on play. The played video spans the row and moves to the top; the three others become compact cards on one row under it, in order (small poster, numeral, title, duration, a smaller Watch button; on tablets the poster sits above the title) — no orphan thumbnails (View Transitions, none under reduced motion); on phones nothing moves. One plays at a time. At the end, an end screen covers the video (paper at 76 % with a light blur, so the last frame still shows through): the same install button as the hero (computers only; no install button on touch devices, where the store cannot install; its corner is cut through, never painted), then text links "Vidéo suivante : …" (except after the last video) and "Revoir" / "Watch again". Focus moves to « Vidéo suivante » (or « Revoir » after the last video), so Enter carries on through the tutorials, and the group is named "Fin de la vidéo : …"; when it goes away, the video gets its controls back. This is the page's only second install button: contextual, after the visitor has watched, never repeated elsewhere. In dark mode each video and poster has a `-dark` version; on screens of 560 px or less, a `-phone` version (4:5, framed tight on the panel and its bubble, larger bubble text, a compact step bar naming the current step) — both swapped before playback only. The videos are silent screencasts made by `tools/video/`: the browser image sits on the site's paper with a step progress bar under it (one rule per step, the current step in bold, its rule filling as the video plays), help bubbles are dark cards next to each action, a gentle zoom follows the bubbles during settings, and agency sites use soft one-hue palettes.
- **Footer**: version, links, signature.
- **FAQ** (`/faq/`, `/en/faq/`): the masthead, the title « Questions fréquentes » / « Frequently asked questions » (smaller than the home page's) with links to its five groups (Avant d'installer, Au quotidien, Partage, Carnet de photographes, Dépannage / Before you install, Day to day, Sharing, Photographer address book, Troubleshooting), then one ruled section per group: questions as h3, each with an anchor so it can be sent to a colleague (the targeted question is underlined in red; anchors never change when a question moves between groups), answers of two or three sentences in the visitor's words, never an agency name. The « Carnet de photographes » group is the exception: its answers open with one bold sentence that answers the question, then short bullets, one idea each, and sometimes a muted « Détail technique » note (`.faq-tech`); the encryption is detailed once, in « Où sont gardées les fiches de mes photographes ? ». FAQPage structured data, in page order, with each answer's text exactly as shown (bold sentence, bullets and note joined by spaces). Linked from the footer and under « Prise en main ».
- **404**: the masthead, a smaller title « Page introuvable » with « Page not found » under it in muted grey, then one line in each language.

## Do's and Don'ts

- Do keep every claim factual (PRODUCT.md): no testimonials, user counts or newsroom names; agency names stay out of the text.
- Do keep the copy short and say each thing once: no detail of how agencies are added, no keyboard shortcuts, no list of the precautions taken on import (they are a given, not a feature), no reassurance boilerplate, no "Pour X, qui Y" audience sentence, no repeated call to action.
- Do keep working notes out of the published HTML (anyone can read the page source); design intent lives in this file.
- Do keep the page dependency-free: no external fonts, scripts, analytics or cookies.
- Do keep the privacy promise exact wherever it is repeated (home page, FAQ, README, privacy policy, store listing): « aucune requête réseau, sauf les fonds de carte quand vous utilisez le carnet de photographes » / “no network request, except for map tiles when you use the photographer address book”. Say it humbly and factually: the tile server sees the area shown, never the entries (opening an entry zooms the map on its place, so it can see roughly which places are looked at); encryption is AES-256-GCM with no recovery without the passphrase; no more than that about quantum computers (AES-256 is symmetric, its margin stays large).
- Don't add décor that the extension doesn't have (clocks, datelines, codes, terminal bars), nor a tagline in the masthead.
- Don't put a label above a heading.
- Motion: one authored moment — the tabs open one after another (clip-path + rise, 0.5s ease-out, 150ms apart) when the strip comes into view and on every new search; plus the played video growing in place (0.5s). Both off under `prefers-reduced-motion`.
- The store visuals and the link-preview images (`og-*.png`) are generated in the same style by `node store/visuels/make.js`.
