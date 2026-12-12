// Règles d'AniDeck : raretés, tirages, éclats. Logique pure, testée par test/run.js.
'use strict';

// Les raretés suivent les étapes de fabrication d'un dessin animé.
// odds : chances en % pour chaque carte ; value : éclats gagnés en recyclant un doublon.
const TIERS = [
  { id: 1, name: 'Esquisse', odds: 50, value: 2, share: 0.40 },
  { id: 2, name: 'Encrage', odds: 29, value: 5, share: 0.28 },
  { id: 3, name: 'Couleur', odds: 15, value: 15, share: 0.19 },
  { id: 4, name: 'Or', odds: 5, value: 50, share: 0.10 },
  { id: 5, name: 'Image clé', odds: 1, value: 200, share: 0.03 },
];
const value = t => (TIERS[t - 1] || TIERS[0]).value;

const RULES = {
  packSize: 5,
  rechargeMs: 2 * 3600 * 1000, // un paquet gratuit toutes les 2 h
  maxCharges: 6,
  mixPrice: 100, // éclats
  albumPrice: 150, // au moins ; plus cher pour un album plein de cartes rares (voir albumPrice)
  lastMinTier: 2, // la dernière carte est au moins « Encrage »
  dailyMinTier: 3, // … et au moins « Couleur » dans le paquet du jour
  pity: 60, // « Image clé » sûre au bout de 60 paquets sans en voir
};

/* ------------------------------------ Dates ------------------------------------ */
const pad = n => String(n).padStart(2, '0');
const dayKey = (now = Date.now()) => { const d = new Date(now); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// lundi de la semaine : les raretés changent une fois par semaine
const weekKey = (now = Date.now()) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d.getTime()); };

/* ----------------------------------- Raretés ----------------------------------- */
const ROLE_BONUS = { MAIN: 15, SUPPORTING: 0, BACKGROUND: -15 };
const PRIOR = 3; // poids du point de départ, en votes : un seul 10/10 ne suffit pas

/**
 * Cote d'un personnage (0 à ~120). Départ : note AniRate de son animé et son rôle.
 * Les votes sur le personnage prennent ensuite le dessus ; les favoris ajoutent un bonus.
 * vote : { scored, mean, favourites } ou rien. place : rang du personnage dans le casting (0 = premier).
 */
function rating(role, animeMean, vote, place = 0) {
  // la note de l'animé compte pour moitié : sinon tout le casting d'une série bien notée serait rare
  const base = 65 + ((animeMean > 0 ? animeMean : 65) - 65) / 2 + (ROLE_BONUS[role] || 0) - Math.min(15, place);
  const v = vote || {};
  const n = v.scored || 0;
  const s = (PRIOR * base + n * (v.mean || 0)) / (PRIOR + n);
  return s + Math.min(12, 4 * Math.log2(1 + (v.favourites || 0)));
}

/** Répartit les personnages en raretés selon leur rang. chars : [{ id, rating }] -> Map id -> 1…5 */
function assignTiers(chars) {
  const list = chars.slice().sort((a, b) => b.rating - a.rating || a.id - b.id);
  const out = new Map();
  let i = 0, edge = 0;
  for (const t of TIERS.slice().reverse()) {
    edge += t.share * list.length;
    const end = t.id === 1 ? list.length : Math.max(i + (list.length >= 25 ? 1 : 0), Math.round(edge));
    for (; i < end && i < list.length; i++) out.set(list[i].id, t.id);
  }
  return out;
}

/* ----------------------------------- Tirages ----------------------------------- */
// Rareté vide dans ce paquet : la plus proche en dessous, sinon au-dessus
function nearest(byTier, t) {
  for (let k = t; k >= 1; k--) if (byTier[k] && byTier[k].length) return k;
  for (let k = t + 1; k <= 5; k++) if (byTier[k] && byTier[k].length) return k;
  return 0;
}
function rollTier(rng, min = 1) {
  const list = TIERS.filter(t => t.id >= min);
  let r = rng() * list.reduce((n, t) => n + t.odds, 0);
  for (const t of list) { r -= t.odds; if (r < 0) return t.id; }
  return list[0].id;
}
/** chars : [{ id, tier }] -> cartes tirées, sans répétition dans un même paquet */
function draw(chars, rng, { minLast = RULES.lastMinTier, sure = false, size = RULES.packSize } = {}) {
  const byTier = {};
  for (const c of chars) (byTier[c.tier] = byTier[c.tier] || []).push(c);
  const out = [];
  for (let i = 0; i < size; i++) {
    const last = i === size - 1;
    const k = nearest(byTier, last && sure ? 5 : rollTier(rng, last ? minLast : 1));
    if (!k) break;
    out.push(byTier[k].splice(Math.floor(rng() * byTier[k].length), 1)[0]);
  }
  return out;
}

// Éclats rendus en moyenne si tout un paquet est recyclé : sert à ne jamais vendre à perte
function expectedValue(chars, minLast = RULES.lastMinTier) {
  const byTier = {};
  for (const c of chars) (byTier[c.tier] = byTier[c.tier] || []).push(c);
  const mean = min => {
    const list = TIERS.filter(t => t.id >= min);
    const sum = list.reduce((n, t) => n + t.odds, 0);
    return list.reduce((n, t) => n + (t.odds / sum) * value(nearest(byTier, t.id) || 1), 0);
  };
  return (RULES.packSize - 1) * mean(1) + mean(minLast);
}
// Sans répétition, un petit album plein de raretés peut rendre plus que la moyenne : marge ×2
const albumPrice = chars => {
  const all = chars.reduce((n, c) => n + value(c.tier), 0) / chars.length; // valeur moyenne d'une carte de l'album
  return Math.max(RULES.albumPrice, Math.ceil(Math.max(expectedValue(chars) * 2, all * RULES.packSize * 1.1) / 10) * 10);
};

/* ------------------------------- Paquets gratuits ------------------------------- */
function charges(c, now = Date.now()) {
  if (!c || !Number.isFinite(c.at)) return { n: RULES.maxCharges, at: now };
  if (c.at > now) return { n: c.n, at: now }; // horloge reculée : on repart de maintenant
  const gained = Math.floor((now - c.at) / RULES.rechargeMs);
  const n = Math.min(RULES.maxCharges, c.n + gained);
  return { n, at: n >= RULES.maxCharges ? now : c.at + gained * RULES.rechargeMs };
}
// Genre du paquet du jour : le même pour tout le monde
function dailyGenre(day, genres) {
  if (!genres.length) return null;
  let h = 2166136261;
  for (const ch of 'anideck' + day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return genres.slice().sort()[(h ^ (h >>> 13)) % genres.length >>> 0];
}

/* ---------------------------------- Collection ---------------------------------- */
const emptySave = () => ({ v: 1, userId: null, cards: {}, shards: 0, charges: null, daily: '', pity: 0, opened: 0, traded: 0, recycled: 0, escrow: {}, done: [], unlocked: {}, updatedAt: 0 });
const isEmpty = s => !s.opened && !Object.keys(s.cards).length;
// Aussi appliqué aux cartes venues d'un ami : rien d'autre que des champs connus, au bon type
const cardInfo = c => ({
  id: Math.trunc(+c.id) || 0, name: String(c.name || '').slice(0, 200), image: /^https:\/\/s4\.anilist\.co\//.test(c.image) ? String(c.image).slice(0, 300) : '',
  album: Math.trunc(+c.album) || null, albumTitle: String(c.albumTitle || '').slice(0, 300), role: String(c.role || '').slice(0, 20),
});
const cleanCards = l => (Array.isArray(l) ? l : []).filter(c => c && typeof c === 'object').map(c => ({ ...cardInfo(c), n: Math.trunc(+c.n) || 1 })).filter(c => c.id > 0);

function addCard(save, c, now = Date.now()) {
  const have = save.cards[c.id];
  save.cards[c.id] = { ...cardInfo(c), n: (have ? have.n : 0) + 1, first: have ? have.first : now };
  return !have;
}
function takeCard(save, id) {
  const have = save.cards[id];
  if (!have) return false;
  if (--have.n <= 0) delete save.cards[id];
  return true;
}
/** Recycle les doublons (un exemplaire reste toujours). Renvoie les éclats gagnés. */
function recycle(save, tierOf, ids = null) {
  let gain = 0;
  for (const c of Object.values(save.cards)) {
    if ((ids && !ids.includes(c.id)) || c.n < 2) continue;
    gain += (c.n - 1) * value(tierOf(c.id));
    save.recycled += c.n - 1;
    c.n = 1;
  }
  save.shards += gain;
  return gain;
}

/* ----------------------------------- Échanges -----------------------------------
 * Proposer un échange met mes cartes de côté (escrow). Le serveur garde l'état de
 * l'échange ; chaque joueur applique le résultat une seule fois sur sa collection. */
function settle(save, trades, uid) {
  let changed = false;
  for (const t of trades) {
    if (t.from === uid && save.escrow[t.id] && t.status !== 'pending') {
      for (const c of t.status === 'accepted' ? t.want : t.give) addCard(save, c);
      if (t.status === 'accepted') save.traded++;
      delete save.escrow[t.id];
      changed = true;
    } else if (t.to === uid && t.status === 'accepted' && !save.done.includes(t.id)) {
      for (const c of t.want) takeCard(save, c.id);
      for (const c of t.give) addCard(save, c);
      save.traded++;
      save.done = [...save.done, t.id].slice(-500);
      changed = true;
    }
  }
  return changed;
}

/* ------------------------------------ Albums ------------------------------------ */
/**
 * Regroupe les saisons d'une même série : liées dans AniList, ou au moins 3 personnages en commun.
 * medias : [{ id, year, relations: [id], characters: [{ id }] }] -> Map id -> id de l'album
 */
function groupAlbums(medias) {
  const parent = new Map(medias.map(m => [m.id, m.id]));
  const find = x => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  const year = new Map(medias.map(m => [m.id, m.year || 9999]));
  const union = (a, b) => {
    a = find(a); b = find(b);
    if (a === b) return;
    const first = year.get(a) - year.get(b) || a - b;
    if (first <= 0) parent.set(b, a); else parent.set(a, b);
  };
  const byChar = new Map();
  const shared = new Map();
  for (const m of medias) {
    for (const r of m.relations || []) if (parent.has(r)) union(m.id, r);
    for (const c of m.characters || []) {
      for (const o of byChar.get(c.id) || []) {
        const k = o + ':' + m.id;
        shared.set(k, (shared.get(k) || 0) + 1);
        if (shared.get(k) === 3) union(o, m.id);
      }
      byChar.set(c.id, [...(byChar.get(c.id) || []), m.id]);
    }
  }
  return new Map(medias.map(m => [m.id, find(m.id)]));
}

module.exports = { TIERS, RULES, value, dayKey, weekKey, rating, assignTiers, draw, expectedValue, albumPrice, charges, dailyGenre, emptySave, isEmpty, cardInfo, cleanCards, addCard, takeCard, recycle, settle, groupAlbums };
