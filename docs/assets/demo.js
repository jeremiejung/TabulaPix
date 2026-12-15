/* tabulapix.com — démonstration : une recherche, un onglet par agence.
   Tout se passe dans la page : aucune recherche n'est envoyée nulle part. */
(function () {
  "use strict";
  var lang = document.documentElement.lang === "en" ? "en" : "fr";
  var T = {
    fr: {
      examples: ["Estonie frontière", "Groenland \"terres rares\"", "\"mer baltique\" AND (munition OR pollution)", "G20 sommet", "France campagne présidentielle"],
      sep: " : ",
      opened: function (n) { return n ? "Démonstration : " + n + (n > 1 ? " onglets ouverts" : " onglet ouvert") + " en arrière-plan" : "Démonstration : aucune agence cochée"; },
      tabsLabel: function (n) { return "· " + n + (n > 1 ? " onglets" : " onglet"); },
      count: function (n, t) { return n + (n > 1 ? " agences cochées sur " : " agence cochée sur ") + t; }
    },
    en: {
      examples: ["Estonia border", "Greenland \"rare earth\"", "\"Baltic Sea\" AND (munitions OR pollution)", "G20 summit", "France presidential campaign"],
      sep: ": ",
      opened: function (n) { return n ? "Demo: " + n + (n === 1 ? " tab" : " tabs") + " opened in the background" : "Demo: no agency ticked"; },
      tabsLabel: function (n) { return "· " + n + (n === 1 ? " tab" : " tabs"); },
      count: function (n, t) { return n + " of " + t + (t === 1 ? " agency" : " agencies") + " ticked"; }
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
  var shown = T.empty; // la recherche que montrent les onglets (null : aucun onglet)

  // Les dossiers de la démo : chacun se coche ou se décoche d'un clic, comme dans l'extension
  // (coché en partie ou pas du tout : toutes ses agences ; coché en entier : aucune). Le compteur
  // et le nombre d'onglets du bouton suivent ; les onglets s'ouvrent à la recherche suivante.
  var label = form.querySelector("button span");
  var folders = [].map.call(document.querySelectorAll(".folders li"), function (li) {
    var count = li.querySelector(".count");
    var nums = count.querySelector("[aria-hidden]").textContent.split("/");
    var f = { li: li, count: count, name: li.firstChild.textContent.trim(), color: (li.getAttribute("style").match(/--c-[a-z]+/) || ["--c-gray"])[0], on: +nums[0], total: +nums[1] };
    var b = document.createElement("button");
    b.type = "button";
    while (li.firstChild) b.appendChild(li.firstChild);
    li.appendChild(b);
    f.button = b;
    return f;
  });
  function tabList() {
    var list = [];
    folders.forEach(function (f) { for (var i = 0; i < f.on; i++) list.push([f.name, f.color]); });
    return list;
  }
  function paint(f) {
    var text = T.count(f.on, f.total);
    f.li.classList.toggle("off", !f.on);
    f.count.title = text;
    f.count.querySelector(".sr").textContent = text;
    f.count.querySelector("[aria-hidden]").textContent = f.on + "/" + f.total;
    f.button.setAttribute("aria-pressed", f.on === f.total ? "true" : f.on ? "mixed" : "false");
  }
  folders.forEach(function (f) {
    paint(f);
    f.button.addEventListener("click", function () {
      f.on = f.on === f.total ? 0 : f.total;
      paint(f);
      if (label) label.textContent = T.tabsLabel(tabList().length);
    });
  });

  // Le titre de l'onglet est la recherche, comme dans le navigateur ; chaque onglet a sa petite
  // icône (une forme abstraite, jamais le logo d'une agence) dans la couleur de son dossier, qui
  // se lit aussi en toutes lettres pour les lecteurs d'écran.
  function tab(words, folder, color, animate, shape) {
    var el = document.createElement("span");
    el.className = "tab" + (animate ? " opening" : "");
    el.style.setProperty("--fc", "var(" + color + ")");
    var dot = document.createElement("span");
    dot.className = "fav";
    dot.setAttribute("data-s", shape);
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
    shown = q;
    bar.parentElement.classList.remove("idle");
    var list = tabList();
    bar.style.setProperty("--n", Math.max(6, list.length)); // onglets plus étroits quand il y en a beaucoup, comme dans Chrome
    var tabs = list.map(function (x, i) { return tab(q, x[0], x[1], animate, i % 6 + 1); });
    if (!animate || !tabs.length) { tabs.forEach(function (el) { bar.appendChild(el); }); setStatus(tabs.length); return; }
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

  // Démo jouée toute seule tant que personne n'y touche : les exemples se tapent dans un ordre
  // au hasard, lettre par lettre, le bouton s'enfonce, les onglets s'ouvrent, 5 s de pause, puis on efface et on
  // recommence (les onglets restent jusqu'à la recherche suivante : la barre n'est jamais vide). Elle ne tourne que visible à l'écran ; elle s'arrête pour de bon dès qu'on
  // touche au champ ou au bouton. Pas d'animation si l'ordinateur la limite.
  var button = form.querySelector("button");
  var live = status.parentElement; // la ligne « 6 onglets ouverts… » (aria-live)
  var auto = !reduce && "IntersectionObserver" in window, playing = false, autoTimers = [];
  function later(fn, ms) { autoTimers.push(setTimeout(fn, ms)); }
  function stopAuto() { autoTimers.forEach(clearTimeout); autoTimers = []; playing = false; }
  // Ordre au hasard : chaque exemple revient une fois que tous les autres sont passés, jamais
  // deux fois de suite (d'un tirage au suivant non plus).
  var first = true, bag = [], prev = null, word = T.empty;
  function nextExample() {
    if (!bag.length) {
      bag = T.examples.slice();
      for (var k = bag.length - 1; k > 0; k--) { var r = Math.floor(Math.random() * (k + 1)), x = bag[k]; bag[k] = bag[r]; bag[r] = x; }
      if (bag.length > 1 && bag[0] === prev) bag.push(bag.shift());
    }
    return (prev = bag.shift());
  }
  function clearTabs() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
    var keep = bar.querySelector(".current");
    bar.textContent = "";
    bar.appendChild(keep);
    status.style.visibility = "hidden"; // la ligne garde sa place : pas de saut
    bar.parentElement.classList.add("idle"); // barre au repos : pas de cadre blanc vide
    shown = null;
  }
  function cycle() {
    var i = 0;
    word = nextExample();
    playing = true;
    (function erase() { // efface ce qui est dans le champ
      if (input.value) { input.value = input.value.slice(0, -1); later(erase, 35); return; }
      later(function type() { // tape la recherche
        input.value = word.slice(0, ++i);
        if (i < word.length) { later(type, 75 + Math.random() * 60); return; }
        later(function () {
          button.classList.add("pressed");
          later(function () { button.classList.remove("pressed"); open(word, true); }, 160);
          later(cycle, 160 + 120 + tabList().length * 150 + 500 + 5000); // onglets ouverts, puis 5 s
        }, 450);
      }, 500);
    })();
  }
  if (auto) {
    // La page arrive avec l'exemple déjà écrit et ses onglets (sans JavaScript ou sans animation,
    // elle reste ainsi) ; en lecture automatique, on part d'un champ vide : le premier exemple se tape aussi.
    input.value = "";
    clearTabs();
    live.setAttribute("aria-live", "off"); // la démo automatique ne parle pas toute seule
    var io = new IntersectionObserver(function (entries) {
      if (!auto) return;
      if (entries[0].isIntersecting && !document.hidden) {
        if (!playing) { playing = true; if (first) { first = false; later(cycle, 300); } else cycle(); } // à l'arrivée : un court temps avant la première frappe
      } else stopAuto();
    }, { threshold: 0.5 });
    io.observe(form); // la fenêtre de démo : sur téléphone, la barre d'onglets est plus bas, hors de l'écran
    document.addEventListener("visibilitychange", function () { if (document.hidden) stopAuto(); });
    var takeOver = function () { // la personne prend la main : fin de la démo automatique
      if (!auto) return;
      auto = false; stopAuto(); io.disconnect();
      button.classList.remove("pressed");
      if (input.value !== word) { input.value = word; input.select(); } // saisie ou effacement en cours : l'exemple entier, sélectionné (la frappe le remplace)
      if (shown !== word) open(word, false); // les onglets rattrapent le champ (avant que la ligne d'état ne parle)
      live.setAttribute("aria-live", "polite");
    };
    form.addEventListener("focusin", takeOver); // champ ou bouton atteint au clavier
    form.addEventListener("pointerdown", takeOver);
    document.querySelector(".folders").addEventListener("focusin", takeOver); // un dossier coché ou décoché
    document.querySelector(".folders").addEventListener("pointerdown", takeOver);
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
