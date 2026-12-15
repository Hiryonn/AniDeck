// En ligne, avec le compte Ednid du launcher : sauvegarde, échanges entre amis.
// Tables : ednid-factory/supabase/anideck.sql (AniDeck) et gamedeck.sql (GameDeck : mêmes tables, préfixe gamedeck_).
// table : préfixe des tables du jeu de cartes affiché, 'anideck' par défaut.
// Tant qu'un fichier SQL n'a pas été exécuté, la fonction concernée renvoie « missing-table » et le jeu continue.
'use strict';
const G = require('./cards');

let fetchImpl = (...a) => fetch(...a);
function setFetch(f) { if (f) fetchImpl = f; }
const usable = acc => !!(acc && acc.signedIn && acc.user && acc.supabase && acc.supabase.url && acc.supabase.anonKey && acc.supabase.accessToken);
const enc = encodeURIComponent;

async function call(acc, method, query, body, extra = {}) {
  if (!usable(acc)) return { ok: false, reason: 'no-account' };
  let res;
  try {
    res = await fetchImpl(`${acc.supabase.url.replace(/\/$/, '')}/rest/v1/${query}`, {
      method,
      headers: { apikey: acc.supabase.anonKey, Authorization: `Bearer ${acc.supabase.accessToken}`, 'Content-Type': 'application/json', Accept: 'application/json', ...extra },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { return { ok: false, reason: 'network', error: e.message }; }
  const text = await res.text().catch(() => '');
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* vide */ }
  if (res.ok) return { ok: true, data };
  const missing = /PGRST20[25]|42P01|42883/.test(text) || (res.status === 404 && !(data && data.code));
  return { ok: false, reason: missing ? 'missing-table' : res.status === 401 ? 'expired' : 'error', error: (data && data.message) || `HTTP ${res.status}` };
}
const rpc = (acc, name, args) => call(acc, 'POST', 'rpc/' + name, args);

/* ---------------------------------- Sauvegarde ---------------------------------- */
async function pullSave(acc, table = 'anideck') {
  const r = await call(acc, 'GET', `${table}_saves?select=save&user_id=eq.${enc(acc && acc.user && acc.user.id)}`);
  return r.ok ? { ok: true, save: (r.data && r.data[0] && r.data[0].save) || null } : r;
}
const pushSave = (acc, save, table = 'anideck') => call(acc, 'POST', `${table}_saves?on_conflict=user_id`, [{ user_id: acc && acc.user && acc.user.id, save, updated_at: new Date(save.updatedAt || Date.now()).toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });

/* ------------------------------------- Amis ------------------------------------- */
async function profiles(acc, ids) {
  if (!ids.length) return new Map();
  const r = await call(acc, 'GET', `profiles?select=id,username,display_name,avatar_url&id=in.(${ids.map(enc).join(',')})`);
  return new Map(((r.ok && r.data) || []).map(p => [p.id, { id: p.id, name: p.display_name || p.username || 'Ami', avatar: p.avatar_url || '' }]));
}
async function friends(acc) {
  const r = await call(acc, 'GET', 'friendships?select=requester,addressee&status=eq.accepted&limit=500');
  if (!r.ok) return r;
  const me = acc.user.id;
  const ids = [...new Set((r.data || []).filter(f => f.requester === me || f.addressee === me).map(f => (f.requester === me ? f.addressee : f.requester)))];
  return { ok: true, rows: [...(await profiles(acc, ids)).values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')) };
}
async function friendCards(acc, id, table = 'anideck') {
  const r = await call(acc, 'GET', `${table}_saves?select=cards:save->cards,season:save->season&user_id=eq.${enc(id)}`);
  return r.ok ? { ok: true, cards: G.cleanCards(Object.values((r.data && G.current(r.data[0]) && r.data[0].cards) || {})), plays: !!(r.data && r.data[0]) } : r;
}

// Vitrines et totaux des amis : id -> vitrine
async function showcases(acc, ids, table = 'anideck') {
  if (!ids.length) return { ok: true, rows: new Map() };
  const r = await call(acc, 'GET', `${table}_saves?select=user_id,showcase:save->showcase,season:save->season&user_id=in.(${ids.map(enc).join(',')})`);
  if (!r.ok) return r;
  return { ok: true, rows: new Map((r.data || []).filter(G.current).map(x => [x.user_id, G.cleanShowcase(x.showcase)])) };
}
// Classement : soi, ses amis et les profils publics (fonction anideck_ranking d'anideck.sql)
async function ranking(acc, table = 'anideck') {
  const r = await rpc(acc, `${table}_ranking`, { season: String(G.SEASON) });
  if (!r.ok) return r;
  return { ok: true, rows: (r.data || []).map(x => { const { owned, top, holo, albums } = G.cleanShowcase(x); return { id: x.id, name: String(x.name || 'Joueur').slice(0, 100), avatar: String(x.avatar || ''), owned, top, holo, albums }; }) };
}

/* ----------------------------------- Échanges ----------------------------------- */
const fromRow = r => ({ id: r.id, from: r.from_user, to: r.to_user, give: G.cleanCards(r.give), want: G.cleanCards(r.want), status: r.status, at: Date.parse(r.updated_at) || 0, created: Date.parse(r.created_at) || 0 });
// escrowIds : échanges dont mes cartes sont de côté, à retrouver même s'ils sont anciens
async function trades(acc, escrowIds = [], table = 'anideck') {
  const r = await call(acc, 'GET', `${table}_trades?select=*&order=updated_at.desc&limit=200`);
  if (!r.ok) return r;
  const rows = (r.data || []).map(fromRow);
  const left = escrowIds.filter(id => !rows.some(t => t.id === id));
  if (left.length) {
    const r2 = await call(acc, 'GET', `${table}_trades?select=*&id=in.(${left.map(enc).join(',')})`);
    if (!r2.ok) return r2;
    rows.push(...(r2.data || []).map(fromRow));
  }
  return { ok: true, rows };
}
const createTrade = (acc, t, table = 'anideck') => call(acc, 'POST', `${table}_trades`, [{ id: t.id, to_user: t.to, give: t.give, want: t.want }], { Prefer: 'return=minimal' });
const answerTrade = (acc, id, answer, table = 'anideck') => rpc(acc, `${table}_answer`, { trade: id, answer });

module.exports = { setFetch, usable, pullSave, pushSave, profiles, friends, friendCards, showcases, ranking, trades, createTrade, answerTrade };
