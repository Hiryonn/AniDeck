// Albums thématiques : des collections qui traversent les séries. Pas de booster à elles :
// leurs cartes viennent des boosters habituels. Les compléter rapporte des éclats et un badge, comme un album.
'use strict';

// Listes faites à la main (identifiants AniList des personnages). Un personnage absent du jeu est ignoré.
const FIXED = [
  {
    id: 't-mechants', title: 'Les méchants', desc: 'Les grands adversaires et manipulateurs de tes séries.',
    ids: [
      4004, 719, 2734, 1086, 2455, 53901, 129132, 133701, 424, 38566, 651, 650, 351, 137080, 506, 2514, // Dio, Johan, Vicious, Aizen, Orochimaru, Madara, Muzan, Sukuna, Griffith, Kyubey, Envy, Lust, Greed, Makima, Kirei, Gilgamesh
      65523, 69725, 31, 58, 23277, 89226, 125956, 65239, 90170, 2948, 1257, 5610, 126069, 3180, 12055, 27155, // Junko, Makishima, Hisoka, Chrollo, Meruem, Shigaraki, All For One, Esdeath, Petelgeuse, Takasugi, Gendou, Charles, Kaguya Ootsutsuki, Pain, Kira, Diavolo
      17676, 289584, 133702, 141694, 141918, 121701, 2754, 126378, 3696, 126061, 16030, 80, // Pucci, Kenjaku, Mahito, Akaza, Kokushibo, Isabella, Doflamingo, Dabi, Shou Tucker, Ragyou, Zouken, Light
    ],
  },
  {
    id: 't-soeurs', title: 'Les sœurs', desc: 'Sœurs, jumelles et demi-sœurs.',
    ids: [
      126371, 126372, 126373, 126374, 126375, 88575, 88576, 19565, 19571, 24544, 4605, 4608, 1555, 12563, 498, 500, // Nakano, Rem et Ram, Yui et Ui Hirasawa, Kirino, Kyou et Ryou, Hinata et Hanabi, Rin et Sakura
      10370, 10371, 1611, 1313, 127613, 127222, 127841, 2170, 2171, 13701, 17729, 19737, 5190, 30225, 83367, 83209, // Ami et Mami, Mion et Shion, Kaede, Mai et Nodoka, Tsukasa et Kagami, Misaka, Mirajane et Lisanna, Yuzu et Mei
      127518, 82525, 55741, 65263, 89519, 151326, 164942, 31008, // Nezuko, Shiro, Miyuki Shiba, Kotori, Mocha, Iroha et Ui Tamaki, Ruri Gokou
    ],
  },
];
// Listes tirées des genres des animés : les héros (ou les cartes rares) des séries de ce genre
const BY_GENRE = [
  { id: 't-mechas', title: 'Les pilotes de mecha', desc: 'Les héros des séries de robots géants.', genre: 'Mecha', min: 5 },
  { id: 't-magical', title: 'Les magical girls', desc: 'Les cartes Légendaire et Mythique des séries de magical girls.', genre: 'Mahou Shoujo', min: 4 },
  { id: 't-sport', title: 'Les sportifs', desc: 'Les héros des animés de sport.', genre: 'Sports', min: 5 },
  { id: 't-musique', title: 'Idoles et musiciens', desc: 'Les héros des animés musicaux.', genre: 'Music', min: 5 },
];

/** chars : [{ id, tier, album, image }], albums : Map id -> { genres } -> [{ id, title, desc, ids, cover }] */
function list(chars, albums) {
  const byId = new Map(chars.map(c => [c.id, c]));
  const out = FIXED.map(t => ({ ...t, ids: t.ids.filter(id => byId.has(id)) }));
  for (const t of BY_GENRE) {
    const ids = chars.filter(c => c.tier >= t.min && ((albums.get(c.album) || {}).genres || []).includes(t.genre)).map(c => c.id);
    out.push({ id: t.id, title: t.title, desc: t.desc, ids });
  }
  // couverture : la carte la plus rare de la collection
  return out.filter(t => t.ids.length).map(t => ({ ...t, cover: (t.ids.map(id => byId.get(id)).sort((a, b) => b.tier - a.tier)[0] || {}).image || '' }));
}
const isTheme = id => /^t-[a-z]+$/.test(String(id));

module.exports = { FIXED, BY_GENRE, list, isTheme };
