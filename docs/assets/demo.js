/* tabulapix.com — démonstration : une recherche, un onglet par agence.
   Tout se passe dans la page : aucune recherche n'est envoyée nulle part. */
(function () {
  "use strict";
  var lang = document.documentElement.lang === "en" ? "en" : "fr";
  var T = {
    fr: {
      examples: ["Estonie frontière", "Groenland \"terres rares\"", "\"mer baltique\" AND (munition OR pollution)"],
      sep: " : ",
      opened: function (n) { return "Démonstration : " + n + " onglets ouverts en arrière-plan"; },
      // Un onglet par agence cochée, à la couleur de son dossier (comme dans la popup)
      tabs: [["Actualité", "--c-blue"], ["Actualité", "--c-blue"], ["Actualité", "--c-blue"], ["Reportage & auteurs", "--c-violet"], ["Agrégateurs", "--c-teal"], ["Stock", "--c-green"]]
    },
    en: {
      examples: ["Estonia border", "Greenland \"rare earths\"", "\"Baltic Sea\" AND (munitions OR pollution)"],
      sep: ": ",
      opened: function (n) { return "Demo: " + n + " tabs opened in the background"; },
      tabs: [["News", "--c-blue"], ["News", "--c-blue"], ["News", "--c-blue"], ["Documentary", "--c-violet"], ["Aggregators", "--c-teal"], ["Stock", "--c-green"]]
    }
  }[lang];
  T.empty = T.examples[0]; // champ vidé : le premier exemple revient
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var form = document.getElementById("demo");
  var bar = document.getElementById("tabbar");
  var status = document.getElementById("opened");
  if (!form || !bar) return;
  var input = form.querySelector("input");
  var timers = [];

  // Le titre de l'onglet est la recherche, comme dans le navigateur ;
  // le dossier se lit à la couleur de la pastille (et en toutes lettres pour les lecteurs d'écran).
  function tab(words, folder, color, animate) {
    var el = document.createElement("span");
    el.className = "tab" + (animate ? " opening" : "");
    el.style.setProperty("--fc", "var(" + color + ")");
    var dot = document.createElement("span");
    dot.className = "dot";
    var sr = document.createElement("span");
    sr.className = "sr";
    sr.textContent = folder + T.sep;
    var t = document.createElement("span");
    t.className = "t";
    t.textContent = words;
    el.appendChild(dot);
    el.appendChild(sr);
    el.appendChild(t);
    return el;
  }

  var flip = false;
  function setStatus(n) {
    flip = !flip; // texte légèrement différent à chaque fois : le lecteur d'écran l'annonce de nouveau
    status.textContent = T.opened(n) + (flip ? "" : "\u200b");
    status.style.visibility = "";
  }

  function open(words, animate) {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
    var q = (words || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!q) { q = T.empty; input.value = q; } // champ vide : on remet l'exemple, visiblement
    var keep = bar.querySelector(".current");
    bar.textContent = "";
    bar.appendChild(keep);
    var tabs = T.tabs.map(function (x) { return tab(q, x[0], x[1], animate); });
    if (!animate) { tabs.forEach(function (el) { bar.appendChild(el); }); setStatus(tabs.length); return; }
    // Le bouton reste actif (et garde le focus) : relancer recommence simplement l'ouverture.
    form.setAttribute("aria-busy", "true");
    status.style.visibility = "hidden"; // le nombre s'affiche quand le dernier onglet est ouvert (la ligne garde sa place : pas de saut)
    tabs.forEach(function (el, i) {
      timers.push(setTimeout(function () {
        bar.appendChild(el);
        if (i === tabs.length - 1) { setStatus(tabs.length); form.removeAttribute("aria-busy"); }
      }, 120 + i * 150));
    });
  }

  var phone = window.matchMedia && window.matchMedia("(max-width: 560px)");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    open(input.value, !reduce);
    // Sur téléphone, la barre d'onglets est sous l'écran : on y descend pour voir le résultat.
    if (phone && phone.matches) bar.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  });

  // Démo jouée toute seule tant que personne n'y touche : les exemples se tapent l'un après
  // l'autre, lettre par lettre, le bouton s'enfonce, les onglets s'ouvrent, 5 s de pause, puis on efface et on
  // recommence. Elle ne tourne que visible à l'écran ; elle s'arrête pour de bon dès qu'on
  // touche au champ ou au bouton. Pas d'animation si l'ordinateur la limite.
  var button = form.querySelector("button");
  var live = status.parentElement; // la ligne « 6 onglets ouverts… » (aria-live)
  var auto = !reduce && "IntersectionObserver" in window, playing = false, autoTimers = [];
  function later(fn, ms) { autoTimers.push(setTimeout(fn, ms)); }
  function stopAuto() { autoTimers.forEach(clearTimeout); autoTimers = []; playing = false; }
  var next = 1, word = T.empty; // le champ montre déjà le premier exemple : la boucle commence au deuxième
  function cycle() {
    var i = 0;
    word = T.examples[next];
    next = (next + 1) % T.examples.length;
    playing = true;
    (function erase() { // efface ce qui est dans le champ
      if (input.value) { input.value = input.value.slice(0, -1); later(erase, 35); return; }
      later(function type() { // tape la recherche
        input.value = word.slice(0, ++i);
        if (i < word.length) { later(type, 75 + Math.random() * 60); return; }
        later(function () {
          button.classList.add("pressed");
          later(function () { button.classList.remove("pressed"); open(word, true); }, 160);
          later(cycle, 160 + 120 + T.tabs.length * 150 + 500 + 5000); // onglets ouverts, puis 5 s
        }, 450);
      }, 500);
    })();
  }
  if (auto) {
    live.setAttribute("aria-live", "off"); // la démo automatique ne parle pas toute seule
    var io = new IntersectionObserver(function (entries) {
      if (!auto) return;
      if (entries[0].isIntersecting && !document.hidden) { if (!playing) cycle(); } else stopAuto();
    }, { threshold: 0.5 });
    io.observe(bar);
    document.addEventListener("visibilitychange", function () { if (document.hidden) stopAuto(); });
    var takeOver = function () { // la personne prend la main : fin de la démo automatique
      if (!auto) return;
      auto = false; stopAuto(); io.disconnect();
      button.classList.remove("pressed");
      live.setAttribute("aria-live", "polite");
      if (input.value !== word) { input.value = word; input.select(); } // saisie ou effacement en cours : l'exemple entier, sélectionné (la frappe le remplace)
    };
    form.addEventListener("focusin", takeOver); // champ ou bouton atteint au clavier
    form.addEventListener("pointerdown", takeOver);
  }
})();

// Pied de page : les points du numéro de version dans le rouge des pixels
// (le numéro reste écrit en clair dans la page, pour la mise à jour de version).
document.querySelectorAll("footer .ver").forEach(function (el) {
  var parts = el.textContent.split(".");
  el.textContent = parts[0];
  for (var i = 1; i < parts.length; i++) {
    var dot = document.createElement("span");
    dot.className = "px";
    dot.textContent = ".";
    el.append(dot, parts[i]);
  }
});

// Téléphone : « Recevoir le lien sur mon ordinateur » ouvre la feuille de partage du téléphone
// (mail, messages…) ; sans elle, le lien garde son mail prérempli. Rien n'est envoyé par le site.
document.querySelectorAll(".send-link").forEach(function (a) {
  a.addEventListener("click", function (e) {
    if (!navigator.share) return; // le mail prérempli s'ouvre
    e.preventDefault();
    navigator.share({ title: a.dataset.title, url: a.dataset.url }).catch(function (err) {
      if (err && err.name !== "AbortError") window.location.href = a.href; // partage indisponible : le mail
    });
  });
});
