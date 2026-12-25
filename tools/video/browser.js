// Faux navigateur autour de la vraie extension (page chrome-extension://…/popup.html) :
// barre d'onglets, barre d'adresse, popup puis colonne latérale à droite (la vraie TabulaPix), page
// d'agence simulée, fenêtres d'autorisation simulées, infobulles et curseur.
// Fonction injectée dans la page (page.evaluate) : tout est construit ici.
function buildBrowser(T) {
  const de = document.documentElement;
  if (T.tab) de.classList.add('fb-tabpage'); else de.classList.add('panel'); // T.tab : page de l'extension ouverte dans un onglet (carnet)
  if (T.dark) de.classList.add('fb-dark'); // thème sombre : couleurs du mode sombre de Chrome
  if (T.phone) de.classList.add('fb-phone'); // prise téléphone : bulles plus étroites, texte plus grand
  if (innerWidth < 800) de.classList.add('fb-narrow'); // fenêtre étroite (carnet, prise téléphone) : la page prend sa mise en page étroite
  const css = document.createElement('style');
  css.textContent = `
  html { overflow: hidden !important; background: #DEE1E6 !important; }
  body { position: fixed !important; right: 0; top: 118px; bottom: 0; width: 336px !important; box-sizing: border-box; overflow: auto !important; margin: 0 !important; border-left: 1px solid #C7CACF; scrollbar-width: thin; transition: transform .45s cubic-bezier(.3,.7,.2,1); height: auto !important; min-height: 0 !important; padding-top: 0 !important; }
  body > .masthead, .masthead { margin-top: 0 !important; }
  html.fb-closed body, html.fb-closed #fb-side { transform: translateX(100%); }
  html.fb-popup body { top: 82px !important; right: 16px !important; bottom: auto !important; width: 290px !important; max-height: 590px; padding: 12px !important; border: 1px solid #C7CACF; border-radius: 10px; box-shadow: 0 10px 32px rgba(0,0,0,.24); z-index: 45; animation: fbPop .22s ease-out; }
  @keyframes fbPop { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
  html.fb-popup #fb-side { display: none; }
  html.fb-popup #fb-page { right: 0; }
  #fb-side { transition: transform .45s cubic-bezier(.3,.7,.2,1); }
  #fb-page { transition: right .45s cubic-bezier(.3,.7,.2,1); }
  html.fb-closed #fb-page { right: 0; }
  .fb, .fb * { box-sizing: border-box; font-family: Inter, system-ui, sans-serif; }
  #fb-tabs { position: fixed; left: 0; right: 0; top: 0; height: 42px; background: #DEE1E6; display: flex; align-items: flex-end; padding: 0 8px 0 84px; gap: 2px; z-index: 50; }
  #fb-tabs .dots { position: absolute; left: 14px; top: 15px; display: flex; gap: 8px; }
  #fb-tabs .dots i { width: 12px; height: 12px; border-radius: 50%; background: #F25F58; } #fb-tabs .dots i:nth-child(2) { background: #FBBE2E; } #fb-tabs .dots i:nth-child(3) { background: #3BC840; }
  .fb-tab { position: relative; height: 34px; width: 190px; flex: 0 1 190px; min-width: 90px; display: flex; align-items: center; gap: 8px; padding: 0 10px 0 12px; border-radius: 9px 9px 0 0; font-size: 12.5px; color: #3C4043; white-space: nowrap; overflow: hidden; transition: flex-basis .3s ease, opacity .3s ease, transform .3s ease; }
  html.fb-tabpage .fb-tab { min-width: 58px; } /* page en onglet après d'autres onglets (promo) : elle reste dans la barre */
  .fb-tab.new { opacity: 0; transform: translateY(6px); }
  .fb-tab:not(.active)::after { content: ""; position: absolute; right: 0; top: 9px; height: 16px; width: 1px; background: #9AA0A6; }
  .fb-tab.active { background: #fff; color: #202124; }
  .fb-tab .fav { flex: none; width: 16px; height: 16px; border-radius: 4px; display: grid; place-items: center; font: 700 9px Inter, sans-serif; color: #fff; }
  .fb-tab .ttl { flex: 1; overflow: hidden; text-overflow: ellipsis; }
  .fb-tab .x { flex: none; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; color: #5F6368; font-size: 14px; }
  .fb-grp { flex: none; height: 22px; margin: 0 4px 6px 6px; padding: 0 9px; border-radius: 7px; color: #fff; font: 600 12px/22px Inter, sans-serif; white-space: nowrap; align-self: center; }
  .fb-tab.g::before { content: ""; position: absolute; left: 6px; right: 6px; bottom: 0; height: 3px; border-radius: 2px; background: var(--g); }
  #fb-bar { position: fixed; left: 0; right: 0; top: 42px; height: 46px; background: #fff; display: flex; align-items: center; gap: 6px; padding: 0 10px; border-bottom: 1px solid #DADCE0; z-index: 50; }
  #fb-bar .nav { width: 30px; height: 30px; display: grid; place-items: center; color: #5F6368; font-size: 18px; }
  #fb-url { flex: 1; height: 32px; border-radius: 16px; background: #F1F3F4; display: flex; align-items: center; padding: 0 14px; font-size: 13.5px; color: #202124; gap: 8px; overflow: hidden; white-space: nowrap; }
  #fb-url .fb-lock { color: #5F6368; font-size: 12px; }
  #fb-url .host { color: #202124; } #fb-url .rest { color: #5F6368; overflow: hidden; text-overflow: ellipsis; }
  #fb-ext { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; }
  #fb-ext.on { background: #E8EAED; }
  #fb-ext img { width: 18px; height: 18px; }
  #fb-side { position: fixed; right: 0; width: 336px; top: 88px; height: 30px; background: #fff; border-left: 1px solid #C7CACF; border-bottom: 1px solid #E3E5E8; display: flex; align-items: center; padding: 0 12px; font: 600 12px Inter, sans-serif; color: #3C4043; gap: 8px; z-index: 40; }
  #fb-side img { width: 14px; height: 14px; } #fb-side .x { margin-left: auto; color: #5F6368; font-weight: 400; font-size: 15px; }
  #fb-page { position: fixed; left: 0; right: 336px; top: 88px; bottom: 0; background: #fff; overflow: hidden; z-index: 30; }
  .fb-site { position: absolute; inset: 0; padding: 0; opacity: 0; transition: opacity .25s ease; }
  .fb-site.on { opacity: 1; }
  .fb-site header { height: 58px; display: flex; align-items: center; gap: 18px; padding: 0 28px; border-bottom: 1px solid #E8E8E8; }
  .fb-site .logo { font: 800 19px Inter, sans-serif; letter-spacing: -.01em; }
  .fb-site .sbox { flex: 1; max-width: 420px; height: 34px; border: 1.5px solid #CCC; border-radius: 6px; display: flex; align-items: center; padding: 0 12px; font-size: 14px; color: #222; }
  .fb-site .sim { margin-left: auto; font: 600 11px Inter, sans-serif; color: #999; text-transform: uppercase; letter-spacing: .06em; }
  .fb-site .res { padding: 18px 28px 0; font-size: 14px; color: #555; }
  .fb-site .res b { color: #111; }
  .fb-site .grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; padding: 14px 28px; }
  .fb-site .grid i { display: block; aspect-ratio: 3/2; border-radius: 4px; overflow: hidden; }
  .fb-site .grid i svg { width: 100%; height: 100%; display: block; }
  .fb-site .sbtn { height: 34px; padding: 0 16px; border-radius: 6px; color: #fff; font: 700 13px/34px Inter, sans-serif; }
  #fb-url.sel .host, #fb-url.sel .rest { background: #C2DBFF; color: #202124; }
  .fb-pick { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); width: 470px; background: #111; color: #fff; border: 2px solid #fff; border-radius: 9px; padding: 11px 15px; box-shadow: inset 0 3px 0 #A8302C, 0 6px 20px rgba(0,0,0,.4); font: 14px/1.4 Inter, sans-serif; z-index: 5; }
  .fb-pick b { display: block; margin-bottom: 3px; } .fb-pick b::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 7px; border-radius: 50%; background: #A8302C; }
  #fb-drop { position: fixed; z-index: 68; background: #fff; border: 1px solid #C7CACF; border-radius: 6px; box-shadow: 0 8px 22px rgba(0,0,0,.18); padding: 4px 0; font: 13px Inter, sans-serif; color: #202124; }
  #fb-drop div { padding: 5px 12px; white-space: nowrap; } #fb-drop div.on { background: #1A73E8; color: #fff; } #fb-drop div.cur { font-weight: 600; }
  .fb-chat { position: absolute; left: 50%; top: 120px; transform: translateX(-50%); width: 560px; background: #fff; border: 1px solid #DADCE0; border-radius: 12px; box-shadow: 0 14px 40px rgba(0,0,0,.18); font: 14px/1.45 Inter, sans-serif; z-index: 6; overflow: hidden; }
  .fb-chat .hd { padding: 12px 16px; border-bottom: 1px solid #EEE; font-weight: 700; display: flex; gap: 8px; align-items: center; } .fb-chat .hd i { width: 10px; height: 10px; border-radius: 50%; background: #2E7D32; }
  .fb-chat .msg { margin: 14px 16px; padding: 10px 13px; border-radius: 12px 12px 12px 3px; background: #EEF3FD; max-width: 470px; }
  .fb-chat .msg b { display: block; margin-bottom: 3px; } .fb-chat .msg code { font: 12px ui-monospace, monospace; color: #3C4043; word-break: break-all; }
  .fb-chat .sim { padding: 0 16px 12px; font: 600 10.5px Inter, sans-serif; color: #999; text-transform: uppercase; letter-spacing: .06em; }
  .fb-pick { transition: top .8s cubic-bezier(.3,.7,.2,1); }
  .fb-pickbox { position: absolute; border: 3px solid #A8302C; background: rgba(168,48,44,.12); border-radius: 3px; z-index: 4; pointer-events: none; }
  .fb-login { position: absolute; inset: 0; display: grid; place-items: center; background: #F6F6F4; }
  .fb-login .card { width: 340px; background: #fff; border: 1px solid #E2E2E2; border-radius: 10px; padding: 26px 28px; box-shadow: 0 6px 20px rgba(0,0,0,.06); }
  .fb-login .logo { font: 800 20px Inter, sans-serif; margin-bottom: 18px; }
  .fb-login label { display: block; font: 600 12px Inter, sans-serif; color: #555; margin: 10px 0 5px; }
  .fb-login .in { height: 34px; border: 1.5px solid #CCC; border-radius: 6px; }
  .fb-login .btn { margin-top: 18px; height: 36px; border-radius: 6px; display: grid; place-items: center; color: #fff; font: 700 13px Inter, sans-serif; }
  .fb-login .sim { margin-top: 12px; font: 600 10.5px Inter, sans-serif; color: #999; text-transform: uppercase; letter-spacing: .06em; text-align: center; }
  .fb-home { position: absolute; inset: 0; display: grid; place-items: center; background: #fff; color: #9AA0A6; font: 500 15px Inter, sans-serif; }
  /* fenêtre d'autorisation (navigateur simulé) */
  #fb-perm { position: fixed; top: 96px; right: 352px; width: 380px; background: #fff; border-radius: 10px; box-shadow: 0 2px 6px rgba(0,0,0,.15), 0 14px 38px rgba(0,0,0,.22); padding: 20px 22px 16px; z-index: 60; opacity: 0; transform: translateY(-6px) scale(.98); transition: opacity .25s ease, transform .25s ease; pointer-events: none; }
  #fb-perm.on { opacity: 1; transform: none; pointer-events: auto; }
  #fb-perm h3 { margin: 0 0 10px; font: 600 15px/1.35 Inter, sans-serif; color: #202124; }
  #fb-perm p { margin: 0 0 18px; font: 400 13.5px/1.45 Inter, sans-serif; color: #3C4043; }
  #fb-perm .b { display: flex; justify-content: flex-end; gap: 8px; }
  #fb-perm button { height: 34px; padding: 0 18px; border-radius: 17px; font: 600 13px Inter, sans-serif; border: 1px solid #DADCE0; background: #fff; color: #1A73E8; cursor: pointer; }
  #fb-perm button.ok { background: #1A73E8; border-color: #1A73E8; color: #fff; }
  /* infobulle */
  #fb-tip { position: fixed; max-width: 330px; background: #232427; color: #fff; border-radius: 10px; padding: 12px 15px 13px; z-index: 70; box-shadow: 0 8px 26px rgba(0,0,0,.28); opacity: 0; transform: translateX(-6px); transition: opacity .3s ease, transform .3s ease; pointer-events: none; }
  #fb-tip.on { opacity: 1; transform: none; }
  html.fb-phone #fb-tip { max-width: 240px; } html.fb-phone #fb-tip .h { font-size: 19px; } html.fb-phone #fb-tip .t { font-size: 15.5px; }
  html.fb-phone #fb-banner { max-width: 380px; } html.fb-phone #fb-title > * { max-width: 520px; margin-left: auto; margin-right: auto; }
  #fb-tip .k { font: 700 10.5px Inter, sans-serif; letter-spacing: .09em; text-transform: uppercase; color: #F2A39E; margin-bottom: 5px; } #fb-tip .k:empty { display: none; }
  #fb-tip .h { font: 700 16px/1.25 Inter, sans-serif; margin-bottom: 4px; }
  #fb-tip .t { font: 400 13.5px/1.42 Inter, sans-serif; color: #E3E3E6; }
  #fb-tip::before { content: ""; position: absolute; width: 12px; height: 12px; background: #232427; transform: rotate(45deg); }
  #fb-tip.left::before { left: -6px; top: var(--ay, 22px); }
  #fb-tip.right::before { right: -6px; top: var(--ay, 22px); }
  #fb-tip.below::before { top: -6px; left: var(--ax, 22px); }
  #fb-tip.above::before { bottom: -6px; left: var(--ax, 22px); }
  #fb-hl { position: fixed; border: 2.5px solid #E0463E; border-radius: 9px; box-shadow: 0 0 0 4px rgba(224,70,62,.18); z-index: 65; pointer-events: none; opacity: 0; transition: opacity .3s ease; }
  #fb-cur { position: fixed; left: 760px; top: 420px; width: 22px; height: 22px; z-index: 99; pointer-events: none; transition: left .75s cubic-bezier(.3,.7,.2,1), top .75s cubic-bezier(.3,.7,.2,1); filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.35)); }
  #fb-cur .r { position: absolute; left: -14px; top: -14px; width: 28px; height: 28px; border-radius: 50%; background: rgba(224,70,62,.4); transform: scale(0); opacity: 0; }
  #fb-cur .r.go { animation: fbr .45s ease-out; }
  @keyframes fbr { 0% { transform: scale(.2); opacity: 1; } 100% { transform: scale(1.4); opacity: 0; } }
  /* bandeau de titre d'étape : en bas à gauche, l'interface reste visible */
  #fb-banner { position: fixed; left: 26px; bottom: 26px; max-width: 470px; background: rgba(32,33,36,.94); color: #fff; border-radius: 10px; padding: 13px 18px 14px; z-index: 76; box-shadow: 0 10px 30px rgba(0,0,0,.3); opacity: 0; transform: translateY(10px); transition: opacity .35s ease, transform .35s ease; pointer-events: none; }
  #fb-banner.on { opacity: 1; transform: none; }
  #fb-banner .h { font: 700 20px/1.2 Inter, sans-serif; letter-spacing: -.01em; }
  #fb-banner .t { margin-top: 4px; font: 400 14px/1.4 Inter, sans-serif; color: #D7D7DB; }
  html.fb-dark #fb-banner { background: rgba(241,243,244,.96); color: #202124; box-shadow: 0 10px 30px rgba(0,0,0,.6); } html.fb-dark #fb-banner .t { color: #3C4043; }
  #fb-title { position: fixed; inset: 88px 0 0 0; z-index: 80; background: rgba(32,33,36,.86); color: #fff; display: grid; place-items: center; text-align: center; opacity: 0; transition: opacity .5s ease; pointer-events: none; }
  #fb-title.on { opacity: 1; }
  #fb-title .k { font: 700 12px Inter, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #F2A39E; margin-bottom: 10px; } #fb-title .k:empty { display: none; }
  #fb-title .h { font: 700 40px/1.1 "Inter Display", Inter, sans-serif; letter-spacing: -.02em; margin-bottom: 10px; }
  #fb-title .t { font: 400 17px/1.45 Inter, sans-serif; color: #D7D7DB; max-width: 620px; margin: 0 auto; }
  /* ---- Thème sombre (vidéos sombres) : le navigateur prend les couleurs du mode sombre de Chrome ;
     les faux sites d'agences restent clairs, comme de vrais sites. ---- */
  html.fb-dark { background: #202124 !important; }
  html.fb-dark body { border-left-color: #3C4043; }
  html.fb-dark.fb-popup body { border-color: #5F6368; box-shadow: 0 10px 32px rgba(0,0,0,.6); }
  html.fb-dark #fb-tabs { background: #202124; }
  html.fb-dark .fb-tab { color: #BDC1C6; }
  html.fb-dark .fb-tab:not(.active)::after { background: #5F6368; }
  html.fb-dark .fb-tab.active { background: #35363A; color: #E8EAED; }
  html.fb-dark .fb-tab .x { color: #9AA0A6; }
  html.fb-dark #fb-bar { background: #35363A; border-bottom-color: #4A4C50; }
  html.fb-dark #fb-bar .nav { color: #9AA0A6; }
  html.fb-dark #fb-url { background: #202124; color: #E8EAED; }
  html.fb-dark #fb-url .host { color: #E8EAED; } html.fb-dark #fb-url .rest, html.fb-dark #fb-url .fb-lock { color: #9AA0A6; }
  html.fb-dark #fb-url.sel .host, html.fb-dark #fb-url.sel .rest { background: #394457; color: #E8EAED; }
  html.fb-dark #fb-ext.on { background: #4A4C50; }
  html.fb-dark #fb-side { background: #292A2D; color: #E8EAED; border-left-color: #3C4043; border-bottom-color: #3C4043; }
  html.fb-dark #fb-side .x { color: #9AA0A6; }
  html.fb-dark #fb-page { background: #202124; }
  html.fb-dark .fb-site { background: #fff; }
  html.fb-dark .fb-home { background: #202124; color: #9AA0A6; }
  html.fb-dark #fb-perm { background: #292A2D; box-shadow: 0 2px 6px rgba(0,0,0,.5), 0 14px 38px rgba(0,0,0,.6); }
  html.fb-dark #fb-perm h3 { color: #E8EAED; } html.fb-dark #fb-perm p { color: #BDC1C6; }
  html.fb-dark #fb-perm button { background: #292A2D; border-color: #5F6368; color: #8AB4F8; }
  html.fb-dark #fb-perm button.ok { background: #8AB4F8; border-color: #8AB4F8; color: #202124; }
  html.fb-dark #fb-drop { background: #292A2D; border-color: #5F6368; color: #E8EAED; box-shadow: 0 8px 22px rgba(0,0,0,.5); }
  html.fb-dark #fb-drop div.on { background: #8AB4F8; color: #202124; }
  html.fb-dark .fb-chat { background: #292A2D; border-color: #3C4043; color: #E8EAED; box-shadow: 0 14px 40px rgba(0,0,0,.6); }
  html.fb-dark .fb-chat .hd { border-bottom-color: #3C4043; }
  html.fb-dark .fb-chat .msg { background: #33415C; } html.fb-dark .fb-chat .msg code { color: #BDC1C6; }
  /* bulles claires sur fond sombre, pour rester bien visibles */
  html.fb-dark #fb-tip, html.fb-dark #fb-tip::before { background: #F1F3F4; }
  html.fb-dark #fb-tip { color: #202124; box-shadow: 0 8px 26px rgba(0,0,0,.6); }
  html.fb-dark #fb-tip .k { color: #A8302C; } html.fb-dark #fb-tip .t { color: #3C4043; }
  html.fb-dark #fb-title { background: rgba(16,17,19,.9); }
  /* ---- Page en onglet (carnet) : la page occupe toute la fenêtre sous la barre d'adresse ; bulles, cadre et
     curseur passent au-dessus des fenêtres modales (couche supérieure, popover). ---- */
  html.fb-tabpage body { position: fixed !important; left: 0 !important; right: 0 !important; top: 88px !important; bottom: 0 !important; width: auto !important; height: auto !important; min-height: 0 !important; margin: 0 !important; border-left: 0 !important; overflow: hidden !important; }
  html.fb-tabpage #fb-page, html.fb-tabpage #fb-side { display: none; }
  html.fb-tabpage #fb-ext { background: none; }
  .fb-tab .fav img { width: 16px; height: 16px; display: block; }
  html.fb-tabpage #fb-tip, html.fb-tabpage #fb-hl, html.fb-tabpage #fb-cur, html.fb-tabpage #fb-ghost { inset: auto; margin: 0; overflow: visible; }
  html.fb-tabpage #fb-hl, html.fb-tabpage #fb-cur { background: transparent; padding: 0; }
  html.fb-tabpage #fb-cur { border: 0; }
  html.fb-tabpage #fb-tip { border: 0; }
  /* Fenêtre étroite (carnet, prise téléphone) : la fenêtre d'autorisation tient dans la largeur ; le carnet défile
     d'un bloc dans sa page (body), comme sous 860 px, sans passer sous la barre d'adresse. */
  html.fb-narrow #fb-perm { left: 12px; right: 12px; width: auto; }
  html.fb-narrow.fb-tabpage body { overflow-x: hidden !important; overflow-y: auto !important; scrollbar-width: none; }
  html.fb-narrow.fb-tabpage:has(#listPane:not([hidden])) body { scroll-padding-top: calc(var(--list-top-h, 120px) + 8px); }
  html.fb-narrow.fb-tabpage:has(#personForm:not([hidden])) body { scroll-padding: 56px 0 72px; }
  /* tuiles de la carte jointives à l'échelle 1,5 du tournage (sans filets entre les tuiles) */
  html.fb-tabpage .leaflet-container img.leaflet-tile { width: 256.7px !important; height: 256.7px !important; mix-blend-mode: normal; }
  `;
  de.append(css);
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const icon = chrome.runtime.getURL('icons/icon-32.png');
  de.append(
    el(`<div id="fb-tabs" class="fb"><div class="dots"><i></i><i></i><i></i></div></div>`),
    el(`<div id="fb-bar" class="fb"><span class="nav">←</span><span class="nav">→</span><span class="nav">↻</span><div id="fb-url"><span class="fb-lock">🔒︎</span><span class="host"></span><span class="rest"></span></div><span class="nav">⋮</span><div id="fb-ext" class="on" title="TabulaPix"><img src="${icon}"></div></div>`),
    el(`<div id="fb-side" class="fb"><img src="${icon}">TabulaPix<span class="x">×</span></div>`),
    el(`<div id="fb-page" class="fb"></div>`),
    el(`<div id="fb-perm" class="fb"><h3></h3><p></p><div class="b"><button class="no"></button><button class="ok"></button></div></div>`),
    el(`<div id="fb-tip" class="fb"><div class="k"></div><div class="h"></div><div class="t"></div></div>`),
    el(`<div id="fb-hl"></div>`),
    el(`<div id="fb-banner" class="fb"><div class="h"></div><div class="t"></div></div>`),
    el(`<div id="fb-title" class="fb"><div><div class="k"></div><div class="h"></div><div class="t"></div></div></div>`),
    el(`<div id="fb-cur"><svg viewBox="0 0 22 22" width="22" height="22"><path d="M3 2l15 9.2-6.6 1.4L8.2 19z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg><div class="r"></div></div>`),
  );

  // Onglets : un onglet d'accueil, puis ceux que TabulaPix ouvre vraiment (chrome.tabs).
  const tabs = []; // { id, realId, title, host, url, color, active }
  const palette = ['#B3261E', '#1A5FB4', '#2E7D32', '#8E44AD', '#C46200', '#00796B', '#5D4037', '#AD1457', '#455A64', '#6A1B9A'];
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const strip = document.getElementById('fb-tabs');
  const page = document.getElementById('fb-page');
  function setUrl(u) {
    let x; try { x = new URL(u); } catch (_) { x = null; }
    document.querySelector('#fb-url .host').textContent = x ? x.host : u;
    document.querySelector('#fb-url .rest').textContent = x ? (x.pathname + x.search).slice(0, 90) : '';
  }
  function siteHtml(t) {
    const q = window.__fbQuery || '';
    const q2 = t.q != null ? t.q : q;
    const tiles = Array.from({ length: 15 }, (_, i) => `<i>${artSVG(hash(t.title) + i * 977, hash(t.title))}</i>`).join('');
    return `<header><span class="logo" style="color:${t.color}">${t.title}</span><span class="sbox fb-sbox">${q2}</span><span class="sbtn fb-sbtn" style="background:${t.color}">${T.searchBtn}</span><span class="sim">${T.sim}</span></header>
      <div class="res">${T.results} <b>« ${q2} »</b></div><div class="grid">${tiles}</div>`;
  }
  function render() {
    strip.querySelectorAll('.fb-tab, .fb-grp').forEach((n) => n.remove());
    page.querySelectorAll('.fb-site, .fb-home, .fb-login').forEach((n) => n.remove());
    const grouped = window.__fbGroups;
    const order = grouped ? [...tabs].sort((a, b) => (a.home ? -1 : b.home ? 1 : 0) || (a.gi ?? 999) - (b.gi ?? 999)) : tabs;
    let lastG = null;
    for (const t of order) {
      if (grouped && t.group && t.group.id !== lastG) strip.append(el(`<span class="fb-grp" style="background:${t.group.hex}">${t.group.name}</span>`));
      lastG = grouped && t.group ? t.group.id : null;
      const n = el(`<div class="fb-tab${t.active ? ' active' : ''}${t.fresh ? ' new' : ''}${grouped && t.group ? ' g' : ''}" data-tab="${t.id}" style="${grouped && t.group ? '--g:' + t.group.hex : ''}"><span class="fav" style="background:${t.color}">${t.icon ? `<img src="${t.icon}">` : t.title[0]}</span><span class="ttl">${t.title}</span><span class="x">×</span></div>`);
      n.querySelector('.x').addEventListener('click', (e) => { e.stopPropagation(); closeTab(t.id); });
      n.addEventListener('click', () => activate(t.id));
      strip.append(n);
      if (t.fresh) { requestAnimationFrame(() => n.classList.remove('new')); t.fresh = false; }
      if (t.page) continue; // la vraie page de l'extension
      const s = t.home ? el(`<div class="fb-home">${T.home}</div>`)
        : t.login ? el(`<div class="fb-login"><div class="card"><div class="logo" style="color:${t.color}">${t.title}</div><label>${T.user}</label><div class="in"></div><label>${T.pass}</label><div class="in"></div><div class="btn" style="background:${t.color}">${T.signin}</div><div class="sim">${T.sim}</div></div></div>`)
        : el(`<div class="fb-site${t.active ? ' on' : ''}"></div>`);
      if (!t.home && !t.login) s.innerHTML = siteHtml(t);
      if (t.active) page.append(s);
    }
    const a = tabs.find((t) => t.active); if (a) setUrl(a.url);
  }
  function activate(id) { tabs.forEach((t) => { t.active = t.id === id; }); render(); }
  function closeTab(id) {
    const i = tabs.findIndex((t) => t.id === id); if (i < 0) return;
    const [t] = tabs.splice(i, 1);
    if (t.realId) chrome.tabs.remove(t.realId).catch(() => {});
    if (t.active && tabs.length) tabs[Math.max(0, i - 1)].active = true;
    render();
  }
  let n = 0;
  tabs.push({ id: ++n, title: T.newTab, url: 'chrome://newtab', host: '', color: '#9AA0A6', active: !T.tab, home: true });
  if (T.tab && T.tab.keep) for (const k of T.tab.keep) tabs.push({ ...k, id: ++n, active: false, fresh: false }); // onglets d'avant la coupe (promo : les agences ouvertes)
  if (T.tab) tabs.push({ id: ++n, title: T.tab.title || document.title, url: location.href, color: 'transparent', icon: icon, active: true, page: true });
  render();
  if (T.tab) { // la page de l'extension est la page de l'onglet : pas de faux site par-dessus
    page.innerHTML = '';
    document.getElementById('fb-ext').classList.remove('on');
    window.__fbPanelEdge = Infinity;
    for (const id of ['fb-tip', 'fb-hl', 'fb-cur']) document.getElementById(id).setAttribute('popover', 'manual');
    const top = () => { for (const id of ['fb-hl', 'fb-tip', 'fb-cur']) { const e = document.getElementById(id); if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } };
    top(); window.__fbTop = top;
    // une fenêtre modale s'ouvre : bulle, cadre et curseur repassent au-dessus
    new MutationObserver((ms) => { if (ms.some((m) => m.target.tagName === 'DIALOG' && m.target.open)) top(); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }
  const agencyOf = (url) => { try { const h = new URL(url).hostname; const opts = (typeof cachedOptions !== 'undefined' && cachedOptions) || {}; return (typeof ALL !== 'undefined' ? ALL : []).find((a) => hostOf(a.url, opts) === h); } catch (_) { return null; } };
  chrome.tabs.onCreated.addListener((tab) => {
    const url = tab.pendingUrl || tab.url || '';
    if (!/^https:/.test(url)) return;
    const a = agencyOf(url); if (!a) return;
    window.__fbQuery = document.getElementById('q').value;
    const login = typeof loginPage === 'function' && url === loginPage(a, (typeof cachedOptions !== 'undefined' && cachedOptions) || {});
    const entry = { id: ++n, realId: tab.id, title: a.name, url, login, color: palette[hash(a.name) % palette.length], active: false, fresh: true };
    tabs.push(entry);
    loadFolders().then(({ folders, folderOf }) => {
      const fi = folders.findIndex((f) => f.id === folderOf[a.id]); if (fi < 0) return;
      const f = folders[fi];
      const HEX = { blue: '#1A73E8', teal: '#007B83', green: '#188038', amber: '#E37400', orange: '#FA903E', red: '#D93025', pink: '#D01884', violet: '#A142F4', gray: '#5F6368' };
      entry.group = { id: f.id, name: f.name, hex: HEX[f.color] || '#5F6368' }; entry.gi = fi; render();
    });
    if (login || !tabs.some((t) => t.active && !t.home && !t.login)) tabs.forEach((t) => { t.active = t.realId === tab.id; });
    render();
  });
  chrome.tabs.onRemoved.addListener((id) => { const t = tabs.find((x) => x.realId === id); if (t) closeTab(t.id); });

  // Autorisations : fenêtre du navigateur simulée, accordées pour la vidéo.
  const granted = new Set(window.__fbGranted || []); window.__fbGrantedSet = granted;
  const perm = document.getElementById('fb-perm');
  const realContains = chrome.permissions.contains.bind(chrome.permissions);
  chrome.permissions.contains = async (p) => { const keys = [...(p.origins || []), ...(p.permissions || [])]; if (keys.length && keys.every((k) => granted.has(k))) return true; return realContains(p); };
  chrome.permissions.request = (p) => new Promise((resolve) => {
    const keys = [...(p.origins || []), ...(p.permissions || [])];
    const hosts = (p.origins || []).map((o) => o.replace(/^https:\/\//, '').replace(/\/\*$/, ''));
    perm.querySelector('h3').textContent = T.permTitle;
    perm.querySelector('p').textContent = p.permissions && p.permissions.includes('tabGroups') ? T.permGroups : T.permSites.replace('{sites}', [...new Set(hosts)].join(', '));
    perm.querySelector('.no').textContent = T.deny; perm.querySelector('.ok').textContent = T.allow;
    perm.classList.add('on');
    perm.querySelector('.ok').onclick = () => { keys.forEach((k) => granted.add(k)); perm.classList.remove('on'); setTimeout(() => resolve(true), 50); };
    perm.querySelector('.no').onclick = () => { perm.classList.remove('on'); resolve(false); };
  });
  // Icône : TabulaPix s'ouvre d'abord en popup ; le bouton « colonne » (#pin) le range dans la colonne latérale.
  const ext = document.getElementById('fb-ext');
  ext.addEventListener('click', () => {
    if (de.classList.contains('fb-closed')) { de.classList.remove('fb-closed', 'panel'); de.classList.add('fb-popup'); }
    else { de.classList.add('fb-closed'); setTimeout(() => { de.classList.remove('fb-popup'); de.classList.add('panel'); }, 450); }
    ext.classList.toggle('on', !de.classList.contains('fb-closed'));
  });
  window.addEventListener('click', (e) => { // tournage : pas de vraie colonne Chrome, on la simule
    if (!e.target.closest || !e.target.closest('#pin')) return;
    e.stopPropagation(); e.preventDefault();
    de.classList.remove('fb-popup'); de.classList.add('panel');
    const pin = document.getElementById('pin'); pin.setAttribute('aria-pressed', 'true'); pin.title = pin.ariaLabel = window.t ? t('main.unpin.title') : pin.title; // dans la colonne, le bouton est enfoncé
  }, true);
  const readGroups = () => chrome.storage.local.get('tabGroups').then((d) => { window.__fbGroups = Boolean(d.tabGroups && d.tabGroups.enabled); render(); });
  readGroups(); chrome.storage.onChanged.addListener((c) => { if (c.tabGroups) readGroups(); });
  // Infobulle et cadre qui suivent leur élément à chaque image (jamais décalés).
  const tipEl = document.getElementById('fb-tip'), hlEl = document.getElementById('fb-hl');
  const follow = () => {
    const cfg = window.__fbTip;
    if (cfg && cfg.sel) {
      const e = document.querySelector(cfg.sel);
      const r = e && e.getBoundingClientRect();
      if (!r || !r.width) { hlEl.style.opacity = 0; }
      else {
        const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
        const VW = innerWidth, VH = innerHeight, far = VW - 380; // 1280×720 : bord droit 1268, bas 712, seuil 900
        let place = cfg.place === 'auto' ? (r.left > far ? 'left' : 'right') : cfg.place, x, y;
        const edge = window.__fbPanelEdge ?? VW - 336; // bord gauche de la colonne
        const gap = de.classList.contains('fb-phone') ? 12 : 18;
        if (de.classList.contains('fb-narrow')) { // fenêtre étroite : pas la place à côté → dessous, sinon dessus
          const noRoom = place === 'right' ? r.right + 18 + w > VW - 8 : place === 'left' ? Math.min(r.left, r.left > far ? edge : r.left) - w - gap < 8 : false;
          if (noRoom) place = r.bottom + 14 + h <= VH - 8 ? 'below' : 'above';
          if (place === 'below' && r.bottom + 14 + h > VH - 8 && r.top - h - 14 >= 96) place = 'above';
        }
        if (place === 'left') { x = Math.min(r.left, r.left > far ? edge : r.left) - w - gap; y = Math.min(Math.max(r.top + r.height / 2 - 28, 96), VH - 8 - h); }
        else if (place === 'right') { x = r.right + 18; y = Math.min(Math.max(r.top + r.height / 2 - 28, 96), VH - 8 - h); }
        else if (place === 'below') { x = Math.min(Math.max(r.left + r.width / 2 - 40, 12), VW - 12 - w); y = r.bottom + 14; }
        else { x = Math.min(Math.max(r.left + r.width / 2 - 40, 12), VW - 12 - w); y = r.top - h - 14; }
        const gone = de.classList.contains('fb-narrow') && (r.bottom < 92 || r.top > VH - 4); // fenêtre étroite : élément sorti de l'écran (défilement), la bulle s'efface
        tipEl.className = 'fb ' + (gone ? '' : 'on ') + (place === 'right' ? 'left' : place === 'left' ? 'right' : place);
        tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
        tipEl.style.setProperty('--ay', Math.min(Math.max(r.top + r.height / 2 - y - 6, 10), h - 22) + 'px');
        tipEl.style.setProperty('--ax', Math.min(Math.max(r.left + r.width / 2 - x - 6, 10), w - 22) + 'px');
        if (cfg.hl && !gone) Object.assign(hlEl.style, { left: r.left - 4 + 'px', top: r.top - 3 + 'px', width: r.width + 8 + 'px', height: r.height + 6 + 'px', opacity: 1 }); else hlEl.style.opacity = 0; // cadre serré : ne déborde plus sur la ligne d'aide
      }
    }
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  const openFake = ({ title, url, q }) => { tabs.forEach((t) => { t.active = false; }); tabs.push({ id: ++n, title, url, q, color: palette[hash(title) % palette.length], active: true, fresh: true }); render(); return n; };
  const selUrl = (on) => document.getElementById('fb-url').classList.toggle('sel', on);
  const pickShow = (title, msg) => { pickHide(); const b = el(`<div class="fb-pick fb"><b></b><span></span></div>`); b.querySelector('b').textContent = title; b.querySelector('span').textContent = msg; page.append(b); };
  const pickMsg = (msg) => { const b = page.querySelector('.fb-pick span'); if (b) b.textContent = msg; };
  const pickBox = (sel) => { page.querySelectorAll('.fb-pickbox').forEach((x) => x.remove()); const e = page.querySelector(sel); if (!e) return; const r = e.getBoundingClientRect(), pr = page.getBoundingClientRect(); const bx = el(`<div class="fb-pickbox"></div>`); Object.assign(bx.style, { left: r.left - pr.left - 3 + 'px', top: r.top - pr.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' }); page.append(bx); };
  const pickMove = (top) => { const b = page.querySelector('.fb-pick'); if (b) b.style.top = top + 'px'; };
  const chat = (title, items, sim) => { page.querySelectorAll('.fb-chat').forEach((x) => x.remove()); if (!items) return; const c = el(`<div class="fb-chat"><div class="hd"><i></i></div></div>`); c.querySelector('.hd').append(title); for (const it of items) { const m = el(`<div class="msg"><b></b><code></code></div>`); m.querySelector('b').textContent = it.label; m.querySelector('code').textContent = it.code; c.append(m); } const sm = el(`<div class="sim"></div>`); sm.textContent = sim; c.append(sm); page.append(c); };
  const pickHide = () => page.querySelectorAll('.fb-pick, .fb-pickbox').forEach((x) => x.remove());
  window.__fb = { tabs, activate, closeTab, render, openFake, selUrl, pickShow, pickMsg, pickBox, pickHide, pickMove, chat };
}
module.exports = { buildBrowser };
