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

test("lancement sans le launcher : chemin d'Ednid Factory lu dans le registre", () => {
  const { exeFromCommand, relancerParLeLauncher } = require('../src/lanceur');
  assert.strictEqual(exeFromCommand('"C:\\Users\\X\\AppData\\Local\\Programs\\ednid-factory\\Ednid Factory.exe" "%1"'), 'C:\\Users\\X\\AppData\\Local\\Programs\\ednid-factory\\Ednid Factory.exe');
  assert.strictEqual(exeFromCommand(''), null);
  // jamais de relance hors Windows, en « npm start », ni quand le launcher l'a déjà lancé
  assert.strictEqual(relancerParLeLauncher({ app: { isPackaged: false }, id: 'anideck' }), false);
});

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
  for (const k of T.KINDS.filter(k => k !== 'platform')) assert.ok(list[k].length >= 4, k); // plateformes : GameDeck seulement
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
  assert.deepStrictEqual([H, G.RULES.maxCharges], [3600 * 1000, 10]); // un par heure, 10 en réserve
  assert.strictEqual(G.charges(null, 0).n, 10);
  assert.deepStrictEqual(G.charges({ n: 2, at: 0 }, 2.5 * H), { n: 4, at: 2 * H });
  assert.strictEqual(G.charges({ n: 2, at: 0 }, 100 * H).n, 10);
  assert.deepStrictEqual(G.charges({ n: 1, at: 500 }, 100), { n: 1, at: 100 });
});
test('booster « Mise à jour » : 8 cartes différentes, une Épique ou mieux, un par nouvelle version', () => {
  const R = G.RULES;
  for (let i = 0; i < 2000; i++) {
    const p = G.draw(chars, rng, { size: R.updateSize, minLast: R.updateMinTier });
    assert.strictEqual(new Set(p.map(c => c.id)).size, 8);
    assert.ok(p.some(c => c.tier >= 3));
  }
  const s = G.emptySave();
  assert.ok(G.grantUpdate(s, '1.1.0')); // premier lancement
  assert.ok(!G.grantUpdate(s, '1.1.0'));
  assert.ok(!G.grantUpdate(s, '1.0.9')); // retour à une ancienne version : rien
  assert.ok(G.grantUpdate(s, '1.1.1'));
  assert.ok(G.grantUpdate(s, '1.10.0'));
  assert.ok(!G.grantUpdate(s, '1.9.0'));
  assert.deepStrictEqual([s.updatePacks, s.seenVersion], [3, '1.10.0']);
  for (let v = 2; v < 12; v++) G.grantUpdate(s, v + '.0.0');
  assert.strictEqual(s.updatePacks, R.updateMax);
});
test('Anidle : même personnage pour tous, Épique ou mieux, indices un par un, éclats', () => {
  const A = require('../src/anidle');
  const pool = chars.map(c => ({ ...c, image: 'https://s4.anilist.co/x.png', role: 'MAIN', name: 'Prénom' + c.id + ' Nom' }));
  const a = A.answerOf('2026-12-15', pool);
  assert.ok(a.tier >= 3);
  assert.strictEqual(A.answerOf('2026-12-15', pool.slice().reverse()).id, a.id);
  assert.ok(new Set(Array.from({ length: 20 }, (_, i) => A.answerOf('2026-12-' + String(i + 1).padStart(2, '0'), pool).id)).size > 15);
  const all = A.clues(a, { id: 1, title: 'Cowboy Bebop', year: 1998, genres: ['Action'] }, t => G.TIERS[t - 1].name);
  assert.strictEqual(all.length, A.MAX_TRIES);
  assert.strictEqual(all[1].text, 'Cowboy Bebop · Sunrise · 1998'); // l'animé dès le 2e indice
  assert.strictEqual(A.clues({ ...a, name: 'Touko Sakurai' }, null, t => G.TIERS[t - 1].name)[5].text, 'T _ _ _ o   S _ _ _ _ _ i');
  // noms : accents, majuscules et ordre ignorés
  assert.ok(A.sameName('misaka MIKOTO', 'Mikoto Misaka') && A.sameName('Élise', 'elise') && !A.sameName('', '') && !A.sameName('Mikoto', 'Mikoto Misaka'));
  const s = G.emptySave(), day = '2026-12-15';
  let v = A.view(s, day, a, all);
  assert.deepStrictEqual([v.clues.length, v.answer, v.done], [1, null, false]);
  A.play(s, day, a, 'Personne');
  A.play(s, day, a, ''); // passer
  v = A.view(s, day, a, all);
  assert.deepStrictEqual([v.clues.length, v.done], [3, false]);
  A.play(s, day, a, a.name.split(' ').reverse().join(' '));
  v = A.view(s, day, a, all);
  assert.deepStrictEqual([v.won, v.gain, s.shards, v.answer.id, v.clues.length], [true, A.REWARDS[2], A.REWARDS[2], a.id, A.MAX_TRIES]);
  assert.throws(() => A.play(s, day, a, a.name), /demain/);
  // le lendemain : nouvelle partie ; six erreurs : perdu, sans éclats
  for (let i = 0; i < A.MAX_TRIES; i++) A.play(s, '2026-12-16', a, 'x');
  v = A.view(s, '2026-12-16', a, all);
  assert.deepStrictEqual([v.done, v.won, s.shards], [true, false, A.REWARDS[2]]);
  // propositions : Épique ou mieux seulement
  assert.ok(A.suggest('prénom1', pool).length > 0 && A.suggest('prénom1', pool).every(n => pool.find(c => c.name === n).tier >= 3));
  assert.ok(!A.known('Prénom999 Nom', pool) && A.known('nom prenom1', pool));
});
test("Anidle : série de jours d'affilée, bonus plafonné, remise à zéro", () => {
  const A = require('../src/anidle');
  const a = { id: 1, name: 'Mikoto Misaka', tier: 5 };
  const s = G.emptySave();
  const days = ['2026-12-01', '2026-12-02', '2026-12-03'];
  days.forEach(d => A.play(s, d, a, a.name));
  assert.deepStrictEqual([A.streak(s, '2026-12-03'), A.streak(s, '2026-12-04'), A.streak(s, '2026-12-05')], [3, 3, 0]);
  assert.strictEqual(s.shards, 3 * A.REWARDS[0] + 10 + 20);
  assert.strictEqual(A.streakBonus(50), 60);
  A.play(s, '2026-12-05', a, a.name); // jour manqué : la série repart de 1, sans bonus
  assert.deepStrictEqual([s.anidleStreak.n, s.anidle.bonus], [1, 0]);
  assert.strictEqual(A.streak(s, '2027-01-01'), 0);
  // passage d'un mois et d'une année
  const t = G.emptySave();
  A.play(t, '2026-12-31', a, a.name); A.play(t, '2027-01-01', a, a.name);
  assert.strictEqual(t.anidleStreak.n, 2);
});
test('missions de la semaine : compteurs du lundi, un booster bonus par mission, une seule fois', () => {
  const s = G.emptySave(), mon = new Date(2026, 11, 14, 9).getTime(), sun = new Date(2026, 11, 20, 22).getTime();
  assert.strictEqual(G.weekKey(mon), '2026-12-14');
  assert.strictEqual(G.weekKey(sun), '2026-12-14');
  G.track(s, 'opened', 14, mon);
  assert.strictEqual(G.completeMissions(s, mon).length, 0);
  G.track(s, 'opened', 1, sun); G.track(s, 'anidle', 5, sun);
  assert.deepStrictEqual(G.completeMissions(s, sun).map(m => m.id), ['boosters', 'anidle']);
  assert.strictEqual(G.completeMissions(s, sun).length, 0);
  assert.strictEqual(s.bonusPacks, 2);
  const next = sun + 3 * 3600 * 1000; // lundi suivant
  assert.ok(G.missions(s, next).every(m => !m.done && !m.n));
});
test('AniWatch : animés finis seulement, ceux finis avant dans la réserve (5 par jour)', () => {
  const W = require('../src/aniwatch');
  const lib = { animes: [
    { title: 'Fini', anilistId: 1, seasons: [{ episodes: [{ id: 'a' }, { id: 'b' }] }] },
    { title: 'En cours', anilistId: 2, seasons: [{ episodes: [{ id: 'c' }, { id: 'd' }] }] },
    { title: 'Sans fiche', anilistId: null, seasons: [{ episodes: [{ id: 'e' }] }] },
    { title: 'Saisons', anilistId: null, seasons: [{ anilist: { id: 4 }, episodes: [{ id: 'f' }] }] },
  ] };
  const prog = { a: { watched: true }, b: { watched: true }, c: { watched: true }, e: { watched: true }, f: { watched: true } };
  assert.deepStrictEqual(W.finished(lib, prog).map(a => a.media), [1, 4]);
  const s = G.emptySave();
  // premier passage : les animés déjà finis comptent aussi, marqués « past » (réserve)
  const first = W.fresh(s, W.finished(lib, prog));
  assert.deepStrictEqual(first.map(a => [a.media, a.past]), [[1, true], [4, true]]);
  first.forEach(a => W.reward(s, a, a.media, 'x'));
  assert.ok(s.watchPacks.every(w => w.past));
  // sauvegarde de la 1.2/1.3 (animés finis notés sans booster) : ils sont repris une fois
  const old = { ...G.emptySave(), watchDone: [1, 4], watchV: 0 };
  assert.strictEqual(W.fresh(old, W.finished(lib, prog)).length, 2);
  assert.strictEqual(W.fresh(old, W.finished(lib, prog)).length, 2); // pas encore récompensés
  prog.d = { watched: true };
  const f = W.fresh(s, W.finished(lib, prog));
  assert.deepStrictEqual(f.map(a => [a.media, !!a.past]), [[2, false]]);
  assert.ok(W.reward(s, f[0], 2, 'En cours'));
  assert.deepStrictEqual([W.fresh(s, W.finished(lib, prog)).length, s.watchPacks.length, s.watchPacks[2].past], [0, 3, undefined]);
  // réserve : 5 par jour
  for (let i = 0; i < W.PAST_PER_DAY; i++) W.usePast(s, '2026-12-15');
  assert.throws(() => W.usePast(s, '2026-12-15'), /demain/);
  assert.strictEqual(W.pastLeft(s, '2026-12-16'), W.PAST_PER_DAY);
});
test('carte du mois : quête qui la garantit une fois, édition spéciale gardée, doublons ×2', () => {
  const s = G.emptySave(), now = new Date(2026, 11, 15, 12).getTime(), card = { id: 42, name: 'Mikoto', tier: 5 };
  assert.strictEqual(G.monthKey(now), '2026-12');
  G.track(s, 'opened', 40, now); G.track(s, 'anidle', 7, now);
  assert.ok(!G.completeQuest(s, card, now));
  G.track(s, 'anidle', 1, now);
  assert.ok(G.completeQuest(s, card, now));
  assert.ok(!G.completeQuest(s, card, now));
  assert.deepStrictEqual([s.cards[42].n, s.cards[42].alt], [1, '2026-12']);
  G.addCard(s, card); G.addCard(s, card); // l'édition spéciale reste
  assert.strictEqual(s.cards[42].alt, '2026-12');
  assert.strictEqual(G.oneCard(s.cards[42]).alt, undefined); // pas dans un échange
  G.setShowcase(s, [42], '', () => 5);
  assert.strictEqual(s.showcase.cards[0].alt, '2026-12'); // mais visible dans la vitrine
  assert.strictEqual(G.recycle(s, () => 5, null, 42), 2 * 200 * G.RULES.monthRecycle);
  assert.ok(G.quest(s, new Date(2027, 0, 2).getTime()).steps.every(q => !q.n)); // nouveau mois
});
test('quêtes du jour : remises à zéro à minuit, éclats une seule fois', () => {
  const s = G.emptySave(), t = new Date(2026, 11, 15, 10).getTime();
  G.track(s, 'opened', 3, t); G.track(s, 'recycled', 9, t);
  assert.deepStrictEqual(G.completeDaily(s, t).map(q => q.id), ['j-boosters']);
  assert.strictEqual(s.shards, 30);
  G.track(s, 'recycled', 1, t);
  assert.deepStrictEqual(G.completeDaily(s, t).map(q => q.id), ['j-recyclage']);
  assert.strictEqual(G.completeDaily(s, t).length, 0);
  assert.strictEqual(s.shards, 50);
  assert.ok(G.daily(s, new Date(2026, 11, 16, 0, 5).getTime()).every(q => !q.n && !q.done)); // lendemain
  assert.strictEqual(s.week.recycled, 10); // la semaine compte aussi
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
  assert.strictEqual(succes.update(s, () => 5, full).length, succes.defsOf('anime').length);
  assert.strictEqual(succes.update(s, () => 5, full).length, 0);
  // GameDeck : ses propres succès, sur sa propre collection, avec son platine
  const g = { ...G.emptySave(), opened: 100, recycled: 100, traded: 1, cards: s.cards };
  const got = succes.update(g, () => 5, full, 'jeux').map(a => a.id);
  assert.strictEqual(got.length, succes.defsOf('jeux').length);
  assert.ok(got.every(id => id.startsWith('gd-')) && got.includes('gd-platine'));
  assert.strictEqual(succes.defsOf('anime').length + succes.defsOf('jeux').length, succes.DEFS.length);
});
test('GameDeck : quêtes à part, compteurs ajoutés sans casser une ancienne sauvegarde', () => {
  const s = G.emptySave();
  s.today = { key: G.dayKey(), opened: 0, anidle: 0, fresh: 0, recycled: 0, done: [] }; // sauvegarde d'avant GameDeck
  G.track(s, 'albums');
  G.track(s, 'opened', 4);
  assert.strictEqual(s.today.albums, 1);
  const done = G.completeDaily(s, Date.now(), G.GAME_DAILY).map(q => q.id);
  assert.deepStrictEqual(done.sort(), ['g-album', 'g-boosters']);
  assert.strictEqual(G.completeDaily(s).length, 1); // quête AniDeck « 3 boosters » : comptée à part
  assert.ok(G.GAME_DAILY.every(q => !G.DAILY.some(a => a.id === q.id)));
  G.track(s, 'shiny');
  assert.deepStrictEqual(G.completeMissions(s, Date.now(), G.GAME_MISSIONS).map(m => m.id), ['g-brillante']);
});
test('GameDeck : images Wikipédia et Fandom acceptées, autres sites refusés', () => {
  assert.ok(G.cardInfo({ id: 1, image: 'https://upload.wikimedia.org/wikipedia/en/a/a9/Mario.png' }).image);
  assert.ok(G.cardInfo({ id: 1, image: 'https://static.wikia.nocookie.net/zelda/images/a/ab/Link.png' }).image);
  assert.strictEqual(G.cardInfo({ id: 1, image: 'https://exemple.com/a.jpg' }).image, '');
});
test('GameDeck : albums et raretés avec ses propres données', () => {
  const P = require('../src/pool');
  const decks = require('../src/decks');
  const deck = { ...decks.DECKS.jeux, base: () => [], fixed: () => ({ 7: 2 }), groups: () => [{ name: 'Mario', ids: [1, 2] }] };
  const p = P.make(deck);
  const ch = (id, role) => ({ id, name: 'P' + id, image: 'https://upload.wikimedia.org/x.jpg', role });
  const all = p.assemble([
    { id: 1, title: { romaji: 'Super Mario Bros.' }, year: 1985, genres: [], relations: [], characters: [ch(5, 'MAIN'), ch(6, 'MAIN'), ch(7, 'MAIN')] },
    { id: 2, title: { romaji: 'Super Mario 64' }, year: 1996, genres: [], relations: [], characters: [ch(5, 'MAIN'), ch(8, 'SUPPORTING')] },
  ]);
  assert.strictEqual(all.albums.length, 1);
  assert.strictEqual(all.albums[0].name, 'Mario');
  assert.strictEqual(all.chars.find(c => c.id === 7).tier, 2); // correction à la main
  assert.deepStrictEqual(all.chars.find(c => c.id === 5).series, [1, 2]);
  assert.rejects(() => p.fetchMedias([1]));
});
console.log(`${n} tests OK`);
