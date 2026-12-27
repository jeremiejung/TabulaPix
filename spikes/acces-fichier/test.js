// Essai jetable : le descripteur de fichier est gardé dans IndexedDB,
// le journal dans chrome.storage.local, pour comparer d'un lancement à l'autre.
const inPopup = location.search !== "?tab";
document.getElementById("where").textContent =
  (inPopup ? "Ouvert dans la fenêtre de l'icône." : "Ouvert dans un onglet.") + " " + navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0];

const diag = () => [
  "navigateur : " + (navigator.userAgentData?.brands || []).map((b) => b.brand + " " + b.version).join(", "),
  "brave : " + (navigator.brave ? "oui" : "non"),
  "plateforme : " + (navigator.userAgentData?.platform || navigator.platform),
  "contexte sûr : " + isSecureContext,
  "FileSystemHandle : " + (typeof FileSystemHandle),
].join(" · ");
document.getElementById("where").textContent += " · " + diag();

const db = () => new Promise((ok, ko) => {
  const r = indexedDB.open("essai", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("h");
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
const idb = async (mode, fn) => { const d = await db(); return new Promise((ok, ko) => {
  const t = d.transaction("h", mode); const q = fn(t.objectStore("h"));
  t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error);
}); };
const getHandle = () => idb("readonly", (s) => s.get("f"));
const setHandle = (h) => idb("readwrite", (s) => s.put(h, "f"));

async function log(msg) {
  const { journal = [] } = await chrome.storage.local.get("journal");
  journal.push(new Date().toLocaleString("fr-FR") + " · " + (inPopup ? "icône" : "onglet") + " · " + msg);
  await chrome.storage.local.set({ journal });
  show();
}
async function show() {
  const { journal = [] } = await chrome.storage.local.get("journal");
  document.getElementById("log").textContent = journal.join("\n") || "(journal vide)";
  const h = await getHandle().catch(() => null);
  const st = document.getElementById("state");
  if (!h) { st.textContent = "Aucun fichier choisi."; return; }
  const p = await h.queryPermission({ mode: "read" }).catch((e) => "erreur " + e.name);
  st.textContent = "Fichier retenu : " + h.name + " · autorisation sans rien demander : " + p;
}

document.getElementById("pick").onclick = async () => {
  if (!window.showOpenFilePicker) return log("showOpenFilePicker n'existe pas ici · " + diag());
  await log("ouverture du sélecteur");
  try {
    const [h] = await showOpenFilePicker({ multiple: false });
    await setHandle(h);
    const f = await h.getFile();
    await log("choisi : " + h.name + " (" + f.size + " octets)");
  } catch (e) { await log("sélecteur : " + e.name + " " + e.message); }
};

document.getElementById("reread").onclick = async () => {
  const h = await getHandle().catch(() => null);
  if (!h) return log("aucun fichier retenu");
  try {
    const before = await h.queryPermission({ mode: "read" });
    let after = before;
    if (before !== "granted") after = await h.requestPermission({ mode: "read" });
    if (after !== "granted") return log("relecture refusée (avant : " + before + ", après : " + after + ")");
    const f = await h.getFile();
    const head = (await f.slice(0, 40).text()).replace(/\s+/g, " ");
    await log("relu sans erreur (avant : " + before + ", après : " + after + ") · " + f.size + " octets · modifié " +
      new Date(f.lastModified).toLocaleString("fr-FR") + " · début : " + head);
  } catch (e) { await log("relecture : " + e.name + " " + e.message); }
};

document.getElementById("copy").onclick = async () => {
  const { journal = [] } = await chrome.storage.local.get("journal");
  await navigator.clipboard.writeText(navigator.userAgent + "\n" + document.getElementById("state").textContent + "\n" + journal.join("\n"));
  document.getElementById("copy").textContent = "Copié";
};
document.getElementById("tab").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("test.html?tab") });
document.getElementById("reset").onclick = async () => {
  await chrome.storage.local.clear(); await idb("readwrite", (s) => s.clear()); show();
};
show();
log("page ouverte");
