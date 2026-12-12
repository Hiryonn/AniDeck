// Personnages du jeu : 150 animés de départ (75 au plus venus d'AniRate, le reste parmi les plus connus),
// 15 personnages par animé, plus ceux que le joueur ajoute lui-même par la recherche. AniList interdit
// de copier son catalogue en masse : on ne demande que ce qui sert au jeu, une fois par semaine.
// https://docs.anilist.co/guide/terms-of-use
'use strict';
const fs = require('fs');
const path = require('path');
const G = require('./cards');
const anilist = require('./anilist');
const cloud = require('./cloud');

const VERSION = 4; // à augmenter quand le calcul change : la liste gardée sur le PC est refaite
const BASE_ANIMES = 150;
const FROM_LISTS = 75; // au plus : une très longue liste AniRate ne doit pas chasser les séries connues
const MAX_ADDED = 300; // animés ajoutés par un joueur

// Liste AniRate de ce PC (lecture seule) : sert sans compte
function localAniRate(appData = process.env.APPDATA) {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(appData || '', 'AniRate', 'data', f), 'utf8')); } catch { return {}; } };
  return Object.values(read('list.json').entries || {}).filter(e => e && e.id && e.status !== 'PLANNING');
}
const fetchMedias = async ids => (await anilist.casts(ids)).filter(m => !m.isAdult && m.characters.length);

/** Albums, personnages et raretés à partir des animés (sans réseau) */
function assemble(medias) {
  const albumOf = G.groupAlbums(medias);
  const albums = new Map();
  const chars = new Map();
  // les animés de départ d'abord : un personnage garde le rôle et l'album de la première saison
  for (const m of medias.slice().sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.id - b.id)) {
    const aid = albumOf.get(m.id);
    if (!albums.has(aid)) albums.set(aid, { id: aid, title: m.title, cover: m.cover, year: m.year, genres: m.genres, ids: [] });
    albums.get(aid).ids.push(m.id);
    for (const [place, c] of m.characters.entries()) {
      const old = chars.get(c.id);
      if (old) { if (c.role === 'MAIN' && old.album === aid && old.role !== 'MAIN') Object.assign(old, { role: 'MAIN', place }); continue; }
      chars.set(c.id, { id: c.id, name: c.name, image: c.image, role: c.role, album: aid, place });
    }
  }
  const casts = new Map();
  for (const c of chars.values()) { if (!casts.has(c.album)) casts.set(c.album, []); casts.get(c.album).push(c); }
  const tiers = new Map();
  for (const cast of casts.values()) for (const [id, t] of G.castTiers(cast)) tiers.set(id, t);
  return { medias, albums: [...albums.values()], chars: [...chars.values()].map(({ place, ...c }) => ({ ...c, tier: tiers.get(c.id) })) };
}
/** Même liste avec ces animés en plus (ou en moins) */
const withMedias = (pool, more) => ({ ...pool, ...assemble([...pool.medias.filter(m => !more.some(x => x.id === m.id)), ...more]) });
const without = (pool, ids) => ({ ...pool, ...assemble(pool.medias.filter(m => !ids.includes(m.id))) });

async function build(acc, added = [], local = localAniRate()) {
  let ids = cloud.usable(acc) ? await cloud.popular(acc, FROM_LISTS) : [];
  const online = ids.length > 0;
  if (!online) ids = local.sort((a, b) => (b.score || 0) - (a.score || 0)).map(e => e.id);
  ids = [...new Set(ids)].slice(0, FROM_LISTS);
  ids = [...new Set([...ids, ...await anilist.popularIds(BASE_ANIMES)])].slice(0, BASE_ANIMES);
  const base = ids.slice();
  return { v: VERSION, week: G.weekKey(), online, builtAt: Date.now(), base, ...assemble(await fetchMedias([...new Set([...ids, ...added])])) };
}

module.exports = { VERSION, MAX_ADDED, fetchMedias, assemble, withMedias, without, build, localAniRate };
