// Repérage d'un champ (« Repérer le champ sur le site ») : le sélecteur ne garde que
// des repères stables, y compris quand le DÉBUT de l'identifiant est généré
// (« a4.1.6.14.4.2:MainAutoComp », Greenpeace) et change à chaque chargement.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const src = fs.readFileSync(path.join(EXT, 'background.js'), 'utf8');
const code = src.slice(src.indexOf('  // Valeur « stable »'), src.indexOf('  function render('));
const page = (prefix) => `<!doctype html><body>
  <div><input id="${prefix}.1.6.14.4.2:MainAutoComp" name="${prefix}.1.6.14.4.2:MainAutoComp">
  <a id="${prefix}.1.6.14.4.3" aria-label="Search button" href="#">go</a></div>
  <form role="search"><input id="search__bfac60392382" name="q"><button id="btn-77" type="submit">OK</button></form>
  <input id="mui-3" class="jss313"><input id="field_13" placeholder="Rechercher">
  <input id="searchInput_8f3a2c19d7"><input id="in-48213" name="search_1"></body>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const sel = async (prefix, q) => { await p.setContent(page(prefix)); return p.evaluate(([code, q]) => { eval(code + '; window.__s = selectorFor;'); return window.__s(document.querySelector(q)); }, [code, q]); };
  const find = async (prefix, s) => { await p.setContent(page(prefix)); return p.evaluate((s) => { const e = document.querySelector(s); return e ? e.outerHTML.slice(0, 40) : null; }, s); };
  const gp = await sel('a4', 'input[id$=MainAutoComp]');
  check('Greenpeace : fin stable de l’identifiant', /\[(id|name)\$=":MainAutoComp"\]/.test(gp), gp);
  check('…retrouvé quand le début change (a9)', (await find('a9', gp)) !== null, gp);
  const btn = await sel('a4', 'a[aria-label]');
  check('bouton : libellé, pas l’identifiant généré', btn.includes('aria-label') && !btn.includes('a4'), btn);
  check('champ nommé q dans un formulaire de recherche', /name="q"/.test(await sel('a4', '[name=q]')), await sel('a4', '[name=q]'));
  const mui = await sel('a4', '#mui-3');
  check('compteur et classe générée ignorés (mui-3, jss313)', !/mui-3|jss313/.test(mui), mui);
  const pre = await sel('a4', '#searchInput_8f3a2c19d7');
  check('fin générée : début gardé', pre.includes('[id^="searchInput_"]'), pre);
  const nm = await sel('a4', '[name=search_1]');
  check('name de paramètre avec chiffre gardé (search_1)', nm.includes('name="search_1"'), nm);
  await b.close();
})();
