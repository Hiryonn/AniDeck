// Personnages du jeu : ceux des animés que les joueurs ont dans AniRate (120 animés au plus,
// 15 personnages par animé). AniList interdit de copier son catalogue en masse : on ne demande
// que ce qui sert au jeu, une fois par semaine. https://docs.anilist.co/guide/terms-of-use
'use strict';
const fs = require('fs');
const path = require('path');
const G = require('./cards');
const anilist = require('./anilist');
const cloud = require('./cloud');

const MAX_ANIMES = 120;
const MIN_ANIMES = 40; // en dessous, on complète avec des animés connus

// Liste et notes AniRate de ce PC (lecture seule) : servent sans compte
function localAniRate(appData = process.env.APPDATA) {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(appData || '', 'AniRate', 'data', f), 'utf8')); } catch { return {}; } };
  const entries = Object.values(read('list.json').entries || {}).filter(e => e && e.id && e.status !== 'PLANNING');
  return { entries, characters: Object.values(read('characters.json')).filter(c => c && c.id) };
}

async function build(acc, local = localAniRate()) {
  let ids = cloud.usable(acc) ? await cloud.popular(acc, MAX_ANIMES) : [];
  const online = ids.length > 0;
  if (!online) ids = local.entries.sort((a, b) => (b.score || 0) - (a.score || 0)).map(e => e.id).slice(0, MAX_ANIMES);
  if (ids.length < MIN_ANIMES) ids = [...new Set([...ids, ...await anilist.popularIds(50)])];
  const medias = (await anilist.casts(ids)).filter(m => !m.isAdult && m.characters.length);

  let means = online ? await cloud.animeVotes(acc, medias.map(m => m.id)) : null;
  if (!means) means = new Map(local.entries.filter(e => e.score).map(e => [e.id, { mean: e.score }]));

  const albumOf = G.groupAlbums(medias);
  const albums = new Map();
  const chars = new Map();
  // les animés de départ d'abord : un personnage garde le rôle et l'album de la première saison
  for (const m of medias.slice().sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.id - b.id)) {
    const aid = albumOf.get(m.id);
    if (!albums.has(aid)) albums.set(aid, { id: aid, title: m.title, cover: m.cover, year: m.year, genres: m.genres });
    const mean = (means.get(m.id) || {}).mean || 0;
    for (const [place, c] of m.characters.entries()) {
      const old = chars.get(c.id);
      if (old) { old.mean = Math.max(old.mean, mean); if (c.role === 'MAIN' && old.album === aid) old.role = 'MAIN'; continue; }
      chars.set(c.id, { id: c.id, name: c.name, image: c.image, role: c.role, album: aid, mean, place });
    }
  }
  const list = [...chars.values()];
  let votes = cloud.usable(acc) ? await cloud.characterVotes(acc, list.map(c => c.id)) : null;
  // pas encore de votes en ligne : ceux de ce PC
  if (!votes) votes = new Map(local.characters.map(c => [c.id, { scored: c.score ? 1 : 0, mean: c.score || 0, favourites: c.favourite ? 1 : 0 }]));
  const tiers = G.assignTiers(list.map(c => ({ id: c.id, rating: G.rating(c.role, c.mean, votes.get(c.id), c.place) })));
  return {
    v: 1, week: G.weekKey(), online, builtAt: Date.now(),
    albums: [...albums.values()],
    chars: list.map(({ mean, place, ...c }) => ({ ...c, tier: tiers.get(c.id) })),
  };
}

module.exports = { build, localAniRate };
