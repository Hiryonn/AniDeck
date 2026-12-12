// Personnages du jeu : les animés de src/animes.json (identifiants seulement, refaits par tools/animes.js),
// 15 personnages par animé, plus ceux que le joueur ajoute lui-même par la recherche. AniList interdit
// de copier son catalogue en masse : on ne demande que ce qui sert au jeu, et on le garde 4 semaines.
// https://docs.anilist.co/guide/terms-of-use
'use strict';
const G = require('./cards');
const anilist = require('./anilist');

const VERSION = 5; // à augmenter quand le format change : la liste gardée sur le PC est refaite
const BASE = require('./animes.json'); // du plus connu au moins connu
const KEEP = 28 * 86400 * 1000;
const MAX_ADDED = 300; // animés ajoutés par un joueur

const fetchMedias = async ids => (await anilist.casts(ids)).filter(m => !m.isAdult && m.characters.length).map(m => ({ ...m, at: Date.now() }));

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
const empty = () => ({ v: VERSION, none: {}, ...assemble([]) }); // none : animés sans personnage utilisable -> date
/** Même liste avec ces animés en plus (ou en moins) */
const withMedias = (pool, more) => { const ids = new Set(more.map(m => m.id)); return { ...pool, ...assemble([...pool.medias.filter(m => !ids.has(m.id)), ...more]) }; };
const without = (pool, ids) => ({ ...pool, ...assemble(pool.medias.filter(m => !ids.includes(m.id))) });
/** Animés à demander : jamais chargés, ou gardés depuis trop longtemps */
function todo(pool, want, maxAge = KEEP, now = Date.now()) {
  const at = new Map(pool.medias.map(m => [m.id, m.at || 0]));
  return want.filter(id => now - (at.get(id) || pool.none[id] || 0) > maxAge);
}

module.exports = { VERSION, BASE, MAX_ADDED, fetchMedias, assemble, empty, withMedias, without, todo };
