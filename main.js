'use strict';
const electron = require('electron');
const { app, BrowserWindow, ipcMain, shell, net, nativeImage } = electron;
require('./src/ednid-crash').install({ app: 'anideck', electron }); // rapports de plantage anonymes (launcher Ednid Factory)
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ednidLink = require('./src/ednid-link');
const G = require('./src/cards');
const anilist = require('./src/anilist');
const cloud = require('./src/cloud');
const pools = require('./src/pool');
const succes = require('./src/succes');
const translate = require('./src/translate');
const frtitles = require('./src/frtitles');

let win = null, ednid = null, DATA_DIR = '';
let account = null;
let pool = null; // { medias, albums, chars }
let byId = new Map(), byAlbum = new Map();
let save = G.emptySave();
let texts = {}; // traductions et titres français gardés sur le PC
let poolState = { busy: false, error: '' };
let pulled = false; // collection en ligne lue : avant ça, ne jamais l'écraser
let onlineState = 'no-account'; // ok | no-account | missing-table | network | expired | error

const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };
const rng = () => crypto.randomInt(0, 2 ** 40) / 2 ** 40;
// hors de la liste (animé d'un ami, par exemple) : la rareté gardée sur la carte
const tierOf = id => (byId.get(id) || save.cards[id] || {}).tier || 1;

/* ---------------------------------- Fichiers ---------------------------------- */
const file = name => path.join(DATA_DIR, name);
const readJson = (name, def) => { try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return def; } };
function writeJson(name, data) {
  fs.writeFileSync(file(name) + '.tmp', JSON.stringify(data));
  fs.renameSync(file(name) + '.tmp', file(name));
}
const saveName = uid => `save-${uid || 'local'}.json`;
const loadSave = uid => ({ ...G.emptySave(), ...readJson(saveName(uid), {}), userId: uid || null });

/* ---------------------------------- Collection ---------------------------------- */
let pushTimer = null;
function stampTiers() { for (const c of Object.values(save.cards)) c.tier = tierOf(c.id); }
function commit() {
  save.updatedAt = Date.now();
  stampTiers();
  const fresh = pool ? succes.update(save, tierOf, albumCounts()) : [];
  writeJson(saveName(save.userId), save);
  succes.mirror(succes.launcherDir(), save.unlocked);
  if (fresh.length) send('succes', fresh.map(a => a.name));
  if (save.userId) { clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 10000); }
}
async function pushNow() {
  clearTimeout(pushTimer);
  pushTimer = null;
  if (!pulled || !save.userId || !cloud.usable(account) || account.user.id !== save.userId) return;
  let r = await cloud.pushSave(account, save);
  if (!r.ok && r.reason === 'expired') { account = await ednidLink.getAccount().catch(() => null); r = await cloud.pushSave(account, save); }
  onlineState = r.ok ? 'ok' : r.reason;
}
const ownedIn = id => albumChars(id).filter(c => save.cards[c.id]).length;
const albumCounts = () => pool.albums.map(a => ({ owned: ownedIn(a.id), total: albumChars(a.id).length }));

/* --------------------------------- Personnages --------------------------------- */
function setPool(p) {
  pool = p;
  byId = new Map(p.chars.map(c => [c.id, c]));
  byAlbum = new Map();
  for (const c of p.chars) { if (!byAlbum.has(c.album)) byAlbum.set(c.album, []); byAlbum.get(c.album).push(c); }
}
const titleOf = a => (texts['w2' + a.id] || {}).fr || a.title.english || a.title.romaji;
function applyPool(p) {
  stampTiers(); // avant de changer de liste : les cartes d'un animé qui en sort gardent leur rareté
  setPool(p);
  writeJson('personnages.json', p);
  writeJson(saveName(save.userId), save);
}
// Titres français en arrière-plan : le jeu n'attend pas
let titles = Promise.resolve();
const lookupTitles = () => (titles = titles.then(async () => {
  const r = await frtitles.lookup(texts, pool.albums);
  if (r.added) { writeJson('textes.json', texts); send('state', state()); }
}).catch(() => {}));

// Charge les animés par paquets de 50 : on peut jouer dès le premier, le reste arrive ensuite
async function refreshPool(force) {
  if (poolState.busy) return;
  const want = [...new Set([...pools.BASE, ...save.animes])];
  let p = pool || pools.empty();
  const extra = p.medias.map(m => m.id).filter(id => !want.includes(id)); // ajoutés par un autre compte de ce PC
  if (extra.length) { p = pools.without(p, extra); applyPool(p); }
  const ids = pools.todo(p, want, force ? 86400 * 1000 : undefined);
  if (!ids.length) { if (extra.length) send('state', state()); return; }
  const total = ids.length;
  poolState = { busy: true, error: '', done: 0, total };
  send('state', state());
  try {
    for (let i = 0; i < total; i += 50) {
      const part = ids.slice(i, i + 50);
      const got = await pools.fetchMedias(part);
      p = pools.withMedias(pool || p, got);
      for (const id of part) if (!got.some(m => m.id === id)) p.none = { ...p.none, [id]: Date.now() };
      if (p.chars.length >= G.RULES.packSize) { applyPool(p); lookupTitles(); }
      poolState = { ...poolState, done: Math.min(total, i + 50) };
      send('state', state());
    }
    poolState = { busy: false, error: pool ? '' : 'Pas assez de personnages pour jouer.' };
  } catch (e) { poolState = { busy: false, error: e.message }; }
  send('state', state());
}

/* ---------------------------- Tous les animés (recherche) ---------------------------- */
const albumWith = id => pool.albums.find(a => a.ids.includes(id));
const ready = () => { if (!pool) throw new Error('Les personnages ne sont pas encore chargés.'); };
async function searchAnimes(q) {
  ready();
  q = String(q || '').trim().slice(0, 100);
  if (q.length < 2) throw new Error('Écris au moins 2 lettres.');
  const rows = await anilist.search(q);
  await frtitles.lookup(texts, rows).then(r => r.added && writeJson('textes.json', texts)).catch(() => {});
  return rows.map(m => ({ id: m.id, title: titleOf(m), year: m.year, format: m.format, cover: m.cover, album: (albumWith(m.id) || {}).id || null }));
}
async function addAnime(id) {
  ready();
  id = Math.trunc(+id);
  if (!albumWith(id)) {
    if (save.animes.length >= pools.MAX_ADDED) throw new Error(`Tu as déjà ajouté ${pools.MAX_ADDED} animés, c'est le maximum.`);
    const got = await pools.fetchMedias([id]);
    if (!got.length) throw new Error("Cet animé n'a pas encore de personnages avec une image.");
    applyPool(pools.withMedias(pool, got));
    lookupTitles();
    if (!save.animes.includes(id)) save.animes.push(id);
    commit();
  }
  return { album: albumWith(id).id, state: state() };
}
// Seulement un animé ajouté par le joueur, et dont il n'a encore aucune carte
const removable = a => a.ids.every(id => save.animes.includes(id) && !pools.BASE.includes(id)) && !ownedIn(a.id);
async function removeAlbum(albumId) {
  ready();
  const a = pool.albums.find(x => x.id === +albumId);
  if (!a || !removable(a)) throw new Error('Cet album ne peut pas être retiré.');
  save.animes = save.animes.filter(id => !a.ids.includes(id));
  applyPool(pools.without(pool, a.ids));
  commit();
  return { state: state() };
}

/* ------------------------------------ Paquets ------------------------------------ */
const bigGenres = () => {
  const n = {};
  const genres = new Map(pool.albums.map(a => [a.id, a.genres]));
  for (const c of pool.chars) for (const g of genres.get(c.album) || []) n[g] = (n[g] || 0) + 1;
  return Object.keys(n).filter(g => n[g] >= 40 && g !== 'Ecchi');
};
const genreChars = g => { const ids = new Set(pool.albums.filter(a => a.genres.includes(g)).map(a => a.id)); return pool.chars.filter(c => ids.has(c.album)); };
const albumChars = id => byAlbum.get(id) || [];

function openPack(kind, albumId) {
  if (!pool) throw new Error('Les personnages ne sont pas encore chargés.');
  const R = G.RULES;
  let chars = pool.chars, minLast = R.lastMinTier, price = 0;
  save.charges = G.charges(save.charges);
  if (kind === 'free') {
    if (save.charges.n < 1) throw new Error('Plus de paquet gratuit pour le moment.');
    save.charges.n--;
  } else if (kind === 'daily') {
    if (save.daily === G.dayKey()) throw new Error("Tu as déjà ouvert le paquet du jour.");
    const g = G.dailyGenre(G.dayKey(), bigGenres());
    if (g) chars = genreChars(g);
    minLast = R.dailyMinTier;
    save.daily = G.dayKey();
  } else if (kind === 'mix') price = R.mixPrice;
  else if (kind === 'album') {
    chars = albumChars(+albumId);
    if (chars.length < R.packSize) throw new Error('Cet album est trop petit pour avoir son paquet.');
    price = G.albumPrice(chars);
  } else throw new Error('Paquet inconnu.');
  if (save.shards < price) throw new Error(`Il te manque ${price - save.shards} éclats.`);
  save.shards -= price;

  const sure = kind !== 'album' && save.pity >= R.pity - 1 && chars.some(c => c.tier === 5);
  const cards = G.draw(chars, rng, { minLast, sure });
  save.pity = cards.some(c => c.tier === 5) ? 0 : save.pity + 1;
  save.opened++;
  const out = cards.map(c => ({ ...c, isNew: G.addCard(save, withAlbum(c)) }));
  commit();
  ednidLink.addStat('anideck_opened', 1).catch(() => {});
  return { cards: out, state: state() };
}
const withAlbum = c => { const a = pool.albums.find(x => x.id === c.album); return { ...c, albumTitle: a ? titleOf(a) : '' }; };

/* ------------------------------------ En ligne ------------------------------------ */
let syncing = null;
const syncAccount = () => (syncing = syncing || doSync().finally(() => { syncing = null; }));
async function doSync() {
  account = await ednidLink.getAccount().catch(() => null);
  const uid = cloud.usable(account) ? account.user.id : null;
  if (uid && (uid !== save.userId || !pulled)) {
    pulled = false;
    const local = loadSave(null);
    save = loadSave(uid);
    // première connexion : la collection commencée sans compte suit le joueur
    const r = await cloud.pullSave(account);
    onlineState = r.ok ? 'ok' : r.reason;
    pulled = r.ok;
    if (r.ok && r.save && (r.save.updatedAt || 0) > (save.updatedAt || 0)) save = { ...G.emptySave(), ...r.save, userId: uid };
    else if ((r.ok || r.reason === 'missing-table') && G.isEmpty(save) && !(r.save && !G.isEmpty({ ...G.emptySave(), ...r.save })) && !G.isEmpty(local)) {
      save = { ...local, userId: uid };
      fs.rmSync(file(saveName(null)), { force: true });
    }
    writeJson(saveName(uid), save);
    if (r.ok && !G.isEmpty(save)) await pushNow();
  } else if (!uid) {
    onlineState = 'no-account';
    pulled = false;
    if (save.userId) save = loadSave(null);
  }
  if (uid && onlineState === 'ok') await syncTrades();
  send('state', state());
}

let tradeRows = [];
let people = new Map();
async function syncTrades() {
  if (!save.userId || !cloud.usable(account)) return { ok: false, reason: 'no-account' };
  const owner = save.userId;
  const r = await cloud.trades(account, Object.keys(save.escrow));
  if (save.userId !== owner) return { ok: false, reason: 'no-account' };
  if (!r.ok) return r;
  tradeRows = r.rows;
  let changed = G.settle(save, r.rows, owner);
  // échange jamais arrivé au serveur (connexion coupée) : les cartes reviennent
  for (const [id, e] of Object.entries(save.escrow)) {
    if (Date.now() - e.at < 2 * 60 * 1000 || r.rows.some(t => t.id === id)) continue;
    for (const c of e.give) G.addCard(save, c);
    delete save.escrow[id];
    changed = true;
  }
  if (changed) { commit(); await pushNow(); send('state', state()); }
  const ids = [...new Set(r.rows.flatMap(t => [t.from, t.to]))].filter(id => id !== owner && !people.has(id));
  for (const [id, p] of await cloud.profiles(account, ids)) people.set(id, p);
  return { ok: true, rows: r.rows.slice(0, 60).map(t => ({ ...t, mine: t.from === owner, other: people.get(t.from === owner ? t.to : t.from) || { name: 'Ami', avatar: '' } })) };
}
const ONLINE_ERR = {
  'no-account': 'Connecte-toi au launcher Ednid Factory et lance AniDeck depuis le launcher.',
  'missing-table': 'Les échanges ne sont pas encore activés sur le serveur Ednid.',
  network: 'Pas de connexion au serveur.', expired: 'Session expirée : relance AniDeck depuis le launcher.',
};
const must = r => { if (!r.ok) throw new Error(ONLINE_ERR[r.reason] || `Le serveur a refusé : ${r.error || 'erreur inconnue'}`); return r; };

async function offerTrade(to, giveIds, wantCards) {
  const ids = [...new Set((giveIds || []).map(Number))];
  if (!ids.length || ids.length > 5 || (wantCards || []).length > 5) throw new Error('Choisis entre 1 et 5 cartes à donner.');
  if (!cloud.usable(account)) must({ ok: false, reason: 'no-account' });
  must(await cloud.trades(account)); // serveur prêt, avant de mettre les cartes de côté
  if (ids.some(id => !save.cards[id])) throw new Error("Tu n'as plus une de ces cartes.");
  const t = { id: crypto.randomUUID(), to, give: ids.map(id => G.cardInfo({ ...save.cards[id], tier: tierOf(id) })), want: (wantCards || []).map(G.cardInfo) };
  ids.forEach(id => G.takeCard(save, id));
  save.escrow[t.id] = { give: t.give, at: Date.now() };
  commit();
  const r = await cloud.createTrade(account, t);
  if (!r.ok && r.reason !== 'network') { // refus net : rien n'a été créé
    t.give.forEach(c => G.addCard(save, c));
    delete save.escrow[t.id];
    commit();
  }
  await pushNow();
  send('state', state());
  must(r);
  return true;
}
async function answerTrade(id, answer) {
  const t = tradeRows.find(x => x.id === id);
  if (!t) throw new Error('Cet échange est introuvable.');
  if (answer === 'accepted' && t.want.some(c => !save.cards[c.id])) throw new Error("Tu n'as pas toutes les cartes demandées.");
  const r = await cloud.answerTrade(account, id, answer);
  await syncTrades();
  must(r);
  return true;
}

/* -------------------------------------- IPC -------------------------------------- */
function state() {
  const c = G.charges(save.charges);
  const daily = pool ? G.dailyGenre(G.dayKey(), bigGenres()) : null;
  return {
    version: app.getVersion(), tiers: G.TIERS, rules: G.RULES, pool: poolState, ready: !!pool, online: onlineState, signedIn: !!save.userId,
    total: pool ? pool.chars.length : 0,
    albums: pool ? pool.albums.map(a => { const l = albumChars(a.id); return { id: a.id, title: titleOf(a), cover: a.cover, year: a.year, genres: a.genres, size: l.length, have: ownedIn(a.id), removable: removable(a), price: l.length >= G.RULES.packSize ? G.albumPrice(l) : 0 }; }) : [],
    save: { cards: Object.values(save.cards).map(x => ({ ...x, tier: tierOf(x.id) })), shards: save.shards, opened: save.opened, pity: save.pity },
    charges: { n: c.n, next: c.n >= G.RULES.maxCharges ? null : c.at + G.RULES.rechargeMs },
    daily: { genre: daily, done: save.daily === G.dayKey() },
  };
}
const GENDER = { Male: 'Masculin', Female: 'Féminin', 'Non-binary': 'Non binaire' };
async function sheet(id) {
  if (!save.cards[id]) throw new Error("Obtiens d'abord cette carte pour lire sa fiche.");
  const c = await anilist.character(+id);
  const en = anilist.cleanDescription(c.description);
  let text = en, translated = false;
  try {
    const r = await translate.toFrench(texts, 'c' + id, en);
    if (r.fr) { text = r.fr; translated = true; }
    if (!r.cached) writeJson('textes.json', texts);
  } catch { /* hors ligne : texte anglais */ }
  const b = c.dateOfBirth || {};
  const animes = ((c.media && c.media.edges) || []).map(e => ({ id: e.node.id, title: e.node.title }));
  await frtitles.lookup(texts, animes).then(r => r.added && writeJson('textes.json', texts)).catch(() => {});
  const voice = ((c.media && c.media.edges) || []).flatMap(e => e.voiceActors || [])[0];
  return {
    native: c.name.native || '', text, translated,
    facts: [
      ['Âge', c.age], ['Genre', GENDER[c.gender] || c.gender], ['Groupe sanguin', c.bloodType],
      ['Anniversaire', b.month && b.day ? new Date(2000, b.month - 1, b.day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''],
      ['Voix japonaise', voice && voice.name.full], ['Apparaît dans', [...new Set(animes.map(titleOf))].join('\n')],
    ].filter(f => f[1]),
  };
}

function registerIpc() {
  const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
    try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  handle('state', () => state());
  handle('pool:refresh', () => refreshPool(true));
  handle('pack:open', openPack);
  handle('cards:recycle', ids => { const gain = G.recycle(save, tierOf, ids ? ids.map(Number) : null); if (gain) commit(); return { gain, state: state() }; });
  handle('cards:sheet', sheet);
  handle('friends', async () => must(await cloud.friends(account)).rows);
  handle('friends:cards', async id => { const r = must(await cloud.friendCards(account, id)); return { plays: r.plays, cards: r.cards.map(c => ({ ...c, tier: (byId.get(c.id) || c).tier })) }; });
  handle('album', id => albumChars(+id));
  handle('animes:search', searchAnimes);
  handle('animes:add', addAnime);
  handle('animes:remove', removeAlbum);
  handle('trades', async () => must(await syncTrades()).rows);
  handle('trades:offer', offerTrade);
  handle('trades:answer', answerTrade);
  ipcMain.on('account:changed', () => syncAccount().catch(() => {}));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 640, title: 'AniDeck', autoHideMenuBar: true,
    backgroundColor: process.env.EDNID_THEME === 'light' ? '#f4f1ea' : '#14130f', icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) e.preventDefault(); });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', (_e, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); if (ednid) ednid.handleArgv(argv); });

app.whenReady().then(() => {
  if (!gotLock) return;
  if (process.platform === 'win32') app.setAppUserModelId('com.ednidfactory.anideck');
  const f = (...a) => net.fetch(...a);
  for (const m of [anilist, cloud, translate, frtitles]) m.setFetch(f);
  DATA_DIR = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  texts = readJson('textes.json', {});
  const p = readJson('personnages.json', null);
  if (p && p.chars && p.chars.length && p.v === pools.VERSION && Array.isArray(p.medias)) setPool(p);
  save = loadSave(null);
  registerIpc();
  ednid = ednidLink.bindElectron({ ipcMain, getWindow: () => win, nativeImage });
  createWindow();
  win.webContents.once('did-finish-load', async () => {
    await syncAccount().catch(() => {});
    await refreshPool(false);
  });
  setInterval(() => {
    if (pulled) syncTrades().catch(() => {});
    else if (save.userId && onlineState !== 'missing-table') syncAccount().catch(() => {});
    refreshPool(false); // ne fait rien quand la liste est complète et récente
  }, 60 * 1000);
});

// dernière collection envoyée avant de fermer
let quitting = false;
app.on('before-quit', e => {
  if (quitting || !pushTimer) return;
  e.preventDefault();
  quitting = true;
  Promise.race([pushNow(), new Promise(r => setTimeout(r, 4000))]).catch(() => {}).finally(() => app.quit());
});
app.on('window-all-closed', () => app.quit());
