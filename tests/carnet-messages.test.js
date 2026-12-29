// Messages du carnet et avis de la fenêtre « Ce code contient des fiches… » : comme les messages des agences, ils se
// déroulent en arrivant (.unfold), restent 15 s, puis se replient ; sans animation si le système la réduit.
const { check, PNG, launch } = require('./helpers');
const [EXT] = process.argv.slice(2);
const T = { timeout: 15000 };

(async () => {
  const { ctx, sw, id } = await launch(EXT, { viewport: { width: 900, height: 800 } });
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', carnetEnabled: true })));
  const errs = [];
  const state = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return { text: e.textContent, anim: getComputedStyle(e).animationName, cls: e.className, hidden: e.hidden }; }, sel);

  const c = await ctx.newPage(); c.on('pageerror', (e) => errs.push(e.message));
  await c.clock.install();
  await c.goto(`chrome-extension://${id}/carnet.html`); await c.waitForSelector('#lockView:not([hidden])', T);
  await c.evaluate(async () => { await Carnet.create('phrase de test assez longue'); openBook(); });
  // Comme sous « + Sélection » dans la fenêtre : dans l'en-tête collé, sous les pastilles, visible la liste défilée.
  await c.evaluate(async () => { for (let i = 0; i < 12; i++) await Carnet.save({ firstName: 'P', lastName: 'Nom' + i, city: 'Lyon', country: 'FR', lat: 45.76, lon: 4.84 }); people = Carnet.list(); render(); });
  await c.evaluate(() => { const s = document.querySelector('.side'); s.scrollTop = s.scrollHeight; });
  await c.evaluate(() => say('Import terminé : 1 fiche ajoutée', 'ok'));
  await c.waitForFunction(() => document.getElementById('bookMsg').getBoundingClientRect().height > 10, null, T);
  const place = await c.evaluate(() => { const m = document.getElementById('bookMsg'), r = m.getBoundingClientRect(), pills = document.querySelector('.head-pills').getBoundingClientRect();
    return { inTop: document.getElementById('listTop').contains(m), scrolled: document.querySelector('.side').scrollTop > 100, gap: Math.round(r.top - pills.bottom), seen: r.top >= 0 && r.bottom <= innerHeight && m.contains(document.elementFromPoint(r.left + 4, r.top + r.height / 2)) };
  });
  check('message dans l’en-tête collé, 6 px sous les pastilles, visible la liste défilée', place.inTop && place.scrolled && place.gap === 6 && place.seen, JSON.stringify(place));
  let m = await state(c, '#bookMsg');
  check('message de succès : il se déroule', /unfold/.test(m.cls) && m.anim === 'unfold', JSON.stringify(m));
  await c.clock.fastForward(14000);
  check('encore là avant 15 s', (await state(c, '#bookMsg')).text !== '');
  await c.clock.fastForward(2000);
  await c.waitForFunction(() => document.getElementById('bookMsg').textContent === '', null, T);
  check('au bout de 15 s : replié et vidé', (await state(c, '#bookMsg')).text === '');
  await c.emulateMedia({ reducedMotion: 'reduce' });
  await c.evaluate(() => say('Enregistré', 'ok'));
  check('animations réduites : pas d’animation', (await state(c, '#bookMsg')).anim === 'none');
  await c.clock.fastForward(16000);
  check('animations réduites : retiré quand même', (await state(c, '#bookMsg')).text === '');

  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install();
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li', T);
  await p.fill('#q', 'TabulaPix-carnet:1:AAAAAAAAAAAA');
  await p.waitForSelector('#carnetCodeNote:not([hidden])', T);
  check('avis « fiches de photographes » : il se déroule', (await state(p, '#carnetCodeNote')).anim === 'unfold');
  await p.clock.fastForward(16000);
  await p.waitForSelector('#carnetCodeNote', { state: 'hidden', ...T });
  check('avis replié après 15 s', await p.isHidden('#carnetCodeNote'));

  console.log('erreurs', JSON.stringify(errs));
  await ctx.close();
})();
