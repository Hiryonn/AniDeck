// Tests sans Electron ni réseau : node test/run.js
'use strict';
const assert = require('assert');
const G = require('../src/cards');
const anilist = require('../src/anilist');
const succes = require('../src/succes');
let n = 0;
const test = (name, fn) => { try { fn(); n++; } catch (e) { console.error('✗ ' + name); throw e; } };
let seed = 7;
const rng = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const chars = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, tier: i < 60 ? 5 : i < 150 ? 4 : i < 350 ? 3 : i < 650 ? 2 : 1, name: 'P' + (i + 1) }));
const autoTiers = cast => G.castTiers(cast, {}); // sans les corrections faites à la main

test("raretés : importance dans la série", () => {
  const cast = [...Array(8).fill('MAIN'), ...Array(10).fill('SUPPORTING'), 'BACKGROUND'].map((role, i) => ({ id: 1e7 + i, role, place: i }));
  assert.deepStrictEqual([...autoTiers(cast).values()], [5, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1]);
  // petit groupe de principaux, série pas réglée à la main : tous héros
  assert.deepStrictEqual([...autoTiers([...Array(4).fill('MAIN'), 'SUPPORTING'].map((role, i) => ({ id: 1e7 + i, role, place: i }))).values()], [5, 5, 5, 5, 3]);
  // longue franchise : le premier rôle de chaque série
  assert.deepStrictEqual([...autoTiers([0, 1, 2, 3, 0, 1].map((place, i) => ({ id: 1e7 + i, role: 'MAIN', place }))).values()].filter(t => t === 5).length, 2);
  // un principal passe devant un secondaire, même ajouté par une saison plus tardive
  const t = autoTiers([{ id: 1, role: 'SUPPORTING', place: 0 }, { id: 2, role: 'MAIN', place: 4 }, { id: 3, role: 'MAIN', place: 0 }]);
  assert.deepStrictEqual([t.get(3), t.get(2), t.get(1)], [5, 5, 3]);
  const hero = [...G.HEROES][0];
  assert.strictEqual(autoTiers([{ id: 1, role: 'MAIN', place: 0 }, { id: hero, role: 'MAIN', place: 3 }]).get(hero), 5);
  // plusieurs héros dans un album, même classés secondaires par AniList
  const to = autoTiers([{ id: 13701, role: 'MAIN', place: 0 }, { id: 1e7, role: 'MAIN', place: 1 }, { id: 13700, role: 'SUPPORTING', place: 6 }, { id: 13917, role: 'SUPPORTING', place: 7 }, { id: 1e7 + 1, role: 'SUPPORTING', place: 8 }]);
  assert.deepStrictEqual([13701, 13700, 13917, 1e7, 1e7 + 1].map(i => to.get(i)), [5, 5, 5, 4, 3]);
  // animé tiré d'un jeu : groupe de Vesperia en « Mythique », Raven au moins « Légendaire »
  const tv = autoTiers([{ id: 33861, role: 'MAIN', place: 1 }, ...[15811, 15810, 15814, 15813, 15815].map((id, i) => ({ id, role: 'SUPPORTING', place: i + 2 }))]);
  assert.deepStrictEqual([15811, 15810, 15814, 15813, 15815, 33861].map(i => tv.get(i)), [5, 5, 5, 5, 4, 4]);
  assert.ok([...G.LEADS].every(i => !G.HEROES.has(i)));
  assert.strictEqual(autoTiers([]).size, 0);
});
test('raretés corrigées à la main : elles passent avant les règles', () => {
  const fixed = require('../ressources/raretes.json');
  assert.ok(Object.values(fixed).every(t => [1, 2, 3, 4, 5].includes(t)));
  const t = G.castTiers([{ id: 1e7, role: 'MAIN', place: 0 }, { id: 1e7 + 1, role: 'BACKGROUND', place: 1 }], { [1e7]: 2, [1e7 + 1]: 5 });
  assert.deepStrictEqual([...t.values()], [2, 5]);
});
test('vitrine : seulement mes cartes, une fois chacune, à jour après un échange', () => {
  const s = G.emptySave();
  for (const c of chars.slice(58, 64)) G.addCard(s, c);
  const tierOf = id => chars[id - 1].tier;
  G.setShowcase(s, [60, 0, 60, 999, 61], '  Mes <b>favoris</b> '.padEnd(80, 'x'), tierOf);
  assert.deepStrictEqual(s.showcase.cards.map(c => c && c.id), [60, null, null, null, 61, null, null, null, null]);
  assert.deepStrictEqual([s.showcase.title.length, s.showcase.owned, s.showcase.top], [40, 6, 2]);
  G.takeCard(s, 60);
  G.refreshShowcase(s, tierOf);
  assert.deepStrictEqual([s.showcase.cards[0], s.showcase.cards[4].id, s.showcase.owned], [null, 61, 5]);
  // donnée venue d'un ami : jamais de forme inattendue
  for (const x of [null, 3, { cards: 'x' }, { title: {}, cards: [null, 5, { id: 'a' }, { id: 4, image: 'javascript:1' }] }]) assert.strictEqual(G.cleanShowcase(x).cards.length, G.SHOWCASE);
  assert.strictEqual(G.cleanShowcase({ cards: [{ id: 4, image: 'javascript:1' }] }).cards[0].image, '');
});
test('brillantes : comptées à part, jamais recyclées, échangées à part', () => {
  const s = G.emptySave(), c = { id: 1, name: 'A' };
  G.addCard(s, c); G.addCard(s, c); G.addCard(s, { ...c, holo: 1 }); G.addCard(s, { ...c, holo: 1 });
  assert.deepStrictEqual([s.cards[1].n, s.cards[1].holo, G.spare(s.cards[1])], [4, 2, 2]);
  assert.strictEqual(G.recycle(s, () => 3), 30);
  assert.deepStrictEqual([s.cards[1].n, s.cards[1].holo], [2, 2]);
  assert.ok(G.has(s, { id: 1, holo: 1 }) && !G.has(s, { id: 1 }));
  G.addCard(s, c);
  G.takeCard(s, 1); // la normale part d'abord
  assert.deepStrictEqual([s.cards[1].n, s.cards[1].holo], [2, 2]);
  G.takeCard(s, 1, true); G.takeCard(s, 1, true);
  assert.strictEqual(s.cards[1], undefined);
  // échange : la brillante arrive brillante ; un nombre inventé par un ami est borné
  const b = G.emptySave();
  G.settle(b, [{ id: 't', from: 'a', to: 'b', give: [G.oneCard(c, true)], want: [], status: 'accepted' }], 'b');
  assert.strictEqual(b.cards[1].holo, 1);
  assert.strictEqual(G.cleanCards([{ id: 1, n: 2, holo: 99 }])[0].holo, 2);
});
test("défi d'album : récompensé une seule fois, badge gardé", () => {
  const s = G.emptySave(), a = (o, x = {}) => [{ id: 10, ids: [10, 11], title: 'T', cover: 'https://s4.anilist.co/x.jpg', owned: o, total: 8, ...x }];
  assert.strictEqual(G.completeAlbums(s, a(7)).length, 0);
  assert.deepStrictEqual(G.completeAlbums(s, a(8)), [{ title: 'T', gain: 80 }]);
  assert.strictEqual(G.completeAlbums(s, a(8)).length, 0);
  assert.strictEqual(G.completeAlbums(s, a(8, { id: 5, ids: [5, 10] })).length, 0); // album réuni avec un autre
  assert.strictEqual(G.completeAlbums(s, [{ id: 3, ids: [3], owned: 4, total: 4 }]).length, 0);
  assert.strictEqual(s.shards, 80);
  G.refreshShowcase(s, () => 1);
  assert.deepStrictEqual([s.showcase.albums, s.showcase.badges[0].title], [1, 'T']);
  assert.strictEqual(G.cleanShowcase({ badges: [{ cover: 'javascript:1' }, 3] }).badges[0].cover, '');
});
test('booster du jour : thèmes fournis, variés, les mêmes pour tous', () => {
  const T = require('../src/themes'), P = require('../src/pool');
  const all = P.assemble(P.BASE), list = T.list(P.BASE);
  for (const k of T.KINDS) assert.ok(list[k].length >= 4, k);
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const t = T.daily(G.dayKey(Date.UTC(2026, 11, 15 + i, 12)), list), l = T.charsOf(t, P.BASE, all.chars);
    seen.add(t.name);
    assert.ok(l.length >= 40 && l.some(c => c.tier >= 3), t.name + ' ' + l.length);
  }
  assert.ok(seen.size > 35, seen.size);
});
test('remise à zéro : une seule fois, succès et animés gardés', () => {
  const old = { v: 1, cards: { 5: { id: 5, n: 2 } }, shards: 900, opened: 40, animes: [900], unlocked: { recycleur: 'x' }, escrow: { a: {} }, updatedAt: 999 };
  const s = G.newSeason(old, 5000);
  assert.ok(G.isEmpty(s) && G.current(s));
  assert.deepStrictEqual([s.shards, s.opened, s.animes, s.unlocked, s.escrow, s.since, s.updatedAt], [0, 0, [900], { recycleur: 'x' }, {}, 5000, 0]);
  assert.strictEqual(G.newSeason(s), s);
  assert.strictEqual(G.newSeason({ cards: {}, opened: 0 }, 5000).since, 0);
  // un ancien échange accepté ne redonne pas de carte, un nouveau si
  const t = (id, created) => ({ id, created, from: 'b', to: 'a', status: 'accepted', give: [{ id: 7, name: 'x', tier: 1 }], want: [] });
  assert.ok(!G.settle(s, [t('1', 4000)], 'a'));
  assert.ok(G.settle(s, [t('2', 6000)], 'a') && s.cards[7]);
});
test('tirage : 5 cartes différentes, dernière carte garantie', () => {
  for (let i = 0; i < 2000; i++) {
    const p = G.draw(chars, rng);
    assert.strictEqual(new Set(p.map(c => c.id)).size, 5);
    assert.ok(p[4].tier >= 2);
    assert.ok(G.draw(chars, rng, { minLast: 3 })[4].tier >= 3);
  }
  assert.strictEqual(G.draw(chars, rng, { sure: true })[4].tier, 5);
});
test('chances annoncées = chances réelles', () => {
  const seen = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 20000; i++) for (const c of G.draw(chars, rng).slice(0, 4)) seen[c.tier]++;
  for (const t of G.TIERS) assert.ok(Math.abs((seen[t.id] / 80000) * 100 - t.odds) < 0.7, t.name + ' ' + seen[t.id] / 800);
});
test('éclats : aucun booster payant ne rapporte plus que son prix en moyenne', () => {
  assert.ok(G.expectedValue(chars) < G.RULES.mixPrice);
  for (const set of [[5, 5, 5, 5, 5], [4, 4, 4, 5, 5], [1, 1, 1, 1, 5], [1, 1, 2, 4, 5, 5, 5], [1, 2, 3, 3, 4, 4, 4, 5]]) {
    const album = set.map((tier, i) => ({ id: i + 1, tier }));
    let sum = 0;
    for (let i = 0; i < 4000; i++) sum += G.draw(album, rng).reduce((v, c) => v + G.value(c.tier), 0);
    assert.ok(sum / 4000 <= G.albumPrice(album), `${set} : ${sum / 4000} > ${G.albumPrice(album)}`);
  }
});
test('boosters gratuits : recharge, plafond, horloge reculée', () => {
  const H = G.RULES.rechargeMs;
  assert.strictEqual(G.charges(null, 0).n, 6);
  assert.deepStrictEqual(G.charges({ n: 2, at: 0 }, 2.5 * H), { n: 4, at: 2 * H });
  assert.strictEqual(G.charges({ n: 2, at: 0 }, 100 * H).n, 6);
  assert.deepStrictEqual(G.charges({ n: 1, at: 500 }, 100), { n: 1, at: 100 });
});
test('dates : semaine du lundi, genre du jour stable et varié', () => {
  const g = ['A', 'B', 'C', 'D', 'E', 'F'];
  assert.strictEqual(G.pickOfDay('2026-12-12', g), G.pickOfDay('2026-12-12', g.slice().reverse()));
  assert.ok(new Set(Array.from({ length: 28 }, (_, i) => G.pickOfDay('2026-12-' + String(i + 1).padStart(2, '0'), g))).size >= 4);
});
test('recyclage : un exemplaire reste', () => {
  const s = G.emptySave();
  for (let i = 0; i < 3; i++) G.addCard(s, { id: 1, name: 'A' });
  G.addCard(s, { id: 2, name: 'B' });
  assert.strictEqual(G.recycle(s, () => 3), 30);
  assert.strictEqual(s.cards[1].n, 1); assert.strictEqual(s.shards, 30); assert.strictEqual(s.recycled, 2);
  assert.strictEqual(G.recycle(s, () => 3), 0);
});
const A = { id: 1, name: 'A' }, B = { id: 2, name: 'B' };
test('échange accepté : appliqué une seule fois de chaque côté', () => {
  const a = G.emptySave(), b = G.emptySave();
  a.escrow.t1 = { give: [A], at: 0 }; G.addCard(b, B);
  const t = [{ id: 't1', from: 'a', to: 'b', give: [A], want: [B], status: 'accepted' }];
  assert.ok(G.settle(a, t, 'a')); assert.ok(G.settle(b, t, 'b'));
  assert.ok(!G.settle(a, t, 'a')); assert.ok(!G.settle(b, t, 'b'));
  assert.deepStrictEqual(Object.keys(a.cards), ['2']); assert.deepStrictEqual(Object.keys(b.cards), ['1']);
  assert.strictEqual(a.traded + b.traded, 2);
});
test('échange refusé ou annulé : les cartes reviennent ; en attente : rien ne bouge', () => {
  const a = G.emptySave();
  a.escrow.t1 = { give: [A], at: 0 };
  const t = s => [{ id: 't1', from: 'a', to: 'b', give: [A], want: [], status: s }];
  assert.ok(!G.settle(a, t('pending'), 'a'));
  assert.ok(G.settle(a, t('declined'), 'a'));
  assert.deepStrictEqual(Object.keys(a.cards), ['1']); assert.strictEqual(a.traded, 0);
});
test("cartes venues d'un ami : nettoyées", () => {
  const [c] = G.cleanCards([{ id: '5"><b>', name: 'x' }, null, { id: '7', name: 'Z', image: 'javascript:1', n: '2', extra: 1 }]);
  assert.deepStrictEqual(c, { id: 7, name: 'Z', image: '', album: null, albumTitle: '', role: '', tier: 1, n: 2 });
});
test('albums : groupes faits à la main', () => {
  const m = (id, year, relations, ids) => ({ id, year, relations, characters: ids.map(i => ({ id: i })) });
  const groups = [{ ids: [10, 11] }, { ids: [20] }];
  // 20 lié à 10 par AniList et même casting : reste à part ; 30, absent des groupes, suit la série à laquelle il est lié
  const a = G.groupAlbums([m(10, 1979, [20], [1, 2, 3]), m(11, 1985, [], [9]), m(20, 1995, [10], [1, 2, 3]), m(30, 1996, [20], [5])], groups);
  assert.deepStrictEqual([10, 11, 20, 30].map(i => a.get(i)), [10, 10, 20, 20]);
});
test('personnages : une seule carte, avec ses séries', () => {
  const P = require('../src/pool');
  const all = P.assemble(P.BASE);
  assert.strictEqual(new Set(all.chars.map(c => c.id)).size, all.chars.length);
  const by = id => all.chars.find(c => c.id === id);
  const album = id => all.albums.find(a => a.id === by(id).album);
  assert.strictEqual(album(1335).name, 'Gundam');
  assert.strictEqual(album(9465).id, album(1335).id); // Banagher avec Amuro
  assert.notStrictEqual(album(99).id, album(1335).id); // Heero dans Gundam Wing
  assert.ok(by(1335).series.length > 3);
});
test('albums : saisons regroupées sous la première', () => {
  const c = ids => ids.map(id => ({ id }));
  const g = G.groupAlbums([{ id: 20, year: 2015, relations: [10], characters: c([1]) }, { id: 10, year: 2013, characters: c([1]) }, { id: 30, year: 2020, characters: c([7, 8, 9]) }, { id: 40, year: 2018, characters: c([7, 8, 9]) }, { id: 50, year: 2000, characters: c([1, 7]) }]);
  assert.deepStrictEqual([...g.values()], [10, 10, 40, 40, 50]);
});
test('biographie : sans révélation ni mise en forme', () => {
  assert.strictEqual(anilist.cleanDescription('__Âge:__ 10\n[Fern](https://x/y) est _là_. ~!Il meurt.!~'), 'Âge: 10\nFern est là.');
});
test('succès : déclarés et atteignables', () => {
  const s = G.emptySave();
  s.opened = 100; s.recycled = 100; s.traded = 1;
  for (let i = 1; i <= 500; i++) G.addCard(s, { id: i, name: 'x' });
  const full = Array.from({ length: 10 }, () => ({ owned: 5, total: 5 }));
  assert.strictEqual(succes.update(s, () => 5, full).length, succes.DEFS.length);
  assert.strictEqual(succes.update(s, () => 5, full).length, 0);
});
console.log(`${n} tests OK`);
