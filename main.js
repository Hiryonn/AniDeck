'use strict';
const electron = require('electron');
const { app, BrowserWindow, ipcMain, shell, net, nativeImage, clipboard } = electron;
require('./src/ednid-crash').install({ app: 'anideck', electron }); // rapports de plantage anonymes (launcher Ednid Factory)
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ednidLink = require('./src/ednid-link');
const G = require('./src/cards');
const anilist = require('./src/anilist');
const cloud = require('./src/cloud');
const poolMod = require('./src/pool');
const decks = require('./src/decks');
const themes = require('./src/themes');
const succes = require('./src/succes');
const translate = require('./src/translate');
const frtitles = require('./src/frtitles');
const anidle = require('./src/anidle');
const aniwatch = require('./src/aniwatch');

let win = null, ednid = null, DATA_DIR = '';
// Jeu de cartes affiché : AniDeck (animés) ou GameDeck (jeux vidéo). On peut changer à tout moment (switchDeck).
let D = decks.get('anime');
let pools = poolMod.make(D);
let account = null;
let pool = null; // { medias, albums, chars }
let added = {}; // animés ajoutés par la recherche, gardés sur ce PC : id -> animé
let byId = new Map(), byAlbum = new Map();
let save = G.emptySave();
let texts = {}; // traductions et titres français gardés sur le PC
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
const saveName = uid => `${D.file}save-${uid || 'local'}.json`;
function loadSave(uid) {
  const raw = readJson(saveName(uid), null);
  if (!raw) return { ...G.emptySave(), userId: uid || null };
  if (G.current(raw)) return { ...G.emptySave(), ...raw, userId: uid || null };
  const s = G.newSeason({ ...raw, userId: uid || null });
  if (s.since) writeJson(saveName(uid).replace('.json', `-avant-saison-${G.SEASON}.json`), raw); // l'ancienne collection reste sur le PC
  writeJson(saveName(uid), s);
  return s;
}

/* ---------------------------------- Collection ---------------------------------- */
let pushTimer = null;
function stampTiers() { for (const c of Object.values(save.cards)) c.tier = tierOf(c.id); }
function commit() {
  save.updatedAt = Date.now();
  stampTiers();
  const done = G.completeAlbums(save, albumCounts());
  const now = Date.now();
  const missions = G.completeMissions(save, now, D.missions);
  const dailyDone = G.completeDaily(save, now, D.daily);
  const mc = monthCard();
  if (mc && G.completeQuest(save, withAlbum(mc), now, D.quest)) send('succes', [`Quête du mois réussie : ${mc.name}, édition spéciale, rejoint ta collection`]);
  G.refreshShowcase(save, tierOf); // une carte échangée quitte la vitrine
  const fresh = succes.update(save, tierOf, albumCounts(), D.id);
  writeJson(saveName(save.userId), save);
  succes.mirror(succes.launcherDir(), save.unlocked);
  if (fresh.length) send('succes', fresh.map(a => `Succès débloqué : ${a.name}`));
  if (done.length) send('succes', done.map(a => `Album complété : ${a.title} (+${a.gain} éclats)`));
  if (missions.length) send('succes', missions.map(m => `Quête de la semaine réussie : ${m.name} (+1 booster bonus)`));
  if (dailyDone.length) send('succes', dailyDone.map(q => `Quête du jour réussie : ${q.name} (+${q.gain} éclats)`));
  if (save.userId) { clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 10000); }
}
async function pushNow() {
  clearTimeout(pushTimer);
  pushTimer = null;
  if (!pulled || !save.userId || !cloud.usable(account) || account.user.id !== save.userId) return;
  const table = D.table;
  let r = await cloud.pushSave(account, save, table);
  if (!r.ok && r.reason === 'expired') { account = await ednidLink.getAccount().catch(() => null); r = await cloud.pushSave(account, save, table); }
  onlineState = r.ok ? 'ok' : r.reason;
}
const ownedIn = id => albumChars(id).filter(c => save.cards[c.id]).length;
const albumCounts = () => pool.albums.map(a => ({ id: a.id, ids: a.ids, title: titleOf(a), cover: a.cover, owned: ownedIn(a.id), total: albumChars(a.id).length }));

/* --------------------------------- Personnages --------------------------------- */
function setPool(p) {
  pool = p;
  byId = new Map(p.chars.map(c => [c.id, c]));
  byAlbum = new Map();
  for (const c of p.chars) { if (!byAlbum.has(c.album)) byAlbum.set(c.album, []); byAlbum.get(c.album).push(c); }
}
const titleOf = a => a.name || a.fr || (texts['w2' + a.id] || {}).fr || a.title.english || a.title.romaji;
function rebuild() {
  stampTiers(); // les cartes d'un animé qui sort de la liste gardent leur rareté
  setPool(pools.assemble([...pools.BASE, ...save.animes.filter(id => !pools.inBase(id)).map(id => added[id]).filter(Boolean)]));
}
// Animés ajoutés depuis un autre PC : demandés une seule fois
let gone = new Set();
let fetching = false;
async function fetchAdded() {
  const ids = save.animes.filter(id => !(added[id] && added[id].full) && !pools.inBase(id) && !gone.has(id));
  if (fetching || !ids.length || !D.search) return;
  fetching = true;
  try {
    const got = await pools.fetchMedias(ids);
    ids.filter(id => !got.some(m => m.id === id)).forEach(id => gone.add(id));
    await keep(got);
    rebuild();
    send('state', state());
  } catch { /* hors ligne : nouvel essai dans une minute */ } finally { fetching = false; }
}
async function keep(medias) {
  if (!medias.length) return;
  const r = await frtitles.lookup(texts, medias).catch(() => ({}));
  if (r.added) writeJson('textes.json', texts);
  for (const m of medias) added[m.id] = m;
  writeJson(D.file + 'ajouts.json', added);
}

/* ---------------------------- Tous les animés (recherche) ---------------------------- */
const albumWith = id => pool.albums.find(a => a.ids.includes(id));
async function searchAnimes(q) {
  if (!D.search) throw new Error(`La recherche de ${D.works} arrive dans une prochaine version.`);
  q = String(q || '').trim().slice(0, 100);
  if (q.length < 2) throw new Error('Écris au moins 2 lettres.');
  const rows = await anilist.search(q);
  await frtitles.lookup(texts, rows).then(r => r.added && writeJson('textes.json', texts)).catch(() => {});
  return rows.map(m => ({ id: m.id, title: titleOf(m), year: m.year, format: m.format, cover: m.cover, album: (albumWith(m.id) || {}).id || null }));
}
async function addAnime(id) {
  id = Math.trunc(+id);
  if (!albumWith(id)) {
    if (save.animes.length >= pools.MAX_ADDED) throw new Error(`Tu as déjà ajouté ${pools.MAX_ADDED} animés, c'est le maximum.`);
    if (!added[id]) {
      const got = await pools.fetchMedias([id]);
      if (!got.length) throw new Error("Cet animé n'a pas encore de personnages avec une image.");
      await keep(got);
    }
    if (!save.animes.includes(id)) save.animes.push(id);
    rebuild();
    commit();
  }
  return { album: albumWith(id).id, state: state() };
}
// Seulement un animé ajouté par le joueur, et dont il n'a encore aucune carte
const removable = a => a.ids.every(id => save.animes.includes(id) && !pools.inBase(id)) && !ownedIn(a.id);
async function removeAlbum(albumId) {
  const a = pool.albums.find(x => x.id === +albumId);
  if (!a || !removable(a)) throw new Error('Cet album ne peut pas être retiré.');
  save.animes = save.animes.filter(id => !a.ids.includes(id));
  rebuild();
  commit();
  return { state: state() };
}

/* ------------------------------------ Boosters ------------------------------------ */
let THEMES = themes.list(pools.BASE, D.themes());
const albumChars = id => byAlbum.get(id) || [];

function openPack(kind, albumId) {
  const R = G.RULES;
  let chars = pool.chars, minLast = R.lastMinTier, price = 0, size = R.packSize;
  if (!chars.length) throw new Error(`${D.name} n'a pas encore de personnages.`);
  save.charges = G.charges(save.charges);
  if (kind === 'free') {
    if (save.charges.n < 1) throw new Error('Plus de booster gratuit pour le moment.');
    save.charges.n--;
  } else if (kind === 'daily') {
    if (save.daily === G.dayKey()) throw new Error("Tu as déjà ouvert le booster du jour.");
    const t = themes.daily(G.dayKey(), THEMES);
    if (t) chars = themes.charsOf(t, pool.medias.values(), chars, D.themes());
    minLast = R.dailyMinTier;
    save.daily = G.dayKey();
  } else if (kind === 'update') {
    if (!(save.updatePacks > 0)) throw new Error("Plus de booster Mise à jour : il en arrive un à chaque nouvelle version d'AniDeck.");
    save.updatePacks--;
    minLast = R.updateMinTier;
    size = R.updateSize;
  } else if (kind === 'bonus') {
    if (!(save.bonusPacks > 0)) throw new Error('Plus de booster bonus : réussis une mission de la semaine pour en gagner.');
    save.bonusPacks--;
    minLast = R.dailyMinTier;
  } else if (kind === 'watch') {
    // les nouveaux animés finis d'abord ; la réserve (animés finis avant) : 5 par jour
    const list = save.watchPacks || [];
    let i = list.findIndex(w => w.media === +albumId && !w.past);
    if (i < 0) i = list.findIndex(w => w.media === +albumId);
    const a = i >= 0 && albumWith(list[i].media);
    if (!a) throw new Error("Ce booster AniWatch n'est plus disponible.");
    if (list[i].past) aniwatch.usePast(save, G.dayKey());
    save.watchPacks = save.watchPacks.filter((_, k) => k !== i);
    chars = albumChars(a.id);
    size = R.watchSize;
  } else if (kind === 'mix') price = R.mixPrice;
  else if (kind === 'album') {
    chars = albumChars(+albumId);
    if (chars.length < R.packSize) throw new Error('Cet album est trop petit pour avoir son booster.');
    price = G.albumPrice(chars);
  } else throw new Error('Booster inconnu.');
  if (save.shards < price) throw new Error(`Il te manque ${price - save.shards} éclats.`);
  save.shards -= price;

  const sure = kind !== 'album' && kind !== 'watch' && save.pity >= R.pity - 1 && chars.some(c => c.tier === 5);
  const cards = G.draw(chars, rng, { minLast, sure, size });
  // carte du mois : peut tomber dans n'importe quel booster sauf ceux d'un album, à la place de la première carte
  const mc = monthCard();
  if (mc && kind !== 'album' && kind !== 'watch' && cards.length && !cards.some(c => c.id === mc.id) && rng() * 100 < R.monthOdds) cards[0] = mc;
  save.pity = cards.some(c => c.tier === 5) ? 0 : save.pity + 1;
  save.opened++;
  const out = cards.map(({ series, ...c }) => {
    const x = { ...c, ...(rng() * 100 < R.holo ? { holo: 1 } : {}) };
    return { ...x, isNew: G.addCard(save, withAlbum(x)), ...(mc && c.id === mc.id ? { month: true } : {}) };
  });
  G.track(save, 'opened');
  G.track(save, 'fresh', out.filter(c => c.isNew).length);
  G.track(save, 'shiny', out.filter(c => c.holo).length);
  if (kind === 'album') G.track(save, 'albums');
  commit();
  ednidLink.addStat(D.stat + '_opened', 1).catch(() => {});
  return { cards: out, state: state() };
}
const withAlbum = c => { const a = pool.albums.find(x => x.id === c.album); return { ...c, albumTitle: a ? titleOf(a) : '' }; };

// Nouvelle version lancée : un booster « Mise à jour » (gardé dans la collection, donc suivi d'un PC à l'autre)
function grantUpdate() {
  if (!G.grantUpdate(save, app.getVersion())) return;
  commit();
  send('succes', [`${D.name} ${app.getVersion()} : un booster Mise à jour de ${G.RULES.updateSize} cartes t'attend`]);
}

/* ------------------------------------ AniWatch ------------------------------------ */
let watching = false;
async function checkAniwatch() {
  if (D.id !== 'anime' || watching || (save.userId && !pulled)) return; // AniDeck seulement ; collection en ligne pas encore lue
  watching = true;
  try {
    const list = aniwatch.scan(app.getPath('appData'));
    if (!list) return;
    const first = save.watchV !== aniwatch.V;
    const fresh = aniwatch.fresh(save, list);
    const got = [];
    for (const a of fresh) {
      let album = a.ids.map(albumWith).find(Boolean);
      // animés finis avant : seulement ceux qui ont déjà un album (pas des centaines d'ajouts d'un coup),
      // et pas deux fois le même album s'il a déjà un booster en attente
      if (a.past && (!album || (save.watchPacks || []).some(w => albumWith(w.media) === album))) { aniwatch.reward(save, a, null, null); continue; }
      if (!album) {
        try { await addAnime(a.media); album = albumWith(a.media); } catch (e) { if (!/personnages|maximum/.test(e.message)) continue; } // hors ligne : on réessaiera
      }
      if (aniwatch.reward(save, a, album ? album.ids[0] : null, album ? titleOf(album) : null)) got.push(titleOf(album));
    }
    if (first || fresh.length) commit();
    if (got.length) { send('succes', got.length > 3 ? [`AniWatch : ${got.length} boosters d'animés finis t'attendent`] : got.map(t => `Fini dans AniWatch : un booster ${t} t'attend`)); send('state', state()); }
  } finally { watching = false; }
}

/* ---------------------------------- Carte du mois ---------------------------------- */
// Une Légendaire ou Mythique des animés livrés avec le jeu : la même pour tout le monde
let basePool = null; // animés livrés avec le jeu seulement (Anidle, carte du mois)
let monthKey_ = '', monthCard_ = null;
function monthCard() {
  const key = G.monthKey();
  if (key !== monthKey_) {
    basePool = basePool || pools.assemble(pools.BASE);
    const list = basePool.chars.filter(c => c.tier >= 4 && c.image);
    const pin = D.id === 'anime' && list.find(x => x.id === G.MONTH_CARDS[key]);
    const id = pin ? String(pin.id) : G.pickStable(D.id + '-carte-du-mois-' + key, list.map(c => String(c.id)));
    const c = list.find(x => String(x.id) === id);
    monthKey_ = key;
    monthCard_ = c || null;
  }
  return monthCard_ && (({ series, ...c }) => c)(monthCard_);
}

/* ------------------------------------- Anidle ------------------------------------- */
// Seulement les animés livrés avec le jeu : le même personnage pour tout le monde, quels que soient les ajouts
let anidleDay = '', anidleAnswer = null;
function anidleToday() {
  const day = G.dayKey();
  if (day !== anidleDay) {
    basePool = basePool || pools.assemble(pools.BASE);
    anidleDay = day;
    anidleAnswer = anidle.answerOf(day, basePool.chars);
  }
  if (!anidleAnswer) throw new Error("Pas d'Anidle aujourd'hui.");
  const a = anidleAnswer, album = basePool.albums.find(x => x.id === a.album);
  const { series, ...card } = a;
  return { day, answer: { ...card, albumTitle: album ? titleOf(album) : '' }, clues: anidle.clues(a, album && { ...album, title: titleOf(album) }, t => G.TIERS[t - 1].name, D.themes(), D) };
}
function anidleState() {
  const t = anidleToday();
  return anidle.view(save, t.day, t.answer, t.clues);
}
function anidleGuess(name) {
  const t = anidleToday();
  name = String(name || '').trim();
  if (name && !anidle.known(name, [...basePool.chars, ...pool.chars])) throw new Error('Personnage inconnu : choisis un nom dans la liste.');
  const before = (save.anidle && save.anidle.day === t.day ? save.anidle.tries : []).map(anidle.norm);
  if (name && before.includes(anidle.norm(name))) throw new Error('Tu as déjà proposé ce personnage.');
  const g = anidle.play(save, t.day, t.answer, name);
  if (g.won) G.track(save, 'anidle');
  commit();
  if (g.won) ednidLink.addStat(D.stat + '_anidle', 1).catch(() => {});
  return { anidle: anidleState(), state: state() };
}
const anidleSuggest = q => { anidleToday(); return anidle.suggest(q, [...basePool.chars, ...pool.chars]); };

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
    const r = await cloud.pullSave(account, D.table);
    onlineState = r.ok ? 'ok' : r.reason;
    pulled = r.ok;
    const old = r.ok && r.save && !G.current(r.save); // collection en ligne d'avant la remise à zéro : jamais reprise
    if (old) {
      if (!save.since && G.isEmpty(save)) save = { ...G.newSeason(r.save), userId: uid };
      r.save = null;
      save.updatedAt = save.updatedAt || Date.now();
    }
    if (r.ok && r.save && (r.save.updatedAt || 0) > (save.updatedAt || 0)) save = { ...G.emptySave(), ...r.save, userId: uid };
    else if ((r.ok || r.reason === 'missing-table') && G.isEmpty(save) && !(r.save && !G.isEmpty({ ...G.emptySave(), ...r.save })) && !G.isEmpty(local)) {
      save = { ...local, userId: uid };
      fs.rmSync(file(saveName(null)), { force: true });
    }
    writeJson(saveName(uid), save);
    if (r.ok && (old || !G.isEmpty(save))) await pushNow();
  } else if (!uid) {
    onlineState = 'no-account';
    pulled = false;
    if (save.userId) save = loadSave(null);
  }
  rebuild();
  grantUpdate();
  await checkAniwatch().catch(() => {});
  // totaux du classement et défis d'album : calculés aussi pour une collection d'avant la 1.1
  if ((pulled || !uid) && !G.isEmpty(save) && G.cleanShowcase(save.showcase).owned !== Object.keys(save.cards).length) commit();
  if (uid && onlineState === 'ok') await syncTrades();
  send('state', state());
  fetchAdded();
}

let tradeRows = [];
let people = new Map();
async function syncTrades() {
  if (!save.userId || !cloud.usable(account)) return { ok: false, reason: 'no-account' };
  const owner = save.userId, deck = D;
  const r = await cloud.trades(account, Object.keys(save.escrow), deck.table);
  if (save.userId !== owner || D !== deck) return { ok: false, reason: 'no-account' };
  if (!r.ok) return r;
  r.rows = r.rows.filter(t => !G.isStale(save, t));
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
  // give : identifiants, ou { id, holo } pour choisir l'exemplaire brillant
  const give = [...new Map((giveIds || []).map(x => { const id = Math.trunc(+(x && x.id) || +x), holo = !!(x && x.holo); return [id + ':' + holo, { id, holo }]; })).values()];
  if (!give.length || give.length > 5 || (wantCards || []).length > 5) throw new Error('Choisis entre 1 et 5 cartes à donner.');
  if (!cloud.usable(account)) must({ ok: false, reason: 'no-account' });
  must(await cloud.trades(account, [], D.table)); // serveur prêt, avant de mettre les cartes de côté
  if (give.some(c => !G.has(save, c))) throw new Error("Tu n'as plus une de ces cartes.");
  const t = { id: crypto.randomUUID(), to, give: give.map(c => G.oneCard({ ...save.cards[c.id], tier: tierOf(c.id) }, c.holo)), want: (wantCards || []).map(c => G.oneCard(c, c.holo)) };
  give.forEach(c => G.takeCard(save, c.id, c.holo));
  save.escrow[t.id] = { give: t.give, at: Date.now() };
  commit();
  const r = await cloud.createTrade(account, t, D.table);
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
  if (answer === 'accepted' && t.want.some(c => !G.has(save, c))) throw new Error("Tu n'as pas toutes les cartes demandées.");
  const r = await cloud.answerTrade(account, id, answer, D.table);
  await syncTrades();
  must(r);
  return true;
}

/* ------------------------------------- Vitrine ------------------------------------- */
function setShowcase(ids, title) {
  G.setShowcase(save, (Array.isArray(ids) ? ids : []).map(Number), title, tierOf);
  commit();
  return { state: state() };
}
async function friendShowcases() {
  const f = must(await cloud.friends(account)).rows;
  const r = must(await cloud.showcases(account, f.map(p => p.id), D.table)).rows;
  return f.filter(p => r.has(p.id) && r.get(p.id).cards.some(Boolean)).map(p => { const s = r.get(p.id); return { ...p, showcase: { ...s, cards: s.cards.map(c => c && { ...c, tier: (byId.get(c.id) || c).tier }) } }; });
}
// Tant que la fonction SQL n'existe pas : soi et ses amis seulement
async function ranking() {
  let r = await cloud.ranking(account, D.table), all = r.ok;
  if (!r.ok && r.reason === 'missing-table') {
    const f = must(await cloud.friends(account)).rows;
    const s = must(await cloud.showcases(account, f.map(p => p.id), D.table)).rows;
    r = { ok: true, rows: f.filter(p => s.has(p.id)).map(p => ({ ...p, ...s.get(p.id) })) };
  }
  const me = { name: myName() || 'Moi', avatar: (account && account.user && account.user.avatarUrl) || '', ...save.showcase, id: save.userId, me: true };
  const rows = [...must(r).rows.filter(p => p.id !== save.userId), me].filter(p => p.owned);
  return { all, rows: rows.map(({ id, name, avatar, owned, top, holo, albums, me: m }) => ({ id, name, avatar, owned, top, holo, albums, me: !!m })) };
}
const myName = () => (save.userId && account && account.user && (account.user.displayName || account.user.username)) || '';
async function copyShowcase(r) {
  const [w, h] = win.getContentSize();
  const n = k => Math.round(Number(r && r[k]) || 0);
  const box = { x: Math.max(0, n('x')), y: Math.max(0, n('y')), width: Math.min(w, n('width')), height: Math.min(h, n('height')) };
  if (box.width < 10 || box.height < 10) throw new Error("L'image n'a pas pu être créée.");
  const img = await win.webContents.capturePage(box);
  if (img.isEmpty()) throw new Error("L'image n'a pas pu être créée.");
  clipboard.writeImage(img);
}

/* -------------------------------------- IPC -------------------------------------- */
function state() {
  const c = G.charges(save.charges);
  const daily = themes.daily(G.dayKey(), THEMES);
  const anime = D.id === 'anime', now = Date.now();
  return {
    deck: decks.view(D), decks: decks.IDS.map(id => decks.view(decks.get(id))),
    version: app.getVersion(), tiers: G.TIERS, rules: G.RULES, online: onlineState, signedIn: !!save.userId,
    total: pool.chars.length, works: pools.BASE.length,
    albums: pool.albums.map(a => { const l = albumChars(a.id); return { id: a.id, title: titleOf(a), cover: a.cover, year: a.year, genres: a.genres, size: l.length, have: ownedIn(a.id), removable: removable(a), reward: G.albumReward(l.length), done: a.ids.some(id => save.completed[id]), price: l.length >= G.RULES.packSize ? G.albumPrice(l) : 0 }; }),
    save: { cards: Object.values(save.cards).map(x => ({ ...x, tier: tierOf(x.id), spare: G.spare(x) })), shards: save.shards, opened: save.opened, pity: save.pity, reset: !!save.since && !save.opened, showcase: save.showcase },
    me: myName(),
    charges: { n: c.n, next: c.n >= G.RULES.maxCharges ? null : c.at + G.RULES.rechargeMs },
    daily: { theme: daily, done: save.daily === G.dayKey() },
    update: save.updatePacks || 0,
    month: (() => { const mc = monthCard(); return mc && { card: withAlbum(mc), key: G.monthKey(), quest: G.quest(save, now, D.quest), have: !!save.cards[mc.id], alt: !!(save.cards[mc.id] && save.cards[mc.id].alt) }; })(),
    bonus: save.bonusPacks || 0,
    missions: G.missions(save, now, D.missions),
    dailyQuests: G.daily(save, now, D.daily),
    watch: !anime ? [] : (save.watchPacks || []).map(w => { const a = albumWith(w.media); return a && { media: w.media, title: titleOf(a), cover: a.cover, past: !!w.past }; }).filter(Boolean),
    watchLeft: aniwatch.pastLeft(save, G.dayKey()), watchPerDay: aniwatch.PAST_PER_DAY,
    aniwatch: anime && aniwatch.linked(app.getPath('appData')),
    anidle: { done: !!(save.anidle && save.anidle.day === G.dayKey() && anidle.over(save.anidle)), best: anidle.REWARDS[0], tries: anidle.MAX_TRIES, streak: anidle.streak(save, G.dayKey()) },
  };
}
// Fiches déjà ouvertes : gardées sur le PC, rien n'est redemandé à AniList
let sheets = {};
const GENDER = { Male: 'Masculin', Female: 'Féminin', 'Non-binary': 'Non binaire' };
async function sheet(id) {
  if (!save.cards[id]) throw new Error("Obtiens d'abord cette carte pour lire sa fiche.");
  const known = byId.get(+id);
  const series = known ? known.series.map(x => titleOf(pool.medias.get(x))) : [];
  if (sheets[id]) return { ...sheets[id], series };
  if (D.id === 'jeux') return gameSheet(+id, series);
  const c = await anilist.character(+id);
  const en = anilist.cleanDescription(c.description);
  let text = en, translated = !en;
  try {
    const r = await translate.toFrench(texts, 'c' + id, en);
    if (r.fr) { text = r.fr; translated = true; }
    if (!r.cached) writeJson('textes.json', texts);
  } catch { /* hors ligne : texte anglais */ }
  const b = c.dateOfBirth || {};
  const animes = ((c.media && c.media.edges) || []).map(e => ({ id: e.node.id, title: e.node.title }));
  await frtitles.lookup(texts, animes).then(r => r.added && writeJson('textes.json', texts)).catch(() => {});
  const voice = ((c.media && c.media.edges) || []).flatMap(e => e.voiceActors || [])[0];
  const out = {
    native: c.name.native || '', text, translated,
    facts: [
      ['Âge', c.age], ['Genre', GENDER[c.gender] || c.gender], ['Groupe sanguin', c.bloodType],
      ['Anniversaire', b.month && b.day ? new Date(2000, b.month - 1, b.day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''],
      ['Voix japonaise', voice && voice.name.full], ['Apparaît dans', [...new Set(animes.map(titleOf))].join('\n')],
    ].filter(f => f[1]),
  };
  if (translated) { sheets[id] = out; writeJson('fiches.json', sheets); } // pas traduit : on réessaiera
  return { ...out, series };
}

// GameDeck : fiche livrée avec le jeu (ressources/fiches-jeux.json, début de l'article Wikipédia) ; celles qui
// n'existent qu'en anglais sont traduites une fois puis gardées
let gameFacts = null;
async function gameSheet(id, series) {
  gameFacts = gameFacts || (() => { try { return require('./ressources/fiches-jeux.json'); } catch { return {}; } })();
  const f = gameFacts[id] || {};
  let text = f.text || '', translated = !text || !!f.fr;
  if (text && !f.fr) {
    try {
      const r = await translate.toFrench(texts, D.chars + id, text);
      if (r.fr) { text = r.fr; translated = true; }
      if (!r.cached) writeJson('textes.json', texts);
    } catch { /* hors ligne : texte anglais */ }
  }
  const out = { native: '', text, translated, facts: [['Genre', GENDER[f.gender] || '']].filter(x => x[1]) };
  if (translated) { sheets[id] = out; writeJson(D.file + 'fiches.json', sheets); }
  return { ...out, series };
}

/* ------------------------------- AniDeck / GameDeck ------------------------------- */
// Tout ce qui appartient au jeu de cartes affiché est relu : collection, personnages, fiches, Anidle, carte du mois…
function loadDeck(id) {
  D = decks.get(id);
  pools = poolMod.make(D);
  THEMES = themes.list(pools.BASE, D.themes());
  added = readJson(D.file + 'ajouts.json', {});
  sheets = readJson(D.file + 'fiches.json', {});
  gone = new Set();
  basePool = null; monthKey_ = ''; monthCard_ = null; anidleDay = ''; anidleAnswer = null;
  tradeRows = [];
  pulled = false;
  save = loadSave(null);
  rebuild();
}
let switching = null;
async function switchDeck(id) {
  if (!decks.DECKS[id]) throw new Error('Jeu de cartes inconnu.');
  if (!decks.isOpen(id)) throw new Error(`${decks.DECKS[id].name} arrive bientôt.`);
  writeJson('choix.json', { deck: id }); // rouvert au prochain lancement
  if (id === D.id) return state();
  while (switching) await switching;
  switching = (async () => {
    if (syncing) await syncing.catch(() => {});
    if (pushTimer) await pushNow().catch(() => {}); // dernière collection de l'autre jeu envoyée
    loadDeck(id);
    await syncAccount().catch(() => {});
    if (win && !win.isDestroyed()) win.setTitle(D.name);
  })().finally(() => { switching = null; });
  await switching;
  return state();
}

function registerIpc() {
  const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
    try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  handle('state', () => state());
  handle('deck:switch', switchDeck);
  handle('pack:open', openPack);
  handle('cards:recycle', ids => {
    const before = save.recycled;
    const mc = monthCard();
    const gain = G.recycle(save, tierOf, ids ? ids.map(Number) : null, mc ? mc.id : 0);
    G.track(save, 'recycled', save.recycled - before);
    if (gain) commit();
    return { gain, state: state() };
  });
  handle('cards:sheet', sheet);
  handle('friends', async () => must(await cloud.friends(account)).rows);
  handle('friends:cards', async id => { const r = must(await cloud.friendCards(account, id, D.table)); return { plays: r.plays, cards: r.cards.map(c => ({ ...c, tier: (byId.get(c.id) || c).tier })) }; });
  handle('showcase:set', setShowcase);
  handle('showcase:friends', friendShowcases);
  handle('showcase:copy', copyShowcase);
  handle('ranking', ranking);
  handle('anidle', anidleState);
  handle('anidle:guess', anidleGuess);
  handle('anidle:suggest', anidleSuggest);
  handle('album', id => albumChars(+id).map(({ series, ...c }) => c));
  // Personnages de tous les albums dont le nom contient la recherche (accents et majuscules ignorés)
  handle('chars:search', q => {
    const n = anidle.norm(q);
    if (n.length < 2) return [];
    return pool.chars.filter(c => anidle.norm(c.name).includes(n)).sort((a, b) => !anidle.norm(a.name).startsWith(n) - !anidle.norm(b.name).startsWith(n) || b.tier - a.tier).slice(0, 60).map(({ series, ...c }) => withAlbum(c));
  });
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
    width: 1320, height: 860, minWidth: 980, minHeight: 640, title: D.name, autoHideMenuBar: true,
    backgroundColor: process.env.EDNID_THEME === 'light' ? '#f4f1ea' : '#14130f', icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) e.preventDefault(); });
}

// Ouvert sans le launcher : il relance AniDeck avec le compte connecté, cette copie se ferme.
const parLauncher = require('./src/lanceur').relancerParLeLauncher({ app, id: 'anideck' });
const gotLock = !parLauncher && app.requestSingleInstanceLock();
if (!gotLock) app.exit(0);
app.on('second-instance', (_e, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); if (ednid) ednid.handleArgv(argv); });

app.whenReady().then(() => {
  if (!gotLock) return;
  if (process.platform === 'win32') app.setAppUserModelId('com.ednidfactory.anideck');
  const f = (...a) => net.fetch(...a);
  for (const m of [anilist, cloud, translate, frtitles]) m.setFetch(f);
  DATA_DIR = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  texts = readJson('textes.json', {});
  const choix = readJson('choix.json', {}).deck;
  loadDeck(decks.isOpen(choix) ? choix : 'anime');
  registerIpc();
  ednid = ednidLink.bindElectron({ ipcMain, getWindow: () => win, nativeImage });
  createWindow();
  win.webContents.once('did-finish-load', async () => {
    await syncAccount().catch(() => {});
    await fetchAdded();
  });
  setInterval(() => {
    if (switching) return;
    if (pulled) syncTrades().catch(() => {});
    else if (save.userId && onlineState !== 'missing-table') syncAccount().catch(() => {});
    fetchAdded();
    checkAniwatch().catch(() => {});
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
