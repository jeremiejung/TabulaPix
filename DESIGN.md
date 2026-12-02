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
  btn-hover: "#2c2d30"
  pix: "#a8302c"
  tabbar: "#e3e2dd"
  tab: "#ecebe6"
  folder-blue: "#2f6fd0"
  folder-green: "#2f8a4c"
  folder-amber: "#b98900"
  folder-pink: "#c43f86"
  folder-violet: "#7b52c7"
  dark-paper: "#141516"
  dark-card: "#1d1e20"
  dark-ink: "#ecebe7"
  dark-ink-2: "#c9c8c3"
  dark-muted: "#a3a29d"
  dark-hair: "#3a3b3d"
  dark-btn: "#4a4c50"
  dark-pix: "#c8463f"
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

- **Logo**: a rounded frame whose top-right corner is drawn in big pixels (two steps the width of the stroke), with that corner pixel in red `#a8302c`; a thin pixel text cursor (split bars) inside; a magnifier in the same red at the bottom right. The 16 px icon is drawn pixel by pixel (`extension/icons/icon-16.svg`); larger sizes come from `icon.svg`.
- **Search button**: dark grey `#3a3b3e` (`#4a4c50` in dark), white text; its top-right corner is a pixel staircase, then a transparent gap, then two red pixels. The site's install button is the same button.
- **Pixel corners elsewhere**: folder titles and blocks in the extension (two steps of 4 px), the demo's folder rows on the site. Nothing else gets one.
- **Red**: only in touches — the logo's pixel and magnifier, the button's two pixels. Bright red stays for errors and irreversible actions in the extension, never as a fill for an ordinary action.

## Overview

The page reads like a sober newspaper front page and shows the product itself. A masthead (thick rule, logo, name, language link, thin rule), then the main title and a two-column lede under a rule, the install button, and the extension's window as a working demo with a caption. Sections follow, separated by full-width rules. No shadows, no cards, no décor that does not belong to the tool. Light by default with a dark theme; no request beyond the page's own files.

## Colors

- **Paper / ink**: `paper` ground, `ink` text and rules, `ink-2` body text, `muted` fine print (6:1), `hair` for thin rules between columns and around screenshots.
- **btn / pix**: the extension's button grey and the red of its two pixels.
- **Folder colours**, copied from the extension: blue (News), green (Documentary), amber (Aggregators), pink (Celebrity), violet (Stock), gray (Archives, unticked). They appear only where a folder or its tab is shown.

### Named Rules
- **Red is a touch, never a field.** Logo and the button's two pixels only.
- **Colour means folder.**

## Typography

One self-hosted OFL variable face, **Libre Franklin** (`docs/assets/fonts/`, roman and italic), for everything; the platform monospace only for the example share code.

- **Display** (h1): 850, very tight, at most 11 characters per line wide.
- **Headline** (h2): 800.
- **Subhead** (h3): 750, run-in heads of the three-column blocks.
- **Lede**: 650 in ink, in the first of two columns under a rule.
- **Captions**: italic, under a rule, like a photo caption.
- Standard typographic rules: no numbered steps, no check icons, no badges.

## Layout

- Page width 1136px, gutter `clamp(16px, 4vw, 48px)`.
- Hero: text column + demo column (300px), stacked below 860px.
- "Comment ça marche" and "Rien ne quitte votre ordinateur": three columns separated by hairline vertical rules (one column on phones, separated by hairlines).
- "Vos agences, en dossiers": a real capture of the window in normal mode, a selection lit and the first folder open (light and dark, `popup-{fr,en}[-dark].png`, 360 px wide so all selection pills show), with a caption, text beside it.
- Sections are separated by full-width ink rules.

## Components

- **Masthead**: thick top rule, logo + "TabulaPix", language link, thin bottom rule. Nothing else in it.
- **Install button**: the extension's search button (grey, pixel corner, two red pixels), "Ajouter à Chrome" / "Add to Chrome"; next to it an underlined link to the source code; under it one line of fine print (free, Chrome on a computer, no data collected, a subscription to each agency still required).
- **Demo popup**: icon + name, keywords input, the grey search button with the tab count, six tinted folder rows with pixel corners and the real counts (Archives unticked). The demo button never disables: a new search restarts the opening and keeps focus (`aria-busy` while tabs open); an empty field puts the example back in the field.
- **Browser strip**: rounded tabs; "Page en cours" / "Current page" then one tab per agency with a square folder dot and the keywords as the title (folder name as screen-reader text); one row on phones, the last tabs fading out; a line under it with the count and "Démonstration : rien n'est envoyé".
- **Example share code**: between dashed hairlines, labelled as an example.
- **Footer**: version, links, signature.

## Do's and Don'ts

- Do keep every claim factual (PRODUCT.md): no testimonials, user counts or newsroom names; agency names stay out of the text.
- Do keep the copy short: no detail of how agencies are added, no list of the precautions taken on import (they are a given, not a feature).
- Do label demonstrations: the strip says nothing is sent; the share code says it is an example.
- Do keep working notes out of the published HTML (anyone can read the page source); design intent lives in this file.
- Do keep the page dependency-free: no external fonts, scripts, analytics or cookies.
- Don't add décor that the extension doesn't have (clocks, datelines, codes, terminal bars), nor a tagline in the masthead.
- Don't put a label above a heading.
- Motion: one authored moment — the tabs open one after another (clip-path + rise, 0.5s ease-out, 150ms apart) when the strip comes into view and on every new search; off under `prefers-reduced-motion`.
- The store visuals and the link-preview images (`og-*.png`) are generated in the same style by `node store/visuels/make.js`.
