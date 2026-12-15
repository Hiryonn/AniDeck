// Lien avec AniWatch : un animé fini dans AniWatch sur ce PC donne un booster de son album, une seule fois.
// AniDeck lit seulement les fichiers d'AniWatch (bibliothèque et progression), sans jamais les modifier.
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_PACKS = 10; // boosters AniWatch gardés au plus

// Même règle qu'AniWatch : son ancien nom « Ednid Anime » passe avant
function dataDir(appData) {
  for (const name of ['Ednid Anime', 'AniWatch']) {
    const d = path.join(appData, name, 'data');
    if (fs.existsSync(path.join(d, 'library.json'))) return d;
  }
  return null;
}
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

/** Animés dont tous les épisodes sont vus : [{ media, ids, title }], media = identifiant AniList principal */
function finished(library, progress) {
  const out = [];
  for (const a of (library && library.animes) || []) {
    const eps = (a.seasons || []).flatMap(s => s.episodes || []);
    if (!eps.length || !eps.every(e => progress && progress[e.id] && progress[e.id].watched)) continue;
    const ids = [a.anilistId, ...(a.seasons || []).map(s => s.anilist && s.anilist.id)].filter(id => Number.isInteger(id) && id > 0);
    if (ids.length) out.push({ media: ids[0], ids: [...new Set(ids)], title: String(a.title || a.folderName || '') });
  }
  return out;
}
function scan(appData) {
  const d = dataDir(appData);
  if (!d) return null;
  return finished(read(path.join(d, 'library.json')), read(path.join(d, 'progress.json')) || {});
}

/** Nouveaux animés finis. Au premier passage, ceux déjà finis sont notés sans booster. Renvoie les nouveaux. */
function fresh(save, list) {
  if (!Array.isArray(save.watchDone)) { save.watchDone = list.map(a => a.media); return []; }
  return list.filter(a => !save.watchDone.includes(a.media));
}
/** Note l'animé comme récompensé et garde son booster. media : un animé de l'album, ou null si aucun personnage */
function reward(save, a, media, title) {
  save.watchDone = [...save.watchDone, a.media];
  if (!media) return false;
  save.watchPacks = [...(save.watchPacks || []), { media, title }].slice(-MAX_PACKS);
  return true;
}

module.exports = { MAX_PACKS, dataDir, finished, scan, fresh, reward };
