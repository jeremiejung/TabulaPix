"use strict";
/*
 * Import de contacts vCard (.vcf) dans le carnet (page carnet.html, chargé après carnet-share.js). La lecture des
 * fichiers (contactsFromVcards) est dans carnet-read.js. Aperçu, puis « Ajouter » ou « Annuler » ;
 * les contacts lus ne vivent que dans `vcard`, effacé à la fermeture de la fenêtre (et donc au verrou).
 * « Partager » : écriture d'une fiche contact (vcardText).
 */

let vcard = null;    // { people, pv, noName, skipped } pendant un import
let vcBusy = false;  // « Ajouter » en cours : la fenêtre ne se ferme pas

/* ---------- Écriture (« Partager » : fiche contact) ---------- */

const vcEsc = (s) => s.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
// Lignes repliées à 75 octets (la suite commence par une espace).
function vcFold(line) {
  const enc = new TextEncoder();
  let out = "", size = 0;
  for (const c of line) {
    const n = enc.encode(c).length;
    if (size + n > 75) { out += "\r\n "; size = 1; }
    out += c; size += n;
  }
  return out;
}
// vCard 3.0, non chiffré : ce que « Importer un contact .vcf… » sait relire. Le site en URL, les autres liens en profils.
function vcardText(list) {
  const lines = [];
  for (const p of list) {
    const places = placesOf(p), main = places[0];
    lines.push("BEGIN:VCARD", "VERSION:3.0", `N:${vcEsc(p.lastName)};${vcEsc(p.firstName)};;;`, `FN:${vcEsc(fullName(p))}`);
    if (p.email) lines.push(`EMAIL;TYPE=INTERNET:${vcEsc(p.email)}`);
    if (p.phone) lines.push(`TEL;TYPE=CELL:${vcEsc(phoneInfo(p.phone, p.country).e164 || p.phone)}`);
    for (const pl of places) if (pl.city || pl.country) lines.push(`ADR;TYPE=WORK:;;;${vcEsc(pl.city)};;;${vcEsc(pl.country ? countryName(pl.country, LANG) : "")}`);
    // Point du lieu principal (déplacé à la main : il le reste).
    if (main && hasCoords(main) && (main.city || main.country || places.length === 1)) lines.push(`GEO:${main.lat};${main.lon}`);
    if (p.website) lines.push(`URL:${p.website}`);
    for (const url of p.links || []) lines.push(`X-SOCIALPROFILE:${url}`);
    if (p.notes) lines.push(`NOTE:${vcEsc(p.notes)}`);
    lines.push("END:VCARD");
  }
  return lines.map(vcFold).join("\r\n") + "\r\n";
}
function vcardFileName(list) {
  if (list.length > 1) return `photographes-${new Date().toISOString().slice(0, 10)}.vcf`;
  const slug = list[0].lastName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `photographe-${slug || "contact"}.vcf`;
}

/* ---------- Interface ---------- */

function renderVcardPreview() {
  const { pv, noName, skipped, urlsDropped } = vcard, ul = $("vcSummary");
  ul.textContent = "";
  const line = (text, cls) => {
    const li = document.createElement("li");
    if (cls) li.className = cls;
    li.textContent = text;
    ul.append(li);
  };
  const withNames = (key, n, names, extra) => {
    const inner = [names && names.length ? namesText(names) : "", extra || ""].filter(Boolean).join(LANG === "fr" ? " ; " : "; ");
    return t(key, { n }) + (inner ? ` (${inner})` : "");
  };
  const noCity = pv.added.filter((p) => placesOf(p).some((pl) => pl.city && pl.lat === null));
  line(withNames("carnet.share.sumAdd", pv.added.length, pv.added));
  // « à ajouter » toujours (à 0, il dit pourquoi « Ajouter » est grisé) ; les autres lignes seulement si elles comptent quelque chose.
  if (pv.duplicates.length) line(withNames("carnet.share.sumSame", pv.duplicates.length, pv.duplicates, pv.inFile ? t("carnet.vcard.dupInFile", { n: pv.inFile }) : ""));
  if (noCity.length) line(withNames("carnet.vcard.sumNoCity", noCity.length, noCity));
  if (noName) line(t("carnet.vcard.sumNoName", { n: noName }));
  if (urlsDropped) line(t("carnet.vcard.sumUrls", { n: urlsDropped }));
  if (skipped.length) line(t("carnet.vcard.skipped", { files: skipped.join(", ") }));
  if (noCity.length) line(t("carnet.vcard.noCityHelp"), "note");
  renderGuesses();
}
// Lieux trouvés dans les notes ou la société : une ligne par fiche, cochée ; seuls les lieux cochés sont ajoutés.
function renderGuesses() {
  const list = vcard.guesses, box = $("vcGuess"), ul = $("vcGuessList");
  ul.textContent = "";
  box.hidden = !list.length;
  if (!list.length) return;
  $("vcGuessT").textContent = t("carnet.vcard.guessT", { n: list.length });
  list.forEach((g) => {
    const li = document.createElement("li"), label = document.createElement("label"), cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = g.on;
    cb.addEventListener("change", () => { g.on = cb.checked; guessAllLabel(); });
    const where = g.place.country ? `${g.place.city} (${countryName(g.place.country, LANG)})` : g.place.city;
    label.append(cb, document.createTextNode(`${fullName(g.person)} — ${where}`));
    li.append(label);
    ul.append(li);
  });
  guessAllLabel();
}
const guessAllLabel = () => { $("vcGuessAll").textContent = t(vcard.guesses.some((g) => g.on) ? "carnet.vcard.guessNone" : "carnet.vcard.guessAll"); };

async function onVcardFiles(list) {
  if (!list.length) return;
  const big = list.find((f) => f.size > VCARD_MAX_BYTES);
  if (big) { say(t("carnet.vcard.err.tooBig", { file: big.name }), "err"); return; }
  if (list.reduce((n, f) => n + f.size, 0) > VCARD_MAX_TOTAL) { say(t("carnet.vcard.err.tooBigTotal"), "err"); return; }
  if (!Carnet.isUnlocked()) return onLocked(t("carnet.err.locked"));
  const working = t("carnet.share.imWorking");
  const locked = (note) => { if ($("bookMsg").textContent === working) say(""); return onLocked(note); }; // « Lecture… » ne reste pas
  say(working);
  let res;
  try {
    const bufs = await Promise.all(list.map((f) => f.arrayBuffer()));
    await ensurePlaces(); // déjà là, carnet ouvert ; par sûreté avant de reconnaître les villes
    // « Lecture… » est peint avant le travail (image suivante, puis une tâche ; délai de secours sans image)
    await new Promise((r) => { const to = setTimeout(r, 100); requestAnimationFrame(() => setTimeout(() => { clearTimeout(to); r(); }, 0)); });
    res = contactsFromVcards(bufs);
  } catch (err) {
    say(t(err && err.message === "too-many" ? "carnet.vcard.err.tooMany" : "carnet.vcard.err.read"), "err");
    return;
  }
  if (!res.cards) { say(t(list.length > 1 ? "carnet.vcard.err.noneMany" : "carnet.vcard.err.none"), "err"); return; }
  if (!Carnet.isUnlocked()) return locked();
  let pv;
  try { pv = await Carnet.previewContacts(res.people); } catch (err) {
    if (err && err.message === "locked") return locked(t("carnet.err.locked"));
    say(errText(err, "import"), "err");
    return;
  }
  if (!Carnet.isUnlocked()) return locked();
  if ($("bookMsg").textContent === working) say("");
  // Lieux devinés sur les fiches qui seront ajoutées (les doublons ne le sont pas), cochés d'office.
  const guesses = guessPlaces(pv.added, res.resolver).map((g) => ({ ...g, on: true }));
  vcard = { people: res.people, pv, guesses, noName: res.noName, urlsDropped: res.urlsDropped, skipped: list.filter((f, k) => !res.perFile[k]).map((f) => f.name) };
  $("vcFiles").textContent = t("carnet.vcard.files", { files: list.map((f) => f.name).join(", ") });
  $("vcMsg").textContent = "";
  renderVcardPreview();
  $("vcAdd").disabled = !pv.added.length;
  $("vcardDialog").showModal();
  (pv.added.length ? $("vcAdd") : $("vcCancel")).focus();
}

async function applyVcard() {
  if (!vcard || vcBusy) return;
  const btns = ["vcAdd", "vcCancel"].map($), msg = $("vcMsg");
  vcBusy = true; busyDialog($("vcardDialog"), true);
  btns.forEach((b) => { b.disabled = true; });
  msg.textContent = "";
  let res;
  // Avec des lieux cochés : les fiches de l'aperçu, ces lieux posés (addMany refait le tri des doublons).
  const chosen = new Map(vcard.guesses.filter((g) => g.on).map((g) => [g.person, g.place]));
  const list = chosen.size ? vcard.pv.added.map((p) => (chosen.has(p) ? withGuessedPlace(p, chosen.get(p)) : p)) : vcard.people;
  try { res = await writeOp(Carnet.addMany(list)); } catch (err) {
    if (isLockedErr(err)) { vcBusy = false; busyDialog($("vcardDialog"), false); return lockedOut(); }
    if (lockedByOther(err)) return;
    msg.textContent = errText(err, "import"); // la fenêtre reste ouverte : rien n'a été modifié
    return;
  } finally { vcBusy = false; busyDialog($("vcardDialog"), false); btns.forEach((b) => { b.disabled = false; }); }
  if (!Carnet.isUnlocked()) return lockedAfterWrite(t("carnet.lock.importedLocked")); // onLocked ferme la fenêtre
  people = Carnet.list();
  $("vcardDialog").close();
  render();
  refocusImport();
  say(tnFr0("carnet.vcard.done", res.added.length, { n: res.added.length }), "ok");
}

function wireVcard() {
  $("vcAdd").addEventListener("click", applyVcard);
  $("vcGuessAll").addEventListener("click", () => { // « Tout décocher », puis « Tout cocher »
    if (!vcard) return;
    const on = !vcard.guesses.some((g) => g.on);
    vcard.guesses.forEach((g) => { g.on = on; });
    $("vcGuessList").querySelectorAll("input").forEach((b) => { b.checked = on; });
    guessAllLabel();
  });
  $("vcCancel").addEventListener("click", () => { if (!vcBusy) $("vcardDialog").close(); });
  // Échap pendant l'écriture : sans effet (busyDialog, carnet.js).
  $("vcardDialog").addEventListener("close", () => { // les contacts lus ne restent pas
    vcard = null;
    $("vcSummary").textContent = "";
    $("vcGuessList").textContent = ""; $("vcGuess").hidden = true;
    $("vcFiles").textContent = "";
    $("vcMsg").textContent = "";
  });
}
wireVcard();

/* ---------- « Importer… » : un seul sélecteur, et le dépôt de fichiers sur la page ----------
   Le contenu dit ce qu'est un fichier (l'extension ne fait que départager) : « BEGIN:VCARD » → contacts, aperçu des
   vCards (tous les fichiers .vcf ensemble) ; un objet JSON → export du carnet ou fichier de configuration, l'aperçu
   chiffré habituel. Un export mêlé à des vCards n'est pas deviné : on demande de les importer séparément (rien n'est
   lu à moitié). Un fichier ni l'un ni l'autre est nommé, rien n'est importé. */
let importOpener = null; // le bouton qui a lancé l'import : le focus y revient après « Ajouter »
function pickImport(opener) {
  if (!isOpen || !Carnet.isUnlocked()) return;
  importOpener = opener || null;
  $("importFile").click();
}
function refocusImport() {
  const el = importOpener;
  importOpener = null;
  const usable = el && el.isConnected && !el.disabled && el.getClientRects().length && !el.closest("dialog:not([open]), [hidden]");
  (usable ? el : $("where")).focus();
}
const SNIFF_BYTES = 4096;
async function importKind(f) {
  let head = "";
  try { head = fileBinary(await f.slice(0, SNIFF_BYTES).arrayBuffer()).replace(/^[\s\0]+/, ""); } catch { head = ""; }
  const ext = (re) => re.test(f.name || "");
  if (head.startsWith("{")) return "json";
  if (/^BEGIN:VCARD/im.test(head)) return "vcard";
  if (ext(/\.(vcf|vcard)$/i) || /vcard/i.test(f.type || "")) return "vcard"; // .vcf sans vCard : « Aucune vCard trouvée »
  if (ext(/\.json$/i) || /json/i.test(f.type || "")) return "json";        // .json illisible : « pas un carnet »
  return "unknown";
}
async function importFiles(files, opener = importOpener) {
  const list = [...files];
  if (!list.length || !isOpen) return;
  const kinds = await Promise.all(list.map(importKind));
  const of = (k) => list.filter((f, i) => kinds[i] === k);
  const unknown = of("unknown"), json = of("json"), vcf = of("vcard");
  if (unknown.length) {
    const files = unknown.map((f) => f.name).join(", ");
    say(t(unknown.length > 1 ? "carnet.import.err.unknownMany" : "carnet.import.err.unknown", { file: files, files }), "err");
    return;
  }
  if (json.length && vcf.length) { say(t("carnet.import.err.mixed"), "err"); return; }
  if (json.length > 1) { say(t("carnet.import.err.severalExports"), "err"); return; }
  importOpener = opener || null;
  return json.length ? onImportFile(json[0]) : onVcardFiles(vcf);
}

// Dépôt : partout sur la page ouverte, sauf pendant une fenêtre ou la modification d'une fiche. Un glisser sans
// fichier (texte, lien) est laissé au navigateur. Le compteur suit les entrées et sorties des éléments enfants :
// le voile ne clignote pas. Tout glisser de fichiers est retenu (dragover) : un dépôt à côté n'ouvre jamais le
// fichier à la place du carnet.
let dragDepth = 0;
const dragHasFiles = (e) => Boolean(e.dataTransfer && [...e.dataTransfer.types].includes("Files"));
const dropAllowed = () => isOpen && Carnet.isUnlocked() && $("personForm").hidden && !document.querySelector("dialog[open]");
function dropVeil(on) {
  if (!on) dragDepth = 0;
  $("dropVeil").hidden = !on;
}
function wireDrop() {
  document.addEventListener("dragenter", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    if (!dropAllowed()) return;
    dragDepth++;
    dropVeil(true);
  });
  document.addEventListener("dragover", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = dropAllowed() ? "copy" : "none";
  });
  document.addEventListener("dragleave", (e) => {
    if (!dragHasFiles(e) || !dragDepth) return;
    if (--dragDepth <= 0) dropVeil(false);
  });
  document.addEventListener("drop", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dropVeil(false);
    if (!dropAllowed()) return;
    const el = document.activeElement;
    importFiles(e.dataTransfer.files, el && el !== document.body ? el : null);
  });
  addEventListener("blur", () => dropVeil(false));
}
wireDrop();
