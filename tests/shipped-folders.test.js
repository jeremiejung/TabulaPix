// Dossier livré ajouté par une mise à jour (Services presse, Moteurs de recherche) :
// créé chez l'utilisateur existant avec ses nouvelles agences, ou ses agences vont
// dans son dossier du même nom ; jamais recréé s'il l'a supprimé ensuite.
const { chromium } = require('playwright');
const [EXT] = process.argv.slice(2);
const check = (l, c, x) => console.log(c ? 'OK ' : 'ÉCHEC', l, c ? '' : (x ?? ''));
(async () => {
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForSelector('#list li');
  // Utilisateur de la 3.11.3 : ses dossiers (un renommé, un supprimé), agences d'alors vues.
  const OLD_IDS = ['tp-actu', 'tp-reportage', 'tp-agregateurs', 'tp-people', 'tp-stock', 'tp-archives'];
  const v3113 = (extra) => p.evaluate(async ([OLD_IDS, extra]) => {
    const newIds = AGENCIES.filter((a) => ['tp-presse', 'tp-moteurs'].includes(a.folder) || a.id === 'connected-archives').map((a) => a.id);
    await chrome.storage.local.clear(); LANG = 'fr';
    await chrome.storage.local.set({ lang: 'fr', tabGroupsOffer: 'done', shippedFoldersDone: true, checkedAgencies: ['afp'],
      seenAgencies: AGENCIES.map((a) => a.id).filter((x) => !newIds.includes(x)),
      agencyFolders: OLD_IDS.filter((f) => f !== 'tp-people').map((f) => ({ id: f, name: f === 'tp-stock' ? 'Banques' : f, color: 'blue' })), ...extra });
    await applyNewAgencyDefaults();
    return chrome.storage.local.get(null);
  }, [OLD_IDS, extra]);

  let st = await v3113({});
  const ids = st.agencyFolders.map((f) => f.id);
  check('nouveaux dossiers créés, à leur place livrée', ids.join() === 'tp-actu,tp-reportage,tp-agregateurs,tp-stock,tp-presse,tp-archives,tp-moteurs', ids.join());
  check('dossier supprimé (People) pas recréé', !ids.includes('tp-people'));
  const presse = st.agencyFolders.find((f) => f.id === 'tp-presse');
  check('nom et couleur livrés', presse.name === 'Services presse' && presse.color === 'orange', JSON.stringify(presse));
  check('agences rangées : Greenpeace en presse, Google en moteurs, Connected Archives dans Stock renommé',
    st.agencyFolderOf.greenpeace === 'tp-presse' && st.agencyFolderOf['google-images'] === 'tp-moteurs' && st.agencyFolderOf['connected-archives'] === 'tp-stock', JSON.stringify(st.agencyFolderOf));
  check('nouvelles agences non cochées, pastille Nouveau', !st.checkedAgencies.includes('greenpeace') && st.newAgencies && st.newAgencies.greenpeace > 0, JSON.stringify(st.checkedAgencies));
  check('dossiers livrés notés vus', Array.isArray(st.seenFolders) && st.seenFolders.includes('tp-moteurs'));

  // Il supprime « Moteurs de recherche » : pas recréé à l'ouverture suivante.
  await p.evaluate(async () => { const s = await chrome.storage.local.get('agencyFolders'); await chrome.storage.local.set({ agencyFolders: s.agencyFolders.filter((f) => f.id !== 'tp-moteurs') }); await applyNewAgencyDefaults(); });
  st = await p.evaluate(() => chrome.storage.local.get('agencyFolders'));
  check('supprimé ensuite : pas recréé', !st.agencyFolders.some((f) => f.id === 'tp-moteurs'));

  // Il avait déjà son dossier « Service Presse » : les agences y vont, pas de doublon.
  st = await v3113({ agencyFolders: [{ id: 'f-mine', name: 'Service Presse', color: 'green' }] });
  check('dossier du même nom réutilisé', !st.agencyFolders.some((f) => f.id === 'tp-presse') && st.agencyFolderOf.netflix === 'f-mine', JSON.stringify(st.agencyFolders));
  check('Moteurs créé quand même', st.agencyFolders.some((f) => f.id === 'tp-moteurs'));

  // Sa propre version (autre domaine, drapeau, singulier) : rattachée à la livrée, rangée, sans doublon.
  st = await v3113({ customAgencies: [{ id: 'custom-abcd1234', name: 'Qwant Image 🇫🇷', url: 'https://www.qwant.com/?client=x&t=images&q={q}' },
    { id: 'custom-abcd5678', name: 'Google Image', url: 'https://www.google.fr/search?q={q}&tbm=isch' }] });
  check('versions perso rattachées aux livrées (pas mises de côté, plus d’agence ajoutée)', !st.removedAgencies.includes('qwant-images') && !st.removedAgencies.includes('google-images') && !(st.customAgencies || []).length, JSON.stringify(st.removedAgencies));
  check('rattachées rangées dans Moteurs', st.agencyFolderOf['qwant-images'] === 'tp-moteurs' && st.agencyFolderOf['google-images'] === 'tp-moteurs', JSON.stringify(st.agencyFolderOf));
  check('Bing (pas de version perso) : livrée', !st.removedAgencies.includes('bing-images'));

  // Première installation : tous les dossiers livrés, dans l'ordre.
  st = await p.evaluate(async () => { await chrome.storage.local.clear(); await chrome.storage.local.set({ lang: 'fr' }); await applyNewAgencyDefaults(); return chrome.storage.local.get(null); });
  check('installation : 8 dossiers livrés', st.agencyFolders.map((f) => f.id).join() === FOLDERS_IDS(), st.agencyFolders.map((f) => f.id).join());
  check('installation : dossiers sans agence cochée repliés, les autres ouverts', st.agencyFolders.filter((f) => f.collapsed).map((f) => f.id).join() === 'tp-stock,tp-people,tp-presse,tp-archives,tp-moteurs', JSON.stringify(st.agencyFolders.map((f) => [f.id, !!f.collapsed])));
  check('installation : pas de pastille Nouveau', !st.newAgencies || !Object.keys(st.newAgencies).length);
  check('pas d’erreur', !errs.length, JSON.stringify(errs));
  await ctx.close();
})();
function FOLDERS_IDS() { return 'tp-actu,tp-reportage,tp-agregateurs,tp-stock,tp-people,tp-presse,tp-archives,tp-moteurs'; }
