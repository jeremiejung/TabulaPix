# TabulaPix

***English** · [Français](README.fr.md)*

**One search, all your picture agencies.**

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/gdggcpmgjoaobfjlnbfmgfnjfgodgikp)** · website: [tabulapix.com](https://tabulapix.com/en/)

Chrome extension for picture editors: type your keywords once and search all your news picture agencies at the same time. TabulaPix opens one tab per agency with the results ready, using your own logged-in accounts. No scraping, no API keys, no passwords stored. Interface in English and French.

Everything is set up from the extension itself (**Edit** mode and **⚙** settings), without editing any file: agencies shown, order, folders, agencies added with automatic detection, editable addresses and field locations, language, Pixpalace subdomain. Ticked agencies and their order are remembered between uses.

Chrome extension (Manifest V3) in plain HTML/JavaScript: no dependencies, no build step. To work on the code: [`DEVELOPMENT.md`](DEVELOPMENT.md).

## Installation

[Install TabulaPix from the Chrome Web Store](https://chromewebstore.google.com/detail/gdggcpmgjoaobfjlnbfmgfnjfgodgikp), then pin the extension (puzzle icon 🧩 → pin next to **TabulaPix**). Updates then arrive automatically.

> If you have been using the version loaded from a folder, Chrome treats the store version as a different extension: your settings are not carried over automatically. In the old version, **⚙ › Export**; install the store version and **⚙ › Import…** that file; then remove the old version in `chrome://extensions` so that you don't have TabulaPix twice.

**Manual installation** (development version, from this repository):

1. Download this repository (**Code → Download ZIP** on GitHub) and unzip it, or clone it with `git clone`.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (switch at the top right).
4. Click **Load unpacked** and choose the repository's `extension` folder.
5. Pin the extension: puzzle icon 🧩 in the toolbar → pin next to **TabulaPix**.
6. Adjust your **settings** (⚙ button in the popup), in particular the subdomain of your Pixpalace space (see “Settings” below).

> **Do not move, rename or delete the folder after installing.** Chrome reads the extension directly from that folder: if it moves, the extension no longer loads (it is disabled, with an error in `chrome://extensions`).
> So choose a lasting location before installing (for example `Documents/TabulaPix`), not the Downloads folder or the Desktop.
> If the folder was moved: remove TabulaPix in `chrome://extensions`, then repeat step 4 choosing the `extension` folder in its new location. Chrome then treats it as a new extension, with the shipped settings: **Import** your last export to get yours back (hence the interest of exporting from time to time).

## Updating a manual installation

(The Chrome Web Store version updates itself.)

1. Download the new version (**Code → Download ZIP**) and unzip it.
2. Copy the **contents** of its `extension` folder into the `extension` folder already installed, replacing the existing files. Keep the same folder, in the same place: this is what keeps your ticked agencies and their order.
3. In `chrome://extensions`, click the **↻** (reload) button on the TabulaPix card.
4. If Chrome shows a warning about new permissions, accept it: the “Privacy” section below explains each of them.

If you installed with `git clone`: `git pull` in the repository folder, then **↻** in `chrome://extensions`.

If you had edited `config.js` (see [`DEVELOPMENT.md`](DEVELOPMENT.md)), note your changes before replacing the files, then copy them into the new `config.js`.

## Usage

1. Click the TabulaPix icon, or press **Alt + Shift + Y** (shortcut changeable in `chrome://extensions/shortcuts`).
2. Type your keywords and tick the agencies you want (**All** and **None** pills under the search button to go faster; for 10 s (adjustable in ⚙) the clicked pill shows ↶ and the time left: clicking it again restores the previous boxes).
   **Folders** group agencies, each in its own colour. On installation, the agencies come sorted into eight folders: News, Documentary, Aggregators, Stock, Celebrity, Press services, Archives and Search engines (some agencies of News, Documentary and Aggregators are ticked); they are yours to rename, recolour, reorder or delete (as long as they keep their shipped name, they follow the interface language). A folder's checkbox ticks or unticks all its agencies at once; it is half-ticked when only some of them are ticked (the counter shows how many). A click on a folder's title (or on **›**) folds or unfolds it, without ticking anything. Tabs open in the order of the list.

   **Saved selections**: to get a beat's agencies back in one click, tick them, then choose **+ Selection** (or **+** once you have some) and give it a name (“News”, “Celebrity”…). Each selection becomes a pill, after **All** and **None**. Selections keep the room: when the line is full, **All** and **None** become two icons (ticked box, empty box), then long names are shortened (full name on hover), then the ones that don't fit go into the **More (n)** menu, with saving. As soon as that menu appears, **+** joins it too, to leave room for selections. A click on a pill ticks exactly its agencies; it stays lit as long as the ticked boxes are its own. You can go from one pill to another; clicking the lit pill again brings back the ticks from before the first one. Ticking or unticking a box by hand turns the pill off: your ticks become the new starting point. With the keyboard, **Tab** reaches the row of pills and the arrows move between them.

   **Reorder at any time**: hovering over an agency or a folder shows its handle (on the right); drag it between two agencies, or onto a folder's title (highlighted) to put an agency there; near the bottom of the window or over the top of it, the list scrolls by itself. With the keyboard, **Alt + ↑ / ↓** on a checkbox does the same.
3. Press **Enter** or **Search**, right under the keywords: one tab opens per agency (the button shows how many). The keywords, this button and the buttons above them stay at the top while the list scrolls.
   Tabs open in the background: you stay on the tab you are on.
   Your last keywords are shown again (already selected) the next time you open TabulaPix: just type to replace them.
   An agency arriving with an update shows a **New** badge for a few openings.
   If a tab is already open on an agency's site (for example after a previous search), it is reused: the new search shows there instead of opening one more tab. This also works when the site sent that tab to its login page, on another address, right after TabulaPix opened it (sign in there, or search again: the same tab is used).

**Keep open:** the **column** button (first icon at the top of the popup) shows TabulaPix in a column on the right of the window (Chrome's side panel, version 116 or later). The column stays open when you switch tabs, so you can chain searches without reopening the extension; after a search, no message (the opening tabs are enough), except to name agencies skipped because they still need permission. While the column is open, the TabulaPix icon in the toolbar acts on the column (it doesn't open a popup on top of it). The last mode chosen is remembered on this computer: after **column**, the icon (and its shortcut) opens the column again, even once closed; in the column, the same button, pressed, brings the popup back and remembers it. To close the column without changing mode: the cross at the top of the column. It can also be reopened from Chrome's side panel icon.

For some agencies (Bloomberg, Abacapress, Pixpalace, Hans Lucas, Magnum, Myop, Signatures, Vu', Bestimage, Bureau 233, Phototélé, Starface, Greenpeace), the address cannot contain the search: the extension opens the page, types your keywords into the search field and clicks the button for you (allow a second or two more). Chrome asks once for permission for the site: when you tick such an agency, a “to allow” badge and an **Allow** banner offer to allow it (its cross closes it; it comes back if another agency needs allowing or a search skips one). So they arrive unticked on installation, and until their site is allowed, a search opens no tab for them (the button doesn't count them; in the side panel, a line names them after the search).

If an agency added later has neither an address with `{q}` nor automatic field filling, it is marked **“paste”**: the page opens and your keywords are copied to the clipboard; just press **Ctrl+V** (or **Cmd+V**) in the search field.

You need to be logged in to your agency accounts in Chrome, as usual: the extension does not sign in for you. For agencies with a sign-in page (Sipa and Signatures as shipped), hovering the agency also shows a **Sign in** icon, next to the handle: it opens the sign-in page in the agency's tab (or a new one), and that tab's last search runs again once you are signed in. Sipa shows a black page when a search arrives without a session: TabulaPix recognises it from the tab's title, opens the sign-in page in its place and runs the search again after you sign in. On Signatures, signing in happens in a window over the home page: the icon opens that home page, and you run the search again afterwards.

## Edit mode

The **Edit** button at the top (list icon, always spelled out; **Settings** is too in the side panel) switches to **Edit** mode, where agencies and folders are arranged, renamed, hidden, edited and deleted, right in the list. **Esc** or **Done** leaves it; searching is paused meanwhile. A row's tools (pencil, bin, eye) appear on hover or when the row has keyboard focus; the crossed-out eye of a hidden agency or folder always stays visible.

- **Order and folders**: as outside this mode: drag an agency by its handle (on the right) between two agencies, or onto a folder's title (highlighted) to put it there; drag a folder by its handle to reorder folders. A drag cancelled with Esc changes nothing. With the keyboard, **Alt + ↑ / ↓** on an agency's checkbox moves it (and into the next folder at the edge), on a folder's checkbox moves the folder.
- **Folders**: rename a folder right in its title, change its colour with its dot, hide it with its **eye** (the folder and its agencies disappear from the list and are never searched; their ticks are kept for when you show it again), delete it with the bin (its agencies are kept, outside any folder; **Undo** for the delay set in ⚙, 10 seconds by default), create one at the bottom of the list. A folder whose agencies are all hidden doesn't show in normal use either; hidden folders appear greyed out in Edit mode only.
- **Agencies**: rename an agency right in its name (a field frame appears on hover), like a folder: **Enter** or leaving the field saves, **Esc** cancels; for a built-in agency, **Restore the original** in its pencil brings back the shipped name. Then, on each line (from left to right, before the handle: pencil, bin, eye):
  - **eye**: hides the agency (it disappears from the list, its place is kept) or shows it again; it shows the state (open: shown, crossed out: hidden), its tooltip says what a click does; hidden agencies appear greyed out in Edit mode only.
    - **Reuters** comes in two versions, depending on your contract: **Reuters (points)** for credit-based accounts (shows your points balance), shown by default, and **Reuters (standard)** for accounts without points (free download), hidden by default: show the one that matches your account with its eye. **AFP (forum)** is also hidden by default.
  - **pencil** (“Configure”): opens the agency's settings (see below);
  - **bin**: deletes any agency, built-in ones included, at once; an **↶ Undo** line takes its place for ten seconds, with the time left (the countdown waits while the pointer is over it) (deleted built-in agencies can also be brought back later in ⚙ with **Restore**).
- **Selections**, at the top of the list: a click on a row (or its circle) **opens** the selection: the list shows its boxes, and ticking or unticking edits it at once (““News”: 4 → 5 agencies · **Undo**” under the row; a selection keeps at least one agency); at the top, in place of “Search paused”, a strip reads “Editing “News”: 4 agencies”, with **Undo** and **Close**. Click another row to switch to it, or the open row again to get your boxes back; with no selection open, boxes tick as usual. On **Done**, if a pill was lit when you entered, you get it back (with its edited content); otherwise you get your boxes back. Once open, rename it in its name (**Esc** cancels); the bin deletes it (**Undo** for the delay set in ⚙, 10 seconds by default); the **eye** hides it: its pill disappears, the selection stays here, ready to come back. Drag them by their handle, or **Alt + ↑ / ↓** in their name, to change the order of the pills.
- **+ Add an agency**, at the bottom of the list (also outside Edit mode), opens the add screen (**← Back** returns to the list).

### Sharing an agency or a folder

To send an agency or a whole folder to a colleague, with no account and no server: the newsroom's messaging (Slack, Teams, e-mail) carries it.

- **Close a tab**: an agency whose tab opened by TabulaPix is still open shows a small **×** left of its checkbox; one click closes that tab and unticks the agency (tick it again to bring it back). A tab you opened yourself, or took to another site, is never closed.
- **Send**: outside Edit mode, hovering an added or edited agency, or a folder's title, shows a paper-plane icon (or, in an agency's pencil, the **Share** button). TabulaPix copies a short code (`TabulaPix:1:…`) holding the agency, or the folder (name, colour) and its agencies shown: address, template, located field, sign-in page — never your ticks, settings or searches. Built-in agencies are only shared when you edited them (otherwise your colleague already has them); in a folder, they are just listed, to be filed there.
- **Receive**: paste the code into the keywords field (the **Share code** screen then opens by itself), into **+ Add an agency** (“Results page” field, even if already filled in) or into **⚙ › Backup and sharing › Paste a share code**. TabulaPix says what the code contains (e.g. “Folder “Celebrity” and its 4 agencies: …”) and what will happen, with names, with nothing to choose: **Add** or **Cancel**, or a single **Back to the list** button if you already have everything. In detail: what you are missing arrives ticked, a folder of the same name is reused; what you already have stays as it is (a built-in agency you haven't edited takes your colleague's settings). Every agency is checked like one added by hand; if it fills in a field, it arrives ticked with the “to allow” badge and the **Allow** banner (searches skip it until then).

### Adding an agency

In three steps:
  1. **Detect**: run a search on the agency's website, then paste the address of the results page and the keywords you typed (e.g. “Estonia border”) and click **Detect**. If the open tab is already the agency's results page, TabulaPix fills in its address, and the keywords too when they are your last TabulaPix search or the address's search parameter: just click **Detect**.
  2. **Check**: TabulaPix suggests a name (the site's domain, e.g. `search.reaphoto.com` → “Reaphoto”) and fills in the search address, with a green highlight on what it just filled in.
     - If the keywords are in the address (plain, with dashes, or wrapped: URL encoding, hexadecimal, base64, gzip and combinations of them), it is ready.
     - Otherwise (search stored on the server, like Pixpalace, or a page whose address doesn't change), TabulaPix will fill in the site's search field: click **Locate the field on the site**. Chrome asks for permission for that site (and that site only), the site opens with a TabulaPix banner: click its search field, then its button (or “No button: use Enter”; the banner can be dragged anywhere, and **⇅** moves it). TabulaPix then reopens on this step, with “✓ Search field” and “✓ Search button”.
     - **Try** runs a test search in a new tab, with the current settings.
  3. **Add the agency**: the button only becomes active when everything is correct; TabulaPix goes back to the list, where the agency appears ticked and highlighted.

  The “Type the address by hand” link lets you type an address directly, with `{q}` in place of the keywords (or `{q:slug}` if the site separates words with dashes: “Estonia border” → `Estonia-border`). Without `{q}`, the page opens and the keywords are copied to be pasted. **Technical details** (folded) show the template and encoding steps, or where the located field and button are. They also have a **Keywords without accents or special characters** box, for sites that answer with an error (403…) as soon as a keyword has an accent: é is sent as e, à as a, and so on (ticked out of the box for Warner Bros. Discovery). Deleting an agency that fills in a field also removes the permission granted for its site.

  Locating ignores ids generated on every page load (e.g. `…__bfac60392382`) and relies on stable landmarks (field name, class, button label…); if the site has several identical search forms, TabulaPix uses the first visible one and the button closest to the field. If the site changes its page, locate the field again (pencil then **Locate again**).

### Configuring an agency

- **Configure an agency** (its pencil): the same screen, straight at the form (name, folder, address), with **Save**. If the site has changed, **Detect the address again from the site** (folded, at the bottom) runs the detection again from a results page; for an added agency that fills in a field, its located field is kept if the keywords still aren't in the address. Every agency can be renamed, built-in ones included; for built-in agencies, **Restore the original** goes back to the shipped name and settings. **Sign-in page** (optional, under the search address) sets the page opened by the **Sign in** icon; empty it to remove the icon. If an update ships an agency you had already added yourself (same site and same name, or same address), your version is attached to it: your settings become those of the built-in agency, with **Restore the original** to go back to the shipped version.
  - **Update**: a built-in agency you edited no longer gets TabulaPix's fixes. When its way of searching has changed since, an **Update** badge appears on its row; its settings offer **Update** or **Keep my settings**.
  - **Built-in agencies that fill in a search field** (Bloomberg, Abacapress, Pixpalace, Magnum…): if one of them changes its page and the search no longer starts, open its pencil then **Locate again** to show it the field and button again (Bloomberg's specific delay is kept). Like any agency, they can also be detected again, switched to a search address (**Use a search address instead**) or moved to another site (the field is then located again there, with Chrome's permission for that site); **Restore the original** brings back the shipped behaviour.

## Settings

The **⚙** button at the top shows the settings right in the popup; **← Back** (or Esc) returns to the search. There is no Save button: each setting is saved as soon as you leave the field or press Enter, with a short “✓ Saved” next to it.

- **Needs attention** (at the top, only when needed): lists the ticked agencies whose site Chrome has not allowed yet, with an **Allow these sites** button.
- **Search**:
  - **Open tabs in groups, one per folder** (off by default) puts each folder's tabs in a Chrome tab group with the folder's name and colour (agencies outside folders stay ungrouped). After a search that opens tabs from several folders, a line offers to turn it on (three times at most, or until **No thanks**); the option is not ticked by default, since the Chrome permission it needs can only be asked on a click. Chrome asks for permission when you turn it on; turning it off gives the permission back. A later search reuses the folder's group if it is still open, even renamed, and keeps it as you left it: a group you collapsed stays collapsed (its tabs still load). **Collapse the groups** folds them all.
  - **Search in the Sirius article on screen** (shown only when Sirius is in the list): if the tab you are on is a Sirius article (`…/articles/185013/`), the search opens in that article's image search panel without reloading the page; unticked, always in a separate tab (handy on a small screen).
  - **Agencies removed from the list**: names the deleted built-in agencies; **Restore** brings them back (shown only when there are some).
- **Photographers**: ticking **Photographer address book** shows the **Photographers** button in the header, the **Open the address book** button right under the box and **Photographer address book** when you right-click the TabulaPix icon; off by default. An optional keyboard shortcut (no key suggested) can be set under **Shortcuts** (**General**). See “Photographer address book” below. Unticking the box hides the address book without erasing anything (“✓ Hidden, nothing erased.”). The same section holds the automatic lock, the distance unit, **Erase the address book** and, folded under **Another map server**, the address of the map tile server.
- **Backup and sharing**: to keep your configuration after a reinstall, or share it with colleagues.
  - **Export** saves it to a `.json` file. You first tick what it contains (everything the first time, then your last choice): **Settings** (language, Pixpalace subdomain, tab groups), **Agencies** (added agencies, edited or deleted built-in agencies, order, ticked boxes and hidden agencies), **Folders** (with their colours and which agency goes where), **Selections**, and **Photographer address book (encrypted)** when one exists (ticked by default) — never your searches. With the address book, the file can be larger than 1 MB: older versions of TabulaPix will not be able to open it, and the dialog says so. **Export first** (before an import or a reset) always saves everything. A partial file can only be read from TabulaPix 3.10.5 on. Its format is described in [`DEVELOPMENT.md`](DEVELOPMENT.md#configuration-file).
  - **Import…** loads such a file. Before anything changes, you choose:
    - **what** to import: **Settings** (language, Pixpalace subdomain and tab groups, each of which can be unticked), **Agencies** (added agencies, edited or deleted built-in agencies, order, ticked boxes and hidden agencies), **Folders** (with their colours and which agency goes where), **Selections** (the file's replace yours; an older file, without selections, keeps yours). The **Photographer address book** box (the address book and its settings) follows the mode: with no address book on the computer, it is installed; otherwise **Add** changes nothing here and opens the address book to add the entries to it (passphrase of the exported address book), and **Replace** takes the file's address book and settings. A damaged envelope is set aside and the rest is imported. What the file doesn't contain is greyed out, “not in the file”. Next to each one, TabulaPix shows what it will change in your configuration (e.g. “to add: 2 (Magnum, Myop) · already there: 29”, “Language: English → French”); when nothing would change, the button stays disabled;
    - **how**: **Replace** — what you tick replaces yours, the rest of your configuration doesn't change (with **Agencies** ticked, your agencies take the file's settings — address, located field… — and those you changed are named before you confirm) (everything ticked: the file entirely replaces your configuration, e.g. after a reinstall); or **Add** — only what you are missing is added, nothing of yours is removed or changed: the file's added agencies you don't have yet (those you already have, same address or same site and name, are kept as they are), the built-in agencies you deleted and the file still has, its folders you don't have (same name), and your agencies outside any folder go into the folder the file gives them. Handy for getting a colleague's agencies. **Add** is selected by default. In **Replace** mode, **Export first** saves your current configuration before you confirm; nothing is replaced before **Replace**.

    Every agency is checked like an agency added by hand; invalid ones are ignored. From the popup, Import opens TabulaPix in a tab (Chrome closes the popup when a file picker opens).
  - Sites to allow: if the file contains agencies that fill in their site's search field, no Chrome window opens at import: they arrive ticked, and the **Allow** banner, the “to allow” badges and **Needs attention** let you allow them at any time.
- **Agency sites** (only when an agency that needs one is in the list, neither removed nor hidden): type the subdomain in the field, followed by the end of the address.
  - **Pixpalace subdomain**: the part before `.pixpalace.com` in the address of your Pixpalace space (`www` by default). For example, for `https://mynewsroom.pixpalace.com/home`, type `mynewsroom`: Chrome then asks for permission for that address (“to allow” badge). An invalid value is reported under the field and not saved.
  - **Sirius subdomain**: the part before `.sirius.press` in your Sirius address (`www` by default). Sirius, the editorial system some newsrooms use, ships hidden (show it in **Edit** mode) and, like Pixpalace, asks for permission for its site.
- **General**: one row per setting.
  - **Language**: English or French. By default, TabulaPix follows the browser language (“Browser language”); the change applies immediately. The name and description shown in `chrome://extensions` and on the Chrome Web Store always follow the browser language.
  - **Time to undo**: 5 to 20 seconds (10 by default) to go back on a deletion, “Tick all” or “Untick all”.
  - **Shortcuts**: shows the keyboard shortcut that opens TabulaPix (Alt + Shift + Y by default) and, when the address book is on, the address book shortcut (no key by default: “not set”), each on its own line, with **Change in Chrome**.
- **Restore factory settings…** (link at the very bottom) opens a box that says what will be erased (added, edited or removed agencies, selections, site permissions, and always your folders, the order, the ticked boxes, your settings and the last search), with **Export first**, **Erase everything** and **Cancel** (or Esc). Nothing is erased before **Erase everything**.

These settings stay in Chrome on your computer and are kept across updates.

## Photographer address book

An optional address book of the photographers your newsroom works with, for finding one quickly near a place where a story is happening. It is off by default: tick **Photographer address book** in the settings; the **Photographers** button in the header or a right-click on the TabulaPix icon opens it in a tab (or brings its tab back).

- **Entries**: name (the only required field), first name, email, phone (put in international format when it is a valid number, such as “+33 6 12 34 56 78”; otherwise kept as typed, with a discreet “check this number”), up to 5 places, a website, up to 5 other links (https only, shown by site name, such as “Instagram · @name”) and notes. The first place is the main one; **+ Add a place** adds the others (a city where the photographer also works, for instance). A place can also be a whole country, “Latvia (whole country)”: offered when you type the country's name (in French or English), or with **Whole country** once the country is known; its point is the capital (approximate), the distance shows “≈” and **Directions** is not offered. When importing contacts (.vcf), an address with a country but no city gives a whole country. Each city comes from an embedded list of places, loaded only in the address book page: GeoNames “cities500”, about 238,000 places with more than 500 inhabitants (CC BY 4.0, about 7 MB; neighbourhoods are suggested after other places), and each point can be dragged on the map, or placed with a click after **Place on the map** (while an entry is being edited, the map reacts only to that request: the other entries' markers are inert).
- **Finding**: one field. Type a place (“saint etienne” finds “Saint-Étienne”): the map shows that place and the nearest entries, and the list is sorted by distance, in kilometres, from each entry's nearest place (the row shows that place, and its other cities in small type). The same field also filters by name, by any of the entry's cities or by a word in the notes. The map shows one point per place; clicking one shows the entry in the list. Each entry is a folder with tabs: the name (with the places, the distance and **Route**), **Contacts** (email and phone as links, write or call, each followed by a button to copy it), **Social** (website and links) and **Notes**; an empty tab is greyed out. **Edit** opens the form, and nothing else does; hovering an entry highlights its points on the map, and the other way round. Below 860 px wide, the map sits above the list (**Hide the map** folds it). Links open in a tab only when clicked; nothing is loaded before. With a starting place, **Directions** opens openstreetmap.org in a tab, with the starting point and the entry's nearest point (no name or other field); nothing is sent without that click.
- **Map**: map tiles come from `tile.openstreetmap.org` by default (© OpenStreetMap contributors); the address can be changed in the settings (**Another map server**). The tile server sees the area displayed, never the entries; since opening an entry zooms the map on its place, it can see roughly which places you look at. Without the map (offline, tiles refused), the list, the search and the sorting still work. OpenStreetMap asks applications to identify themselves: when you tick the address book, Chrome asks for access to `tile.openstreetmap.org`, which lets TabulaPix send `Referer: https://tabulapix.com/` with its tile requests, and nothing else. Refused, OpenStreetMap refuses the map tiles and the map shows them as blocked; **Allow the map**, under the map, asks again. Unticking the address book gives the access back.
- **Distance unit**: kilometres, miles or nautical miles (NM), chosen in the Options or in the address book **Settings**; the default is “Automatic”: miles when the browser is set to the United States, the United Kingdom, Liberia or Myanmar, kilometres otherwise.
- **Share**: the Share icon on an entry, or **Select** then **Share (n)** for several. **Encrypted TabulaPix file**: a passphrase of at least 12 characters, given separately; the recipient imports it into their address book with **Add**. **Contact card (.vcf)**: vCard 3.0, **not encrypted** (anyone who receives it can read it). **Import…**, in the address book Settings, also recognises a TabulaPix configuration file containing an address book: only the address book is read, with the passphrase of the exported address book. In the configuration export, the address book takes its settings with it (map, lock, unit); on import, the **Photographer address book** box takes both, according to the mode (see **Backup**); unticked, nothing in the address book changes.
- **Code to paste** (in **Share**): the entries in a short `TabulaPix-carnet:…` text, to send by message. **Encrypt with a passphrase** is ticked by default (at least 12 characters, given separately); unticked, the code is **readable by anyone who sees it**. **Copy the code** puts it on the clipboard without displaying it. Pasted into an address book's search field, or into **Paste a share code** in its Settings or in the TabulaPix settings, it opens the import preview (**Add** only, never “Replace”) instead of being searched. Pasted into the TabulaPix search, it is not searched: a notice points to the address book. An agency code pasted into the address book (search field or Settings) is recognised too: **Open the agencies** opens it in TabulaPix. Too many entries for a code: use the encrypted file.
- **Encryption**: entries are encrypted on your computer (AES-256-GCM, with a key derived from your passphrase by Argon2id: 64 MiB of memory, 3 passes, random salt; a deliberately slow, memory-hungry computation, so that trying passphrases in bulk is costly) and stored only in `chrome.storage.local`, encrypted. **There is no recovery without the passphrase**: choose a long one, and keep it. AES-256 is symmetric encryption, whose security margin stays large even against a quantum computer; the passphrase is the real limit. Older address books (PBKDF2-SHA-256) can still be read and switch to Argon2id on their first unlock; earlier builds of this branch cannot open an address book that has switched to Argon2id.
- **Locking**: the address book locks after 1 hour of inactivity (adjustable: 15 minutes, 1 hour, 4 hours, or only when the tab is closed, in Settings and in the address book **Settings**) and when its tab is closed. Within this delay, reloading the page does not ask for the passphrase again: the derived key (never the passphrase) stays in Chrome's session memory (`chrome.storage.session`, reserved to the extension's pages), never on disk, until locking, the delay expires or the browser closes; with “When the tab closes”, nothing is kept there.
- **Export and import**: **Export…** saves an encrypted `.json` file with its own passphrase, to send separately from the file. **Import…** asks for that passphrase, shows what will change, then **Add** (what is missing arrives; for an entry already there, the most recently changed version wins) or **Replace**.
- **Contacts from an address book**: **Import…** (in the address book **Settings**, or the caret next to **+ Add an entry**; files can also be dropped on the page) reads one or more vCard files (exported for instance from Contacts on Mac, Google Contacts or Outlook) on your computer, without sending anything. A preview shows what will be added, the entries already there (left as they are), the cities not found in the list of places (kept with no point on the map) and the contacts with no name (skipped). Up to 5 MB per file, 15 MB in all and 5,000 contacts per import. Common exports should come through well; still, check the preview.
- **Backup**: the full configuration export (**Export**, in the settings) can include the address book, still encrypted: the part **Photographer address book (encrypted)**, ticked by default when one exists. On import, with no address book on the computer, it is installed with its settings (it opens with the passphrase used at export). With one: **Add** loses nothing (the address book opens and adds the entries, the most recently changed version wins), **Replace** puts the file's address book and settings in its place. Share codes never contain the address book.
- **Unticking, erasing**: unticking the option hides the address book but keeps it (encrypted). **Erase the address book** deletes it for good, and **Restore factory settings** erases it too.

## Privacy

- No data collection, no passwords, no account.
- No network request, except for map tiles when you use the photographer address book (off by default): the extension opens tabs and, on some sites, types your keywords into the search field; its security policy forbids any script request (`connect-src 'none'`). See “Photographer address book” above.
- The only data stored: ticked agencies, their order, saved selections, folders, hidden, edited or added agencies (with their sign-in page), the last search and your settings, stored locally in Chrome (`chrome.storage.local`), never transmitted. Only the last search is kept (no history); it disappears when the extension is uninstalled.
- For the browser session only (`chrome.storage.session`, erased when Chrome closes): which tabs belong to which agency, and the search to run again after signing in.
- Permissions requested:
  - `storage`: remember your ticks and settings;
  - `sidePanel`: show TabulaPix in the right-hand column;
  - `contextMenus`: add **Photographer address book** to the right-click menu of the TabulaPix icon, only while the address book is on (no Chrome warning);
  - `tabs`: see the addresses of open tabs, to reuse an agency's tab that is already open instead of opening a new one, and the title of an agency's tab to recognise a page shown without a session (Sipa). Nothing is stored beyond the browser session, nothing is transmitted. For this, Chrome shows the “Read your browsing history” warning;
  - `tabGroups` (optional): put the tabs of each folder in a named tab group. Requested only when you turn on the “Tabs” option (Chrome then shows “View and manage your tab groups”), given back when you turn it off;
  - `scripting` + access to a site, requested one site at a time (Chrome prompt) only for agencies whose search field must be filled in (Bloomberg, Abacapress, Pixpalace, Magnum…, or an agency you add), and removed when you delete it: only to type the keywords into that site's search field and click the button. The extension reads nothing else on these pages.
  - `declarativeNetRequestWithHostAccess` + access to `tile.openstreetmap.org` (optional), requested only when you turn on the photographer address book: only to add `Referer: https://tabulapix.com/` to the map tiles requested by TabulaPix's own pages, as OpenStreetMap's tile usage policy asks. The pages you visit are never changed. Given back when you untick the address book, and removed by **Restore factory settings**;
  - Copying the keywords for “paste” sites needs no permission: it happens when you click **Search**.

On installation, Chrome therefore only announces “Read your browsing history” (`tabs`).

See also the [privacy policy](PRIVACY.md).

## Security

- Built-in agencies come from `config.js`, shipped with the extension, and added agencies from your settings: nothing is downloaded.
- The background script only accepts requests from its own popup, and only opens `https` addresses matching the site declared for each agency (including added agencies, whose address is checked when added and on every read).
- Before filling in a field, it checks that the tab is still on the agency's site.
- Locating a field on an added site: the banner is only shown in the tab opened for that purpose; the result is only accepted from that tab, on that site, and only contains where the field and button are (no page content is read or kept).
- Keywords are inserted as text (never as code) and encoded in addresses.
- Updates: the Chrome Web Store version updates automatically, after Google reviews each version. A manual installation never updates itself: only replace its folder with a version coming from this repository. Protect the GitHub account with two-factor authentication.

## Ideas

The direction considered for a future version (an encrypted vault for agency credentials) is described in [`ROADMAP.md`](ROADMAP.md).

## Development

Repository layout, editing the built-in agencies, configuration file format, icon, version numbers and releases: see [`DEVELOPMENT.md`](DEVELOPMENT.md). The version history is in [`CHANGELOG.md`](CHANGELOG.md).

## License

TabulaPix is released under the **MIT license** (see [`LICENSE`](LICENSE)): you may use, modify and share it freely, provided you keep the author and license notice. The software is provided “as is”, without warranty.

TabulaPix is an independent tool, not affiliated with the agencies mentioned. The names AFP, AP, Reuters, Getty Images, Sipa, Shutterstock, Adobe Stock, Abacapress, Rea, Pixpalace, MaxPPP, Bloomberg and others are trademarks of their respective owners.
