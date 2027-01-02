// Fichier de rédaction : accès au fichier sur le disque ou le lecteur réseau (File System Access). Le descripteur est
// gardé dans IndexedDB (base tabulapix-redaction, magasin h) : clé « read » pour le fichier suivi, clé « write » pour
// le fichier publié par l'admin. Les erreurs DOM ne sortent pas d'ici : elles deviennent reason, null ou false.
// Sans interface. En test, globalThis.__redactionFileDouble remplace chaque méthode (les fenêtres d'autorisation de
// Chrome ne s'affichent pas en mode sans écran).
const RedactionFile = (() => {
  const DB = "tabulapix-redaction", STORE = "h";

  // Une requête IndexedDB dans sa transaction ; rend son résultat une fois la transaction terminée.
  async function idb(mode, run) {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = run(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  const getHandle = async (which) => { try { return (await idb("readonly", (s) => s.get(which))) || null; } catch (_) { return null; } };
  const putHandle = (which, handle) => idb("readwrite", (s) => s.put(handle, which));

  // NotAllowedError, SecurityError (demande sans geste) : refus. NotFoundError : fichier introuvable (supprimé, déplacé,
  // ou lecteur réseau absent : les deux se disent, « Réessayer » d'abord). Le reste (lecteur qui ne répond pas, fichier
  // verrouillé ou illisible pour le moment) : dossier inaccessible, sans doute passager.
  const reasonOf = (e) => {
    const name = e && e.name;
    if (name === "NotAllowedError" || name === "SecurityError") return "denied";
    if (name === "NotFoundError" || name === "TypeMismatchError") return "missing";
    return "offline";
  };

  // Ouvre le descripteur gardé sous `which` avec l'autorisation `mode`, puis lui applique `run`. Rien n'est demandé à
  // l'utilisateur sans `ask`.
  async function withHandle(which, mode, ask, run) {
    const handle = await getHandle(which);
    if (!handle) return { ok: false, reason: "none" };
    try {
      let perm = await handle.queryPermission({ mode });
      if (perm !== "granted" && ask) perm = await handle.requestPermission({ mode });
      if (perm !== "granted") return { ok: false, reason: "denied" };
      return { ok: true, ...(await run(handle)) };
    } catch (e) { return { ok: false, reason: reasonOf(e) }; }
  }

  const readKey = (which, ask) => withHandle(which, "read", ask, async (handle) => {
    const file = await handle.getFile();
    return { text: await file.text(), name: file.name, modified: file.lastModified };
  });

  // Écrit tout le contenu ; le fichier n'est remplacé qu'à la fermeture.
  async function writeText(handle, text) {
    const out = await handle.createWritable();
    try { await out.write(text); await out.close(); }
    catch (e) { await out.abort().catch(() => {}); throw e; }
  }

  // Dossier du premier partage (pickSave), le temps de la page : un autre nom s'y crée sans nouveau sélecteur.
  // existing : le dernier fichier trouvé là sous le nom demandé (keepExisting le garde comme fichier de publication).
  let savedDir = null, existing = null;
  // Fichier `name` dans le dossier : existant et non vide, rendu sans y toucher ; sinon créé (ou repris vide) et gardé.
  async function createIn(dir, name) {
    try {
      const handle = await dir.getFileHandle(name);
      const text = await (await handle.getFile()).text();
      if (text.trim()) { existing = handle; return { exists: { text, name } }; }
      await putHandle("write", handle);
      return "picked";
    } catch (e) { if (!e || e.name !== "NotFoundError") throw e; }
    const handle = await dir.getFileHandle(name, { create: true });
    await putHandle("write", handle);
    return "picked";
  }

  // Nom d'un dossier personnel courant (seul le nom du dossier choisi est connu, jamais son chemin).
  const PERSONAL = ["telechargements", "mes telechargements", "downloads", "bureau", "desktop", "documents", "mes documents",
    "my documents", "images", "mes images", "pictures", "my pictures"];
  const personalFolder = (name) => PERSONAL.includes(String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase());

  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const real = {
    supported: () => typeof showOpenFilePicker === "function",

    async pick() {
      try {
        const [handle] = await showOpenFilePicker();
        await putHandle("read", handle);
        return { name: handle.name };
      } catch (_) { return null; }
    },

    async state() {
      const handle = await getHandle("read");
      if (!handle) return "none";
      try { return await handle.queryPermission({ mode: "read" }); }
      catch (_) { return "denied"; }
    },

    read: ({ ask } = {}) => readKey("read", ask),

    pickText: () => new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".tabulapix,.json";
      input.onchange = () => {
        const file = input.files[0];
        if (file) file.text().then(resolve, () => resolve(null));
        else resolve(null);
      };
      input.oncancel = () => resolve(null);
      input.click();
    }),

    async saveAs(text, suggestedName) {
      try {
        if (typeof showSaveFilePicker !== "function") { download(text, suggestedName); return true; }
        const handle = await showSaveFilePicker({ suggestedName });
        await writeText(handle, text);
        await putHandle("write", handle);
        return true;
      } catch (_) { return false; }
    },

    // Fichier déjà publié, choisi par le sélecteur d'ouverture (qui ne touche pas au contenu) : gardé comme fichier de
    // publication (« write »), lu d'abord par readWritten ; l'écriture se demande ensuite (askWrite). { name } ou null.
    async pickWrite() {
      try {
        const [handle] = await showOpenFilePicker();
        await putHandle("write", handle);
        return { name: handle.name };
      } catch (_) { return null; }
    },

    // Premier partage : le dossier, choisi dans le geste du clic (showDirectoryPicker), puis le fichier y est cherché
    // par son nom avant d'être créé. Jamais le sélecteur d'enregistrement : Chromium y vide un fichier existant dès
    // « Remplacer », ce qui écraserait le fichier d'une rédaction. Un fichier non vide de ce nom n'est pas touché : rendu
    // tel quel ({ exists: { text, name } }) pour que la page dise ce que c'est (le sien : Reprendre ; un autre : un autre
    // nom, par saveIn dans le même dossier). Le descripteur créé est gardé sous « write » ; write() écrit ensuite.
    // Rend "picked", "download" (ni dossier ni enregistrement possibles : saveAs téléchargera), { exists }, { failed }
    // (dossier choisi, fichier impossible à créer) ou null (sélecteur fermé sans dossier, refus de Chrome compris).
    // Un dossier dont le nom semble personnel (Téléchargements, Bureau, Documents, Images) : rien n'est créé, { personal:
    // nom } est rendu pour que la page le dise ; saveIn(nom du fichier) continue dans ce dossier si la personne le veut.
    async pickSave(suggestedName) {
      if (typeof showDirectoryPicker !== "function" || typeof showOpenFilePicker !== "function") return "download"; // sans l'API (Brave)
      try {
        savedDir = await showDirectoryPicker({ id: "tabulapix-redaction", mode: "readwrite" });
        if (personalFolder(savedDir.name)) return { personal: savedDir.name };
        return await createIn(savedDir, suggestedName);
      } catch (err) { return err && err.name === "AbortError" ? null : { failed: true }; } // fermé sans dossier : null
    },
    // Le fichier trouvé par pickSave est celui de la rédaction : gardé comme fichier de publication (rien n'est écrit).
    async keepExisting() { if (existing) await putHandle("write", existing).catch(() => {}); },
    // Autre nom, dans le dossier choisi par pickSave (sans nouveau sélecteur) : même règle.
    async saveIn(name) {
      if (!savedDir) return null;
      try { return await createIn(savedDir, name); } catch (_) { return null; }
    },

    // Autorisation d'écrire dans le fichier publié, demandée au besoin (dans le geste du clic) : { ok } ou { ok: false, reason }.
    askWrite: () => withHandle("write", "readwrite", true, async () => ({})),

    async write(text, { ask } = {}) {
      return withHandle("write", "readwrite", ask, async (handle) => { await writeText(handle, text); });
    },

    readWritten: ({ ask } = {}) => readKey("write", ask),

    async forget(which) {
      try { await idb("readwrite", (s) => s.delete(which)); } catch (_) {}
    },

    // « Ne plus administrer sur cet ordinateur » : le fichier partagé d'ici devient le fichier suivi (« write » → « read »),
    // sans nouveau sélecteur. Sans fichier partagé connu, le fichier suivi reste tel quel. Rend true si un fichier a été repris.
    async adoptWritten() {
      const handle = await getHandle("write");
      if (!handle) return false;
      try { await putHandle("read", handle); await idb("readwrite", (s) => s.delete("write")); return true; } catch (_) { return false; }
    },
  };

  // La doublure est cherchée à chaque appel (une méthode qu'elle n'a pas reste la vraie).
  return Object.fromEntries(Object.keys(real).map((name) => [name, (...args) => {
    const double = globalThis.__redactionFileDouble;
    return double && double[name] ? double[name](...args) : real[name](...args);
  }]));
})();
