// Règles d'AniDeck : raretés, tirages, éclats. Logique pure, testée par test/run.js.
'use strict';
const GROUPS = require('./albums');
// Raretés corrigées à la main (identifiant AniList -> 1…5), remplies par tools/raretes.js : elles passent avant tout
const FIXED = require('../ressources/raretes.json');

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
  rechargeMs: 3600 * 1000, // un booster gratuit toutes les heures
  maxCharges: 10,
  mixPrice: 100, // éclats
  albumPrice: 150, // au moins ; plus cher pour un album plein de cartes rares (voir albumPrice)
  lastMinTier: 2, // la dernière carte est au moins « Rare »
  dailyMinTier: 3, // … et au moins « Épique » dans le booster du jour
  updateSize: 8, // booster « Mise à jour », offert à chaque nouvelle version
  updateMinTier: 3, // … avec une « Épique » ou mieux garantie
  watchSize: 3, // booster AniWatch : 3 cartes de l'album de l'animé fini
  updateMax: 5, // boosters « Mise à jour » gardés au plus
  monthOdds: 2, // % de chance qu'un booster contienne la carte du mois
  monthRecycle: 2, // ses doublons valent 2 fois plus d'éclats pendant son mois
  holo: 2, // % de chance qu'une carte tirée soit brillante, quelle que soit sa rareté
  albumMin: 5, // taille minimum d'un album pour ses défis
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
  // Animés tirés d'un jeu : l'importance dans le jeu (héros, groupe de départ) passe avant celle dans l'animé
  15811, 15810, 15814, 15813, 15817, // Tales of Vesperia : Yuri Lowell, Estellise Sidos Heurassein, Rita Mordio, Repede, Flynn Scifo
  89640, 89653, 89657, 121382, // Tales of Zestiria / Berseria : Sorey, Mikleo, Rose, Velvet Crowe
  9513, 9111, // Fire Emblem : Marth, Sheeda
  2473, 3891, 7035, // Pokémon : Satoshi, Pikachu, Red
  8970, 17944, // Sakura Wars : Sakura Shinguji, Ichirou Oogami
  2882, 6377, 6378, 6379, // Sonic : Sonic the Hedgehog, Miles Prower, Knuckles the Echidna, Shadow the Hedgehog
  496, 498, 500, 503, 120734, 120735, 2212, 2213, // Fate / Tsukihime : Shirou Emiya, Rin Toosaka, Sakura Matou, Illyasviel von Einzbern, Ritsuka Fujimaru, Mash Kyrielight, Shiki Tohno, Arcueid Brunestud
  4606, 4604, // CLANNAD : Tomoya Okazaki, Nagisa Furukawa
  4687, 4686, 4691, 4689, 4688, // ef : Hiro Hirono, Miyako Miyamura, Renji Asou, Chihiro Shindou, Kei Shindou
  16412, 41766, 16413, 22737, // Inazuma Eleven : Mamoru Endou, Tenma Matsukaze, Shuuya Gouenji, Yuuto Kidou
  151326, // Magia Record : Iroha Tamaki
  1851, 1427, 1611, 1534, 1612, // Higurashi : Keiichi Maebara, Rena Ryuuguu, Mion Sonozaki, Rika Furude, Satoko Houjou
  67531, 67533, // Senran Kagura : Asuka, Homura
  63851, 63845, 65523, 90007, // Danganronpa : Makoto Naegi, Kyouko Kirigiri, Junko Enoshima, Hajime Hinata
  180065, 180066, 180070, // Norn9 : Koharu, Mikoto Kuga, Nanami Shiranui
  169009, 146468, 146471, // Phantasy Star Online 2 : Aika  Suzuki, Ash, Matoi
  9879, 9878, 8673, // Ace Attorney : Ryuuichi Naruhodou, Mayoi Ayasato, Reiji Mitsurugi
  121146, 121143, 121145, 141055, // Granblue Fantasy : Gran, Lyria, Vyrn, Djeeta
  176167, 176166, // Closers : Seha Lee, Seulbi Lee
  127111, 127105, 127108, // Elsword : Elsword, Aisha Landar, Rena Erindel
  121590, 120335, 122974, 122976, // Persona 5 : Ren Amamiya, Ann Takamaki, Ryuuji Sakamoto, Morgana
  133593, 133592, 133598, 126894, // Ensemble Stars : Subaru Akehoshi, Hokuto Hidaka, Makoto Yuuki, Mao Isara
  31932, 31931, 31933, // Muv-Luv : Takeru Shirogane, Sumika Kagami, Meiya Mitsurugi
  12069, 12461, 14398, 20839, // The World Ends with You : Neku Sakuraba, Shiki Misaki, Yoshiya Kiryu, Daisukenojo Bito
  288357, 127452, 30247, 72237, // Trails of Cold Steel : Lavian Winslet, Rean Schwarzer, Estelle Bright, Lloyd Bannings
  132494, 133041, 138298, // NieR:Automata : YoRHa 2-gou B-gata, YoRHa 9-gou S-gata, YoRHa A-gata 2-gou
  358221, 358222, // Gnosia : Yuuri, Setsu
]);
// Au moins « Légendaire », même si AniList les classe secondaires : personnages jouables ou essentiels dans
// le jeu d'origine. Contrairement à HEROES, ajouter quelqu'un ici ne change pas les autres cartes de l'album.
const LEADS = new Set([
  15815, // Tales of Vesperia : Raven
  89654, 89655, 89656, 89658, 89659, 121381, 129246, // Tales of Zestiria / Berseria : Alisha Diphda, Edna, Lailah, Dezel, Zaveid, Magilou, Rokurou Rangetsu
  13268, 13270, // Fire Emblem : Oguma, Navarre
  2909, 3854, 3935, 3936, 3937, 3966, 87632, 125925, 37480, 5113, 27162, 9881, 30680, 7042, 7036, 7074, 159780, 159786, 146667, 4848, // Pokémon : Kasumi, Takeshi, Musashi, Kojirou, Nyarth, Hikari, Serena, Lillie, N Harmonia, Mewtwo, Daigo Tsuwabuki, Sakaki, Akagi, Wataru, Green Okido, Gold, Dande, Hop, Gou, Shigeru Ookido
  6380, 14739, // Sonic : Rouge the Bat, Cream the Rabbit
  2087, 2514, 499, 502, 504, 16021, 16023, 67769, 51523, 84485, 2215, 506, 21728, 40624, 137154, // Fate / Tsukihime : Archer, Gilgamesh, Cú  Chulainn, Medusa, Heracles, Iskandar, Waver Velvet, Jeanne  d'Arc, Nero Claudius, Hakuno Kishinami, Akiha Tohno, Kirei Kotomine, Miyu Edelfelt, Chloe von Einzbern, Romani Archaman
  135743, 126820, 137153, // Fate/Grand Order : Babylonia : Ishtar, Merlin, Leonardo da Vinci
  4605, 4610, // CLANNAD : Kyou Fujibayashi, Youhei Sunohara
  4693, 4692, 4690, // ef : Yuu Himura, Yuuko Amamiya, Kyosuke Tsutsumi
  26939, 29849, 41960, 41961, 61553, 31006, // Inazuma Eleven : Shirou Fubuki, Ichirouta Kazemaru, Kyousuke Tsurugi, Takuto Shindou, Fei Rune, Terumi Afuro
  40006, // Magia Record : Kyouko Sakura
  30919, 35256, 35257, // Steins;Gate : Luka Urushibara, Rumiho Akiha, Moeka Kiryuu
  1313, 3128, // Higurashi : Shion Sonozaki, Hanyuu Furude
  8427, 10369, 10370, 10371, // THE iDOLM@STER : Azusa Miura, Chihaya Kisaragi, Ami Futami, Mami Futami
  67731, 67733, 67735, 67737, // Senran Kagura : Yomi, Hikage, Mirai, Haruka
  42735, 42736, 49927, 69385, // Neptunia : Compa, IF, Nepgear, Pururut
  64315, // Devil Survivor 2 : Ronaldo Kuriki
  73227, 73205, 65541, 65529, 65531, // Danganronpa : Nagito Komaeda, Chiaki Nanami, Byakuya Togami, Touko Fukawa, Aoi Asahina
  44391, 44389, 88931, 88934, // God Eater : Soma Schicksal, Rindou Amamiya, Kouta Fujiki, Sakuya Tachibana
  80899, // Grisaia : Amane Suou
  180062, 180063, 180064, 180067, 180068, 180069, 180071, 180072, 180073, // Norn9 : Natsuhiko Azuma, Senri Ichinose, Itsuki Kagami, Ron Muroboshi, Sakuya Nijou, Heishi Otomaru, Akito Shukuri, Masamune Tooya, Kakeru Yuiga
  16109, 16111, 20654, // Ace Attorney : Chihiro Ayasato, Mei Karuma, Keisuke Itonokogiri
  152383, 152385, 152386, 152389, // Chain Chronicle : Kain, Marina, Pirika, Michidia
  121149, 121150, // Granblue Fantasy : Eugen, Rosetta
  127082, 158967, 158968, 158972, 158974, 158971, 158976, // Ikemen Sengoku : Hideyoshi Toyotomi, Mitsuhide Akechi, Mitsunari Ishida, Ieyasu Tokugawa, Kenshin Uesugi, Shingen Takeda, Sasuke Sarutobi
  127100, 127103, 127104, 127107, 127109, 127110, 127106, // Elsword : Luciela R. Sourcream, Ciel, Ara Haan, Eve, Raven Cronwell, Elesis, Chung Seiker
  126095, 126247, 126248, 127081, 143807, 143808, // IDOLiSH7 : Tamaki Yotsuba, Sougo Osaka, Nagi Rokuya, Tsumugi Takanashi, Momose Sunohara, Yukito Orikasa
  125305, 125301, 125304, 140845, 205736, 140844, 211768, // Umamusume : Gold Ship, Daiwa Scarlet, Vodka, T.M. Opera O, Rice Shower, Symboli Rudolf, Haru Urara
  122975, 121635, 121782, 122977, 122978, // Persona 5 : Yuusuke Kitagawa, Futaba Sakura, Gorou Akechi, Makoto Niijima, Haru Okumura
  89828, 89829, // Ensemble Stars : Eichi Tenshouin, Rei Sakuma
  31936, 31937, 64253, // Muv-Luv : Miki Tamase, Mikoto Yoroi, Kasumi Yashiro
  192921, 16343, // The World Ends with You : Shou Minamimoto, Sanae Hanekoma
  214697, 214705, 214708, 214703, 214707, // Seven Knights : Chris, Rachel, Vanessa, Jave, Spike
  225067, 225068, 225069, 225072, 225073, 225074, 225075, 225076, // Scarlet Nexus : Hanabi Ichijo, Tsugumi Nazar, Gemma Garrison, Luka Travers, Shiden Ritter, Arashi Spring, Kyoka Eden, Kagero Donne
  284159, 284163, // Cyberpunk : Maine, Rebecca
  50121, 50327, 128898, 76164, 199309, 190373, // Trails of Cold Steel : Joshua Bright, Olivier Lenheim, Altina Orion, Rixia Mao, Giliath Osborne, Rufus Albarea
  138307, 138299, 138300, 288076, // NieR:Automata : Pascal, Adam, Eve, Pod 042
]);
const MAX_HEROES = 4, MAX_GOLD = 5, COLOR = 3, INK = 5;
/**
 * Raretés d'un album, selon l'importance dans la série : les héros sont « Mythique », les autres
 * personnages principaux « Légendaire » (5 au plus, puis « Épique »). Parmi les secondaires, les 3 premiers
 * sont « Épique », les 5 suivants « Rare », le reste « Commune ». Les figurants : « Commune ».
 * cast : [{ id, role, place }], place = rang dans la distribution d'AniList -> Map id -> 1…5
 */
function castTiers(cast, fixed = FIXED, heroes = HEROES, leads = LEADS) {
  const list = cast.map((c, i) => ({ ...c, i })).sort((a, b) => heroes.has(b.id) - heroes.has(a.id) || (ROLE_ORDER[a.role] ?? 2) - (ROLE_ORDER[b.role] ?? 2) || a.place - b.place || a.i - b.i);
  const mains = list.filter(c => c.role === 'MAIN').length;
  const listed = list.some(c => heroes.has(c.id));
  const hero = c => (listed ? heroes.has(c.id) : c.role === 'MAIN' && (mains <= MAX_HEROES || c.place === 0));
  const out = new Map();
  let gold = 0, second = 0;
  list.forEach((c, i) => {
    let t = 1;
    if (i === 0 || hero(c)) t = 5;
    else if (c.role === 'MAIN') t = gold++ < MAX_GOLD ? 4 : 3;
    else if (c.role === 'SUPPORTING') { t = second < COLOR ? 3 : second < COLOR + INK ? 2 : 1; second++; }
    out.set(c.id, fixed[c.id] || (leads.has(c.id) ? Math.max(t, 4) : t));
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

// Défi d'album : éclats donnés une seule fois quand l'album est complet
const albumReward = size => (size < RULES.albumMin ? 0 : Math.min(1500, Math.max(50, size * 10)));

/* ------------------------------- Boosters gratuits ------------------------------- */
function charges(c, now = Date.now()) {
  if (!c || !Number.isFinite(c.at)) return { n: RULES.maxCharges, at: now };
  if (c.at > now) return { n: c.n, at: now }; // horloge reculée : on repart de maintenant
  const gained = Math.floor((now - c.at) / RULES.rechargeMs);
  const n = Math.min(RULES.maxCharges, c.n + gained);
  return { n, at: n >= RULES.maxCharges ? now : c.at + gained * RULES.rechargeMs };
}
// Version a plus récente que b ? (« 1.10.0 » > « 1.9.2 »)
function newer(a, b) {
  const p = v => String(v || '').split('.').map(n => parseInt(n, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/** Un booster « Mise à jour » par nouvelle version d'AniDeck lancée (et un au premier lancement). Renvoie true s'il est donné. */
function grantUpdate(save, version) {
  if (!version || (save.seenVersion && !newer(version, save.seenVersion))) return false;
  save.seenVersion = String(version);
  save.updatePacks = Math.min(RULES.updateMax, (Math.trunc(+save.updatePacks) || 0) + 1);
  return true;
}
// Choix du jour dans une liste : le même pour tout le monde
/** Choix stable : le gagnant ne change pas quand d'autres éléments entrent ou sortent de la liste
 *  (seulement s'il en sort lui-même ou qu'un nouveau le dépasse). Sert à la carte du mois. */
function pickStable(key, list) {
  let best = null, top = -1;
  for (const x of list) {
    let h = 2166136261;
    for (const ch of key + ':' + x) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    if (h > top || (h === top && String(x) < String(best))) { top = h; best = x; }
  }
  return best;
}
// Cartes du mois fixées à la main (identifiant AniList), quand le choix a déjà été vu par les joueurs
const MONTH_CARDS = { '2026-12': 279506 }; // Guel Jeturk, choisie par la 1.3.0

function pickOfDay(day, list) {
  if (!list.length) return null;
  let h = 2166136261;
  for (const ch of 'anideck' + day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return list.slice().sort()[((h ^ (h >>> 13)) >>> 0) % list.length];
}

/* ------------------------------ Missions de la semaine ------------------------------
 * Compteurs remis à zéro chaque lundi ; chaque mission réussie donne un booster bonus. */
const MISSIONS = [
  { id: 'boosters', name: 'Ouvrir 15 boosters', stat: 'opened', goal: 15 },
  { id: 'anidle', name: 'Réussir 5 Anidle', stat: 'anidle', goal: 5 },
  { id: 'nouveaux', name: 'Obtenir 40 nouveaux personnages', stat: 'fresh', goal: 40 },
  { id: 'recyclage', name: 'Recycler 30 doublons', stat: 'recycled', goal: 30 },
];
const BONUS_MAX = 10; // boosters bonus gardés au plus
// Quêtes du jour : remises à zéro à minuit, chacune donne des éclats
const DAILY = [
  { id: 'j-boosters', name: 'Ouvrir 3 boosters', stat: 'opened', goal: 3, gain: 30 },
  { id: 'j-anidle', name: "Réussir l'Anidle du jour", stat: 'anidle', goal: 1, gain: 20 },
  { id: 'j-nouveaux', name: 'Obtenir 5 nouveaux personnages', stat: 'fresh', goal: 5, gain: 30 },
  { id: 'j-recyclage', name: 'Recycler 10 doublons', stat: 'recycled', goal: 10, gain: 20 },
];
// GameDeck : ses propres quêtes (stat 'anidle' = Gamedle, 'albums' = boosters d'album, 'shiny' = brillantes)
const GAME_DAILY = [
  { id: 'g-boosters', name: 'Ouvrir 4 boosters', stat: 'opened', goal: 4, gain: 35 },
  { id: 'g-gamedle', name: 'Réussir le Gamedle du jour', stat: 'anidle', goal: 1, gain: 20 },
  { id: 'g-album', name: "Ouvrir un booster d'album", stat: 'albums', goal: 1, gain: 40 },
  { id: 'g-recyclage', name: 'Recycler 12 doublons', stat: 'recycled', goal: 12, gain: 25 },
];
const GAME_MISSIONS = [
  { id: 'g-boosters', name: 'Ouvrir 20 boosters', stat: 'opened', goal: 20 },
  { id: 'g-gamedle', name: 'Réussir 4 Gamedle', stat: 'anidle', goal: 4 },
  { id: 'g-nouveaux', name: 'Obtenir 30 nouveaux personnages', stat: 'fresh', goal: 30 },
  { id: 'g-brillante', name: 'Obtenir une carte brillante', stat: 'shiny', goal: 1 },
];
const STATS = () => ({ opened: 0, anidle: 0, fresh: 0, recycled: 0, albums: 0, shiny: 0 });
function today(save, now = Date.now()) {
  const key = dayKey(now);
  if (!save.today || save.today.key !== key) save.today = { key, ...STATS(), done: [] };
  return save.today;
}
/** Quêtes du jour réussies pas encore récompensées : leurs éclats. Renvoie les quêtes récompensées. */
function completeDaily(save, now = Date.now(), list = DAILY) {
  const d = today(save, now);
  const fresh = list.filter(q => !d.done.includes(q.id) && d[q.stat] >= q.goal);
  for (const q of fresh) { d.done = [...d.done, q.id]; save.shards += q.gain; }
  return fresh;
}
const daily = (save, now = Date.now(), list = DAILY) => { const d = today(save, now); return list.map(q => ({ ...q, n: Math.min(q.goal, d[q.stat] || 0), done: d.done.includes(q.id) })); };
const weekKey = (now = Date.now()) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d.getTime()); };
function week(save, now = Date.now()) {
  const key = weekKey(now);
  if (!save.week || save.week.key !== key) save.week = { key, ...STATS(), done: [] };
  return save.week;
}
const track = (save, stat, n = 1, now = Date.now()) => {
  if (!(n > 0)) return;
  for (const o of [week(save, now), today(save, now)]) o[stat] = (o[stat] || 0) + n; // compteur ajouté depuis : part de 0
  const m = month(save, now);
  if (stat in m) m[stat] += n;
};
/** Missions réussies pas encore récompensées : un booster bonus chacune. Renvoie les missions récompensées. */
function completeMissions(save, now = Date.now(), list = MISSIONS) {
  const w = week(save, now);
  const fresh = list.filter(m => !w.done.includes(m.id) && w[m.stat] >= m.goal);
  for (const m of fresh) { w.done = [...w.done, m.id]; save.bonusPacks = Math.min(BONUS_MAX, (save.bonusPacks || 0) + 1); }
  return fresh;
}
const missions = (save, now = Date.now(), list = MISSIONS) => { const w = week(save, now); return list.map(m => ({ ...m, n: Math.min(m.goal, w[m.stat] || 0), done: w.done.includes(m.id) })); };

/* ---------------------------------- Carte du mois ----------------------------------
 * Une carte Légendaire ou Mythique par mois, la même pour tous. Elle peut tomber dans n'importe quel booster ;
 * la quête du mois la garantit, avec son édition spéciale (alt) à montrer dans la vitrine. */
const QUEST = [
  { stat: 'opened', name: 'Ouvrir 40 boosters', goal: 40 },
  { stat: 'anidle', name: 'Réussir 8 Anidle', goal: 8 },
];
const GAME_QUEST = [
  { stat: 'opened', name: 'Ouvrir 35 boosters', goal: 35 },
  { stat: 'anidle', name: 'Réussir 10 Gamedle', goal: 10 },
];
const monthKey = (now = Date.now()) => dayKey(now).slice(0, 7);
function month(save, now = Date.now()) {
  const key = monthKey(now);
  if (!save.month || save.month.key !== key) save.month = { key, opened: 0, anidle: 0, done: false };
  return save.month;
}
const quest = (save, now = Date.now(), list = QUEST) => { const m = month(save, now); return { done: m.done, steps: list.map(q => ({ ...q, n: Math.min(q.goal, m[q.stat] || 0) })) }; };
/** Quête du mois finie : la carte et son édition spéciale. card : la carte du mois. Renvoie true une seule fois. */
function completeQuest(save, card, now = Date.now(), list = QUEST) {
  const m = month(save, now);
  if (m.done || !card || list.some(q => (m[q.stat] || 0) < q.goal)) return false;
  m.done = true;
  addCard(save, card, now);
  save.cards[card.id].alt = m.key;
  return true;
}

/* ---------------------------------- Collection ---------------------------------- */
// Augmenter SEASON remet à zéro la collection de tous les joueurs, une fois, à leur premier lancement.
const SEASON = 2; // 2 : raretés et personnages refaits (1.0.3)
const current = s => !!s && s.season === SEASON;
/** Collection d'une ancienne saison -> collection vide. Restent : les succès et les animés ajoutés.
 *  updatedAt à 0 : une collection de la nouvelle saison, commencée sur un autre PC, passe toujours devant. */
function newSeason(save, now = Date.now()) {
  if (current(save)) return save;
  const s = { ...emptySave(), userId: save.userId || null, animes: save.animes || [], unlocked: save.unlocked || {} };
  return isEmpty({ ...emptySave(), ...save }) ? s : { ...s, since: now };
}
const emptySave = () => ({ v: 1, season: SEASON, since: 0, userId: null, cards: {}, shards: 0, charges: null, daily: '', pity: 0, opened: 0, traded: 0, recycled: 0, escrow: {}, done: [], animes: [], month: null, today: null, seenVersion: '', updatePacks: 0, anidle: null, anidleStreak: null, week: null, bonusPacks: 0, watchDone: null, watchPacks: [], watchV: 0, watchDay: null, unlocked: {}, completed: {}, showcase: cleanShowcase(null), updatedAt: 0 });
const isEmpty = s => !s.opened && !Object.keys(s.cards).length;
// Aussi appliqué aux cartes venues d'un ami : rien d'autre que des champs connus, au bon type
const cleanImage = u => (/^https:\/\/(s4\.anilist\.co|(?:upload|thumb)\.wikimedia\.org|static\.wikia\.nocookie\.net)\//.test(u) ? String(u).slice(0, 300) : '');
const cardInfo = c => ({
  id: Math.trunc(+c.id) || 0, name: String(c.name || '').slice(0, 200), image: cleanImage(c.image),
  album: Math.trunc(+c.album) || null, albumTitle: String(c.albumTitle || '').slice(0, 300), role: String(c.role || '').slice(0, 20),
  tier: Math.min(5, Math.max(1, Math.trunc(+c.tier) || 1)), // sert quand l'animé n'est pas dans la liste du joueur
  ...(/^\d{4}-\d{2}$/.test(c.alt) ? { alt: c.alt } : {}), // édition spéciale de la carte du mois (ce mois-là)
});
const cleanCards = l => (Array.isArray(l) ? l : []).filter(c => c && typeof c === 'object').map(c => {
  const n = Math.max(1, Math.trunc(+c.n) || 1), h = Math.min(n, Math.max(0, Math.trunc(+c.holo) || 0));
  return { ...cardInfo(c), n, ...(h ? { holo: h } : {}) };
}).filter(c => c.id > 0);

/* Cartes brillantes : dans la collection, n compte tous les exemplaires et holo ceux qui brillent.
 * Dans un échange ou la vitrine, holo: 1 désigne un exemplaire brillant. */
const plain = c => c.n - (c.holo || 0);
const has = (save, c) => { const h = save.cards[c.id]; return !!h && (c.holo ? (h.holo || 0) > 0 : plain(h) > 0); };
// L'édition spéciale de la carte du mois reste à son propriétaire : elle ne part pas dans un échange
const oneCard = (c, holo) => { const { alt, ...x } = cardInfo(c); return { ...x, ...(holo ? { holo: 1 } : {}) }; };
// Doublons à recycler : une brillante n'est jamais recyclée, et elle suffit à garder le personnage
const spare = c => (c.holo ? plain(c) : c.n - 1);

/* Vitrine : les personnages préférés, visibles par les amis. La première place est la grande carte.
 * Les cartes y sont recopiées en entier, pour lire la vitrine d'un ami sans charger toute sa collection. */
const SHOWCASE = 9, BADGES = 6; // badges : les derniers albums complétés
function cleanShowcase(s) {
  s = s && typeof s === 'object' ? s : {};
  const cards = Array.isArray(s.cards) ? s.cards : [];
  const count = x => Math.max(0, Math.trunc(+x) || 0);
  return { title: String(s.title || '').trim().slice(0, 40), cards: Array.from({ length: SHOWCASE }, (_, i) => cleanCards([cards[i]])[0] || null), owned: count(s.owned), top: count(s.top), holo: count(s.holo), albums: count(s.albums),
    badges: (Array.isArray(s.badges) ? s.badges : []).filter(b => b && typeof b === 'object').slice(0, BADGES).map(b => ({ title: String(b.title || '').slice(0, 300), cover: cleanImage(b.cover) })) };
}
/** ids : une carte par place (0 = vide). Une carte absente de la collection ou en double laisse sa place vide. */
function setShowcase(save, ids, title, tierOf) {
  const seen = new Set();
  const cards = ids.slice(0, SHOWCASE).map(id => { const c = save.cards[id]; return c && !seen.has(c.id) && seen.add(c.id) ? { ...oneCard(c, c.holo), ...(c.alt ? { alt: c.alt } : {}), tier: tierOf(c.id) } : null; });
  const all = Object.keys(save.cards);
  const done = Object.values(save.completed || {}).sort((a, b) => b.at - a.at);
  save.showcase = cleanShowcase({ title, cards, owned: all.length, top: all.filter(id => tierOf(+id) === 5).length, holo: all.filter(id => save.cards[id].holo).length, albums: done.length, badges: done });
}
const refreshShowcase = (save, tierOf) => { const s = cleanShowcase(save.showcase); setShowcase(save, s.cards.map(c => (c ? c.id : 0)), s.title, tierOf); };

function addCard(save, c, now = Date.now()) {
  const have = save.cards[c.id];
  const holo = ((have && have.holo) || 0) + (c.holo ? 1 : 0);
  const { alt, ...info } = cardInfo(c);
  save.cards[c.id] = { ...info, n: (have ? have.n : 0) + 1, ...(holo ? { holo } : {}), ...(have && have.alt ? { alt: have.alt } : {}), first: have ? have.first : now };
  return !have;
}
function takeCard(save, id, holo = false) {
  const have = save.cards[id];
  if (!have) return false;
  if (have.holo && (holo || !plain(have)) && !--have.holo) delete have.holo;
  if (--have.n <= 0) delete save.cards[id];
  return true;
}
/** Albums complets pas encore récompensés. albums : [{ id, ids, title, cover, owned, total }]. Le badge reste acquis
 *  même si une carte est échangée ou si l'album grandit. Renvoie les albums récompensés. */
function completeAlbums(save, albums, now = Date.now()) {
  const fresh = albums.filter(a => a.total >= RULES.albumMin && a.owned >= a.total && !a.ids.some(id => save.completed[id]));
  return fresh.map(a => {
    const gain = albumReward(a.total);
    save.completed[a.id] = { at: now, title: a.title, cover: a.cover };
    save.shards += gain;
    return { title: a.title, gain };
  });
}
/** Recycle les doublons (un exemplaire reste toujours). Renvoie les éclats gagnés. */
function recycle(save, tierOf, ids = null, doubleId = 0) {
  let gain = 0;
  for (const c of Object.values(save.cards)) {
    const k = spare(c);
    if ((ids && !ids.includes(c.id)) || k < 1) continue;
    gain += k * value(tierOf(c.id)) * (c.id === doubleId ? RULES.monthRecycle : 1);
    save.recycled += k;
    c.n -= k;
  }
  save.shards += gain;
  return gain;
}

/* ----------------------------------- Échanges -----------------------------------
 * Proposer un échange met mes cartes de côté (escrow). Le serveur garde l'état de
 * l'échange ; chaque joueur applique le résultat une seule fois sur sa collection. */
// Échange d'avant la remise à zéro : ses cartes n'existent plus (sauf s'il a mes cartes de côté, donc récent)
const isStale = (save, t) => t.created < save.since && !save.escrow[t.id];
function settle(save, trades, uid) {
  let changed = false;
  for (const t of trades) {
    if (isStale(save, t)) continue;
    if (t.from === uid && save.escrow[t.id] && t.status !== 'pending') {
      for (const c of t.status === 'accepted' ? t.want : t.give) addCard(save, c);
      if (t.status === 'accepted') save.traded++;
      delete save.escrow[t.id];
      changed = true;
    } else if (t.to === uid && t.status === 'accepted' && !save.done.includes(t.id)) {
      for (const c of t.want) takeCard(save, c.id, !!c.holo);
      for (const c of t.give) addCard(save, c);
      save.traded++;
      save.done = [...save.done, t.id].slice(-500);
      changed = true;
    }
  }
  return changed;
}

/* ------------------------------------ Albums ------------------------------------ */
const CORE = 15; // personnages les plus importants d'un animé (AniList les donne dans l'ordre)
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
  // les plus importants seulement : les figurants et les invités d'un épisode croisé fausseraient la comparaison
  const core = new Map(medias.map(m => [m.id, (m.characters || []).slice(0, CORE)]));
  const size = new Map(medias.map(m => [m.id, core.get(m.id).length]));
  const byChar = new Map();
  const shared = new Map();
  for (const m of medias) {
    for (const r of m.relations || []) if (parent.has(r)) union(m.id, r);
    for (const c of core.get(m.id)) {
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

module.exports = { GAME_DAILY, GAME_MISSIONS, GAME_QUEST, TIERS, RULES, value, dayKey, HEROES, LEADS, castTiers, draw, expectedValue, albumPrice, charges, newer, grantUpdate, MISSIONS, DAILY, today, completeDaily, daily, QUEST, monthKey, month, quest, completeQuest, weekKey, week, track, completeMissions, missions, pickOfDay, pickStable, MONTH_CARDS, albumReward, completeAlbums, has, oneCard, spare, SEASON, current, newSeason, emptySave, isEmpty, cardInfo, cleanCards, addCard, takeCard, recycle, SHOWCASE, cleanShowcase, setShowcase, refreshShowcase, isStale, settle, groupAlbums, CORE };
