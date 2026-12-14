// Captures de chaque écran sans afficher de fenêtre, avec des données de test et sans compte :
//   electron test/captures.js <dossier de sortie>
'use strict';
const Module = require('module');
const electron = require('electron');
const fs = require('fs');
const path = require('path');
const { app } = electron;
class HiddenWindow extends electron.BrowserWindow {
  constructor(o = {}) { super({ ...o, show: false, webPreferences: { ...(o.webPreferences || {}), offscreen: true, backgroundThrottling: false } }); }
}
const patched = new Proxy(electron, { get: (t, k) => (k === 'BrowserWindow' ? HiddenWindow : t[k]) });
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return patched;
  if (/ednid-crash$/.test(req)) return { install() {} };
  const m = load.call(this, req, ...rest);
  return /ednid-link$/.test(req) ? { ...m, getAccount: async () => null, addStat: async () => {} } : m;
};
const OUT = path.resolve(process.argv[process.argv.length - 1]);
const DATA = path.join(OUT, 'userdata', 'data');
fs.mkdirSync(DATA, { recursive: true });
fs.rmSync(path.join(DATA, 'save-local.json'), { force: true });
app.setPath('userData', path.join(OUT, 'userdata'));
process.env.EDNID_GAME_ID = 'anideck';
process.env.EDNID_DATA_DIR = path.join(OUT, 'launcher');
let win = null;
app.on('browser-window-created', (_e, w) => { win = w; w.webContents.on('console-message', (_ev, l, m) => { if (l >= 2) console.log('[page]', m); }); });
require('../main.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const js = c => win.webContents.executeJavaScript(c, true);
async function until(c, s = 180) { for (let i = 0; i < s * 2; i++) { if (await js(c).catch(() => false)) return; await sleep(500); } throw new Error('délai dépassé : ' + c); }
async function shot(n) { await sleep(2000); fs.writeFileSync(path.join(OUT, n + '.png'), (await win.webContents.capturePage()).toPNG()); console.log('capture', n); }
app.whenReady().then(async () => {
  try {
    while (!win) await sleep(100);
    win.setSize(1320, 860);
    await until('!!S');
    console.log(await js(`JSON.stringify({ persos: S.total, albums: S.albums.length })`));
    await shot('1-boosters');
    await js(`document.querySelector('[data-open="daily"]').click()`);
    await until(`!!document.querySelector('[data-tear]')`, 10);
    await shot('2a-booster');
    await js(`document.querySelector('[data-tear]').click()`);
    await sleep(330); fs.writeFileSync(path.join(OUT, '2b-dechire.png'), (await win.webContents.capturePage()).toPNG());
    await until(`document.querySelectorAll('.flip').length === 5`, 10);
    await shot('2c-dos');
    await js(`document.querySelector('[data-flipall]').click()`);
    await shot('2-ouverture');
    for (let i = 0; i < 6; i++) await js(`api.open('free').then(r => { if (r.ok) setState(r.data.state); closeOverlay(); })`);
    console.log('7e gratuit :', await js(`api.open('free').then(r => r.error)`), '| 2e du jour :', await js(`api.open('daily').then(r => r.error)`), '| sans éclats :', await js(`api.open('mix').then(r => r.error)`));
    await js(`go('cards')`); await shot('3-collection');
    await js(`document.querySelector('[data-card]').click()`);
    await until(`!!document.querySelector('.bio')`, 60); await shot('4-fiche');
    await js(`closeOverlay(); go('albums')`); await shot('5-albums');
    await js(`document.querySelector('[data-album-open]').click()`); await shot('6-album');
    await js(`go('albums'); V.aq = 'sazae'; render(); findAnimes()`); await until(`!!document.querySelector('[data-add]')`, 60); await shot('5b-recherche');
    console.log('ajout :', await js(`(async () => { const n = S.total; document.querySelector('[data-add]').click(); for (let i = 0; i < 60 && S.total === n; i++) await new Promise(r => setTimeout(r, 500)); return n + ' -> ' + S.total; })()`));
    await js(`go('albums', { album: S.albums.find(a => a.title === 'Gundam').id })`); await shot('6b-gundam');
    await js(`go('showcase')`); await shot('9a-vitrine-vide');
    await js(`(async () => { const l = S.save.cards.slice().sort(byRarity).slice(0, 8).map(c => c.id); l.splice(6, 0, 0); await saveShowcase(l, 'Le panthéon'); render(); })()`); await shot('9-vitrine');
    await js(`document.querySelector('[data-slot="6"]').click()`); await shot('9b-choix');
    await js(`closeOverlay()`);
    const avant = electron.clipboard.writeImage; electron.clipboard.writeImage = i => { fs.writeFileSync(path.join(OUT, '9c-image.png'), i.toPNG()); }; // sans toucher au presse-papiers du PC
    await js(`document.querySelector('[data-copy]').click()`); await sleep(1500); electron.clipboard.writeImage = avant;
    await js(`go('trades')`); await shot('7-echanges');
    await js(`go('rules')`); await shot('8-regles');
    console.log('succès :', fs.readFileSync(path.join(OUT, 'launcher', 'succes.json'), 'utf8'));
  } catch (e) { console.log('ERREUR', e.stack); }
  app.exit(0);
});
