// Les deux jeux d'AniDeck : AniDeck (personnages d'animés, AniList) et GameDeck (personnages de jeux vidéo,
// Wikidata et Wikipédia, puis wikis Fandom).
// Même interface et mêmes règles ; tout le reste est à part : personnages, albums, raretés, quêtes,
// sauvegarde, succès, échanges et classement en ligne.
'use strict';
const G = require('./cards');

const need = f => { try { return require(f); } catch { return null; } };

const DECKS = {
  anime: {
    id: 'anime', name: 'AniDeck', brand: ['Ani', 'Deck'], dle: 'Anidle',
    work: 'animé', works: 'animés', ofWork: "de l'animé", aWork: 'un animé',
    file: '', table: 'anideck', stat: 'anideck', chars: 'c', search: true,
    base: () => require('../ressources/personnages.json'),
    fixed: () => require('../ressources/raretes.json'),
    themes: () => require('../ressources/themes.json'),
    groups: () => require('./albums'),
    heroes: G.HEROES, leads: G.LEADS,
    daily: G.DAILY, missions: G.MISSIONS, quest: G.QUEST,
    credit: 'Images et fiches : AniList (API publique, usage non commercial). AniDeck n\'est lié ni à AniList, ni aux auteurs des œuvres.',
  },
  jeux: {
    // Verrouillé en attendant les personnages et images choisis par Xarrin : la collection de chacun est gardée
    locked: true,
    id: 'jeux', name: 'GameDeck', brand: ['Game', 'Deck'], dle: 'Gamedle',
    work: 'jeu', works: 'jeux', ofWork: 'du jeu', aWork: 'un jeu',
    // fichiers sur le PC préfixés : rien ne se mélange avec la collection AniDeck
    file: 'gamedeck-', table: 'gamedeck', stat: 'gamedeck', chars: 'gc', search: false,
    base: () => need('../ressources/jeux.json') || [],
    fixed: () => need('../ressources/raretes-jeux.json') || {},
    themes: () => need('../ressources/themes-jeux.json') || {},
    groups: () => need('./albums-jeux') || [],
    heroes: new Set(), leads: new Set(),
    daily: G.GAME_DAILY, missions: G.GAME_MISSIONS, quest: G.GAME_QUEST,
    credit: 'Personnages : Wikidata. Images et fiches : Wikipédia (images sous leurs licences respectives, droits aux éditeurs des jeux). GameDeck n\'est lié à aucun éditeur.',
  },
};
const IDS = Object.keys(DECKS);
const get = id => DECKS[id] || DECKS.anime;
/** Ce que l'interface a besoin de savoir */
const view = d => ({ id: d.id, locked: !!d.locked, name: d.name, brand: d.brand, dle: d.dle, work: d.work, works: d.works, ofWork: d.ofWork, aWork: d.aWork, search: d.search, credit: d.credit });

const isOpen = id => !!DECKS[id] && !DECKS[id].locked;
module.exports = { DECKS, IDS, get, view, isOpen };
