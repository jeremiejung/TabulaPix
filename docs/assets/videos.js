// Prise en main : chaque vidéo montre son image d'aperçu et un bouton « Regarder » ;
// les contrôles du navigateur n'apparaissent qu'au lancement. La vidéo lancée passe en
// grand et les deux autres glissent dessous (View Transitions quand Chrome les connaît).
// Sans JavaScript, le lecteur du navigateur reste tel quel.
const list = document.querySelector(".videos");
if (list) {
  const items = [...list.children];
  const wide = matchMedia("(min-width: 861px)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const enlarge = (li) => {
    if (li.classList.contains("playing")) return;
    const apply = () => { items.forEach((x) => x.classList.toggle("playing", x === li)); list.classList.add("has-playing"); };
    const show = () => li.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "nearest" });
    if (wide.matches && !calm.matches && document.startViewTransition) document.startViewTransition(apply).finished.then(show, show);
    else { apply(); if (wide.matches) show(); }
  };
  items.forEach((li) => {
    const video = li.querySelector("video");
    if (!video) return;
    video.controls = false;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "play";
    button.innerHTML = '<span class="face pixel-corner"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.2v9.6L10.5 6z"/></svg></span>';
    button.firstChild.append(video.dataset.play);
    button.setAttribute("aria-describedby", video.getAttribute("aria-labelledby"));
    const start = () => {
      button.remove();
      video.controls = true;
      video.play().catch(() => {}); // lecture refusée : les contrôles restent pour la lancer
    };
    button.addEventListener("click", start);
    video.addEventListener("click", () => { if (!video.controls) start(); });
    video.addEventListener("play", () => {
      items.forEach((x) => { const v = x.querySelector("video"); if (v && v !== video) v.pause(); }); // une seule à la fois
      enlarge(li);
    });
    video.after(button);
  });
}
