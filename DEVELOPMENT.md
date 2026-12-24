# Developing TabulaPix

***English** · [Français](DEVELOPMENT.fr.md)*

For working on the extension's code: built-in agencies, configuration file format, icon, versions and publication. Using TabulaPix is described in the [README](README.md).

## Repository layout

TabulaPix is a Chrome extension (Manifest V3) in plain HTML/JavaScript: no dependencies, no build step. The `extension/` folder is loaded as is by Chrome.

- `extension/manifest.json`: name, version, permissions.
- `extension/config.js`: built-in agencies (`AGENCIES`), shipped folders (`FOLDERS`) and newsroom options (`OPTIONS`); the fields are described in the comments at the top.
- `extension/pix.css`: the pixel corner (staircase, red pixels, cut-out boxes), the neutral text selection and search cross, shared by `popup.html` and `carnet.html` and loaded after their own stylesheet.
- `extension/popup.html`, `popup.css` and the `popup-*.js` scripts: the interface (popup and side panel), editor and settings included. The scripts share the same global variables and load in the order of `popup.html`: `popup-base.js` (shared elements, language, Settings view, messages, undoable deletion), `popup-editor.js` (agency editor), `popup-folders.js` (folders), `popup-backup.js` (backup, import and its confirmation, share codes, factory settings), `popup-status.js` (lines under the search, tab groups), `popup-urls.js` (search addresses, order, icons), `popup-rows.js` (Edit mode, an agency's row), `popup-permissions.js` (site permissions), `popup-list.js` (folders, list rendering, drag and drop, boxes), `popup-selections.js` (saved selections), `popup-main.js` (search and start-up, last). A file must not run anything at load time that depends on a file loaded after it.
- `extension/background.js`: opens the tabs, fills in search fields, locating banner, agency sign-in, tab groups.
- `extension/shared.js`: shared by both (agency checks, edits applied to built-in agencies, configuration file).
- `extension/detect.js`: detection of a search address from a results page, done locally.
- `extension/i18n.js`: interface texts in French and English (same keys in both languages); `extension/_locales/`: name and description shown by Chrome.
- `extension/icons/`: icons (SVG sources and PNG exports).
- `store/`: Chrome Web Store listing materials.
- `docs/`: the website [tabulapix.com](https://tabulapix.com), plain static HTML/CSS served by GitHub Pages (French at `/`, English at `/en/`, self-hosted fonts, no analytics or cookies). Its design system is in `DESIGN.md`, product facts in `PRODUCT.md`. Also there: `robots.txt`, `sitemap.xml` (both pages, with their language alternates) and `404.html`.
- `tests/`: Playwright tests of the extension (see “Tests” below).
- `tools/geo/`: builds `extension/data/places.js` (address book places) from GeoNames “cities500” (CC BY 4.0): `cd tools/geo && node build-places.js`. The source file is pinned by its SHA-256 in `tools/geo/cities500.sha256` and downloaded to `tools/geo/.cache/` (ignored by git). GeoNames regenerates this file every day: rebuilding from a new download means updating the hash (the script says how), then reviewing the diff and running `node tests/run.js carnet-geo`. To force a fresh download, delete `tools/geo/.cache/cities500.zip` and run it again. The pinned zip cannot be downloaded a second time (GeoNames only keeps the current day's version): keep a copy of the cache to rebuild exactly the same `places.js`. FR/EN exonyms are in `tools/geo/exonyms.js`.
- `tools/phone/`: copies `libphonenumber-js` (MIT; its phone metadata comes from Google's libphonenumber, Apache 2.0), version pinned exactly in `tools/phone/package.json`, into `extension/vendor/libphonenumber/` (`libphonenumber-min.js`, the browser “min” bundle that exposes the `libphonenumber` global, about 175 KB, plus `LICENSE` and `VERSION`), loaded only by the address book page: `cd tools/phone && npm ci --ignore-scripts && node vendor-phone.js`. The copied file is pinned by its SHA-256 in `tools/phone/libphonenumber-min.sha256`; to change version, edit `package.json`, run `npm install --ignore-scripts`, then `node vendor-phone.js --update-hash`, review the diff and run `node tests/run.js carnet-phone`.
- `tools/og-image.html`: template of the link-preview images `docs/assets/og-fr.png` and `og-en.png` (1200 × 630). Not published. To regenerate them, open it in Chrome at 1200 × 630 (add `?lang=en` for English) and take a screenshot, for instance with Playwright.
- Documentation, in English and French: `README`, `CHANGELOG` (an **[Unreleased]** heading always at the top), `ROADMAP`, this file; privacy policy in `PRIVACY.md`.

To try a change: load the `extension` folder with **Load unpacked** in `chrome://extensions`, then **↻** on the TabulaPix card after each change.

## Configuration file

The file created by **Export** is plain JSON, readable and editable:

```json
{
  "format": "tabulapix-config",
  "formatVersion": 8,
  "minReaderVersion": 1,
  "contains": ["settings", "agencies", "folders", "selections"],
  "exportedAt": "2026-11-06T10:00:00.000Z",
  "app": { "name": "TabulaPix", "version": "4.0.2" },
  "settings": { "language": "auto", "options": { "pixpalaceSubdomain": "www" }, "tabGroups": { "enabled": false, "collapsed": false } },
  "folders": [{ "id": "f-wire", "name": "Wire agencies", "color": "blue" }],
  "agencies": [
    { "id": "reuters", "builtin": true, "name": "Reuters (points)", "folder": "f-wire", "checked": true, "hidden": false },
    { "id": "custom-abc123", "builtin": false, "name": "Alamy", "url": "https://www.alamy.com/search.html?qt={q}", "checked": true, "hidden": false }
  ],
  "selections": [{ "id": "s-actu", "name": "Actu", "agencies": ["reuters", "custom-abc123"] }],
  "removedBuiltins": ["afp-forum"]
}
```

- `agencies` is in list order. Built-in agencies only carry `name`, `url`, `payload`, `encode`, `fill` or `login` when they were edited (`login`: sign-in page, `false` when the shipped one was removed); added agencies always carry their address (and `fill` when they fill in a search field, `login` when they have a sign-in page).
- `selections` (format 6): each may carry `"hidden": true` (format 7: hidden, no pill); the saved selections, in the order of the pills; each has a unique name and the list of agencies it ticks (unknown agencies are dropped on import). Imported with the “Selections” part (ticked boxes and hidden agencies go with “Agencies”); a file without `selections` leaves the user's own. Never in a share code.
- `settings.tabGroups` (format 5): the tab groups option, exported off when Chrome's permission is not granted. A file without it leaves the option as it is.
- **Share codes** (`TabulaPix:1:…`, `buildShareCode` / `parseShareCode` in `shared.js`): a small configuration file of the same format with `"share": true`, holding only the shared agencies (ticked, never hidden) and, for a folder, the folder itself; gzip-compressed, then base64url. On arrival it goes through `parseConfigImport` like a file (decompression capped at 1 MB) and is always merged in **Add** mode; a built-in agency the receiver hasn't edited takes the code's settings. A code whose number is higher than `SHARE_VERSION` is refused with a message asking for an update.
- **Import choices** (what and how) are made in TabulaPix, not in the file: the format is the same whatever is imported later.
- `contains` (format 8): the parts in the file, chosen at export among `settings`, `agencies`, `folders`, `selections` (`EXPORT_PARTS`). A missing part is never imported (greyed out, “not in the file”). Without `agencies`, `agencies` holds only the built-in agencies reduced to `{ id, builtin, folder? }` (enough to file folders and read selections), or nothing when only settings are exported. A partial file carries `minReaderVersion: 2`: a version that doesn't know `contains` refuses it instead of importing it wrongly. A full export keeps `minReaderVersion: 1`. A file without `contains` (older) holds everything.
- **Compatibility between versions**: new versions only *add* optional fields, never change the meaning of an existing one (`formatVersion` goes up). So a newer TabulaPix reads older files (missing fields get their default value), and an older TabulaPix reads newer files, ignoring what it doesn't know yet (the import summary says so; built-in agencies it doesn't know are counted separately). Only an incompatible change, to be avoided, would raise `minReaderVersion`: an older TabulaPix then refuses the file and asks for an update.
- **Folders** (`folders: [{ "id", "name", "color", "collapsed", "hidden" }]`, and a `folder` field on each agency) are exported and imported with the rest, including each folder's colour (`blue`, `teal`, `green`, `amber`, `orange`, `red`, `pink`, `violet`, `gray`) whether it is folded and whether it is hidden. A folder's checkbox is not stored: it is derived from its agencies.

## Editing the built-in agencies

Everything is in **`extension/config.js`**. Each agency has a name and an address where the keyword is replaced by `{q}`:

```js
{
  id: "getty-actu",
  name: "Getty Actu",
  url: "https://www.gettyimages.fr/search/2/image?family=editorial&phrase={q}"
}
```

Optional fields:

- `defaultChecked: false`: unticked on a first install. `defaultHidden: true`: hidden (to be shown with its eye in Edit mode), applied the first time the agency appears, including on an update (AFP (forum), Reuters (standard)).
- `folder`: its folder, among those declared in `FOLDERS` (fixed `id`, French and English names, colour). The shipped folders are created on a first install (or for a user who has no folder yet); after that, folders belong to the user: an update never creates, renames or deletes one.
- `login`: its sign-in page (the **Sign in** icon) and, with it, `loggedOutTitle`: the exact tab title when a search is shown without a session (Sipa: `Sipa Press`). TabulaPix then opens the sign-in page in that tab and runs the search again once the user is signed in.
- `revised`: the TabulaPix version where its way of searching changed (e.g. `"3.10.1"`). Set it with every fix to the address or the fill: for anyone who edited this agency before that version, an **Update** badge and a box in its settings offer to take the shipped version or keep theirs (the version the user saved is kept in `overrideSeen`).

A new built-in agency goes into its folder if the user still has it (even renamed), otherwise outside any folder; for existing users it arrives unticked, at the end of the list, with a “New” badge for five openings (until it is ticked or moved). If a user had already added the same agency by hand (same address, parameters included apart from the keywords, or same site and same name), their own is kept and the built-in one is set aside like a deleted agency (**Restore** in the settings brings it back). An import keeps the file as it is.

Tip for finding the address: run a search on the site with easy-to-spot words (e.g. `midterms texas democrats`), copy the URL of the results page and replace the words with `{q}`. Depending on the site, spaces appear as `%20` or `+`: replace the whole thing, separators included.

Newsroom-specific values are not hard-coded: they go through an option, inserted in the address with `{opt:name}` (see `OPTIONS` at the bottom of `config.js`).

Some sites (AFP news, Sipa, Rea, AgencesONline, Gamma-Rapho) “wrap” the search in the URL (hexadecimal, or gzip + base64). For them, the content is described in `payload` and the encoding steps in `encode` — see the comments at the top of `config.js`.

For sites whose address cannot contain the search, the field to fill in and the button to click are given instead (`fill`), as CSS selectors. Such a site needs Chrome's permission, which the user grants on demand: a “to allow” badge appears when the agency is ticked. Don't add it to `host_permissions` in `extension/manifest.json`: Chrome would announce it on installation, and adding one disables the extension for existing users until they accept it.

After any change: `chrome://extensions` → **↻** (reload) button on TabulaPix.

## Icon

A text cursor in a frame with a white background (readable in dark mode), rounded on the left, square at the bottom right and a pixel staircase at the top right (with a red pixel), and a red magnifying glass at the bottom right. Sources in `extension/icons/`, drawn on a whole-pixel grid for each size: `icon.svg` (128 px), `icon-48.svg`, `icon-32.svg` and `icon-16.svg` (pixel by pixel), plus the dark variants `icon-16-dark.svg` and `icon-32-dark.svg` (window header and site in dark mode). The site keeps copies (`docs/assets/tabulapix*.svg`). The PNGs `icon-16/32/48/128.png` (and `icon-16/32-dark.png`) are their actual-size exports, on a transparent background. Since the square bottom-right corner, only `icon-128.png` was exported again: at the other sizes the difference is hidden by the magnifier; export them all again at the next change to the icon.

## Tests

The tests load the extension (`extension/` folder) in Chromium with [Playwright](https://playwright.dev/), in a fresh profile, and check behaviour in the real popup or side panel:

```bash
node tests/run.js              # all tests
node tests/run.js selections   # only files whose name contains "selections"
node tests/run.js --serial     # one file at a time (by default, up to 4 files run in parallel)
```

You need Node.js and Playwright with its Chromium (`npm i -g playwright && npx playwright install chromium`). A test fails if it prints a "ÉCHEC" (failure) line or if the page has errors. The older ones (first run, reopen, import…) are mostly regression checks: they replay a path and check that no error shows up. Run them before each release.

## Version numbers

The version number (`version` in `extension/manifest.json`) **only changes when submitting to the Chrome Web Store**, once per submission, however many changes were merged in between:

- **fix or improvement**: last digit (3.2.0 → 3.2.1);
- **new feature**: middle digit (3.2.x → 3.3.0);
- **major change**: first digit.

The store refuses a number lower than or equal to the published version: there is no going back.

The version history is kept in [`CHANGELOG.md`](CHANGELOG.md).

## Chrome Web Store

The listing materials (descriptions, permission justifications, review instructions) are in [`store/fiche-chrome-web-store.md`](store/fiche-chrome-web-store.md) (in French, with the English texts to paste), the screenshots and promotional images in [`store/images/`](store/images/) (made from the real interface, French and English, together with the site's link-preview images `docs/assets/og-*.png`: `node store/visuels/make.js`), and the privacy policy in [`PRIVACY.md`](PRIVACY.md). Never name agencies in the store descriptions.

## Releasing a version

1. Choose the number (see “Version numbers”) and set it in `extension/manifest.json`.
2. In `CHANGELOG.md` and `CHANGELOG.fr.md`, add the version heading (number, date, “Chrome Web Store”) under **[Unreleased]**, which stays at the top, empty.
3. Update the version in the configuration file example (“Configuration file” above), the package name in `store/fiche-chrome-web-store.md`, and, in `docs/index.html` and `docs/en/index.html`, the version shown in the footer and `softwareVersion` in the structured data (`application/ld+json`) at the end of `<head>`, and the version in the footer of `docs/faq/index.html` and `docs/en/faq/index.html`.
4. Build the package from the `extension` folder, without the SVG sources or Leaflet's default marker and layer images, which the address book never uses (49 files):

   ```bash
   cd extension && zip -q -X -D -r ../TabulaPix-X.Y.Z.zip . -x '*.svg' 'vendor/leaflet/images/*'
   ```

   The `.zip` files are ignored by git (`.gitignore`).
5. Load the extracted package in Chrome and try it, then send it to the Chrome Web Store. If the permissions changed, update their justifications in the developer console (texts in the store listing file). Submit the package on its own: a new package alone is usually reviewed within minutes, while new screenshots or promotional images take about 12 to 24 hours. Once the package is live, send the new images in a separate submission.
6. On GitHub, publish a release `vX.Y.Z` with the package attached.
