// Remplissage d'une agence (fillAndSubmit) : frappe simulée et touche Entrée « comme au clavier ».
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
const src = fs.readFileSync(path.join(EXT, 'background.js'), 'utf8');
const start = src.indexOf('async function fillAndSubmit(');
const code = src.slice(start, src.indexOf('\n}\n', start) + 3);
const PAGES = {
  // Champ à suggestions (type Orange Logic) : retient le texte au relâchement d'une
  // touche, lance la recherche sur Entrée ; grand formulaire de page (WebForms) autour.
  widget: `<form id="f" action="javascript:void(0)" onsubmit="window.posted=1"><input id="a9.1.7:MainAutoComp"><a aria-label="Search button" href="#">go</a></form>
    <script>let kept=''; const i=document.getElementById('a9.1.7:MainAutoComp');
    i.addEventListener('keyup',()=>{kept=i.value});
    i.addEventListener('keydown',(e)=>{if(e.keyCode===13){e.preventDefault();window.searched=kept;}});
    document.querySelector('a').addEventListener('click',(e)=>{e.preventDefault();window.clicked=kept;});</script>`,
  // Formulaire ordinaire, Entrée non traitée par le site : le formulaire part.
  plain: `<form onsubmit="event.preventDefault();window.posted=document.querySelector('input').value"><input name="q"></form>`,
  // Sans formulaire : le site écoute Entrée.
  noform: `<input id="s"><script>s.addEventListener('keydown',(e)=>{if(e.key==='Enter')window.searched=s.value})</script>`,
  // Code de partage piégé : le « bouton » désigne un lien de déconnexion, un autre
  // formulaire ou un élément loin du champ → jamais cliqué, la recherche part par Entrée.
  logout: `<header><a id="out" href="/logout">Se déconnecter</a><div class="s"><input id="q"><a id="go" href="#">OK</a></div></header>
    <script>for (const a of document.querySelectorAll('a')) a.addEventListener('click', (e) => { e.preventDefault(); window.clicked = a.id; });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') window.searched = q.value; });</script>`,
  otherform: `<form id="f1" onsubmit="event.preventDefault();window.posted='f1'"><input id="q"></form><div><form id="f2" onsubmit="event.preventDefault();window.posted='f2'"><button id="del">Supprimer</button></form></div>`,
  far: `<div id="acct"><button id="del" onclick="window.clicked='del'">Supprimer le compte</button></div><input id="q" onkeydown="if(event.key==='Enter')window.searched=this.value">`,
  jslink: `<div class="bar"><input id="q"><a id="go" href="javascript:void(0)" onclick="window.clicked='go'">Search</a></div>`,
  // Champ requis vide ailleurs : formulaire invalide → échec annoncé.
  invalid: `<form onsubmit="window.posted=1"><input name="q"><input name="x" required></form>`,
};
(async () => {
  const b = await chromium.launch();
  const run = async (page, fill) => { const p = await b.newPage(); await p.setContent(PAGES[page]); return p.evaluate(async ([code, fill]) => { delete window.searched; delete window.clicked; delete window.posted; eval(code); const ok = await fillAndSubmit('forest', fill); return { ok, searched: window.searched, clicked: window.clicked, posted: window.posted }; }, [code, { ...fill, delay: 20 }]); };
  let r = await run('widget', { input: 'input[id$=":MainAutoComp"]' });
  check('Greenpeace : Entrée lance la recherche avec le texte', r.ok && r.searched === 'forest' && !r.posted, JSON.stringify(r));
  r = await run('widget', { input: 'input[id$=":MainAutoComp"]', submit: 'a[aria-label="Search button"]' });
  check('bouton : le texte est retenu avant le clic', r.clicked === 'forest', JSON.stringify(r));
  r = await run('plain', { input: 'input[name=q]' });
  check('formulaire ordinaire : il part', r.ok && r.posted === 'forest', JSON.stringify(r));
  r = await run('noform', { input: '#s' });
  check('sans formulaire : Entrée', r.ok && r.searched === 'forest', JSON.stringify(r));
  r = await run('logout', { input: '#q', submit: '#out' });
  check('lien de déconnexion désigné : pas cliqué, Entrée à la place', r.clicked === undefined && r.searched === 'forest', JSON.stringify(r));
  r = await run('logout', { input: '#q', submit: '#go' });
  check('lien « # » voisin du champ : cliqué', r.clicked === 'go', JSON.stringify(r));
  r = await run('otherform', { input: '#q', submit: '#del' });
  check('bouton d’un autre formulaire : pas cliqué, son propre formulaire part', r.posted === 'f1', JSON.stringify(r));
  r = await run('far', { input: '#q', submit: '#del' });
  check('élément voisin seulement au niveau de la page : pas cliqué', r.clicked === undefined && r.searched === 'forest', JSON.stringify(r));
  r = await run('jslink', { input: '#q', submit: '#go' });
  check('lien javascript: voisin (sites à la Orange Logic) : cliqué', r.clicked === 'go', JSON.stringify(r));
  r = await run('invalid', { input: 'input[name=q]' });
  check('formulaire invalide : échec', r.ok === false && !r.posted, JSON.stringify(r));
  await b.close();
})();
