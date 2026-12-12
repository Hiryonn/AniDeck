// Personnages du jeu : ceux des animés que les joueurs ont dans AniRate (120 animés au plus,
// 15 personnages par animé). AniList interdit de copier son catalogue en masse : on ne demande
// que ce qui sert au jeu, une fois par semaine. https://docs.anilist.co/guide/terms-of-use
'use strict';
const fs = require('fs');
const path = require('path');
const G = require('./cards');
const anilist = require('./anilist');
const cloud = require('./cloud');

const VERSION = 3; // à augmenter quand le calcul change : la liste gardée sur le PC est refaite
const MAX_ANIMES = 120;
const MIN_ANIMES = 40; // en dessous, on complète avec des animés connus

// Liste AniRate de ce PC (lecture seule) : sert sans compte
function localAniRate(appData = process.env.APPDATA) {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(appData || '', 'AniRate', 'data', f), 'utf8')); } catch { return {}; } };
  return Object.values(read('list.json').entries || {}).filter(e => e && e.id && e.status !== 'PLANNING');
}

async function build(acc, local = localAniRate()) {
  let ids = cloud.usable(acc) ? await cloud.popular(acc, MAX_ANIMES) : [];
  const online = ids.length > 0;
  if (!online) ids = local.sort((a, b) => (b.score || 0) - (a.score || 0)).map(e => e.id).slice(0, MAX_ANIMES);
  if (ids.length < MIN_ANIMES) ids = [...new Set([...ids, ...await anilist.popularIds(50)])];
  const medias = (await anilist.casts(ids)).filter(m => !m.isAdult && m.characters.length);

  const albumOf = G.groupAlbums(medias);
  const albums = new Map();
  const chars = new Map();
  // les animés de départ d'abord : un personnage garde le rôle et l'album de la première saison
  for (const m of medias.slice().sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.id - b.id)) {
    const aid = albumOf.get(m.id);
    if (!albums.has(aid)) albums.set(aid, { id: aid, title: m.title, cover: m.cover, year: m.year, genres: m.genres });
    for (const [place, c] of m.characters.entries()) {
      const old = chars.get(c.id);
      if (old) { if (c.role === 'MAIN' && old.album === aid && old.role !== 'MAIN') Object.assign(old, { role: 'MAIN', place }); continue; }
      chars.set(c.id, { id: c.id, name: c.name, image: c.image, role: c.role, album: aid, place });
    }
  }
  const list = [...chars.values()];
  const tiers = new Map();
  for (const a of albums.keys()) for (const [id, t] of G.castTiers(list.filter(c => c.album === a))) tiers.set(id, t);
  return {
    v: VERSION, week: G.weekKey(), online, builtAt: Date.now(),
    albums: [...albums.values()],
    chars: list.map(({ place, ...c }) => ({ ...c, tier: tiers.get(c.id) })),
  };
}

module.exports = { VERSION, build, localAniRate };
