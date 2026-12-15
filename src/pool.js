// Personnages d'un jeu de cartes (AniDeck ou GameDeck, voir decks.js). Les œuvres de départ sont livrées avec le
// jeu (ressources/personnages.json, ressources/jeux.json) et refaites par les outils de tools/ : rien à demander
// au réseau. Seuls les animés qu'un joueur ajoute par la recherche sont demandés à AniList, une fois, puis gardés.
'use strict';
const G = require('./cards');
const anilist = require('./anilist');

const MAX_ADDED = 300; // œuvres ajoutées par un joueur

/** deck : entrée de decks.js -> fonctions de ce jeu de cartes */
function make(deck) {
  const BASE = deck.base();
  const GROUPS = deck.groups();
  const FIXED = deck.fixed();
  // Invités à ne pas mettre dans un album (Bobobo dans un épisode d'Assassination Classroom) :
  // identifiant du personnage -> œuvres où il est ignoré. S'il a sa propre série dans le jeu, il y reste.
  const GUESTS = deck.id === 'anime' ? require('../ressources/invites.json') : {};
  const baseIds = new Set(BASE.map(m => m.id));
  const inBase = id => baseIds.has(id);
  // full : distribution complète (avant la 1.0.3, on s'arrêtait à 15 personnages par animé)
  const fetchMedias = async ids => {
    if (!deck.search) throw new Error(`On ne peut pas encore ajouter ${deck.aWork} soi-même.`);
    return (await anilist.casts(ids)).filter(m => !m.isAdult && m.characters.length).map(({ noImage, ...m }) => ({ ...m, full: true }));
  };

  /** Albums, personnages et raretés à partir des œuvres (sans réseau) */
  function assemble(medias) {
    const albumOf = G.groupAlbums(medias, GROUPS);
    const albums = new Map();
    const chars = new Map();
    // les œuvres les plus anciennes d'abord : un personnage garde le rôle et l'album de la première saison
    const sorted = medias.slice().sort((a, b) => (a.year || 9999) - (b.year || 9999) || a.id - b.id);
    for (const m of sorted) {
      const aid = albumOf.get(m.id);
      if (!albums.has(aid)) albums.set(aid, { id: aid, title: m.title, fr: m.fr, name: (GROUPS.find(g => g.ids.includes(m.id)) || {}).name, cover: m.cover, year: m.year, genres: m.genres, ids: [] });
      albums.get(aid).ids.push(m.id);
    }
    // Deux passages : les personnages importants de chaque œuvre, puis le reste de la distribution. Un invité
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
    for (const cast of casts.values()) for (const [id, t] of G.castTiers(cast, FIXED, deck.heroes, deck.leads)) tiers.set(id, t);
    return { medias: new Map(medias.map(m => [m.id, m])), albums: [...albums.values()].filter(a => casts.has(a.id)), chars: [...chars.values()].map(({ place, ...c }) => ({ ...c, tier: tiers.get(c.id) })) };
  }
  return { deck, BASE, inBase, MAX_ADDED, fetchMedias, assemble };
}

// AniDeck par défaut : les outils et les tests d'avant GameDeck s'en servent tels quels
const anime = make(require('./decks').DECKS.anime);
module.exports = { make, ...anime };
