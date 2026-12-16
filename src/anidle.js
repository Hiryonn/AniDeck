// Anidle : chaque jour, un personnage à deviner à partir d'indices, le même pour tout le monde.
// Il est choisi parmi les cartes Épique à Mythique des animés livrés avec le jeu (assez connus).
// Un indice de plus après chaque mauvaise réponse ; trouver tôt rapporte plus d'éclats.
'use strict';
const G = require('./cards');
const INFO = require('../ressources/themes.json'); // studios des animés

const MIN_TIER = 3; // « Épique » ou mieux
const REWARDS = [100, 80, 60, 45, 30, 20]; // éclats gagnés selon l'essai gagnant (1er…6e)
const MAX_TRIES = REWARDS.length; // un indice par essai
const STREAK_STEP = 10, STREAK_MAX = 60; // série : +10 éclats par jour d'affilée réussi, 60 au plus
const ROLE = { MAIN: 'principal', SUPPORTING: 'secondaire', BACKGROUND: 'figurant' };

// « Misaka Mikoto » = « mikoto misaka » : accents, majuscules et ordre prénom / nom ignorés
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = s => norm(s).split(' ').sort().join(' ');
const sameName = (a, b) => !!norm(a) && words(a) === words(b);

/** Personnage du jour. chars : cartes des animés livrés avec le jeu (pas ceux ajoutés par un joueur) */
function answerOf(day, chars) {
  const byId = new Map(chars.filter(c => c.tier >= MIN_TIER && c.image && norm(c.name)).map(c => [String(c.id), c]));
  const id = G.pickOfDay('anidle' + day, [...byId.keys()]);
  return id ? byId.get(id) : null;
}

/** Indices, du plus vague au plus précis. album : { id, title, year, genres }.
 *  L'animé arrive dès le 2e indice et l'image deux fois (très floutée, puis à peine) : le personnage se trouve
 *  en général en 3 ou 4 essais. Le dernier indice donne les lettres du nom. */
function clues(c, album, tierName, info = INFO, w = { ofWork: "de l'animé", work: 'animé' }) {
  const a = album || {};
  const studios = ((info[a.id] || {}).studios || []).slice(0, 2);
  const initials = norm(c.name).split(' ').map(w => w[0].toUpperCase() + '.').join(' ');
  const letters = norm(c.name).split(' ').map(w => w.length).join(' + ');
  // « Touko Sakurai » -> « T _ _ _ o   S _ _ _ _ _ i » : première et dernière lettre de chaque mot
  const holes = norm(c.name).split(' ').map(x => (x.length < 3 ? x.toUpperCase() : [x[0].toUpperCase(), ...Array(x.length - 2).fill('_'), x[x.length - 1]].join(' '))).join('   ');
  const info2 = [studios[0], a.year].filter(Boolean).join(' · ');
  return [
    { k: 'tier', label: 'Rareté et genres', text: `${tierName(c.tier)}, personnage ${ROLE[c.role] || 'secondaire'}`, genres: a.genres || [], tier: c.tier },
    { k: 'anime', label: w.work[0].toUpperCase() + w.work.slice(1), text: [a.title || '', info2].filter(Boolean).join(' · ') },
    { k: 'image', label: 'Image très floutée', image: c.image, blur: 'strong' },
    { k: 'initials', label: 'Initiales', text: `${initials} (${letters} lettres)` },
    { k: 'image', label: 'Image peu floutée', image: c.image, blur: 'light' },
    { k: 'holes', label: 'Lettres du nom', text: holes },
  ];
}

const yesterday = day => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() - 1); return G.dayKey(d.getTime()); };
/** Série en cours : jours d'affilée réussis, aujourd'hui compris s'il est déjà réussi (sinon jusqu'à hier) */
function streak(save, day) {
  const s = save.anidleStreak || {};
  return s.last === day || s.last === yesterday(day) ? s.n || 0 : 0;
}
const streakBonus = n => Math.min(STREAK_MAX, Math.max(0, n - 1) * STREAK_STEP);

// Partie du jour dans la sauvegarde : une nouvelle chaque jour
const today = (save, day) => (save.anidle && save.anidle.day === day ? save.anidle : (save.anidle = { day, tries: [], won: false, gain: 0 }));
const over = g => g.won || g.tries.length >= MAX_TRIES;

/** guess : nom proposé, ou '' pour passer et voir l'indice suivant. Renvoie la partie du jour. */
function play(save, day, answer, guess) {
  const g = today(save, day);
  if (over(g)) throw new Error("Tu as déjà joué aujourd'hui : reviens demain.");
  const name = String(guess || '').trim().slice(0, 100);
  g.tries = [...g.tries, name];
  if (sameName(name, answer.name)) {
    const n = streak(save, day) + 1;
    save.anidleStreak = { n, last: day };
    g.won = true;
    g.bonus = streakBonus(n);
    g.gain = REWARDS[g.tries.length - 1] + g.bonus;
    save.shards += g.gain;
  }
  return g;
}

/** Ce que voit le joueur : les indices débloqués seulement, la réponse une fois la partie finie */
function view(save, day, answer, allClues) {
  const g = save.anidle && save.anidle.day === day ? save.anidle : { tries: [], won: false, gain: 0 };
  const done = over(g);
  return {
    day, tries: g.tries, won: g.won, gain: g.gain, bonus: g.bonus || 0, done, max: MAX_TRIES, rewards: REWARDS,
    streak: streak(save, day), nextBonus: streakBonus(streak(save, day) + (g.won ? 0 : 1)), streakStep: STREAK_STEP, streakMax: STREAK_MAX,
    clues: allClues.slice(0, done ? MAX_TRIES : g.tries.length + 1),
    answer: done ? answer : null,
  };
}

/** Noms proposés pendant la frappe : personnages Épique à Mythique, sans doublon */
function suggest(q, chars, max = 8) {
  const n = norm(q);
  if (n.length < 2) return [];
  const seen = new Set(), out = [];
  for (const c of chars) {
    if (c.tier < MIN_TIER) continue;
    const k = norm(c.name);
    if (seen.has(k) || !(k.includes(n) || words(c.name).includes(words(q)))) continue;
    seen.add(k);
    out.push(c.name);
  }
  // les noms qui commencent par la recherche d'abord
  return out.sort((a, b) => !norm(a).startsWith(n) - !norm(b).startsWith(n) || a.length - b.length).slice(0, max);
}
const known = (name, chars) => chars.some(c => c.tier >= MIN_TIER && sameName(name, c.name));

module.exports = { MIN_TIER, REWARDS, MAX_TRIES, streak, streakBonus, norm, sameName, answerOf, clues, play, view, suggest, known, over };
