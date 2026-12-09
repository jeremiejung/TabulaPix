// Bandeau de repérage : seuls les vrais gestes de l'utilisateur choisissent le champ et le
// bouton. Un clic simulé par le script de la page (isTrusted faux) ne choisit rien.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const src = fs.readFileSync(path.join(EXT, 'background.js'), 'utf8');
const start = src.indexOf('function pickerUI(');
const code = src.slice(start, src.indexOf('\n}\n', start) + 2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.setViewportSize({ width: 900, height: 600 });
  await p.setContent(`<!doctype html><body style="padding-top:160px">
    <form id="f"><input id="q" name="q" style="width:300px"><button id="go" type="submit">OK</button></form>
    <form id="evil"><input id="comment" name="comment"><button id="post" type="submit">Publier</button></form></body>`);
  await p.evaluate((code) => {
    window.sent = [];
    window.chrome = { runtime: { sendMessage: async (m) => { window.sent.push(m); return { ok: true }; } } };
    const T = new Proxy({}, { get: (_, k) => String(k) });
    eval(code + '; pickerUI("Test", T);');
  }, code);
  // La page simule des clics : sur le champ « commentaire », puis sur son bouton.
  await p.evaluate(() => {
    for (const id of ['comment', 'post']) {
      const el = document.getElementById(id);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      el.click();
    }
  });
  await p.waitForTimeout(200);
  check('clics simulés par la page : rien de choisi', (await p.evaluate(() => window.sent.length)) === 0, JSON.stringify(await p.evaluate(() => window.sent)));
  // Un clic simulé n'est pas bloqué non plus : la page garde son comportement.
  const passed = await p.evaluate(() => { let seen = false; const el = document.getElementById('comment'); el.addEventListener('click', () => { seen = true; }, { once: true }); el.click(); return seen; });
  check('clic simulé : laissé à la page', passed);
  // Vrais clics de l'utilisateur : le champ, puis le bouton.
  await p.click('#q'); await p.waitForTimeout(100);
  await p.click('#go'); await p.waitForTimeout(300);
  const sent = await p.evaluate(() => window.sent);
  check('vrais clics : champ et bouton choisis', sent.length === 1 && sent[0].type === 'picked' && /q/.test(sent[0].input) && /go|submit/.test(sent[0].submit), JSON.stringify(sent));
  await b.close();
})();
