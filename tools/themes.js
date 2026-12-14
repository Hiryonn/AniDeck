// Refait ressources/themes.json, utilisé par le booster du jour : studio et saison de chaque animé de départ.
// À relancer après tools/ressources.js.   node tools/themes.js   (environ 1 minute)
'use strict';
const fs = require('fs');
const path = require('path');
const { gql } = require('../src/anilist');
const ids = require('../ressources/personnages.json').map(m => m.id);

(async () => {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const d = await gql('query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) { id season seasonYear studios(isMain: true) { nodes { name } } } } }', { ids: ids.slice(i, i + 50) });
    for (const m of d.Page.media) out[m.id] = { studios: ((m.studios && m.studios.nodes) || []).map(x => x.name), season: m.season && m.seasonYear ? `${m.season} ${m.seasonYear}` : '' };
  }
  if (Object.keys(out).length < ids.length * 0.9) throw new Error(`Seulement ${Object.keys(out).length} animés reçus sur ${ids.length} : fichier gardé tel quel.`);
  fs.writeFileSync(path.join(__dirname, '..', 'ressources', 'themes.json'), '{\n' + Object.keys(out).map(id => `"${id}":${JSON.stringify(out[id])}`).join(',\n') + '\n}\n');
  console.log(`${Object.keys(out).length} animés`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });