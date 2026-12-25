// Montage ffmpeg : chaque image garde sa durée réelle d'enregistrement, puis accélération
// (variable SPEED, 1 par défaut), caméra (zoom doux qui suit les bulles), image du navigateur
// posée sur le papier du site, barre de progression des étapes, encodage H.264 1920×1080.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
// Encodage léger : CRF 30, texte aussi net qu'à CRF 20 sur les images extraites (clair et sombre, bureau et téléphone),
// fichiers environ deux fois plus légers. Variable CRF pour un essai.
const CRF = String(process.env.CRF || 30);

// Valeur qui passe d'une image-clé à la suivante en 1,5 s (courbe très douce), au temps « it ».
const ramp = (keys, field, v0, R = 1.5, tv = 'it') => { // transitions lentes (1,5 s), courbe très douce
  let e = v0.toFixed(4), prev = v0;
  for (const k of keys) {
    const d = k[field] - prev; prev = k[field];
    if (Math.abs(d) < 1e-4) continue;
    const u = `clip((${tv}-${k.at.toFixed(2)})/${R},0,1)`;
    e += `+(${d.toFixed(4)})*(${u})*(${u})*(${u})*((${u})*(6*(${u})-15)+10)`; // 6u⁵ − 15u⁴ + 10u³
  }
  return e;
};

// Liste ffconcat des images avec leurs durées réelles (la dernière tenue S.tail s après accélération).
function writeList(S) {
  const list = path.join(S.out, 'list.txt'), fr = S.frames, speed = Number(process.env.SPEED || 1);
  let txt = '';
  for (let i = 0; i < fr.length; i++) {
    const d = i + 1 < fr.length ? Math.max(0.001, fr[i + 1].t - fr[i].t) : (S.tail || 1.5) * speed;
    txt += `file '${fr[i].f}'\nduration ${d.toFixed(3)}\n`;
  }
  txt += `file '${fr[fr.length - 1].f}'\n`;
  fs.writeFileSync(list, txt);
  return list;
}
function render(S, file) {
  const list = writeList(S);
  const fr = S.frames, speed = Number(process.env.SPEED || 1);

  const bar = S.bar, dark = bar ? bar.dark : false, framed = !!bar; // sans étapes (promo) : image plein cadre
  const PAPER = dark ? '0x141516' : '0xf6f5f1', HAIR = dark ? '0x3a3b3d' : '0xcfcdc6';
  // Caméra : images-clés (temps de sortie), au repos z = 1 centré.
  // Pour chaque image-clé : bord gauche et bord haut du cadre (fractions de l'image). On fait
  // glisser ces bords, et non le centre : le cadre va toujours dans le même sens, sans aller-retour.
  const keys = (S.cam || []).map((k) => ({ ...k, at: (k.t - fr[0].t) / speed,
    lx: Math.min(Math.max(k.cx - 0.5 / k.z, 0), 1 - 1 / k.z), ly: Math.min(Math.max(k.cy - 0.5 / k.z, 0), 1 - 1 / k.z) })).sort((a, b) => a.at - b.at);
  if (process.env.CAMLOG) console.log(JSON.stringify(keys.map((k) => ({ at: +k.at.toFixed(2), z: +k.z.toFixed(3), lx: +k.lx.toFixed(3), ly: +k.ly.toFixed(3) }))));
  let content;
  if (keys.some((k) => k.z > 1.001)) {
    const Z = ramp(keys, 'z', 1), LX = ramp(keys, 'lx', 0), LY = ramp(keys, 'ly', 0);
    content = `fps=30,scale=2880:1620:flags=lanczos,zoompan=z='${Z}':x='clip((${LX})*iw,0,iw-iw/zoom)':y='clip((${LY})*ih,0,ih-ih/zoom)':d=1:s=${framed ? '1760x990' : '1920x1080'}:fps=30`;
  } else content = `fps=30,scale=${framed ? '1760:990' : '1920:1080'}:flags=lanczos`;
  let g = `[0:v]setpts=PTS/${speed},${content}` + (framed ? `,pad=1920:1080:80:18:color=${PAPER},drawbox=x=79:y=17:w=1762:h=992:color=${HAIR}:t=1` : '');
  const inputs = ['-f', 'concat', '-safe', '0', '-i', list];
  if (bar) {
    g += '[b0]';
    bar.secs.forEach((sec, i) => {
      inputs.push('-i', sec.png);
      const end = i + 1 < bar.secs.length ? sec.b.toFixed(2) : '99999';
      g += `;[b${i}][${i + 1}:v]overlay=80:1026:enable='between(t,${sec.a.toFixed(2)},${end})'[b${i + 1}]`;
    });
    // Remplissage du filet de l'étape en cours, au rythme de la vidéo : une bande d'encre glisse
    // de gauche à droite sous le filet (elle passe sur l'étape précédente, déjà à l'encre), puis
    // des caches couleur papier masquent la marge gauche et les espaces entre étapes.
    let n = bar.secs.length + 1, last = `b${bar.secs.length}`;
    bar.secs.forEach((sec, i) => {
      inputs.push('-f', 'lavfi', '-i', `color=c=0x${bar.ink.slice(1)}:s=${sec.w}x4:r=30`);
      const p = `clip((t-${sec.a.toFixed(2)})/${Math.max(0.1, sec.b - sec.a).toFixed(2)},0,1)`;
      g += `;[${last}][${n}:v]overlay=x='${80 + sec.x - sec.w}+${sec.w}*${p}':y=1026:shortest=1:enable='gte(t,${sec.a.toFixed(2)})'[f${i}]`;
      last = `f${i}`; n++;
    });
    const masks = [`drawbox=x=0:y=1026:w=80:h=4:color=${PAPER}:t=fill`].concat(bar.secs.slice(0, -1).map((sec) => `drawbox=x=${80 + sec.x + sec.w}:y=1026:w=${16}:h=4:color=${PAPER}:t=fill`));
    g += `;[${last}]${masks.join(',')},format=yuv420p[v]`;
  } else g += ',format=yuv420p[v]';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', g, '-map', '[v]', '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', CRF, '-movflags', '+faststart', file]);
}
// Version téléphone (4:5, 1080×1350) : fenêtre de 600×720 px CSS qui glisse pour garder la
// bulle entière et le plus possible de l'élément visé, agrandie ×1,2 ; barre compacte dessous.
function renderPhone(S, file) {
  const fr = S.frames, speed = Number(process.env.SPEED || 1), list = writeList(S);
  const Wc = 600, Hc = 720; // fenêtre en px CSS : la bulle (240 px) et le panneau (336 px) côte à côte, toute la hauteur
  const fw = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width', '-of', 'csv=p=0', fr[0].f]).toString().trim());
  const k = fw / ((S.phone[0] && S.phone[0].W) || 1280); // px d'image par px CSS (le screencast ignore deviceScaleFactor : 1)
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const keys = (S.phone || []).map((p) => {
    let x0, y0;
    if (p.center) { x0 = (p.W - Wc) / 2; y0 = (p.H - Hc) / 2; } else {
      const b = p.tip || p.ban || p.tgt, all = [p.tip, p.ban, p.tgt].filter(Boolean);
      const ux0 = Math.min(...all.map((r) => r.x0)), ux1 = Math.max(...all.map((r) => r.x1)), uy0 = Math.min(...all.map((r) => r.y0)), uy1 = Math.max(...all.map((r) => r.y1));
      x0 = ux1 - ux0 + 24 <= Wc ? clamp(p.W - Wc, ux1 + 12 - Wc, ux0 - 12) // tout tient : calé à droite, le panneau entier
        : clamp((ux0 + ux1) / 2 - Wc / 2, b.x1 + 12 - Wc, b.x0 - 12); // sinon la bulle entière d’abord
      y0 = clamp((uy0 + uy1) / 2 - Hc / 2, b.y1 + 16 - Hc, b.y0 - 16);
    }
    return { at: (p.t - fr[0].t) / speed, x: clamp(x0, 0, p.W - Wc) * k, y: clamp(y0, 0, p.H - Hc) * k };
  }).sort((a, b) => a.at - b.at);
  const x0 = keys.length ? keys[0].x : ((S.phone[0] && S.phone[0].W || 1280) - Wc) * k, y0 = keys.length ? keys[0].y : 0;
  const X = ramp(keys, 'x', x0, 1.5, 't'), Y = ramp(keys, 'y', y0, 1.5, 't');
  const bar = S.barPhone, dark = bar ? bar.dark : false, PAPER = dark ? '0x141516' : '0xf6f5f1';
  let g = `[0:v]setpts=PTS/${speed},fps=30,crop=w=${Wc * k}:h=${Hc * k}:x='${X}':y='${Y}',scale=1080:1296:flags=lanczos,pad=1080:1350:0:0:color=${PAPER}`;
  const inputs = ['-f', 'concat', '-safe', '0', '-i', list];
  if (bar) {
    g += '[b0]';
    bar.secs.forEach((sec, i) => {
      inputs.push('-i', sec.png);
      const end = i + 1 < bar.secs.length ? sec.b.toFixed(2) : '99999';
      g += `;[b${i}][${i + 1}:v]overlay=40:1304:enable='between(t,${sec.a.toFixed(2)},${end})'[b${i + 1}]`;
    });
    let n = bar.secs.length + 1, last = `b${bar.secs.length}`;
    bar.secs.forEach((sec, i) => {
      inputs.push('-f', 'lavfi', '-i', `color=c=0x${bar.ink.slice(1)}:s=${sec.w}x4:r=30`);
      const p = `clip((t-${sec.a.toFixed(2)})/${Math.max(0.1, sec.b - sec.a).toFixed(2)},0,1)`;
      g += `;[${last}][${n}:v]overlay=x='${40 + sec.x - sec.w}+${sec.w}*${p}':y=1304:shortest=1:enable='gte(t,${sec.a.toFixed(2)})'[f${i}]`;
      last = `f${i}`; n++;
    });
    const masks = [`drawbox=x=0:y=1304:w=40:h=4:color=${PAPER}:t=fill`].concat(bar.secs.slice(0, -1).map((sec) => `drawbox=x=${40 + sec.x + sec.w}:y=1304:w=16:h=4:color=${PAPER}:t=fill`));
    g += `;[${last}]${masks.join(',')},format=yuv420p[v]`;
  } else g += ',format=yuv420p[v]';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', g, '-map', '[v]', '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', CRF, '-movflags', '+faststart', file]);
}
module.exports = { render, renderPhone };
