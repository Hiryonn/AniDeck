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

async function popularIds(n) {
  const out = [];
  for (let page = 1; out.length < n; page++) {
    const d = await gql('query ($page: Int) { Page(page: $page, perPage: 50) { media(type: ANIME, isAdult: false, sort: POPULARITY_DESC) { id } } }', { page });
    if (!d.Page.media.length) break;
    out.push(...d.Page.media.map(m => m.id));
  }
  return out.slice(0, n);
}
// Recherche dans tous les animés d'AniList, à la demande du joueur
async function search(q) {
  const d = await gql(`query ($q: String) { Page(perPage: 12) { media(search: $q, type: ANIME, isAdult: false, sort: SEARCH_MATCH) {
    id title { romaji english } seasonYear startDate { year } format coverImage { large } } } }`, { q });
  return d.Page.media.map(m => ({ id: m.id, title: { romaji: m.title.romaji || '', english: m.title.english || '' }, year: m.seasonYear || (m.startDate && m.startDate.year) || null, format: m.format || '', cover: (m.coverImage && m.coverImage.large) || '' }));
}

const LINKS = ['PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY', 'SUMMARY', 'ALTERNATIVE'];
async function casts(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 10) {
    const d = await gql(`query ($ids: [Int]) { Page(perPage: 10) { media(id_in: $ids, type: ANIME) {
      id title { romaji english } seasonYear startDate { year } genres isAdult coverImage { large }
      relations { edges { relationType node { id } } }
      characters(sort: [ROLE, RELEVANCE, ID], perPage: 15) { edges { role node { id name { full userPreferred } image { large } } } } } } }`, { ids: ids.slice(i, i + 10) });
    for (const m of d.Page.media) {
      out.push({
        id: m.id, title: { romaji: m.title.romaji || '', english: m.title.english || '' }, year: m.seasonYear || (m.startDate && m.startDate.year) || null,
        genres: m.genres || [], isAdult: !!m.isAdult, cover: (m.coverImage && m.coverImage.large) || '',
        relations: ((m.relations && m.relations.edges) || []).filter(e => LINKS.includes(e.relationType)).map(e => e.node.id),
        characters: ((m.characters && m.characters.edges) || [])
          .filter(e => e.node && e.node.image && e.node.image.large && !/default\.jpg$/.test(e.node.image.large))
          .map(e => ({ id: e.node.id, name: e.node.name.userPreferred || e.node.name.full || '', image: e.node.image.large, role: e.role })),
      });
    }
  }
  return out;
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

module.exports = { setFetch, popularIds, search, casts, character, cleanDescription };
