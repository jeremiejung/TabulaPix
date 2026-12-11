// Prise en main : chaque vidéo montre son image d'aperçu et un bouton « Regarder » ;
// les contrôles du navigateur n'apparaissent qu'au lancement. La vidéo lancée passe en
// grand à sa place (l'ordre ne change pas ; View Transitions quand Chrome les connaît).
// À la fin, un écran de fin propose d'installer l'extension et la vidéo suivante.
// En thème sombre, la version sombre de chaque vidéo est utilisée.
// Sans JavaScript, le lecteur du navigateur reste tel quel.
const list = document.querySelector(".videos");
if (list) {
  const items = [...list.children];
  const wide = matchMedia("(min-width: 861px)");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  // Thème sombre : version sombre de la vidéo et de son image d'aperçu (fichiers « -dark »),
  // tant que la vidéo n'a pas été lancée.
  const theme = (video) => {
    if (video.dataset.started) return;
    const source = video.querySelector("source");
    const src = source.dataset.light || (source.dataset.light = source.getAttribute("src"));
    const poster = video.dataset.lightPoster || (video.dataset.lightPoster = video.getAttribute("poster"));
    const want = dark.matches ? src.replace(/\.mp4$/, "-dark.mp4") : src;
    if (source.getAttribute("src") === want) return;
    source.setAttribute("src", want);
    video.setAttribute("poster", dark.matches ? poster.replace(/\.jpg$/, "-dark.jpg") : poster);
    video.dataset.reload = "1"; // la nouvelle source est prise au lancement (rien n'est téléchargé avant)
  };
  dark.addEventListener("change", () => items.forEach((li) => { const v = li.querySelector("video"); if (v) theme(v); }));
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const layout = (li) => { // li : la vidéo à montrer en grand ; null : retour à la grille
    if (li ? li.classList.contains("playing") : !list.querySelector(".playing")) return;
    const apply = () => items.forEach((x) => x.classList.toggle("playing", x === li));
    const show = () => li && li.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "nearest" });
    if (wide.matches && !calm.matches && document.startViewTransition) document.startViewTransition(apply).finished.then(show, show);
    else { apply(); if (wide.matches) show(); }
  };
  const en = document.documentElement.lang === "en";
  const sep = en ? ": " : " : ";
  // Fin d'une vidéo : un écran de fin sur la vidéo, avec le bouton d'installation du haut de
  // page (sur ordinateur seulement : la boutique ne s'installe pas sur téléphone) et la vidéo
  // suivante, ou « Revoir » après la dernière.
  const desktop = matchMedia("(hover: hover) and (pointer: fine)");
  const install = document.querySelector(".hero .install");
  const titleOf = (li) => { const h = li.querySelector("h3"); return h ? [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim() : ""; };
  const starters = [];
  const clearEnds = () => list.querySelectorAll(".end").forEach((e) => e.remove());
  items.forEach((li, i) => {
    const video = li.querySelector("video");
    if (!video) return;
    theme(video);
    video.controls = false;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "play";
    button.innerHTML = '<span class="face"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.2v9.6L10.5 6z"/></svg></span>';
    button.firstChild.append(video.dataset.play);
    // Nom complet pour les lecteurs d'écran : « Regarder : Mise en route, 3 min 47 s »
    const h = document.getElementById(video.getAttribute("aria-labelledby"));
    if (h) {
      const dur = h.querySelector(".dur"), title = [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
      button.setAttribute("aria-label", video.dataset.play + sep + title + (dur ? ", " + dur.textContent : ""));
    }
    const start = () => {
      video.dataset.started = "1";
      button.remove();
      video.controls = true;
      if (video.dataset.reload) { delete video.dataset.reload; video.load(); }
      video.play().catch(() => {}); // lecture refusée : les contrôles restent pour la lancer
      video.focus({ preventScroll: true }); // le focus clavier reste sur la vidéo (le bouton disparaît)
    };
    starters[i] = () => (video.dataset.started ? video.play().catch(() => {}) : start());
    button.addEventListener("click", start);
    video.addEventListener("click", () => { if (!video.controls && !video.dataset.started) start(); });
    video.addEventListener("play", () => {
      items.forEach((x) => { const v = x.querySelector("video"); if (v && v !== video) v.pause(); }); // une seule à la fois
      clearEnds();
      video.controls = true;
      layout(li);
    });
    video.addEventListener("ended", () => {
      const end = document.createElement("div");
      end.className = "end";
      if (desktop.matches && install) { // dans un cadre : coin découpé (transparent) et pixels rouges posés à part
        const wrap = document.createElement("span");
        wrap.className = "end-install";
        wrap.append(install.cloneNode(true));
        end.append(wrap);
      }
      const more = document.createElement("button");
      more.type = "button";
      more.className = "more-video";
      const next = items[i + 1];
      if (next) {
        more.textContent = (en ? "Next video" : "Vidéo suivante") + sep + titleOf(next);
        more.addEventListener("click", () => { clearEnds(); starters[i + 1](); });
      } else {
        more.textContent = en ? "Watch again" : "Revoir";
        more.addEventListener("click", () => { clearEnds(); video.currentTime = 0; video.play().catch(() => {}); });
      }
      end.append(more);
      video.controls = false; // l'écran de fin remplace les contrôles (ils reviennent à la lecture)
      video.after(end);
    });
    video.after(button);
  });
}
