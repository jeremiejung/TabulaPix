# Changelog

***English** · [Français](CHANGELOG.fr.md)*

Versions published on the [Chrome Web Store](https://chromewebstore.google.com/detail/gdggcpmgjoaobfjlnbfmgfnjfgodgikp) are marked. The version number only changes when submitting to the store (see “Version numbers” in [DEVELOPMENT.md](DEVELOPMENT.md)).

## [Unreleased]

- New optional **newsroom configuration**, off by default (tick it in the Options, “Backup and sharing” section). TabulaPix links to a signed file that your newsroom shares in a shared folder (or imports it by hand, in Brave by default) with an invitation code pasted once, then offers new versions; you choose what to apply (agencies, folders, selections, settings, newsroom photographer address book), and your own changes are kept. The **Newsroom** page, opened with the admin's photographer address book passphrase, guides an admin in four steps to create their admin rights, gather the newsroom entries and share everything with the team; a picture editor who is already linked can become an admin without unlinking. The shared configuration is signed but not encrypted; only the newsroom address book is. TabulaPix reads the chosen file and sends nothing; no new permission. The file holds no agency login or password.
  - TabulaPix reads the newsroom file each time the popup or the Options open, and checks it only when it has changed; away from the office, “Shared folder unreachable” shows at most once a day. Each setting gets its own unticked line with its values (“Language: français → English”). A version you kept against the newsroom's says “Different from the newsroom version · Compare…”, in the Options and in the agency editor. The admin-rights backup now holds everything needed to take the latest version back, with no second secret; a folder that looks personal (Downloads, Desktop…) is pointed out before the first share; the export says admin rights are not included.
  - The Newsroom page's guide can be left midway and resumed on the same screen, with what was typed: “Resume the guide”, under the edition line.
  - Only two passphrases: “your passphrase” for everything that stays with you (address book, Newsroom page, and by default the admin rights backup, another passphrase still possible) and “sharing passphrase” for what you send. Older backups still open. Shorter texts in the newsroom configuration.
  - In the guide, “Later” for sharing your address book entries only holds for that screen: the question comes back when you return to it, resume the guide or reload the page.
  - In the guide, unticking the address book before the first share removes the entries taken from your own address book and asks again, with “Include my notes”.
  - First share: the line before the folder picker says Chrome refuses Desktop, Documents and Downloads themselves (a subfolder works); closing the picker reads “No folder chosen: nothing was shared.”
  - **Stop administering on this computer…** (Newsroom page, Team): the computer switches straight to receiving its newsroom, with no code to paste and no file to choose; nothing is shared and your own data does not change. A removed admin does the same with “Receive in Options”. An invitation or admin code pasted in “Paste a share code” now says what to do given this computer's state (admin, linked, or neither). A newsroom never shared, or a pending request to join the admins, can be abandoned there too.
  - Small visual fixes: “10 s” no longer splits, the unlock box no longer repeats its title, “No change.” without repetition.
- Texts made consistent everywhere: one date format (“Dec 29”, with the year when it is not the current one), French non-breaking spaces, “✓” at the start of confirmations, and the same words for the same things (“Tick all”, “+ Add an entry”, “Update TabulaPix”). The “Tab groups turned on” message points to the right section (Options › Search). In English, the settings screen is now called “Options”, as in French; “Settings” only names the settings part of an export or of the newsroom configuration, and the address book's own panel.
- Export and import list their parts in one order, the same as in the newsroom configuration: Agencies, Folders, Selections, the photographer address book, then Settings last. Erasing the address book (or restoring factory settings with it) now asks to type “ERASE”, the word on the button.

## 4.0.3 — 25 December 2026 (Chrome Web Store)

- Settings are shorter and in a new order: Search, Photographers, Backup and sharing, Agency sites, General (language, time to undo, shortcuts). Most explanations are cut to a short line or removed where the control already says it; no setting is removed. In **Agency sites**, the end of the address follows each subdomain field. **Open the address book** sits right under its box. Unticking the address book says “✓ Hidden, nothing erased.”. **Restore factory settings…** becomes a discreet link at the very bottom; its confirmation still lists what will be erased. In the address book **Settings**, the backup help line is gone and **Erase the address book** is the same discreet link at the end.
- When the map is not allowed, the line under the box now says so plainly: “Map not allowed. The list and the distances work without it.”
- Exporting the photographer address book now asks for the **File passphrase** first: **Keep the address book passphrase** (default) or **Choose another passphrase** (typed twice, as before). Kept, the file opens with the address book passphrase in use at export, with nothing to type. The same dialog appears in the address book **Settings** and in the TabulaPix settings when **Export** includes the address book; there, another passphrase uses the open address book, or asks for its current passphrase if it is locked. Sharing selected entries as a file uses it too, with another passphrase selected first. Files stay in the same format: older files still import.
- **Agency sites**: the Pixpalace and Sirius subdomain fields, and **Search in the Sirius article on screen**, stay shown but are greyed out and disabled while no agency in your list uses them (hidden in **Edit** mode or removed), with the reason as a tooltip (“No Pixpalace agency in your list”). They follow list changes live.

## 4.0.2 — 24 December 2026 (Chrome Web Store)

- Photographer address book: a second double-click on the same entry or point (or Enter again) steps back to show the place searched and the photographer together, with the line. If the map was moved in between, it zooms in again.

## 4.0.1 — 24 December 2026 (Chrome Web Store)

- Photographer address book: each entry shows its place first, with the distance and **Directions** on the right; sharing and **Edit** move below. These buttons are quiet and stand out on hover. A click (or Enter) on an entry or its point selects it: it lifts out of the list, lighter and outlined, its point stays red on the map, with the line and distance to the place searched, and the map frames the entry and that place together; another click, a click on the map or Esc deselects it. A double-click on an entry or its point (or Enter on a selected entry) zooms in on its city. An entry with no place shows “No place”. The Contacts, Social and Notes tabs add their word to their icon on each entry where they fit without cutting the name, icons only otherwise. In the list header, a thin rule separates **Select** from **+ Add an entry**.

## 4.0.0 — 23 December 2026 (Chrome Web Store)

- New optional **photographer address book**, off by default (tick it in the settings, “Photographers” section). It opens from the **Photographers** button in the header, from **Photographer address book** when right-clicking the icon, from an optional keyboard shortcut or from **Open the address book** in the settings. A world map and a place search that works offline (embedded GeoNames “cities500” list: about 238,000 places with more than 500 inhabitants, CC BY 4.0, about 7 MB) show the nearest photographers first, sorted by distance, in kilometres, miles or nautical miles.
- Entries are encrypted on your computer (AES-256-GCM, key derived from your passphrase with Argon2id, 64 MiB of memory) and stored only in encrypted form. There is no recovery without the passphrase. The address book locks after 1 hour of inactivity (adjustable, or only when the tab closes), when its tab is closed and with **Lock** in its masthead. Within that delay, reloading the page does not ask for the passphrase again: the derived key stays in Chrome's session memory, never on disk.
- An entry holds name, first name, email, phone, up to 5 places (the first one is the main place), a website, up to 5 other links and notes. Links are https only (“instagram.com/name” or “www.site.fr” get https://; an http address is refused with a message); they show under the name with their network's icon (Simple Icons, CC0), nothing is loaded before the click, and they open in a tab without passing on the page they came from. A valid phone number is saved in international format (“+33 6 12 34 56 78”); a national number is read with the country of the main place, otherwise with the interface language; a number that cannot be read is kept as typed, flagged by “check this number”. Formatting comes from libphonenumber-js (MIT), copied into the extension.
- A place can be a whole country (“Latvia (whole country)”), useful for someone based in a small country: point at the capital, approximate distance (“≈ 1,700 km”), hollow marker, no directions. While an entry is being edited, a point is placed only on request (**Place on the map**, then a click; Esc cancels).
- List and map: the search field takes a city, a name, a word from the notes or a share code. With a starting place, the list is sorted by each entry's nearest place, the row shows that place (“also:” names the others), the distance follows the straight line drawn on the map, and **Directions** opens car directions on openstreetmap.org in a tab; only the two points are in the address, and nothing is sent without that click. The map shows one point per place; hovering an entry highlights its points, and the other way round. Email and phone are links, with a button to copy them. The list column can be widened by dragging its edge; below 860 px, the list comes first, then the map, which can be folded away (**Hide the map**).
- Sharing: **Share** on an entry (or on several with **Select**) copies a code to send by message; its menu also offers an encrypted code, an encrypted file or a contact card (.vcf). Pasted into an address book, a code only adds what is missing; pasted into the TabulaPix popup, it offers **Open the address book**. An agency code pasted into the address book offers **Open the agencies**, which opens the TabulaPix side panel (or its window in a tab) on that code's import.
- Importing: a single **Import…**, in the address book settings, recognises the file by its content: an address book export, a configuration file, or one or several .vcf contacts. Files can also be dropped on the page. An empty address book guides the import (where to find the .vcf in Contacts, Google Contacts, Outlook) with **Import contacts…**, which the caret next to **+ Add an entry** also offers, along with **Paste a share code…**.
- Contacts (.vcf, versions 2.1, 3.0 and 4.0), read on your computer without sending anything: name, first name, email, phone, each address as a place (placed with the list of places or with the contact's coordinates; a country with no city gives a whole country), URL as the website, the other https addresses and profiles as links, and organisation, job title and note in the notes. For a contact with no city, a city named in its notes, company or job title (“based in Lyon”, “Studio Marseille”) is offered, ticked. A preview comes before anything is added; entries already there are not changed.
- Backup: **Export…** creates an encrypted file with its own passphrase, to send separately; import can **Add** (the most recently changed version of an entry wins) or **Replace**, after a second step that says what will be lost. The full configuration export can include the address book, still encrypted, with its settings; on import, with no address book on the computer, it is installed, otherwise **Add** loses nothing and **Replace** puts the file's address book and settings in its place. Agency share codes never contain it. **Restore factory settings** erases it; unticking the option keeps it; **Erase the address book** deletes it, after typing “DELETE”. The lock delay, the distance unit and the map server are set the same way in the address book settings and in the TabulaPix settings.
- The address book has TabulaPix's look: a masthead with the logo, the pixel corner on each screen's main action and on its search field, square pins that read in light and dark mode, a fixed list header holding its messages, as in the popup.
- Compatibility: an older version reads a “whole country” place as a place with no city, with its country and its capital's point; it ignores `whole` and drops it if it saves the entry again.
- The privacy promise changes: no network request, except for map tiles when you use the photographer address book. The tile server (OpenStreetMap by default, changeable in the settings) sees the area shown, never the entries; opening an entry zooms the map on its place, so it can see roughly which places you look at. README, privacy policy, FAQ and store listing are updated.
- Map tiles from OpenStreetMap carry `Referer: https://tabulapix.com/`, as its tile usage policy asks. This needs an optional access to `tile.openstreetmap.org`, requested only when you tick the address book; if refused, the map shows the tiles as blocked, and **Allow the map** asks again. Unticking the address book gives the access back.

## 3.11.20 — 15 December 2026 (Chrome Web Store)

- Dark mode: in the column, the pressed “column” button is a lighter grey, so its state is clearly visible.
- Window or column: the column is now really remembered. In 3.11.19 the choice was saved by the window, which Chrome closes as soon as the column opens, so it was lost. The column now saves it when it opens, and the remembered mode applies as soon as Chrome starts.

## 3.11.19 — 15 December 2026 (Chrome Web Store)

- Window or column: the last mode chosen is remembered on this computer. After “Keep in a column”, the extension icon (and its shortcut) opens the column again; in the column, the same button, pressed, brings the window back. Handy when the screen changes between the office and home.
- Selections row: the same gap under the search button as between the field and the button, and less space below; “+ Selection” stays in full while there is room (it only becomes “+” when the row is full).

## 3.11.18 — 14 December 2026 (Chrome Web Store)

- The selections row (**All**, **None**, your selections) stays at the top with the field and the button when the list scrolls: the search scope and the undo countdown stay within reach.
- **Edit** mode: selection names take all the room; the bin and the eye show on hover.
- Agency editor: when editing, the “Cancel” button is gone (“Back” at the top does the same); the sign-in page help is shorter.
- Options: “Undo” and “Language” no longer repeat their heading above the menu.

## 3.11.17 — 14 December 2026 (Chrome Web Store)

- Adding an agency: after locating the field and button on the site, the **Folder** menu only offered “None” (folders were not loaded yet when the window reopened); all folders are back, with the one chosen before locating.
- All / None: when the undo countdown ends, the list no longer jumps back to the top if you had scrolled it.

## 3.11.16 — 12 December 2026 (Chrome Web Store)

- All / None: during the undo countdown, hovering the button no longer shows a black label with only the number on top of it (the arrow disappeared); the button keeps its look. It happened when the system font is slightly wider, for example on macOS.

## 3.11.15 — 9 December 2026 (Chrome Web Store)

- Screen readers: the undo announcement gives the delay actually set in the options (5, 10, 15 or 20 seconds), instead of always saying “fifteen seconds”. Same for the **All** and **None** announcement.
- Agency editor: the “Configure “…”” title wraps instead of cutting off the agency's name.

## 3.11.14 — 9 December 2026 (Chrome Web Store)

- Security: a tampered configuration file or share code (a value of an unexpected type, for example) is cleanly refused, with the usual message for an unrecognised file or code, instead of stopping the import silently.
- Security: while locating the search field on a site, only the user's real clicks count; a click simulated by the page's script no longer picks anything.

## 3.11.13 — 9 December 2026 (Chrome Web Store)

- New built-in agency: **Roger-Viollet**, in the Archives folder (unticked on install). If you had already added it yourself, it is attached to the built-in agency, without a duplicate and with your settings.
- Warner Bros. Discovery: a search with accents no longer returns a 403 error. The site refuses any accented character in the address, while its search ignores accents: keywords are sent there without accents (é becomes e, à becomes a, and so on), and œ, ’ or « » become oe, ' and ". Other agencies still receive the accents.
- New agency setting, in its **Technical details**: **Keywords without accents or special characters** (unticked by default, ticked for Warner Bros. Discovery). It lets you fix an added agency that answers with an error as soon as a keyword has an accent. It follows the agency in export, import and share codes.

## 3.11.12 — 9 December 2026 (Chrome Web Store)

- New option in ⚙, under the Sirius subdomain: **Search in the Sirius article on screen** (ticked by default). Unticked, the Sirius search always opens in a separate tab, even from an article, which is handier on a small screen. It is part of the exported and imported settings.
- Typing keywords while the list is scrolled to the bottom no longer moves it up with each keystroke.

## 3.11.11 — 9 December 2026 (Chrome Web Store)

- The undo countdown is a gauge that empties inside the button, instead of a dark fill that fades. When **All** and **None** are shrunk to icons (narrow panel), the button shows only the undo arrow: the gauge tells the time left, and nothing spills out of the button any more.

## 3.11.10 — 8 December 2026 (Chrome Web Store)

- The undo arrow (↶) is now drawn by TabulaPix instead of being a font character, so it looks the same on macOS, Windows, Linux and ChromeOS, and it sits on the text baseline, level with the countdown digits.
- The time to undo (All, None, deletions) can be set in the options, **Undo** section: 5, 10, 15 or 20 seconds. The default is now 10 seconds (instead of 15). It is part of the exported and imported settings.

## 3.11.9 — 8 December 2026 (Chrome Web Store)

- **All** and **None** can be undone: after a click, the button shows a countdown (↶ 15) on a dark fill that fades; clicking again restores the previous boxes. Ticking a box, applying a selection or searching keeps the new state.
- Deletion undos (agency, folder, selection) show the same countdown: “↶ Undo · 15”. The countdown waits while the pointer is over it or the button has keyboard focus.

## 3.11.8 — 8 December 2026 (Chrome Web Store)

- Sirius: in an article, the search runs the first time. Sirius opened its search panel but cleared the keywords from the address; TabulaPix sends them again once the panel is open (and, if needed, types them in its field).
- Closing an agency's tab with its cross also unticks the agency: you most likely no longer want to search there. Tick it again to bring it back.

## 3.11.7 — 8 December 2026 (Chrome Web Store)

- New built-in agency, hidden by default, in Aggregators: **Sirius**, the newsroom editorial system (AFP feed and in-house photos). Its subdomain is set in ⚙ › Settings (`www` by default). If the tab you are on is a Sirius article, the search opens in the article's image search panel without reloading the page; otherwise, in the image search page. An article tab is never reused for another search.

## 3.11.6 — 8 December 2026 (Chrome Web Store)

- Back to the list (an agency's pencil, settings): the list stays where you left it instead of jumping back to the top, and the edited agency stays on screen. Leaving Edit mode no longer jumps to the top either.

## 3.11.5 — 7 December 2026 (Chrome Web Store)

- A built-in agency you had already added yourself: your version is now attached to it, instead of staying an added agency beside the built-in one set aside. Your settings become an edit of the built-in agency (same name, address, folder, tick, selections), with **Restore the original** and future updates flagged. Agencies set aside by 3.11.4 are attached on first opening; they no longer show in “Removed agencies”, where some would have made a duplicate.
- Security: the button an agency clicks after filling in the field must be near the field. It is never a link that leaves the page nor another form's button: a booby-trapped share code can no longer make TabulaPix click “Sign out” or another account button. In those cases the search goes with Enter.
- Agencies to allow: the yellow banner has a cross to close it; it comes back if another agency needs allowing. After a search, the banner names the skipped agencies (no second message under the button).
- “Type at least one keyword” and “Tick at least one agency” stay until fixed; other messages still fold after 15 s.
- Keyboard: in the list, ↑ / ↓ go from one box to the next, Home / End to the ends, ← / → fold or unfold a folder (← from an agency goes up to its folder).
- Accessibility: the keyword field has a real name for screen readers; in dark mode, the footer's red ♡ and dot are lightened to stay readable.
- Very narrow side panel or strong zoom (200%): “Edit” and “Settings” become icons instead of overlapping the name, and folder names tighten.
- First installation: folders with no ticked agency arrive collapsed; the list shows what is used first.

## 3.11.4 — 7 December 2026 (Chrome Web Store)

- New built-in agencies (unticked, with the “New” badge): Connected Archives in Stock; a **Press services** folder (M6, StudioCanal, Netflix, Disney, Warner Bros. Discovery, Greenpeace) and a **Search engines** folder (Google, Bing, Brave, Ecosia, Qwant, Yandex, Baidu, Sogou, Naver, Seznam, Mojeek; image search).
- Update: a new built-in folder is created in your list with its agencies (or they go into your folder of the same name); a built-in folder you deleted is not created again. If you had already added one of these agencies yourself (even on another domain of the site, in the singular or with a flag, e.g. “Qwant Image 🇫🇷”), yours is kept and filed in the new folder, with no duplicate.
- Built-in folder colours revised, without red (new installations only: your folders keep their colours).
- Pixpalace: built-in sign-in page, on your subdomain (the one set in ⚙ › Options).
- Agencies that fill in a field: typing is followed by a simulated key press, like real typing (some suggestion fields didn't take the text: Greenpeace filled the field without running the search). “No button: use Enter” really sends the Enter key; the form is only submitted if the site doesn't handle it itself.
- Locating an added agency's field: an id whose start is generated by the site (“a4.1.6:MainAutoComp”) is matched by its end, which doesn't change; a too-short start (“a4.”) is no longer taken as a marker.
- Window footer: the “Source code on GitHub” link becomes **tabulapix.com** (the site, in the interface language; it links to the source code).

## 3.11.3 — 7 December 2026 (Chrome Web Store)

- Importing a file: the “Open tabs in groups” box (and “Collapse”) shows the file's setting right away, without leaving and reopening the settings.

## 3.11.2 — 5 December 2026 (Chrome Web Store)

- Messages: when switching between the search and the settings (or the add screen), the messages of the view you leave count as read and don't come back on return.

## 3.11.1 — 4 December 2026 (Chrome Web Store)

- Edit mode: the “Search paused” box keeps the button's staircase corner, dashed and without the red pixels; the “Editing “…”” strip takes the same outline (staircase, square bottom-right), solid.
- Messages: the import summary, the export confirmation, file or share-code errors, “Agencies restored” and the add screen's messages go away after a while, like the search field's (a little longer for long texts).

## 3.11.0 — 4 December 2026 (Chrome Web Store)

- **Close a tab**: a small × left of the checkbox of an agency whose tab opened by TabulaPix is still open; one click closes it. Never a tab opened by hand or taken to another site.

## 3.10.14 — 4 December 2026 (Chrome Web Store)

- 16 px icon (toolbar, window header, site): softer left corners, rounded with grey pixels outside and inside; dark variant included.

## 3.10.13 — 4 December 2026 (Chrome Web Store)

- Import in Replace mode: the settings details (language, Pixpalace subdomain, tab groups) show under “Settings”, no longer under “Selections”.

## 3.10.12 — 4 December 2026 (Chrome Web Store)

- “Update available”: shorter message (“… changed how Vu' is searched. What would you like to do?”) and buttons **Update** / **Keep my settings**.
- Icon: the frame's bottom-right corner is square (visible on the 128 px icon, the one for the extension and the Chrome Web Store).

## 3.10.11 — 3 December 2026 (Chrome Web Store)

- Footer (extension and site): the ♡, the signature's final dot and the version number's dots take the pixels' red.
- Website: the “Folders and sharing” text (selections, for example matching negotiated plans) and the “Privacy” text revised, in French and English.

## 3.10.10 — 3 December 2026 (Chrome Web Store)

- Two searches started in quick succession (double click on “Run the search”) no longer open two tabs per agency: the second waits for the first to open its tabs, then reuses them with the new keywords.

## 3.10.9 — 3 December 2026 (Chrome Web Store)

- **Vu'**: the search starts from the site's search page (its button changed and the home page's magnifier only unfolded). That page requires being signed in: the “Sign in” icon opens Vu''s sign-in page. If you had edited Vu' yourself, the “Update” badge says so.

## 3.10.8 — 3 December 2026 (Chrome Web Store)

- Folders: the title's two red pixels also light up when one of its agencies is hovered.

## 3.10.7 — 3 December 2026 (Chrome Web Store)

- Built-in agency you edited: if TabulaPix later changes how it is searched (like Signatures in 3.10.1), an **Update** badge says so; its settings offer to take the TabulaPix version or keep yours.

## 3.10.6 — 3 December 2026 (Chrome Web Store)

- Corners: the bottom-right corner of the search button and of folders becomes square. The keyword field gets a border one pixel thick and the logo's staircase corner, with its red pixel; on focus its border turns to ink. On hover, the button loses its two red pixels and a folder's title gains them. The site follows: “Add to Chrome” button, the demo's field, button and folders.

## 3.10.5 — 2 December 2026 (Chrome Web Store)

- **Export**: you choose what the file contains: Settings, Agencies, Folders, Selections (your last choice is kept). “Export first” always saves everything. A partial file can only be read from this version on.
- Import: the same four parts as export. Ticked boxes and hidden agencies go with **Agencies** (no longer with selections); **Selections** holds only saved selections. What a file doesn't contain is greyed out, “not in the file”.
- New agency **AP** (Associated Press) in the News folder. If you had already added it yourself, yours is kept.
- Edit mode: the help is titled "Help" and describes the current gestures, one action per line (rename by clicking a name, pencil, bin, eye, keyboard); the line about selections only shows when there are some.
- Edit mode: the selections row, unusable while arranging, is hidden; with no selection, the "Selections" block and its instruction are gone.
- Website: no rule between the demo and the tab strip it opens.

## 3.10.4 — 2 December 2026 (Chrome Web Store)

- Dark mode: the icon in the window's header and on the site has a dark variant (light outline, dark inside, white cursor) instead of a white square.

## 3.10.3 — 2 December 2026 (Chrome Web Store)

- Search button: firmer hover, a slight press on click and a very light shadow; same effect for the site's "Add to Chrome" button.
- Website: the source code link is only in the footer.
- Chrome Web Store visuals and site link previews: same intro sentence as the site.

## 3.10.2 — 2 December 2026 (Chrome Web Store)

- Website: shorter page (one intro sentence, two sections, no step-by-step instructions); the demo opens the same 6 tabs as the capture; 404 page in the site's style.
- Options: the help lines under the sections are removed.

## 3.10.1 — 2 December 2026 (Chrome Web Store)

- **Signatures**: the search is typed into the field of the site's home page. The site showed a “PDO … Base table or view not found” error when the first page opened in the session was a search with no results. Chrome asks once for permission for that site.
- Agencies that fill in the field: on a reused tab, the search was no longer typed if the site redirected its home page to another address (since 3.9.0).

## 3.10.0 — 2 December 2026 (Chrome Web Store)

- **New visual identity.** The logo keeps its frame, magnifier and cursor, but its top-right corner turns into big pixels, with one red pixel; the cursor becomes a thinner pixel text cursor; the magnifier takes a more muted red. The search button turns dark grey, with the same pixel corner and two red pixels; the other filled buttons and pills take that grey, and folder titles get the same corner. Bright red stays for errors and actions that cannot be undone.
- **Website and Chrome Web Store visuals** redone with the new identity: a sober newspaper-like page (rules, Libre Franklin headlines), no numbered steps or check marks, shorter texts; the install button is the extension's search button. Link-preview images follow.
- **Settings reordered**: Tabs, Quick access, Backup and sharing, Agencies (Pixpalace subdomain and removed agencies), Language, then Factory settings last.
- **Factory settings**: instead of Chrome's dialog, a box says what will be erased (added, edited, removed agencies, selections, site permissions), with **Export first**, **Erase everything** and **Cancel** (or Esc).
- **Import in Replace mode**: **Export first** button in the box; from the settings, the box shows on its own, at the top, and the summary then appears in its place.
- **Edit** is spelled out in the popup too; button icons no longer get squashed in a narrow side panel.
- The keyboard focus outline uses the text colour (no more red); error messages have an icon.
- **Signatures**: **Sign in** icon when hovering the agency. It opens the site's home page, where you sign in through a window; then run the search again.

## 3.9.1 — 1 December 2026 (Chrome Web Store)

- Import in Add mode: the selections preview takes into account the agencies arriving with the file (a selection made of those agencies is no longer announced as “with none of your agencies”); a skipped selection is named, with the reason.

## 3.9.0 — 1 December 2026 (Chrome Web Store)

- **Signatures**: searches now go through a search address, without filling in the field or asking for site permission. The search page opened on its own showed the session's previous search again, and the site sometimes answered with a “PDO … Base table or view not found” error.
- **Import selections in Add mode.** A new “Saved selections” box, unticked by default, adds the file's selections you don't have. A selection with the same name as one of yours is left alone, and only agencies you have go into it. The import preview and summary name them.
- **Share code security.** The screen for a pasted code shows the sites searches will go to. A code can no longer send a built-in agency (Reuters…) to another site under its name: that setting is not taken, and the screen says so. A sign-in page must be on the agency's site (the editor checks it, and one elsewhere coming from a code or file is ignored).
- Search address detection: when the keywords appear in several places (“/news/search?section=news&q=news”), only the search parameter is replaced.
- **Agencies that fill in the field:** the keywords are recorded before the page can finish loading (a cached page no longer misses them); a site that switches between “www.” and the bare domain is accepted (the permission asked covers both); if the picked button is gone, a real submit button is looked for before the simulated Enter key, and a form that refuses to submit counts as a failure.
- A button on the agency's page is never clicked instead of the right one: with “No button: use Enter”, Enter it is; if the picked button is gone, only a button of the same form can replace it. A fill that could not be done is dropped after 10 minutes, enough time to sign in (it no longer fires on a page opened later). On a reused tab, the fill waits for the new page.
- A configuration file can no longer send a built-in agency to another site under its name either (unless you had already moved it there); the preview and the import summary say so. On shared hosting (github.io, blogspot, Amazon S3…), a sign-in page on another subdomain is refused.
- **“Try”**, in the agency editor, always opens its own tab: it no longer takes a tab already open on the same site.
- Detection of an address wrapped in gzip then base64: it is now recognised even when the base64 contains “/” or ends with “=”.
- A message is no longer folded by an earlier message's timer; the side-panel button error folds like the others; a name containing “{name}” no longer garbles texts.
- An agency (or a folder) that was just added no longer flashes green each time it is moved: the "added" highlight stops at the end of its animation, and as soon as it is moved.

## 3.8.2 — 30 November 2026 (Chrome Web Store)

- **Messages under the search button** (information and errors): they unfold as they arrive and fold away by themselves after 15 seconds.
- **One look for all messages**, under the search, in the agency editor and in the settings: red for an error, green for a completed action, grey for information. Short messages unfold and fold the same way everywhere; a field error stays until it is fixed, an import summary until the next action. In the editor, errors (permission refused, invalid address…) now show in red.
- Shorter message when copying a code: “Code for the “News” folder (7 agencies) copied. Your recipient pastes it into the TabulaPix keywords field.”

## 3.8.1 — 30 November 2026 (Chrome Web Store)

- **Hide a selection.** In Edit mode, a selection's eye hides it like an agency: its pill no longer shows, on the line or in the **More** menu, and it stays ready to come back. The configuration file keeps it (format 7).
- Popup: as soon as the line is full (**More** menu shown), **All** and **None** stay as icons, to leave room for selections.

## 3.8.0 — 30 November 2026 (Chrome Web Store)

- **Saved selections.** Tick a beat's agencies, then **+ Selection** and give it a name (“News”, “Celebrity”…): it becomes a pill under the search button, after **All** and **None**. A click ticks exactly its agencies; the pill stays lit as long as the ticked boxes are its own. Clicking the lit pill again brings back the earlier ticks, even after going from one pill to another. Ticking or unticking by hand turns the pill off.
- **Room on the line.** When room is short, **All** and **None** become icons (ticked box, empty box), then long names are shortened (full name on hover or keyboard focus), then the extra selections go into the **More (n)** menu, with **Save the ticked boxes…**. The “All” and “None” buttons become these pills.
- **Edit mode.** A **Selections** block at the top of the list: a click on a selection opens it, the list shows its boxes, and ticking or unticking edits it; a strip at the top says which one, with **Undo** and **Close**. Rename it once open, delete it (with **Undo**) and reorder it (handle, or Alt + ↑ / ↓). On **Done**, you get back the pill that was lit, edited if need be, or your earlier boxes.
- The configuration file includes the selections (format 6), imported with “Ticked boxes, selections and hidden agencies” in Replace mode. Share codes don't contain them.

## 3.7.9 — 29 November 2026 (Chrome Web Store)

- On hover, a folder or agency name stays on one line, shortened with “…”, to make room for the send icon: the row no longer changes height. The 3.7.8 package published on the Chrome Web Store did not include this fix; 3.7.9 brings it.

## 3.7.8 — 29 November 2026 (Chrome Web Store)

- **Side panel: no message after every search any more.** The opening tabs are enough; a line only appears to name agencies skipped because they still need permission (“Not searched, to allow: Abacapress.”). 3.7.7's reserved-height status line is removed: messages unfold again when they appear, and the tab groups offer comes right after the search.
- **Missing keywords: the message shows under the button, in red** (“Type at least one keyword.”), like the other search errors, instead of Chrome's bubble; it clears as soon as you type.
- **Organise mode is now called “Edit”** (tooltip: “Edit the list: arrange, rename, hide, delete”).
- **An agency's pencil is now “Configure”** (“Configure “Sipa””), so it isn't confused with Edit mode.
- Settings: the **Pixpalace** setting moves down between **Tabs** and **Backup and sharing**; language comes first.
- Tighter header: less space between the search button and “All / None”.

## 3.7.7 — 28 November 2026 (Chrome Web Store)

- **Importing a code or a file: no Chrome window right away.** Agencies that fill in a field arrive ticked, with the “to allow” badge and the **Allow** banner, like any agency to allow; searches skip them until then. (Only a file's tab groups option is still requested at once.)
- **Where to paste a share code, clearer.** The copy message now says to paste it into the TabulaPix keywords field (always visible, always empty). The “+ Add an agency” screen says it too (“Paste it into “Results page”, even if it is already filled in”), and a code pasted into “Keywords searched” is recognised.
- **Side panel: a status line that no longer moves the list.** The confirmation (“8 tabs opened.”) and the tab groups offer share a line of reserved height; the offer takes the confirmation's place when it fades, after 15 seconds. Skipped agencies are named more briefly (“To allow: Abacapress.”).
- **The search field says “Keywords… or share code”**, for whoever receives a code.
- **Folders: the counter stays near the edge and no longer moves.** The send icon takes no space at rest and appears, on hover, to the left of the counter.
- Small fixes: screen readers no longer repeat the “Alt + ↑ / ↓” keyboard hint on every checkbox (announced once); the search field's hint stays readable in Organise mode; no dashed rule under an agency's title when editing; the manual-entry instruction is no longer green; “4 agencies are already yours, unchanged.” on the share-code screen.

## 3.7.6 — 27 November 2026 (Chrome Web Store)

- **Tab groups offered at the right time.** After a search that opens tabs from several folders, a discreet line offers “Group the tabs by folder? **Turn on** · **No thanks**” (in the popup, at the next opening). **Turn on** asks Chrome for the permission and ticks the option; the offer stops after three times, **No thanks** or a setting in ⚙ › Tabs. The option is not ticked by default: its permission can only be asked on a click, and making it mandatory would add a warning at installation and disable the extension for current users until they accept.
- Side panel: the “8 searches started.” line unfolds when it appears and folds away by itself after 15 seconds (or as soon as you type the next search); the tab groups offer unfolds the same way. No effect when the system asks for reduced motion.

## 3.7.5 — 27 November 2026 (Chrome Web Store)

- **Send an agency or a folder: a paper plane, outside Organise mode.** The share icon becomes a paper plane (tooltip “Send”); it appears on hover in the usual list, on folder titles and on added or edited agencies, and is no longer in Organise mode (which keeps pencil, bin and eye).
- **Organise mode: no more dashes under names.** An editable name looks like plain text; a field frame appears on hover, and the field opens on click.
- **An agency's sign-in page: out of “Technical details”.** The (optional) field now sits under the search address, with help saying what it is for. It was also out of reach for an agency whose search field was still to be located.
- Shorter message after restoring agencies (“✓ 2 agencies restored.”).

## 3.7.4 — 26 November 2026 (Chrome Web Store)

- **Organise mode: after clicking the eye**, the bin, pencil and share icons no longer stay on screen once the mouse has left (with the keyboard, they stay while focus is on the row).
- **A hidden agency keeps its tick**, greyed out, instead of looking unticked then ticked again: its tick never changed and takes effect again when the agency is shown. Ticking another box in Organise mode no longer clears the tick of hidden agencies.

## 3.7.3 — 26 November 2026 (Chrome Web Store)

- **Share code: a screen of its own.** A pasted code opens a “Share code” screen that no longer shows the add-agency form (address, keywords, **Detect**). It says what the code contains, with names (“Folder “Celebrity” and its 4 agencies: …”), then what will happen (“To add, ticked: 1 (Bestimage). The folder “Celebrity” will be created.”), without checkboxes or counters. **Add** or **Cancel**; if you already have everything, a single **Back to the list** button instead of a greyed-out **Add**. Importing a file doesn't change.

## 3.7.2 — 26 November 2026 (Chrome Web Store)

- **Side panel: a discreet line confirms the search** (“8 searches started.”), with the agencies skipped because they still need permission (“To allow, not searched: 1 (Abacapress).”). It clears as soon as you type the next search. The popup closes as before.
- **Organise mode in the side panel: tools on hover.** As in the popup, a row's tools (share, pencil, bin, eye) only appear on hover or keyboard focus of that row, instead of on every row; the crossed-out eye of a hidden agency or folder stays visible. The eye now always shows the state (open: shown, crossed out: hidden) and no longer changes icon on hover; its tooltip says what a click does.
- **No permission request on first launch any more.** Abacapress, Bloomberg and Pixpalace, which fill in their site's search field and so need a Chrome permission, are no longer ticked on installation: the first screen leads straight to searching. The permission is asked when you tick one of them. Nothing changes for current users: their ticks stay as they are.
- **An agency not yet allowed no longer opens an empty tab.** While its site awaits permission (“to allow” pill), a search skips it and the button doesn't count it; if only agencies to allow are ticked, a message says so.

## 3.7.1 — 26 November 2026 (Chrome Web Store)

- **Where to paste a share code.** **+ Add an agency** is now also at the bottom of the list outside Organise mode (where the share message sends your colleague), and a code pasted into the keywords field opens the add screen directly. An incomplete or damaged code is reported instead of ignored.
- **Organise mode: the bin no longer sits next to the name.** Tools are in the same order on agencies and folders: share, pencil, bin, then the eye, which stays in place next to the handle. The **Undo** line stays fifteen seconds instead of six, and a folder's bin tooltip says its agencies are kept.
- **File import: “Add” is selected by default**, the mode that removes and changes nothing. When there is nothing to replace, the **Replace** button looks disabled.
- **Permission banner on one line** (“3 agencies to allow.” + **Allow**); the list of agencies is in its tooltip and on the “to allow” pills.
- **Side panel: “Organise” and “Settings” spelled out** next to their icon (the popup keeps icons only).
- **Keyboard, Organise mode in the popup:** an agency's pencil, bin and eye can be reached with Tab again (they disappeared while the name had focus, since 3.7.0).
- **Add summary in sentences**, with names and no zero counts (e.g. “Folders added: 1 (Celebrity).”); for a share code, the box says “this code” instead of “this file”.
- Long folder names wrap instead of being cut off, and the undo line keeps “deleted” in full.
- “Tick at least one agency.” and the other search errors show in red; an agency name being edited has a visible keyboard focus ring.

## 3.7.0 — 25 November 2026 (Chrome Web Store)

- **Share an agency or a folder by copy / paste.** In Organise mode, a **share** icon on added agencies, edited built-in agencies and folder titles (and a **Share** button in an agency's pencil) copies a short code (`TabulaPix:1:…`) to paste into Slack, Teams or an e-mail. Your colleague pastes it into **+ Add an agency** or into **⚙ › Backup and sharing**: the import box opens in Add mode with what will actually be added (arriving ticked, in the shared folder). Never your ticks, settings or searches; no network, the newsroom's messaging carries it. A built-in agency the receiver hasn't edited takes the shared settings (e.g. a sign-in page).
- **Rename an agency right in the list** (Organise mode), like a folder. In this mode an agency is now dragged by its handle only, so that clicking its name lets you type.

## 3.6.13 — 25 November 2026 (Chrome Web Store)

- Tab groups: a group you collapsed in Chrome now stays collapsed on the next searches (its tabs still load). Before, every search unfolded it again. TabulaPix never unfolds a group by itself any more; “Collapse the groups after the search” still folds them all.

## 3.6.12 — 24 November 2026 (Chrome Web Store)

- Import preview: re-importing your own export no longer announces “settings replaced by the file’s” for the built-in agencies you had edited (e.g. a sign-in page added to Pixpalace): the settings were the same, only stored in a different order. Nothing was actually changed by the import.

## 3.6.11 — 24 November 2026 (Chrome Web Store)

- **Import shows what will change.** Next to each part, the confirmation now compares the file with your configuration instead of describing the file: right after an export, re-importing shows “to add: 0 · already there: 31” and the button stays disabled. In Replace mode it names the agencies that arrive, those that are removed and those whose settings (address, located field…) would be replaced by the file's, and shows each setting as “current → file”.
- **Add mode brings back the built-in agencies you deleted** when the file still has them (with the file's tick, folder and settings for that agency).
- **Settings one by one**: language, Pixpalace subdomain and tab groups can each be unticked when importing (all ticked by default).
- The **version number** is shown at the bottom of the window, before the source code link.

## 3.6.10 — 24 November 2026 (Chrome Web Store)

- **Choose what to import, and how.** Importing a configuration file no longer always replaces everything:
  - **what**: Agencies, Ticked boxes and hidden agencies, Folders (with their colours), Settings — each shown with what the file contains;
  - **how**: **Replace** (what you tick replaces yours, the rest doesn't change; all ticked = as before) or **Add** (only what you are missing: the file's added agencies you don't have yet, its folders, and a folder for your agencies outside any folder — nothing of yours is removed or changed).
- The configuration file now includes the tab groups option (format 5).

## 3.6.9 — 23 November 2026 (Chrome Web Store)

- Organise mode: the colour dots of a folded folder now show under its title when you click its colour, instead of staying hidden inside the folded folder; the folder stays folded.

## 3.6.8 — 22 November 2026 (Chrome Web Store)

- Dragging an agency or a folder now scrolls the list by itself, to reach a place out of view: near the bottom of the window, or towards the top (over the header that stays in place), faster the closer you get to the edge. Upwards, the list did not scroll at all since the header stays at the top (3.6.7), and in the popup Chrome did not scroll it in either direction.

## 3.6.7 — 22 November 2026 (Chrome Web Store)

- The top of the window (keywords, **Search** button, Organise and Settings buttons) stays visible while the list of agencies scrolls; a thin line separates it from the list once it scrolls underneath.

## 3.6.6 — 22 November 2026 (Chrome Web Store)

- **Fewer permissions on installation**: Chrome now only announces “Read your browsing history” (`tabs`, needed to reuse agency tabs).
  - Bloomberg, Abacapress and Pixpalace are allowed on demand, like the other agencies whose search field is filled in (“to allow” badge and banner). Existing users keep Bloomberg and Abacapress; Pixpalace must be allowed again once, for your subdomain only.
  - Tab groups (`tabGroups`) are requested only when you turn the option on, and given back when you turn it off. Contrary to what 3.6.0 said, Chrome did show a warning for them (“View and manage your tab groups”). If you already used the option, it keeps working.
  - `clipboardWrite` is removed: the keywords for “paste” agencies are copied as soon as you click **Search**, which needs no permission.

## 3.6.5 — 21 November 2026 (Chrome Web Store)

- **Signing in to an agency**: for agencies with a sign-in page (Sipa as shipped), a “Sign in” icon appears on hover in the list, next to the handle. It opens the sign-in page in the agency’s tab if it is open (and runs that tab’s last search again once you are signed in), otherwise in a new tab, which then becomes the agency’s tab. Any agency can be given a sign-in page in its pencil (Technical details › Sign-in page), or have it removed; it is kept in the configuration file (format 4).
- **Sipa without a session**: a search opened while signed out of Sipa showed a black page. TabulaPix now recognises it from the tab’s title (“Sipa Press”, without “> Search”), opens the Sipa sign-in page in the same tab and, as soon as you are signed in, runs the search again. Only once per search, and forgotten after 10 minutes; a password-reset or sign-up page on the way is not interrupted.

## 3.6.0 — 20 November 2026 (Chrome Web Store)

- **Tab groups by folder** (option, off by default, in Settings › Tabs): the tabs of each folder open in a Chrome tab group with the folder’s name and colour; agencies outside folders stay ungrouped; a later search reuses the folder’s group if it is still open (even renamed). A second option collapses the groups after the search. New `tabGroups` permission, which Chrome shows no warning for. Pinned agency tabs stay pinned, outside groups, and a group holding the tab you are looking at is never collapsed.

## 3.5.8 — 19 November 2026 (Chrome Web Store)

- Locating a site’s search field is more robust on modern “application” sites (e.g. the Paris specialised libraries): ids with a short counter (`searchTextField_13`) and short generated classes (`jss313`) are no longer recorded as such, since they change on every load; TabulaPix uses a stable description instead (e.g. `input[type="search"]`, or “id starting with `searchTextField_`”). Agencies already located with such an id keep working: if `#name_13` is not found, the field whose id starts with `name_` is used.

## 3.5.7 — 19 November 2026 (Chrome Web Store)

- Organise mode: hovering (or focusing) an eye shows the state a click will give — crossed eye to hide, open eye to show again. Right after a click, the eye shows the new state until the mouse (or keyboard focus) leaves it.

## 3.5.6 — 19 November 2026 (Chrome Web Store)

- **New agency: Magnum** (Reportage folder, unticked). It fills in its site's search field, so Chrome asks for permission for the site when you tick it; existing users get it with the “New” badge, and if you had already added Magnum yourself, yours is kept.
- Organise mode: the eye now sits next to the handle (bin · pencil · eye), so it no longer moves when the other tools appear on hover in the popup — the bin used to slide under the mouse when you wanted to show a hidden agency again. Same order on folder titles.
- The Organise button’s tooltip now says “Organise and edit”, since agencies are also edited, hidden and deleted in this mode; while the mode is on, screen readers also hear its visible “Done”.

## 3.5.5 — 13 November 2026 (Chrome Web Store)

- When an agency’s site sends the tab TabulaPix opened to its login page on another address (Hans Lucas, for example), searching again now reuses that tab instead of opening a new one each time. Only redirects right after opening count: a tab you take to another site yourself is never reused.
- The background script no longer rewrites its session storage on every page load in unrelated tabs.

## 3.5.4 — 13 November 2026 (Chrome Web Store)

- Settings: built-in agencies set aside because you already had the same one (added by hand) are no longer listed under “Agencies removed from the list”, and **Restore** no longer brings them back as duplicates; if you delete your own, the built-in one becomes restorable again. The import summary no longer counts them as deleted either.

## 3.5.3 — 13 November 2026 (Chrome Web Store)

- **Hide a folder** with its eye in Organise mode, like an agency: the folder and its agencies disappear from the list and are never searched, their ticks being kept for when it is shown again. Hidden folders appear greyed out in Organise mode only, and keep their place in the folder order.
- A folder whose agencies are all hidden no longer shows in normal use (it still does in Organise mode); a truly empty folder still shows, as a place to drop agencies.
- In the agency editor, hidden folders are marked “(hidden)” in the Folder menu.
- Configuration file format version 3: folders carry `hidden` (older versions ignore it).

## 3.5.2 — 12 November 2026 (Chrome Web Store)

- Shipped folders that were never renamed now follow the interface language (Actualité ↔ News…); a name chosen by the user stays as it is.
- Fixes (code audit): a future built-in agency will no longer reshuffle the list of someone who installed 3.5 and never reordered (the 3.4.1 order is only used for users coming from before the shipped folders); “Try” in the agency editor asks for the site's permission when a field-filling agency doesn't have it yet, instead of failing; dragging a folder no longer shows the empty “No folder” drop zone; the “New” counter is no longer rewritten on every opening when empty; the Organise help line gets a 24 px click target.

## 3.5.1 — 12 November 2026 (Chrome Web Store)

- **“New” badge** on agencies that arrive with an update (not on a first install), in the colour of their folder: it stays for five openings of TabulaPix, and goes away as soon as the agency is ticked or moved.

## 3.5.0 — 12 November 2026 (Chrome Web Store)

- **14 new agencies**: Divergence, Hans Lucas, Myop, Signatures, Vu', AgencesONline, Bestimage, Bureau 233, Phototélé, Starface, Alamy, Unsplash, Gamma-Rapho, Photo12. Those that fill in their site's search field ask for Chrome's permission when they are ticked, so no new permission is requested on installation or update.
- **Shipped folders**: on installation, agencies come sorted into News, Documentary, Aggregators, Celebrity, Stock and Archives. Users who have not created any folder yet get the same sorting once, keeping their ticks, hidden agencies and order; users who already have folders keep theirs untouched, and new agencies arrive unticked at the end of their list.
- Sites to allow (banner, badges, “Needs attention”) now only concern ticked agencies.
- “No folder” is no longer shown when empty, except while dragging (to drop an agency there); a folder name too long for the popup shows in full on hover.
- A built-in agency arriving with an update no longer duplicates one the user had already added by hand (same address, parameters included apart from the keywords, or same site and same name): theirs is kept, and the built-in one is set aside like a deleted agency (Restore in the settings).

## 3.4.1 — 11 November 2026 (Chrome Web Store)

- **Reorder at any time**, without Organise mode: hovering over an agency or a folder shows its handle, to drag it; Alt + ↑ / ↓ on a checkbox works at any time too.
- A click on a folder's title folds or unfolds it; only its checkbox ticks or unticks its agencies (no more ticking everything by mistake).
- Hovering over an agency highlights its line in normal mode too, as in Organise mode.
- Dragging keeps the line where it was grabbed under the mouse, instead of jumping so that its checkbox sits under the pointer.
- Import: the confirmation is now a clearly flagged warning box in the page (instead of a browser dialog), saying that the current configuration will be entirely replaced and listing what the file contains, including the number of folders.
- Changing the language in the settings now also translates the “Needs attention” block, the keyboard shortcut line and an open import confirmation.
- Empty folder: the hint is the same in both modes (“Drag an agency onto the folder's title.”).
- Footer: the two signature lines are closer together, with the same click areas.
- Organise mode: the one-line help is lighter (“Drag to arrange · Esc”); the Alt + ↑ / ↓ keyboard shortcut is still explained in the folded help and is now read out by screen readers on each checkbox.

## 3.4.0 — 10 November 2026 (Chrome Web Store)

- **Agency folders** (wire agencies, photographers' agencies, press-service agencies…), each shown as a block in its own colour (9 colours). A folder's checkbox ticks or unticks all its agencies, and is half-ticked when only some are ticked; the counter stands out when a folded folder holds ticked agencies. Folders can be folded and reordered; everything is kept in the exported configuration file (format version 2, still readable by 3.3.0, which keeps folders but not their colour).
- **Organise mode** (list icon at the top): drag handles, folders renamed in place, colour, delete, create at the bottom of the list. In normal use the list only shows names and checkboxes. An agency is put into a folder when dropped on its title (highlighted), Esc cancels a drag, and Alt + ↑ / ↓ also moves agencies between folders and moves folders.
- **Everything about agencies is done in the list**, in Organise mode: hide or show (eye; hidden agencies appear greyed out there), edit (pencil), delete (bin), **+ Add an agency** at the bottom of the list, which opens the add/edit screen (← Back returns to the list). Folders are only managed there. The settings (⚙) keep only the language, the Pixpalace subdomain, backup and import, restoring deleted built-in agencies and factory settings.
- **Built-in agencies are edited like the others**: when editing, the form comes first and detection is folded as “Detect the address again”; Bloomberg, Abacapress and Pixpalace can now also be detected again, switched to a search address or moved to another site (their field is then located again there). Exported as `fill: false` for an agency switched to a search address.
- **Search button right under the keywords**, showing the number of tabs.
- **Sites still to be allowed are detected**: an agency that fills in its site's search field without Chrome's permission (imported configuration, permission refused or removed) is flagged by a banner above the list and a “to allow” badge, with an **Allow** button; the settings button stays available too. On import, the permission is asked for right away when Chrome allows it. The import confirmation is shorter.
- Redesigned list: clearer type hierarchy, aligned checkboxes, drawn icons, larger click targets, small text enlarged.
- Fixes (code audit): searching from the tab opened for an import no longer fails silently; detection no longer replaces keywords found in the site name (e.g. “photos” on photos.example.net); a deleted added agency leaves no trace (ticks, order, folder); site permissions no longer used are released after any change (deletion, switch to a search address, restoring the original, import), and an import also asks for the sites of built-in agencies moved elsewhere; a refused site permission no longer starts the field locating later on.
- Colours aligned with the icon: the same signal red for the Search button, focus and the on-site locating banner (it differed slightly); the icon next to the name at the top; checkboxes outside folders in ink instead of the browser's blue; dark mode with lighter focus and status colours.
- Layout: in the popup's Organise mode, a row's tools (eye, pencil, bin) appear when hovering or focusing that row, so names are no longer cut off (hidden agencies keep their crossed-out eye; the wider column shows everything); one checkbox column for agencies inside and outside folders; All / None closer to the list than to the Search button.
- Finishing touches: the agency editor and the settings use the same fields and buttons as the list (no more browser-default controls); drawn icons instead of ✓ / ○ for the locating checklist (state also read out by screen readers); larger click targets for text links and folded sections; small text raised to 12 px; no more empty gaps left by message areas; two corner radii (controls, blocks) plus pills; drawn icons for detection warnings and “Back”; the source-code link in the footer gets a 24 px click area; French non-breaking spaces before “:”, “?”, “!”, “;” and inside « ».
- On-site locating banner: can be dragged anywhere with the mouse (⇅ still moves it top / bottom); white outline so it stands out on dark pages.
- Highlight after adding or editing an agency or creating a folder: four quick, sharp green pulses, the last one held then fading out (just the fade when the system asks for reduced motion); the rhythm no longer breaks when the list is rebuilt several times in a row.
- Robustness and accessibility: sufficient contrast in dark mode everywhere (field placeholders, success/error messages, “Restore factory settings”); readable in Windows high-contrast mode (folder outlines, “Done” button, colour chips); names in right-to-left scripts displayed correctly; message when all agencies are hidden; message instead of silent failure if the tabs can’t be opened (extension reloading); a double Enter creates only one folder; main landmark and labelled search form for screen readers.
- After the third design critique: adding an agency folds step 1 into a one-line summary once detected, with a single primary button at a time (Locate, then Add) and the “keywords not in the address” notice shown as a warning; Organise mode gets its own list icon (the pencil now only means editing an agency); deleting an agency or a folder is immediate with an **Undo** line in its place for a few seconds, instead of a confirmation dialog; folder names fit in Organise mode, colour dot before the name; Esc goes back from the editor and the settings; each agency list is labelled with its folder for screen readers; neutral text selection and an ink clear button in the search field.
- After the second design critique: adding an agency starts from the open tab (address, and keywords when they match your last search or the address's search parameter); folder titles look the same in Organise mode (uppercase, colour dot always visible, name visibly editable); red kept for the Search button (hidden-agency eye in grey, neutral “fill the field” box, neutral “Search paused” button while organising, danger hover in the error colour); **Alt + Shift + Y** opens TabulaPix; Alt + ↑ / ↓ only moves agencies in Organise mode, with screen-reader announcements; one-line Organise help with details on demand; folder counters read as “2 of 3 ticked”; form fields use the interface font.
- Every message now appears next to its cause: folder name errors under the field (new folder) or on the field itself (renaming); agency editor input errors (name, address, template, encoding) under the faulty field as soon as it has been edited, instead of only in the disabled button's tooltip; locating messages under “Locate the field on the site” instead of at the bottom of the editor; detection result under “Detect again” when editing; side-panel button errors right under the header. Text fields show their focus in ink rather than red, so it can’t be mistaken for an error.
- Side panel: the column no longer keeps a permanent connection to the background script (source of the “Receiving end does not exist” error in chrome://extensions); it now signals its opening, and closing is detected by Chrome or at the next tab or window change.
- Side panel: the “Keep open” button becomes an icon like the others; while the column is open, the toolbar icon acts on it instead of opening a popup on top of it.
- Site permissions: a site whose field has been located for an agency being added is no longer released before that agency is saved; permissions left unused by a deletion whose Undo window was cut short (popup closed) are released the next time TabulaPix opens.
- Side panel: the footer (links to jeremie.eu and the source code) now stays at the bottom of the window.
- After the settings design critique: settings are saved as soon as you leave the field or press Enter (“✓ Saved” next to the label; no more Save button), and changing the language no longer discards a value being typed; an invalid Pixpalace subdomain is reported under the field; a **Needs attention** block at the top names the agencies whose site still has to be allowed, with **Allow these sites**; new **Quick access** section (keyboard shortcut and link to change it, column button); deleted built-in agencies are named; clearer hierarchy (section titles above field labels) and shorter texts.

## 3.3.0 — 7 November 2026 (Chrome Web Store)

- **Delete any agency**, built-in ones included; deleted built-in agencies can be restored.
- **Rename any agency**, built-in ones included (“Restore the original” brings the name back).
- **Export / import the configuration** to a JSON file, to keep it outside the extension or share it with colleagues; every imported agency is checked, with a summary before replacing; a button allows the sites needed by imported field-filling agencies. The file format is versioned and compatible both ways (older and newer versions read each other's files, ignoring what they don't know); agency folders (`folders`, `folder`) are already kept on import and export, ahead of the planned folders feature.
- **Restore factory settings** button.
- Documentation: README and changelog in English (`README.md`, `CHANGELOG.md`) and French (`README.fr.md`, `CHANGELOG.fr.md`); version numbering rule.

## 3.2.0 — 6 November 2026 (Chrome Web Store)

- **Reuters in two versions**, depending on the Reuters Connect contract:
  - **Reuters (points)**: the former “Reuters” agency, renamed (ticks and order kept). Classic interface, which shows the balance of credit-based accounts.
  - **Reuters (standard)**: new agency for accounts without points (free download, pay on publication), “app” interface.
- **Agencies hidden by default**: Reuters (standard) and AFP (forum) are hidden on install as well as on update; show them in ⚙ → Agencies shown. The user's choice is respected afterwards.
- Link to the Chrome Web Store listing in the README.

## 3.1.1 — 5 November 2026 (Chrome Web Store, first release)

First version published on the Chrome Web Store.

- One search, all your picture agencies: one tab per agency, opened in the background, with your own accounts; reuses an agency's tab that is already open; remembers the last search.
- Built-in agencies: Reuters, AFP (news and forum), Bloomberg, Sipa, Getty Images (Creative and Actu), Shutterstock, Adobe Stock, Abacapress, Rea, Pixpalace, MaxPPP. Order customisable by drag and drop, agencies can be hidden.
- Automatic filling of the search field for sites whose address doesn't contain the search (Bloomberg, Abacapress, Pixpalace), with the option to **locate the field again** if a site changes its page.
- Guided **adding of agencies**: automatic detection of the keywords in the address (plain, with dashes, or encoded: URL, hexadecimal, base64, gzip), or locating the search field directly on the site; “Try” button. Built-in agencies can be edited, with a way back to the original.
- Side panel (“Keep open”) to chain searches.
- Interface in **English and French**, following the browser language or chosen in the settings.
- No data collection, no network requests; access to an additional site requested case by case.

## Development versions (unreleased)

Before the first release, versions followed each other quickly (one per change):

- **3.0.x – 3.1.0** (5 November 2026): English translation and language setting, code audit and fixes (including Bloomberg's delay), link to the source code, locating built-in agencies' fields again.
- **2.x** (4–5 November 2026): full settings inside the extension (hidden, edited and added agencies), automatic detection, on-site field locating, guided add-agency flow, new name **TabulaPix** (formerly Wire Sweep).
- **1.x** (4 November 2026): first versions (Wire Sweep) — search on a dozen agencies, field filling for Bloomberg, Abacapress and Pixpalace, tab reuse, side panel, icon, Pixpalace subdomain setting.
