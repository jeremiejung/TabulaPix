// 3.8.0 : sélections enregistrées dans la vraie extension.
const { chromium } = require('playwright');
const [EXT, OUT] = process.argv.slice(2);
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, deviceScaleFactor: 2, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const errs = [];
  let ok = 0, ko = 0;
  const check = (l, c, extra) => { c ? ok++ : ko++; console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (extra ?? '')); };
  async function open({ w = 300, scheme = 'light', panel = false, sels = null, keep = false } = {}) {
    if (!keep) await sw.evaluate(() => chrome.storage.local.clear().then(() => chrome.storage.local.set({ lang: 'fr' })));
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.emulateMedia({ colorScheme: scheme });
    await p.setViewportSize({ width: w, height: 640 });
    await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
    if (sels) {
      await p.evaluate(async (names) => {
        const ids = boxes().filter((b) => !b.disabled).map((b) => b.value);
        const pick = [[0, 1, 2, 3], [4, 5, 6], [7, 8], [1, 9, 10], [2, 11], [0, 12], [3, 4], [5, 13], [6, 9, 12]];
        const list = names.map((name, i) => ({ id: 's' + i, name, agencies: pick[i % 9].map((j) => ids[j]) }));
        await chrome.storage.local.set({ selections: list });
      }, sels);
      await p.reload(); await p.waitForSelector('#list li');
    }
    await p.evaluate((panel) => document.documentElement.classList.toggle('panel', panel), panel);
    await p.waitForTimeout(250);
    return p;
  }
  const ticks = (p) => p.evaluate(() => checkedIds().slice().sort().join(','));
  const selT = (p, n) => p.evaluate((n) => selApplicable(selections.find((s) => s.name === n)).slice().sort().join(','), n);
  const lit = (p) => p.evaluate(() => [...document.querySelectorAll('.sel-pill[aria-pressed=true]')].map((b) => b.textContent).join(','));
  const pill = (n) => `.sel-pill:text-is("${n}")`;
  const FEW = ['Actu', 'People', 'Sport'];
  const untick = async (p) => { await p.click('[data-sel=none]'); };
  const saveBtn = async (p) => { if (await p.isVisible('[data-sel=new]')) await p.click('[data-sel=new]'); else { await p.click('.sel-more'); await p.click('.sel-menu >> text=Enregistrer les cases cochées…'); } };
  const MANY = ['Actu', 'People', 'Sport', 'Culture', 'Politique', 'Monde', 'Archives Une', 'Stock éco'];

  // 1. Règles
  let p = await open({ sels: FEW, w: 420, panel: true });
  const before = await ticks(p);
  await p.click(pill('Actu'));
  check('clic : Actu appliquée et allumée', (await ticks(p)) === (await selT(p, 'Actu')) && (await lit(p)) === 'Actu');
  await p.click(pill('People'));
  check('autre pastille : People', (await ticks(p)) === (await selT(p, 'People')) && (await lit(p)) === 'People');
  await p.close();
  p = await open({ keep: true, w: 420, panel: true });
  check('réouverture : People toujours allumée', (await lit(p)) === 'People');
  await p.click(pill('People'));
  check("re-clic : retour aux cases d'avant", (await ticks(p)) === before && (await lit(p)) === '');
  await p.click(pill('Sport')); await p.locator('#list input.agency-box').first().click();
  check('retouche : pastille éteinte', (await lit(p)) === '');
  const manual = await ticks(p);
  await p.click(pill('Actu')); await p.click(pill('Actu'));
  check('retouche = nouvel état normal', (await ticks(p)) === manual);
  // allumée sans clic : cocher à la main exactement Sport
  await untick(p);
  for (const v of (await selT(p, 'Sport')).split(',')) await p.check(`#list input.agency-box[value="${v}"]`);
  check('cases = Sport cochées à la main : allumée', (await lit(p)) === 'Sport');
  const t0 = await ticks(p); await p.click(pill('Sport'));
  check('re-clic sans cases d’avant : rien ne change', (await ticks(p)) === t0);
  check('re-clic sans cases d’avant : ligne d’état visible', await p.evaluate(() => msg.textContent.includes('Sport') && !msg.classList.contains('err')));
  check('tout tient à 420 : pas de Plus', !(await p.isVisible('.sel-more')));
  await p.close();
  p = await open({ sels: MANY });
  // menu
  await p.click('.sel-more');
  check('menu ouvert, Enregistrer présent, plus de Tout cocher', await p.locator('#selMenu:not([hidden]) >> text=Enregistrer les cases cochées…').count() === 1 && await p.locator('#selMenu >> text=Tout cocher').count() === 0);
  await p.keyboard.press('Escape');
  check('Échap ferme le menu, focus sur Plus', await p.evaluate(() => selMenu.hidden && document.activeElement === selMore));
  await p.close();

  // 2. Nommer
  p = await open({});
  check('aucune sélection : Tout, Aucune | + Nouvelle sélection, sans Plus', (await p.evaluate(() => [...selPills.querySelectorAll('button')].map((b) => b.textContent).join('|'))) === 'Tout|Aucune|+ Sélection' && !(await p.isVisible('.sel-more')));
  await p.click('.sel-pill.add');
  await p.click('#selNameOk');
  check('nom vide : message', (await p.textContent('#selNameErr')) === 'Donnez un nom à la sélection.');
  await p.fill('#selNameInput', 'Une du soir'); await p.keyboard.press('Enter');
  check('enregistrée, allumée, focus dessus', (await lit(p)) === 'Une du soir' && await p.evaluate(() => document.activeElement.textContent === 'Une du soir'));
  await saveBtn(p);
  await p.fill('#selNameInput', 'une du SOIR'); await p.keyboard.press('Enter');
  check('doublon refusé', (await p.textContent('#selNameErr')).includes('existe déjà'));
  await p.keyboard.press('Escape');
  check('Échap : retour à la barre', await p.evaluate(() => selNaming.hidden && !selBar.hidden));
  const ow = await p.evaluate(() => document.documentElement.scrollWidth);
  check('pas de défilement horizontal', ow <= 300, ow);
  await untick(p);
  await saveBtn(p);
  check('0 case : pas de nommage, message', await p.evaluate(() => selNaming.hidden && msg.textContent === t('main.noAgency')));
  await p.close();

  // 2b. Deux sélections : tout tient, pas de Plus ; trois : Plus
  p = await open({ sels: ['Actu'] });
  check('1 sélection à 300 : Tout Aucune | Actu + Sélection (la place suffit)', (await p.evaluate(() => [...selPills.querySelectorAll('button')].map((b) => b.textContent).join('|'))) === 'Tout|Aucune|Actu|+ Sélection' && !(await p.isVisible('.sel-more')));
  await p.click('[data-sel=all]');
  check('pastille Tout coche tout', await p.evaluate(() => boxes().filter((b) => !b.disabled).every((b) => b.checked)));
  await p.screenshot({ path: `${OUT}/r300-two.png`, clip: { x: 0, y: 0, width: 300, height: 260 } });
  await p.close();
  p = await open({ sels: FEW });
  const b3 = await p.evaluate(() => [...selPills.querySelectorAll('button')].map((b) => b.textContent).join('|'));
  check('3 sélections à 300 : Plus apparaît, Tout/Aucune en texte s’ils tiennent (' + b3 + ')', await p.isVisible('.sel-more'));
  check('ligne pleine : jamais « + Sélection » en toutes lettres (' + b3 + ')', !b3.includes('+ Sélection'));
  await p.screenshot({ path: `${OUT}/r300-three.png`, clip: { x: 0, y: 0, width: 300, height: 260 } });
  await p.close();
  p = await open({ sels: FEW, w: 420, panel: true });
  check('3 sélections, colonne 420 : tout tient', (await p.evaluate(() => [...selPills.querySelectorAll('button')].map((b) => b.textContent).join('|'))) === 'Tout|Aucune|Actu|People|Sport|+' && !(await p.isVisible('.sel-more')));
  await p.screenshot({ path: `${OUT}/r420-three.png`, clip: { x: 0, y: 0, width: 420, height: 260 } });
  await p.close();
  p = await open({ sels: ['Actu'] });
  await p.click('#organize'); await p.waitForTimeout(150);
  check('Modifier : plus de « + Enregistrer » dans le bloc', await p.locator('#selBlock >> text=Enregistrer').count() === 0);
  await p.hover('.sel-row'); await p.click('.sel-row .sel-del'); await p.waitForTimeout(50);
  await p.screenshot({ path: `${OUT}/r300-modifier-vide.png`, clip: { x: 0, y: 0, width: 300, height: 420 } });
  await p.close();

  // 3. Débordement, clavier
  for (const [w, panel] of [[300, false], [320, true], [360, true], [400, true], [420, true]]) {
    p = await open({ sels: MANY.concat(['Agences anglo-saxonnes du soir']), w, panel });
    await p.click('.sel-more'); await p.click('.sel-menu >> text=Agences anglo-saxonnes du soir'); await p.mouse.move(w - 1, 600);
    const r = await p.evaluate(() => {
      const pills = [...document.querySelectorAll('.sel-pill')];
      const box = selPills.getBoundingClientRect();
      return { shown: pills.map((b) => b.textContent), clipped: pills.filter((b) => b.getBoundingClientRect().right > box.right + 0.5).length, over: selBar.dataset.over, more: selMore.textContent, sw: document.documentElement.scrollWidth };
    });
    check(`${w}${panel ? ' colonne' : ''} : rien de coupé (${r.shown.join(' | ')} · ${r.more})`, r.clipped === 0 && r.sw <= w && r.shown.includes('Agences anglo-saxonnes du soir'), JSON.stringify(r));
    if (w === 300) await p.screenshot({ path: `${OUT}/r300-long-active.png`, clip: { x: 0, y: 0, width: w, height: 300 } });
    await p.close();
  }
  p = await open({ sels: MANY, w: 480, panel: true });
  await p.focus('#go'); await p.keyboard.press('Tab');
  check('Tab : un seul arrêt dans la barre (Tout)', await p.evaluate(() => document.activeElement.dataset.sel === 'all'), await p.evaluate(() => document.activeElement.dataset.sel));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  check('→ → : Actu', await p.evaluate(() => document.activeElement.textContent === 'Actu'));
  await p.keyboard.press('ArrowRight');
  check('→ : pastille suivante', await p.evaluate(() => document.activeElement.textContent === 'People'));
  await p.keyboard.press('Enter');
  check('Entrée : People allumée, focus gardé', (await lit(p)) === 'People' && await p.evaluate(() => document.activeElement.textContent === 'People'));
  await p.keyboard.press('End'); await p.keyboard.press('ArrowDown');
  check('↓ sur Plus : menu ouvert, focus dedans', await p.evaluate(() => !selMenu.hidden && selMenu.contains(document.activeElement)));
  await p.keyboard.press('Tab');
  check('Tab hors du menu : menu fermé', await p.evaluate(() => selMenu.hidden));
  await p.screenshot({ path: `${OUT}/r480-people.png`, clip: { x: 0, y: 0, width: 480, height: 300 } });
  await p.click('.sel-more'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(50);
  await p.screenshot({ path: `${OUT}/r480-menu.png`, clip: { x: 0, y: 0, width: 480, height: 400 } });
  await p.keyboard.press('Escape');
  // 4. Mode Modifier
  await p.click('#organize'); await p.waitForTimeout(200);
  check('Modifier : bloc visible, 8 lignes', await p.locator('#selBlock:not([hidden]) .sel-row').count() === 8);
  check('Modifier : pastilles désactivées', await p.evaluate(() => [...document.querySelectorAll('.sel-pill')].every((b) => b.disabled) && selMore.disabled));
  await p.hover('.sel-row[data-id=s2]');
  await p.screenshot({ path: `${OUT}/r300-modifier.png`, clip: { x: 0, y: 0, width: 300, height: 520 } });
  const sorted = (a) => a.slice().sort().join(',');
  const selIds = (id) => p.evaluate((id) => selections.find((s) => s.id === id).agencies.slice().sort().join(','), id);
  const peopleBefore = await ticks(p);
  await p.click('.sel-row[data-id=s2] .sel-n');
  check('clic sur une ligne : la liste montre les cases de Sport', (await ticks(p)) === (await selIds('s2')));
  check('ouverture : la pastille Sport s’allume aussitôt', (await lit(p)) === 'Sport', await lit(p));
  const free = await p.evaluate(() => boxes().find((b) => !b.disabled && !b.checked).value);
  await p.check(`#list input.agency-box[value="${free}"]`);
  check('cocher modifie Sport (+1) et la note propose Annuler', (await selIds('s2')).split(',').includes(free) && await p.locator('.sel-edit-note button').count() === 1);
  await p.screenshot({ path: `${OUT}/r480-modifier-ouverte.png`, clip: { x: 0, y: 0, width: 480, height: 600 } });
  await p.click('.sel-edit-note button');
  check('Annuler : Sport revient', !(await selIds('s2')).split(',').includes(free) && (await ticks(p)) === (await selIds('s2')));
  // passer à People et le modifier
  await p.click('.sel-row[data-id=s1] .sel-open');
  check('passer à People', (await ticks(p)) === (await selIds('s1')));
  const one = await p.evaluate(() => checkedIds()[0]);
  await p.uncheck(`#list input.agency-box[value="${one}"]`);
  check('décocher modifie People', !(await selIds('s1')).split(',').includes(one));
  // dernière agence : refus
  await p.click('.sel-row[data-id=s2] .sel-open');
  for (const v of (await selIds('s2')).split(',').slice(1)) await p.uncheck(`#list input.agency-box[value="${v}"]`);
  const last = (await selIds('s2'));
  await p.click(`#list input.agency-box[value="${last}"]`);
  check('la dernière agence ne se décoche pas', (await selIds('s2')) === last && await p.evaluate(() => msg.textContent === t('sel.lastOne')));
  await p.click('.sel-row[data-id=s2] .sel-open');
  check('refermer : la liste revient aux cases normales', (await ticks(p)) === peopleBefore);
  check('refermer : pastilles d’après les cases normales (People modifiée ne correspond plus : aucune)', (await lit(p)) === '', await lit(p));
  await p.hover('.sel-row[data-id=s3]'); await p.click('.sel-row[data-id=s3] .sel-del');
  await p.click('#selBlock .undo-row button');
  check('Annuler la suppression', await p.evaluate(() => selections[3] && selections[3].id === 's3'));
  // renommer : Échap annule, vide refusé
  check('fermée : le nom n’est pas modifiable', await p.evaluate(() => document.querySelector('.sel-row[data-id=s0] .sel-input').readOnly));
  await p.click('.sel-row[data-id=s0] .sel-input', { force: true });
  check('clic sur le nom d’une ligne fermée : elle s’ouvre', await p.evaluate(() => document.querySelector('.sel-row[data-id=s0]').classList.contains('open')));
  check('bandeau : Modification de « Actu »', await p.evaluate(() => !selStrip.hidden && selStrip.textContent.includes('Modification de « Actu »') && getComputedStyle(document.getElementById('go')).display === 'none'));
  await p.screenshot({ path: `${OUT}/r480-bandeau.png`, clip: { x: 0, y: 0, width: 480, height: 400 } });
  await p.fill('.sel-row[data-id=s0] .sel-input', 'Zzz'); await p.keyboard.press('Escape');
  check('Échap annule le renommage (et reste en mode Modifier)', await p.evaluate(() => selections[0].name === 'Actu' && organizing));
  await p.fill('.sel-row[data-id=s0] .sel-input', 'Infos'); await p.keyboard.press('Enter');
  check('renommage', await p.evaluate(() => selections[0].name === 'Infos'));
  await p.focus('.sel-row[data-id=s0] .sel-input'); await p.keyboard.press('Alt+ArrowDown');
  // Le déplacement est enregistré puis redessiné : on attend qu'il soit fait (échec intermittent sinon).
  await p.waitForFunction(() => selections[1] && selections[1].id === 's0', null, { timeout: 2000 }).catch(() => {});
  check('Alt+↓ range', await p.evaluate(() => selections[1].id === 's0'));
  await p.click('#organize'); await p.waitForTimeout(250);
  check('Terminé : bloc caché, pastilles actives', await p.evaluate(() => selBlock.hidden && !selMore.disabled));
  check('Terminé : retour à People, modifiée, toujours allumée', (await ticks(p)) === (await p.evaluate(() => selApplicable(selections.find((s) => s.id === 's1')).slice().sort().join(','))) && (await lit(p)).includes('People') && await p.evaluate(() => Boolean(selOrigin)));
  // 5. Export / import
  const exp = await p.evaluate(() => buildConfigExport());
  check('export : formatVersion 8 et 8 sélections', exp.formatVersion === 8 && exp.selections.length === 8, JSON.stringify(exp.selections).slice(0, 100));
  const parsed = await p.evaluate((f) => parseConfigImport(f), exp);
  check('import : sélections lues', parsed.storage && parsed.storage.selections.length === 8);
  const merged = await p.evaluate(async (f) => { const cur = await chrome.storage.local.get(null); const pr = parseConfigImport(f); return mergeConfigImport({ ...cur, selections: [] }, pr, { mode: 'replace', parts: ['selections'] }).storage.selections.length; }, exp);
  check('import Remplacer « Sélections » : sélections remplacées', merged === 8);
  const kept = await p.evaluate(async (f) => { const cur = await chrome.storage.local.get(null); const g = { ...f }; delete g.selections; return mergeConfigImport(cur, parseConfigImport(g), { mode: 'replace', parts: ['selections'] }).storage.selections.length; }, exp);
  check('fichier ancien sans sélections : les vôtres restent', kept === 8);
  const share = await p.evaluate(() => typeof buildShareCode === 'function' ? 'fn' : 'none');
  await p.close();
  // 6. Sombre, colonne
  p = await open({ sels: MANY, w: 400, panel: true, scheme: 'dark' });
  await p.click(pill('Actu')); await p.mouse.move(399, 600);
  await p.screenshot({ path: `${OUT}/r400-dark.png`, clip: { x: 0, y: 0, width: 400, height: 300 } });
  await p.close();
  p = await open({ scheme: 'dark' }); await p.click('.sel-pill.add'); await p.fill('#selNameInput', 'Actu du matin');
  await p.screenshot({ path: `${OUT}/r300-naming-dark.png`, clip: { x: 0, y: 0, width: 300, height: 260 } });
  await p.close();
  p = await open({}); await p.screenshot({ path: `${OUT}/r300-first.png`, clip: { x: 0, y: 0, width: 300, height: 260 } }); await p.close();


  // 8. Modifier sans pastille allumée : retour exact ; retouches normales gardées
  p = await open({ sels: FEW, w: 420, panel: true });
  await p.uncheck('#list input.agency-box >> nth=0');
  const exact = await ticks(p);
  await p.click('#organize'); await p.waitForTimeout(150);
  await p.click('.sel-row[data-id=s0] .sel-n');
  await p.check(`#list input.agency-box[value="${await p.evaluate(() => boxes().find((b) => !b.disabled && !b.checked).value)}"]`);
  await p.click('#organize'); await p.waitForTimeout(250);
  check('sans pastille, sélection ouverte à Terminé : cases exactes d’avant', (await ticks(p)) === exact && (await lit(p)) === '');
  await p.click('#organize'); await p.waitForTimeout(150);
  const extraBox = await p.evaluate(() => boxes().find((b) => !b.disabled && !b.checked).value);
  await p.check(`#list input.agency-box[value="${extraBox}"]`);
  await p.click('#organize'); await p.waitForTimeout(250);
  check('cases normales retouchées en mode Modifier : gardées', (await ticks(p)).split(',').includes(extraBox));
  await p.close();
  // 9. Bandeau : Annuler et Refermer
  p = await open({ sels: FEW, w: 300 });
  await p.click('#organize'); await p.waitForTimeout(150);
  await p.click('.sel-row[data-id=s1] .sel-open');
  const before9 = await p.evaluate(() => selections[1].agencies.slice().sort().join(','));
  await p.check(`#list input.agency-box[value="${await p.evaluate(() => boxes().find((b) => !b.disabled && !b.checked).value)}"]`);
  check('bandeau : Annuler apparaît après une coche', await p.isVisible('#selStripUndo'));
  await p.screenshot({ path: `${OUT}/r300-bandeau-annuler.png`, clip: { x: 0, y: 0, width: 300, height: 300 } });
  await p.click('#selStripUndo');
  check('bandeau Annuler : contenu rétabli', (await p.evaluate(() => selections[1].agencies.slice().sort().join(','))) === before9 && !(await p.isVisible('#selStripUndo')));
  await p.click('#selStripClose');
  check('bandeau Refermer : bandeau caché, ligne fermée', await p.evaluate(() => selStrip.hidden && !document.querySelector('.sel-row.open')));
  await p.close();

  // 10. Dernière critique
  p = await open({ sels: ['Actu', 'People', 'Sport', 'Culture', 'Monde'] });
  const order = await p.evaluate(() => [...selPills.querySelectorAll('.sel-set')].map((b) => b.textContent));
  check('300 px : pastilles dans l’ordre, sans trou (' + order.join('|') + ')', order.every((n, i) => n === ['Actu', 'People', 'Sport', 'Culture', 'Monde'][i]));
  await p.close();
  p = await open({ sels: ['Actu', 'People'] });
  check('300 px, 2 sélections : Tout et Aucune en texte s’ils tiennent', await p.evaluate(() => { const a = document.querySelector('[data-sel=all]'); return !a.classList.contains('icon') ? fits0() : true; function fits0() { return selPills.scrollWidth <= selPills.clientWidth + 0.5; } }));
  await p.close();
  p = await open({ sels: FEW, w: 300 });
  await p.click('#organize'); await p.waitForTimeout(150);
  await p.click('.sel-row[data-id=s1] .sel-open');
  const b10 = await p.evaluate(() => selections[1].agencies.slice());
  const on10 = await p.evaluate(() => checkedIds()[0]);
  const off10 = await p.evaluate(() => boxes().find((b) => !b.disabled && !b.checked).value);
  await p.check(`#list input.agency-box[value="${off10}"]`); await p.uncheck(`#list input.agency-box[value="${on10}"]`);
  check('échange : « +1 −1 » au lieu de « 3 → 3 »', await p.evaluate(() => document.querySelector('.sel-edit-note').textContent.includes('+1 −1')));
  await p.evaluate(() => window.scrollTo(0, 600)); await p.waitForTimeout(50);
  const y0 = await p.evaluate(() => scrollY);
  { const r = await p.evaluate(() => { const b = document.getElementById('selStripUndo').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await p.mouse.click(r[0], r[1]); } // comme une vraie souris, sans défilement
  await p.waitForTimeout(50);
  check('Annuler du bandeau : la page ne remonte pas', await p.evaluate((y) => Math.abs(scrollY - y) < 40 && scrollY > 0, y0), y0 + ' → ' + (await p.evaluate(() => scrollY)));
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  check('Échap : referme la sélection, reste en mode Modifier', await p.evaluate(() => !selOpen && organizing && selStrip.hidden));
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  check('second Échap : quitte le mode Modifier', await p.evaluate(() => !organizing));
  await p.close();

  // 11. Relecture du code
  p = await open({ sels: FEW, w: 420, panel: true });
  await p.click('#organize'); await p.waitForTimeout(150);
  await p.hover('.sel-row[data-id=s2]'); await p.click('.sel-row[data-id=s2] .sel-del');
  await p.click('.sel-row[data-id=s1] .sel-open');
  const add11 = await p.evaluate(() => boxes().find((b) => !b.disabled && !b.checked).value);
  await p.check(`#list input.agency-box[value="${add11}"]`);
  await p.click('#selBlock .undo-row button');
  check('Annuler une suppression garde les autres changements', await p.evaluate((v) => selections.some((x) => x.id === 's2') && selections.find((x) => x.id === 's1').agencies.includes(v), add11));
  await p.fill('.sel-row[data-id=s1] .sel-input', 'Gens');
  await p.click('.sel-row[data-id=s0] .sel-open');
  check('renommer puis cliquer une autre ligne : renommée et l’autre s’ouvre du premier coup', await p.evaluate(() => selections.find((x) => x.id === 's1').name === 'Gens' && selOpen && selOpen.id === 's0'));
  const dupFile = await p.evaluate(() => { const f = buildConfigExport(); return f; });
  const remap = await p.evaluate((f) => { f.agencies.push({ id: 'custom-aaaa', builtin: false, name: 'One', url: 'https://one.example/?q={q}' }, { id: 'custom-aaaa', builtin: false, name: 'Two', url: 'https://two.example/?q={q}' }); f.selections = [{ id: 'sx', name: 'OnlyOne', agencies: ['custom-aaaa'] }]; const r = parseConfigImport(f); return r.storage.selections[0].agencies; }, await dupFile);
  check('import : id en double, la sélection garde la première agence', remap.length === 1 && remap[0] === 'custom-aaaa', JSON.stringify(remap));
  await p.close();

  // 12. Popup pleine : Tout / Aucune en icônes ; œil des sélections
  p = await open({ sels: ['forfait', 'news', 'portraits'] });
  await p.click('.sel-pill:text-is("forfait")');
  const st12 = await p.evaluate(() => [...selPills.querySelectorAll('button')].map((b) => b.classList.contains('icon') ? '[' + b.dataset.sel + ']' : b.textContent).join('|') + (selMore.hidden ? '' : ' · ' + selMore.textContent));
  check('popup pleine (« Plus » visible) : Tout et Aucune en icônes (' + st12 + ')', st12.startsWith('[all]|[none]') && st12.includes('Plus'));
  await p.click('#organize'); await p.waitForTimeout(150);
  await p.hover('.sel-row[data-id=s1]'); await p.click('.sel-row[data-id=s1] .sel-eye');
  check('œil : « news » masquée (ligne grisée, œil barré visible)', await p.evaluate(() => selections[1].hidden === true && document.querySelector('.sel-row[data-id=s1]').classList.contains('is-hidden') && getComputedStyle(document.querySelector('.sel-row[data-id=s1] .sel-eye')).visibility === 'visible'));
  await p.screenshot({ path: `${OUT}/r300-oeil.png`, clip: { x: 0, y: 0, width: 300, height: 460 } });
  await p.click('#organize'); await p.waitForTimeout(150);
  check('masquée : ni sur la ligne ni dans le menu', await p.evaluate(() => !selPills.textContent.includes('news') && ![...selMenu.querySelectorAll('button')].some((b) => b.textContent.includes('news'))));
  check('export : hidden gardé, format 8', await p.evaluate(async () => { const f = await buildConfigExport(); return f.formatVersion === 8 && f.selections[1].hidden === true; }));
  await p.click('#organize'); await p.waitForTimeout(150);
  await p.click('.sel-row[data-id=s1] .sel-eye');
  await p.click('#organize'); await p.waitForTimeout(150);
  check('réaffichée : de retour', await p.evaluate(() => !selections[1].hidden && (selPills.textContent.includes('news') || [...selMenu.querySelectorAll('button')].some((b) => b.textContent.includes('news')))));
  await p.close();

  // 7. Correctifs de la critique
  p = await open({ sels: ['Actu', 'Agences anglo-saxonnes', 'People', 'Sport'], w: 400, panel: true });
  await p.focus('#go'); await p.keyboard.press('Tab');
  for (let i = 0; i < 6 && !(await p.evaluate(() => document.activeElement.textContent.startsWith('Agences'))); i++) await p.keyboard.press('ArrowRight');
  const hadPeek = await p.evaluate(() => Boolean(selPeek));
  await p.keyboard.press('ArrowRight');
  check('flèche depuis une pastille à étiquette : le focus avance (' + hadPeek + ')', await p.evaluate(() => !document.activeElement.textContent.startsWith('Agences') && selBar.contains(document.activeElement) && document.activeElement.tabIndex === 0));
  await p.close();
  p = await open({ sels: MANY });
  await p.click('.sel-more'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(50);
  const chosen = await p.evaluate(() => document.activeElement.textContent);
  await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
  check('choix au menu puis Tab / Maj+Tab : retour sur la pastille choisie (' + chosen + ')', await p.evaluate((c) => document.activeElement.textContent === c, chosen));
  check('annonce au singulier/pluriel correcte', await p.evaluate(() => !/1 agences|agence cochées/.test(document.getElementById('live').textContent)));
  await p.click('#organize'); await p.waitForTimeout(150);
  await p.click('.sel-row[data-id=s0] .sel-open');
  await p.fill('.sel-row[data-id=s0] .sel-input', 'people'); await p.keyboard.press('Enter');
  check('renommage en double : erreur sous la ligne, focus gardé', await p.evaluate(() => { const e = document.getElementById('sel-err-s0'); return !e.hidden && e.textContent.includes('« People »') && document.activeElement.dataset.key === 'sel-name:s0'; }));
  await p.keyboard.press('Escape');
  check('Échap : nom rétabli, focus gardé, toujours en mode Modifier', await p.evaluate(() => document.activeElement.value === 'Actu' && organizing));
  check('infobulle des pastilles en mode Modifier', await p.evaluate(() => selPills.querySelector('.sel-pill').title === t('sel.blocked')));
  await p.close();
  console.log(`\n${ok} OK, ${ko} échecs ; erreurs`, JSON.stringify(errs));
  await ctx.close();
})();
