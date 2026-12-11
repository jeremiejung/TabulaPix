// Prise en main : chaque vidéo montre son image d'aperçu et un bouton « Regarder » ;
// les contrôles du navigateur n'apparaissent qu'au lancement. Sans JavaScript, le
// lecteur du navigateur reste tel quel.
document.querySelectorAll(".videos video").forEach((video) => {
  video.controls = false;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "play pixel-corner";
  button.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.2v9.6L10.5 6z"/></svg>';
  button.append(video.dataset.play);
  button.setAttribute("aria-describedby", video.getAttribute("aria-labelledby"));
  const start = () => {
    button.remove();
    video.controls = true;
    video.play().catch(() => {}); // lecture refusée : les contrôles restent pour la lancer
  };
  button.addEventListener("click", start);
  video.addEventListener("click", () => { if (!video.controls) start(); });
  video.after(button);
});
