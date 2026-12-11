// Montage ffmpeg : chaque image garde sa durée réelle d'enregistrement, puis accélération
// (variable SPEED, 1 par défaut), zoom doux éventuel, mise à l'échelle 1920×1080 et encodage H.264.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

function render(S, file) {
  const list = path.join(S.out, 'list.txt');
  const fr = S.frames;
  let txt = '';
  for (let i = 0; i < fr.length; i++) {
    const d = i + 1 < fr.length ? Math.max(0.001, fr[i + 1].t - fr[i].t) : (S.tail || 1.5) * (process.env.SPEED || 1); // dernière image : tenue S.tail s après accélération
    txt += `file '${fr[i].f}'\nduration ${d.toFixed(3)}\n`;
  }
  txt += `file '${fr[fr.length - 1].f}'\n`;
  fs.writeFileSync(list, txt);
  const speed = Number(process.env.SPEED || 1);
  let vf = `setpts=PTS/${speed},scale=1920:1080:flags=lanczos,format=yuv420p`;
  // Zoom doux (S.zooms : moments enregistrés pendant le tournage) : vers le bord droit (le
  // panneau TabulaPix), centré en hauteur sur l'élément visé, montée et descente de 0,7 s.
  const zs = (S.zooms || []).filter((z) => z.b).map((z) => ({ a: (z.a - fr[0].t) / speed, b: (z.b - fr[0].t) / speed, y: z.y }));
  if (zs.length) {
    const Z = 1.32, R = 0.7;
    const u = (z) => `clip((it-${z.a.toFixed(2)})/${R},0,1)*clip((${z.b.toFixed(2)}-it)/${R},0,1)`;
    const ease = (z) => `(${u(z)})*(${u(z)})*(3-2*(${u(z)}))`;
    const zexpr = `1+${(Z - 1).toFixed(2)}*(${zs.map(ease).join('+')})`;
    const yexpr = zs.map((z) => `if(between(it,${(z.a - 0.1).toFixed(2)},${(z.b + 0.1).toFixed(2)}),clip(${z.y.toFixed(3)}*ih-ih/zoom/2,0,ih-ih/zoom),0)`).join('+');
    vf = `setpts=PTS/${speed},fps=30,scale=2880:1620:flags=lanczos,zoompan=z='${zexpr}':x='iw-iw/zoom':y='${yexpr}':d=1:s=1920x1080:fps=30,format=yuv420p`;
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', vf, '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', file]);
}
module.exports = { render };
