// Refait les données de GameDeck depuis Wikidata et Wikipédia (gratuit, sans clé) :
//   ressources/jeux.json         une « œuvre » par série de jeux (franchise Wikidata), avec ses personnages
//   ressources/fiches-jeux.json  la fiche de chaque personnage (début de l'article Wikipédia, en français si possible)
//   ressources/themes-jeux.json  studios de chaque série (booster du jour, Gamedle)
//
//   node tools/jeux.js        environ 15 minutes : Wikipédia limite le nombre de demandes
//
// Personnages : ceux que Wikidata classe « personnage de jeu vidéo », plus ceux qui n'apparaissent que dans des
// jeux vidéo, s'ils ont un article sur Wikipédia en anglais (c'est lui qui donne l'image). Rareté : les plus connus
// (nombre de Wikipédia qui en parlent) d'abord. Les seconds rôles des grandes séries viendront des wikis Fandom.
'use strict';
const fs = require('fs');
const path = require('path');
const OUT = f => path.join(__dirname, '..', 'ressources', f);
const UA = 'GameDeckBuilder/1.0 (personal card game data build; low volume)';
// Types d'œuvres qui comptent comme jeux vidéo : jeu, série de jeux, discipline e-sport, extension,
// compilation, versions Pokémon jumelles, reboot
const GAME = new Set(['Q7889', 'Q7058673', 'Q112144412', 'Q209163', 'Q16070115', 'Q116774927', 'Q111223304']);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const qid = u => (u ? u.slice(u.lastIndexOf('/') + 1) : null);
const num = q => +q.slice(1);
async function get(url, opts = {}) {
  for (let k = 1; ; k++) {
    const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers || {}) } }).catch(e => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok) { const t = await r.text(); try { return JSON.parse(t); } catch { /* page de limite : on réessaie */ } }
    if (k >= 8) throw new Error(`${url.slice(0, 80)} : HTTP ${r.status}`);
    await sleep(20000 * k);
  }
}
const sparql = async q => (await get('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' }, body: 'query=' + encodeURIComponent(q) })).results.bindings;
const V = (x, k) => (x[k] ? x[k].value : null);
async function batch(ids, body, n = 250) {
  const out = [];
  for (let i = 0; i < ids.length; i += n) { out.push(...await sparql(body.replace('VALS', ids.slice(i, i + n).map(q => 'wd:' + q).join(' ')))); await sleep(1000); }
  return out;
}
const wiki = async (host, params) => get(`https://${host}/w/api.php?` + new URLSearchParams({ ...params, format: 'json', formatversion: '2', redirects: '1' }));
// titre demandé -> page (titres normalisés et redirections suivis)
async function pages(host, titles, params, n) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += n) {
    const part = titles.slice(i, i + n);
    const q = (await wiki(host, { ...params, titles: part.join('|') })).query || {};
    const to = new Map([...(q.normalized || []), ...(q.redirects || [])].map(x => [x.from, x.to]));
    const byTitle = new Map((q.pages || []).map(p => [p.title, p]));
    for (const t of part) { let k = to.get(t) || t; k = to.get(k) || k; out.set(t, byTitle.get(k) || {}); }
    await sleep(1200);
  }
  return out;
}
// pilicense any : les images officielles des personnages (non libres) aussi, comme les images AniList dans AniDeck
const images = async titles => new Map([...await pages('en.wikipedia.org', titles, { action: 'query', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '400', pilicense: 'any' }, 50)].map(([t, p]) => [t, (p.thumbnail || {}).source || '']));
const extracts = async (host, titles) => new Map([...await pages(host, titles, { action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20' }, 20)].map(([t, p]) => [t, p.extract || '']));
const most = l => { const n = new Map(); for (const x of l) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
const plainName = t => t.replace(/\s*\([^)]*\)$/, '');

(async () => {
  console.log('Personnages sur Wikidata…');
  const found = new Map(); // qid -> { en, links }
  for (const q of [
    `SELECT ?c ?enTitle ?links WHERE { ?c wdt:P31/wdt:P279* wd:Q1569167 . ?en schema:about ?c ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle . ?c wikibase:sitelinks ?links . }`,
    `SELECT DISTINCT ?c ?enTitle ?links WHERE { ?w wdt:P31 wd:Q7889 . ?c wdt:P1441 ?w . ?c wdt:P31 ?t . ?t wdt:P279* wd:Q95074 . ?en schema:about ?c ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle . ?c wikibase:sitelinks ?links . }`,
  ]) for (const x of await sparql(q)) found.set(qid(V(x, 'c')), { en: V(x, 'enTitle'), links: +V(x, 'links') });
  const typed = new Set((await sparql(`SELECT ?c WHERE { ?c wdt:P31/wdt:P279* wd:Q1569167 . ?en schema:about ?c ; schema:isPartOf <https://en.wikipedia.org/> . }`)).map(x => qid(V(x, 'c'))));
  console.log(`${found.size} candidats`);

  const chars = new Map();
  for (const x of await batch([...found.keys()], `SELECT ?c ?work ?workType ?franchise ?gender ?frTitle ?frLabel WHERE { VALUES ?c { VALS }
    OPTIONAL { ?c wdt:P1441 ?work . OPTIONAL { ?work wdt:P31 ?workType } } OPTIONAL { ?c wdt:P8345 ?franchise } OPTIONAL { ?c wdt:P21 ?gender }
    OPTIONAL { ?fr schema:about ?c ; schema:isPartOf <https://fr.wikipedia.org/> ; schema:name ?frTitle } OPTIONAL { ?c rdfs:label ?frLabel FILTER(lang(?frLabel)='fr') } }`, 300)) {
    const q = qid(V(x, 'c'));
    const c = chars.get(q) || chars.set(q, { works: new Map(), fran: new Set(), gender: null, frTitle: null, fr: null }).get(q);
    if (V(x, 'work')) { const w = qid(V(x, 'work')); if (!c.works.has(w)) c.works.set(w, new Set()); if (V(x, 'workType')) c.works.get(w).add(qid(V(x, 'workType'))); }
    if (V(x, 'franchise')) c.fran.add(qid(V(x, 'franchise')));
    c.gender = c.gender || qid(V(x, 'gender'));
    c.frTitle = c.frTitle || V(x, 'frTitle');
    c.fr = c.fr || V(x, 'frLabel');
  }
  // Seulement des personnages de jeux vidéo : pas Mickey (Kingdom Hearts) ni Luffy (jeux tirés de One Piece).
  // Un personnage classé « de jeu vidéo » reste s'il apparaît au moins autant dans des jeux qu'ailleurs.
  for (const [q, c] of chars) {
    const t = [...c.works.values()].filter(s => s.size);
    c.games = [...c.works].filter(([, s]) => [...s].some(x => GAME.has(x))).map(([w]) => w);
    const other = t.filter(s => ![...s].some(x => GAME.has(x))).length;
    if (!(typed.has(q) ? c.games.length >= other : c.games.length && !other)) chars.delete(q);
  }
  console.log(`${chars.size} personnages de jeux vidéo`);

  const works = [...new Set([...chars.values()].flatMap(c => c.games))];
  const W = new Map(works.map(w => [w, { series: new Set(), fran: new Set(), year: null, genres: [], devs: [] }]));
  for (const x of await batch(works, `SELECT ?w ?series ?fran ?date ?genre ?dev WHERE { VALUES ?w { VALS }
    OPTIONAL { ?w wdt:P179 ?series } OPTIONAL { ?w wdt:P8345 ?fran } OPTIONAL { ?w wdt:P577 ?date }
    OPTIONAL { ?w wdt:P136 ?g . ?g rdfs:label ?genre FILTER(lang(?genre)='fr') } OPTIONAL { ?w wdt:P178 ?d . ?d rdfs:label ?dev FILTER(lang(?dev)='en') } }`)) {
    const w = W.get(qid(V(x, 'w')));
    if (V(x, 'series')) w.series.add(qid(V(x, 'series')));
    if (V(x, 'fran')) w.fran.add(qid(V(x, 'fran')));
    const y = parseInt(String(V(x, 'date') || '').slice(0, 4), 10);
    if (y > 1950) w.year = Math.min(w.year || 9999, y);
    if (V(x, 'genre')) w.genres.push(V(x, 'genre'));
    if (V(x, 'dev')) w.devs.push(V(x, 'dev'));
  }
  // Album : la franchise du personnage, sinon le groupe le plus fréquent parmi ses jeux (franchise du jeu,
  // sinon sa série, sinon le jeu). Kratos : ses God of War l'emportent sur son jeu Mortal Kombat d'invité.
  const groupOf = g => [...W.get(g).fran][0] || [...W.get(g).series][0] || g;
  const albumOf = c => [...c.fran][0] || most(c.games.map(groupOf))[0];
  const albums = new Map();
  for (const [q, c] of chars) { const a = albumOf(c); if (!a) continue; if (!albums.has(a)) albums.set(a, []); albums.get(a).push(q); }
  const A = new Map();
  for (const x of await batch([...albums.keys()], `SELECT ?a ?fr ?en ?any ?enTitle WHERE { VALUES ?a { VALS }
    OPTIONAL { ?a rdfs:label ?fr FILTER(lang(?fr)='fr') } OPTIONAL { ?a rdfs:label ?en FILTER(lang(?en)='en') }
    OPTIONAL { ?a rdfs:label ?any } OPTIONAL { ?e schema:about ?a ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle } }`)) {
    const a = A.get(qid(V(x, 'a'))) || A.set(qid(V(x, 'a')), {}).get(qid(V(x, 'a')));
    for (const k of ['fr', 'en', 'any', 'enTitle']) a[k] = a[k] || V(x, k); // any : nom dans une autre langue, faute de mieux
  }
  console.log(`${albums.size} séries. Images et fiches sur Wikipédia…`);

  const charImg = await images([...chars.keys()].map(q => found.get(q).en));
  // Une image partagée (photo de groupe d'une page « Liste des personnages », logo de la série) ne montre
  // pas le personnage : seuls ceux qui ont leur propre portrait deviennent des cartes.
  const uses = new Map();
  for (const q of chars.keys()) { const u = charImg.get(found.get(q).en); if (u) uses.set(u, (uses.get(u) || 0) + 1); }
  for (const q of chars.keys()) { const u = charImg.get(found.get(q).en); if (u && uses.get(u) > 1) charImg.set(found.get(q).en, ''); }
  const albumImg = await images([...A.values()].map(a => a.enTitle).filter(Boolean));
  const frText = await extracts('fr.wikipedia.org', [...chars.values()].map(c => c.frTitle).filter(Boolean));
  const enText = await extracts('en.wikipedia.org', [...chars].filter(([, c]) => !c.frTitle || !frText.get(c.frTitle)).map(([q]) => found.get(q).en));

  const rows = [], facts = {}, themes = {};
  for (const [a, ids] of albums) {
    const cast = ids.filter(q => charImg.get(found.get(q).en)).sort((x, y) => found.get(y).links - found.get(x).links || num(x) - num(y));
    if (!cast.length) continue;
    const info = A.get(a) || {}, games = [...new Set(cast.flatMap(q => chars.get(q).games))].map(g => W.get(g));
    const mains = Math.min(9, Math.max(2, Math.round(cast.length * 0.12))); // les plus connus : « principaux »
    const title = info.en || plainName(info.enTitle || '') || info.fr || info.any || a;
    rows.push({
      id: num(a), title: { romaji: title, english: title }, fr: info.fr && info.fr !== title ? info.fr : '',
      year: games.reduce((y, g) => Math.min(y, g.year || 9999), 9999) % 9999 || null,
      genres: most(games.flatMap(g => g.genres)).slice(0, 3).map(g => g[0].toUpperCase() + g.slice(1)),
      cover: albumImg.get(info.enTitle) || charImg.get(found.get(cast[0]).en), relations: [],
      characters: cast.map((q, i) => ({ id: num(q), name: chars.get(q).fr || plainName(found.get(q).en), image: charImg.get(found.get(q).en), role: i < mains ? 'MAIN' : 'SUPPORTING' })),
    });
    themes[num(a)] = { studios: most(games.flatMap(g => g.devs)).slice(0, 2) };
    for (const q of cast) {
      const c = chars.get(q), fr = c.frTitle && frText.get(c.frTitle);
      facts[num(q)] = { text: String(fr || enText.get(found.get(q).en) || '').slice(0, 1500), fr: !!fr, gender: { Q6581097: 'Male', Q6581072: 'Female' }[c.gender] || '' };
    }
  }
  rows.sort((x, y) => x.id - y.id);
  fs.writeFileSync(OUT('jeux.json'), '[\n' + rows.map(m => JSON.stringify(m)).join(',\n') + '\n]\n'); // une série par ligne
  fs.writeFileSync(OUT('fiches-jeux.json'), JSON.stringify(facts));
  fs.writeFileSync(OUT('themes-jeux.json'), JSON.stringify(themes, null, 1));
  if (!fs.existsSync(OUT('raretes-jeux.json'))) fs.writeFileSync(OUT('raretes-jeux.json'), '{}\n');
  console.log(`${rows.length} séries, ${rows.reduce((n, r) => n + r.characters.length, 0)} personnages avec image`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
