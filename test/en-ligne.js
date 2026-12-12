// Sauvegarde et échanges contre un faux serveur en mémoire, sans fenêtre ni vrai compte :
//   electron test/en-ligne.js <dossier de travail>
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
BASE.splice(0, BASE.length, 1); // un seul animé de départ
const chars = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: 'P' + (i + 1), image: '', role: 'MAIN', album: 1, tier: (i % 5) + 1 }));
fs.writeFileSync(path.join(DATA, 'personnages.json'), JSON.stringify({ v: require('../src/pool').VERSION, none: {}, albums: [{ id: 1, title: { romaji: 'A' }, genres: ['Action'], cover: '', ids: [1] }], chars, 
  medias: [{ id: 1, at: Date.now(), title: { romaji: 'A' }, year: 2000, genres: ['Action'], cover: '', relations: [], characters: chars.map(({ id, name, image, role }) => ({ id, name, image, role })) }] }));
const local = G.emptySave();
for (const id of [1, 2, 3]) G.addCard(local, chars[id - 1]);
local.updatedAt = 1000;
fs.writeFileSync(path.join(DATA, 'save-local.json'), JSON.stringify(local));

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
  if (q.startsWith('anideck_saves?select=cards')) { const s = db.saves[q.split('eq.')[1]]; return reply(200, s ? [{ cards: s.cards }] : []); }
  if (q.startsWith('anideck_saves')) { const s = db.saves[q.split('eq.')[1]]; return reply(200, s ? [{ save: s }] : []); }
  if (q.startsWith('anideck_trades') && o.method === 'POST') { db.trades.push({ ...body[0], from_user: 'moi', status: 'pending', updated_at: new Date().toISOString() }); return reply(201); }
  if (q.startsWith('anideck_trades')) return reply(200, db.trades);
  if (q === 'rpc/anideck_answer') {
    const t = db.trades.find(x => x.id === body.trade && x.status === 'pending');
    if (!t) return reply(400, { code: 'P0001', message: 'Cet échange est déjà terminé.' });
    t.status = body.answer;
    return reply(204);
  }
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
    await until('!!S && S.online === "network"');
    assert.strictEqual(db.pushes, 0, 'serveur injoignable : rien envoyé');
    db.down = false;
    await sync();
    assert.deepStrictEqual(await mine(), { 1: 1, 2: 1, 3: 1 }, 'collection sans compte reprise');
    assert.ok(!fs.existsSync(path.join(DATA, 'save-local.json')), 'et pas laissée en double');
    assert.deepStrictEqual(Object.keys(db.saves.moi.cards), ['1', '2', '3']);

    // je propose : ma carte est mise de côté, puis l'ami accepte
    db.saves.ami = { cards: { 50: { ...G.cardInfo(chars[49]), n: 1 } } };
    assert.strictEqual((await js(`api.friendCards('ami')`)).data.cards[0].tier, chars[49].tier);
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
    db.trades.push({ id: 'x3', from_user: 'ami', to_user: 'moi', give: [G.cardInfo(chars[9])], want: [G.cardInfo(chars[2])], status: 'pending', updated_at: new Date().toISOString() });
    const list = await js('api.trades()');
    assert.strictEqual(list.data.find(t => t.id === 'x3').other.name, 'Léa');
    assert.ok((await js(`api.answer('x3', 'accepted')`)).ok);
    assert.deepStrictEqual(await mine(), { 2: 1, 10: 1, 50: 1 });
    assert.ok(!(await js(`api.answer('x3', 'accepted')`)).ok, 'pas deux fois');
    assert.deepStrictEqual(Object.keys(db.saves.moi.cards), ['2', '10', '50'], 'sauvegarde en ligne à jour');
    assert.deepStrictEqual(saved().escrow, {});

    // carte que je n'ai pas
    db.trades.push({ id: 'x4', from_user: 'ami', to_user: 'moi', give: [G.cardInfo(chars[8])], want: [G.cardInfo(chars[70])], status: 'pending', updated_at: new Date().toISOString() });
    await js('api.trades()');
    assert.ok(!(await js(`api.answer('x4', 'accepted')`)).ok);
    assert.strictEqual(db.trades[3].status, 'pending');

    // carte d'un animé absent de ma liste : sa rareté est gardée
    db.trades.push({ id: 'x5', from_user: 'ami', to_user: 'moi', give: [{ id: 5555, name: 'Ailleurs', tier: 4 }], want: [], status: 'pending', updated_at: new Date().toISOString() });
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

    await js(`go('trades')`); await until(`document.querySelectorAll('.trade').length > 2`);
    fs.writeFileSync(path.join(OUT, 'echanges.png'), (await win.webContents.capturePage()).toPNG());
    await js(`document.querySelector('[data-friend]').click()`); await until(`document.querySelectorAll('.side').length === 2`); await sleep(300);
    fs.writeFileSync(path.join(OUT, 'proposer.png'), (await win.webContents.capturePage()).toPNG());
    console.log('en ligne : OK');
  } catch (e) { code = 1; console.log('ERREUR', e.stack); }
  app.exit(code);
});
