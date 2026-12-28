# Ideas for TabulaPix

***English** · [Français](ROADMAP.fr.md)*

Directions considered for future versions, with what has already been decided. Nothing is scheduled yet.

---

## 1. Encrypted vault for agency credentials (optional)

**Need.** In many photo desks, the credentials of agency accounts (often shared) circulate **in plain text** in a spreadsheet or a Drive document open to the whole desk. An encrypted vault in TabulaPix would be a real improvement, provided it also solves **sharing** within the team.

**First version considered (no automatic sign-in).**
- In an agency's pencil, an optional **Credentials** section (login, password).
- In the list: **Copy login** / **Copy password**; the clipboard is cleared after 30 seconds. No page filling at first.
- **Encryption**: AES-GCM (WebCrypto, built into Chrome), key derived from a **passphrase** with Argon2id (as for the photographer address book) and a random salt. Only ciphertext is stored; the passphrase never is.
- **Unlock** once per session, automatic lock (e.g. after 15 minutes, or when Chrome closes).
- **Team vault** (second step of the newsroom configuration): sharing will use the newsroom file's linking. The credentials do not go into that file but into a separate **newsroom vault**, signed with the same key and linked the same way (one link, two files), **always encrypted** with a team passphrase, passed on separately (never with the file). The usual configuration file never contains credentials.
- No extra permission, nothing goes over the network.

**Limits to state clearly.**
- Forgotten passphrase: unreadable vault, no recovery possible.
- Anyone with the file **and** the passphrase has every account (as with the spreadsheet today — but the file alone is no longer enough). When a team member leaves: change the passphrase and the passwords.
- TabulaPix is not audited like a professional password manager.

**To plan for.**
- Declare the handling of “authentication information” to the Chrome Web Store; update the listing (“no password stored **in plain text**, nor sent”) and the privacy policy.
- A dedicated security audit before release; a dedicated version.

**Proven alternative to mention to users.** KeePassXC (free, audited) with a `.kdbx` file on the desk's Drive: same principle, if the newsroom accepts installing software.

---

## 2. Boolean search per agency

**Need.** Some agencies understand boolean searches (`AND`, `OR`, `NOT`, parentheses…), others do not. Today the search is sent as is everywhere.

**Planned** (detailed design, in French: [specs/2026-12-14-recherche-booleenne.md](specs/2026-12-14-recherche-booleenne.md)).
- Nothing changes by default.
- A checkbox per agency, “does not understand boolean search”, in the technical details.
- For those agencies, the search is cleaned: operators (`AND`, `OR`, `NOT`, `NEAR`, `ET`, `OU`, `SAUF`, in capitals and outside quotes), parentheses and wildcards (`*`, `?`) are removed; a term after `NOT` goes with it; other words and quoted phrases stay. Example: `"Baltic Sea" AND (munitions OR pollution)` becomes `"Baltic Sea" munitions pollution`.
- In the popup, a discreet line “Boolean simplified for N agencies”.

**First.** Test the built-in agencies (searches `Macron`, `Macron AND Paris`, `Macron NOT Paris`, `Macron AND (Paris OR Bruxelles)`, `manifest*`) to mark those that do not understand boolean.
