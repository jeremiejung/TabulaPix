// Lance tous les tests de TabulaPix (Playwright + l'extension chargée dans Chromium).
//   node tests/run.js            → tous les tests
//   node tests/run.js selections → seulement les fichiers dont le nom contient « selections »
// Chaque test charge l'extension (dossier extension/) dans un profil neuf. Un test échoue
// s'il sort en erreur, s'il affiche une ligne « ÉCHEC », ou si la page a eu des erreurs
// (ligne « erreurs » non vide). Les captures éventuelles vont dans un dossier temporaire.
const { spawnSync } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const EXT = path.resolve(__dirname, "../extension");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "tabulapix-tests-"));
const filter = process.argv[2] || "";
const files = fs.readdirSync(__dirname).filter((f) => f.endsWith(".test.js") && f.includes(filter)).sort();
const noise = /agent-proxy|connect_rejected/;
let failed = 0;
for (const f of files) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, f), EXT, OUT], { encoding: "utf8", timeout: 20 * 60 * 1000 });
  const out = ((r.stdout || "") + (r.stderr || "")).split("\n").filter((l) => l.trim() && !noise.test(l));
  const bad = out.filter((l) => /ÉCHEC/.test(l) || (/erreurs/.test(l) && !/erreurs\s*:?\s*\[\]/.test(l)));
  const ok = r.status === 0 && !bad.length;
  if (!ok) failed++;
  const checks = out.filter((l) => /^OK /.test(l)).length;
  console.log(`${ok ? "✓" : "✗"} ${f} (${checks ? checks + " vérifications, " : ""}${Math.round((Date.now() - t0) / 1000)} s)`);
  if (!ok) for (const l of (bad.length ? bad : out.slice(-15))) console.log("    " + l);
}
console.log(`\n${files.length - failed}/${files.length} fichiers réussis. Captures : ${OUT}`);
process.exit(failed ? 1 : 0);
