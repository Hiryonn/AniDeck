// Thème du booster du jour : un studio, une saison, un genre, une décennie (ou une plateforme dans GameDeck),
// chacun son tour. La liste vient seulement des œuvres livrées avec le jeu : tout le monde a le même thème le même jour.
// info : ressources/themes.json (animés : studios, saison) ou themes-jeux.json (jeux : studios, plateformes).
'use strict';
const G = require('./cards');
const INFO = require('../ressources/themes.json');
const KINDS = ['studio', 'genre', 'season', 'decade', 'platform']; // une sorte sans thème est sautée
const MIN_CHARS = 60, MIN_ANIMES = 3;
const SEASON = { WINTER: 'Hiver', SPRING: 'Printemps', SUMMER: 'Été', FALL: 'Automne' };

const decade = y => (y ? Math.floor(y / 10) * 10 : null);
/** Clés de thème d'un animé, par sorte */
function keysOf(m, info = INFO) {
  const i = info[m.id] || {};
  return { studio: i.studios || [], genre: (m.genres || []).filter(g => g !== 'Ecchi'), season: i.season ? [i.season] : [], decade: decade(m.year) ? [String(decade(m.year))] : [], platform: i.platforms || [] };
}
function nameOf(kind, key) {
  if (kind === 'season') { const [s, y] = key.split(' '); return `${SEASON[s] || s} ${y}`; }
  if (kind === 'decade') return `Années ${+key < 2000 ? key.slice(2) : key}`;
  return key; // les genres sont traduits à l'affichage
}
/** Thèmes assez fournis : { studio: [clé…], … } */
function list(medias, info = INFO) {
  const n = {};
  for (const m of medias) {
    const keys = keysOf(m, info);
    for (const kind of KINDS) for (const key of keys[kind]) {
      const t = ((n[kind] = n[kind] || {})[key] = n[kind][key] || { animes: 0, chars: new Set() });
      t.animes++;
      for (const c of m.characters) t.chars.add(c.id);
    }
  }
  return Object.fromEntries(KINDS.map(k => [k, Object.keys(n[k] || {}).filter(key => n[k][key].animes >= MIN_ANIMES && n[k][key].chars.size >= MIN_CHARS)]));
}
/** Thème d'un jour « AAAA-MM-JJ » -> { kind, key, name } ou null */
function daily(day, themes) {
  const [y, m, d] = day.split('-').map(Number);
  const kinds = KINDS.filter(k => themes[k].length);
  if (!kinds.length) return null;
  const kind = kinds[Math.floor(Date.UTC(y, m - 1, d) / 864e5) % kinds.length];
  const key = G.pickOfDay(day, themes[kind]);
  return { kind, key, name: nameOf(kind, key) };
}
/** Personnages des animés de ce thème */
function charsOf(theme, medias, chars, info = INFO) {
  const ids = new Set([...medias].filter(m => keysOf(m, info)[theme.kind].includes(theme.key)).map(m => m.id));
  return chars.filter(c => c.series.some(id => ids.has(id)));
}

module.exports = { KINDS, list, daily, charsOf };