// En ligne, avec le compte Ednid du launcher : notes AniRate (raretés), sauvegarde, échanges entre amis.
// Tables : ednid-factory/supabase/anideck.sql (et anirate.sql, anirate-persos.sql, aniquizz.sql).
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

/* ------------------------------------ Raretés ------------------------------------ */
async function popular(acc, n) {
  const r = await rpc(acc, 'aniquizz_popular', { n });
  return r.ok ? (r.data || []).map(x => x.media_id) : [];
}
async function byChunks(acc, name, key, ids, pick) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const r = await rpc(acc, name, { ids: ids.slice(i, i + 200) });
    if (!r.ok) return null;
    for (const x of r.data || []) out.set(x[key], pick(x));
  }
  return out;
}
const votes = x => ({ scored: x.scored || 0, mean: x.mean == null ? 0 : +x.mean, favourites: x.favourites || 0 });
const animeVotes = (acc, ids) => byChunks(acc, 'anirate_community', 'media_id', ids, votes);
const characterVotes = (acc, ids) => byChunks(acc, 'anirate_characters_community', 'character_id', ids, votes);

/* ---------------------------------- Sauvegarde ---------------------------------- */
async function pullSave(acc) {
  const r = await call(acc, 'GET', `anideck_saves?select=save&user_id=eq.${enc(acc && acc.user && acc.user.id)}`);
  return r.ok ? { ok: true, save: (r.data && r.data[0] && r.data[0].save) || null } : r;
}
const pushSave = (acc, save) => call(acc, 'POST', 'anideck_saves?on_conflict=user_id', [{ user_id: acc && acc.user && acc.user.id, save, updated_at: new Date(save.updatedAt || Date.now()).toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });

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
async function friendCards(acc, id) {
  const r = await call(acc, 'GET', `anideck_saves?select=cards:save->cards&user_id=eq.${enc(id)}`);
  return r.ok ? { ok: true, cards: G.cleanCards(Object.values((r.data && r.data[0] && r.data[0].cards) || {})), plays: !!(r.data && r.data[0]) } : r;
}

/* ----------------------------------- Échanges ----------------------------------- */
const fromRow = r => ({ id: r.id, from: r.from_user, to: r.to_user, give: G.cleanCards(r.give), want: G.cleanCards(r.want), status: r.status, at: Date.parse(r.updated_at) || 0 });
// escrowIds : échanges dont mes cartes sont de côté, à retrouver même s'ils sont anciens
async function trades(acc, escrowIds = []) {
  const r = await call(acc, 'GET', 'anideck_trades?select=*&order=updated_at.desc&limit=200');
  if (!r.ok) return r;
  const rows = (r.data || []).map(fromRow);
  const left = escrowIds.filter(id => !rows.some(t => t.id === id));
  if (left.length) {
    const r2 = await call(acc, 'GET', `anideck_trades?select=*&id=in.(${left.map(enc).join(',')})`);
    if (!r2.ok) return r2;
    rows.push(...(r2.data || []).map(fromRow));
  }
  return { ok: true, rows };
}
const createTrade = (acc, t) => call(acc, 'POST', 'anideck_trades', [{ id: t.id, to_user: t.to, give: t.give, want: t.want }], { Prefer: 'return=minimal' });
const answerTrade = (acc, id, answer) => rpc(acc, 'anideck_answer', { trade: id, answer });

module.exports = { setFetch, usable, popular, animeVotes, characterVotes, pullSave, pushSave, profiles, friends, friendCards, trades, createTrade, answerTrade };
