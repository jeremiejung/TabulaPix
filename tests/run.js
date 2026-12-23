// Lance tous les tests de TabulaPix (Playwright + l'extension chargée dans Chromium).
//   node tests/run.js              → tous les tests, plusieurs fichiers à la fois
//   node tests/run.js selections   → seulement les fichiers dont le nom contient « selections »
//   node tests/run.js --serial     → un fichier après l'autre (pour déboguer)
//   node tests/run.js --jobs=2     → nombre de fichiers lancés en même temps (par défaut : min(4, cœurs))
// Chaque test charge l'extension (dossier extension/) dans un profil neuf et ne dépend d'aucun autre :
// les fichiers peuvent tourner en parallèle. Leur sortie est gardée puis affichée dans l'ordre des noms.
// Un test échoue s'il sort en erreur, s'il affiche une ligne « ÉCHEC », ou si la page a eu des erreurs
// (ligne « erreurs » non vide). Les captures éventuelles vont dans un dossier temporaire.
const { spawn } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const EXT = path.resolve(__dirname, "../extension");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "tabulapix-tests-"));
const args = process.argv.slice(2);
const filter = args.find((a) => !a.startsWith("--")) || "";
const jobsArg = args.find((a) => a.startsWith("--jobs="));
const jobs = args.includes("--serial") ? 1 : Math.max(1, jobsArg ? Number(jobsArg.slice(7)) || 1 : Math.min(4, os.cpus().length));
const files = fs.readdirSync(__dirname).filter((f) => f.endsWith(".test.js") && f.includes(filter)).sort();
const noise = /agent-proxy|connect_rejected/;
const TIMEOUT = 20 * 60 * 1000;

function runFile(f) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [path.join(__dirname, f), EXT, OUT], { stdio: ["ignore", "pipe", "pipe"] });
    let text = "";
    child.stdout.on("data", (d) => { text += d; });
    child.stderr.on("data", (d) => { text += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT);
    child.on("close", (status) => {
      clearTimeout(timer);
      const out = text.split("\n").filter((l) => l.trim() && !noise.test(l));
      const bad = out.filter((l) => /ÉCHEC/.test(l) || (/erreurs/.test(l) && !/erreurs\s*:?\s*\[\]/.test(l)));
      const ok = status === 0 && !bad.length;
      const checks = out.filter((l) => /^OK /.test(l)).length;
      const lines = [`${ok ? "✓" : "✗"} ${f} (${checks ? checks + " vérifications, " : ""}${Math.round((Date.now() - t0) / 1000)} s)`];
      if (!ok) for (const l of (bad.length ? bad : out.slice(-15))) lines.push("    " + l);
      resolve({ ok, lines });
    });
  });
}

(async () => {
  const t0 = Date.now();
  const results = new Array(files.length);
  let next = 0, printed = 0;
  // Affiche dans l'ordre des noms dès que le résultat suivant est prêt.
  const flush = () => { while (printed < files.length && results[printed]) console.log(results[printed++].lines.join("\n")); };
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      results[i] = await runFile(files[i]);
      flush();
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, files.length) }, worker));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${files.length - failed}/${files.length} fichiers réussis en ${Math.round((Date.now() - t0) / 1000)} s (${jobs} à la fois). Captures : ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
