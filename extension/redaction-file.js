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

  // NotAllowedError, SecurityError (demande sans geste) : refus. Le reste (NotFoundError, lecteur éjecté, fichier
  // illisible) : introuvable pour le moment.
  const reasonOf = (e) => (e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? "denied" : "missing");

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

    // Choix de l'emplacement seul, sans rien écrire (Chromium vide un fichier existant dès « Remplacer » : seulement
    // pour une première publication déclarée) : à appeler dans le geste du clic, avant un long calcul (la
    // signature attend la clé lue dans le carnet). Le descripteur est gardé sous « write » ; write() écrit ensuite.
    // Rend "picked", "download" (pas de showSaveFilePicker : saveAs téléchargera) ou null (annulé, échec).
    async pickSave(suggestedName) {
      if (typeof showSaveFilePicker !== "function") return "download";
      try {
        const handle = await showSaveFilePicker({ suggestedName });
        await putHandle("write", handle);
        return "picked";
      } catch (_) { return null; }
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
  };

  // La doublure est cherchée à chaque appel.
  return Object.fromEntries(Object.keys(real).map((name) => [name, (...args) => {
    const double = globalThis.__redactionFileDouble;
    return double ? double[name](...args) : real[name](...args);
  }]));
})();
