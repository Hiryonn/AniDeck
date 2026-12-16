// Lien avec AniWatch et AniRate : un animé fini dans AniWatch, ou noté « Terminé » dans AniRate, sur ce PC
// donne un booster de son album, une seule fois. AniDeck lit seulement leurs fichiers, sans jamais les modifier.
'use strict';
const fs = require('fs');
const path = require('path');

const PAST_PER_DAY = 5; // boosters de la réserve (animés finis avant) ouverts par jour
const V = 3; // 2 : les animés finis avant la 1.2.0 comptent aussi ; 3 : la liste AniRate aussi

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
/** Liste AniRate (data/list.json) : les animés terminés ou revus. Identifiants AniList, comme AniDeck. */
const anirateFile = appData => { const f = path.join(appData, 'AniRate', 'data', 'list.json'); return fs.existsSync(f) ? f : null; };
function rated(list) {
  const e = list && list.entries;
  return (Array.isArray(e) ? e : Object.values(e || {}))
    .filter(x => x && Number.isInteger(x.id) && x.id > 0 && (x.status === 'COMPLETED' || x.status === 'REPEATING'))
    .map(x => ({ media: x.id, ids: [x.id], title: String((x.media && (x.media.french || x.media.romaji || x.media.title)) || '') }));
}
/** Lien possible : AniWatch ou AniRate installé sur ce PC */
const linked = appData => !!(dataDir(appData) || anirateFile(appData));
function scan(appData) {
  const d = dataDir(appData), f = anirateFile(appData);
  if (!d && !f) return null;
  const out = d ? finished(read(path.join(d, 'library.json')), read(path.join(d, 'progress.json')) || {}) : [];
  const seen = new Set(out.flatMap(a => a.ids));
  for (const a of f ? rated(read(f)) : []) if (!seen.has(a.media)) { seen.add(a.media); out.push(a); }
  return out;
}

/** Animés finis pas encore récompensés. Au premier passage (ou en venant de la 1.2/1.3, qui ne comptait pas
 *  les animés déjà finis), tous les animés finis comptent ; ils sont marqués past. */
function fresh(save, list) {
  if (save.watchV !== V || !Array.isArray(save.watchDone)) {
    // en venant de la 2 : les animés déjà récompensés le restent, les animés AniRate rejoignent la réserve
    const kept = save.watchV === 2 && Array.isArray(save.watchDone) ? save.watchDone : [];
    save.watchV = V;
    save.watchDone = kept;
    return list.filter(a => !kept.includes(a.media)).map(a => ({ ...a, past: true }));
  }
  return list.filter(a => !save.watchDone.includes(a.media));
}
/** Note l'animé comme récompensé et garde son booster. media : un animé de l'album, ou null si aucun personnage */
function reward(save, a, media, title) {
  save.watchDone = [...save.watchDone, a.media];
  if (!media) return false;
  save.watchPacks = [...(save.watchPacks || []), { media, title, ...(a.past ? { past: true } : {}) }];
  return true;
}

/** Boosters de la réserve encore ouvrables aujourd'hui */
const pastLeft = (save, day) => PAST_PER_DAY - (save.watchDay && save.watchDay.key === day ? save.watchDay.n : 0);
function usePast(save, day) {
  if (pastLeft(save, day) < 1) throw new Error(`Tu as déjà ouvert ${PAST_PER_DAY} boosters de ta réserve AniWatch aujourd'hui : reviens demain.`);
  save.watchDay = { key: day, n: PAST_PER_DAY - pastLeft(save, day) + 1 };
}

module.exports = { V, PAST_PER_DAY, pastLeft, usePast, dataDir, linked, finished, rated, scan, fresh, reward };
