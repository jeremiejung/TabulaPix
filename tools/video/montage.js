// Montage ffmpeg : chaque image garde sa durée réelle d'enregistrement, puis accélération
// (variable SPEED, 1 par défaut), mise à l'échelle 1920×1080 et encodage H.264.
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
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', `setpts=PTS/${process.env.SPEED || 1},scale=1920:1080:flags=lanczos,format=yuv420p`, '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', file]);
}
module.exports = { render };
