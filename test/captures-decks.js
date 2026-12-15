// Captures du choix AniDeck / GameDeck et des écrans de GameDeck, sans fenêtre visible et sans compte :
//   electron test/captures-decks.js <dossier de sortie>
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
for (const f of ['save-local.json', 'gamedeck-save-local.json', 'choix.json']) fs.rmSync(path.join(DATA, f), { force: true });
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
    await until('!!S && !document.querySelector("#chooser").classList.contains("hidden")');
    await shot('1-choix');
    await js(`document.querySelector('[data-deck="anime"]').click()`);
    await shot('2-anideck');
    await js(`document.querySelector('[data-deck-switch]').click()`);
    await until(`S.deck.id === 'jeux'`, 60);
    console.log(await js(`JSON.stringify({ jeux: S.works, persos: S.total, albums: S.albums.length })`));
    await shot('3-gamedeck-boosters');
    await js(`document.querySelector('[data-open="free"]').click()`);
    await until(`!!document.querySelector('[data-tear]')`, 10);
    await shot('4-gamedeck-booster');
    await js(`document.querySelector('[data-tear]').click()`);
    await until(`document.querySelectorAll('.flip').length === 5`, 10);
    await shot('5-gamedeck-dos');
    await js(`document.querySelector('[data-flipall]').click()`);
    await shot('6-gamedeck-cartes');
    await js(`closeOverlay(); go('cards')`); await shot('7-gamedeck-collection');
    await js(`go('albums')`); await shot('8-gamedeck-albums');
    await js(`go('quests')`); await shot('9-gamedeck-quetes');
    await js(`go('anidle')`); await shot('10-gamedle');
    await js(`go('rules')`); await shot('11-gamedeck-regles');
    await js(`document.querySelector('[data-deck-switch]').click()`);
    await until(`S.deck.id === 'anime'`, 60);
    console.log('retour AniDeck :', await js(`JSON.stringify({ persos: S.total, cartes: S.save.cards.length })`));
  } catch (e) { console.log('ERREUR', e.stack); }
  app.exit(0);
});
