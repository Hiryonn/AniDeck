// Sauvegarde et échanges contre un faux serveur en mémoire, sans fenêtre ni vrai compte :
//   electron test/en-ligne.js <dossier de travail>
//   electron test/en-ligne.js --saison <dossier de travail>   remise à zéro des anciennes collections
'use strict';
const Module = require('module');
const electron = require('electron');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { app } = electron;
const OUT = path.resolve(process.argv[process.argv.length - 1]);
const DATA = path.join(OUT, 'userdata', 'data');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
app.setPath('userData', path.join(OUT, 'userdata'));
process.env.EDNID_GAME_ID = 'anideck';
process.env.EDNID_DATA_DIR = path.join(OUT, 'launcher');

const G = require('../src/cards');
const { BASE } = require('../src/pool');
const chars = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: 'P' + (i + 1), image: '', role: 'MAIN', album: 1, tier: (i % 5) + 1 }));
BASE.splice(0, BASE.length, { id: 1, title: { romaji: 'A' }, year: 2000, genres: ['Action'], cover: '', relations: [], characters: chars.map(({ id, name, image, role }) => ({ id, name, image, role })) }); // un seul animé de départ
const local = G.emptySave();
for (const id of [1, 2, 3]) G.addCard(local, chars[id - 1]);
local.updatedAt = 1000;
const SAISON = process.argv.includes('--saison');
const ancienne = { v: 1, cards: local.cards, shards: 500, opened: 12, pity: 3, animes: [], unlocked: { 'premier-paquet': '2026-12-12T00:00:00Z' }, escrow: {}, done: [], updatedAt: Date.now() + 1e6 };
fs.writeFileSync(path.join(DATA, SAISON ? 'save-moi.json' : 'save-local.json'), JSON.stringify(SAISON ? ancienne : local));

const db = { saves: {}, trades: [], down: false, pushes: 0 };
const reply = (status, data) => ({ ok: status < 300, status, text: async () => (data === undefined ? '' : JSON.stringify(data)), json: async () => data });
async function fakeFetch(url, o = {}) {
  if (url === 'https://graphql.anilist.co') {
    const { query } = JSON.parse(o.body);
    const m = { id: 900, title: { romaji: 'Rare' }, seasonYear: 1999, genres: ['Drama'], coverImage: {}, relations: { edges: [] }, characters: { edges: Array.from({ length: 6 }, (_, i) => ({ role: i ? 'SUPPORTING' : 'MAIN', node: { id: 9000 + i, name: { full: 'R' + i }, image: { large: 'https://s4.anilist.co/r.png' } } })) } };
    return { ...reply(200, { data: { Page: { media: [m] } } }), headers: { get: () => null }, query };
  }
  if (!url.startsWith('https://faux/')) throw new Error('hors ligne');
  if (db.down) throw new Error('coupé');
  const q = decodeURIComponent(url.split('/rest/v1/')[1]);
  const body = o.body ? JSON.parse(o.body) : null;
  if (q.startsWith('anideck_saves') && o.method === 'POST') { db.saves[body[0].user_id] = body[0].save; db.pushes++; return reply(201); }
  if (q.startsWith('anideck_saves?select=cards')) { const s = db.saves[q.split('eq.')[1]]; return reply(200, s ? [{ cards: s.cards, season: s.season }] : []); }
  if (q.startsWith('anideck_saves?select=user_id')) return reply(200, q.split('in.(')[1].slice(0, -1).split(',').filter(id => db.saves[id]).map(id => ({ user_id: id, showcase: db.saves[id].showcase, season: db.saves[id].season })));
  if (q.startsWith('anideck_saves')) { const s = db.saves[q.split('eq.')[1]]; return reply(200, s ? [{ save: s }] : []); }
  if (q.startsWith('anideck_trades') && o.method === 'POST') { db.trades.push({ ...body[0], from_user: 'moi', status: 'pending', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }); return reply(201); }
  if (q.startsWith('anideck_trades')) return reply(200, db.trades);
  if (q === 'rpc/anideck_answer') {
    const t = db.trades.find(x => x.id === body.trade && x.status === 'pending');
    if (!t) return reply(400, { code: 'P0001', message: 'Cet échange est déjà terminé.' });
    t.status = body.answer;
    return reply(204);
  }
  if (q === 'rpc/anideck_ranking' && db.ranking) { assert.strictEqual(body.season, String(G.SEASON)); return reply(200, db.ranking); }
  if (q.startsWith('friendships')) return reply(200, [{ requester: 'ami', addressee: 'moi' }]);
  if (q.startsWith('profiles')) return reply(200, [{ id: 'ami', username: 'Léa' }]);
  return reply(404, {});
}
class HiddenWindow extends electron.BrowserWindow {
  constructor(o = {}) { super({ ...o, show: false, webPreferences: { ...(o.webPreferences || {}), offscreen: true } }); }
}
const patched = new Proxy(electron, { get: (t, k) => (k === 'BrowserWindow' ? HiddenWindow : k === 'net' ? { fetch: fakeFetch } : t[k]) });
const load = Module._load;
const account = { signedIn: true, user: { id: 'moi', username: 'Moi' }, supabase: { url: 'https://faux', anonKey: 'k', accessToken: 't' } };
Module._load = function (req, ...rest) {
  if (req === 'electron') return patched;
  if (/ednid-crash$/.test(req)) return { install() {} };
  const m = load.call(this, req, ...rest);
  return /ednid-link$/.test(req) ? { ...m, getAccount: async () => account, addStat: async () => {}, bindElectron: () => null } : m;
};
let win = null;
app.on('browser-window-created', (_e, w) => { win = w; });
db.down = true; // premier démarrage : serveur injoignable
require('../main.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const js = c => win.webContents.executeJavaScript(c, true);
async function until(c) { for (let i = 0; i < 60; i++) { if (await js(c).catch(() => false)) return; await sleep(200); } throw new Error('délai dépassé : ' + c); }
const mine = () => js(`api.state().then(r => Object.fromEntries(r.data.save.cards.map(c => [c.id, c.n])))`);
const sync = async () => { await js(`api.accountChanged()`); await sleep(700); };
const saved = () => JSON.parse(fs.readFileSync(path.join(DATA, 'save-moi.json'), 'utf8'));

app.whenReady().then(async () => {
  let code = 0;
  try {
    while (!win) await sleep(50);
    if (SAISON) {
      const jour = n => new Date(Date.now() + n * 864e5).toISOString();
      db.saves.moi = ancienne; db.saves.ami = ancienne;
      db.trades.push({ id: 'v1', from_user: 'ami', to_user: 'moi', give: [G.cardInfo(chars[9])], want: [], status: 'accepted', created_at: jour(-1), updated_at: jour(-1) });
      db.trades.push({ id: 'v2', from_user: 'ami', to_user: 'moi', give: [G.cardInfo(chars[9])], want: [], status: 'pending', created_at: jour(-1), updated_at: jour(-1) });
      await until('!!S && S.online === "network"');
      db.down = false;
      await sync();
      let st = (await js('api.state()')).data;
      assert.deepStrictEqual([st.save.cards.length, st.save.shards, st.save.opened, st.save.reset, st.charges.n, st.online], [0, 0, 0, true, 6, 'ok'], 'tout repart de zéro');
      assert.deepStrictEqual([db.saves.moi.season, Object.keys(db.saves.moi.cards).length, Object.keys(db.saves.moi.unlocked).length], [G.SEASON, 0, 1], 'en ligne aussi, succès gardés');
      assert.strictEqual(JSON.parse(fs.readFileSync(path.join(DATA, `save-moi-avant-saison-${G.SEASON}.json`))).opened, 12, 'copie de l\'ancienne collection');
      assert.strictEqual((await js('api.trades()')).data.length, 0, 'anciens échanges cachés');
      assert.strictEqual((await js(`api.friendCards('ami')`)).data.cards.length, 0, 'ancien deck d\'un ami caché');
      await js(`go('packs')`); await sleep(500);
      fs.writeFileSync(path.join(OUT, 'saison.png'), (await win.webContents.capturePage()).toPNG());
      assert.ok((await js(`api.open('free')`)).ok);
      db.saves.moi = ancienne; // un autre PC resté en 1.0.2 renvoie l'ancien deck
      account.signedIn = false; await sync();
      account.signedIn = true; await sync(); // relit la collection en ligne
      assert.strictEqual((await js('api.state()')).data.save.opened, 1, 'l\'ancien deck ne revient pas');
      assert.strictEqual(saved().opened, 1);
      assert.strictEqual(db.saves.moi.opened, 1, 'et il est remplacé en ligne');
      console.log('saison : OK');
      return app.exit(0);
    }
    await until('!!S && S.online === "network"');
    assert.strictEqual(db.pushes, 0, 'serveur injoignable : rien envoyé');
    db.down = false;
    await sync();
    assert.deepStrictEqual(await mine(), { 1: 1, 2: 1, 3: 1 }, 'collection sans compte reprise');
    assert.ok(!fs.existsSync(path.join(DATA, 'save-local.json')), 'et pas laissée en double');
    assert.deepStrictEqual(Object.keys(db.saves.moi.cards), ['1', '2', '3']);

    // je propose : ma carte est mise de côté, puis l'ami accepte
    db.saves.ami = { season: G.SEASON, cards: { 50: { ...G.cardInfo(chars[49]), n: 1 } } };
    assert.strictEqual((await js(`api.friendCards('ami')`)).data.cards[0].tier, 3);
    assert.ok((await js(`api.offer('ami', [1], [{ id: 50, name: 'P50' }])`)).ok);
    assert.deepStrictEqual(await mine(), { 2: 1, 3: 1 });
    db.trades[0].status = 'accepted';
    await js('api.trades()');
    assert.deepStrictEqual(await mine(), { 2: 1, 3: 1, 50: 1 });
    await js('api.trades()');
    assert.deepStrictEqual(await mine(), { 2: 1, 3: 1, 50: 1 }, 'appliqué une seule fois');

    // j'annule : la carte revient
    await js(`api.offer('ami', [2], [])`);
    await js('api.trades()');
    assert.ok((await js(`api.answer('${db.trades[1].id}', 'cancelled')`)).ok);
    assert.deepStrictEqual(await mine(), { 2: 1, 3: 1, 50: 1 });

    // l'ami propose : j'accepte
    db.trades.push({ id: 'x3', from_user: 'ami', to_user: 'moi', give: [G.cardInfo(chars[9])], want: [G.cardInfo(chars[2])], status: 'pending', created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    const list = await js('api.trades()');
    assert.strictEqual(list.data.find(t => t.id === 'x3').other.name, 'Léa');
    assert.ok((await js(`api.answer('x3', 'accepted')`)).ok);
    assert.deepStrictEqual(await mine(), { 2: 1, 10: 1, 50: 1 });
    assert.ok(!(await js(`api.answer('x3', 'accepted')`)).ok, 'pas deux fois');
    assert.deepStrictEqual(Object.keys(db.saves.moi.cards), ['2', '10', '50'], 'sauvegarde en ligne à jour');
    assert.deepStrictEqual(saved().escrow, {});

    // carte que je n'ai pas
    db.trades.push({ id: 'x4', from_user: 'ami', to_user: 'moi', give: [G.cardInfo(chars[8])], want: [G.cardInfo(chars[70])], status: 'pending', created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    await js('api.trades()');
    assert.ok(!(await js(`api.answer('x4', 'accepted')`)).ok);
    assert.strictEqual(db.trades[3].status, 'pending');

    // carte d'un animé absent de ma liste : sa rareté est gardée
    db.trades.push({ id: 'x5', from_user: 'ami', to_user: 'moi', give: [{ id: 5555, name: 'Ailleurs', tier: 4 }], want: [], status: 'pending', created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    await js('api.trades()');
    assert.ok((await js(`api.answer('x5', 'accepted')`)).ok);
    assert.strictEqual((await js('api.state()')).data.save.cards.find(c => c.id === 5555).tier, 4);

    // ajouter n'importe quel animé, le retrouver en ligne, puis le retirer
    assert.strictEqual((await js(`api.searchAnimes('rare')`)).data[0].album, null);
    const add = await js('api.addAnime(900)');
    assert.ok(add.ok, add.error);
    assert.strictEqual(add.data.state.albums.length, 2);
    assert.strictEqual((await js('api.album(900)')).data.length, 6);
    assert.strictEqual((await js(`api.searchAnimes('rare')`)).data[0].album, 900);
    await sync();
    await sleep(10500); // envoi groupé de la sauvegarde
    assert.deepStrictEqual(db.saves.moi.animes, [900]);
    assert.ok(!(await js('api.removeAlbum(1)')).ok, 'un album de départ reste');
    assert.strictEqual((await js('api.removeAlbum(900)')).data.state.albums.length, 1);

    // vitrine : la mienne est envoyée, celle d'un ami s'affiche, une carte donnée la quitte
    assert.deepStrictEqual((await js('api.friendShowcases()')).data, []);
    assert.ok((await js(`api.setShowcase([50, 10], 'Mes stars')`)).ok);
    db.saves.ami.showcase = { title: '<img src=x>', cards: [G.cardInfo(chars[49])], owned: 1, top: 0 };
    await js(`api.state().then(r => setState(r.data))`);
    await js(`go('showcase')`); await until(`document.querySelectorAll('.vitrine').length === 2`);
    assert.strictEqual(await js(`document.querySelector('#fv h2').textContent`), '<img src=x>');
    assert.ok((await js(`(async () => { document.querySelector('[data-slot="2"]').click(); document.querySelector('#pl [data-put="50"]').click(); await new Promise(r => setTimeout(r, 400)); return S.save.showcase.cards.map(c => c && c.id); })()`)).join() === ',10,50,,,,,,', 'déplacée');
    await js(`api.offer('ami', [50], [])`);
    await sleep(300);
    assert.strictEqual(db.saves.moi.showcase.cards.filter(Boolean).map(c => c.id).join(), '10');

    // brillantes : la normale et la brillante d'un même personnage s'échangent séparément
    db.trades.push({ id: 'h1', from_user: 'ami', to_user: 'moi', give: [G.oneCard(chars[9], true)], want: [], status: 'accepted', created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    await js('api.trades()');
    const dix = async () => { const c = (await js('api.state()')).data.save.cards.find(x => x.id === 10); return [c.n, c.holo || 0]; };
    const avant = await dix();
    assert.strictEqual(avant[1], 1, 'brillante reçue');
    await js(`api.state().then(r => setState(r.data)).then(() => go('trades', { friend: { id: 'ami', name: 'Léa' }, give: [], want: [], friendCards: null }))`);
    await until(`!!document.querySelector('[data-pick="give"][data-id="10h"]')`);
    await js(`document.querySelector('[data-pick="give"][data-id="10h"]').click()`);
    await js(`document.querySelector('[data-offer]').click()`); await sleep(600);
    assert.strictEqual(db.trades[db.trades.length - 1].give[0].holo, 1);
    assert.deepStrictEqual(await dix(), [avant[0] - 1, 0]);

    // classement : amis seulement tant que la fonction SQL manque, puis tous les profils publics
    db.saves.ami.showcase = { owned: 80, top: 9, albums: 2, holo: 3, cards: [] };
    await js(`go('ranking')`); await until(`document.querySelectorAll('.rank li').length === 2`);
    assert.ok(await js(`document.querySelector('.rank li').textContent.includes('Léa') && document.querySelector('#rs').textContent.startsWith('Toi et tes amis')`));
    db.ranking = [{ id: 'ami', name: 'Léa', avatar: null, owned: 80, top: 9, albums: 2, holo: 3 }, { id: 'x', name: '<b>Zoé</b>', avatar: '', owned: 300, top: 4, albums: 2, holo: 0 }, { id: 'moi', name: 'Moi', avatar: '', owned: 1, top: 0, albums: 0, holo: 0 }, { id: 'y', name: 'Tom', owned: 120, top: 1, albums: 1, holo: 1 }];
    await js(`go('ranking')`); await until(`document.querySelectorAll('.rank li').length === 4`);
    assert.deepStrictEqual(await js(`[...document.querySelectorAll('.pos')].map(x => x.textContent)`), ['1', '1', '3', '4'], 'égalité');
    fs.writeFileSync(path.join(OUT, 'classement.png'), (await win.webContents.capturePage()).toPNG());
    await js(`document.querySelector('[data-rank="top"]').click()`); await until(`(document.querySelector('.rank li') || {}).textContent?.includes('Léa')`);

    await js(`go('trades')`); await until(`document.querySelectorAll('.trade').length > 2`);
    fs.writeFileSync(path.join(OUT, 'echanges.png'), (await win.webContents.capturePage()).toPNG());
    await js(`document.querySelector('[data-friend]').click()`); await until(`document.querySelectorAll('.side').length === 2`); await sleep(300);
    fs.writeFileSync(path.join(OUT, 'proposer.png'), (await win.webContents.capturePage()).toPNG());
    console.log('en ligne : OK');
  } catch (e) { code = 1; console.log('ERREUR', e.stack); }
  app.exit(code);
});
