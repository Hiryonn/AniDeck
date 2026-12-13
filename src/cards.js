// Règles d'AniDeck : raretés, tirages, éclats. Logique pure, testée par test/run.js.
'use strict';
const GROUPS = require('./albums');

// odds : chances en % pour chaque carte ; value : éclats gagnés en recyclant un doublon.
const TIERS = [
  { id: 1, name: 'Commune', odds: 53, value: 2 },
  { id: 2, name: 'Rare', odds: 29.5, value: 5 },
  { id: 3, name: 'Épique', odds: 13, value: 15 },
  { id: 4, name: 'Légendaire', odds: 3.8, value: 50 },
  { id: 5, name: 'Mythique', odds: 0.7, value: 200 },
];
const value = t => (TIERS[t - 1] || TIERS[0]).value;

const RULES = {
  packSize: 5,
  rechargeMs: 2 * 3600 * 1000, // un booster gratuit toutes les 2 h
  maxCharges: 6,
  mixPrice: 100, // éclats
  albumPrice: 150, // au moins ; plus cher pour un album plein de cartes rares (voir albumPrice)
  lastMinTier: 2, // la dernière carte est au moins « Rare »
  dailyMinTier: 3, // … et au moins « Épique » dans le booster du jour
  pity: 75, // « Mythique » sûre au bout de 75 boosters sans en voir
};

/* ------------------------------------ Dates ------------------------------------ */
const pad = n => String(n).padStart(2, '0');
const dayKey = (now = Date.now()) => { const d = new Date(now); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/* ----------------------------------- Raretés ----------------------------------- */
const ROLE_ORDER = { MAIN: 0, SUPPORTING: 1, BACKGROUND: 2 };
// Héros choisis à la main (identifiants AniList) : tous « Mythique », même à plusieurs dans un album et
// même si AniList les classe secondaires. Sans héros ici : les personnages principaux s'ils sont 4 au plus
// (un petit groupe de même importance), sinon le premier
// de chaque série de l'album (un héros par Pokémon). Si tu ajoutes une série, mets-y tous ses héros.
const HEROES = new Set([
  13701, 13700, 13917, // Toaru : Mikoto Misaka, Touma Kamijou, Accelerator
  17, 13, // NARUTO : Naruto Uzumaki, Sasuke Uchiha
  5, 6, // BLEACH : Ichigo Kurosaki, Rukia Kuchiki
  80, 71, // DEATH NOTE : Light Yagami, L Lawliet
  417, 559, // Code Geass : Lelouch Lamperouge, Suzaku Kururugi
  12064, 12295, // Toradora : Taiga Aisaka, Ryuuji Takasu
  11, 12, // FULLMETAL ALCHEMIST : Edward Elric, Alphonse Elric
  35252, 34470, // Steins;Gate : Rintarou Okabe, Kurisu Makise
  30, 27, // HUNTER : Gon Freecss, Killua Zoldyck
  36765, 36828, // Sword Art Online : Kazuto Kirigaya, Asuna Yuuki
  40882, 40881, 46494, // Shingeki no Kyojin : Eren Yeager, Mikasa Ackerman, Armin Arlert
  82523, 82525, // No Game No Life : Sora, Shiro
  64769, 64771, // Haikyuu : Shouyou Hinata, Tobio Kageyama
  64749, 63351, // Akame ga Kill : Tatsumi, Akame
  69407, 69411, // Shigatsu : Kousei Arima, Kaori Miyazono
  65643, 65645, // Ansatsu Kyoushitsu : Koro-sensei, Nagisa Shiota
  80491, 80243, // Koe no Katachi : Shouya Ishida, Shouko Nishimiya
  89364, 89362, 89361, 89363, // KonoSuba : Kazuma Satou, Aqua, Megumin, Darkness
  88573, 88572, // Re:Zero : Subaru Natsuki, Emilia
  89028, 88892, // Boku no Hero Academia : Izuku Midoriya, Katsuki Bakugou
  89616, 89334, // Mob Psycho : Shigeo Kageyama, Arataka Reigen
  121514, 121516, // Kimi no Na wa : Mitsuha Miyamizu, Taki Tachibana
  123285, 123284, // Black Clover : Asta, Yuno
  124380, 124381, // Darling in the Franxx : Hiro, Zero Two
  127221, 127222, // Bunny Girl Senpai : Sakuta Azusagawa, Mai Sakurajima
  121725, 121700, 121724, // Yakusoku no Neverland : Emma, Norman, Ray
  120649, 121101, // Kaguya-sama : Kaguya Shinomiya, Miyuki Shirogane
  126071, 127518, // Kimetsu no Yaiba : Tanjirou Kamado, Nezuko Kamado
  127212, 127691, // Jujutsu Kaisen : Yuuji Itadori, Satoru Gojou
  66171, 66173, // Horimiya : Kyouko Hori, Izumi Miyamura
  130102, // Chainsaw Man : Denji
  138101, 138102, 138100, // SPY×FAMILY : Loid Forger, Yor Forger, Anya Forger
  5187, 5186, // FAIRY TAIL : Natsu Dragneel, Lucy Heartfilia
  145342, 145341, // Tokyo Revengers : Takemichi Hanagaki, Manjirou Sano
  8439, 8456, 8464, 8455, // Soul Eater : Maka Albarn, Soul Eater Evans, Black☆Star, Death the Kid
  37832, 38005, // Madoka : Madoka Kaname, Homura Akemi
  24502, 22369, 22370, // Angel Beats! : Yuzuru Otonashi, Kanade Tachibana, Yuri Nakamura
  718, 719, // MONSTER : Kenzou Tenma, Johan Liebert
  50387, 50389, // High School DxD : Issei Hyoudou, Rias Gremory
  65863, 65865, // Chuunibyou : Yuuta Togashi, Rikka Takanashi
  128063, 126371, 126372, 126373, 126374, 126375, // Go-toubun : Fuutarou Uesugi, Ichika Nakano, Nino Nakano, Miku Nakano, Yotsuba Nakano, Itsuki Nakano
  88348, 88350, 88346, 88349, // Mushoku Tensei : Rudeus Greyrat, Roxy Migurdia, Sylphiette, Eris Boreas Greyrat
  22036, 22037, // Bakemonogatari : Koyomi Araragi, Hitagi Senjougahara
  8087, 4004, 6356, 4003, // JoJo no Kimyou na Bouken (TV) : Jonathan Joestar, Dio Brando, Joseph Joestar, Joutarou Kuujou
  40591, 40592, // Ano Hi Mita : Jinta Yadomi, Meiko Honma
  83015, 87287, // Owari no Seraph : Yuuichirou Hyakuya, Mikaela Hyakuya
  88950, 88951, // Charlotte : Yuu Otosaka, Nao Tomori
  124704, 124701, // Golden Kamuy : Saichi Sugimoto, Asirpa
  70733, 70735, // Hataraku Maou : Satan Jacob, Emilia Justina
  10010, 497, // Fate/Zero : Kiritsugu Emiya, Artoria Pendragon
  81853, 82037, // Death Parade : Decim, Kurokami no Onna
  1335, 1336, 1341, 7904, 14340, 9133, 151311, 9465, 144816, 40465, 90199, 90200, // Gundam UC : Amuro, Char, Kamille, Judau, Seabook, Üso, Kou, Banagher, Jona, Hathaway, Io, Daryl
  99, 103, 105, 108, 110, // Gundam Wing : Heero, Duo, Trowa, Quatre, Wufei
  7210, 3602, // Gundam X : Garrod, Tiffa
  113, 114, 117, // Gundam SEED : Kira, Athrun, Shinn
  4234, 4235, 4236, 4237, // Gundam 00 : Setsuna, Lockon, Allelujah, Tieria
  88121, 88120, 142211, // Gundam Build Fighters : Sei, Reiji, Sekai
  177805, 148843, // Gundam Build Divers : Riku, Hiroto
  89233, 89235, // Gundam Iron-Blooded Orphans : Mikazuki, Orga
]);
const MAX_HEROES = 4, MAX_GOLD = 5, COLOR = 3, INK = 5;
/**
 * Raretés d'un album, selon l'importance dans la série : les héros sont « Mythique », les autres
 * personnages principaux « Légendaire » (5 au plus, puis « Épique »). Parmi les secondaires, les 3 premiers
 * sont « Épique », les 5 suivants « Rare », le reste « Commune ». Les figurants : « Commune ».
 * cast : [{ id, role, place }], place = rang dans la distribution d'AniList -> Map id -> 1…5
 */
function castTiers(cast) {
  const list = cast.map((c, i) => ({ ...c, i })).sort((a, b) => HEROES.has(b.id) - HEROES.has(a.id) || (ROLE_ORDER[a.role] ?? 2) - (ROLE_ORDER[b.role] ?? 2) || a.place - b.place || a.i - b.i);
  const mains = list.filter(c => c.role === 'MAIN').length;
  const listed = list.some(c => HEROES.has(c.id));
  const hero = c => (listed ? HEROES.has(c.id) : c.role === 'MAIN' && (mains <= MAX_HEROES || c.place === 0));
  const out = new Map();
  let gold = 0, second = 0;
  list.forEach((c, i) => {
    let t = 1;
    if (i === 0 || hero(c)) t = 5;
    else if (c.role === 'MAIN') t = gold++ < MAX_GOLD ? 4 : 3;
    else if (c.role === 'SUPPORTING') { t = second < COLOR ? 3 : second < COLOR + INK ? 2 : 1; second++; }
    out.set(c.id, t);
  });
  return out;
}

/* ----------------------------------- Tirages ----------------------------------- */
// Rareté vide dans ce booster : la plus proche en dessous, sinon au-dessus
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
/** chars : [{ id, tier }] -> cartes tirées, sans répétition dans un même booster */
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

// Éclats rendus en moyenne si tout un booster est recyclé : sert à ne jamais vendre à perte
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

/* ------------------------------- Boosters gratuits ------------------------------- */
function charges(c, now = Date.now()) {
  if (!c || !Number.isFinite(c.at)) return { n: RULES.maxCharges, at: now };
  if (c.at > now) return { n: c.n, at: now }; // horloge reculée : on repart de maintenant
  const gained = Math.floor((now - c.at) / RULES.rechargeMs);
  const n = Math.min(RULES.maxCharges, c.n + gained);
  return { n, at: n >= RULES.maxCharges ? now : c.at + gained * RULES.rechargeMs };
}
// Genre du booster du jour : le même pour tout le monde
function dailyGenre(day, genres) {
  if (!genres.length) return null;
  let h = 2166136261;
  for (const ch of 'anideck' + day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return genres.slice().sort()[(h ^ (h >>> 13)) % genres.length >>> 0];
}

/* ---------------------------------- Collection ---------------------------------- */
const emptySave = () => ({ v: 1, userId: null, cards: {}, shards: 0, charges: null, daily: '', pity: 0, opened: 0, traded: 0, recycled: 0, escrow: {}, done: [], animes: [], unlocked: {}, updatedAt: 0 });
const isEmpty = s => !s.opened && !Object.keys(s.cards).length;
// Aussi appliqué aux cartes venues d'un ami : rien d'autre que des champs connus, au bon type
const cardInfo = c => ({
  id: Math.trunc(+c.id) || 0, name: String(c.name || '').slice(0, 200), image: /^https:\/\/s4\.anilist\.co\//.test(c.image) ? String(c.image).slice(0, 300) : '',
  album: Math.trunc(+c.album) || null, albumTitle: String(c.albumTitle || '').slice(0, 300), role: String(c.role || '').slice(0, 20),
  tier: Math.min(5, Math.max(1, Math.trunc(+c.tier) || 1)), // sert quand l'animé n'est pas dans la liste du joueur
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
 * Regroupe les saisons d'une même série : liées dans AniList, ou au moins 3 personnages en commun et la moitié
 * du plus petit casting (un épisode croisé comme Isekai Quartet ne doit pas réunir des séries différentes).
 * medias : [{ id, year, relations: [id], characters: [{ id }] }] -> Map id -> id de l'album
 */
function groupAlbums(medias, groups = GROUPS) {
  const parent = new Map(medias.map(m => [m.id, m.id]));
  const find = x => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  const year = new Map(medias.map(m => [m.id, m.year || 9999]));
  const tag = new Map(); // racine -> groupe fait à la main
  const union = (a, b) => {
    a = find(a); b = find(b);
    if (a === b || (tag.has(a) && tag.has(b) && tag.get(a) !== tag.get(b))) return;
    const first = year.get(a) - year.get(b) || a - b;
    const [keep, gone] = first <= 0 ? [a, b] : [b, a];
    parent.set(gone, keep);
    if (tag.has(gone)) tag.set(keep, tag.get(gone));
  };
  groups.forEach((g, n) => {
    const ids = g.ids.filter(id => parent.has(id));
    ids.forEach(id => tag.set(id, n));
    ids.slice(1).forEach(id => union(ids[0], id));
  });
  const size = new Map(medias.map(m => [m.id, (m.characters || []).length]));
  const byChar = new Map();
  const shared = new Map();
  for (const m of medias) {
    for (const r of m.relations || []) if (parent.has(r)) union(m.id, r);
    for (const c of m.characters || []) {
      for (const o of byChar.get(c.id) || []) {
        const k = o + ':' + m.id;
        shared.set(k, (shared.get(k) || 0) + 1);
        if (shared.get(k) >= Math.max(3, Math.min(size.get(o), size.get(m.id)) / 2)) union(o, m.id);
      }
      byChar.set(c.id, [...(byChar.get(c.id) || []), m.id]);
    }
  }
  return new Map(medias.map(m => [m.id, find(m.id)]));
}

module.exports = { TIERS, RULES, value, dayKey, HEROES, castTiers, draw, expectedValue, albumPrice, charges, dailyGenre, emptySave, isEmpty, cardInfo, cleanCards, addCard, takeCard, recycle, settle, groupAlbums };
