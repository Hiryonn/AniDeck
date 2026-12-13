// Refait ressources/personnages.json : les animés vus dans la liste AniRate de ce PC (sans ceux seulement
// prévus), avec leurs personnages et leurs titres français. Le jeu lit ce fichier et ne redemande rien à AniList.
//   node tools/ressources.js             tout refaire (environ 4 minutes pour 1 200 animés)
//   node tools/ressources.js --titres    seulement les titres français qui manquent
'use strict';
const fs = require('fs');
const path = require('path');
const anilist = require('../src/anilist');
const frtitles = require('../src/frtitles');
const OUT = path.join(__dirname, '..', 'ressources', 'personnages.json');
const read = () => { try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return []; } };
function write(medias) {
  const known = new Set(medias.map(m => m.id));
  const rows = medias.slice().sort((a, b) => a.id - b.id).map(m => ({
    id: m.id, title: m.title, fr: m.fr || '', year: m.year, genres: m.genres, cover: m.cover, relations: m.relations.filter(id => known.has(id)), characters: m.characters,
  }));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, '[\n' + rows.map(m => JSON.stringify(m)).join(',\n') + '\n]\n'); // un animé par ligne
}

(async () => {
  const old = new Map(read().map(m => [m.id, m]));
  let medias = [...old.values()];
  if (!process.argv.includes('--titres')) {
    const list = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, 'AniRate', 'data', 'list.json'), 'utf8')).entries;
    const ids = Object.values(list).filter(e => e && e.id && e.status !== 'PLANNING').map(e => e.id);
    medias = (await anilist.casts(ids, { pages: 80 })).filter(m => !m.isAdult && m.characters.length);
    if (medias.length < ids.length * 0.9) throw new Error(`Seulement ${medias.length} animés reçus sur ${ids.length} : fichier gardé tel quel.`);
    console.log(`${new Set(medias.flatMap(m => m.noImage.map(c => c.id))).size} personnages laissés de côté : pas d'image sur AniList`);
    for (const m of medias) m.fr = (old.get(m.id) || {}).fr;
    write(medias);
  }
  // Wikidata est parfois trop lent : petits lots, deux essais, et on garde ce qui est trouvé
  const todo = medias.filter(m => !m.fr);
  let failed = 0;
  for (let i = 0; i < todo.length; i += 40) {
    const part = todo.slice(i, i + 40);
    const r = await frtitles.lookup({}, part).catch(() => frtitles.lookup({}, part)).catch(() => null);
    if (!r) { failed += part.length; continue; }
    for (const m of part) m.fr = r.titles.get(m.id) || '';
  }
  write(medias);
  console.log(`${medias.length} animés, ${medias.filter(m => m.fr).length} titres français${failed ? `, ${failed} à revoir avec --titres` : ''}`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
