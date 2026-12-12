// Refait src/animes.json : les animés vus dans la liste AniRate de ce PC (sans ceux seulement prévus),
// du plus connu au moins connu. Seuls les identifiants AniList sont gardés.
//   node tools/animes.js
'use strict';
const fs = require('fs');
const path = require('path');
const list = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, 'AniRate', 'data', 'list.json'), 'utf8')).entries;
const seen = Object.values(list).filter(e => e && e.id && e.status !== 'PLANNING').map(e => e.id);
(async () => {
  const rows = [];
  for (let i = 0; i < seen.length; i += 50) {
    const res = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME, isAdult: false) { id popularity } } }', variables: { ids: seen.slice(i, i + 50) } }) });
    if (!res.ok) throw new Error('AniList : HTTP ' + res.status);
    rows.push(...(await res.json()).data.Page.media);
    await new Promise(r => setTimeout(r, 2200));
  }
  const ids = [...new Map(rows.map(m => [m.id, m])).values()].sort((a, b) => b.popularity - a.popularity).map(m => m.id);
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'animes.json'), JSON.stringify(ids) + '\n');
  console.log(`${seen.length} vus, ${ids.length} gardés`);
})();
