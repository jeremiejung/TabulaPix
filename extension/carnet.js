"use strict";
// Page du carnet de photographes : pour l'instant, la carte seule.

const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

// Crée la carte (Europe, zoom 4) avec les fonds de carte de tileUrl et l'attribution requise.
function initMap(el, tileUrl) {
  const m = L.map(el, { worldCopyJump: true }).setView([50, 10], 4);
  L.tileLayer(tileUrl, { maxZoom: 19, attribution: t("carnet.attribution") }).addTo(m);
  return m;
}

let map;
(async () => {
  await loadLang();
  applyI18n();
  map = initMap(document.getElementById("map"), DEFAULT_TILE_URL);
})();
