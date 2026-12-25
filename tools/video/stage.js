// Mise en scène : faux navigateur (browser.js), infobulles près des actions, curseur,
// défilement doux, enregistrement CDP 1920×1080 (fenêtre 1280×720 à 1,5×), montage ffmpeg.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { buildBrowser } = require('./browser.js');
const { artSVG } = require('./art.js');
const { render, renderPhone } = require('./montage.js');
const EXT = path.resolve(__dirname, '../../extension');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Horloge du tournage : le temps passé hors caméra (S.cut) est retiré, la vidéo enchaîne sans arrêt sur image.
const now = (S) => Date.now() / 1000 - (S.shift || 0);
// Faux navigateur injecté dans la page de l'extension (popup.html, ou une page en onglet comme carnet.html).
async function inject(p, T) { await p.evaluate(`window.artSVG = ${artSVG.toString()}; (${buildBrowser.toString()})(${JSON.stringify(T)})`); }

async function launch({ lang, storage = {}, out, T, prep, viewport = { width: 1280, height: 720 } }) {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, colorScheme: T.dark ? 'dark' : 'light', viewport, args: ['--force-device-scale-factor=1.5', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate((s) => chrome.storage.local.set(s), { lang, tabGroupsOffer: 'done', ...storage });
  if (prep) await sw.evaluate(prep);
  if (prep) await new Promise((r) => setTimeout(r, 200));
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  await inject(p, T);
  await sleep(300);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const cdp = await ctx.newCDPSession(p);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const f = path.join(out, `f${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(f, Buffer.from(data, 'base64'));
    frames.push({ f, t: metadata.timestamp - (S.shift || 0) });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  const S = { ctx, sw, id, p, frames, out, lang, cam: [], sections: [], zoomOn: false, pendingOff: null, phone: [] };
  S.start = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080 });
  S.stop = () => cdp.send('Page.stopScreencast');
  // Coupe : la caméra s'arrête pendant fn (changement de page, préparation), puis reprend ; le temps coupé ne compte pas.
  S.cut = async (fn) => { await S.stop(); await sleep(150); const a = Date.now() / 1000; await fn(); S.shift = (S.shift || 0) + Date.now() / 1000 - a; await S.start(); await sleep(200); };
  return S;
}

// Rend visible dans la colonne (défilement doux) puis donne le rectangle à l'écran.
async function rect(S, sel) {
  const r0 = await S.p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, inBody: document.body.contains(e) }; }, sel);
  if (!r0) throw new Error('introuvable : ' + sel);
  if (S.tabPage) { // page en onglet (carnet) : la colonne qui défile amène l'élément juste sous son en-tête collant
    const moved = await S.p.evaluate((sel) => {
      const e = document.querySelector(sel); if (e.closest('dialog, #fb-perm, #fb-tabs, #fb-bar')) return false;
      let sc = e.parentElement; while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      if (!sc || (sc === document.body && !document.documentElement.classList.contains('fb-narrow'))) return false; // fenêtre étroite : la page (body) défile d'un bloc
      const r = e.getBoundingClientRect(), c = sc.getBoundingClientRect(), top = c.top + (sc.querySelector('.pix-sticky') ? sc.querySelector('.pix-sticky').offsetHeight : 0);
      if (r.top >= top + 4 && r.bottom <= c.bottom - 4) return false;
      sc.scrollTo({ top: sc.scrollTop + r.top - top - 12, behavior: 'smooth' }); window.__fbSc = sc; return true;
    }, sel);
    if (moved) { let last = -1; for (let i = 0; i < 40; i++) { await sleep(120); const y = await S.p.evaluate(() => window.__fbSc.scrollTop); if (y === last) break; last = y; } await sleep(150); }
  } else if (r0.inBody && (r0.y < 205 || r0.y + r0.h > 700)) {
    // défilement doux ; tout en haut plutôt qu'à moitié (l'en-tête collant mordrait sur la liste)
    await S.p.evaluate((sel) => { const e = document.querySelector(sel), b = document.body, r = e.getBoundingClientRect(); let top = b.scrollTop + r.top - 330; if (top < 240) top = 0; b.scrollTo({ top, behavior: 'smooth' }); }, sel);
    // attendre la fin du défilement doux (position stable)
    let last = -1;
    for (let i = 0; i < 40; i++) { await sleep(120); const y = await S.p.evaluate(() => document.body.scrollTop); if (y === last) break; last = y; }
    await sleep(150);
  }
  return S.p.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
}
async function point(S, sel, { dx = 0.5, dy = 0.5 } = {}) {
  const r = await rect(S, sel);
  const x = r.x + r.w * dx, y = r.y + r.h * dy;
  await S.p.evaluate(([x, y]) => { const c = document.getElementById('fb-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; }, [x, y]);
  await S.p.mouse.move(x, y, { steps: 5 });
  await sleep(850);
  return r;
}
async function click(S, sel, opts) {
  const r = await point(S, sel, opts);
  await S.p.evaluate(() => { const r = document.querySelector('#fb-cur .r'); r.classList.remove('go'); void r.offsetWidth; r.classList.add('go'); });
  try { await S.p.click(sel, { timeout: 2500, position: undefined }); } // clic réel sur l'élément (fiable)
  catch (_) { await S.p.mouse.click(r.x + r.w * ((opts && opts.dx) ?? 0.5), r.y + r.h * ((opts && opts.dy) ?? 0.5)); }
  await sleep(550);
}
async function type(S, sel, text) { await click(S, sel); await S.p.keyboard.type(text, { delay: 85 }); await sleep(350); }
// Infobulle à côté d'un élément (à droite par défaut), avec cadre de mise en avant.
async function tip(S, sel, c, { place = 'auto', hl = true, scroll = true } = {}) {
  if (sel && scroll) await rect(S, sel); // rend l'élément visible dans la colonne (scroll: false : la page reste où elle est)
  await S.p.evaluate(([sel, c, place, hl]) => {
    const tip = document.getElementById('fb-tip');
    tip.querySelector('.k').textContent = c.k || ''; tip.querySelector('.h').textContent = c.h || ''; tip.querySelector('.t').textContent = c.t || '';
    window.__fbTip = { sel, place, hl };
    if (!sel) { tip.className = 'fb on'; tip.style.left = (944 - tip.offsetWidth) / 2 + 'px'; tip.style.top = '330px'; document.getElementById('fb-hl').style.opacity = 0; }
  }, [sel, c, place, hl]);
  await sleep(500);
  if (S.zoomOn) await camera(S, sel);
  else flushZoomOut(S); // bulle hors d'un passage zoomé : le dé-zoom a bien lieu
  await phoneCam(S, sel);
}
// Version téléphone : à chaque bulle, on note la bulle et l'élément visé (en px CSS) ; le
// montage fait glisser une fenêtre verticale qui garde la bulle entière et le plus possible
// de l'élément.
async function phoneCam(S, sel) {
  const k = await S.p.evaluate((sel) => {
    const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null; };
    const tip = document.getElementById('fb-tip');
    const ban = document.getElementById('fb-banner');
    return { tip: tip && tip.classList.contains('on') ? box(tip) : null, tgt: sel ? box(document.querySelector(sel)) : null, ban: ban && getComputedStyle(ban).opacity > 0.5 ? box(ban) : null, W: innerWidth, H: innerHeight };
  }, sel);
  if (k.tip || k.tgt) S.phone.push({ t: now(S), ...k });
}
async function untip(S) {
  const shown = await S.p.evaluate(() => { const on = document.getElementById('fb-tip').classList.contains('on'); window.__fbTip = null; document.getElementById('fb-tip').classList.remove('on'); document.getElementById('fb-hl').style.opacity = 0; return on; });
  if (shown) await sleep(300); // rien à cacher : pas d'attente (début de vidéo plus vif)
}
async function title(S, c, ms = 5200) {
  flushZoomOut(S);
  const [W, H] = await S.p.evaluate(() => [innerWidth, innerHeight]);
  S.phone.push({ t: now(S), center: true, W, H }); // titre plein écran : fenêtre au centre
  await S.p.evaluate((c) => { const t = document.getElementById('fb-title'); t.querySelector('.k').textContent = c.k; t.querySelector('.h').textContent = c.h; t.querySelector('.t').textContent = c.t; t.classList.add('on'); }, c);
  await sleep(ms);
  await S.p.evaluate(() => document.getElementById('fb-title').classList.remove('on'));
  await sleep(600);
}
const read = (c) => 1700 + ((c.h || '').length + (c.t || '').length) * 50; // ×1,2 au montage
// Bandeau de titre d'étape (en bas à gauche) : l'action continue pendant qu'il s'affiche.
async function banner(S, c, ms = 3000) {
  await S.p.evaluate(([c, ms]) => {
    const b = document.getElementById('fb-banner');
    b.querySelector('.h').textContent = c.h; b.querySelector('.t').textContent = c.t || '';
    b.classList.add('on'); clearTimeout(window.__fbBanner); window.__fbBanner = setTimeout(() => b.classList.remove('on'), ms);
  }, [c, ms]);
  await sleep(900);
}
// Caméra du montage : à chaque bulle (zoom actif), on note le cadre qui contient la bulle et
// l'élément visé ; le montage zoome au plus près (1,35 au plus) en gardant les deux à l'image.
async function camera(S, sel) {
  const box = await S.p.evaluate((sel) => {
    const tip = document.getElementById('fb-tip');
    if (!tip || !tip.classList.contains('on')) return null; // seulement une bulle réellement affichée (jamais l'ancienne, cachée)
    const rs = [tip].concat(sel ? [document.querySelector(sel)] : []).filter(Boolean).map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    if (!rs.length) return null;
    const x0 = Math.min(...rs.map((r) => r.left)), y0 = Math.min(...rs.map((r) => r.top)), y1 = Math.max(...rs.map((r) => r.bottom));
    let x1 = Math.max(...rs.map((r) => r.right));
    const t = sel && document.querySelector(sel);
    if (t && document.body.contains(t)) x1 = Math.max(x1, document.body.getBoundingClientRect().right); // élément du panneau : tout le panneau en largeur
    return { x0, y0, x1, y1, W: innerWidth, H: innerHeight };
  }, sel);
  if (!box) return;
  const m = 70, w = box.x1 - box.x0 + 2 * m, h = box.y1 - box.y0 + 2 * m;
  const z = Math.max(1, Math.min(1.22, box.W / w, box.H / h)); // zoom léger : 1,22 au plus
  const cx = (box.x0 + box.x1) / 2 / box.W, cy = (box.y0 + box.y1) / 2 / box.H;
  // La caméra ne bouge pas si le cadre actuel contient déjà la bulle et son élément (moins de mouvements).
  const last = S.cam[S.cam.length - 1];
  if (last && last.z > 1.001) {
    const vw = box.W / last.z, vh = box.H / last.z;
    const vx = Math.min(Math.max(last.cx * box.W - vw / 2, 0), box.W - vw), vy = Math.min(Math.max(last.cy * box.H - vh / 2, 0), box.H - vh);
    if (box.x0 - 20 >= vx && box.x1 + 20 <= vx + vw && box.y0 - 20 >= vy && box.y1 + 20 <= vy + vh) return;
  }
  S.cam.push({ t: now(S), z, cx, cy });
}
// Fin de zoom différée : si un nouveau passage zoomé suit de près (6 s, sans bulle hors zoom
// entre les deux), la caméra reste zoomée au lieu de dé-zoomer puis re-zoomer.
function flushZoomOut(S) {
  if (S.pendingOff == null) return;
  S.cam.push({ t: S.pendingOff, z: 1, cx: 0.5, cy: 0.5 }); // dé-zoom au moment où le passage s'est terminé
  S.pendingOff = null;
}
async function zoom(S, on) {
  S.zoomOn = on;
  if (on) {
    if (S.pendingOff != null && now(S) - S.pendingOff > 6) flushZoomOut(S);
    S.pendingOff = null;
    await camera(S, null); // cadre sur la bulle affichée, s'il y en a une
  } else S.pendingOff = now(S);
  await sleep(300);
}
// Étapes de la vidéo, pour la barre de progression ajoutée au montage.
function section(S, title) { S.sections.push({ t: now(S), title }); }
// Barre de progression : une image par étape en cours (noms et filets), dessinée dans Chromium
// avec la police du site ; le remplissage du filet de l'étape en cours est fait au montage.
async function bars(S, dark, phone = false) {
  flushZoomOut(S);
  const W = phone ? 1000 : 1760, gap = 16, fr = S.frames, t0 = fr[0].t, speed = Number(process.env.SPEED || 1);
  const T = (fr[fr.length - 1].t - t0) / speed + (S.tail || 1.5);
  const secs = S.sections.map((x, i, a) => ({ title: x.title, a: i ? (x.t - t0) / speed : 0, b: i + 1 < a.length ? (a[i + 1].t - t0) / speed : T }));
  // Largeurs proportionnelles aux durées, avec un minimum pour que chaque nom tienne en entier.
  const page0 = await S.ctx.newPage();
  await page0.setContent(`<style>@font-face{font-family:LF;src:url('file://${path.resolve(__dirname, '../../docs/assets/fonts/libre-franklin.woff2')}')}</style><span id=m style="font:800 22px LF;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap"></span>`);
  const minW = [];
  for (const sec of secs) minW.push(phone ? 24 : await page0.evaluate(async (t) => { await document.fonts.ready; const m = document.getElementById('m'); m.textContent = t; return Math.ceil(m.getBoundingClientRect().width) + 24; }, sec.title));
  await page0.close();
  let ws = secs.map((sec) => (sec.b - sec.a) / T * (W - gap * secs.length));
  for (let k = 0; k < 5; k++) { // on agrandit les trop courtes et on reprend la place sur les autres
    const fixed = ws.map((w, i) => w < minW[i]); const need = ws.reduce((a, w, i) => a + (fixed[i] ? minW[i] - w : 0), 0);
    const free = ws.reduce((a, w, i) => a + (fixed[i] ? 0 : w), 0);
    ws = ws.map((w, i) => (fixed[i] ? minW[i] : w - need * w / free));
  }
  let x = 0;
  secs.forEach((sec, i) => { sec.w = Math.round(ws[i]); sec.x = x; x += sec.w + gap; });
  const C = dark ? { ink: '#ecebe7', ink2: '#c9c8c3', muted: '#8f8e89', hair: '#3a3b3d' } : { ink: '#141414', ink2: '#3d3d3d', muted: '#8a8984', hair: '#cfcdc6' };
  const font = path.resolve(__dirname, '../../docs/assets/fonts/libre-franklin.woff2');
  const H = 46;
  const page = await S.ctx.newPage(); await page.setViewportSize({ width: W, height: H });
  for (let i = 0; i < secs.length; i++) {
    const html = `<style>@font-face{font-family:LF;src:url('file://${font}')} html,body{margin:0;background:transparent}
      .s{position:absolute;top:0;height:46px} .s i{position:absolute;left:0;right:0;top:0;height:4px;background:${C.hair}} .s.d i{background:${C.ink}}
      .s span{position:absolute;left:0;top:13px;font:600 22px/1 LF,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:${C.muted};white-space:nowrap;overflow:hidden;max-width:100%;text-overflow:ellipsis}
      .s.d span{color:${C.ink2}} .s.c span{color:${C.ink};font-weight:800}
      .now{position:absolute;left:0;top:16px;font:800 26px/1 LF,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:${C.ink};white-space:nowrap}
      .now em{font-style:normal;font-weight:600;color:${C.muted}}</style>` +
      (phone // téléphone : les filets seuls, et le nom de l'étape en cours en dessous
        ? secs.map((sec, j) => `<div class="s ${j < i ? 'd' : ''}" style="left:${sec.x}px;width:${sec.w}px"><i></i></div>`).join('') + `<div class="now"><em>${i + 1}/${secs.length}</em> ${secs[i].title.replace(/</g, '&lt;')}</div>`
        : secs.map((sec, j) => `<div class="s ${j < i ? 'd' : j === i ? 'c' : ''}" style="left:${sec.x}px;width:${sec.w}px"><i></i><span>${sec.title.replace(/</g, '&lt;')}</span></div>`).join(''));
    const f = path.join(S.out, `bar${phone ? '-phone' : ''}-${i}.html`); fs.writeFileSync(f, html);
    await page.goto('file://' + f); await page.evaluate(() => document.fonts.ready); await sleep(150);
    const sec_png = path.join(S.out, `bar${phone ? '-phone' : ''}-${i}.png`); await page.screenshot({ path: sec_png, omitBackground: true, scale: 'css' }); // 1 px CSS = 1 px de vidéo (le contexte est à 1,5×)
    secs[i].png = sec_png;
  }
  await page.close();
  const bar = { secs: secs.map((x) => ({ ...x })), T, W, dark, ink: C.ink };
  if (phone) S.barPhone = bar; else S.bar = bar;
}
// Repère un élément choisi par une fonction. Lignes d'agence et dossiers : par leur identifiant
// (stable quand la liste est redessinée) ; sinon par un attribut data-tp.
async function mark(S, name, fn) {
  return S.p.evaluate(([name, src]) => {
    document.querySelectorAll(`[data-tp="${name}"]`).forEach((e) => e.removeAttribute('data-tp'));
    const el = (0, eval)(src)(); if (!el) throw new Error('rien pour ' + name);
    const li = el.closest('li.agency, li.group');
    const base = li && li.classList.contains('agency') && li.dataset.id ? `li.agency[data-id="${li.dataset.id}"]` : li && li.dataset.folder != null ? `li.group[data-folder="${li.dataset.folder}"]` : null;
    if (base && el === li) return base;
    if (base && el.classList.contains('group-head')) return `${base} > .group-head`;
    if (base && el.classList.length) { const cls = '.' + [...el.classList].join('.'); if (document.querySelectorAll(`${base} ${cls}`).length === 1) return `${base} ${cls}`; }
    el.setAttribute('data-tp', name); return `[data-tp="${name}"]`;
  }, [name, fn.toString()]);
}
// Menu déroulant visible : la liste s'ouvre sous le champ, le curseur choisit l'option.
async function choose(S, sel, value) { // pas de clic réel : la liste native bloquerait la souris (échelle forcée)
  await point(S, sel);
  await S.p.evaluate(() => { const r = document.querySelector('#fb-cur .r'); r.classList.remove('go'); void r.offsetWidth; r.classList.add('go'); });
  await S.p.focus(sel); await sleep(550);
  const opt = await S.p.evaluate(([sel, value]) => {
    const s = document.querySelector(sel), r = s.getBoundingClientRect();
    const d = document.createElement('div'); d.id = 'fb-drop';
    [...s.options].forEach((o) => { const x = document.createElement('div'); x.textContent = o.textContent; if (o.selected) x.className = 'cur'; x.dataset.v = o.value; d.append(x); });
    Object.assign(d.style, { left: r.left + 'px', top: r.bottom + 2 + 'px', minWidth: r.width + 'px' }); document.documentElement.append(d);
    const t = d.querySelector(`[data-v="${value}"]`); t.classList.add('fb-target'); return true;
  }, [sel, value]);
  await sleep(500);
  await point(S, '#fb-drop .fb-target');
  await S.p.evaluate(() => { document.querySelectorAll('#fb-drop div').forEach((x) => x.classList.toggle('on', x.classList.contains('fb-target'))); });
  await sleep(350);
  await S.p.evaluate(() => { const r = document.querySelector('#fb-cur .r'); r.classList.remove('go'); void r.offsetWidth; r.classList.add('go'); document.getElementById('fb-drop').remove(); });
  await S.p.selectOption(sel, value); await sleep(400);
}
// Glisser-déposer : vrai glisser à la souris (Chromium envoie dragstart / dragover / drop /
// dragend à la liste), pendant que le faux curseur et une étiquette au nom de l'agence suivent.
async function drag(S, from, to, { dy = 0.5 } = {}) {
  await rect(S, to);
  const a = await point(S, from);
  const b = await S.p.evaluate((to) => { const r = document.querySelector(to).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, to);
  const [x0, y0, x1, y1] = [a.x + a.w / 2, a.y + a.h / 2, b.x + b.w * 0.35, b.y + b.h * dy];
  await S.p.evaluate(([from, x0, y0]) => {
    const li = document.querySelector(from).closest('li.agency');
    const name = (li.querySelector('input.aname-input') || {}).value || li.textContent.trim();
    const g = document.createElement('div'); g.id = 'fb-ghost'; g.textContent = name;
    Object.assign(g.style, { position: 'fixed', left: x0 - 150 + 'px', top: y0 - 13 + 'px', width: '160px', padding: '5px 10px', font: '13px Inter, system-ui, sans-serif', background: '#fff', border: '1px solid #C7CACF', borderRadius: '6px', boxShadow: '0 6px 18px rgba(0,0,0,.22)', zIndex: 98, pointerEvents: 'none', opacity: 0, transition: 'opacity .2s', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
    document.documentElement.append(g); requestAnimationFrame(() => { g.style.opacity = 0.95; });
    document.getElementById('fb-cur').style.transition = 'none';
  }, [from, x0, y0]);
  await S.p.mouse.move(x0, y0); await S.p.mouse.down(); await sleep(300);
  const N = 40;
  for (let i = 1; i <= N; i++) {
    const k = i / N, e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const x = x0 + (x1 - x0) * e, y = y0 + (y1 - y0) * e;
    await S.p.mouse.move(x, y);
    await S.p.evaluate(([x, y, dx, dy]) => { const c = document.getElementById('fb-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; document.getElementById('fb-ghost').style.transform = `translate(${dx}px, ${dy}px)`; }, [x, y, x - x0, y - y0]);
    await sleep(18);
  }
  await sleep(450);
  await S.p.mouse.up();
  await S.p.evaluate(() => { document.getElementById('fb-ghost').remove(); document.getElementById('fb-cur').style.transition = ''; });
  await sleep(700);
}
module.exports = { inject, now, renderPhone, banner, zoom, section, bars, drag, choose, launch, rect, point, click, type, tip, untip, title, read, mark, sleep, render };
