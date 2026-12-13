// Personnages du jeu. Les animés de départ sont dans ressources/personnages.json, livré avec le jeu et
// refait par tools/ressources.js : rien à demander à AniList. Seuls les animés que le joueur ajoute par
// la recherche sont demandés, une fois, puis gardés sur son PC.
'use strict';
const G = require('./cards');
const GROUPS = require('./albums');
const anilist = require('./anilist');

const BASE = require('../ressources/personnages.json');
// Invités à ne pas mettre dans un album (Bobobo dans un épisode d'Assassination Classroom) :
// identifiant du personnage -> animés où il est ignoré. S'il a sa propre série dans le jeu, il y reste.
const GUESTS = require('../ressources/invites.json');
const MAX_ADDED = 300; // animés ajoutés par un joueur
const inBase = id => BASE.some(m => m.id === id);
// full : distribution complète (avant la 1.0.3, on s'arrêtait à 15 personnages par animé)
const fetchMedias = async ids => (await anilist.casts(ids)).filter(m => !m.isAdult && m.characters.length).map(({ noImage, ...m }) => ({ ...m, full: true }));

/** Albums, personnages et raretés à partir des animés (sans réseau) */
function assemble(medias) {
  const albumOf = G.groupAlbums(medias);
  const albums = new Map();
  const chars = new Map();
  // les animés de départ d'abord : un personnage garde le rôle et l'album de la première saison
  const sorted = medias.slice().sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.id - b.id);
  for (const m of sorted) {
    const aid = albumOf.get(m.id);
    if (!albums.has(aid)) albums.set(aid, { id: aid, title: m.title, fr: m.fr, name: (GROUPS.find(g => g.ids.includes(m.id)) || {}).name, cover: m.cover, year: m.year, genres: m.genres, ids: [] });
    albums.get(aid).ids.push(m.id);
  }
  // Deux passages : les personnages importants de chaque animé, puis le reste de la distribution. Un invité
  // (Arale dans Dragon Ball) reste ainsi dans sa propre série, et les seconds rôles passent après.
  for (const core of [true, false]) for (const m of sorted) {
    const aid = albumOf.get(m.id);
    for (const [place, c] of m.characters.entries()) {
      if (place < G.CORE !== core || (GUESTS[c.id] || []).includes(m.id)) continue;
      const old = chars.get(c.id);
      if (old) {
        if (old.album === aid && !old.series.includes(m.id)) old.series.push(m.id);
        if (core && c.role === 'MAIN' && old.album === aid && old.role !== 'MAIN') Object.assign(old, { role: 'MAIN', place });
        continue;
      }
      chars.set(c.id, { id: c.id, name: c.name, image: c.image, role: c.role, album: aid, place, series: [m.id] });
    }
  }
  const casts = new Map();
  for (const c of chars.values()) { if (!casts.has(c.album)) casts.set(c.album, []); casts.get(c.album).push(c); }
  const tiers = new Map();
  for (const cast of casts.values()) for (const [id, t] of G.castTiers(cast)) tiers.set(id, t);
  return { medias: new Map(medias.map(m => [m.id, m])), albums: [...albums.values()].filter(a => casts.has(a.id)), chars: [...chars.values()].map(({ place, ...c }) => ({ ...c, tier: tiers.get(c.id) })) };
}

module.exports = { BASE, inBase, MAX_ADDED, fetchMedias, assemble };
