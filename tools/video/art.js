// Petites scènes stylisées (SVG) pour les vignettes des faux sites : paysages, ville,
// frontière, foule, portrait, mer… en camaïeu doux, une teinte par site, tirées d'une graine.
function artSVG(seed, site) {
  let s = seed >>> 0; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pick = (a) => a[Math.floor(r() * a.length)];
  // Camaïeux doux, peu saturés : une teinte par site (graine « site »), déclinée en valeurs.
  const PALS = [
    ['#EFE8DC', '#E1D4BE', '#C8B597', '#857257', '#A99070'], // sable
    ['#E8ECE3', '#D2DBC9', '#A8B79A', '#5D6C53', '#879877'], // sauge
    ['#E6E9EE', '#CCD2DB', '#9CA7B7', '#55606E', '#7B8799'], // ardoise
    ['#E4EBF0', '#C8D7E1', '#92AEC1', '#4D6374', '#7995A9'], // bleu gris
    ['#F0E6E3', '#E1CCC6', '#C2A299', '#7B5D56', '#A68178'], // terre rosée
    ['#F0E9D7', '#E2D3AD', '#C6AC70', '#7C683D', '#AE914F'], // ocre
  ];
  const pal = site == null ? pick(PALS) : PALS[(site >>> 0) % PALS.length];
  const [sky, light, mid, dark, accent] = pal;
  const kind = pick(['hills', 'city', 'border', 'crowd', 'portrait', 'sea']);
  let g = `<rect width="300" height="200" fill="${sky}"/>`;
  const sun = `<circle cx="${60 + r() * 180}" cy="${40 + r() * 30}" r="${14 + r() * 10}" fill="${light}"/>`;
  if (kind === 'hills') {
    g += sun + `<path d="M0 140 Q60 ${80 + r() * 30} 130 130 T300 ${110 + r() * 20} V200 H0Z" fill="${mid}"/><path d="M0 165 Q90 ${130 + r() * 20} 180 160 T300 150 V200 H0Z" fill="${dark}"/>`;
    for (let i = 0; i < 5; i++) { const x = 20 + r() * 260, h = 18 + r() * 14; g += `<path d="M${x} ${168 - h} l7 ${h} h-14z" fill="${accent}"/>`; }
  } else if (kind === 'city') {
    g += sun; let x = 0; while (x < 300) { const w = 22 + r() * 30, h = 50 + r() * 100; g += `<rect x="${x}" y="${200 - h}" width="${w}" height="${h}" fill="${pick([mid, dark, accent])}"/>`;
      for (let y = 210 - h; y < 190; y += 14) for (let wx = x + 5; wx < x + w - 6; wx += 10) if (r() > .45) g += `<rect x="${wx}" y="${y}" width="5" height="7" fill="${light}"/>`; x += w + 2; }
  } else if (kind === 'border') {
    g += `<rect y="120" width="300" height="80" fill="${mid}"/>` + sun;
    for (let x = 6; x < 300; x += 26) g += `<rect x="${x}" y="88" width="4" height="48" fill="${dark}"/>`;
    for (let y = 92; y < 132; y += 9) g += `<path d="M0 ${y} H300" stroke="${dark}" stroke-width="1.4" stroke-dasharray="5 3"/>`;
    const tx = 200 + r() * 40; r(); // mirador : le toit est centré sur la tour
    g += `<rect x="${tx}" y="58" width="26" height="78" fill="${dark}"/><rect x="${tx - 4}" y="52" width="34" height="10" fill="${accent}"/><path d="M${tx - 6} 52 L${tx + 13} 40 L${tx + 32} 52 Z" fill="${dark}"/>`;
  } else if (kind === 'crowd') {
    g += `<rect y="150" width="300" height="50" fill="${mid}"/>`;
    // foule : des personnages ; certains tiennent une pancarte (manche depuis la main, un peu de travers)
    const n = 11; const order = Array.from({ length: n }, (_, i) => i).sort(() => r() - .5);
    const people = order.map((i) => ({ x: 18 + i * (264 / (n - 1)) + (r() - .5) * 10, y: 128 + r() * 26, c: pick([dark, accent, mid]), sign: r() < .38 }));
    people.sort((a, b) => a.y - b.y);
    for (const p of people) {
      if (p.sign) {
        const tilt = (r() - .5) * 22, sw = 38 + r() * 14, top = p.y - 62;
        g += `<g transform="rotate(${tilt.toFixed(1)} ${p.x + 9} ${p.y + 14})"><rect x="${p.x + 8}" y="${top + 18}" width="2.6" height="${p.y + 16 - top - 18}" fill="${dark}"/><rect x="${p.x + 9 - sw / 2}" y="${top}" width="${sw}" height="22" rx="2" fill="${light}" stroke="${dark}" stroke-width="1.2"/><rect x="${p.x + 9 - sw / 2 + 5}" y="${top + 6}" width="${sw - 10}" height="3" fill="${accent}"/><rect x="${p.x + 9 - sw / 2 + 5}" y="${top + 12}" width="${(sw - 10) * .7}" height="3" fill="${accent}"/></g>`;
        g += `<path d="M${p.x + 6} ${p.y + 22} L${p.x + 10} ${p.y + 12}" stroke="${p.c}" stroke-width="5" stroke-linecap="round"/>`;
      }
      g += `<circle cx="${p.x}" cy="${p.y}" r="9" fill="${p.c}"/><rect x="${p.x - 11}" y="${p.y + 9}" width="22" height="40" rx="9" fill="${p.c}"/>`;
    }
  } else if (kind === 'portrait') {
    g += `<rect width="300" height="200" fill="${light}"/><circle cx="150" cy="86" r="38" fill="${mid}"/><path d="M78 200 Q80 132 150 128 Q220 132 222 200Z" fill="${dark}"/><path d="M112 76 Q150 30 188 76 Q170 56 150 58 Q130 56 112 76Z" fill="${dark}"/>`;
  } else {
    g += sun + `<rect y="118" width="300" height="82" fill="${mid}"/>`;
    for (let y = 128; y < 200; y += 12) g += `<path d="M0 ${y} q 18 -6 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0" fill="none" stroke="${light}" stroke-width="2" opacity=".6"/>`;
    // porte-conteneurs : coque, piles de conteneurs colorés, passerelle
    const bx = 40 + r() * 70, L = 190, deck = 120;
    g += `<path d="M${bx} ${deck} H${bx + L} l-14 22 H${bx + 10} Z" fill="${dark}"/><rect x="${bx + 4}" y="${deck + 4}" width="${L - 16}" height="3" fill="${accent}"/>`;
    const cols = [accent, light, mid, dark, sky, accent]; // conteneurs dans le camaïeu du site
    for (let x = bx + 14; x < bx + L - 46; x += 17) { const h = 1 + Math.floor(r() * 3); for (let k = 0; k < h; k++) g += `<rect x="${x}" y="${deck - 10 * (k + 1)}" width="16" height="9.4" fill="${pick(cols)}" stroke="${dark}" stroke-width=".6"/>`; }
    g += `<rect x="${bx + L - 40}" y="${deck - 34}" width="22" height="34" fill="${light}" stroke="${dark}" stroke-width="1"/><rect x="${bx + L - 37}" y="${deck - 30}" width="16" height="4" fill="${dark}"/><rect x="${bx + L - 33}" y="${deck - 46}" width="5" height="12" fill="${dark}"/>`;
  }
  return `<svg viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
module.exports = { artSVG };
