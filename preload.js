'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch, fn) => ipcRenderer.on(ch, (_e, ...a) => fn(...a));

// Launcher Ednid Factory : compte, thème, présence (src/ednid-link.js)
contextBridge.exposeInMainWorld('ednid', {
  prefs: () => call('ednid:prefs'),
  account: () => call('ednid:account'),
  presence: a => call('ednid:presence', a || null),
  on: (ch, cb) => { if (['prefs', 'account'].includes(ch)) on('ednid:' + ch, cb); },
});

contextBridge.exposeInMainWorld('api', {
  state: () => call('state'),
  switchDeck: id => call('deck:switch', id),
  open: (kind, albumId) => call('pack:open', kind, albumId || null),
  recycle: ids => call('cards:recycle', ids || null),
  album: id => call('album', id),
  searchChars: q => call('chars:search', q),
  searchAnimes: q => call('animes:search', q),
  addAnime: id => call('animes:add', id),
  removeAlbum: id => call('animes:remove', id),
  sheet: id => call('cards:sheet', id),
  friends: () => call('friends'),
  friendCards: id => call('friends:cards', id),
  setShowcase: (ids, title) => call('showcase:set', ids, title),
  friendShowcases: () => call('showcase:friends'),
  copyShowcase: box => call('showcase:copy', box),
  ranking: () => call('ranking'),
  anidle: () => call('anidle'),
  anidleGuess: name => call('anidle:guess', name || ''),
  anidleSuggest: q => call('anidle:suggest', q),
  trades: () => call('trades'),
  offer: (to, give, want) => call('trades:offer', to, give, want),
  answer: (id, a) => call('trades:answer', id, a),
  accountChanged: () => ipcRenderer.send('account:changed'),
  onState: fn => on('state', fn),
  onSucces: fn => on('succes', fn),
});
