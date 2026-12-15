// Refait les données de GameDeck depuis IGDB (base de jeux vidéo de Twitch) :
//   ressources/jeux.json         les jeux et leurs personnages (même forme que personnages.json)
//   ressources/fiches-jeux.json  la fiche de chaque personnage (description anglaise, traduite dans le jeu)
//   ressources/themes-jeux.json  studios et plateformes de chaque jeu (booster du jour, Gamedle)
//
//   node tools/jeux.js            les 500 jeux les plus connus (nombre de notes sur IGDB) qui ont des personnages
//   node tools/jeux.js 800        un autre nombre de jeux
//   node tools/jeux.js --ajout 1942,1020   garder la liste et ajouter ces jeux (identifiants IGDB)
//
// Clé : igdb.json à la racine du dépôt, { "id": "…", "secret": "…" } (application Twitch, voir dev.twitch.tv).
// Ce fichier reste sur le PC (.gitignore) : la clé n'est ni dans le dépôt ni dans le jeu.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = f => path.join(ROOT, 'ressources', f);
const MAX_CHARS = 40; // personnages gardés par jeu, les plus importants d'abord
const MIN_CHARS = 3; // un jeu avec moins de personnages illustrés n'a pas d'album

const GENRE = {
  'Role-playing (RPG)': 'RPG', Shooter: 'Tir', Platform: 'Plateforme', Adventure: 'Aventure', Fighting: 'Combat', Puzzle: 'Réflexion',
  Racing: 'Course', 'Real Time Strategy (RTS)': 'Stratégie', Simulator: 'Simulation', Sport: 'Sport', Strategy: 'Stratégie',
  'Turn-based strategy (TBS)': 'Stratégie', Tactical: 'Tactique', "Hack and slash/Beat 'em up": 'Beat them all', 'Quiz/Trivia': 'Quiz',
  Pinball: 'Flipper', Arcade: 'Arcade', 'Visual Novel': 'Visual novel', Indie: 'Indépendant', 'Card & Board Game': 'Cartes et plateau',
  MOBA: 'MOBA', 'Point-and-click': 'Point & click', Music: 'Musique',
};
// Plateformes regroupées par famille : un thème « PlayStation » plutôt que PS1, PS2…
function family(p) {
  const n = `${p.name || ''} ${p.abbreviation || ''}`;
  if (/PlayStation|PS[0-9P]|PSV/i.test(n)) return 'PlayStation';
  if (/Xbox|XONE|XSX/i.test(n)) return 'Xbox';
  if (/Nintendo|Switch|Wii|Game ?Boy|GBA|NES|SNES|N64|GameCube|3DS|NDS|Virtual Boy/i.test(n)) return 'Nintendo';
  if (/^PC|Windows|Mac|Linux|DOS/i.test(n)) return 'PC';
  if (/Android|iOS/i.test(n)) return 'Mobile';
  if (/Sega|Genesis|Mega Drive|Dreamcast|Saturn/i.test(n)) return 'Sega';
  return null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
let token = null, key = null;
async function auth() {
  try { key = JSON.parse(fs.readFileSync(path.join(ROOT, 'igdb.json'), 'utf8')); } catch { throw new Error('Clé IGDB absente : crée igdb.json à la racine du dépôt, { "id": "…", "secret": "…" }.'); }
  const r = await fetch(`https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(key.id)}&client_secret=${encodeURIComponent(key.secret)}&grant_type=client_credentials`, { method: 'POST' });
  const j = await r.json();
  if (!j.access_token) throw new Error('Twitch a refusé la clé : ' + JSON.stringify(j));
  token = j.access_token;
}
// 4 requêtes par seconde au plus
async function igdb(endpoint, body) {
  for (let essai = 0; ; essai++) {
    await sleep(300);
    const r = await fetch('https://api.igdb.com/v4/' + endpoint, { method: 'POST', headers: { 'Client-ID': key.id, Authorization: 'Bearer ' + token, Accept: 'application/json' }, body });
    if (r.status === 429 && essai < 5) { await sleep(2000); continue; }
    const text = await r.text();
    if (!r.ok) throw new Error(`IGDB ${endpoint} : HTTP ${r.status} ${text.slice(0, 300)}`);
    return JSON.parse(text);
  }
}
const chunks = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
const image = (id, size = 'cover_big') => (id ? `https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg` : '');
const GAME_FIELDS = 'name,first_release_date,total_rating_count,genres.name,franchise,franchises,collections,involved_companies.company.name,involved_companies.developer,platforms.name,platforms.abbreviation,cover.image_id,alternative_names.name,alternative_names.comment';

/** Les jeux les plus connus : jeux principaux, remakes et remasters, triés par nombre de notes */
async function popular(n) {
  const out = [];
  for (let offset = 0; out.length < n * 3 && offset < 3000; offset += 500) {
    const page = await igdb('games', `fields ${GAME_FIELDS}; where total_rating_count > 20 & version_parent = null & game_type = (0,8,9); sort total_rating_count desc; limit 500; offset ${offset};`);
    out.push(...page);
    if (page.length < 500) break;
  }
  return out;
}
const byIds = async ids => (await Promise.all(chunks(ids, 500).map(l => igdb('games', `fields ${GAME_FIELDS}; where id = (${l.join(',')}); limit 500;`)))).flat();

/** Personnages illustrés de ces jeux : id du jeu -> [personnage] */
async function characters(gameIds) {
  const all = new Map();
  for (const l of chunks(gameIds, 50)) {
    for (let offset = 0; ; offset += 500) {
      const page = await igdb('characters', `fields name,akas,description,games,mug_shot.image_id,character_gender.name,character_species.name,gender,species; where games = (${l.join(',')}) & mug_shot != null; limit 500; offset ${offset};`);
      for (const c of page) all.set(c.id, c);
      if (page.length < 500) break;
    }
    process.stdout.write('.');
  }
  return all;
}

(async () => {
  const args = process.argv.slice(2);
  const add = args[0] === '--ajout' ? args[1].split(',').map(Number).filter(Boolean) : null;
  const want = add ? 0 : Math.max(10, parseInt(args[0], 10) || 500);
  await auth();
  let games;
  if (add) {
    const old = JSON.parse(fs.readFileSync(OUT('jeux.json'), 'utf8')).map(m => m.id);
    games = await byIds([...new Set([...old, ...add])]);
  } else games = await popular(want);
  console.log(`${games.length} jeux candidats, recherche des personnages`);
  const chars = await characters(games.map(g => g.id));
  console.log('');
  const castOf = new Map();
  for (const c of chars.values()) for (const g of c.games || []) { if (!castOf.has(g)) castOf.set(g, []); castOf.get(g).push(c); }
  // Les jeux avec assez de personnages, dans l'ordre de popularité, jusqu'au nombre voulu
  const kept = games.filter(g => (castOf.get(g.id) || []).length >= MIN_CHARS).slice(0, add ? Infinity : want);
  const keptIds = new Set(kept.map(g => g.id));
  // Même série (collection) ou même franchise : un seul album
  const seriesOf = g => [...(g.collections || []), ...(g.franchise ? [g.franchise] : []), ...(g.franchises || []).map(f => 'f' + f)].map(String);
  const rows = kept.map(g => {
    const series = new Set(seriesOf(g));
    const relations = kept.filter(o => o.id !== g.id && seriesOf(o).some(s => series.has(s))).map(o => o.id);
    // Importance : les personnages présents dans le plus de jeux d'abord, puis les plus anciens sur IGDB
    const cast = castOf.get(g.id).slice().sort((a, b) => (b.games || []).length - (a.games || []).length || a.id - b.id).slice(0, MAX_CHARS);
    const fr = ((g.alternative_names || []).find(a => /french|fran[cç]ais/i.test(a.comment || '')) || {}).name || '';
    return {
      id: g.id, title: { romaji: g.name, english: g.name }, fr, year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
      genres: [...new Set((g.genres || []).map(x => GENRE[x.name] || x.name))], cover: image(g.cover && g.cover.image_id), relations,
      characters: cast.map((c, i) => ({ id: c.id, name: c.name, image: image(c.mug_shot.image_id), role: i < 3 ? 'MAIN' : 'SUPPORTING' })),
    };
  }).sort((a, b) => a.id - b.id);
  const facts = {}, themes = {};
  for (const r of rows) for (const c of r.characters) {
    const x = chars.get(c.id);
    facts[c.id] = { text: String(x.description || '').slice(0, 1500), gender: (x.character_gender && x.character_gender.name) || ['Male', 'Female', 'Other'][x.gender] || '', species: (x.character_species && x.character_species.name) || '', akas: (x.akas || []).slice(0, 4) };
  }
  for (const g of kept) themes[g.id] = {
    studios: [...new Set((g.involved_companies || []).filter(i => i.developer && i.company).map(i => i.company.name))].slice(0, 3),
    platforms: [...new Set((g.platforms || []).map(family).filter(Boolean))],
  };
  fs.writeFileSync(OUT('jeux.json'), '[\n' + rows.map(m => JSON.stringify(m)).join(',\n') + '\n]\n'); // un jeu par ligne
  fs.writeFileSync(OUT('fiches-jeux.json'), JSON.stringify(facts));
  fs.writeFileSync(OUT('themes-jeux.json'), JSON.stringify(themes, null, 1));
  if (!fs.existsSync(OUT('raretes-jeux.json'))) fs.writeFileSync(OUT('raretes-jeux.json'), '{}\n');
  console.log(`${rows.length} jeux, ${rows.reduce((n, r) => n + r.characters.length, 0)} cartes (avant doublons), ${keptIds.size < want ? `seulement ${keptIds.size} jeux avec assez de personnages` : 'ok'}`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
