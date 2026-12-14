// Fiches des personnages : API GraphQL publique d'AniList (usage non commercial, 30 requêtes/min en ce moment).
'use strict';

let fetchImpl = (...a) => fetch(...a);
function setFetch(f) { if (f) fetchImpl = f; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Une requête à la fois, espacées de 2,1 s : sous la limite de 30 par minute
let chain = Promise.resolve();
let last = 0;
function gql(query, variables = {}) {
  const run = chain.then(async () => {
    for (let tries = 3; ; tries--) {
      await sleep(Math.max(0, last + 2100 - Date.now()));
      last = Date.now();
      let res;
      try {
        res = await fetchImpl('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
      } catch { throw new Error("Pas de connexion aux fiches des personnages. Vérifie ta connexion internet."); }
      if (res.status === 429 && tries > 1) { await sleep(Math.min(65, (parseInt(res.headers.get('retry-after'), 10) || 30) + 1) * 1000); continue; }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.errors) throw new Error(`Les fiches des personnages sont indisponibles (HTTP ${res.status}).`);
      return json.data;
    }
  });
  chain = run.catch(() => {});
  return run;
}

// Recherche dans tous les animés d'AniList, à la demande du joueur
async function search(q) {
  const d = await gql(`query ($q: String) { Page(perPage: 12) { media(search: $q, type: ANIME, isAdult: false, sort: SEARCH_MATCH) {
    id title { romaji english } seasonYear startDate { year } format coverImage { large } } } }`, { q });
  return d.Page.media.map(m => ({ id: m.id, title: { romaji: m.title.romaji || '', english: m.title.english || '' }, year: m.seasonYear || (m.startDate && m.startDate.year) || null, format: m.format || '', cover: (m.coverImage && m.coverImage.large) || '' }));
}

const LINKS = ['PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY', 'SUMMARY', 'ALTERNATIVE'];
const CAST = 'characters(sort: [ROLE, RELEVANCE, ID], page: $page, perPage: 25) { pageInfo { hasNextPage } edges { role node { id name { full userPreferred } image { large } } } }';
// Images « NO IMAGE » envoyées à la main sur AniList, et un lien mort : comme sans image
const BLANK = new Set([
  'b286543-AHz3XI5TlqOH.jpg', 'b209708-ToUsUadZGMau.jpg', 'b209703-vfb4NGHOYBOc.jpg', 'b209701-fSU7FApcpgaG.jpg',
  'b209705-Zj6rJn5QnOde.jpg', 'b241266-dcYtFecEkGKA.jpg', 'b209709-JLiP58di6cYd.jpg', 'b344494-3tHMYkXbD2dV.jpg',
  'b286134-XDSl9bqILmop.jpg', 'b312950-ul7xODi5cKMi.jpg', 'b312962-w9FwCdYtzqkq.jpg', 'b312969-Sio9ty3ZMZC5.jpg',
  'b312960-CCb1TJvfqBlm.jpg', 'b314022-KakalV7E70GL.jpg', 'b313797-UB1UxO8vI7E8.jpg', 'b312965-uJLR4risxD5x.jpg',
  'b312967-5RfJHZmMmyNA.jpg', 'b259291-9qOBUfjmOqPI.jpg', 'b338179-tQDPiFSgxETj.jpg', 'b306887-ikl5yhfxs57X.jpg',
  'b278694-t6mVaANZjStc.jpg', 'b338178-ntTNcsv0iIbX.jpg', 'b306364-xyIW4kOyTkoL.jpg', 'b304464-cJ8yz19x0dUu.jpg',
  'n376941-YocEfW0znO25.jpg',
]);
const hasImage = c => !!c.image && !/default\.jpg$/.test(c.image) && !BLANK.has(c.image.split('/').pop());
/** Animés avec toute leur distribution, les plus importants d'abord. pages : 25 personnages par page, au plus. */
async function casts(ids, { pages = 8, onPage } = {}) {
  const out = new Map();
  const cast = m => ((m.characters && m.characters.edges) || []).filter(e => e.node)
    .map(e => ({ id: e.node.id, name: e.node.name.userPreferred || e.node.name.full || '', image: (e.node.image && e.node.image.large) || '', role: e.role }));
  for (let page = 1, todo = ids; page <= pages && todo.length; page++) {
    const next = [];
    for (let i = 0; i < todo.length; i += 50) {
      const d = await gql(`query ($ids: [Int], $page: Int) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) { id ${page > 1 ? '' : `
        title { romaji english } seasonYear startDate { year } genres isAdult coverImage { large } relations { edges { relationType node { id } } }`} ${CAST} } } }`, { ids: todo.slice(i, i + 50), page });
      for (const m of d.Page.media) {
        if (page === 1) {
          out.set(m.id, {
            id: m.id, title: { romaji: m.title.romaji || '', english: m.title.english || '' }, year: m.seasonYear || (m.startDate && m.startDate.year) || null,
            genres: m.genres || [], isAdult: !!m.isAdult, cover: (m.coverImage && m.coverImage.large) || '',
            relations: ((m.relations && m.relations.edges) || []).filter(e => LINKS.includes(e.relationType)).map(e => e.node.id), characters: [],
          });
        }
        out.get(m.id).characters.push(...cast(m));
        if (m.characters && m.characters.pageInfo && m.characters.pageInfo.hasNextPage) next.push(m.id);
      }
    }
    if (onPage) onPage(page, next.length);
    todo = next;
  }
  for (const m of out.values()) {
    const seen = new Set();
    m.characters = m.characters.filter(c => !seen.has(c.id) && seen.add(c.id));
    m.noImage = m.characters.filter(c => !hasImage(c)); // gardés à part, tools/ressources.js les compte
    m.characters = m.characters.filter(hasImage);
  }
  return [...out.values()];
}

async function character(id) {
  const d = await gql(`query ($id: Int) { Character(id: $id) { id name { full native } description(asHtml: false) gender age bloodType dateOfBirth { month day }
    media(perPage: 6, type: ANIME, sort: POPULARITY_DESC) { edges { node { id title { romaji english } } voiceActors(language: JAPANESE, sort: RELEVANCE) { name { full } } } } } }`, { id });
  return d.Character;
}

// Texte simple : sans les passages « spoiler » (~!…!~), ni liens, ni mise en forme
function cleanDescription(s) {
  return String(s || '')
    .replace(/~![\s\S]*?!~/g, '').replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/__|\*\*/g, '').replace(/(^|\W)[_*]([^_*\n]+)[_*](?=\W|$)/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { setFetch, gql, search, casts, character, cleanDescription };
