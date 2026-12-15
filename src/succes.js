// Succès d'AniDeck, déclarés dans ednid-game.json (lu par le launcher à la racine du dossier installé).
// Les succès débloqués sont recopiés dans succes.json, dans le dossier que le launcher surveille.
'use strict';
const fs = require('fs');
const path = require('path');

function loadManifest() {
  const places = [path.join(__dirname, '..', 'ednid-game.json')];
  if (process.resourcesPath) places.push(path.join(process.resourcesPath, '..', 'ednid-game.json'));
  for (const f of places) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* suivant */ } }
  return { achievements: [] };
}
const DEFS = loadManifest().achievements || [];
// Succès de GameDeck : identifiants « gd-… », dans le même ednid-game.json (le launcher voit une seule appli)
const PREFIX = 'gd-';
const PLATINUMS = { anime: 'studio-complet', jeux: 'gd-platine' };
const PLATINUM = PLATINUMS.anime;
const defsOf = deck => DEFS.filter(a => (deck === 'jeux') === a.id.startsWith(PREFIX));

/** tierOf : id -> rareté ; albums : [{ owned, total }] ; deck : 'anime' ou 'jeux' */
function earned(save, tierOf, albums, deck = 'anime') {
  const cards = Object.values(save.cards);
  const ok = {
    'premier-paquet': save.opened >= 1,
    'cent-paquets': save.opened >= 100,
    'cinquante-persos': cards.length >= 50,
    'deux-cents-persos': cards.length >= 200,
    'cinq-cents-persos': cards.length >= 500,
    'carte-or': cards.some(c => tierOf(c.id) >= 4),
    'image-cle': cards.some(c => tierOf(c.id) >= 5),
    'premier-album': albums.some(a => a.total >= 5 && a.owned >= a.total),
    'dix-albums': albums.filter(a => a.total >= 5 && a.owned >= a.total).length >= 10,
    recycleur: save.recycled >= 100,
    'premier-echange': save.traded >= 1,
  };
  const game = deck === 'jeux';
  return defsOf(deck).map(a => a.id).filter(id => ok[game ? id.slice(PREFIX.length) : id]);
}

function update(save, tierOf, albums, deck = 'anime', now = new Date()) {
  const fresh = [];
  const unlock = id => { if (!save.unlocked[id]) { save.unlocked[id] = now.toISOString(); fresh.push(id); } };
  earned(save, tierOf, albums, deck).forEach(unlock);
  const defs = defsOf(deck), plat = PLATINUMS[deck] || PLATINUM;
  if (defs.some(a => a.id === plat) && defs.every(a => a.id === plat || save.unlocked[a.id])) unlock(plat);
  return fresh.map(id => DEFS.find(a => a.id === id));
}

function launcherDir(env = process.env) {
  if (env.EDNID_DATA_DIR && env.EDNID_GAME_ID) return env.EDNID_DATA_DIR;
  const root = path.join(env.APPDATA || '', 'Ednid Factory', 'donnees-jeux');
  return env.APPDATA && fs.existsSync(root) ? path.join(root, 'anideck') : null;
}
// Ajoute les succès au fichier du launcher, sans jamais en retirer
function mirror(dir, unlocked) {
  if (!dir || !Object.keys(unlocked).length) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'succes.json');
    let data = {};
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* premier succès */ }
    const cur = data.unlocked && typeof data.unlocked === 'object' && !Array.isArray(data.unlocked) ? data.unlocked : {};
    fs.writeFileSync(file + '.tmp', JSON.stringify({ ...data, unlocked: { ...unlocked, ...cur } }));
    fs.renameSync(file + '.tmp', file);
  } catch { /* launcher absent */ }
}

module.exports = { DEFS, PLATINUM, PLATINUMS, defsOf, earned, update, launcherDir, mirror };
